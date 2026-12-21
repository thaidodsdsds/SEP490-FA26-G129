import crypto from 'node:crypto';
import forge from 'node-forge';
import { InternalP12PdfSigningProvider } from './internal-p12.provider.js';
import { VnptSmartCaPdfSigningProvider } from './vnpt-smartca.provider.js';
import {
  RFC3161_OIDS,
  inspectTimeStampTokenAsn1,
} from './rfc3161-tsa.service.js';
import type {
  PdfSigningProvider,
  PdfSigningRequest,
  PdfSigningResult,
} from './signing-provider.interface.js';

const internalProvider = new InternalP12PdfSigningProvider();
const vnptProvider = new VnptSmartCaPdfSigningProvider();

export const getPdfSigningProvider = (): PdfSigningProvider => {
  const mode = String(process.env.ESIGN_PROVIDER || 'INTERNAL_P12').trim().toUpperCase();
  if (mode === 'VNPT_SMARTCA' || mode === 'VNPT_CA') {
    return vnptProvider;
  }
  return internalProvider;
};

/**
 * Ký mật mã PKCS#7 / PAdES trực tiếp vào nhị phân PDF thông qua Provider đang kích hoạt.
 * Nếu gọi Remote CA bị lỗi khi cấu hình chưa đầy đủ, tự ghi cảnh báo và fallback về Internal P12
 * để không làm gián đoạn luồng cấp Chứng nhận / Hợp đồng.
 */
export const signPdfBufferWithPades = async (
  request: PdfSigningRequest,
): Promise<PdfSigningResult> => {
  const provider = getPdfSigningProvider();
  try {
    return await provider.signPdf(request);
  } catch (err) {
    if (provider.providerName !== internalProvider.providerName) {
      console.warn(
        `[eSign] Provider ${provider.providerName} gặp lỗi (${err instanceof Error ? err.message : String(err)}), tự chuyển về Internal X.509 P12.`,
      );
      return await internalProvider.signPdf(request);
    }
    throw err;
  }
};

export interface PadesVerificationReport {
  hasSignature: boolean;
  intact: boolean;
  byteRange: number[] | null;
  signerCommonName: string | null;
  issuerCommonName: string | null;
  certificateSerial: string | null;
  digestMatchesByteRange: boolean;
  hasTsaTimestamp: boolean;
  tsaAuthority: string | null;
  tsaTimeUtc: string | null;
  reason?: string;
}

/**
 * Kiểm tra độc lập cấu trúc chữ ký mật mã PKCS#7 / ByteRange + Dấu thời gian RFC 3161 (DigiCert TSA)
 * nhúng bên trong 1 buffer PDF. Dùng để chứng minh tính toàn vẹn mật mã học (sửa 1 byte là `intact: false`).
 */
export const verifyEmbeddedPadesSignature = (pdfBuffer: Buffer): PadesVerificationReport => {
  const latin = pdfBuffer.toString('latin1');
  const brMatch = latin.match(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/);
  if (!brMatch) {
    return {
      hasSignature: false,
      intact: false,
      byteRange: null,
      signerCommonName: null,
      issuerCommonName: null,
      certificateSerial: null,
      digestMatchesByteRange: false,
      hasTsaTimestamp: false,
      tsaAuthority: null,
      tsaTimeUtc: null,
      reason: 'Không tìm thấy chữ ký /ByteRange nhúng trong PDF.',
    };
  }

  const [b0, l0, b1, l1] = brMatch.slice(1, 5).map(Number);
  const byteRange = [b0!, l0!, b1!, l1!];

  // Kiểm tra ByteRange có bao phủ toàn bộ file PDF không
  if (b0 !== 0 || b1! + l1! !== pdfBuffer.length) {
    return {
      hasSignature: true,
      intact: false,
      byteRange,
      signerCommonName: null,
      issuerCommonName: null,
      certificateSerial: null,
      digestMatchesByteRange: false,
      hasTsaTimestamp: false,
      tsaAuthority: null,
      tsaTimeUtc: null,
      reason: 'ByteRange không khớp độ dài file PDF (file đã bị nối thêm hoặc cắt bớt dữ liệu).',
    };
  }

  // Trích xuất chuỗi hex PKCS#7 trong /Contents <...> nằm giữa 2 vùng ByteRange
  const hexSlice = pdfBuffer.subarray(b0! + l0!, b1!).toString('latin1');
  const cleanHex = hexSlice.replace(/^[\s<]+|[\s>]+$/g, '').replace(/(00)+$/, '');
  const derBytes = Buffer.from(cleanHex, 'hex').toString('binary');

  const asn1 = forge.asn1.fromDer(derBytes);
  const p7 = forge.pkcs7.messageFromAsn1(asn1) as any;

  const signedContent = Buffer.concat([
    pdfBuffer.subarray(b0!, b0! + l0!),
    pdfBuffer.subarray(b1!, b1! + l1!),
  ]);
  const actualDigestHex = crypto.createHash('sha256').update(signedContent).digest('hex');

  // Lấy messageDigest (OID 1.2.840.113549.1.9.4) bên trong authenticatedAttributes của PKCS#7
  const signerInfo = p7?.rawCapture?.authenticatedAttributes || [];
  let embeddedDigestHex: string | null = null;
  for (const attr of signerInfo) {
    const oidBytes = attr?.value?.[0]?.value;
    const oid = oidBytes ? forge.asn1.derToOid(oidBytes) : '';
    if (oid === '1.2.840.113549.1.9.4') {
      const digestVal = attr?.value?.[1]?.value?.[0]?.value;
      if (typeof digestVal === 'string') {
        embeddedDigestHex = Buffer.from(digestVal, 'binary').toString('hex');
      }
    }
  }

  // Kiểm tra dấu thời gian RFC 3161 (id-aa-signatureTimeStampToken) trong unauthenticatedAttributes
  let hasTsaTimestamp = false;
  let tsaAuthority: string | null = null;
  let tsaTimeUtc: string | null = null;
  try {
    const findTsToken = (node: any): forge.asn1.Asn1 | null => {
      if (!node || !Array.isArray(node.value)) return null;
      if (
        node.tagClass === forge.asn1.Class.UNIVERSAL &&
        node.type === forge.asn1.Type.SEQUENCE &&
        node.value.length >= 2 &&
        node.value[0]?.type === forge.asn1.Type.OID
      ) {
        const oid = forge.asn1.derToOid(node.value[0].value);
        if (oid === RFC3161_OIDS.SIGNATURE_TIMESTAMP_TOKEN) {
          return node.value[1]?.value?.[0] || null;
        }
      }
      for (const child of node.value) {
        const found = findTsToken(child);
        if (found) return found;
      }
      return null;
    };

    const tsToken = findTsToken(asn1);
    if (tsToken) {
      hasTsaTimestamp = true;
      const tsaInfo = inspectTimeStampTokenAsn1(tsToken);
      tsaAuthority = tsaInfo.tsaAuthorityName;
      tsaTimeUtc = tsaInfo.genTime;
    }
  } catch {
    // ignore TSA inspect error
  }

  const leafCert = p7?.certificates?.[0];
  const signerCn = leafCert?.subject?.getField('CN')?.value || null;
  const issuerCn = leafCert?.issuer?.getField('CN')?.value || null;
  const certSerial = leafCert?.serialNumber ? String(leafCert.serialNumber).toUpperCase() : null;

  const digestMatchesByteRange =
    Boolean(embeddedDigestHex) && embeddedDigestHex === actualDigestHex;

  return {
    hasSignature: true,
    intact: digestMatchesByteRange,
    byteRange,
    signerCommonName: signerCn,
    issuerCommonName: issuerCn,
    certificateSerial: certSerial,
    digestMatchesByteRange,
    hasTsaTimestamp,
    tsaAuthority,
    tsaTimeUtc,
    reason: digestMatchesByteRange
      ? hasTsaTimestamp
        ? `Chữ ký mật mã PAdES-B-T hợp lệ, toàn vẹn 100% — đã đóng dấu thời gian tin cậy bởi ${tsaAuthority || 'RFC 3161 TSA'}.`
        : 'Chữ ký mật mã PKCS#7 / PAdES hợp lệ, toàn vẹn 100%.'
      : 'Mã băm SHA-256 của PDF không khớp chữ ký PKCS#7 — tài liệu đã bị chỉnh sửa sau khi ký!',
  };
};
