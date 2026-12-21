import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import forge from 'node-forge';

const OID_SHA256 = '2.16.840.1.101.3.4.2.1';
const OID_TST_INFO = '1.2.840.113549.1.9.16.1.4';

export interface Rfc3161TimestampResult {
  tsaUrl: string;
  timeStampTokenAsn1: forge.asn1.Asn1;
  timeStampTokenDer: Buffer;
  tsaAuthorityName: string | null;
  genTime: string | null;
}

const getDefaultTsaUrls = (): string[] => {
  const custom = process.env.ESIGN_TSA_URL?.trim();
  const list = [
    custom,
    'http://timestamp.digicert.com',
    'https://freetsa.org/tsr',
  ].filter((u): u is string => Boolean(u));
  return [...new Set(list)];
};

/**
 * Đóng gói gói tin chuẩn RFC 3161 TimeStampReq (DER ASN.1) từ mã băm SHA-256 của chữ ký RSA.
 */
export const buildRfc3161TimeStampReqDer = (dataToTimestamp: Buffer): Buffer => {
  const digestBytes = crypto.createHash('sha256').update(dataToTimestamp).digest();
  const nonceBytes = crypto.randomBytes(8);
  nonceBytes[0] = (nonceBytes[0]! & 0x7f) | 0x01; // positive INTEGER

  const asn1 = forge.asn1;
  const req = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
    // version INTEGER { v1(1) }
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.INTEGER, false, '\x01'),
    // messageImprint SEQUENCE { hashAlgorithm AlgorithmIdentifier, hashedMessage OCTET STRING }
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
      asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
        asn1.create(asn1.Class.UNIVERSAL, asn1.Type.OID, false, asn1.oidToDer(OID_SHA256).getBytes()),
        asn1.create(asn1.Class.UNIVERSAL, asn1.Type.NULL, false, ''),
      ]),
      asn1.create(
        asn1.Class.UNIVERSAL,
        asn1.Type.OCTETSTRING,
        false,
        digestBytes.toString('binary'),
      ),
    ]),
    // nonce INTEGER
    asn1.create(
      asn1.Class.UNIVERSAL,
      asn1.Type.INTEGER,
      false,
      nonceBytes.toString('binary'),
    ),
    // certReq BOOLEAN TRUE (yêu cầu DigiCert trả kèm chuỗi chứng thư số X.509 của TSA)
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.BOOLEAN, false, '\xff'),
  ]);

  const derStr = asn1.toDer(req).getBytes();
  return Buffer.from(derStr, 'binary');
};

/**
 * Trích xuất tên TSA (VD: DigiCert SHA256 RSA4096 Timestamp Responder) và thời gian UTC từ TimeStampToken ASN.1.
 * Duyệt trực tiếp cây ASN.1 (vì RFC 3161 SignedData dùng eContentType = id-ct-TSTInfo nên không dùng forge.pkcs7.messageFromAsn1).
 */
export const inspectTimeStampTokenAsn1 = (
  tokenAsn1: forge.asn1.Asn1,
): { tsaAuthorityName: string | null; genTime: string | null } => {
  let tsaAuthorityName: string | null = null;
  let genTime: string | null = null;
  const cnValues: string[] = [];

  const OID_CN = '2.5.4.3';

  const walk = (node: any) => {
    if (!node) return;

    // 1. Tìm cặp (OID 2.5.4.3 = CommonName, String) trong các chứng thư X.509 đính kèm
    if (
      node.tagClass === forge.asn1.Class.UNIVERSAL &&
      node.type === forge.asn1.Type.SEQUENCE &&
      Array.isArray(node.value) &&
      node.value.length === 2 &&
      node.value[0]?.type === forge.asn1.Type.OID &&
      typeof node.value[0]?.value === 'string' &&
      typeof node.value[1]?.value === 'string'
    ) {
      try {
        if (forge.asn1.derToOid(node.value[0].value) === OID_CN) {
          cnValues.push(node.value[1].value);
        }
      } catch {
        // ignore
      }
    }

    // 2. Tìm GeneralizedTime trong TSTInfo (bên trong OCTET STRING của encapContentInfo)
    if (
      !genTime &&
      node.tagClass === forge.asn1.Class.UNIVERSAL &&
      node.type === forge.asn1.Type.GENERALIZEDTIME &&
      typeof node.value === 'string'
    ) {
      const m = node.value.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/);
      genTime = m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : node.value;
    }

    // 3. Nếu là OCTET STRING chứa DER lồng bên trong (TSTInfo), giải mã tiếp
    if (
      !genTime &&
      node.tagClass === forge.asn1.Class.UNIVERSAL &&
      node.type === forge.asn1.Type.OCTETSTRING &&
      typeof node.value === 'string' &&
      node.value.length > 20 &&
      node.value.charCodeAt(0) === 0x30
    ) {
      try {
        const inner = forge.asn1.fromDer(node.value);
        walk(inner);
      } catch {
        // not DER
      }
    }

    if (Array.isArray(node.value)) {
      for (const child of node.value) {
        walk(child);
      }
    }
  };

  try {
    walk(tokenAsn1);
    const preferredCn =
      cnValues.find((v) => /timestamp|tsa/i.test(v)) ||
      cnValues.find((v) => /digicert|freetsa/i.test(v)) ||
      cnValues[0] ||
      null;
    tsaAuthorityName = preferredCn;
  } catch {
    // ignore
  }

  return { tsaAuthorityName, genTime };
};

const postBinaryIpv4 = (
  tsaUrl: string,
  body: Buffer,
  timeoutMs: number,
): Promise<{ statusCode: number; body: Buffer }> =>
  new Promise((resolve, reject) => {
    const parsed = new URL(tsaUrl);
    const transport = parsed.protocol === 'https:' ? https : http;
    const req = transport.request(
      parsed,
      {
        method: 'POST',
        family: 4, // Ép IPv4 tránh lỗi IPv6 ENETUNREACH / timeout trên mạng Wi-Fi VN
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/timestamp-query',
          Accept: 'application/timestamp-reply',
          'Content-Length': body.length,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            body: Buffer.concat(chunks),
          });
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error(`RFC 3161 TSA timeout after ${timeoutMs}ms (${tsaUrl})`));
    });

    req.write(body);
    req.end();
  });

/**
 * Gọi thật sang máy chủ Dấu thời gian mật mã bên thứ 3 chuẩn RFC 3161 (ưu tiên DigiCert TSA:
 * `http://timestamp.digicert.com`, dự phòng `https://freetsa.org/tsr`).
 * Miễn phí 100%, không cần tài khoản/GPKD, ép IPv4 với timeout an toàn.
 */
export const requestRfc3161Timestamp = async (
  signatureBytes: Buffer,
  timeoutMs = 5000,
): Promise<Rfc3161TimestampResult | null> => {
  if (String(process.env.ESIGN_DISABLE_TSA || '').toLowerCase() === 'true') {
    return null;
  }

  const reqDer = buildRfc3161TimeStampReqDer(signatureBytes);
  const urls = getDefaultTsaUrls();

  for (const tsaUrl of urls) {
    try {
      const response = await postBinaryIpv4(tsaUrl, reqDer, timeoutMs);

      if (response.statusCode < 200 || response.statusCode >= 300) {
        continue;
      }

      const respBuf = response.body;
      const respAsn1 = forge.asn1.fromDer(respBuf.toString('binary'));

      // TimeStampResp ::= SEQUENCE { status PKIStatusInfo, timeStampToken ContentInfo OPTIONAL }
      if (!Array.isArray(respAsn1.value) || respAsn1.value.length < 2) {
        continue;
      }

      const statusSeq = respAsn1.value[0];
      const statusInt =
        Array.isArray(statusSeq?.value) && statusSeq.value[0]?.value
          ? String(statusSeq.value[0].value).charCodeAt(0)
          : -1;

      if (statusInt !== 0 && statusInt !== 1) {
        continue;
      }

      const tokenAsn1 = respAsn1.value[1]!;
      const tokenDer = Buffer.from(forge.asn1.toDer(tokenAsn1).getBytes(), 'binary');
      const { tsaAuthorityName, genTime } = inspectTimeStampTokenAsn1(tokenAsn1);

      return {
        tsaUrl,
        timeStampTokenAsn1: tokenAsn1,
        timeStampTokenDer: tokenDer,
        tsaAuthorityName,
        genTime,
      };
    } catch {
      // Thử TSA dự phòng tiếp theo hoặc fallback offline êm ái
    }
  }

  return null;
};

export const RFC3161_OIDS = {
  SHA256: OID_SHA256,
  TST_INFO: OID_TST_INFO,
  SIGNATURE_TIMESTAMP_TOKEN: '1.2.840.113549.1.9.16.2.14',
} as const;
