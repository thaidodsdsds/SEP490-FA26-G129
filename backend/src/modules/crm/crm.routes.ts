import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import {
  createWorkOrderForScheduleHandler,
  getPeriodicSchedulesHandler,
  scanCrmRemindersHandler,
  sendManualReminderHandler,
} from './crm.controller.js';

const crmRoutes = Router();

crmRoutes.use(authenticate);

// Danh sách lịch định kỳ và hạn kiểm định CRM
crmRoutes.get('/schedules', getPeriodicSchedulesHandler);

// Kích hoạt quét tự động và tạo Lệnh công việc (Work Order) mốc 30 ngày + Bắn email 30d/7d
crmRoutes.post('/scan', scanCrmRemindersHandler);

// Tạo Lệnh công việc thủ công cho 1 lịch định kỳ
crmRoutes.post('/schedules/:id/create-work-order', createWorkOrderForScheduleHandler);

// Bắn email nhắc nhở thủ công cho 1 lịch định kỳ
crmRoutes.post('/schedules/:id/send-reminder', sendManualReminderHandler);

export default crmRoutes;
