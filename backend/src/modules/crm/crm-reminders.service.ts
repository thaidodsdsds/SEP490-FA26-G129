import dataSource from '../../database/dataSource.js';
import {
  Contract,
  Customer,
  Device,
  PeriodicCalibrationSchedule,
  ServiceRequestItem,
  MasterStandard,
  WorkOrder,
  WorkOrderAssignment,
} from '../../database/entities.js';
import {
  sendCrmCalibrationReminderEmail,
  sendCrmPeriodicWorkOrderCreatedEmail,
} from '../../common/emailService.js';
import { AppError } from '../../common/errors.js';
import { ERROR_CODES } from '../../common/constants.js';

export interface PeriodicScheduleItem {
  id: number;
  contract_id: number | null;
  contract_code: string | null;
  customer_id: number;
  customer_name: string;
  customer_email: string;
  device_id: number;
  device_name: string;
  device_model: string | null;
  device_serial: string | null;
  cycle_year: number;
  scheduled_date: string;
  days_remaining: number;
  work_order_id: number | null;
  work_order_status: string | null;
  reminder_30d_sent_at: Date | null;
  reminder_7d_sent_at: Date | null;
  status: string;
  notes: string | null;
  created_at: Date;
}

/**
 * Tự động thiết lập lịch hiệu chuẩn định kỳ (Năm 2, Năm 3...) khi Hợp đồng có cam kết nhiều năm
 */
export const generatePeriodicSchedulesForContract = async (
  contractId: number,
): Promise<number> => {
  const contractRepo = dataSource.getRepository(Contract);
  const scheduleRepo = dataSource.getRepository(PeriodicCalibrationSchedule);
  const contractItemRepo = dataSource.getRepository('contract_items');
  const sriRepo = dataSource.getRepository(ServiceRequestItem);

  const contract = await contractRepo.findOne({
    where: { id: contractId },
    relations: { customer: true },
  });

  if (!contract || !contract.committed_years || contract.committed_years <= 1) {
    return 0;
  }

  // Lấy các thiết bị trong hợp đồng
  const contractItems = await contractItemRepo.find({
    where: { contract_id: contract.id },
  }) as Array<{ service_request_item_id: number | null }>;

  const sriIds = contractItems
    .map((ci) => ci.service_request_item_id)
    .filter((id): id is number => typeof id === 'number' && id > 0);

  let deviceIds: number[] = [];
  if (sriIds.length > 0) {
    const sris = await sriRepo.find({
      where: sriIds.map((id) => ({ id })),
    });
    deviceIds = sris.map((s) => s.device_id);
  }

  // Nếu không có liên kết SRI, lấy các thiết bị của khách hàng
  if (deviceIds.length === 0) {
    const devRows = await dataSource.getRepository(Device).find({
      where: { customer_id: contract.customer_id },
      take: 5,
    });
    deviceIds = devRows.map((d) => d.id);
  }

  if (deviceIds.length === 0) return 0;

  const baseDate = contract.start_date
    ? new Date(contract.start_date)
    : contract.sign_date
      ? new Date(contract.sign_date)
      : new Date(contract.created_at);

  let createdCount = 0;

  for (let year = 2; year <= contract.committed_years; year += 1) {
    const targetDate = new Date(baseDate);
    targetDate.setFullYear(targetDate.getFullYear() + (year - 1));
    const scheduledDateStr = targetDate.toISOString().slice(0, 10);

    for (const devId of deviceIds) {
      const existing = await scheduleRepo.findOne({
        where: {
          contract_id: contract.id,
          device_id: devId,
          cycle_year: year,
        },
      });

      if (!existing) {
        const schedule = scheduleRepo.create({
          contract_id: contract.id,
          customer_id: contract.customer_id,
          device_id: devId,
          cycle_year: year,
          scheduled_date: scheduledDateStr,
          status: 'Scheduled',
          notes: `Lịch hiệu chuẩn định kỳ Năm thứ ${year} theo Hợp đồng ${contract.contract_code}`,
        });
        await scheduleRepo.save(schedule);
        createdCount += 1;
      }
    }
  }

  return createdCount;
};

/**
 * Tự động tạo Lệnh công việc (Work Order) và thông báo cho Head of Tech phân công KTV
 */
export const createWorkOrderForPeriodicSchedule = async (
  scheduleId: number,
): Promise<{ workOrder: WorkOrder; schedule: PeriodicCalibrationSchedule }> => {
  const scheduleRepo = dataSource.getRepository(PeriodicCalibrationSchedule);
  const woRepo = dataSource.getRepository(WorkOrder);
  const asgRepo = dataSource.getRepository(WorkOrderAssignment);
  const sriRepo = dataSource.getRepository(ServiceRequestItem);

  const schedule = await scheduleRepo.findOne({
    where: { id: scheduleId },
    relations: { contract: true, customer: true, device: true },
  });

  if (!schedule) {
    throw new AppError('Lịch hiệu chuẩn định kỳ không tồn tại.', 404, ERROR_CODES.NOT_FOUND);
  }

  let workOrder: WorkOrder;

  if (schedule.work_order_id) {
    const existingWo = await woRepo.findOne({ where: { id: schedule.work_order_id } });
    if (existingWo) {
      workOrder = existingWo;
    } else {
      workOrder = woRepo.create({
        contract_id: schedule.contract_id || undefined,
        status: 'Open',
      });
      await woRepo.save(workOrder);
    }
  } else {
    // Tạo mới Work Order ở trạng thái Open
    workOrder = woRepo.create({
      contract_id: schedule.contract_id || undefined,
      status: 'Open',
    });
    await woRepo.save(workOrder);
  }

  // Tìm hoặc tạo service_request_item tương ứng cho thiết bị nếu cần phân công
  let targetSri = await sriRepo.findOne({
    where: { device_id: schedule.device_id },
    order: { id: 'DESC' },
  });

  if (targetSri) {
    // Kiểm tra xem đã có assignment trong Work Order này chưa
    const existingAsg = await asgRepo.findOne({
      where: {
        work_order_id: workOrder.id,
        service_request_item_id: targetSri.id,
      },
    });

    if (!existingAsg) {
      const defaultStd = await dataSource
        .getRepository(MasterStandard)
        .findOne({ where: { status: 'Active' } });
      const startDate = new Date(schedule.scheduled_date);
      const endDate = new Date(startDate.getTime() + 4 * 3600 * 1000);
      const asg = asgRepo.create({
        work_order_id: workOrder.id,
        service_request_item_id: targetSri.id,
        technician_id: 4, // KTV mặc định hoặc chờ phân công lại
        master_standard_id: targetSri.master_standard_id || defaultStd?.id || 1,
        assigned_by: 5, // Trưởng phòng Kỹ thuật (Head of Tech - Pham Minh Duc)
        scheduled_start: startDate,
        scheduled_end: endDate,
        status: 'Assigned',
      });
      await asgRepo.save(asg);
    }
  }

  schedule.work_order_id = workOrder.id;
  schedule.status = 'WorkOrderCreated';
  schedule.reminder_30d_sent_at = new Date();
  await scheduleRepo.save(schedule);

  // Gửi email cho Khách hàng
  const targetEmail = process.env.TEST_CUSTOMER_EMAIL || 'nguyendinhduong131004@gmail.com';
  void sendCrmPeriodicWorkOrderCreatedEmail({
    to: targetEmail,
    companyName: schedule.customer?.company_name || 'Quý khách hàng',
    contractCode: schedule.contract?.contract_code || `HĐ-${schedule.contract_id || ''}`,
    cycleYear: schedule.cycle_year,
    workOrderCode: `WO-${workOrder.id}`,
    scheduledDate: schedule.scheduled_date,
    devices: [
      {
        name: schedule.device?.name || 'Thiết bị đo lường',
        model: schedule.device?.model,
        serial_number: schedule.device?.serial_number,
      },
    ],
  });

  return { workOrder, schedule };
};

/**
 * Quét toàn bộ hệ thống và tự động thực hiện:
 * 1. Trước 1 tháng (30 ngày) đến lịch định kỳ: Tự động tạo Work Order + Bắn thông báo cho Head of Tech phân công KTV & thiết bị chuẩn
 * 2. Trước 1 tuần (7 ngày): Bắn email nhắc nhở khẩn cấp cho Khách hàng & Sales
 * 3. Quét các thiết bị sắp hết hạn tem kiểm định chung để nhắc nhở khách
 */
export const scanAndProcessCrmReminders = async (): Promise<{
  workOrdersCreated: number;
  reminders30dSent: number;
  reminders7dSent: number;
  notifiedHeadOfTech: string[];
  notifiedSales: string[];
}> => {
  const scheduleRepo = dataSource.getRepository(PeriodicCalibrationSchedule);
  const targetEmail = process.env.TEST_CUSTOMER_EMAIL || 'nguyendinhduong131004@gmail.com';

  const notifiedHeadOfTech: string[] = [];
  const notifiedSales: string[] = [];
  let workOrdersCreated = 0;
  let reminders30dSent = 0;
  let reminders7dSent = 0;

  // Lấy tất cả lịch định kỳ
  const schedules = await scheduleRepo.find({
    relations: { contract: true, customer: true, device: true },
    order: { scheduled_date: 'ASC' },
  });

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const todayMs = new Date(todayStr).getTime();

  for (const s of schedules) {
    const schedMs = new Date(s.scheduled_date).getTime();
    const diffDays = Math.round((schedMs - todayMs) / (1000 * 60 * 60 * 24));

    // 1. MỐC TRƯỚC 1 THÁNG (<= 30 ngày): TỰ ĐỘNG THIẾT LẬP LỆNH CÔNG VIỆC (WORK ORDER)
    if (diffDays <= 30 && diffDays >= 0 && !s.work_order_id) {
      await createWorkOrderForPeriodicSchedule(s.id);
      workOrdersCreated += 1;
      reminders30dSent += 1;

      notifiedHeadOfTech.push(
        `Đã tự động lập Lệnh công việc đợt Năm ${s.cycle_year} cho thiết bị "${s.device?.name}" của khách hàng "${s.customer?.company_name}". Cần phân công KTV & Chuẩn!`,
      );
      notifiedSales.push(
        `Khách hàng "${s.customer?.company_name}" sắp đến đợt hiệu chuẩn định kỳ Năm ${s.cycle_year} (HĐ ${s.contract?.contract_code}). Đã khởi tạo Lệnh công việc.`,
      );
    }
    // Hoặc nếu đã tạo WO rồi nhưng chưa gửi nhắc 30 ngày
    else if (diffDays <= 30 && diffDays > 7 && !s.reminder_30d_sent_at) {
      s.reminder_30d_sent_at = new Date();
      await scheduleRepo.save(s);
      reminders30dSent += 1;

      void sendCrmCalibrationReminderEmail({
        to: targetEmail,
        companyName: s.customer?.company_name,
        daysRemaining: diffDays,
        devices: [
          {
            name: s.device?.name || 'Thiết bị',
            model: s.device?.model,
            serial_number: s.device?.serial_number,
            due_date: s.scheduled_date,
          },
        ],
        contractCode: s.contract?.contract_code,
        cycleYear: s.cycle_year,
      });

      notifiedSales.push(
        `Nhắc hẹn 30 ngày: Khách hàng "${s.customer?.company_name}" có thiết bị "${s.device?.name}" đến hạn sau ${diffDays} ngày.`,
      );
    }

    // 2. MỐC TRƯỚC 1 TUẦN (<= 7 ngày): BẮN EMAIL NHẮC NHỞ KHẨN CẤP
    if (diffDays <= 7 && diffDays >= 0 && !s.reminder_7d_sent_at) {
      s.reminder_7d_sent_at = new Date();
      await scheduleRepo.save(s);
      reminders7dSent += 1;

      void sendCrmCalibrationReminderEmail({
        to: targetEmail,
        companyName: s.customer?.company_name,
        daysRemaining: diffDays,
        devices: [
          {
            name: s.device?.name || 'Thiết bị',
            model: s.device?.model,
            serial_number: s.device?.serial_number,
            due_date: s.scheduled_date,
          },
        ],
        contractCode: s.contract?.contract_code,
        cycleYear: s.cycle_year,
      });

      notifiedSales.push(
        `CẢNH BÁO GẤP 7 NGÀY: Khách hàng "${s.customer?.company_name}" có thiết bị "${s.device?.name}" đến hạn sau ${diffDays} ngày!`,
      );
      notifiedHeadOfTech.push(
        `Khẩn cấp 7 ngày: Đợt hiệu chuẩn định kỳ thiết bị "${s.device?.name}" (${s.customer?.company_name}) sẽ diễn ra sau ${diffDays} ngày.`,
      );
    }
  }

  return {
    workOrdersCreated,
    reminders30dSent,
    reminders7dSent,
    notifiedHeadOfTech,
    notifiedSales,
  };
};

/**
 * Lấy danh sách lịch định kỳ và thông tin hạn kiểm định cho giao diện CRM
 */
export const getCrmPeriodicSchedules = async (): Promise<PeriodicScheduleItem[]> => {
  const scheduleRepo = dataSource.getRepository(PeriodicCalibrationSchedule);
  const schedules = await scheduleRepo.find({
    relations: { contract: true, customer: true, device: true, work_order: true },
    order: { scheduled_date: 'ASC' },
  });

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const todayMs = new Date(todayStr).getTime();

  return schedules.map((s) => {
    const schedMs = new Date(s.scheduled_date).getTime();
    const daysRemaining = Math.round((schedMs - todayMs) / (1000 * 60 * 60 * 24));

    return {
      id: s.id,
      contract_id: s.contract_id,
      contract_code: s.contract?.contract_code || null,
      customer_id: s.customer_id,
      customer_name: s.customer?.company_name || 'Khách hàng',
      customer_email: (s.customer as any)?.email || (s.customer as any)?.accounts?.[0]?.email || 'nguyendinhduong131004@gmail.com',
      device_id: s.device_id,
      device_name: s.device?.name || 'Thiết bị',
      device_model: s.device?.model || null,
      device_serial: s.device?.serial_number || null,
      cycle_year: s.cycle_year,
      scheduled_date: s.scheduled_date,
      days_remaining: daysRemaining,
      work_order_id: s.work_order_id,
      work_order_status: s.work_order?.status || null,
      reminder_30d_sent_at: s.reminder_30d_sent_at,
      reminder_7d_sent_at: s.reminder_7d_sent_at,
      status: s.status,
      notes: s.notes,
      created_at: s.created_at,
    };
  });
};
