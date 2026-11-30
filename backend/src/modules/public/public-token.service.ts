import crypto from 'node:crypto';
import env from '../../config/env.js';
import { AppError } from '../../common/errors.js';
import { ERROR_CODES } from '../../common/constants.js';

export type PublicTokenType = 'quotation' | 'contract' | 'certificate';

export interface PublicTokenPayload {
  type: PublicTokenType;
  id: number;
  customerId?: number;
  exp: number; // Unix timestamp in seconds
}

interface ContractOTPRecord {
  code: string;
  email: string;
  expiresAt: number; // Unix ms
  attempts: number;
}

// In-memory OTP storage for contract signing (10-minute expiry)
const otpCache = new Map<number, ContractOTPRecord>();

/**
 * Sinh token truy cập công khai an toàn được ký bởi HMAC SHA-256
 */
export const createPublicToken = (
  type: PublicTokenType,
  id: number,
  customerId?: number,
  durationDays = 30,
): string => {
  const exp = Math.floor(Date.now() / 1000) + durationDays * 86400;
  const payload: PublicTokenPayload = {
    type,
    id,
    customerId,
    exp,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', env.jwt.secret)
    .update(payloadB64)
    .digest('base64url');

  return `${payloadB64}.${signature}`;
};

/**
 * Giải mã và kiểm tra tính hợp lệ của token
 */
export const verifyPublicToken = (
  token: string,
  expectedType?: PublicTokenType,
): PublicTokenPayload => {
  if (!token || typeof token !== 'string') {
    throw new AppError('Token không hợp lệ.', 400, ERROR_CODES.VALIDATION_ERROR);
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new AppError('Định dạng token không đúng.', 400, ERROR_CODES.VALIDATION_ERROR);
  }

  const [payloadB64, signature] = parts;
  const expectedSignature = crypto
    .createHmac('sha256', env.jwt.secret)
    .update(payloadB64)
    .digest('base64url');

  if (signature !== expectedSignature) {
    throw new AppError('Chữ ký token không hợp lệ hoặc đã bị thay đổi.', 401, ERROR_CODES.UNAUTHORIZED);
  }

  let payload: PublicTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
  } catch {
    throw new AppError('Dữ liệu token bị lỗi.', 400, ERROR_CODES.VALIDATION_ERROR);
  }

  if (expectedType && payload.type !== expectedType) {
    throw new AppError(
      `Token này không dùng cho ${expectedType}.`,
      400,
      ERROR_CODES.VALIDATION_ERROR,
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.exp && payload.exp < nowSec) {
    throw new AppError(
      'Liên kết đã hết hạn truy cập. Vui lòng liên hệ ISOCAL để nhận liên kết mới.',
      410,
      ERROR_CODES.UNAUTHORIZED,
    );
  }

  return payload;
};

/**
 * Sinh mã OTP 6 số để xác thực ký hợp đồng
 */
export const issueContractSigningOTP = (
  contractId: number,
  email: string,
  ttlMinutes = 10,
): { code: string; expiresAt: Date } => {
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAtMs = Date.now() + ttlMinutes * 60 * 1000;

  otpCache.set(contractId, {
    code,
    email,
    expiresAt: expiresAtMs,
    attempts: 0,
  });

  return {
    code,
    expiresAt: new Date(expiresAtMs),
  };
};

/**
 * Kiểm tra mã OTP ký hợp đồng
 */
export const verifyContractSigningOTP = (
  contractId: number,
  inputCode: string,
): { success: boolean; email: string } => {
  const record = otpCache.get(contractId);
  if (!record) {
    throw new AppError(
      'Chưa có mã OTP nào được gửi hoặc mã đã hết hạn. Vui lòng bấm "Gửi mã OTP".',
      400,
      ERROR_CODES.VALIDATION_ERROR,
    );
  }

  if (Date.now() > record.expiresAt) {
    otpCache.delete(contractId);
    throw new AppError(
      'Mã OTP đã hết hạn (quá 10 phút). Vui lòng yêu cầu mã OTP mới.',
      400,
      ERROR_CODES.VALIDATION_ERROR,
    );
  }

  record.attempts += 1;
  if (record.attempts > 5) {
    otpCache.delete(contractId);
    throw new AppError(
      'Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu mã OTP mới.',
      429,
      ERROR_CODES.VALIDATION_ERROR,
    );
  }

  if (record.code !== inputCode.trim()) {
    throw new AppError('Mã OTP không chính xác. Vui lòng kiểm tra lại trong email.', 400, ERROR_CODES.VALIDATION_ERROR);
  }

  const email = record.email;
  otpCache.delete(contractId);
  return { success: true, email };
};
