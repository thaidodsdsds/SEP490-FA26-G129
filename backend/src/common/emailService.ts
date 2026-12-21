import nodemailer, { type Transporter } from 'nodemailer';
import env from '../config/env.js';

interface SendResetPasswordEmailOptions {
  to: string;
  resetUrl: string;
  fullName?: string;
}

let transporterInstance: Transporter | null = null;
let fallbackTransporterInstance: Transporter | null = null;

const createSmtpTransporter = (overridePort?: number, overrideSecure?: boolean): Transporter => {
  const isGmail = env.smtp.host.includes('gmail') || env.smtp.user.includes('@gmail.com');
  const host = isGmail ? 'smtp.gmail.com' : env.smtp.host;
  const port = overridePort ?? (isGmail ? 587 : env.smtp.port);
  const secure = overrideSecure ?? (isGmail ? port === 465 : env.smtp.secure);

  return nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: !secure && isGmail,
    auth: {
      user: env.smtp.user,
      pass: env.smtp.pass,
    },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 20000,
    tls: {
      servername: host,
    },
    // Ép IPv4 để tránh lỗi AggregateError ENETUNREACH khi mạng Wi-Fi/4G không cấp IPv6
    ...({ family: 4 } as Record<string, unknown>),
  });
};

export const getMailTransporter = (): Transporter | null => {
  if (!env.smtp.user || !env.smtp.pass) {
    return null;
  }

  if (!transporterInstance) {
    const primary = createSmtpTransporter();
    const isGmail = env.smtp.host.includes('gmail') || env.smtp.user.includes('@gmail.com');
    const originalSendMail = primary.sendMail.bind(primary);

    // Tự động retry sang cổng dự phòng (587 <-> 465) nếu gặp lỗi socket/timeout thoáng qua
    primary.sendMail = (async (mailOptions: any) => {
      try {
        return await originalSendMail(mailOptions);
      } catch (err: any) {
        const code = String(err?.code || err?.originalCode || '');
        const isTransient =
          code === 'ESOCKET' ||
          code === 'ETIMEDOUT' ||
          code === 'ENETUNREACH' ||
          code === 'ECONNECTION' ||
          code === 'ECONNRESET';
        if (isGmail && isTransient) {
          if (!fallbackTransporterInstance) {
            fallbackTransporterInstance = createSmtpTransporter(465, true);
          }
          return await fallbackTransporterInstance.sendMail(mailOptions);
        }
        throw err;
      }
    }) as Transporter['sendMail'];

    transporterInstance = primary;
  }

  return transporterInstance;
};

/**
 * Send password reset email to user's real email inbox.
 */
export const sendPasswordResetEmail = async ({
  to,
  resetUrl,
  fullName,
}: SendResetPasswordEmailOptions): Promise<{ sent: boolean; previewUrl?: string }> => {
  const recipientName = fullName?.trim() || 'Quý khách';
  const transporter = getMailTransporter();

  const htmlContent = `
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Yêu cầu đặt lại mật khẩu - ISOCAL</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #f4f7fb;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #1e293b;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      width: 100%;
      background-color: #f4f7fb;
      padding: 40px 16px;
      box-sizing: border-box;
    }
    .card {
      max-width: 580px;
      margin: 0 auto;
      background-color: #ffffff;
      border-radius: 14px;
      border: 1px solid #e2e8f0;
      overflow: hidden;
      box-shadow: 0 4px 18px rgba(15, 23, 42, 0.05);
    }
    .header {
      background: linear-gradient(135deg, #1a4ea6 0%, #2563eb 100%);
      padding: 30px 36px;
      text-align: center;
      color: #ffffff;
    }
    .header h1 {
      margin: 0;
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.5px;
    }
    .header p {
      margin: 6px 0 0;
      font-size: 13px;
      opacity: 0.9;
    }
    .body {
      padding: 36px;
      line-height: 1.6;
      font-size: 15px;
      color: #334155;
    }
    .greeting {
      font-size: 17px;
      font-weight: 600;
      color: #0f172a;
      margin-bottom: 16px;
    }
    .btn-container {
      text-align: center;
      margin: 32px 0;
    }
    .btn {
      display: inline-block;
      background: linear-gradient(135deg, #1a4ea6 0%, #2563eb 100%);
      color: #ffffff !important;
      text-decoration: none;
      padding: 13px 32px;
      border-radius: 8px;
      font-weight: 600;
      font-size: 15px;
      box-shadow: 0 4px 12px rgba(37, 99, 235, 0.28);
    }
    .alt-link {
      background-color: #f8fafc;
      border: 1px dashed #cbd5e1;
      border-radius: 8px;
      padding: 14px;
      margin-top: 24px;
      word-break: break-all;
      font-size: 13px;
      color: #64748b;
    }
    .alt-link a {
      color: #2563eb;
      text-decoration: underline;
    }
    .notice {
      background-color: #fef3c7;
      border-left: 4px solid #f59e0b;
      padding: 12px 16px;
      border-radius: 4px;
      font-size: 13.5px;
      color: #92400e;
      margin-top: 24px;
    }
    .footer {
      background-color: #f8fafc;
      border-top: 1px solid #e2e8f0;
      padding: 22px 36px;
      text-align: center;
      font-size: 12.5px;
      color: #94a3b8;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="card">
      <div class="header">
        <h1>ISOCAL</h1>
        <p>Nền tảng Quản lý Hiệu chuẩn & Kiểm định</p>
      </div>
      <div class="body">
        <div class="greeting">Xin chào ${recipientName},</div>
        <p>Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản ISOCAL liên kết với địa chỉ email này.</p>
        <p>Để tạo mật khẩu mới, vui lòng nhấn vào nút bên dưới:</p>
        
        <div class="btn-container">
          <a href="${resetUrl}" target="_blank" class="btn">Đặt lại mật khẩu</a>
        </div>

        <div class="notice">
          <strong>Lưu ý:</strong> Liên kết đặt lại mật khẩu chỉ có hiệu lực trong vòng <strong>15 phút</strong>.
        </div>

        <p style="margin-top: 20px; font-size: 14px; color: #64748b;">
          Nếu nút trên không bấm được, bạn có thể sao chép và dán liên kết sau vào trình duyệt:
        </p>
        <div class="alt-link">
          <a href="${resetUrl}" target="_blank">${resetUrl}</a>
        </div>

        <p style="margin-top: 24px; font-size: 13.5px; color: #64748b;">
          Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email. Mật khẩu hiện tại của bạn vẫn an toàn và không bị thay đổi.
        </p>
      </div>
      <div class="footer">
        <p style="margin: 0;">© ${new Date().getFullYear()} ISOCAL Calibration Management Platform. All rights reserved.</p>
        <p style="margin: 4px 0 0;">Email này được gửi tự động, vui lòng không phản hồi trực tiếp.</p>
      </div>
    </div>
  </div>
</body>
</html>
  `;

  const textContent = `
Xin chào ${recipientName},

Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản ISOCAL của bạn.
Vui lòng truy cập liên kết sau để tạo mật khẩu mới (có hiệu lực trong 15 phút):

${resetUrl}

Nếu bạn không yêu cầu đặt lại mật khẩu, xin vui lòng bỏ qua email này.

Trân trọng,
Đội ngũ ISOCAL
  `.trim();

  if (!transporter) {
    console.warn('\n======================================================');
    console.warn('[EmailService] SMTP credentials are not configured in .env');
    console.warn(`[EmailService] Simulated email to: ${to}`);
    console.warn(`[EmailService] Password reset URL: ${resetUrl}`);
    console.warn('======================================================\n');
    return { sent: false };
  }

  try {
    const info = await transporter.sendMail({
      from: env.smtp.from,
      to,
      subject: '[ISOCAL] Yêu cầu đặt lại mật khẩu / Password Reset Request',
      text: textContent,
      html: htmlContent,
    });

    console.log(`[EmailService] Real reset email successfully sent to ${to}. MessageId: ${info.messageId}`);
    return { sent: true };
  } catch (err) {
    console.error(`[EmailService] Failed to send email to ${to}:`, err);
    throw err;
  }
};

interface Send2FAOTPEmailOptions {
  to: string;
  otpCode: string;
  fullName?: string;
}

/**
 * Gửi mã OTP xác thực 2 yếu tố (2FA) qua email.
 */
export const send2FAOTPEmail = async ({
  to,
  otpCode,
  fullName,
}: Send2FAOTPEmailOptions): Promise<{ sent: boolean }> => {
  const recipientName = fullName?.trim() || 'Quý khách';
  const transporter = getMailTransporter();

  const htmlContent = `
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Mã xác thực 2FA - ISOCAL</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #f4f7fb;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #1e293b;
    }
    .wrapper {
      width: 100%;
      background-color: #f4f7fb;
      padding: 40px 16px;
      box-sizing: border-box;
    }
    .card {
      max-width: 540px;
      margin: 0 auto;
      background-color: #ffffff;
      border-radius: 14px;
      border: 1px solid #e2e8f0;
      overflow: hidden;
      box-shadow: 0 4px 18px rgba(15, 23, 42, 0.05);
    }
    .header {
      background: linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%);
      padding: 28px 32px;
      text-align: center;
      color: #ffffff;
    }
    .header h1 {
      margin: 0;
      font-size: 24px;
      font-weight: 700;
    }
    .header p {
      margin: 6px 0 0;
      font-size: 13px;
      opacity: 0.9;
    }
    .body {
      padding: 32px;
      line-height: 1.6;
      font-size: 15px;
      color: #334155;
    }
    .otp-box {
      margin: 28px 0;
      text-align: center;
      background: #f8fafc;
      border: 2px dashed #93c5fd;
      border-radius: 12px;
      padding: 20px;
    }
    .otp-code {
      font-family: 'Courier New', Courier, monospace;
      font-size: 34px;
      font-weight: 700;
      color: #1d4ed8;
      letter-spacing: 8px;
    }
    .notice {
      background-color: #fef3c7;
      border-left: 4px solid #f59e0b;
      padding: 12px 16px;
      border-radius: 4px;
      font-size: 13.5px;
      color: #92400e;
      margin-top: 20px;
    }
    .footer {
      background-color: #f8fafc;
      border-top: 1px solid #e2e8f0;
      padding: 18px 32px;
      text-align: center;
      font-size: 12px;
      color: #94a3b8;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="card">
      <div class="header">
        <h1>ISOCAL</h1>
        <p>Hệ thống Quản lý Hiệu chuẩn & Kiểm định</p>
      </div>
      <div class="body">
        <div style="font-size: 16px; font-weight: 600; color: #0f172a; margin-bottom: 12px;">
          Xin chào ${recipientName},
        </div>
        <p>Bạn (hoặc ai đó) đang đăng nhập vào tài khoản ISOCAL có kích hoạt <strong>Xác thực hai yếu tố (2FA)</strong>.</p>
        <p>Mã xác thực OTP dùng một lần của bạn là:</p>
        
        <div class="otp-box">
          <div class="otp-code">${otpCode}</div>
          <div style="font-size: 12px; color: #64748b; margin-top: 6px;">Mã này có hiệu lực trong 5 phút</div>
        </div>

        <div class="notice">
          <strong>Cảnh báo bảo mật:</strong> Tuyệt đối không chia sẻ mã này với bất kỳ ai, bao gồm cả nhân viên hỗ trợ kỹ thuật ISOCAL.
        </div>

        <p style="margin-top: 20px; font-size: 13.5px; color: #64748b;">
          Nếu không phải bạn yêu cầu đăng nhập, vui lòng đổi mật khẩu ngay lập tức để bảo vệ tài khoản.
        </p>
      </div>
      <div class="footer">
        © ${new Date().getFullYear()} ISOCAL Calibration Management Platform.
      </div>
    </div>
  </div>
</body>
</html>
  `.trim();

  const textContent = `
Xin chào ${recipientName},

Mã xác thực 2FA đăng nhập tài khoản ISOCAL của bạn là: ${otpCode}
Mã này có hiệu lực trong vòng 5 phút.

Tuyệt đối không chia sẻ mã này với bất kỳ ai.

Trân trọng,
Hệ thống ISOCAL
  `.trim();

  console.log(`\n======================================================`);
  console.log(`[2FA] Mã OTP đăng nhập cho ${to}: ${otpCode}`);
  console.log(`======================================================\n`);

  if (!transporter) {
    return { sent: false };
  }

  try {
    const info = await transporter.sendMail({
      from: env.smtp.from,
      to,
      subject: `[ISOCAL] Mã xác thực đăng nhập 2FA: ${otpCode}`,
      text: textContent,
      html: htmlContent,
    });
    console.log(`[EmailService] Real 2FA email sent to ${to}. MessageId: ${info.messageId}`);
    return { sent: true };
  } catch (err) {
    console.error(`[EmailService] Failed to send 2FA email to ${to}:`, err);
    return { sent: false };
  }
};

/**
 * Gửi email thông báo báo giá mới kèm link duyệt trực tuyến không cần đăng nhập
 */
export const sendQuotationNotificationEmail = async ({
  to,
  fullName,
  quotationCode,
  totalAmount,
  viewUrl,
}: {
  to: string;
  fullName?: string;
  quotationCode: string;
  totalAmount: string | number;
  viewUrl: string;
}): Promise<{ sent: boolean }> => {
  const transporter = getMailTransporter();

  console.log(`\n======================================================`);
  console.log(`[Email] Link Báo giá cho ${to} (${quotationCode}): ${viewUrl}`);
  console.log(`======================================================\n`);

  if (!transporter) {
    console.warn(`[EmailService] ⚠ Chưa cấu hình SMTP (SMTP_USER/SMTP_PASS), bỏ qua gửi email thật.`);
    return { sent: false };
  }

  try {
    const fromAddress = env.smtp.user || env.smtp.from;
    const info = await transporter.sendMail({
      from: fromAddress,
      to,
      subject: `[ISOCAL] Link don ${quotationCode}`,
      text: `Day la link don ${quotationCode} cua ban: ${viewUrl}`,
    });
    console.log(`[EmailService] ✓ ĐÃ GỬI THÀNH CÔNG email báo giá tới ${to} (MessageId: ${info.messageId})`);
    return { sent: true };
  } catch (err) {
    console.error(`[EmailService] ✕ Gửi email báo giá thất bại tới ${to}:`, err);
    return { sent: false };
  }
};

/**
 * Gửi email thông báo mời ký Hợp đồng kinh tế kèm link ký trực tuyến
 */
export const sendContractForSigningEmail = async ({
  to,
  fullName,
  contractCode,
  contractTitle,
  totalAmount,
  signUrl,
}: {
  to: string;
  fullName?: string;
  contractCode: string;
  contractTitle: string;
  totalAmount: string | number;
  signUrl: string;
}): Promise<{ sent: boolean }> => {
  const transporter = getMailTransporter();

  console.log(`\n======================================================`);
  console.log(`[Email] Link Ký hợp đồng cho ${to} (${contractCode}): ${signUrl}`);
  console.log(`======================================================\n`);

  if (!transporter) return { sent: false };

  try {
    const fromAddress = env.smtp.user || env.smtp.from;
    await transporter.sendMail({
      from: fromAddress,
      to,
      subject: `[ISOCAL] Link hop dong ${contractCode}`,
      text: `Day la link hop dong ${contractCode} cua ban: ${signUrl}`,
    });
    console.log(`[EmailService] ✓ ĐÃ GỬI THÀNH CÔNG email hợp đồng tới ${to}`);
    return { sent: true };
  } catch (err) {
    console.error(`[EmailService] Failed to send contract sign email to ${to}:`, err);
    return { sent: false };
  }
};

/**
 * Gửi mã OTP xác thực ký hợp đồng điện tử qua email
 */
export const sendContractSigningOTPEmail = async ({
  to,
  contractCode,
  otpCode,
  signerName,
}: {
  to: string;
  contractCode: string;
  otpCode: string;
  signerName?: string;
}): Promise<{ sent: boolean }> => {
  const transporter = getMailTransporter();

  console.log(`\n======================================================`);
  console.log(`[OTP] Mã OTP KÝ SỐ HỢP ĐỒNG ${contractCode} cho ${to}: ${otpCode}`);
  console.log(`======================================================\n`);

  if (!transporter) {
    console.warn(`[EmailService] ⚠ Chưa cấu hình SMTP (SMTP_USER/SMTP_PASS), bỏ qua gửi email OTP thật.`);
    return { sent: false };
  }

  try {
    const fromAddress = env.smtp.user || env.smtp.from;
    const info = await transporter.sendMail({
      from: fromAddress,
      to,
      subject: `[ISOCAL] Ma OTP hop dong ${contractCode}: ${otpCode}`,
      text: `Ma OTP xac thuc ky hop dong ${contractCode} cua ban la: ${otpCode}\nMa co hieu luc trong 10 phut.`,
    });
    console.log(`[EmailService] ✓ ĐÃ GỬI THÀNH CÔNG email OTP tới ${to} (MessageId: ${info.messageId})`);
    return { sent: true };
  } catch (err) {
    console.error(`[EmailService] ✕ Gửi email OTP thất bại tới ${to}:`, err);
    return { sent: false };
  }
};

/**
 * Gửi email thông báo Chứng nhận / Kết quả hiệu chuẩn kèm link xem công khai
 */
export const sendCertificateNotificationEmail = async ({
  to,
  fullName,
  certificateNo,
  deviceName,
  certUrl,
}: {
  to: string;
  fullName?: string;
  certificateNo: string;
  deviceName?: string;
  certUrl: string;
}): Promise<{ sent: boolean }> => {
  const transporter = getMailTransporter();

  console.log(`\n======================================================`);
  console.log(`[Email] Link Chứng nhận cho ${to} (${certificateNo}): ${certUrl}`);
  console.log(`======================================================\n`);

  if (!transporter) {
    console.warn(`[EmailService] ⚠ Chưa cấu hình SMTP (SMTP_USER/SMTP_PASS), bỏ qua gửi email thật.`);
    return { sent: false };
  }

  try {
    const fromAddress = env.smtp.user || env.smtp.from;
    const deviceLabel = deviceName ? ` cho thiet bi ${deviceName}` : '';
    const info = await transporter.sendMail({
      from: fromAddress,
      to,
      subject: `[ISOCAL] Link ket qua hieu chuan ${certificateNo}`,
      text: `Day la link ket qua hieu chuan ${certificateNo}${deviceLabel} co chu ky so cua KTV:\n${certUrl}`,
    });
    console.log(`[EmailService] ✓ ĐÃ GỬI THÀNH CÔNG email chứng nhận tới ${to} (MessageId: ${info.messageId})`);
    return { sent: true };
  } catch (err) {
    console.error(`[EmailService] ✕ Gửi email chứng nhận thất bại tới ${to}:`, err);
    return { sent: false };
  }
};

/**
 * Gửi email nhắc nhở hạn hiệu chuẩn thiết bị (Trước 30 ngày / 7 ngày)
 */
export const sendCrmCalibrationReminderEmail = async ({
  to,
  companyName,
  daysRemaining,
  devices,
  contractCode,
  cycleYear,
}: {
  to: string;
  companyName?: string;
  daysRemaining: number;
  devices: Array<{ name: string; model?: string | null; serial_number?: string | null; due_date: string }>;
  contractCode?: string | null;
  cycleYear?: number | null;
}): Promise<{ sent: boolean }> => {
  const transporter = getMailTransporter();
  const titleDays = daysRemaining <= 7 ? 'CON 7 NGAY' : 'CON 30 NGAY';
  const urgentSubject = `[ISOCAL] Thong bao nhac han hieu chuan thiet bi (${titleDays})`;
  
  const deviceLines = devices
    .map(
      (d, idx) =>
        `  ${idx + 1}. ${d.name} (Model: ${d.model || '—'}, S/N: ${d.serial_number || '—'}) - Han den ngay: ${d.due_date}`,
    )
    .join('\n');

  const contractInfo = contractCode
    ? `\nTheo Hop dong dinh ky: ${contractCode}${cycleYear ? ` (Dot Nam thu ${cycleYear})` : ''}`
    : '';

  const text = `Kinh gui Quy khach hang ${companyName || ''},\n\nCong ty Co phan Hieu chuan ISOCAL xin thong bao: Cac thiet bi do luong sau day sap den han hieu chuan/kiem dinh (con khoang ${daysRemaining} ngay):${contractInfo}\n\n${deviceLines}\n\nDe dam bao he thong do luong hoat dong chinh xac va tuan thu ISO/IEC 17025, kinh moi Quy khach gui yeu cau hieu chuan tai cong thong tin:\nhttp://localhost:5173/internal/customer/service-requests/new\n\nHoac lien he phong Kinh doanh ISOCAL: 0935.556.139 / kinhdoanh@isocal.vn.\n\nTran trong,\nISOCAL Calibration Team`;

  console.log(`\n======================================================`);
  console.log(`[CRM Email] Nhắc hạn ${daysRemaining} ngày cho ${to} (${devices.length} thiết bị)`);
  console.log(`======================================================\n`);

  if (!transporter) {
    console.warn(`[EmailService] ⚠ Chưa cấu hình SMTP, bỏ qua gửi email CRM.`);
    return { sent: false };
  }

  try {
    const fromAddress = env.smtp.user || env.smtp.from;
    const info = await transporter.sendMail({
      from: fromAddress,
      to,
      subject: urgentSubject,
      text,
    });
    console.log(`[EmailService] ✓ ĐÃ GỬI THÀNH CÔNG email nhắc hạn CRM tới ${to} (MessageId: ${info.messageId})`);
    return { sent: true };
  } catch (err) {
    console.error(`[EmailService] ✕ Gửi email nhắc hạn CRM thất bại tới ${to}:`, err);
    return { sent: false };
  }
};

/**
 * Gửi email thông báo hệ thống đã tự động thiết lập Lệnh công việc (Work Order)
 * cho đợt hiệu chuẩn định kỳ (Năm 2, Năm 3...) trước 1 tháng theo yêu cầu
 */
export const sendCrmPeriodicWorkOrderCreatedEmail = async ({
  to,
  companyName,
  contractCode,
  cycleYear,
  workOrderCode,
  scheduledDate,
  devices,
}: {
  to: string;
  companyName?: string;
  contractCode: string;
  cycleYear: number;
  workOrderCode: string;
  scheduledDate: string;
  devices: Array<{ name: string; model?: string | null; serial_number?: string | null }>;
}): Promise<{ sent: boolean }> => {
  const transporter = getMailTransporter();
  const subject = `[ISOCAL] Thiet lap Lenh cong viec hieu chuan dinh ky Nam ${cycleYear} (Hop dong ${contractCode})`;

  const deviceLines = devices
    .map(
      (d, idx) =>
        `  ${idx + 1}. ${d.name} (Model: ${d.model || '—'}, S/N: ${d.serial_number || '—'})`,
    )
    .join('\n');

  const text = `Kinh gui Quy khach hang ${companyName || ''},\n\nTheo Hop dong hieu chuan dinh ky ${contractCode}, he thong ISOCAL da tu dong thiet lap Lenh cong viec (${workOrderCode}) cho Dot hieu chuan Nam thu ${cycleYear} (du kien ngay ${scheduledDate}).\n\nDanh sach thiet bi thuoc dot hieu chuan nay:\n${deviceLines}\n\nTruong phong Ky thuat ISOCAL da tiep nhan va dang sap xep Ky thuat vien chuyen trach cung chuan doi chung de lien he ho tro Quy cong ty.\n\nHotline ho tro: 0935.556.139 / Email: kinhdoanh@isocal.vn\n\nTran trong,\nISOCAL Calibration Team`;

  console.log(`\n======================================================`);
  console.log(`[CRM Email] Thông báo tạo Lệnh công việc định kỳ ${contractCode} (Năm ${cycleYear}) cho ${to}`);
  console.log(`======================================================\n`);

  if (!transporter) {
    console.warn(`[EmailService] ⚠ Chưa cấu hình SMTP, bỏ qua gửi email Work Order CRM.`);
    return { sent: false };
  }

  try {
    const fromAddress = env.smtp.user || env.smtp.from;
    const info = await transporter.sendMail({
      from: fromAddress,
      to,
      subject,
      text,
    });
    console.log(`[EmailService] ✓ ĐÃ GỬI THÀNH CÔNG email tạo Work Order định kỳ tới ${to} (MessageId: ${info.messageId})`);
    return { sent: true };
  } catch (err) {
    console.error(`[EmailService] ✕ Gửi email tạo Work Order định kỳ thất bại tới ${to}:`, err);
    return { sent: false };
  }
};


