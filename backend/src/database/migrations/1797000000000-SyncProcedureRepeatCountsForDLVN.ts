import { MigrationInterface, QueryRunner } from 'typeorm';
import path from 'path';
import {
  generateOfficialProcedurePdf,
  type OfficialProcedureDocInput,
} from '../../modules/procedures/procedure-doc-pdf.service.js';

const sanitizeFileSlug = (raw: string): string =>
  String(raw || 'DOC')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);

/**
 * Đồng bộ số lần đo lặp (repeat_count = 3) cho các thông số hiệu chuẩn tính theo trung bình (mean)
 * theo đúng thông lệ ĐLVN, đồng thời tái xuất lại 24 văn bản ĐLVN PDF để Bảng 3 (cột Lặp)
 * và Phụ lục 1 (Lần 1..N) khớp 100% với CSDL và màn hình KTV.
 */
export class SyncProcedureRepeatCountsForDLVN1797000000000 implements MigrationInterface {
  name = 'SyncProcedureRepeatCountsForDLVN1797000000000';

  private async regenerateAllProcedurePdfs(queryRunner: QueryRunner): Promise<void> {
    const uploadsRoot = path.resolve(process.cwd(), 'uploads');
    const procedures = await queryRunner.query(`
      SELECT
        cp.id,
        cp.version,
        cp.status,
        cp.effective_from,
        cp.environment_requirement,
        cp.required_equipment,
        cp.reference_documents,
        st.name AS service_name,
        st.field AS service_field,
        st.kind AS service_kind,
        st.standard_code
      FROM calibration_procedures cp
      JOIN service_types st ON st.id = cp.service_type_id
      ORDER BY cp.id ASC
    `);

    const allSteps = await queryRunner.query(`
      SELECT procedure_id, step_no, instruction, requires_evidence
      FROM procedure_steps
      ORDER BY procedure_id ASC, step_no ASC
    `);

    const allParams = await queryRunner.query(`
      SELECT id, procedure_id, name, unit, repeat_count, calculation_method
      FROM procedure_parameters
      ORDER BY procedure_id ASC, id ASC
    `);

    const allPoints = await queryRunner.query(`
      SELECT parameter_id, point_no, nominal_value, tolerance, max_uncertainty
      FROM procedure_test_points
      ORDER BY parameter_id ASC, point_no ASC
    `);

    const stepsByProc = new Map<number, any[]>();
    for (const s of allSteps) {
      const pid = Number(s.procedure_id);
      if (!stepsByProc.has(pid)) stepsByProc.set(pid, []);
      stepsByProc.get(pid)!.push({
        step_no: Number(s.step_no),
        instruction: String(s.instruction || ''),
        requires_evidence: Boolean(s.requires_evidence),
      });
    }

    const pointsByParam = new Map<number, any[]>();
    for (const pt of allPoints) {
      const paramId = Number(pt.parameter_id);
      if (!pointsByParam.has(paramId)) pointsByParam.set(paramId, []);
      pointsByParam.get(paramId)!.push({
        point_no: Number(pt.point_no),
        nominal_value: pt.nominal_value,
        tolerance: pt.tolerance,
        max_uncertainty: pt.max_uncertainty,
      });
    }

    const paramsByProc = new Map<number, any[]>();
    for (const p of allParams) {
      const pid = Number(p.procedure_id);
      if (!paramsByProc.has(pid)) paramsByProc.set(pid, []);
      paramsByProc.get(pid)!.push({
        name: String(p.name || ''),
        unit: String(p.unit || ''),
        repeat_count: Number(p.repeat_count) || 1,
        calculation_method: String(p.calculation_method || 'mean'),
        test_points: pointsByParam.get(Number(p.id)) || [],
      });
    }

    for (const proc of procedures) {
      const procId = Number(proc.id);
      const stdCode = String(proc.standard_code || `DLVN-${procId}`);
      const existingDocs = Array.isArray(proc.reference_documents) ? proc.reference_documents : [];
      const officialDoc = existingDocs.find(
        (d: any) => typeof d?.id === 'string' && d.id.startsWith('official_dlvn_proc_'),
      );
      const safeFileName =
        (officialDoc?.file_name && path.basename(String(officialDoc.file_name))) ||
        `${sanitizeFileSlug(stdCode)}_proc_${procId}.pdf`;
      const absPath = path.join(uploadsRoot, 'procedures', safeFileName);

      const docInput: OfficialProcedureDocInput = {
        id: procId,
        standard_code: stdCode,
        service_name: String(proc.service_name || ''),
        service_field: String(proc.service_field || ''),
        service_kind: String(proc.service_kind || 'Calibration'),
        version: String(proc.version || 'V1.0'),
        status: String(proc.status || 'Active'),
        effective_from: proc.effective_from ? String(proc.effective_from).slice(0, 10) : null,
        environment_requirement: proc.environment_requirement || null,
        required_equipment: proc.required_equipment || null,
        steps: stepsByProc.get(procId) || [],
        parameters: paramsByProc.get(procId) || [],
      };

      await generateOfficialProcedurePdf(docInput, absPath);
    }
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Nâng các thông số đo chính (calculation_method = 'mean', repeat_count = 1) lên 3 lần đo lặp chuẩn ĐLVN,
    // giữ nguyên 1 lần đối với các phép kiểm tra 1 lần như kiểm tra độ kín / điểm 0 / Zero.
    await queryRunner.query(`
      UPDATE procedure_parameters
      SET repeat_count = 3
      WHERE LOWER(COALESCE(calculation_method, 'mean')) = 'mean'
        AND repeat_count = 1
        AND name !~* '(độ kín|điểm 0|zero|van xả)'
    `);

    await this.regenerateAllProcedurePdfs(queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Không cần rollback dữ liệu repeat_count đã sử dụng; chỉ tái xuất PDF nếu revert
    await this.regenerateAllProcedurePdfs(queryRunner);
  }
}
