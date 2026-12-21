import crypto from 'node:crypto';
import forge from 'node-forge';
import signpdfModule, { Signer } from '@signpdf/signpdf';
import { plainAddPlaceholder } from '@signpdf/placeholder-plain';
import { SUBFILTER_ADOBE_PKCS7_DETACHED } from '@signpdf/utils';
import { ensureIsocalSigningCertificate } from './isocal-ca.service.js';
import {
  RFC3161_OIDS,
  requestRfc3161Timestamp,
  type Rfc3161TimestampResult,
} from './rfc3161-tsa.service.js';
import type {
  PdfSigningProvider,
  PdfSigningRequest,
  PdfSigningResult,
} from './signing-provider.interface.js';

const signpdf = (signpdfModule as any).default || signpdfModule;

/**
 * Custom PKCS#7 / PAdES-B-T Signer:
 *  1. Ký vùng ByteRange của PDF bằng chứng thư X.509 RSA-2048 (.p12) của ISOCAL.
 *  2. Gửi mã băm SHA-256 của chữ ký RSA sang máy chủ Dấu thời gian mật mã bên thứ 3
 *     chuẩn RFC 3161 (DigiCert TSA: http://timestamp.digicert.com).
 *  3. Nhúng TimeStampToken thật từ DigiCert vào `unauthenticatedAttributes` [1] của SignerInfo
 *     (OID 1.2.840.113549.1.9.16.2.14 — id-aa-signatureTimeStampToken).
 */
class IsocalPadesTsaSigner extends Signer {
  public tsaResult: Rfc3161TimestampResult | null = null;

  constructor(
    private readonly p12Buffer: Buffer,
    private readonly passphrase: string,
  ) {
    super();
  }

  async sign(pdfBuffer: Buffer, signingTime?: Date): Promise<Buffer> {
    const p12Asn1 = forge.asn1.fromDer(this.p12Buffer.toString('binary'));
    const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, this.passphrase);

    const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];
    const keyBags =
      p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[
        forge.pki.oids.pkcs8ShroudedKeyBag
      ] || [];

    const privateKey = keyBags[0]?.key;
    if (!privateKey) {
      throw new Error('Không tìm thấy Private Key trong chứng thư .p12 của ISOCAL.');
    }

    const certs = certBags
      .map((b) => b.cert)
      .filter((c): c is forge.pki.Certificate => Boolean(c));

    // Tìm End-Entity certificate khớp với privateKey
    const leafCert =
      certs.find((c) => {
        const pub = c.publicKey as forge.pki.rsa.PublicKey;
        const priv = privateKey as forge.pki.rsa.PrivateKey;
        return pub?.n?.equals?.(priv.n);
      }) || certs[0];

    if (!leafCert) {
      throw new Error('Không tìm thấy chứng thư X.509 trong file .p12.');
    }

    const p7 = forge.pkcs7.createSignedData();
    p7.content = forge.util.createBuffer(pdfBuffer.toString('binary'));
    for (const c of certs) {
      p7.addCertificate(c);
    }

    p7.addSigner({
      key: privateKey as any,
      certificate: leafCert,
      digestAlgorithm: forge.pki.oids.sha256,
      authenticatedAttributes: [
        {
          type: forge.pki.oids.contentType,
          value: forge.pki.oids.data,
        },
        {
          type: forge.pki.oids.messageDigest,
        },
        {
          type: forge.pki.oids.signingTime,
          value: (signingTime || new Date()) as any,
        },
      ],
    });

    p7.sign({ detached: true });

    const p7Asn1 = p7.toAsn1();

    // Trích xuất SignerInfo để gắn dấu thời gian RFC 3161 từ DigiCert TSA
    // ContentInfo -> [1] explicit -> SignedData SEQUENCE -> cuối cùng là signerInfos SET -> SignerInfo SEQUENCE
    try {
      const contentInfoChildren = p7Asn1.value as forge.asn1.Asn1[];
      const explicitSignedData = contentInfoChildren[1];
      const signedDataSeq = (explicitSignedData?.value as forge.asn1.Asn1[])?.[0];
      const signedDataChildren = signedDataSeq?.value as forge.asn1.Asn1[];
      const signerInfosSet = signedDataChildren?.[signedDataChildren.length - 1];
      const signerInfoSeq = (signerInfosSet?.value as forge.asn1.Asn1[])?.[0];

      if (signerInfoSeq && Array.isArray(signerInfoSeq.value)) {
        // Trong SignerInfo SEQUENCE, trường OCTET STRING chứa encryptedDigest (chữ ký RSA)
        const sigOctetNode = [...signerInfoSeq.value]
          .reverse()
          .find(
            (n) =>
              n.tagClass === forge.asn1.Class.UNIVERSAL &&
              n.type === forge.asn1.Type.OCTETSTRING &&
              typeof n.value === 'string',
          );

        if (sigOctetNode && typeof sigOctetNode.value === 'string') {
          const rsaSignatureBytes = Buffer.from(sigOctetNode.value, 'binary');
          const tsa = await requestRfc3161Timestamp(rsaSignatureBytes);
          if (tsa) {
            this.tsaResult = tsa;

            // Tạo unauthenticatedAttributes [1] IMPLICIT SET OF Attribute { id-aa-signatureTimeStampToken }
            const tsAttr = forge.asn1.create(
              forge.asn1.Class.UNIVERSAL,
              forge.asn1.Type.SEQUENCE,
              true,
              [
                forge.asn1.create(
                  forge.asn1.Class.UNIVERSAL,
                  forge.asn1.Type.OID,
                  false,
                  forge.asn1.oidToDer(RFC3161_OIDS.SIGNATURE_TIMESTAMP_TOKEN).getBytes(),
                ),
                forge.asn1.create(
                  forge.asn1.Class.UNIVERSAL,
                  forge.asn1.Type.SET,
                  true,
                  [tsa.timeStampTokenAsn1],
                ),
              ],
            );

            const unauthAttrsNode = forge.asn1.create(
              forge.asn1.Class.CONTEXT_SPECIFIC,
              1,
              true,
              [tsAttr],
            );

            signerInfoSeq.value.push(unauthAttrsNode);
          }
        }
      }
    } catch (tsaAttachErr) {
      console.warn('[eSign] Không thể đính kèm DigiCert RFC 3161 TSA, giữ nguyên PAdES-B:', tsaAttachErr);
    }

    const derBytes = forge.asn1.toDer(p7Asn1).getBytes();
    return Buffer.from(derBytes, 'binary');
  }
}

/**
 * Provider ký số PDF chuẩn mật mã PAdES-B-T (ISO 32000 + RFC 3161 Trusted Timestamping):
 * - Ký mật mã PKCS#7 bằng chứng thư số X.509 RSA-2048 (.p12) của Phòng Hiệu chuẩn ISOCAL.
 * - Gọi thật sang dịch vụ Dấu thời gian mật mã bên thứ 3 DigiCert (`http://timestamp.digicert.com`,
 *   chuẩn RFC 3161) để khóa thời gian ký độc lập trên toàn cầu.
 * - Mở bằng Adobe Acrobat Reader hiển thị đầy đủ cả chữ ký ISOCAL lẫn dấu thời gian tin cậy của DigiCert!
 */
export class InternalP12PdfSigningProvider implements PdfSigningProvider {
  readonly providerName = 'ISOCAL-PADES-BT-DIGICERT-TSA';

  async signPdf(request: PdfSigningRequest): Promise<PdfSigningResult> {
    const bundle = ensureIsocalSigningCertificate();

    const pdfWithPlaceholder = plainAddPlaceholder({
      pdfBuffer: request.pdfBuffer,
      reason: request.reason || 'Digitally signed by ISOCAL Calibration Laboratory',
      contactInfo: request.contactInfo || 'esign@isocal.vn',
      name: request.signerName || 'ISOCAL Calibration Laboratory (eSign)',
      location: request.location || 'Ha Noi, Vietnam',
      subFilter: SUBFILTER_ADOBE_PKCS7_DETACHED,
      signatureLength: 24576,
    });

    const signer = new IsocalPadesTsaSigner(bundle.p12Buffer, bundle.passphrase);
    const signedPdfBuffer: Buffer = await signpdf.sign(pdfWithPlaceholder, signer);
    const documentSha256 = crypto
      .createHash('sha256')
      .update(signedPdfBuffer)
      .digest('hex');

    const tsa = signer.tsaResult;

    return {
      signedPdfBuffer,
      provider: tsa ? this.providerName : 'ISOCAL-PADES-X509-P12',
      certificateSubject: bundle.subject,
      certificateIssuer: bundle.issuer,
      certificateSerial: bundle.serial,
      documentSha256,
      signedAt: tsa?.genTime || new Date().toISOString(),
      tsaAuthority: tsa?.tsaAuthorityName || null,
      tsaTimestamp: tsa?.genTime || null,
      tsaUrl: tsa?.tsaUrl || null,
    };
  }
}
