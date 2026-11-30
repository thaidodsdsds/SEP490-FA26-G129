import { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import { ERROR_CODES } from '../../common/constants.js';
import { AppError } from '../../common/errors.js';
import { buildSuccessResponse } from '../../common/response.js';
import dataSource from '../../database/dataSource.js';
import { Contract, Customer, DigitalSignature, Account, Certificate } from '../../database/entities.js';
import {
  approveQuotation,
  getQuotationDetail,
  rejectQuotation,
} from '../quotations/quotations.service.js';
import {
  findContractOrFail,
  mapContract,
  ensureWorkOrderForContract,
} from '../contracts/contracts.service.js';
import {
  CUSTOMER_SIGNATURE_PURPOSE,
  createSignatureRecord,
  finalizeSignedContract,
  listContractSignatures,
} from '../contracts/contract-signature.service.js';
import { getSignedContractAbsolutePath } from '../contracts/contract-pdf.service.js';
import {
  createPublicToken,
  issueContractSigningOTP,
  verifyContractSigningOTP,
  verifyPublicToken,
} from './public-token.service.js';
import {
  sendCertificateNotificationEmail,
  sendContractForSigningEmail,
  sendContractSigningOTPEmail,
  sendQuotationNotificationEmail,
} from '../../common/emailService.js';
import { getCertificateDetail } from '../certificates/certificates.service.js';
import { getCertificateAbsolutePath } from '../certificates/certificate-pdf.service.js';
import env from '../../config/env.js';

const maskEmail = (email: string): string => {
  const [user, domain] = email.split('@');
  if (!domain || user.length <= 2) return email;
  const maskedUser = user.slice(0, 2) + '*'.repeat(Math.max(1, user.length - 2));
  return `${maskedUser}@${domain}`;
};

/**
 * Tra cứu email gửi thông báo của khách hàng
 */
const resolveCustomerEmail = async (customerId: number): Promise<string> => {
  if (process.env.TEST_CUSTOMER_EMAIL) {
    return process.env.TEST_CUSTOMER_EMAIL;
  }

  const account = await dataSource.getRepository(Account).findOne({
    where: { customer_id: customerId },
    order: { id: 'ASC' },
  });
  if (account?.email && !account.email.endsWith('.test') && !account.email.includes('example.com')) {
    return account.email;
  }

  const customer = await dataSource.getRepository(Customer).findOne({
    where: { id: customerId },
  });
  if ((customer as any)?.email) return (customer as any).email;

  return 'nguyendinhduong131004@gmail.com';
};

// ==================== BÁO GIÁ CÔNG KHAI (QUOTATIONS) ====================

export const getPublicQuotationHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { token } = req.params;
    const payload = verifyPublicToken(token, 'quotation');
    const quotation = await getQuotationDetail(payload.id);

    res.status(200).json(
      buildSuccessResponse({
        ...quotation,
        token,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const respondPublicQuotationHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { token } = req.params;
    const payload = verifyPublicToken(token, 'quotation');
    const { action, reject_reason } = req.body as {
      action?: string;
      reject_reason?: string;
    };

    if (action !== 'approve' && action !== 'reject') {
      throw new AppError(
        'Hành động không hợp lệ. Chỉ chấp nhận "approve" hoặc "reject".',
        400,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }

    let updated;
    if (action === 'approve') {
      updated = await approveQuotation(payload.id);
    } else {
      updated = await rejectQuotation(payload.id, reject_reason);
    }

    res.status(200).json(buildSuccessResponse(updated));
  } catch (error) {
    next(error);
  }
};

// ==================== HỢP ĐỒNG CÔNG KHAI (CONTRACTS) ====================

export const getPublicContractHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { token } = req.params;
    const payload = verifyPublicToken(token, 'contract');
    const contract = await findContractOrFail(payload.id);
    const signatures = await listContractSignatures(payload.id);
    const detail = mapContract(contract, undefined, signatures);

    // Lấy email khách hàng đã đăng ký để hiển thị gợi ý gửi OTP
    const customerEmail = await resolveCustomerEmail(contract.customer_id);

    res.status(200).json(
      buildSuccessResponse({
        ...detail,
        token,
        customer_email_masked: maskEmail(customerEmail),
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const sendContractOTPHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { token } = req.params;
    const payload = verifyPublicToken(token, 'contract');
    const contract = await findContractOrFail(payload.id);

    if (contract.status !== 'Approved') {
      throw new AppError(
        `Không thể gửi OTP ký cho hợp đồng ở trạng thái "${contract.status}". Hợp đồng phải được ISOCAL duyệt trước.`,
        400,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }

    const customerEmail = await resolveCustomerEmail(contract.customer_id);
    const signerName = (req.body?.signer_name as string) || contract.party_a_representative || 'Đại diện Khách hàng';

    const { code } = issueContractSigningOTP(contract.id, customerEmail);

    await sendContractSigningOTPEmail({
      to: customerEmail,
      contractCode: contract.contract_code,
      otpCode: code,
      signerName,
    });

    res.status(200).json(
      buildSuccessResponse({
        sent: true,
        email_masked: maskEmail(customerEmail),
        message: `Mã OTP đã được gửi tới email ${maskEmail(customerEmail)}. Hiệu lực trong 10 phút.`,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const signPublicContractHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { token } = req.params;
    const payload = verifyPublicToken(token, 'contract');
    const contract = await findContractOrFail(payload.id);

    if (contract.status !== 'Approved') {
      throw new AppError(
        `Chỉ có thể ký hợp đồng đã được Bên B (ISOCAL) duyệt. Trạng thái hiện tại: "${contract.status}".`,
        400,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }

    const { signer_name, signer_position, otp_code } = req.body as {
      signer_name?: string;
      signer_position?: string;
      otp_code?: string;
    };

    const cleanSignerName = (signer_name || '').trim();
    if (!cleanSignerName) {
      throw new AppError('Họ và tên người đại diện ký là bắt buộc.', 400, ERROR_CODES.VALIDATION_ERROR);
    }

    if (!otp_code || !otp_code.trim()) {
      throw new AppError('Vui lòng nhập mã OTP xác thực được gửi tới email.', 400, ERROR_CODES.VALIDATION_ERROR);
    }

    // Xác thực OTP
    const { email: verifiedEmail } = verifyContractSigningOTP(contract.id, otp_code);

    // Tìm tài khoản ký đại diện (nếu có tài khoản khách hàng, dùng tài khoản đó, nếu không fallback account admin 1)
    const customerAccount = await dataSource.getRepository(Account).findOne({
      where: { customer_id: contract.customer_id },
      order: { id: 'ASC' },
    });
    const signerId = customerAccount?.id || contract.created_by || 1;

    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
    const userAgent = req.headers['user-agent'] || 'Unknown';

    const now = new Date();

    await dataSource.transaction(async (manager) => {
      await createSignatureRecord(
        manager,
        contract,
        CUSTOMER_SIGNATURE_PURPOSE,
        signerId,
        cleanSignerName,
        {
          signer_position: (signer_position || '').trim() || contract.party_a_position || 'Đại diện Bên A',
          signer_email: verifiedEmail,
          ip_address: clientIp,
          user_agent: userAgent,
          verification_method: 'Email OTP (Nghị định 130/2018/NĐ-CP & Luật GDĐT 2023)',
          verified_at: now.toISOString(),
        },
      );

      contract.status = 'Signed';
      contract.party_a_representative = cleanSignerName;
      if (signer_position) {
        contract.party_a_position = signer_position.trim();
      }
      contract.updated_at = now;

      await manager.getRepository(Contract).save(contract);
      await ensureWorkOrderForContract(manager, contract);
    });

    try {
      await finalizeSignedContract(contract.id);
    } catch (pdfError) {
      console.error('[PublicContract] Không thể tạo file PDF sau khi ký:', pdfError);
    }

    const signatures = await listContractSignatures(contract.id);
    const updatedDetail = mapContract(contract, undefined, signatures);

    res.status(200).json(buildSuccessResponse(updatedDetail));
  } catch (error) {
    next(error);
  }
};

export const getPublicContractPdfHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { token } = req.params;
    const payload = verifyPublicToken(token, 'contract');
    const contract = await findContractOrFail(payload.id);

    if (!contract.signed_file_url) {
      throw new AppError(
        'Hợp đồng chưa hoàn tất ký kết hai bên hoặc đang xử lý file PDF.',
        404,
        ERROR_CODES.NOT_FOUND,
      );
    }

    const filePath = getSignedContractAbsolutePath(contract.signed_file_url);
    if (!fs.existsSync(filePath)) {
      throw new AppError('File PDF hợp đồng không tồn tại trên máy chủ.', 404, ERROR_CODES.NOT_FOUND);
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${contract.contract_code}_signed.pdf"`,
    );
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    next(error);
  }
};

// ==================== CHỨNG NHẬN CÔNG KHAI (CERTIFICATES) ====================

export const getPublicCertificateHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { token } = req.params;
    const payload = verifyPublicToken(token, 'certificate');

    const detail = await getCertificateDetail(payload.id);

    res.status(200).json(
      buildSuccessResponse({
        ...detail,
        token,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const getPublicCertificatePdfHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { token } = req.params;
    const payload = verifyPublicToken(token, 'certificate');

    const cert = await dataSource.getRepository(Certificate).findOne({
      where: { id: payload.id },
    });

    if (!cert || !cert.file_url) {
      throw new AppError('File PDF chứng nhận chưa sẵn sàng.', 404, ERROR_CODES.NOT_FOUND);
    }

    const filePath = getCertificateAbsolutePath(cert.file_url);
    if (!fs.existsSync(filePath)) {
      throw new AppError('File PDF chứng nhận không tồn tại trên máy chủ.', 404, ERROR_CODES.NOT_FOUND);
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${cert.certificate_no}.pdf"`,
    );
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    next(error);
  }
};

// ==================== CÔNG CỤ STAFF: TẠO & GỬI LINK CÔNG KHAI ====================

export const getQuotationShareLinkHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const quotationId = Number(req.params.quotationId);
    const quotation = await getQuotationDetail(quotationId);
    const token = createPublicToken('quotation', quotation.id, quotation.customer?.id);
    const shareUrl = `${env.frontendUrl}/public/quotations/${token}`;

    res.status(200).json(
      buildSuccessResponse({
        token,
        share_url: shareUrl,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const sendQuotationEmailHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const quotationId = Number(req.params.quotationId);
    const quotation = await getQuotationDetail(quotationId);
    const customerEmail = await resolveCustomerEmail(quotation.customer?.id || 0);

    const token = createPublicToken('quotation', quotation.id, quotation.customer?.id);
    const shareUrl = `${env.frontendUrl}/public/quotations/${token}`;

    await sendQuotationNotificationEmail({
      to: customerEmail,
      fullName: quotation.customer?.company_name,
      quotationCode: quotation.quotation_code,
      totalAmount: quotation.total_amount,
      viewUrl: shareUrl,
    });

    res.status(200).json(
      buildSuccessResponse({
        sent: true,
        email: customerEmail,
        share_url: shareUrl,
        message: `Đã gửi email báo giá thành công tới ${customerEmail}.`,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const getContractShareLinkHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const contractId = Number(req.params.contractId);
    const contract = await findContractOrFail(contractId);
    const token = createPublicToken('contract', contract.id, contract.customer_id);
    const shareUrl = `${env.frontendUrl}/public/contracts/${token}`;

    res.status(200).json(
      buildSuccessResponse({
        token,
        share_url: shareUrl,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const sendContractEmailHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const contractId = Number(req.params.contractId);
    const contract = await findContractOrFail(contractId);
    const customerEmail = await resolveCustomerEmail(contract.customer_id);

    const token = createPublicToken('contract', contract.id, contract.customer_id);
    const shareUrl = `${env.frontendUrl}/public/contracts/${token}`;

    await sendContractForSigningEmail({
      to: customerEmail,
      fullName: contract.party_a_name,
      contractCode: contract.contract_code,
      contractTitle: contract.title,
      totalAmount: contract.total_amount,
      signUrl: shareUrl,
    });

    res.status(200).json(
      buildSuccessResponse({
        sent: true,
        email: customerEmail,
        share_url: shareUrl,
        message: `Đã gửi email mời ký hợp đồng thành công tới ${customerEmail}.`,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const getCertificateShareLinkHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const certificateId = Number(req.params.certificateId);
    const detail = await getCertificateDetail(certificateId);
    const customerId = detail.customer_id ?? undefined;
    const token = createPublicToken('certificate', detail.id, customerId);
    const shareUrl = `${env.frontendUrl}/public/certificates/${token}`;

    res.status(200).json(
      buildSuccessResponse({
        token,
        share_url: shareUrl,
      }),
    );
  } catch (error) {
    next(error);
  }
};

export const sendCertificateEmailHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const certificateId = Number(req.params.certificateId);
    const detail = await getCertificateDetail(certificateId);
    const customerEmail = await resolveCustomerEmail(detail.customer_id || 0);

    const customerId = detail.customer_id ?? undefined;
    const token = createPublicToken('certificate', detail.id, customerId);
    const shareUrl = `${env.frontendUrl}/public/certificates/${token}`;

    await sendCertificateNotificationEmail({
      to: customerEmail,
      fullName: detail.customer_name ?? undefined,
      certificateNo: detail.certificate_no,
      deviceName: detail.device_name ?? undefined,
      certUrl: shareUrl,
    });

    res.status(200).json(
      buildSuccessResponse({
        sent: true,
        email: customerEmail,
        share_url: shareUrl,
        message: `Đã gửi email kết quả chứng nhận thành công tới ${customerEmail}.`,
      }),
    );
  } catch (error) {
    next(error);
  }
};
