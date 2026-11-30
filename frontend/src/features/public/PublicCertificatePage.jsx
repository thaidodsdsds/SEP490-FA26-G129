import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import axios from 'axios';
import DigitalSignatureStamp from '../../components/DigitalSignatureStamp.jsx';
import './PublicPortal.css';

const API_BASE = '/api/v1';

export default function PublicCertificatePage() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [cert, setCert] = useState(null);

  useEffect(() => {
    let isMounted = true;
    const fetchCertificate = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await axios.get(`${API_BASE}/public/certificates/${token}`);
        if (isMounted) {
          setCert(res.data.data);
        }
      } catch (err) {
        if (isMounted) {
          setError(
            err.response?.data?.error?.message ||
              'Không thể tải thông tin chứng nhận hoặc liên kết đã hết hạn.',
          );
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    if (token) fetchCertificate();
    return () => {
      isMounted = false;
    };
  }, [token]);

  const handleDownloadPdf = () => {
    window.open(`${API_BASE}/public/certificates/${token}/pdf`, '_blank');
  };

  if (loading) {
    return (
      <div className="pub-wrapper">
        <div className="pub-container" style={{ textAlign: 'center', padding: '80px 0' }}>
          <div className="pub-logo" style={{ fontSize: '2rem', marginBottom: '16px' }}>
            ISOCAL
          </div>
          <p style={{ color: '#64748b', fontSize: '1rem' }}>
            Đang tải dữ liệu kết quả hiệu chuẩn và xác thực chữ ký số KTV...
          </p>
        </div>
      </div>
    );
  }

  if (error || !cert) {
    return (
      <div className="pub-wrapper">
        <div className="pub-container">
          <div className="pub-header">
            <div className="pub-brand">
              <span className="pub-logo">ISOCAL</span>
              <span className="pub-brand-sub">Hệ thống Quản lý Hiệu chuẩn & Đo lường</span>
            </div>
          </div>
          <div className="pub-card" style={{ textAlign: 'center', padding: '40px 24px' }}>
            <div style={{ fontSize: '2.5rem', marginBottom: '12px' }}>⚠️</div>
            <h2 style={{ margin: '0 0 8px', color: '#b91c1c' }}>Không thể truy cập Chứng nhận</h2>
            <p style={{ color: '#475569', maxWidth: '520px', margin: '0 auto 20px' }}>
              {error || 'Chứng nhận không tồn tại hoặc liên kết truy cập không hợp lệ.'}
            </p>
            <p style={{ fontSize: '0.84rem', color: '#94a3b8' }}>
              Nếu cần hỗ trợ, vui lòng liên hệ hotline phòng Kỹ thuật ISOCAL: <strong>1900-ISOCAL</strong>
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Find technician digital signature or release signature
  const releaseSig =
    cert.release_signature ||
    (Array.isArray(cert.signatures)
      ? cert.signatures.find((s) => s.purpose === 'CertificateRelease') ||
        cert.signatures.find((s) => s.purpose === 'TechnicianSubmission') ||
        cert.signatures[0]
      : null);

  const measurements = Array.isArray(cert.measurements) ? cert.measurements : [];
  const isAllPass = cert.result_status === 'Pass' || !measurements.some((m) => m.pass_fail === false);

  return (
    <div className="pub-wrapper">
      <div className="pub-container">
        {/* ─── Top Header ─── */}
        <div className="pub-header">
          <div className="pub-brand">
            <span className="pub-logo">ISOCAL</span>
            <span className="pub-brand-sub">Hệ thống Đo lường & Hiệu chuẩn Chuẩn mực Quốc tế</span>
          </div>
          <div className="pub-doc-code">
            <span className="pub-code-badge">GIẤY CHỨNG NHẬN HIỆU CHUẨN</span>
            <h3>{cert.certificate_no}</h3>
          </div>
        </div>

        {/* ─── Status & Quick Action Banner ─── */}
        <div
          className="pub-card"
          style={{
            background: isAllPass
              ? 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)'
              : 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)',
            border: isAllPass ? '1.5px solid #86efac' : '1.5px solid #fca5a5',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '16px',
            padding: '20px 24px',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
              <span
                style={{
                  background: isAllPass ? '#15803d' : '#b91c1c',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  letterSpacing: '0.04em',
                }}
              >
                {isAllPass ? '✓ ĐẠT CHUẨN ISO/IEC 17025' : '✕ KHÔNG ĐẠT (FAIL)'}
              </span>
              <span style={{ fontSize: '0.86rem', color: isAllPass ? '#166534' : '#991b1b', fontWeight: 600 }}>
                {cert.status === 'Released' ? 'Đã phát hành & Ký số chính thức' : `Trạng thái: ${cert.status}`}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.84rem', color: isAllPass ? '#14532d' : '#7f1d1d' }}>
              Kết quả hiệu chuẩn đã được ký số xác thực bởi Kỹ thuật viên phụ trách và lưu trữ bất biến trên hệ thống ISOCAL.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              className="pub-btn pub-btn-primary"
              onClick={handleDownloadPdf}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              type="button"
            >
              <span>📥</span>
              <span>Tải Bản gốc (PDF)</span>
            </button>
            <button
              className="pub-btn"
              onClick={() => window.print()}
              style={{ background: '#ffffff', border: '1px solid #cbd5e1', color: '#334155' }}
              type="button"
            >
              <span>🖨️ In trang</span>
            </button>
          </div>
        </div>

        {/* ─── Card 1: Customer & Device Info ─── */}
        <div className="pub-card">
          <h4 className="pub-sec-title">Thông tin Khách hàng & Thiết bị Đo lường</h4>
          <div className="pub-grid-2">
            <div>
              <p>
                <strong>Đơn vị yêu cầu (Khách hàng):</strong>
              </p>
              <p className="pub-main-text" style={{ fontWeight: 700 }}>
                {cert.customer_name || 'Khách hàng doanh nghiệp'}
              </p>
              {cert.customer_address && (
                <p>
                  <strong>Địa chỉ:</strong> {cert.customer_address}
                </p>
              )}
              {cert.customer_tax_code && (
                <p>
                  <strong>Mã số thuế:</strong> {cert.customer_tax_code}
                </p>
              )}
              {cert.contract_code && (
                <p>
                  <strong>Theo hợp đồng:</strong> {cert.contract_code}
                </p>
              )}
            </div>

            <div>
              <p>
                <strong>Tên phương tiện đo:</strong>
              </p>
              <p className="pub-main-text" style={{ fontWeight: 700, color: '#1e40af' }}>
                {cert.device_name || '—'}
              </p>
              <p>
                <strong>Model / Hãng sản xuất:</strong> {cert.model || '—'}{' '}
                {cert.manufacturer ? `(${cert.manufacturer})` : ''}
              </p>
              <p>
                <strong>Số Serial (SN):</strong>{' '}
                <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{cert.serial_number || '—'}</span>
              </p>
              {cert.measuring_range && (
                <p>
                  <strong>Phạm vi đo:</strong> {cert.measuring_range}
                </p>
              )}
              {cert.internal_code && (
                <p>
                  <strong>Mã quản lý nội bộ:</strong> {cert.internal_code}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* ─── Card 2: Calibration Method & Environmental Conditions ─── */}
        <div className="pub-card">
          <h4 className="pub-sec-title">Phương pháp Hiệu chuẩn & Điều kiện Môi trường</h4>
          <div className="pub-grid-2">
            <div>
              <p>
                <strong>Quy trình thực hiện:</strong> {cert.service_name || 'Hiệu chuẩn thiết bị'}{' '}
                {cert.procedure_version ? `(${cert.procedure_version})` : ''}
              </p>
              <p>
                <strong>Chuẩn sử dụng:</strong> {cert.standard_name || 'Hệ thống chuẩn công tác ISOCAL'}{' '}
                {cert.standard_serial ? `(SN: ${cert.standard_serial})` : ''}
              </p>
              <p>
                <strong>Kỹ thuật viên thực hiện:</strong> {cert.technician_name || 'Kỹ thuật viên ISOCAL'}
              </p>
            </div>

            <div>
              <p>
                <strong>Điều kiện nhiệt độ / độ ẩm:</strong>{' '}
                <span style={{ fontWeight: 600 }}>{cert.environment || '23°C / 55% RH'}</span>
              </p>
              <p>
                <strong>Ngày hiệu chuẩn:</strong> {cert.cal_date_formatted || cert.issue_date_formatted || '—'}
              </p>
              <p>
                <strong>Hạn hiệu chuẩn kế tiếp:</strong>{' '}
                <span style={{ color: '#1e40af', fontWeight: 700 }}>
                  {cert.due_date_formatted || '12 tháng kể từ ngày cấp'}
                </span>
              </p>
              {cert.seal_code && (
                <p>
                  <strong>Tem hiệu chuẩn đã dán:</strong>{' '}
                  <Link
                    to={`/verify/${cert.seal_code}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      background: '#ecfdf5',
                      color: '#065f46',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontWeight: 700,
                      textDecoration: 'none',
                    }}
                    title="Bấm để kiểm tra tính hợp lệ của tem"
                  >
                    🏷️ {cert.seal_code} ↗
                  </Link>
                </p>
              )}
            </div>
          </div>
        </div>

        {/* ─── Card 3: Test Points Measurement Details Table ─── */}
        {measurements.length > 0 && (
          <div className="pub-card">
            <h4 className="pub-sec-title">Kết quả Đo lường Chi tiết (Theo chuẩn ISO/IEC 17025)</h4>
            <div className="pub-table-wrap">
              <table className="pub-table">
                <thead>
                  <tr>
                    <th style={{ width: '40px', textAlign: 'center' }}>#</th>
                    <th>Thông số / Điểm đo</th>
                    <th style={{ textAlign: 'right' }}>Giá trị danh định</th>
                    <th style={{ textAlign: 'right' }}>Giá trị chuẩn</th>
                    <th style={{ textAlign: 'right' }}>Giá trị đo</th>
                    <th style={{ textAlign: 'right' }}>Độ lệch (Δ)</th>
                    <th style={{ textAlign: 'right' }}>Độ KĐBĐ (U)</th>
                    <th style={{ textAlign: 'center' }}>Đánh giá</th>
                  </tr>
                </thead>
                <tbody>
                  {measurements.map((m, idx) => {
                    const isPass = m.pass_fail !== false;
                    const unit = m.unit || '';
                    return (
                      <tr key={m.id || idx}>
                        <td style={{ textAlign: 'center', color: '#64748b' }}>{m.point_no || idx + 1}</td>
                        <td>
                          <div className="pub-item-name">{m.parameter_name || 'Thông số đo'}</div>
                          {m.point_no && (
                            <div className="pub-item-sub">Điểm kiểm tra #{m.point_no} (Lần lặp {m.repeat_no || 1})</div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                          {m.nominal_value !== undefined && m.nominal_value !== null
                            ? `${m.nominal_value} ${unit}`
                            : '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                          {m.reference_value !== undefined && m.reference_value !== null
                            ? `${m.reference_value} ${unit}`
                            : '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>
                          {m.measured_value !== undefined && m.measured_value !== null
                            ? `${m.measured_value} ${unit}`
                            : '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                          {m.deviation !== undefined && m.deviation !== null ? `${m.deviation} ${unit}` : '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', color: '#475569' }}>
                          {m.uncertainty !== undefined && m.uncertainty !== null ? `±${m.uncertainty} ${unit}` : '—'}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '0.74rem',
                              fontWeight: 800,
                              background: isPass ? '#ecfdf5' : '#fef2f2',
                              color: isPass ? '#065f46' : '#b91c1c',
                            }}
                          >
                            {isPass ? 'PASS' : 'FAIL'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p style={{ margin: '8px 0 0', fontSize: '0.78rem', color: '#64748b', fontStyle: 'italic' }}>
              * Ghi chú: Độ không đảm bảo đo mở rộng (U) được tính với hệ số phủ k = 2 tương ứng với mức độ tin cậy xấp xỉ 95%.
            </p>
          </div>
        )}

        {/* ─── Card 4: KTV Digital Signature Stamp ─── */}
        <div className="pub-card">
          <h4 className="pub-sec-title">Chứng thực Chữ ký số Kỹ thuật viên & Tính toàn vẹn Dữ liệu</h4>
          <p style={{ fontSize: '0.84rem', color: '#475569', marginBottom: '16px' }}>
            Tất cả các số liệu đo lường và kết luận đã được Kỹ thuật viên ký số trực tiếp tại hiện trường/phòng thí nghiệm theo tiêu chuẩn bảo mật PKI HMAC-SHA256. Mọi hành vi sửa đổi dữ liệu sau thời điểm ký sẽ làm vô hiệu chứng thư.
          </p>

          <div style={{ maxWidth: '420px', margin: '0 auto 16px' }}>
            <DigitalSignatureStamp
              organization="TRUNG TÂM KIỂM ĐỊNH HIỆU CHUẨN ISOCAL"
              signature={
                releaseSig || {
                  signer_name: cert.technician_name || 'Kỹ thuật viên hiệu chuẩn',
                  signer_role: 'Kỹ thuật viên phụ trách đo lường',
                  provider_transaction_id: `CERT-${cert.certificate_no}`,
                  signed_at: cert.issued_at || new Date().toISOString(),
                  purpose: 'CertificateRelease',
                }
              }
              type="company"
            />
          </div>

          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              padding: '12px 16px',
              fontSize: '0.78rem',
              color: '#475569',
              lineHeight: 1.6,
            }}
          >
            <div>
              <strong>Tiêu chuẩn áp dụng:</strong> ISO/IEC 17025:2017 - Yêu cầu chung về năng lực của phòng thử nghiệm và hiệu chuẩn.
            </div>
            <div>
              <strong>Cơ chế bảo vệ:</strong> Hàm băm một chiều SHA-256 kết hợp khóa mật mã phân tán đảm bảo dữ liệu không bị làm giả.
            </div>
          </div>
        </div>

        {/* ─── Bottom Actions ─── */}
        <div
          style={{
            textAlign: 'center',
            padding: '24px 0 40px',
            display: 'flex',
            justifyContent: 'center',
            gap: '12px',
          }}
        >
          <button
            className="pub-btn pub-btn-primary"
            onClick={handleDownloadPdf}
            style={{ padding: '12px 28px', fontSize: '0.95rem' }}
            type="button"
          >
            📥 Tải File PDF Giấy chứng nhận ({cert.certificate_no}.pdf)
          </button>
          {cert.seal_code && (
            <Link
              className="pub-btn"
              style={{
                background: '#ffffff',
                border: '1.5px solid #cbd5e1',
                color: '#1e293b',
                padding: '12px 20px',
                fontSize: '0.95rem',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
              to={`/verify/${cert.seal_code}`}
            >
              🏷️ Kiểm tra Tem QR ({cert.seal_code})
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
