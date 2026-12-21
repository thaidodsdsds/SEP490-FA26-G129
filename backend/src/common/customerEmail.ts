import dataSource from '../database/dataSource.js';
import { Account, Customer } from '../database/entities.js';

const DEFAULT_FALLBACK_EMAIL = 'nguyendinhduong131004@gmail.com';

export const isDeliverableEmail = (email?: string | null): email is string => {
  if (!email) return false;
  const trimmed = email.trim().toLowerCase();
  if (!trimmed || !trimmed.includes('@')) return false;
  if (trimmed.endsWith('.test') || trimmed.endsWith('.local') || trimmed.includes('@example.com')) {
    return false;
  }
  return true;
};

/**
 * Tra cứu email nhận tài liệu (báo giá, hợp đồng, OTP ký số, chứng nhận, nhắc hạn CRM) của khách hàng.
 * Thứ tự ưu tiên:
 *  1. customer.contact_email (email Head of Sales / Sales nhập trực tiếp trên hồ sơ khách hàng — không cần tài khoản Customer)
 *  2. Email tài khoản liên kết (nếu là dữ liệu cũ có Account và là email thật)
 *  3. process.env.TEST_CUSTOMER_EMAIL (fallback cho khách hàng dữ liệu mẫu chưa có email thật)
 *  4. Email fallback mặc định
 */
export const resolveCustomerEmail = async (customerId?: number | null): Promise<string> => {
  if (typeof customerId === 'number' && Number.isInteger(customerId) && customerId > 0) {
    const customer = await dataSource.getRepository(Customer).findOne({
      where: { id: customerId },
    });

    if (isDeliverableEmail(customer?.contact_email)) {
      return customer.contact_email.trim().toLowerCase();
    }

    const account = await dataSource.getRepository(Account).findOne({
      where: { customer_id: customerId },
      order: { id: 'ASC' },
    });

    if (isDeliverableEmail(account?.email)) {
      return account.email.trim().toLowerCase();
    }
  }

  if (isDeliverableEmail(process.env.TEST_CUSTOMER_EMAIL)) {
    return process.env.TEST_CUSTOMER_EMAIL.trim().toLowerCase();
  }

  console.warn(
    `[CustomerEmail] Customer #${customerId ?? 'unknown'} chưa có email liên hệ hợp lệ, dùng fallback ${DEFAULT_FALLBACK_EMAIL}`,
  );
  return DEFAULT_FALLBACK_EMAIL;
};
