import express from 'express';
import { authenticate } from '../../middlewares/auth.js';
import {
  getContractShareLinkHandler,
  getPublicCertificateHandler,
  getPublicContractHandler,
  getPublicContractPdfHandler,
  getPublicQuotationHandler,
  getQuotationShareLinkHandler,
  respondPublicQuotationHandler,
  sendContractEmailHandler,
  sendContractOTPHandler,
  sendQuotationEmailHandler,
  signPublicContractHandler,
} from './public.controller.js';

const publicRoutes = express.Router();

// ===== Các endpoint công khai hoàn toàn (Không cần đăng nhập, bảo vệ bằng cryptographic token) =====
publicRoutes.get('/quotations/:token', getPublicQuotationHandler);
publicRoutes.post('/quotations/:token/respond', respondPublicQuotationHandler);

publicRoutes.get('/contracts/:token', getPublicContractHandler);
publicRoutes.post('/contracts/:token/send-otp', sendContractOTPHandler);
publicRoutes.post('/contracts/:token/sign', signPublicContractHandler);
publicRoutes.get('/contracts/:token/pdf', getPublicContractPdfHandler);

publicRoutes.get('/certificates/:token', getPublicCertificateHandler);

// ===== Các endpoint nội bộ cho Nhân viên lấy link / bắn email (Yêu cầu đăng nhập staff) =====
publicRoutes.get('/staff/quotations/:quotationId/share-link', authenticate, getQuotationShareLinkHandler);
publicRoutes.post('/staff/quotations/:quotationId/send-email', authenticate, sendQuotationEmailHandler);
publicRoutes.get('/staff/contracts/:contractId/share-link', authenticate, getContractShareLinkHandler);
publicRoutes.post('/staff/contracts/:contractId/send-email', authenticate, sendContractEmailHandler);

export default publicRoutes;
