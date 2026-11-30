import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import {
  Account,
  Attachment,
  Customer,
  Device,
  InitialInspection,
  ServiceRequest,
  ServiceRequestItem,
  ServiceType,
} from '../database/entities.js';

const {
  findOneAccountMock,
  findOneCustomer,
  findDevices,
  findServiceTypes,
  findOneServiceTypeMock,
  findServiceRequestsMock,
  findOneServiceRequestMock,
  createServiceRequestMock,
  saveServiceRequestMock,
  createServiceRequestItemMock,
  saveServiceRequestItemMock,
  createAttachmentMock,
  saveAttachmentMock,
  getRepository,
} = vi.hoisted(() => ({
  findOneAccountMock: vi.fn(),
  findOneCustomer: vi.fn(),
  findDevices: vi.fn(),
  findServiceTypes: vi.fn(),
  findOneServiceTypeMock: vi.fn(),
  findServiceRequestsMock: vi.fn(),
  findOneServiceRequestMock: vi.fn(),
  createServiceRequestMock: vi.fn(),
  saveServiceRequestMock: vi.fn(),
  createServiceRequestItemMock: vi.fn(),
  saveServiceRequestItemMock: vi.fn(),
  createAttachmentMock: vi.fn(),
  saveAttachmentMock: vi.fn(),
  getRepository: vi.fn(),
}));

vi.mock('../database/dataSource.js', () => ({
  default: {
    getRepository,
    transaction: vi.fn(async (cb) => cb({ getRepository })),
  },
}));

import app from '../app.js';

const createToken = (role = 'Sales', id = 8) => jwt.sign(
  { id, role },
  env.jwt.secret,
  { expiresIn: '5m' },
);

describe('Service Requests Module API', () => {
  beforeEach(() => {
    findOneAccountMock.mockReset();
    findOneCustomer.mockReset();
    findDevices.mockReset();
    findServiceTypes.mockReset();
    findOneServiceTypeMock.mockReset();
    findServiceRequestsMock.mockReset();
    findOneServiceRequestMock.mockReset();
    createServiceRequestMock.mockReset().mockImplementation((payload) => ({ ...payload }));
    saveServiceRequestMock.mockReset();
    createServiceRequestItemMock.mockReset().mockImplementation((payload) => ({ ...payload }));
    saveServiceRequestItemMock.mockReset();
    createAttachmentMock.mockReset().mockImplementation((payload) => ({ ...payload }));
    saveAttachmentMock.mockReset();

    getRepository.mockReset().mockImplementation((entity) => {
      if (entity === Account) {
        return { findOne: findOneAccountMock };
      }
      if (entity === Customer) {
        return { findOne: findOneCustomer };
      }
      if (entity === Device) {
        return { find: findDevices };
      }
      if (entity === ServiceType) {
        return { find: findServiceTypes, findOne: findOneServiceTypeMock };
      }
      if (entity === ServiceRequest) {
        return {
          find: findServiceRequestsMock,
          findOne: findOneServiceRequestMock,
          create: createServiceRequestMock,
          save: saveServiceRequestMock,
        };
      }
      if (entity === ServiceRequestItem) {
        return {
          create: createServiceRequestItemMock,
          save: saveServiceRequestItemMock,
        };
      }
      if (entity === Attachment) {
        return {
          create: createAttachmentMock,
          save: saveAttachmentMock,
        };
      }
      if (entity === InitialInspection) {
        return {
          find: vi.fn().mockResolvedValue([]),
        };
      }
      return {};
    });
  });

  describe('GET /api/v1/service-requests', () => {
    it('requires an authenticated account', async () => {
      const response = await request(app).get('/api/v1/service-requests');
      expect(response.status).toBe(401);
    });

    it('returns the list of service requests with customer details', async () => {
      findServiceRequestsMock.mockResolvedValue([
        {
          id: 88,
          request_code: 'SR-2026-088',
          created_at: new Date('2026-10-28T11:30:00.000Z'),
          customer: {
            id: 1,
            company_name: 'ABC Calibration Company',
            tax_code: '0312345678',
            address: '123 Nguyen Trai, District 1, Ho Chi Minh City',
          },
        },
        {
          id: 12,
          request_code: null,
          created_at: new Date('2026-05-10T09:00:00.000Z'),
          customer: {
            id: 2,
            company_name: 'Viet Tech Lab',
            tax_code: '0109876543',
            address: '456 Le Loi, District 3, Ho Chi Minh City',
          },
        },
      ]);

      const response = await request(app)
        .get('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        meta: null,
        data: [
          {
            id: 88,
            request_code: 'SR-2026-088',
            technical_reviewed_by: null,
            technical_reviewer_name: null,
            technical_reviewed_at: null,
            technical_review_note: null,
            created_at: '2026-10-28T11:30:00.000Z',
            customer: {
              id: 1,
              company_name: 'ABC Calibration Company',
              tax_code: '0312345678',
              address: '123 Nguyen Trai, District 1, Ho Chi Minh City',
              assigned_sales_id: null,
            },
          },
          {
            id: 12,
            request_code: 'SR-2026-012',
            technical_reviewed_by: null,
            technical_reviewer_name: null,
            technical_reviewed_at: null,
            technical_review_note: null,
            created_at: '2026-05-10T09:00:00.000Z',
            customer: {
              id: 2,
              company_name: 'Viet Tech Lab',
              tax_code: '0109876543',
              address: '456 Le Loi, District 3, Ho Chi Minh City',
              assigned_sales_id: null,
            },
          },
        ],
      });
    });

    it('forwards internal errors to the global error handler', async () => {
      findServiceRequestsMock.mockRejectedValue(new Error('DB connection error'));

      const response = await request(app)
        .get('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken()}`);

      expect(response.status).toBe(500);
    });
  });

  describe('POST /api/v1/service-requests', () => {
    it('requires an authenticated account', async () => {
      const response = await request(app)
        .post('/api/v1/service-requests')
        .send({});
      expect(response.status).toBe(401);
    });

    it('returns 400 when location_type is invalid', async () => {
      const response = await request(app)
        .post('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken()}`)
        .send({
          customer_id: 1,
          location_type: 'Remote',
          items: [{ device_id: 10, service_type_id: 1 }],
        });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: 'Invalid location_type. Allowed values: In-lab, On-site.',
        },
      });
    });

    it('returns 400 when duplicate (device_id, service_type_id) pairs are sent', async () => {
      const response = await request(app)
        .post('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken()}`)
        .send({
          customer_id: 1,
          location_type: 'In-lab',
          items: [
            { device_id: 10, service_type_id: 1 },
            { device_id: 10, service_type_id: 1 },
          ],
        });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: 'Duplicate device and service type combination in request items.',
        },
      });
    });

    it('returns 404 when customer does not exist', async () => {
      findOneCustomer.mockResolvedValue(null);

      const response = await request(app)
        .post('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken()}`)
        .send({
          customer_id: 999,
          location_type: 'In-lab',
          items: [{ device_id: 10, service_type_id: 1 }],
        });

      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Customer not found.',
        },
      });
    });

    it('returns 400 when a selected device does not belong to the customer', async () => {
      findOneCustomer.mockResolvedValue({ id: 1, assigned_sales_id: 8 });
      findDevices.mockResolvedValue([
        { id: 10, customer_id: 2, name: 'Đồng hồ vạn năng' },
      ]);

      const response = await request(app)
        .post('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken()}`)
        .send({
          customer_id: 1,
          location_type: 'In-lab',
          items: [{ device_id: 10, service_type_id: 1 }],
        });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'All selected devices must belong to the specified customer.',
        },
      });
    });

    it('returns 400 when a selected service type has no Active procedure', async () => {
      findOneCustomer.mockResolvedValue({ id: 1, assigned_sales_id: 8 });
      findDevices.mockResolvedValue([
        { id: 10, customer_id: 1, name: 'Đồng hồ vạn năng' },
      ]);
      findServiceTypes.mockResolvedValue([
        {
          id: 1,
          name: 'Hiệu chuẩn cân bàn điện tử',
          kind: 'Calibration',
          field: 'KHOILUONG',
          standard_code: 'ĐLVN 15:2009',
          measuring_range: null,
          description: null,
          status: 'Active',
          calibration_procedures: [],
        },
      ]);

      const response = await request(app)
        .post('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken()}`)
        .send({
          customer_id: 1,
          location_type: 'In-lab',
          items: [{ device_id: 10, service_type_id: 1 }],
        });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Dịch vụ "Hiệu chuẩn cân bàn điện tử" không hợp lệ: Chưa có quy trình kỹ thuật.',
        },
      });
    });

    it('returns 400 when a Group 2 device selects a non-Verification service', async () => {
      findOneCustomer.mockResolvedValue({ id: 1, assigned_sales_id: 8 });
      findDevices.mockResolvedValue([
        { id: 3, customer_id: 1, name: 'Huyết áp kế cơ ALPK2 500', is_group2: true },
      ]);
      findServiceTypes.mockResolvedValue([
        {
          id: 4,
          name: 'Hiệu chuẩn Áp suất – Lưu lượng',
          kind: 'Calibration',
          field: 'APSUAT',
          standard_code: 'HC-APSUAT',
          measuring_range: null,
          description: null,
          status: 'Active',
          calibration_procedures: [{ id: 401, version: 'V1.0', status: 'Active' }],
        },
      ]);

      const response = await request(app)
        .post('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken()}`)
        .send({
          customer_id: 1,
          location_type: 'In-lab',
          items: [{ device_id: 3, service_type_id: 4 }],
        });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Thiết bị "Huyết áp kế cơ ALPK2 500" thuộc phương tiện đo nhóm 2, bắt buộc phải chọn dịch vụ Kiểm định (Verification).',
        },
      });
    });

    it('creates a service request when a Group 2 device selects a Verification service', async () => {
      findOneCustomer.mockResolvedValue({ id: 1, assigned_sales_id: 8 });
      findDevices.mockResolvedValue([
        { id: 3, customer_id: 1, name: 'Huyết áp kế cơ ALPK2 500', is_group2: true },
      ]);
      findServiceTypes.mockResolvedValue([
        {
          id: 10,
          name: 'Kiểm định Huyết áp kế (Cơ, Thủy ngân & Điện tử)',
          kind: 'Verification',
          field: 'APSUAT',
          standard_code: 'KD-HAK',
          measuring_range: '0 – 300 mmHg',
          description: null,
          status: 'Active',
          calibration_procedures: [{ id: 402, version: 'ĐLVN 09:2011 / 343:2020', status: 'Active' }],
        },
      ]);
      saveServiceRequestMock.mockImplementation(async (sr) => ({
        id: 99,
        created_at: new Date('2026-11-18T10:00:00.000Z'),
        ...sr,
      }));
      saveServiceRequestItemMock.mockImplementation(async (items) =>
        items.map((item: Record<string, unknown>, idx: number) => ({
          id: 600 + idx,
          ...item,
        })),
      );

      const response = await request(app)
        .post('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken('Sales', 8)}`)
        .send({
          customer_id: 1,
          location_type: 'In-lab',
          items: [{ device_id: 3, service_type_id: 10 }],
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.id).toBe(99);
      expect(response.body.data.items[0].service_type_id).toBe(10);
    });

    it('creates a service request and its items when all validations pass', async () => {
      findOneCustomer.mockResolvedValue({ id: 1, assigned_sales_id: 8 });
      findDevices.mockResolvedValue([
        { id: 10, customer_id: 1, name: 'Đồng hồ vạn năng' },
      ]);
      findServiceTypes.mockResolvedValue([
        {
          id: 1,
          name: 'Hiệu chuẩn đồng hồ vạn năng',
          kind: 'Calibration',
          field: 'DIEN',
          standard_code: 'ĐLVN 142:2004',
          measuring_range: '0 - 1000V',
          description: null,
          status: 'Active',
          calibration_procedures: [{ id: 101, version: 'V1.0', status: 'Active' }],
        },
        {
          id: 2,
          name: 'Kiểm định đồng hồ vạn năng',
          kind: 'Verification',
          field: 'DIEN',
          standard_code: 'ĐLVN 143:2004',
          measuring_range: '0 - 1000V',
          description: null,
          status: 'Active',
          calibration_procedures: [{ id: 102, version: 'V1.1', status: 'Active' }],
        },
      ]);
      saveServiceRequestMock.mockImplementation(async (sr) => ({
        id: 88,
        created_at: new Date('2026-10-28T11:30:00.000Z'),
        ...sr,
      }));
      saveServiceRequestItemMock.mockImplementation(async (items) =>
        items.map((item: Record<string, unknown>, idx: number) => ({
          id: 500 + idx,
          ...item,
        })),
      );

      const response = await request(app)
        .post('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken('Sales', 8)}`)
        .send({
          customer_id: 1,
          location_type: 'In-lab',
          items: [
            {
              device_id: 10,
              service_type_ids: [1, 2],
            },
          ],
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toMatchObject({
        id: 88,
        request_code: 'SR-2026-088',
        customer_id: 1,
        created_by: 8,
        location_type: 'In-lab',
        status: 'PendingTechnicalReview',
        items: [
          {
            id: 500,
            service_request_id: 88,
            device_id: 10,
            service_type_id: 1,
            status: 'Pending',
          },
          {
            id: 501,
            service_request_id: 88,
            device_id: 10,
            service_type_id: 2,
            status: 'Pending',
          },
        ],
      });
    });

    it('creates a service request when Sales only selects devices without specifying service_type_id', async () => {
      findOneCustomer.mockResolvedValue({ id: 1, assigned_sales_id: 8 });
      findDevices.mockResolvedValue([
        { id: 10, customer_id: 1, name: 'Đồng hồ vạn năng' },
      ]);
      findOneServiceTypeMock.mockResolvedValue({
        id: 1,
        name: 'Hiệu chuẩn đồng hồ vạn năng',
        kind: 'Calibration',
        field: 'DIEN',
        status: 'Active',
      });
      findServiceTypes.mockResolvedValue([
        {
          id: 1,
          name: 'Hiệu chuẩn đồng hồ vạn năng',
          kind: 'Calibration',
          field: 'DIEN',
          standard_code: 'ĐLVN 142:2004',
          measuring_range: '0 - 1000V',
          description: null,
          status: 'Active',
          calibration_procedures: [{ id: 101, version: 'V1.0', status: 'Active' }],
        },
      ]);
      saveServiceRequestMock.mockImplementation(async (sr) => ({
        id: 89,
        created_at: new Date('2026-11-18T10:00:00.000Z'),
        ...sr,
      }));
      saveServiceRequestItemMock.mockImplementation(async (items) =>
        items.map((item: Record<string, unknown>, idx: number) => ({
          id: 510 + idx,
          ...item,
        })),
      );

      const response = await request(app)
        .post('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken('Sales', 8)}`)
        .send({
          customer_id: 1,
          location_type: 'In-lab',
          items: [
            {
              device_id: 10,
            },
          ],
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.id).toBe(89);
      expect(response.body.data.items).toHaveLength(1);
      expect(response.body.data.items[0].device_id).toBe(10);
      expect(response.body.data.items[0].service_type_id).toBe(1);
    });

    it('resolves customer_id from Account and saves attachments when created by a Customer user', async () => {
      findOneAccountMock.mockResolvedValue({ id: 20, customer_id: 1 });
      findOneCustomer.mockResolvedValue({ id: 1 });
      findDevices.mockResolvedValue([
        { id: 10, customer_id: 1, name: 'Đồng hồ vạn năng' },
      ]);
      findServiceTypes.mockResolvedValue([
        {
          id: 1,
          name: 'Hiệu chuẩn đồng hồ vạn năng',
          kind: 'Calibration',
          field: 'DIEN',
          standard_code: 'ĐLVN 142:2004',
          measuring_range: '0 - 1000V',
          description: null,
          status: 'Active',
          calibration_procedures: [{ id: 101, version: 'V1.0', status: 'Active' }],
        },
      ]);
      saveServiceRequestMock.mockImplementation(async (sr) => ({
        id: 89,
        created_at: new Date('2026-10-29T05:00:00.000Z'),
        ...sr,
      }));
      saveServiceRequestItemMock.mockImplementation(async (items) =>
        items.map((item: Record<string, unknown>, idx: number) => ({
          id: 600 + idx,
          ...item,
        })),
      );
      saveAttachmentMock.mockImplementation(async (atts) =>
        atts.map((att: Record<string, unknown>, idx: number) => ({
          id: 700 + idx,
          uploaded_at: new Date('2026-10-29T05:00:00.000Z'),
          ...att,
        })),
      );

      const response = await request(app)
        .post('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken('Customer', 20)}`)
        .send({
          location_type: 'On-site',
          items: [{ device_id: 10, service_type_id: 1 }],
          attachments: [
            {
              file_name: 'danh-muc-thiet-bi.pdf',
              file_url: 'client-upload://danh-muc-thiet-bi.pdf',
            },
          ],
        });

      expect(response.status).toBe(201);
      expect(response.body.data).toMatchObject({
        id: 89,
        request_code: 'SR-2026-089',
        customer_id: 1,
        created_by: 20,
        location_type: 'On-site',
        status: 'PendingTechnicalReview',
        attachments: [
          {
            id: 700,
            service_request_id: 89,
            file_name: 'danh-muc-thiet-bi.pdf',
            file_url: 'client-upload://danh-muc-thiet-bi.pdf',
          },
        ],
      });
    });

    it('returns 400 when preferred_date format is invalid', async () => {
      const response = await request(app)
        .post('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken()}`)
        .send({
          customer_id: 1,
          location_type: 'In-lab',
          preferred_date: 'invalid-date',
          items: [{ device_id: 10, service_type_id: 1 }],
        });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: 'Invalid preferred_date format. Expected format: YYYY-MM-DD.',
        },
      });
    });

    it('saves preferred_date when a valid date is provided', async () => {
      findOneCustomer.mockResolvedValue({ id: 1, assigned_sales_id: 8 });
      findDevices.mockResolvedValue([
        { id: 10, customer_id: 1, name: 'Đồng hồ vạn năng' },
      ]);
      findServiceTypes.mockResolvedValue([
        {
          id: 1,
          name: 'Hiệu chuẩn đồng hồ vạn năng',
          kind: 'Calibration',
          field: 'DIEN',
          standard_code: 'ĐLVN 142:2004',
          measuring_range: '0 - 1000V',
          description: null,
          status: 'Active',
          calibration_procedures: [{ id: 101, version: 'V1.0', status: 'Active' }],
        },
      ]);
      saveServiceRequestMock.mockImplementation(async (sr) => ({
        id: 90,
        created_at: new Date('2026-10-28T11:30:00.000Z'),
        ...sr,
      }));
      saveServiceRequestItemMock.mockImplementation(async (items) =>
        items.map((item: Record<string, unknown>, idx: number) => ({
          id: 600 + idx,
          ...item,
        })),
      );

      const response = await request(app)
        .post('/api/v1/service-requests')
        .set('Authorization', `Bearer ${createToken('Sales', 8)}`)
        .send({
          customer_id: 1,
          location_type: 'In-lab',
          preferred_date: '2026-11-05',
          special_notes: 'Hiệu chuẩn ở 20, 25, 30 độ C',
          accessories_note: '01 que đo Fluke',
          items: [{ device_id: 10, service_type_id: 1 }],
        });

      expect(response.status).toBe(201);
      expect(response.body.data).toMatchObject({
        id: 90,
        location_type: 'In-lab',
        preferred_date: '2026-11-05',
        special_notes: 'Hiệu chuẩn ở 20, 25, 30 độ C',
        accessories_note: '01 que đo Fluke',
      });
    });
  });

  describe('GET /api/v1/service-requests/:id', () => {
    it('returns 400 when id is not a positive integer', async () => {
      const response = await request(app)
        .get('/api/v1/service-requests/abc')
        .set('Authorization', `Bearer ${createToken()}`);
      expect(response.status).toBe(400);
    });

    it('returns 404 when request does not exist', async () => {
      findOneServiceRequestMock.mockResolvedValue(null);
      const response = await request(app)
        .get('/api/v1/service-requests/999')
        .set('Authorization', `Bearer ${createToken()}`);
      expect(response.status).toBe(404);
    });

    it('returns service request detail with items, customer and attachments', async () => {
      findOneServiceRequestMock.mockResolvedValue({
        id: 88,
        request_code: 'SR-2026-088',
        customer_id: 1,
        created_by: 8,
        location_type: 'In-lab',
        preferred_date: '2026-11-05',
        special_notes: 'Yêu cầu tem tiếng Anh',
        accessories_note: '01 que đo',
        status: 'New',
        created_at: new Date('2026-10-28T11:30:00.000Z'),
        customer: {
          id: 1,
          company_name: 'ABC Calibration',
          tax_code: '0312345678',
          address: '123 Nguyen Trai',
        },
        items: [
          {
            id: 500,
            device_id: 10,
            service_type_id: 1,
            status: 'Pending',
            device: { name: 'Đồng hồ vạn năng' },
            service_type: { name: 'Hiệu chuẩn đồng hồ', kind: 'Calibration' },
          },
        ],
        attachments: [
          {
            id: 700,
            service_request_id: 88,
            file_name: 'tem.pdf',
            file_url: 'client-upload://tem.pdf',
            uploaded_at: new Date(),
          },
        ],
        quotations: [],
      });

      const response = await request(app)
        .get('/api/v1/service-requests/88')
        .set('Authorization', `Bearer ${createToken()}`);

      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({
        id: 88,
        request_code: 'SR-2026-088',
        can_edit: true,
        can_cancel: true,
        customer: { id: 1, company_name: 'ABC Calibration' },
        items: [{ id: 500, device_name: 'Đồng hồ vạn năng' }],
        attachments: [{ id: 700, file_name: 'tem.pdf' }],
      });
    });
  });

  describe('PATCH /api/v1/service-requests/:id/cancel', () => {
    it('cancels a service request when in New status', async () => {
      const mockReq = {
        id: 88,
        request_code: 'SR-2026-088',
        customer_id: 1,
        created_by: 8,
        location_type: 'In-lab',
        status: 'New',
        created_at: new Date('2026-10-28T11:30:00.000Z'),
        customer: { id: 1, company_name: 'ABC' },
        items: [],
        attachments: [],
        quotations: [],
      };
      findOneServiceRequestMock
        .mockResolvedValueOnce(mockReq)
        .mockResolvedValueOnce({ ...mockReq, status: 'Cancelled' });
      saveServiceRequestMock.mockImplementation(async (r) => r);

      const response = await request(app)
        .patch('/api/v1/service-requests/88/cancel')
        .set('Authorization', `Bearer ${createToken()}`)
        .send({ reason: 'Thay đổi kế hoạch sản xuất' });

      expect(response.status).toBe(200);
      expect(response.body.data.status).toBe('Cancelled');
    });

    it('rejects cancellation when status is InProgress', async () => {
      findOneServiceRequestMock.mockResolvedValue({
        id: 88,
        status: 'InProgress',
      });

      const response = await request(app)
        .patch('/api/v1/service-requests/88/cancel')
        .set('Authorization', `Bearer ${createToken()}`)
        .send({ reason: 'Hủy' });

      expect(response.status).toBe(400);
    });
  });
});
