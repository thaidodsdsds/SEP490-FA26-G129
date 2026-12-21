import crypto from 'node:crypto';
import signpdfModule, { Signer } from '@signpdf/signpdf';
import { plainAddPlaceholder } from '@signpdf/placeholder-plain';
import { SUBFILTER_ETSI_CADES_DETACHED } from '@signpdf/utils';
import type {
  PdfSigningProvider,
  PdfSigningRequest,
  PdfSigningResult,
} from './signing-provider.interface.js';

const signpdf = (signpdfModule as any).default || signpdfModule;

interface VnptSmartCaConfig {
  apiUrl: string;
  clientId: string;
  clientSecret: string;
  credentialId: string;
}

class VnptRemoteHashSigner extends Signer {
  constructor(
    private readonly config: VnptSmartCaConfig,
    private readonly meta: { documentCode?: string; reason: string },
  ) {
    super();
  }

  async sign(pdfBuffer: Buffer): Promise<Buffer> {
    const digestBase64 = crypto.createHash('sha256').update(pdfBuffer).digest('base64');

    const response = await fetch(`${this.config.apiUrl.replace(/\/$/, '')}/csc/v1/signatures/signHash`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Id': this.config.clientId,
        'X-Client-Secret': this.config.clientSecret,
      },
      body: JSON.stringify({
        credentialID: this.config.credentialId,
        hashAlgo: '2.16.840.1.101.3.4.2.1', // SHA-256 OID
        signAlgo: '1.2.840.113549.1.1.11', // sha256WithRSAEncryption
        hash: [digestBase64],
        description: `${this.meta.reason}${this.meta.documentCode ? ` (${this.meta.documentCode})` : ''}`,
      }),
    });

    if (!response.ok) {
      throw new Error(`VNPT SmartCA API error: HTTP ${response.status}`);
    }

    const payload = (await response.json()) as { signatures?: string[] };
    const cmsBase64 = payload?.signatures?.[0];
    if (!cmsBase64) {
      throw new Error('VNPT SmartCA không trả về chữ ký CMS/PKCS#7 hợp lệ.');
    }

    return Buffer.from(cmsBase64, 'base64');
  }
}

/**
 * Adapter chuẩn Cloud HSM / Remote Signing (VNPT SmartCA / Viettel MySign theo Thông tư 16/2019/TT-BTTTT).
 *
 * Chỉ cần bật biến môi trường:
 *   ESIGN_PROVIDER=VNPT_SMARTCA
 *   VNPT_CA_API_URL=https://rmgateway.vnptit.vn
 *   VNPT_CA_CLIENT_ID=...
 *   VNPT_CA_CLIENT_SECRET=...
 *   VNPT_CA_CREDENTIAL_ID=...
 * là toàn bộ quy trình cấp Chứng nhận & Hợp đồng tự động chuyển sang ký số CA được Bộ TT&TT cấp phép
 * mà không phải sửa bất kỳ bảng DB hay giao diện nào.
 */
export class VnptSmartCaPdfSigningProvider implements PdfSigningProvider {
  readonly providerName = 'VNPT-SMARTCA-REMOTE';

  private readConfig(): VnptSmartCaConfig {
    const apiUrl = process.env.VNPT_CA_API_URL?.trim() || '';
    const clientId = process.env.VNPT_CA_CLIENT_ID?.trim() || '';
    const clientSecret = process.env.VNPT_CA_CLIENT_SECRET?.trim() || '';
    const credentialId = process.env.VNPT_CA_CREDENTIAL_ID?.trim() || '';

    if (!apiUrl || !clientId || !clientSecret || !credentialId) {
      throw new Error(
        'Thiếu cấu hình VNPT SmartCA (VNPT_CA_API_URL, VNPT_CA_CLIENT_ID, VNPT_CA_CLIENT_SECRET, VNPT_CA_CREDENTIAL_ID).',
      );
    }

    return { apiUrl, clientId, clientSecret, credentialId };
  }

  async signPdf(request: PdfSigningRequest): Promise<PdfSigningResult> {
    const config = this.readConfig();

    const pdfWithPlaceholder = plainAddPlaceholder({
      pdfBuffer: request.pdfBuffer,
      reason: request.reason,
      contactInfo: request.contactInfo || 'esign@isocal.vn',
      name: request.signerName,
      location: request.location || 'Ha Noi, Vietnam',
      subFilter: SUBFILTER_ETSI_CADES_DETACHED,
      signatureLength: 16384,
    });

    const signer = new VnptRemoteHashSigner(config, {
      documentCode: request.documentCode,
      reason: request.reason,
    });

    const signedPdfBuffer: Buffer = await signpdf.sign(pdfWithPlaceholder, signer);
    const documentSha256 = crypto
      .createHash('sha256')
      .update(signedPdfBuffer)
      .digest('hex');

    return {
      signedPdfBuffer,
      provider: this.providerName,
      certificateSubject: `VNPT SmartCA Credential (${config.credentialId})`,
      certificateIssuer: 'VNPT Certification Authority (VNPT-CA)',
      certificateSerial: config.credentialId,
      documentSha256,
      signedAt: new Date().toISOString(),
    };
  }
}
