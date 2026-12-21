import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import forge from 'node-forge';

export interface IsocalCertificateBundle {
  p12Buffer: Buffer;
  passphrase: string;
  rootCertPath: string;
  p12Path: string;
  subject: string;
  issuer: string;
  serial: string;
  thumbprintSha256: string;
}

let cachedBundle: IsocalCertificateBundle | null = null;

const getCertsDir = (): string => path.resolve(process.cwd(), 'certs');

const getPassphrase = (): string =>
  process.env.ESIGN_P12_PASSPHRASE?.trim() || 'ISOCAL-eSign-2026';

const randomPositiveSerialHex = (): string => {
  const bytes = crypto.randomBytes(12);
  bytes[0] = (bytes[0]! & 0x7f) | 0x01; // positive ASN.1 INTEGER
  return bytes.toString('hex').toUpperCase();
};

const formatDn = (attrs: forge.pki.CertificateField[]): string =>
  attrs
    .map((a) => `${a.shortName || a.name}=${a.value}`)
    .join(', ');

/**
 * Đảm bảo cặp Chứng thư số Root CA nội bộ (`ISOCAL-Root-CA.crt`) và chứng thư ký số
 * End-Entity (`isocal-signer.p12`, RSA-2048 + SHA-256) tồn tại ổn định tại `backend/certs/`.
 *
 * - Khi cài `backend/certs/ISOCAL-Root-CA.crt` vào Trusted Root Certification Authorities trên Windows,
 *   Adobe Acrobat Reader sẽ xác thực chữ ký PAdES/PKCS#7 nhúng trong PDF với tích xanh hợp lệ.
 */
export const ensureIsocalSigningCertificate = (): IsocalCertificateBundle => {
  if (cachedBundle) {
    return cachedBundle;
  }

  const certsDir = getCertsDir();
  fs.mkdirSync(certsDir, { recursive: true });

  const rootCertPath = path.join(certsDir, 'ISOCAL-Root-CA.crt');
  const rootKeyPath = path.join(certsDir, 'ISOCAL-Root-CA.key');
  const p12Path = path.join(certsDir, 'isocal-signer.p12');
  const metaPath = path.join(certsDir, 'isocal-signer-meta.json');
  const passphrase = getPassphrase();

  if (fs.existsSync(p12Path) && fs.existsSync(rootCertPath) && fs.existsSync(metaPath)) {
    try {
      const p12Buffer = fs.readFileSync(p12Path);
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      cachedBundle = {
        p12Buffer,
        passphrase,
        rootCertPath,
        p12Path,
        subject: String(meta.subject || 'CN=ISOCAL Calibration Laboratory (eSign)'),
        issuer: String(meta.issuer || 'CN=ISOCAL Metrology Root CA'),
        serial: String(meta.serial || ''),
        thumbprintSha256: String(meta.thumbprintSha256 || ''),
      };
      return cachedBundle;
    } catch {
      // Nếu file bị hỏng thì tự sinh lại sạch sẽ
    }
  }

  const now = new Date();
  const rootNotBefore = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const rootNotAfter = new Date(now.getTime() + 10 * 365 * 24 * 60 * 60 * 1000);
  const leafNotAfter = new Date(now.getTime() + 5 * 365 * 24 * 60 * 60 * 1000);

  // 1. Sinh cặp khóa RSA-2048 & chứng thư ISOCAL Root CA
  const rootKeys = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const rootCert = forge.pki.createCertificate();
  rootCert.publicKey = rootKeys.publicKey;
  rootCert.serialNumber = randomPositiveSerialHex();
  rootCert.validity.notBefore = rootNotBefore;
  rootCert.validity.notAfter = rootNotAfter;

  const rootAttrs: forge.pki.CertificateField[] = [
    { name: 'commonName', value: 'ISOCAL Metrology Root CA' },
    { name: 'organizationName', value: 'ISOCAL Calibration Laboratory JSC' },
    { shortName: 'OU', value: 'ISO/IEC 17025 Digital Trust Authority' },
    { name: 'localityName', value: 'Ha Noi' },
    { name: 'countryName', value: 'VN' },
  ];
  rootCert.setSubject(rootAttrs);
  rootCert.setIssuer(rootAttrs);
  rootCert.setExtensions([
    { name: 'basicConstraints', cA: true, critical: true },
    {
      name: 'keyUsage',
      critical: true,
      keyCertSign: true,
      cRLSign: true,
      digitalSignature: true,
    },
    { name: 'subjectKeyIdentifier' },
  ]);
  rootCert.sign(rootKeys.privateKey, forge.md.sha256.create());

  // 2. Sinh cặp khóa RSA-2048 & chứng thư End-Entity ký số PDF được ký bởi ISOCAL Root CA
  const signerKeys = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const signerCert = forge.pki.createCertificate();
  signerCert.publicKey = signerKeys.publicKey;
  signerCert.serialNumber = randomPositiveSerialHex();
  signerCert.validity.notBefore = rootNotBefore;
  signerCert.validity.notAfter = leafNotAfter;

  const signerAttrs: forge.pki.CertificateField[] = [
    { name: 'commonName', value: 'ISOCAL Calibration Laboratory (eSign)' },
    { name: 'organizationName', value: 'ISOCAL Calibration Laboratory JSC' },
    { shortName: 'OU', value: 'Phong Hieu chuan & Kiem dinh ISO/IEC 17025' },
    { name: 'localityName', value: 'Ha Noi' },
    { name: 'countryName', value: 'VN' },
    { name: 'emailAddress', value: 'esign@isocal.vn' },
  ];
  signerCert.setSubject(signerAttrs);
  signerCert.setIssuer(rootAttrs);
  signerCert.setExtensions([
    { name: 'basicConstraints', cA: false, critical: true },
    {
      name: 'keyUsage',
      critical: true,
      digitalSignature: true,
      nonRepudiation: true,
    },
    {
      name: 'extKeyUsage',
      emailProtection: true,
      codeSigning: false,
      clientAuth: true,
    },
    { name: 'subjectKeyIdentifier' },
    {
      name: 'authorityKeyIdentifier',
      keyIdentifier: (rootCert as any).generateSubjectKeyIdentifier().getBytes(),
    },
  ]);
  signerCert.sign(rootKeys.privateKey, forge.md.sha256.create());

  // 3. Xuất PEM Root CA + PKCS#12 (.p12) kèm chuỗi chứng thư đầy đủ
  const rootPem = forge.pki.certificateToPem(rootCert);
  const rootKeyPem = forge.pki.privateKeyToPem(rootKeys.privateKey);
  fs.writeFileSync(rootCertPath, rootPem, 'utf8');
  fs.writeFileSync(rootKeyPath, rootKeyPem, 'utf8');

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(
    signerKeys.privateKey,
    [signerCert, rootCert],
    passphrase,
    {
      algorithm: '3des',
      friendlyName: 'ISOCAL Calibration Laboratory (eSign)',
    },
  );
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  const p12Buffer = Buffer.from(p12Der, 'binary');
  fs.writeFileSync(p12Path, p12Buffer);

  const signerDerBytes = forge.asn1.toDer(forge.pki.certificateToAsn1(signerCert)).getBytes();
  const thumbprintSha256 = crypto
    .createHash('sha256')
    .update(Buffer.from(signerDerBytes, 'binary'))
    .digest('hex')
    .toUpperCase();

  const subject = formatDn(signerAttrs);
  const issuer = formatDn(rootAttrs);
  const serial = signerCert.serialNumber.toUpperCase();

  fs.writeFileSync(
    metaPath,
    JSON.stringify(
      {
        subject,
        issuer,
        serial,
        thumbprintSha256,
        algorithm: 'RSA-2048 / SHA-256 (PKCS#7 / PAdES)',
        validFrom: rootNotBefore.toISOString(),
        validTo: leafNotAfter.toISOString(),
        rootCertFile: 'ISOCAL-Root-CA.crt',
      },
      null,
      2,
    ),
    'utf8',
  );

  cachedBundle = {
    p12Buffer,
    passphrase,
    rootCertPath,
    p12Path,
    subject,
    issuer,
    serial,
    thumbprintSha256,
  };
  return cachedBundle;
};
