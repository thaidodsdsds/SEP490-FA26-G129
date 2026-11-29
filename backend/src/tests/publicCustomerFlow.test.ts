import { describe, it, expect } from 'vitest';
import {
  createPublicToken,
  verifyPublicToken,
  issueContractSigningOTP,
  verifyContractSigningOTP,
} from '../modules/public/public-token.service.js';

describe('Public Token & E-Signing OTP Service', () => {
  it('generates a valid cryptographic public token and decodes it correctly', () => {
    const token = createPublicToken('contract', 101, 20);
    expect(typeof token).toBe('string');
    expect(token.includes('.')).toBe(true);

    const payload = verifyPublicToken(token, 'contract');
    expect(payload.type).toBe('contract');
    expect(payload.id).toBe(101);
    expect(payload.customerId).toBe(20);
  });

  it('rejects tampered or mismatched tokens', () => {
    const token = createPublicToken('quotation', 99, 10);

    // Mismatched expected type
    expect(() => verifyPublicToken(token, 'contract')).toThrow(/Token này không dùng cho contract/);

    // Tampered token
    const tampered = token.slice(0, -3) + 'xyz';
    expect(() => verifyPublicToken(tampered, 'quotation')).toThrow(/không hợp lệ/);
  });

  it('issues an OTP and verifies it accurately within TTL', () => {
    const contractId = 888;
    const testEmail = 'nguyen.van.an@vietnamprecision.com';

    const { code, expiresAt } = issueContractSigningOTP(contractId, testEmail, 10);
    expect(code).toMatch(/^\d{6}$/);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());

    // Wrong code fails
    expect(() => verifyContractSigningOTP(contractId, '000000')).toThrow(/Mã OTP không chính xác/);

    // Correct code succeeds
    const result = verifyContractSigningOTP(contractId, code);
    expect(result.success).toBe(true);
    expect(result.email).toBe(testEmail);

    // Once used, OTP is consumed and deleted
    expect(() => verifyContractSigningOTP(contractId, code)).toThrow(/Chưa có mã OTP nào/);
  });
});
