import { In } from 'typeorm';
import { ERROR_CODES } from '../../common/constants.js';
import { AppError } from '../../common/errors.js';
import dataSource from '../../database/dataSource.js';
import {
  Account,
  Attachment,
  CalibrationProcedure,
  Customer,
  Device,
  InitialInspection,
  ServiceRequest,
  ServiceRequestItem,
  ServiceType,
} from '../../database/entities.js';
import { buildServiceTypeValidation } from '../service-types/service-types.service.js';

export const ALLOWED_LOCATION_TYPES = ['In-lab', 'On-site'] as const;
export type ServiceRequestLocationType = (typeof ALLOWED_LOCATION_TYPES)[number];

export interface CreateServiceRequestItemInput {
  device_id: number;
  service_type_id?: number;
}

export interface CreateServiceRequestAttachmentInput {
  file_name: string;
  file_url: string;
}

export const REQUEST_CODE_REGEX = /^SR-\d{4}-\d{3,}$/;

export interface CreateServiceRequestInput {
  request_code?: string | null;
  customer_id: number;
  created_by: number;
  created_by_role?: string | null;
  location_type: ServiceRequestLocationType;
  preferred_date?: string | null;
  special_notes?: string | null;
  accessories_note?: string | null;
  items: CreateServiceRequestItemInput[];
  attachments?: CreateServiceRequestAttachmentInput[];
}

export interface CreatedServiceRequestAttachmentResult {
  id: number;
  service_request_id: number;
  file_name: string;
  file_url: string;
  uploaded_at: Date;
}

export interface CreatedServiceRequestItemResult {
  id: number;
  service_request_id: number;
  device_id: number;
  service_type_id: number;
  status: string;
}

export interface CreatedServiceRequestResult {
  id: number;
  request_code: string;
  customer_id: number;
  created_by: number;
  location_type: string;
  preferred_date: string | null;
  special_notes: string | null;
  accessories_note: string | null;
  status: string;
  created_at: Date;
  items: CreatedServiceRequestItemResult[];
  attachments?: CreatedServiceRequestAttachmentResult[];
}

export interface ServiceRequestCustomerInfo {
  id: number;
  company_name: string;
  tax_code: string | null;
  address: string;
  assigned_sales_id?: number | null;
}

export interface ServiceRequestItemSummary {
  id: number;
  service_request_item_id: number;
  device_id: number;
  device_name: string;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  internal_code: string | null;
  service_type_id: number;
  service_type_name: string;
  service_kind: string;
  standard_code: string | null;
  procedure_id?: number | null;
  procedure_name?: string | null;
  procedure_code?: string | null;
  master_standard_id?: number | null;
  master_standard_name?: string | null;
  master_standard_code?: string | null;
  technical_note?: string | null;
  status: string;
  initial_inspection?: {
    id: number;
    result: string;
    defect_note: string | null;
    photo_url: string | null;
    customer_written_consent: boolean;
    customer_consent_status: string | null;
    customer_consent_note: string | null;
    customer_consent_file: string | null;
    customer_consented_at: string | null;
    customer_consent_signer_name: string | null;
    customer_consent_method: string | null;
    inspected_at: string;
  } | null;
}

export interface ServiceRequestQuotationSummary {
  id: number;
  quotation_code: string;
  subtotal: number;
  discount_amount: number;
  travel_fee: number;
  total_amount: number;
  estimated_completion_date: string | null;
  status: string;
  customer_reject_reason?: string | null;
  customer_responded_at?: string | null;
  head_sales_note?: string | null;
  head_sales_decision?: string | null;
  head_sales_reviewed_at?: string | null;
  line_items: Array<{
    id: number;
    service_request_item_id: number;
    description: string;
    unit_price: number;
    discount_amount: number;
  }>;
}

export interface ServiceRequestSummary {
  id: number;
  request_code: string;
  customer_id?: number;
  location_type?: string;
  preferred_date?: string | null;
  special_notes?: string | null;
  accessories_note?: string | null;
  status?: string;
  technical_reviewed_by?: number | null;
  technical_reviewer_name?: string | null;
  technical_reviewed_at?: Date | string | null;
  technical_review_note?: string | null;
  created_at?: Date;
  customer: ServiceRequestCustomerInfo;
  items?: ServiceRequestItemSummary[];
  attachments?: CreatedServiceRequestAttachmentResult[];
  latest_quotation?: ServiceRequestQuotationSummary | null;
}

export interface ServiceRequestDetailResult extends ServiceRequestSummary {
  created_by?: number;
  can_edit: boolean;
  can_cancel: boolean;
  attachments: CreatedServiceRequestAttachmentResult[];
  quotations?: ServiceRequestQuotationSummary[];
}

export interface TechnicalAppraisalItemInput {
  service_request_item_id?: number;
  device_id?: number;
  service_type_id?: number;
  procedure_id?: number | null;
  master_standard_id?: number | null;
  technical_note?: string | null;
  feasibility_status: 'Approved' | 'Rejected';
}

export interface ReviewTechnicalAppraisalInput {
  decision: 'Approve' | 'Reject';
  technical_review_note?: string | null;
  items?: TechnicalAppraisalItemInput[];
}

export interface UpdateServiceRequestInput {
  location_type?: ServiceRequestLocationType;
  preferred_date?: string | null;
  special_notes?: string | null;
  accessories_note?: string | null;
  items?: CreateServiceRequestItemInput[];
  attachments?: CreateServiceRequestAttachmentInput[];
}

export const formatServiceRequestCode = (
  id: number,
  date: Date = new Date(),
): string => {
  const year = date.getFullYear();
  return `SR-${year}-${String(id).padStart(3, '0')}`;
};

/**
 * Tìm customer_id liên kết với tài khoản Account hiện tại (hỗ trợ tài khoản khách hàng)
 */
export const resolveAccountCustomerId = async (accountId: number): Promise<number | null> => {
  const account = await dataSource.getRepository(Account).findOne({
    select: { id: true, customer_id: true },
    where: { id: accountId },
  });
  return account?.customer_id ?? null;
};

/**
 * Lấy danh sách các phiếu yêu cầu dịch vụ (id, request_code, location_type, status)
 * kèm thông tin khách hàng (id, company_name, tax_code, address) và các hạng mục dịch vụ (items)
 */
export const listServiceRequests = async (
  customerIdFilter?: number,
  assignedSalesIdFilter?: number,
  customWhere?: Record<string, unknown>,
): Promise<ServiceRequestSummary[]> => {
  const whereClause: Record<string, unknown> = { ...(customWhere || {}) };
  if (customerIdFilter) {
    whereClause.customer_id = customerIdFilter;
  }
  if (assignedSalesIdFilter) {
    whereClause.customer = { assigned_sales_id: assignedSalesIdFilter };
  }

  const requests = await dataSource.getRepository(ServiceRequest).find({
    ...(Object.keys(whereClause).length > 0 ? { where: whereClause } : {}),
    relations: {
      customer: true,
      technical_reviewer: true,
      items: {
        device: true,
        service_type: true,
        procedure: {
          service_type: true,
        },
        master_standard: true,
      },
      quotations: {
        line_items: true,
      },
      attachments: true,
    },
    order: {
      id: 'DESC',
    },
  });

  return requests.map((req) => {
    const sortedQuotations = Array.isArray(req.quotations)
      ? [...req.quotations].sort((a, b) => b.id - a.id)
      : null;
    const visibleQuotations = sortedQuotations
      ? (customerIdFilter
          ? sortedQuotations.filter(
              (q) => q.status !== 'Draft' && q.status !== 'PendingApproval',
            )
          : sortedQuotations)
      : null;
    const targetQuotation = visibleQuotations
      ? (visibleQuotations[0] || null)
      : undefined;

    return {
      id: req.id,
      request_code:
        req.request_code
        || formatServiceRequestCode(
          req.id,
          req.created_at instanceof Date ? req.created_at : new Date(),
        ),
      customer_id: req.customer_id,
      ...(req.location_type ? { location_type: req.location_type } : {}),
      ...(req.preferred_date ? { preferred_date: String(req.preferred_date).slice(0, 10) } : {}),
      ...(req.special_notes ? { special_notes: req.special_notes } : {}),
      ...(req.accessories_note ? { accessories_note: req.accessories_note } : {}),
      ...(req.status ? { status: req.status } : {}),
      technical_reviewed_by: req.technical_reviewed_by ?? null,
      technical_reviewer_name: req.technical_reviewer?.full_name ?? null,
      technical_reviewed_at: req.technical_reviewed_at ?? null,
      technical_review_note: req.technical_review_note ?? null,
      created_at: req.created_at,
      customer: {
        id: req.customer.id,
        company_name: req.customer.company_name,
        tax_code: req.customer.tax_code ?? null,
        address: req.customer.address,
        assigned_sales_id: req.customer.assigned_sales_id ?? null,
      },
      ...(Array.isArray(req.items)
        ? {
            items: req.items.map((item) => ({
              id: item.id,
              service_request_item_id: item.id,
              device_id: item.device_id,
              device_name: item.device?.name ?? `Thiết bị #${item.device_id}`,
              manufacturer: item.device?.manufacturer ?? null,
              model: item.device?.model ?? null,
              serial_number: item.device?.serial_number ?? null,
              internal_code: item.device?.internal_code ?? null,
              service_type_id: item.service_type_id,
              service_type_name: item.service_type?.name ?? `Dịch vụ #${item.service_type_id}`,
              service_kind: item.service_type?.kind ?? 'Calibration',
              standard_code: item.service_type?.standard_code ?? null,
              procedure_id: item.procedure_id ?? null,
              procedure_name: item.procedure
                ? `${item.procedure.service_type?.name || 'Quy trình'} (v${item.procedure.version})`
                : null,
              procedure_code: item.procedure?.service_type?.standard_code ?? null,
              master_standard_id: item.master_standard_id ?? null,
              master_standard_name: item.master_standard?.name ?? null,
              master_standard_code: item.master_standard?.serial_number ?? null,
              technical_note: item.technical_note ?? null,
              status: item.status,
            })),
          }
        : {}),
      ...(Array.isArray(req.attachments) && req.attachments.length > 0
        ? {
            attachments: req.attachments.map((att) => ({
              id: att.id,
              service_request_id: att.service_request_id,
              file_name: att.file_name,
              file_url: att.file_url,
              uploaded_at: att.uploaded_at,
            })),
          }
        : {}),
      ...(targetQuotation !== undefined
        ? {
            latest_quotation: targetQuotation
              ? {
                  id: targetQuotation.id,
                  quotation_code: `QT-${new Date().getFullYear()}-${String(targetQuotation.id).padStart(3, '0')}`,
                  subtotal: Number(targetQuotation.subtotal),
                  discount_amount: Number(targetQuotation.discount_amount),
                  travel_fee: Number(targetQuotation.travel_fee),
                  total_amount: Number(targetQuotation.total_amount),
                  estimated_completion_date: targetQuotation.estimated_completion_date ?? null,
                  status: targetQuotation.status,
                  head_sales_note: targetQuotation.head_sales_note ?? null,
                  head_sales_decision: targetQuotation.head_sales_decision ?? null,
                  head_sales_reviewed_at: targetQuotation.head_sales_reviewed_at
                    ? new Date(targetQuotation.head_sales_reviewed_at).toISOString()
                    : null,
                  line_items: (targetQuotation.line_items ?? []).map((li) => ({
                    id: li.id,
                    service_request_item_id: li.service_request_item_id,
                    description: li.description,
                    unit_price: Number(li.unit_price),
                    discount_amount: Number(li.discount_amount),
                  })),
                }
              : null,
          }
        : {}),
    };
  });
};

/**
 * Lấy chi tiết 1 phiếu yêu cầu dịch vụ (ServiceRequest) theo ID
 */
export const getServiceRequestDetail = async (
  id: number,
  customerIdFilter?: number,
): Promise<ServiceRequestDetailResult> => {
  const req = await dataSource.getRepository(ServiceRequest).findOne({
    where: {
      id,
      ...(customerIdFilter ? { customer_id: customerIdFilter } : {}),
    },
    relations: {
      customer: true,
      technical_reviewer: true,
      items: {
        device: true,
        service_type: true,
        procedure: {
          service_type: true,
        },
        master_standard: true,
      },
      attachments: true,
      quotations: {
        line_items: true,
      },
    },
  });

  if (!req) {
    throw new AppError('Phiếu yêu cầu không tồn tại hoặc bạn không có quyền truy cập.', 404, ERROR_CODES.NOT_FOUND);
  }

  const sortedQuotations = Array.isArray(req.quotations)
    ? [...req.quotations].sort((a, b) => b.id - a.id)
    : [];

  const visibleQuotations = customerIdFilter
    ? sortedQuotations.filter(
        (q) => q.status !== 'Draft' && q.status !== 'PendingApproval',
      )
    : sortedQuotations;

  const targetQuotation = visibleQuotations[0] || null;

  const quotationSummaries = visibleQuotations.map((q) => ({
    id: q.id,
    quotation_code: `QT-${new Date().getFullYear()}-${String(q.id).padStart(3, '0')}`,
    subtotal: Number(q.subtotal),
    discount_amount: Number(q.discount_amount),
    travel_fee: Number(q.travel_fee),
    total_amount: Number(q.total_amount),
    estimated_completion_date: q.estimated_completion_date ?? null,
    status: q.status,
    customer_reject_reason: q.customer_reject_reason ?? null,
    customer_responded_at: q.customer_responded_at
      ? new Date(q.customer_responded_at).toISOString()
      : null,
    head_sales_note: q.head_sales_note ?? null,
    head_sales_decision: q.head_sales_decision ?? null,
    head_sales_reviewed_at: q.head_sales_reviewed_at
      ? new Date(q.head_sales_reviewed_at).toISOString()
      : null,
    line_items: (q.line_items ?? []).map((li) => ({
      id: li.id,
      service_request_item_id: li.service_request_item_id,
      description: li.description,
      unit_price: Number(li.unit_price),
      discount_amount: Number(li.discount_amount),
    })),
  }));

  const canEdit = req.status === 'New' || req.status === 'TechnicalRejected';
  const canCancel = ['New', 'PendingTechnicalReview', 'TechnicallyApproved', 'TechnicalRejected', 'Quoted'].includes(req.status);

  const itemIds = Array.isArray(req.items) ? req.items.map((i) => i.id) : [];
  let inspectionMap = new Map<number, InitialInspection>();
  if (itemIds.length > 0) {
    const inspectionRepo = dataSource.getRepository(InitialInspection);
    if (typeof inspectionRepo?.find === 'function') {
      const inspections = await inspectionRepo.find({
        where: { service_request_item_id: In(itemIds) },
      });
      if (Array.isArray(inspections)) {
        inspectionMap = new Map(inspections.map((insp) => [insp.service_request_item_id, insp]));
      }
    }
  }

  return {
    id: req.id,
    request_code:
      req.request_code
      || formatServiceRequestCode(
        req.id,
        req.created_at instanceof Date ? req.created_at : new Date(),
      ),
    customer_id: req.customer_id,
    created_by: req.created_by,
    location_type: req.location_type,
    preferred_date: req.preferred_date ? String(req.preferred_date).slice(0, 10) : null,
    special_notes: req.special_notes ?? null,
    accessories_note: req.accessories_note ?? null,
    status: req.status,
    technical_reviewed_by: req.technical_reviewed_by ?? null,
    technical_reviewer_name: req.technical_reviewer?.full_name ?? null,
    technical_reviewed_at: req.technical_reviewed_at ?? null,
    technical_review_note: req.technical_review_note ?? null,
    created_at: req.created_at,
    customer: {
      id: req.customer.id,
      company_name: req.customer.company_name,
      tax_code: req.customer.tax_code ?? null,
      address: req.customer.address,
    },
    items: Array.isArray(req.items)
      ? req.items.map((item) => {
          const insp = inspectionMap.get(item.id);
          return {
            id: item.id,
            service_request_item_id: item.id,
            device_id: item.device_id,
            device_name: item.device?.name ?? `Thiết bị #${item.device_id}`,
            manufacturer: item.device?.manufacturer ?? null,
            model: item.device?.model ?? null,
            serial_number: item.device?.serial_number ?? null,
            internal_code: item.device?.internal_code ?? null,
            service_type_id: item.service_type_id,
            service_type_name: item.service_type?.name ?? `Dịch vụ #${item.service_type_id}`,
            service_kind: item.service_type?.kind ?? 'Calibration',
            standard_code: item.service_type?.standard_code ?? null,
            procedure_id: item.procedure_id ?? null,
            procedure_name: item.procedure
              ? `${item.procedure.service_type?.name || 'Quy trình'} (v${item.procedure.version})`
              : null,
            procedure_code: item.procedure?.service_type?.standard_code ?? null,
            master_standard_id: item.master_standard_id ?? null,
            master_standard_name: item.master_standard?.name ?? null,
            master_standard_code: item.master_standard?.serial_number ?? null,
            technical_note: item.technical_note ?? null,
            status: item.status,
            initial_inspection: insp
              ? {
                  id: insp.id,
                  result: insp.result,
                  defect_note: insp.defect_note,
                  photo_url: insp.photo_url,
                  customer_written_consent: insp.customer_written_consent,
                  customer_consent_status: insp.customer_consent_status,
                  customer_consent_note: insp.customer_consent_note,
                  customer_consent_file: insp.customer_consent_file,
                  customer_consented_at: insp.customer_consented_at
                    ? new Date(insp.customer_consented_at).toISOString()
                    : null,
                  customer_consent_signer_name: insp.customer_consent_signer_name,
                  customer_consent_method: insp.customer_consent_method,
                  inspected_at: insp.inspected_at.toISOString(),
                }
              : null,
          };
        })
      : [],
    attachments: Array.isArray(req.attachments)
      ? req.attachments.map((att) => ({
          id: att.id,
          service_request_id: att.service_request_id,
          file_name: att.file_name,
          file_url: att.file_url,
          uploaded_at: att.uploaded_at,
        }))
      : [],
    latest_quotation: targetQuotation
      ? quotationSummaries.find((q) => q.id === targetQuotation.id) || null
      : null,
    quotations: quotationSummaries,
    can_edit: canEdit,
    can_cancel: canCancel,
  };
};

/**
 * Hủy phiếu yêu cầu dịch vụ (chỉ cho phép khi status là 'New' hoặc 'Quoted')
 */
export const cancelServiceRequest = async (
  id: number,
  reason?: string | null,
  customerIdFilter?: number,
): Promise<ServiceRequestDetailResult> => {
  const serviceRequestRepo = dataSource.getRepository(ServiceRequest);
  const req = await serviceRequestRepo.findOne({
    where: {
      id,
      ...(customerIdFilter ? { customer_id: customerIdFilter } : {}),
    },
  });

  if (!req) {
    throw new AppError('Phiếu yêu cầu không tồn tại hoặc bạn không có quyền truy cập.', 404, ERROR_CODES.NOT_FOUND);
  }

  if (req.status === 'Cancelled') {
    throw new AppError('Phiếu yêu cầu đã được hủy trước đó.', 400, ERROR_CODES.BAD_REQUEST);
  }

  if (!['New', 'Quoted'].includes(req.status)) {
    throw new AppError(
      `Không thể hủy phiếu yêu cầu ở trạng thái "${req.status}". Chỉ có thể hủy khi ở trạng thái Mới tạo hoặc Chờ báo giá.`,
      400,
      ERROR_CODES.BAD_REQUEST,
    );
  }

  req.status = 'Cancelled';
  if (reason && reason.trim()) {
    const formattedReason = `[Hủy yêu cầu: ${reason.trim()}]`;
    req.special_notes = req.special_notes
      ? `${req.special_notes}\n${formattedReason}`
      : formattedReason;
  }

  await serviceRequestRepo.save(req);
  return getServiceRequestDetail(id, customerIdFilter);
};

/**
 * Chỉnh sửa thông tin phiếu yêu cầu (chỉ cho phép khi status là 'New')
 */
export const updateServiceRequest = async (
  id: number,
  input: UpdateServiceRequestInput,
  customerIdFilter?: number,
): Promise<ServiceRequestDetailResult> => {
  const serviceRequestRepo = dataSource.getRepository(ServiceRequest);
  const req = await serviceRequestRepo.findOne({
    where: {
      id,
      ...(customerIdFilter ? { customer_id: customerIdFilter } : {}),
    },
  });

  if (!req) {
    throw new AppError('Phiếu yêu cầu không tồn tại hoặc bạn không có quyền truy cập.', 404, ERROR_CODES.NOT_FOUND);
  }

  if (req.status !== 'New') {
    throw new AppError('Chỉ có thể chỉnh sửa phiếu yêu cầu khi đang ở trạng thái Mới tạo (New).', 400, ERROR_CODES.BAD_REQUEST);
  }

  if (input.location_type) {
    req.location_type = input.location_type;
  }

  if (input.preferred_date !== undefined) {
    req.preferred_date = input.preferred_date ? input.preferred_date.trim() : null;
  }

  if (input.special_notes !== undefined) {
    req.special_notes = input.special_notes ? input.special_notes.trim() : null;
  }

  if (input.accessories_note !== undefined) {
    req.accessories_note = input.accessories_note ? input.accessories_note.trim() : null;
  }

  if (Array.isArray(input.items) && input.items.length > 0) {
    const uniqueDeviceIds = [...new Set(input.items.map((item) => item.device_id))];
    const deviceRepo = dataSource.getRepository(Device);
    const devices = await deviceRepo.find({
      select: { id: true, customer_id: true, name: true },
      where: { id: In(uniqueDeviceIds) },
    });

    if (devices.length !== uniqueDeviceIds.length) {
      throw new AppError('Một hoặc nhiều thiết bị không tìm thấy.', 404, ERROR_CODES.NOT_FOUND);
    }

    const invalidOwner = devices.find((d) => d.customer_id !== req.customer_id);
    if (invalidOwner) {
      throw new AppError('Tất cả thiết bị phải thuộc về khách hàng sở hữu.', 400, ERROR_CODES.VALIDATION_ERROR);
    }

    const serviceTypeRepo = dataSource.getRepository(ServiceType);
    const itemsNeedingServiceType = input.items.filter((item) => !item.service_type_id);
    if (itemsNeedingServiceType.length > 0) {
      const defaultCalibService = (await serviceTypeRepo.findOne({
        where: { status: 'Active', kind: 'Calibration' },
        order: { id: 'ASC' },
      })) || (await serviceTypeRepo.findOne({
        where: { status: 'Active' },
        order: { id: 'ASC' },
      }));

      const defaultVerifService = (await serviceTypeRepo.findOne({
        where: { status: 'Active', kind: 'Verification' },
        order: { id: 'ASC' },
      })) || defaultCalibService;

      const fallbackCalibId = defaultCalibService?.id || 1;
      const fallbackVerifId = defaultVerifService?.id || fallbackCalibId;

      const deviceMap = new Map(devices.map((d) => [d.id, d]));
      for (const item of input.items) {
        if (!item.service_type_id) {
          const dev = deviceMap.get(item.device_id);
          item.service_type_id = dev?.is_group2 ? fallbackVerifId : fallbackCalibId;
        }
      }
    }

    const uniqueServiceTypeIds = [...new Set(input.items.map((item) => item.service_type_id!))];
    const serviceTypes = await serviceTypeRepo.find({
      relations: { calibration_procedures: true },
      where: { id: In(uniqueServiceTypeIds) },
    });

    if (serviceTypes.length !== uniqueServiceTypeIds.length) {
      throw new AppError('Một hoặc nhiều loại dịch vụ không tìm thấy.', 404, ERROR_CODES.NOT_FOUND);
    }

    for (const st of serviceTypes) {
      const val = buildServiceTypeValidation(st);
      if (!val.is_valid) {
        throw new AppError(val.blocked_reason || `Dịch vụ "${st.name}" không hợp lệ.`, 400, ERROR_CODES.VALIDATION_ERROR);
      }
    }

    const deviceMap = new Map(devices.map((d) => [d.id, d]));
    const serviceTypeMap = new Map(serviceTypes.map((st) => [st.id, st]));
    for (const item of input.items) {
      const dev = deviceMap.get(item.device_id);
      const st = serviceTypeMap.get(item.service_type_id!);
      if (dev?.is_group2 && st?.kind !== 'Verification') {
        throw new AppError(
          `Thiết bị "${dev.name}" thuộc phương tiện đo nhóm 2, bắt buộc phải chọn dịch vụ Kiểm định (Verification).`,
          400,
          ERROR_CODES.VALIDATION_ERROR,
          { device_id: dev.id, service_type_id: st?.id, service_kind: st?.kind },
        );
      }
    }

    const itemRepo = dataSource.getRepository(ServiceRequestItem);
    await itemRepo.delete({ service_request_id: req.id });

    const newItems = input.items.map((item) =>
      itemRepo.create({
        service_request_id: req.id,
        device_id: item.device_id,
        service_type_id: item.service_type_id!,
        status: 'Pending',
      }),
    );
    await itemRepo.save(newItems);
  }

  if (Array.isArray(input.attachments) && input.attachments.length > 0) {
    const attachmentRepo = dataSource.getRepository(Attachment);
    const newAttachments = input.attachments.map((att) =>
      attachmentRepo.create({
        service_request_id: req.id,
        file_name: att.file_name,
        file_url: att.file_url,
      }),
    );
    await attachmentRepo.save(newAttachments);
  }

  await serviceRequestRepo.save(req);
  return getServiceRequestDetail(id, customerIdFilter);
};

/**
 * Tạo phiếu yêu cầu dịch vụ (ServiceRequest) và danh sách hạng mục (ServiceRequestItem)
 * với đầy đủ bước kiểm tra khách hàng, quyền sở hữu thiết bị và tính hợp lệ của dịch vụ.
 */
export const createServiceRequest = async (
  input: CreateServiceRequestInput,
): Promise<CreatedServiceRequestResult> => {
  const {
    request_code: rawRequestCode,
    customer_id: customerId,
    created_by: createdBy,
    created_by_role: createdByRole,
    location_type: locationType,
    preferred_date: rawPreferredDate,
    special_notes: rawSpecialNotes,
    accessories_note: rawAccessoriesNote,
    items,
    attachments = [],
  } = input;
  const customRequestCode = rawRequestCode?.trim() || null;

  if (customRequestCode && !REQUEST_CODE_REGEX.test(customRequestCode)) {
    throw new AppError(
      'Invalid request_code format. Expected format: SR-YYYY-XXX (e.g. SR-2026-088).',
      400,
      ERROR_CODES.BAD_REQUEST,
    );
  }

  // 1. Kiểm tra khách hàng tồn tại & quyền phụ trách của nhân viên Sales
  const customerRepo = dataSource.getRepository(Customer);
  const customer = await customerRepo.findOne({
    select: { id: true, company_name: true, assigned_sales_id: true },
    where: { id: customerId },
  });

  if (!customer) {
    throw new AppError('Customer not found.', 404, ERROR_CODES.NOT_FOUND);
  }

  const normalizedRole = String(createdByRole || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (normalizedRole === 'sales' && customer.assigned_sales_id !== createdBy) {
    throw new AppError(
      `Khách hàng "${customer.company_name}" chưa được Trưởng phòng Kinh doanh (HeadSales) phân công cho bạn phụ trách. Nhân viên Sales chỉ được phép tạo yêu cầu cho các khách hàng đã được gán.`,
      403,
      ERROR_CODES.FORBIDDEN,
    );
  }

  // 2. Kiểm tra tất cả thiết bị tồn tại và thuộc về đúng khách hàng
  const uniqueDeviceIds = [...new Set(items.map((item) => item.device_id))];
  const deviceRepo = dataSource.getRepository(Device);
  const devices = await deviceRepo.find({
    select: {
      id: true,
      customer_id: true,
      name: true,
    },
    where: {
      id: In(uniqueDeviceIds),
    },
  });

  if (devices.length !== uniqueDeviceIds.length) {
    const foundIds = new Set(devices.map((device) => device.id));
    const missingDeviceIds = uniqueDeviceIds.filter((id) => !foundIds.has(id));
    throw new AppError(
      'One or more devices were not found.',
      404,
      ERROR_CODES.NOT_FOUND,
      { missing_device_ids: missingDeviceIds },
    );
  }

  const invalidOwnerDevices = devices.filter(
    (device) => device.customer_id !== customerId,
  );
  if (invalidOwnerDevices.length > 0) {
    throw new AppError(
      'All selected devices must belong to the specified customer.',
      400,
      ERROR_CODES.VALIDATION_ERROR,
      {
        invalid_device_ids: invalidOwnerDevices.map((device) => device.id),
      },
    );
  }

  const deviceMap = new Map(devices.map((d) => [d.id, d]));
  const serviceTypeRepo = dataSource.getRepository(ServiceType);

  // 3. Nếu có item chưa có service_type_id (do Sale chỉ chọn thiết bị, để Trưởng phòng Kỹ thuật gán SOP),
  // tự động gán loại dịch vụ mặc định theo nhóm thiết bị (Nhóm 2: Verification, thông thường: Calibration)
  const itemsNeedingServiceType = items.filter((item) => !item.service_type_id);
  if (itemsNeedingServiceType.length > 0) {
    const defaultCalibService = (await serviceTypeRepo.findOne({
      where: { status: 'Active', kind: 'Calibration' },
      order: { id: 'ASC' },
    })) || (await serviceTypeRepo.findOne({
      where: { status: 'Active' },
      order: { id: 'ASC' },
    }));

    const defaultVerifService = (await serviceTypeRepo.findOne({
      where: { status: 'Active', kind: 'Verification' },
      order: { id: 'ASC' },
    })) || defaultCalibService;

    const fallbackCalibId = defaultCalibService?.id || 1;
    const fallbackVerifId = defaultVerifService?.id || fallbackCalibId;

    for (const item of items) {
      if (!item.service_type_id) {
        const dev = deviceMap.get(item.device_id);
        item.service_type_id = dev?.is_group2 ? fallbackVerifId : fallbackCalibId;
      }
    }
  }

  // 3.1. Kiểm tra tất cả loại dịch vụ tồn tại, đang Active và có quy trình kỹ thuật Active
  const uniqueServiceTypeIds = [...new Set(items.map((item) => item.service_type_id!))];
  const serviceTypes = await serviceTypeRepo.find({
    select: {
      id: true,
      name: true,
      kind: true,
      field: true,
      standard_code: true,
      measuring_range: true,
      description: true,
      status: true,
      calibration_procedures: {
        id: true,
        version: true,
        status: true,
      },
    },
    where: {
      id: In(uniqueServiceTypeIds),
    },
    relations: {
      calibration_procedures: true,
    },
  });

  if (serviceTypes.length !== uniqueServiceTypeIds.length) {
    const foundServiceTypeIds = new Set(serviceTypes.map((st) => st.id));
    const missingServiceTypeIds = uniqueServiceTypeIds.filter(
      (id) => !foundServiceTypeIds.has(id),
    );
    throw new AppError(
      'One or more service types were not found.',
      404,
      ERROR_CODES.NOT_FOUND,
      { missing_service_type_ids: missingServiceTypeIds },
    );
  }

  const validatedServiceTypes = serviceTypes.map(buildServiceTypeValidation);
  const invalidServiceTypes = validatedServiceTypes.filter((st) => !st.is_valid);

  if (invalidServiceTypes.length > 0) {
    const firstInvalid = invalidServiceTypes[0];
    throw new AppError(
      `Dịch vụ "${firstInvalid.name}" không hợp lệ: ${firstInvalid.blocked_reason}`,
      400,
      ERROR_CODES.VALIDATION_ERROR,
      {
        invalid_service_types: invalidServiceTypes.map((st) => ({
          id: st.id,
          name: st.name,
          errors: st.errors,
        })),
      },
    );
  }

  // 3.2. Ràng buộc thiết bị nhóm 2 (is_group2) chỉ được chọn dịch vụ Kiểm định (Verification)
  const serviceTypeMap = new Map(serviceTypes.map((st) => [st.id, st]));
  for (const item of items) {
    const dev = deviceMap.get(item.device_id);
    const st = serviceTypeMap.get(item.service_type_id!);
    if (dev?.is_group2 && st?.kind !== 'Verification') {
      throw new AppError(
        `Thiết bị "${dev.name}" thuộc phương tiện đo nhóm 2, bắt buộc phải chọn dịch vụ Kiểm định (Verification).`,
        400,
        ERROR_CODES.VALIDATION_ERROR,
        {
          device_id: dev.id,
          device_name: dev.name,
          is_group2: true,
          service_type_id: st?.id,
          service_name: st?.name,
          service_kind: st?.kind,
        },
      );
    }
  }

  // 4. Lưu phiếu yêu cầu và các hạng mục dịch vụ
  const persistRequest = async (
    getRepository: typeof dataSource.getRepository,
  ): Promise<CreatedServiceRequestResult> => {
    const serviceRequestRepo = getRepository(ServiceRequest);
    const serviceRequestItemRepo = getRepository(ServiceRequestItem);

    const serviceRequestEntity = serviceRequestRepo.create({
      request_code: customRequestCode,
      customer_id: customerId,
      created_by: createdBy,
      location_type: locationType,
      preferred_date: rawPreferredDate ? rawPreferredDate.trim() : null,
      special_notes: rawSpecialNotes ? rawSpecialNotes.trim() : null,
      accessories_note: rawAccessoriesNote ? rawAccessoriesNote.trim() : null,
      status: 'PendingTechnicalReview',
    });

    const savedRequest = await serviceRequestRepo.save(serviceRequestEntity);
    const createdAtDate =
      savedRequest.created_at instanceof Date ? savedRequest.created_at : new Date();
    const requestCode =
      customRequestCode
      || savedRequest.request_code
      || formatServiceRequestCode(savedRequest.id, createdAtDate);

    if (savedRequest.request_code !== requestCode) {
      savedRequest.request_code = requestCode;
      await serviceRequestRepo.save(savedRequest);
    }

    const itemEntities = items.map((item) =>
      serviceRequestItemRepo.create({
        service_request_id: savedRequest.id,
        device_id: item.device_id,
        service_type_id: item.service_type_id,
        status: 'Pending',
      }),
    );

    const savedItems = await serviceRequestItemRepo.save(itemEntities);

    let savedAttachments: Attachment[] = [];
    if (attachments.length > 0) {
      const attachmentRepo = getRepository(Attachment);
      const attachmentEntities = attachments.map((att) =>
        attachmentRepo.create({
          service_request_id: savedRequest.id,
          file_name: att.file_name,
          file_url: att.file_url,
        }),
      );
      savedAttachments = await attachmentRepo.save(attachmentEntities);
    }

    return {
      id: savedRequest.id,
      request_code: requestCode,
      customer_id: savedRequest.customer_id,
      created_by: savedRequest.created_by,
      location_type: savedRequest.location_type,
      preferred_date: savedRequest.preferred_date
        ? String(savedRequest.preferred_date).slice(0, 10)
        : null,
      special_notes: savedRequest.special_notes ?? null,
      accessories_note: savedRequest.accessories_note ?? null,
      status: savedRequest.status,
      created_at: savedRequest.created_at,
      items: savedItems.map((savedItem) => ({
        id: savedItem.id,
        service_request_id: savedItem.service_request_id,
        device_id: savedItem.device_id,
        service_type_id: savedItem.service_type_id,
        status: savedItem.status,
      })),
      ...(savedAttachments.length > 0
        ? {
            attachments: savedAttachments.map((att) => ({
              id: att.id,
              service_request_id: att.service_request_id,
              file_name: att.file_name,
              file_url: att.file_url,
              uploaded_at: att.uploaded_at,
            })),
          }
        : {}),
    };
  };

  if (typeof dataSource.transaction === 'function') {
    return dataSource.transaction(async (manager) =>
      persistRequest(manager.getRepository.bind(manager)),
    );
  }

  return persistRequest(dataSource.getRepository.bind(dataSource));
};

/**
 * Gửi phiếu yêu cầu sang Trưởng phòng Kỹ thuật thẩm định (chuyển sang 'PendingTechnicalReview')
 */
export const submitForTechnicalAppraisal = async (
  id: number,
  actorId?: number,
  note?: string,
): Promise<ServiceRequestDetailResult> => {
  const serviceRequestRepo = dataSource.getRepository(ServiceRequest);
  const itemRepo = dataSource.getRepository(ServiceRequestItem);
  const req = await serviceRequestRepo.findOne({
    where: { id },
  });

  if (!req) {
    throw new AppError('Phiếu yêu cầu không tồn tại.', 404, ERROR_CODES.NOT_FOUND);
  }

  if (req.status !== 'New' && req.status !== 'TechnicalRejected') {
    throw new AppError(
      `Không thể gửi thẩm định cho phiếu yêu cầu đang ở trạng thái "${req.status}".`,
      400,
      ERROR_CODES.BAD_REQUEST,
    );
  }

  const itemsCount = await itemRepo.count({ where: { service_request_id: id } });
  if (itemsCount === 0) {
    throw new AppError('Phiếu yêu cầu không có thiết bị nào để thẩm định.', 400, ERROR_CODES.BAD_REQUEST);
  }

  let specialNotes = req.special_notes;
  if (note && note.trim()) {
    const formatted = `[Gửi Kỹ thuật thẩm định: ${note.trim()}]`;
    specialNotes = specialNotes ? `${specialNotes}\n${formatted}` : formatted;
  }

  await serviceRequestRepo.update(id, {
    status: 'PendingTechnicalReview',
    special_notes: specialNotes,
  });

  return getServiceRequestDetail(id);
};

/**
 * Trưởng phòng Kỹ thuật thẩm định và gán Quy trình (Procedure) + Chuẩn đối chứng (Master Standard)
 */
export const reviewTechnicalAppraisal = async (
  id: number,
  input: ReviewTechnicalAppraisalInput,
  reviewerId: number,
): Promise<ServiceRequestDetailResult> => {
  const serviceRequestRepo = dataSource.getRepository(ServiceRequest);
  const itemRepo = dataSource.getRepository(ServiceRequestItem);

  const req = await serviceRequestRepo.findOne({
    where: { id },
  });

  if (!req) {
    throw new AppError('Phiếu yêu cầu không tồn tại.', 404, ERROR_CODES.NOT_FOUND);
  }

  if (req.status !== 'PendingTechnicalReview') {
    throw new AppError(
      `Phiếu yêu cầu đang ở trạng thái "${req.status}". Chỉ có thể thẩm định khi đơn ở trạng thái "Chờ kỹ thuật thẩm định" (PendingTechnicalReview).`,
      400,
      ERROR_CODES.BAD_REQUEST,
    );
  }

  const existingItems = await itemRepo.find({ where: { service_request_id: id } });
  const { decision, technical_review_note, items } = input;

  if (decision === 'Reject') {
    for (const item of existingItems) {
      await itemRepo.update(item.id, { status: 'TechnicalRejected' });
    }

    await serviceRequestRepo.update(id, {
      status: 'TechnicalRejected',
      technical_reviewed_by: reviewerId,
      technical_reviewed_at: new Date(),
      technical_review_note: technical_review_note || 'Kỹ thuật từ chối yêu cầu do không khả thi/không đáp ứng chuẩn đo.',
    });
    return getServiceRequestDetail(id);
  }

  // Decision === 'Approve'
  if (items && Array.isArray(items)) {
    const itemMap = new Map(existingItems.map((i) => [i.id, i]));
    const procRepo = dataSource.getRepository(CalibrationProcedure);
    const receivedItemIds = new Set<number>();

    for (const itemInput of items) {
      if (itemInput.service_request_item_id && itemMap.has(itemInput.service_request_item_id)) {
        receivedItemIds.add(itemInput.service_request_item_id);
        const targetItem = itemMap.get(itemInput.service_request_item_id)!;
        let serviceTypeId = targetItem.service_type_id;

        if (itemInput.procedure_id) {
          const proc = await procRepo.findOne({ where: { id: itemInput.procedure_id } });
          if (proc?.service_type_id) {
            serviceTypeId = proc.service_type_id;
          }
        }

        await itemRepo.update(targetItem.id, {
          service_request_id: id,
          service_type_id: serviceTypeId,
          procedure_id: itemInput.procedure_id || null,
          master_standard_id: itemInput.master_standard_id || null,
          technical_note: itemInput.technical_note !== undefined ? itemInput.technical_note : targetItem.technical_note,
          status: itemInput.feasibility_status === 'Rejected' ? 'TechnicalRejected' : 'TechnicallyApproved',
        });
      } else if (itemInput.device_id && itemInput.procedure_id) {
        // Trưởng phòng Kỹ thuật bốc thêm Quy trình (SOP) cho thiết bị
        const proc = await procRepo.findOne({ where: { id: itemInput.procedure_id } });
        const serviceTypeId = proc?.service_type_id || itemInput.service_type_id || 1;

        const insertRes = await itemRepo.insert({
          service_request_id: id,
          device_id: itemInput.device_id,
          service_type_id: serviceTypeId,
          procedure_id: itemInput.procedure_id,
          master_standard_id: itemInput.master_standard_id || null,
          technical_note: itemInput.technical_note || null,
          status: itemInput.feasibility_status === 'Rejected' ? 'TechnicalRejected' : 'TechnicallyApproved',
        });
        const newId = insertRes.identifiers[0]?.id;
        if (newId) receivedItemIds.add(newId);
      }
    }

    // Xoá những hạng mục mà Kỹ thuật trưởng đã xoá khỏi danh sách thẩm định (nếu có)
    for (const oldItem of existingItems) {
      if (!receivedItemIds.has(oldItem.id)) {
        await itemRepo.delete(oldItem.id);
      }
    }
  }

  const hasApprovedItem = items && items.some((i) => i.feasibility_status === 'Approved');
  await serviceRequestRepo.update(id, {
    status: hasApprovedItem ? 'TechnicallyApproved' : 'TechnicalRejected',
    technical_reviewed_by: reviewerId,
    technical_reviewed_at: new Date(),
    technical_review_note: technical_review_note || (hasApprovedItem ? 'Đã thẩm định và xác nhận phương án kỹ thuật khả thi.' : 'Không khả thi về mặt kỹ thuật.'),
  });

  return getServiceRequestDetail(id);
};

/**
 * Lấy danh sách các phiếu yêu cầu phục vụ màn hình Thẩm định kỹ thuật của Head of Tech
 */
export const listTechnicalAppraisals = async (statusFilter?: string): Promise<ServiceRequestSummary[]> => {
  let customWhere: Record<string, unknown> | undefined;
  if (statusFilter === 'pending') {
    customWhere = { status: In(['PendingTechnicalReview', 'New']) };
  } else if (statusFilter === 'approved') {
    customWhere = { status: 'TechnicallyApproved' };
  } else if (statusFilter === 'rejected') {
    customWhere = { status: 'TechnicalRejected' };
  } else {
    customWhere = { status: In(['PendingTechnicalReview', 'New', 'TechnicallyApproved', 'TechnicalRejected']) };
  }

  return listServiceRequests(undefined, undefined, customWhere);
};


