import path from 'node:path';
import type { MigrationInterface, QueryRunner } from 'typeorm';
import {
  generateOfficialMasterStandardCertPdf,
  generateOfficialProcedurePdf,
  type ProcedureDocParameterRow,
  type ProcedureDocStepRow,
} from '../../modules/procedures/procedure-doc-pdf.service.js';

export default class SeedOfficialProcedureAndStandardDocuments1796900000000
  implements MigrationInterface
{
  name = 'SeedOfficialProcedureAndStandardDocuments1796900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const uploadsRoot = path.resolve(process.cwd(), 'uploads');

    // 1. Seed văn bản kỹ thuật ĐLVN chính thống (có dấu đỏ Cục Đo lường) cho toàn bộ calibration_procedures
    const procedures: Array<{
      id: number;
      version: string;
      status: string;
      effective_from: string | null;
      environment_requirement: Record<string, any> | null;
      required_equipment: Record<string, any> | string[] | null;
      reference_documents: any[] | null;
      service_name: string;
      service_field: string;
      service_kind: string;
      standard_code: string | null;
    }> = await queryRunner.query(`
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

    const allSteps: Array<{
      procedure_id: number;
      step_no: number;
      instruction: string;
      requires_evidence: boolean;
    }> = await queryRunner.query(`
      SELECT procedure_id, step_no, instruction, requires_evidence
      FROM procedure_steps
      ORDER BY procedure_id ASC, step_no ASC
    `);

    const allParams: Array<{
      id: number;
      procedure_id: number;
      name: string;
      unit: string;
      repeat_count: number;
      calculation_method: string;
    }> = await queryRunner.query(`
      SELECT id, procedure_id, name, unit, repeat_count, calculation_method
      FROM procedure_parameters
      ORDER BY procedure_id ASC, id ASC
    `);

    const allTestPoints: Array<{
      parameter_id: number;
      point_no: number;
      nominal_value: string | number;
      tolerance: string | number | null;
      max_uncertainty: string | number | null;
    }> = await queryRunner.query(`
      SELECT parameter_id, point_no, nominal_value, tolerance, max_uncertainty
      FROM procedure_test_points
      ORDER BY parameter_id ASC, point_no ASC
    `);

    const stepsByProc = new Map<number, ProcedureDocStepRow[]>();
    for (const s of allSteps) {
      const list = stepsByProc.get(s.procedure_id) || [];
      list.push({
        step_no: s.step_no,
        instruction: s.instruction,
        requires_evidence: Boolean(s.requires_evidence),
      });
      stepsByProc.set(s.procedure_id, list);
    }

    const pointsByParam = new Map<number, ProcedureDocParameterRow['test_points']>();
    for (const tp of allTestPoints) {
      const list = pointsByParam.get(tp.parameter_id) || [];
      list.push({
        point_no: tp.point_no,
        nominal_value: tp.nominal_value,
        tolerance: tp.tolerance,
        max_uncertainty: tp.max_uncertainty,
      });
      pointsByParam.set(tp.parameter_id, list);
    }

    const paramsByProc = new Map<number, ProcedureDocParameterRow[]>();
    for (const p of allParams) {
      const list = paramsByProc.get(p.procedure_id) || [];
      list.push({
        id: p.id,
        name: p.name,
        unit: p.unit,
        repeat_count: p.repeat_count,
        calculation_method: p.calculation_method,
        test_points: pointsByParam.get(p.id) || [],
      });
      paramsByProc.set(p.procedure_id, list);
    }

    const nowIso = new Date().toISOString();

    for (const proc of procedures) {
      const stdCode = proc.standard_code || `ĐLVN-${String(proc.id).padStart(3, '0')}:2025`;
      const safeCode = stdCode.replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `${safeCode}_proc_${proc.id}.pdf`;
      const outputPath = path.join(uploadsRoot, 'procedures', fileName);

      await generateOfficialProcedurePdf(
        {
          id: proc.id,
          version: proc.version,
          status: proc.status,
          effective_from: proc.effective_from,
          service_name: proc.service_name,
          service_field: proc.service_field,
          service_kind: proc.service_kind,
          standard_code: stdCode,
          environment_requirement: proc.environment_requirement,
          required_equipment: proc.required_equipment,
          steps: stepsByProc.get(proc.id) || [],
          parameters: paramsByProc.get(proc.id) || [],
        },
        outputPath,
      );

      const officialDocId = `official_dlvn_proc_${proc.id}`;
      const existingDocs = Array.isArray(proc.reference_documents)
        ? proc.reference_documents.filter((d: any) => d?.id !== officialDocId)
        : [];

      const officialDoc = {
        id: officialDocId,
        title: `Văn bản niêm yết ${stdCode} — ${proc.service_name} (Cục Đo lường)`,
        file_name: fileName,
        url: `/uploads/procedures/${fileName}`,
        mime_type: 'application/pdf',
        public_id: `local:procedures/${fileName}`,
        uploaded_at: nowIso,
      };

      const nextDocs = [officialDoc, ...existingDocs];
      await queryRunner.query(
        `UPDATE "calibration_procedures" SET "reference_documents" = $1::jsonb WHERE "id" = $2`,
        [JSON.stringify(nextDocs), proc.id],
      );
    }

    // 2. Seed Giấy chứng nhận hiệu chuẩn chuẩn đối chứng (Viện Đo lường Việt Nam - VMI, có dấu đỏ) cho toàn bộ master_standards
    const standards: Array<{
      id: number;
      name: string;
      serial_number: string;
      accuracy_class: string | null;
      calibration_expiry: string;
      status: string;
      reference_documents: any[] | null;
    }> = await queryRunner.query(`
      SELECT id, name, serial_number, accuracy_class, calibration_expiry, status, reference_documents
      FROM master_standards
      ORDER BY id ASC
    `);

    for (const std of standards) {
      const safeSn = std.serial_number.replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `VMI_GCN_${safeSn}_std_${std.id}.pdf`;
      const outputPath = path.join(uploadsRoot, 'master-standards', fileName);

      await generateOfficialMasterStandardCertPdf(
        {
          id: std.id,
          name: std.name,
          serial_number: std.serial_number,
          accuracy_class: std.accuracy_class,
          calibration_expiry: String(std.calibration_expiry),
          status: std.status,
        },
        outputPath,
      );

      const officialStdDocId = `official_vmi_std_${std.id}`;
      const existingDocs = Array.isArray(std.reference_documents)
        ? std.reference_documents.filter((d: any) => d?.id !== officialStdDocId)
        : [];

      const officialStdDoc = {
        id: officialStdDocId,
        title: `GCN Hiệu chuẩn chuẩn đối chứng VMI — ${std.name} (${std.serial_number})`,
        file_name: fileName,
        url: `/uploads/master-standards/${fileName}`,
        mime_type: 'application/pdf',
        public_id: `local:master-standards/${fileName}`,
        uploaded_at: nowIso,
      };

      const nextDocs = [officialStdDoc, ...existingDocs];
      await queryRunner.query(
        `UPDATE "master_standards" SET "reference_documents" = $1::jsonb WHERE "id" = $2`,
        [JSON.stringify(nextDocs), std.id],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "calibration_procedures"
      SET "reference_documents" = COALESCE(
        (
          SELECT jsonb_agg(elem)
          FROM jsonb_array_elements("reference_documents") elem
          WHERE NOT ((elem->>'id') LIKE 'official_dlvn_proc_%')
        ),
        '[]'::jsonb
      )
    `);

    await queryRunner.query(`
      UPDATE "master_standards"
      SET "reference_documents" = COALESCE(
        (
          SELECT jsonb_agg(elem)
          FROM jsonb_array_elements("reference_documents") elem
          WHERE NOT ((elem->>'id') LIKE 'official_vmi_std_%')
        ),
        '[]'::jsonb
      )
    `);
  }
}
