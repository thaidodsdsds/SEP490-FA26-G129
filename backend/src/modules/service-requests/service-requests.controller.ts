import type { RequestHandler } from 'express';
import { ERROR_CODES } from '../../common/constants.js';
import { AppError } from '../../common/errors.js';
import { buildSuccessResponse } from '../../common/response.js';
import {
  ALLOWED_LOCATION_TYPES,
  cancelServiceRequest,
  type CreateServiceRequestAttachmentInput,
  type CreateServiceRequestItemInput,
  createServiceRequest,
  getServiceRequestDetail,
  listServiceRequests,
  listTechnicalAppraisals,
  REQUEST_CODE_REGEX,
  resolveAccountCustomerId,
  reviewTechnicalAppraisal,
  type ServiceRequestLocationType,
  submitForTechnicalAppraisal,
  type TechnicalAppraisalItemInput,
  updateServiceRequest,
  type UpdateServiceRequestInput,
} from './service-requests.service.js';

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

/**
 * Chuẩn hóa danh sách items từ request body:
 * Hỗ trợ cả 2 dạng:
 * - [{ device_id: 1, service_type_id: 2 }]
 * - [{ device_id: 1, service_type_ids: [2, 3] }]
 */
const parseRequestItems = (rawItems: unknown): CreateServiceRequestItemInput[] => {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new AppError(
      'At least one device and service type item is required.',
      400,
      ERROR_CODES.BAD_REQUEST,
    );
  }

  const normalizedItems: CreateServiceRequestItemInput[] = [];

  for (const entry of rawItems) {
    if (typeof entry !== 'object' || entry === null) {
      throw new AppError(
        'Each item must be a valid object.',
        400,
        ERROR_CODES.BAD_REQUEST,
      );
    }

    const record = entry as Record<string, unknown>;
    const deviceId = Number(record.device_id);

    if (!isPositiveInteger(deviceId)) {
      throw new AppError(
        'Each item must have a valid positive integer device_id.',
        400,
        ERROR_CODES.BAD_REQUEST,
      );
    }

    if (Array.isArray(record.service_type_ids) && record.service_type_ids.length > 0) {
      for (const rawServiceId of record.service_type_ids) {
        const serviceTypeId = Number(rawServiceId);
        if (!isPositiveInteger(serviceTypeId)) {
          throw new AppError(
            'Each service_type_id must be a positive integer.',
            400,
            ERROR_CODES.BAD_REQUEST,
          );
        }
        normalizedItems.push({
          device_id: deviceId,
          service_type_id: serviceTypeId,
        });
      }
    } else if (
      record.service_type_id !== undefined &&
      record.service_type_id !== null &&
      record.service_type_id !== ''
    ) {
      const serviceTypeId = Number(record.service_type_id);
      if (!isPositiveInteger(serviceTypeId)) {
        throw new AppError(
          'Each service_type_id must be a positive integer.',
          400,
          ERROR_CODES.BAD_REQUEST,
        );
      }
      normalizedItems.push({
        device_id: deviceId,
        service_type_id: serviceTypeId,
      });
    } else {
      // Sale only selected the device without choosing service type
      normalizedItems.push({
        device_id: deviceId,
      });
    }
  }

  // Kiểm tra trùng lặp: nếu có service_type_id thì check theo cặp (device_id, service_type_id), nếu không thì theo device_id
  const seenKeys = new Set<string>();
  for (const item of normalizedItems) {
    const key = item.service_type_id !== undefined
      ? `${item.device_id}:${item.service_type_id}`
      : `${item.device_id}`;
    if (seenKeys.has(key)) {
      throw new AppError(
        item.service_type_id !== undefined
          ? 'Duplicate device and service type combination in request items.'
          : 'Duplicate device in request items.',
        400,
        ERROR_CODES.BAD_REQUEST,
      );
    }
    seenKeys.add(key);
  }

  return normalizedItems;
};

/**
 * Chuẩn hóa danh sách tệp đính kèm (attachments) tùy chọn
 */
const parseRequestAttachments = (
  rawAttachments: unknown,
): CreateServiceRequestAttachmentInput[] => {
  if (rawAttachments === undefined || rawAttachments === null) {
    return [];
  }

  if (!Array.isArray(rawAttachments)) {
    throw new AppError(
      'attachments must be an array.',
      400,
      ERROR_CODES.BAD_REQUEST,
    );
  }

  return rawAttachments.map((entry) => {
    if (typeof entry !== 'object' || entry === null) {
      throw new AppError(
        'Each attachment must be an object with file_name and file_url.',
        400,
        ERROR_CODES.BAD_REQUEST,
      );
    }
    const record = entry as Record<string, unknown>;
    const fileName = typeof record.file_name === 'string' ? record.file_name.trim() : '';
    const fileUrl = typeof record.file_url === 'string' ? record.file_url.trim() : '';

    if (!fileName || !fileUrl) {
      throw new AppError(
        'Each attachment requires non-empty file_name and file_url.',
        400,
        ERROR_CODES.BAD_REQUEST,
      );
    }

    return {
      file_name: fileName.slice(0, 255),
      file_url: fileUrl,
    };
  });
};

/**
 * Controller lấy danh sách phiếu yêu cầu dịch vụ kèm thông tin công ty, mã số thuế và địa chỉ (GET /api/v1/service-requests)
 */
export const getServiceRequestsHandler: RequestHandler = async (req, res, next) => {
  try {
    const authUser =
      typeof req.user === 'object' && req.user !== null
        ? (req.user as { id?: unknown; role?: unknown; customer_id?: unknown })
        : {};

    const normalizedRole = String(authUser.role || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    let customerIdFilter: number | undefined;
    let assignedSalesIdFilter: number | undefined;

    if (normalizedRole === 'customer') {
      const tokenCustomerId = Number(authUser.customer_id);
      const resolvedId = isPositiveInteger(tokenCustomerId)
        ? tokenCustomerId
        : await resolveAccountCustomerId(Number(authUser.id));

      if (!resolvedId) {
        return res.status(200).json(buildSuccessResponse([]));
      }
      customerIdFilter = resolvedId;
    } else if (normalizedRole === 'sales') {
      const salesAccountId = Number(authUser.id);
      if (isPositiveInteger(salesAccountId)) {
        assignedSalesIdFilter = salesAccountId;
      }
    }

    const serviceRequests = await listServiceRequests(customerIdFilter, assignedSalesIdFilter);
    return res.status(200).json(buildSuccessResponse(serviceRequests));
  } catch (error) {
    return next(error);
  }
};

/**
 * Controller tạo mới phiếu yêu cầu dịch vụ (POST /api/v1/service-requests)
 * Hỗ trợ cả Nhân viên Sales (truyền customer_id) và Khách hàng (tự động lấy customer_id từ tài khoản đăng nhập)
 */
export const createServiceRequestHandler: RequestHandler = async (req, res, next) => {
  try {
    const authUser =
      typeof req.user === 'object' && req.user !== null
        ? (req.user as { id?: unknown; role?: unknown; customer_id?: unknown })
        : {};

    const userId = Number(authUser.id);
    if (!isPositiveInteger(userId)) {
      return next(
        new AppError('Authenticated user ID is missing or invalid.', 401, ERROR_CODES.UNAUTHORIZED),
      );
    }

    const {
      request_code,
      customer_id,
      location_type,
      preferred_date,
      special_notes,
      accessories_note,
      items,
      attachments,
    } = (req.body ?? {}) as Record<string, unknown>;
    const isCustomerRole = String(authUser.role || '').toLowerCase() === 'customer';

    let customerId = Number(customer_id);
    if (isCustomerRole) {
      const accountCustomerId =
        (await resolveAccountCustomerId(userId)) ?? Number(authUser.customer_id);
      if (!isPositiveInteger(accountCustomerId)) {
        return next(
          new AppError(
            'Tài khoản khách hàng chưa được liên kết với thông tin doanh nghiệp. Vui lòng cập nhật thông tin công ty trước khi tạo yêu cầu.',
            400,
            ERROR_CODES.VALIDATION_ERROR,
          ),
        );
      }
      if (isPositiveInteger(customerId) && customerId !== accountCustomerId) {
        return next(
          new AppError(
            'Bạn chỉ có thể tạo phiếu yêu cầu cho doanh nghiệp của mình.',
            403,
            ERROR_CODES.FORBIDDEN,
          ),
        );
      }
      customerId = accountCustomerId;
    } else if (!isPositiveInteger(customerId)) {
      return next(
        new AppError('Invalid customer ID.', 400, ERROR_CODES.BAD_REQUEST),
      );
    }

    let normalizedRequestCode: string | null = null;
    if (request_code !== undefined && request_code !== null && String(request_code).trim() !== '') {
      normalizedRequestCode = String(request_code).trim();
      if (!REQUEST_CODE_REGEX.test(normalizedRequestCode)) {
        return next(
          new AppError(
            'Invalid request_code format. Expected format: SR-YYYY-XXX (e.g. SR-2026-088).',
            400,
            ERROR_CODES.BAD_REQUEST,
          ),
        );
      }
    }

    if (
      typeof location_type !== 'string'
      || !ALLOWED_LOCATION_TYPES.includes(location_type as ServiceRequestLocationType)
    ) {
      return next(
        new AppError(
          `Invalid location_type. Allowed values: ${ALLOWED_LOCATION_TYPES.join(', ')}.`,
          400,
          ERROR_CODES.BAD_REQUEST,
        ),
      );
    }

    let normalizedPreferredDate: string | null = null;
    if (preferred_date !== undefined && preferred_date !== null && String(preferred_date).trim() !== '') {
      normalizedPreferredDate = String(preferred_date).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedPreferredDate) || Number.isNaN(Date.parse(normalizedPreferredDate))) {
        return next(
          new AppError(
            'Invalid preferred_date format. Expected format: YYYY-MM-DD.',
            400,
            ERROR_CODES.BAD_REQUEST,
          ),
        );
      }
    }

    const normalizedSpecialNotes =
      typeof special_notes === 'string' && special_notes.trim() !== ''
        ? special_notes.trim()
        : null;
    const normalizedAccessoriesNote =
      typeof accessories_note === 'string' && accessories_note.trim() !== ''
        ? accessories_note.trim()
        : null;

    const normalizedItems = parseRequestItems(items);
    const normalizedAttachments = parseRequestAttachments(attachments);

    const created = await createServiceRequest({
      request_code: normalizedRequestCode,
      customer_id: customerId,
      created_by: userId,
      created_by_role: String(authUser.role || ''),
      location_type: location_type as ServiceRequestLocationType,
      preferred_date: normalizedPreferredDate,
      special_notes: normalizedSpecialNotes,
      accessories_note: normalizedAccessoriesNote,
      items: normalizedItems,
      attachments: normalizedAttachments,
    });

    return res.status(201).json(buildSuccessResponse(created));
  } catch (error) {
    return next(error);
  }
};

/**
 * Controller xem chi tiết 1 phiếu yêu cầu (GET /api/v1/service-requests/:id)
 */
export const getServiceRequestDetailHandler: RequestHandler = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!isPositiveInteger(id)) {
      return next(new AppError('Mã phiếu yêu cầu không hợp lệ.', 400, ERROR_CODES.BAD_REQUEST));
    }

    const authUser =
      typeof req.user === 'object' && req.user !== null
        ? (req.user as { id?: unknown; role?: unknown; customer_id?: unknown })
        : {};

    let customerIdFilter: number | undefined;
    if (String(authUser.role || '').toLowerCase() === 'customer') {
      const tokenCustomerId = Number(authUser.customer_id);
      const resolvedId = isPositiveInteger(tokenCustomerId)
        ? tokenCustomerId
        : await resolveAccountCustomerId(Number(authUser.id));

      if (!resolvedId) {
        return next(new AppError('Không tìm thấy tài khoản doanh nghiệp liên kết.', 404, ERROR_CODES.NOT_FOUND));
      }
      customerIdFilter = resolvedId;
    }

    const detail = await getServiceRequestDetail(id, customerIdFilter);
    return res.status(200).json(buildSuccessResponse(detail));
  } catch (error) {
    return next(error);
  }
};

/**
 * Controller hủy phiếu yêu cầu (PATCH /api/v1/service-requests/:id/cancel)
 */
export const cancelServiceRequestHandler: RequestHandler = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!isPositiveInteger(id)) {
      return next(new AppError('Mã phiếu yêu cầu không hợp lệ.', 400, ERROR_CODES.BAD_REQUEST));
    }

    const authUser =
      typeof req.user === 'object' && req.user !== null
        ? (req.user as { id?: unknown; role?: unknown; customer_id?: unknown })
        : {};

    let customerIdFilter: number | undefined;
    if (String(authUser.role || '').toLowerCase() === 'customer') {
      const tokenCustomerId = Number(authUser.customer_id);
      const resolvedId = isPositiveInteger(tokenCustomerId)
        ? tokenCustomerId
        : await resolveAccountCustomerId(Number(authUser.id));

      if (!resolvedId) {
        return next(new AppError('Không tìm thấy tài khoản doanh nghiệp liên kết.', 404, ERROR_CODES.NOT_FOUND));
      }
      customerIdFilter = resolvedId;
    }

    const { reason } = (req.body ?? {}) as { reason?: string };
    const updated = await cancelServiceRequest(id, reason, customerIdFilter);
    return res.status(200).json(buildSuccessResponse(updated));
  } catch (error) {
    return next(error);
  }
};

/**
 * Controller chỉnh sửa phiếu yêu cầu (PUT /api/v1/service-requests/:id)
 */
export const updateServiceRequestHandler: RequestHandler = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!isPositiveInteger(id)) {
      return next(new AppError('Mã phiếu yêu cầu không hợp lệ.', 400, ERROR_CODES.BAD_REQUEST));
    }

    const authUser =
      typeof req.user === 'object' && req.user !== null
        ? (req.user as { id?: unknown; role?: unknown; customer_id?: unknown })
        : {};

    let customerIdFilter: number | undefined;
    if (String(authUser.role || '').toLowerCase() === 'customer') {
      const tokenCustomerId = Number(authUser.customer_id);
      const resolvedId = isPositiveInteger(tokenCustomerId)
        ? tokenCustomerId
        : await resolveAccountCustomerId(Number(authUser.id));

      if (!resolvedId) {
        return next(new AppError('Không tìm thấy tài khoản doanh nghiệp liên kết.', 404, ERROR_CODES.NOT_FOUND));
      }
      customerIdFilter = resolvedId;
    }

    const { location_type, preferred_date, special_notes, accessories_note, items, attachments } =
      (req.body ?? {}) as Record<string, unknown>;

    const updatePayload: UpdateServiceRequestInput = {};

    if (location_type !== undefined) {
      if (
        typeof location_type !== 'string'
        || !ALLOWED_LOCATION_TYPES.includes(location_type as ServiceRequestLocationType)
      ) {
        return next(
          new AppError(
            `Invalid location_type. Allowed values: ${ALLOWED_LOCATION_TYPES.join(', ')}.`,
            400,
            ERROR_CODES.BAD_REQUEST,
          ),
        );
      }
      updatePayload.location_type = location_type as ServiceRequestLocationType;
    }

    if (preferred_date !== undefined) {
      if (preferred_date !== null && String(preferred_date).trim() !== '') {
        const dateStr = String(preferred_date).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || Number.isNaN(Date.parse(dateStr))) {
          return next(
            new AppError(
              'Invalid preferred_date format. Expected format: YYYY-MM-DD.',
              400,
              ERROR_CODES.BAD_REQUEST,
            ),
          );
        }
        updatePayload.preferred_date = dateStr;
      } else {
        updatePayload.preferred_date = null;
      }
    }

    if (special_notes !== undefined) {
      updatePayload.special_notes =
        typeof special_notes === 'string' && special_notes.trim() !== ''
          ? special_notes.trim()
          : null;
    }

    if (accessories_note !== undefined) {
      updatePayload.accessories_note =
        typeof accessories_note === 'string' && accessories_note.trim() !== ''
          ? accessories_note.trim()
          : null;
    }

    if (items !== undefined) {
      updatePayload.items = parseRequestItems(items);
    }

    if (attachments !== undefined) {
      updatePayload.attachments = parseRequestAttachments(attachments);
    }

    const updated = await updateServiceRequest(id, updatePayload, customerIdFilter);
    return res.status(200).json(buildSuccessResponse(updated));
  } catch (error) {
    return next(error);
  }
};

/**
 * Controller gửi phiếu yêu cầu sang Trưởng phòng Kỹ thuật thẩm định (POST /api/v1/service-requests/:id/submit-technical-review)
 */
export const submitForTechnicalAppraisalHandler: RequestHandler = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!isPositiveInteger(id)) {
      return next(new AppError('Mã phiếu yêu cầu không hợp lệ.', 400, ERROR_CODES.BAD_REQUEST));
    }

    const authUser =
      typeof req.user === 'object' && req.user !== null
        ? (req.user as { id?: unknown })
        : {};

    const { note } = (req.body ?? {}) as { note?: string };
    const updated = await submitForTechnicalAppraisal(id, Number(authUser.id), note);
    return res.status(200).json(buildSuccessResponse(updated));
  } catch (error) {
    return next(error);
  }
};

/**
 * Controller Trưởng phòng Kỹ thuật thẩm định & gán chuẩn/quy trình (POST /api/v1/service-requests/:id/technical-appraisal)
 */
export const reviewTechnicalAppraisalHandler: RequestHandler = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!isPositiveInteger(id)) {
      return next(new AppError('Mã phiếu yêu cầu không hợp lệ.', 400, ERROR_CODES.BAD_REQUEST));
    }

    const authUser =
      typeof req.user === 'object' && req.user !== null
        ? (req.user as { id?: unknown })
        : {};

    const reviewerId = Number(authUser.id);
    if (!isPositiveInteger(reviewerId)) {
      return next(new AppError('Không xác định được danh tính người thẩm định.', 401, ERROR_CODES.UNAUTHORIZED));
    }

    const { decision, technical_review_note, items } = (req.body ?? {}) as {
      decision?: string;
      technical_review_note?: string;
      items?: TechnicalAppraisalItemInput[];
    };

    if (decision !== 'Approve' && decision !== 'Reject') {
      return next(new AppError('Quyết định thẩm định phải là "Approve" hoặc "Reject".', 400, ERROR_CODES.BAD_REQUEST));
    }

    const updated = await reviewTechnicalAppraisal(
      id,
      {
        decision,
        technical_review_note: typeof technical_review_note === 'string' ? technical_review_note.trim() : null,
        items: Array.isArray(items) ? items : [],
      },
      reviewerId,
    );

    return res.status(200).json(buildSuccessResponse(updated));
  } catch (error) {
    return next(error);
  }
};

/**
 * Controller lấy danh sách phiếu yêu cầu cho màn hình Thẩm định kỹ thuật (GET /api/v1/service-requests/technical-appraisals)
 */
export const getTechnicalAppraisalsHandler: RequestHandler = async (req, res, next) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
    const appraisals = await listTechnicalAppraisals(statusFilter);
    return res.status(200).json(buildSuccessResponse(appraisals));
  } catch (error) {
    return next(error);
  }
};

