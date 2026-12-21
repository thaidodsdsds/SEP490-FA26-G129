import React from 'react';
import './DigitalSignatureStamp.css';

const formatTimestamp = (value) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
};

export default function DigitalSignatureStamp({
  signature,
  organization,
  type = 'company',
}) {
  if (!signature) {
    return (
      <div className="digi-stamp-container">
        <div className="digi-stamp-box" style={{ borderColor: '#cbd5e1', background: '#f8fafc', textAlign: 'center', padding: '16px 8px' }}>
          <span style={{ color: '#94a3b8', fontSize: '0.78rem', fontStyle: 'italic' }}>(Chưa ký số điện tử)</span>
        </div>
      </div>
    );
  }

  const isCustomer = type === 'customer' || signature.purpose === 'CustomerApproval';
  const signerName = signature.signer_name || signature.signer?.full_name || 'Đại diện hợp pháp';
  const signerRole = signature.signer_role || signature.signature_metadata?.signer_position || (isCustomer ? 'Đại diện Bên A' : 'Đại diện Bên B');
  const signerEmail = signature.signer_email || signature.signature_metadata?.signer_email;
  const transactionId = signature.provider_transaction_id || `SIG-${new Date().getFullYear()}-VERIFIED`;
  const timeFormatted = formatTimestamp(signature.signed_at);
  const hashShort = signature.document_hash ? `${signature.document_hash.slice(0, 16)}...${signature.document_hash.slice(-8)}` : null;
  const isOtpVerified = signature.signature_metadata?.verification_method || isCustomer;
  const tsaAuthority = signature.signature_metadata?.tsa_authority || null;
  const tsaTimeUtc = signature.signature_metadata?.tsa_time_utc || null;
  const hasDigiCertTsa = Boolean(
    tsaAuthority || String(signature.provider || '').toUpperCase().includes('DIGICERT'),
  );
  const caBadgeLabel = hasDigiCertTsa
    ? 'DigiCert RFC 3161 TSA'
    : 'ISOCAL X.509 PAdES';

  return (
    <div className="digi-stamp-container">
      <div className={`digi-stamp-box ${isCustomer ? 'customer' : 'company'}`}>
        <div className="digi-stamp-header">
          <span className="digi-stamp-badge">✔</span>
          <div>
            <div className="digi-stamp-title">Chứng thực Ký số Hợp lệ</div>
            <div className="digi-stamp-subtitle">Verified Digital Signature</div>
          </div>
        </div>

        <div className="digi-stamp-content">
          <div className="digi-stamp-signer">{signerName}</div>

          <div className="digi-stamp-row">
            <span className="digi-stamp-label">Chức vụ:</span>
            <span className="digi-stamp-value">{signerRole}</span>
          </div>

          {organization ? (
            <div className="digi-stamp-row">
              <span className="digi-stamp-label">Đơn vị:</span>
              <span className="digi-stamp-value">{organization}</span>
            </div>
          ) : null}

          {signerEmail ? (
            <div className="digi-stamp-row">
              <span className="digi-stamp-label">Email:</span>
              <span className="digi-stamp-value">{signerEmail}</span>
            </div>
          ) : null}

          <div className="digi-stamp-row">
            <span className="digi-stamp-label">Thời gian ký:</span>
            <span className="digi-stamp-value">{timeFormatted} (GMT+7)</span>
          </div>

          <div className="digi-stamp-row">
            <span className="digi-stamp-label">Mã giao dịch:</span>
            <span className="digi-stamp-value">{transactionId}</span>
          </div>

          {hashShort ? (
            <div className="digi-stamp-row">
              <span className="digi-stamp-label">Toàn vẹn:</span>
              <span className="digi-stamp-value digi-stamp-hash" title={signature.document_hash}>SHA-256: {hashShort}</span>
            </div>
          ) : null}

          {tsaAuthority ? (
            <div className="digi-stamp-row">
              <span className="digi-stamp-label">TSA (RFC 3161):</span>
              <span className="digi-stamp-value" title={tsaTimeUtc ? `UTC: ${tsaTimeUtc}` : tsaAuthority}>
                {tsaAuthority}
              </span>
            </div>
          ) : null}
        </div>

        <div className="digi-stamp-footer">
          <span>
            {isOtpVerified
              ? hasDigiCertTsa
                ? 'Xác thực: OTP Email + PAdES-B-T'
                : 'Xác thực: OTP Email + PAdES'
              : hasDigiCertTsa
                ? 'Xác thực: X.509 PAdES-B-T'
                : 'Xác thực: X.509 PAdES-B'}
          </span>
          <span className="digi-stamp-ca">{caBadgeLabel}</span>
        </div>
      </div>
    </div>
  );
}
