import type { RequestHandler } from 'express';
import {
  createWorkOrderForPeriodicSchedule,
  getCrmPeriodicSchedules,
  scanAndProcessCrmReminders,
} from './crm-reminders.service.js';
import { sendCrmCalibrationReminderEmail } from '../../common/emailService.js';
import { resolveCustomerEmail } from '../../common/customerEmail.js';
import dataSource from '../../database/dataSource.js';
import { PeriodicCalibrationSchedule } from '../../database/entities.js';

export const getPeriodicSchedulesHandler: RequestHandler = async (req, res, next) => {
  try {
    const schedules = await getCrmPeriodicSchedules();
    return res.status(200).json({
      success: true,
      data: schedules,
    });
  } catch (err) {
    next(err);
  }
};

export const scanCrmRemindersHandler: RequestHandler = async (req, res, next) => {
  try {
    const result = await scanAndProcessCrmReminders();
    return res.status(200).json({
      success: true,
      message: `Đã quét và xử lý thành công: Tạo ${result.workOrdersCreated} Lệnh công việc tự động (mốc 30 ngày), gửi ${result.reminders30dSent} thông báo 30 ngày, ${result.reminders7dSent} thông báo khẩn 7 ngày.`,
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

export const createWorkOrderForScheduleHandler: RequestHandler = async (req, res, next) => {
  try {
    const scheduleId = Number(req.params.id);
    const result = await createWorkOrderForPeriodicSchedule(scheduleId);
    return res.status(200).json({
      success: true,
      message: `Đã thiết lập thành công Lệnh công việc WO-${result.workOrder.id} cho đợt hiệu chuẩn định kỳ Năm ${result.schedule.cycle_year}.`,
      data: {
        workOrderId: result.workOrder.id,
        scheduleId: result.schedule.id,
        status: result.schedule.status,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const sendManualReminderHandler: RequestHandler = async (req, res, next) => {
  try {
    const scheduleId = Number(req.params.id);
    const scheduleRepo = dataSource.getRepository(PeriodicCalibrationSchedule);
    const schedule = await scheduleRepo.findOne({
      where: { id: scheduleId },
      relations: { customer: true, device: true, contract: true },
    });

    if (!schedule) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy lịch định kỳ.' });
    }

    const targetEmail = await resolveCustomerEmail(schedule.customer_id);
    const now = new Date();
    const schedDate = new Date(schedule.scheduled_date);
    const diffDays = Math.max(1, Math.round((schedDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));

    await sendCrmCalibrationReminderEmail({
      to: targetEmail,
      companyName: schedule.customer?.company_name,
      daysRemaining: diffDays,
      devices: [
        {
          name: schedule.device?.name || 'Thiết bị đo lường',
          model: schedule.device?.model,
          serial_number: schedule.device?.serial_number,
          due_date: schedule.scheduled_date,
        },
      ],
      contractCode: schedule.contract?.contract_code,
      cycleYear: schedule.cycle_year,
    });

    schedule.reminder_30d_sent_at = new Date();
    await scheduleRepo.save(schedule);

    return res.status(200).json({
      success: true,
      message: `Đã gửi thành công email nhắc nhở hạn hiệu chuẩn tới khách hàng ${schedule.customer?.company_name} (${targetEmail}).`,
    });
  } catch (err) {
    next(err);
  }
};
