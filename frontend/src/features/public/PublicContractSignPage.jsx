import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import DigitalSignatureStamp from '../../components/DigitalSignatureStamp.jsx';
import './PublicPortal.css';

const formatMoney = (val) => `${new Intl.NumberFormat('vi-VN').format(Number(val) || 0)} đ`;
const formatDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? val : d.toLocaleDateString('vi-VN');
};

export default function PublicContractSignPage() {
  const { token } = useParams();
  const [contract, setContract] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Form ký số & OTP
  const [signerName, setSignerName] = useState('');
  const [signerPosition, setSignerPosition] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpMessage, setOtpMessage] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [signSuccess, setSignSuccess] = useState(false);

  const fetchContract = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/public/contracts/${token}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error?.message || 'Không thể tải hợp đồng.');
      }
      setContract(data.data);
      if (data.data?.party_a?.representative) {
        setSignerName(data.data.party_a.representative);
      }
      if (data.data?.party_a?.position) {
        setSignerPosition(data.data.party_a.position);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchContract();
  }, [token]);

  const handleSendOtp = async () => {
    if (!signerName.trim()) {
      alert('Vui lòng nhập họ và tên người đại diện ký hợp đồng.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/public/contracts/${token}/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signer_name: signerName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error?.message || 'Không thể gửi mã OTP.');
      }
      setOtpSent(true);
      setOtpMessage(data.data?.message || 'Mã OTP 6 số đã được gửi tới email của Quý khách.');
    } catch (err) {
      alert(`Lỗi: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignContract = async () => {
    if (!otpCode.trim()) {
      alert('Vui lòng nhập mã OTP xác thực.');
      return;
    }
    if (!agreed) {
      alert('Vui lòng đánh dấu xác nhận đồng ý với các điều khoản của Hợp đồng.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/public/contracts/${token}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signer_name: signerName.trim(),
          signer_position: signerPosition.trim() || undefined,
          otp_code: otpCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error?.message || 'Ký hợp đồng không thành công.');
      }
      setSignSuccess(true);
      setContract(data.data);
    } catch (err) {
      alert(`Lỗi ký hợp đồng: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="pub-wrapper">
        <div className="pub-card loading-box">
          <div className="pub-spinner" />
          <p>Đang tải văn bản hợp đồng từ ISOCAL...</p>
        </div>
      </div>
    );
  }

  if (error || !contract) {
    return (
      <div className="pub-wrapper">
        <div className="pub-card error-box">
          <h2>Không tìm thấy hợp đồng</h2>
          <p className="pub-error-desc">{error || 'Liên kết ký hợp đồng không tồn tại hoặc đã hết hạn.'}</p>
          <p>Vui lòng liên hệ ISOCAL qua Hotline: <strong>1900-ISOCAL</strong> để nhận lại liên kết mới.</p>
        </div>
      </div>
    );
  }

  const isSigned = contract.status === 'Signed';
  const isApproved = contract.status === 'Approved';
  const signatures = contract.signatures || [];
  const companySignature = signatures.find((s) => s.purpose === 'CompanyApproval') || null;
  const customerSignature = signatures.find((s) => s.purpose === 'CustomerApproval') || null;

  return (
    <div className="pub-wrapper">
      <div className="pub-container">
        {/* Header */}
        <header className="pub-header">
          <div className="pub-brand">
            <span className="pub-logo">⚖️ ISOCAL</span>
            <span className="pub-brand-sub">Hệ thống Ký kết Hợp đồng Điện tử An toàn & Pháp lý</span>
          </div>
          <div className="pub-doc-code">
            <span className="pub-code-badge" style={{ background: '#ecfdf5', color: '#059669' }}>HỢP ĐỒNG KINH TẾ</span>
            <h3>{contract.contract_code}</h3>
          </div>
        </header>

        {/* Thông báo trạng thái */}
        {signSuccess || isSigned ? (
          <div className="pub-alert approved" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong>✔ HỢP ĐỒNG ĐÃ ĐƯỢC HAI BÊN KÝ SỐ HOÀN TẤT</strong>
              <p style={{ margin: '4px 0 0' }}>Hai bên đã hoàn tất thủ tục ký điện tử có xác thực OTP. Tài liệu đã được niêm phong chống sửa đổi.</p>
            </div>
            <a
              href={`/api/v1/public/contracts/${token}/pdf`}
              target="_blank"
              rel="noreferrer"
              className="pub-btn pub-btn-success"
              style={{ textDecoration: 'none', flexShrink: 0, marginLeft: '16px' }}
            >
              ⬇ Tải Hợp đồng đã ký (PDF)
            </a>
          </div>
        ) : isApproved ? (
          <div className="pub-alert" style={{ background: '#eff6ff', border: '1.5px solid #bfdbfe', color: '#1e40af' }}>
            <strong>✍ MỜI QUÝ KHÁCH KIỂM TRA & KÝ SỐ HỢP ĐỒNG</strong>
            <p style={{ margin: '4px 0 0' }}>Đại diện ISOCAL đã ký số bên dưới. Quý khách vui lòng kiểm tra nội dung và ký số qua OTP Email để xác nhận.</p>
          </div>
        ) : null}

        {/* Tiêu đề & Căn cứ */}
        <div className="pub-card pub-section" style={{ textAlign: 'center' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: '1.3rem', color: '#0f172a' }}>{contract.title}</h2>
          <p style={{ margin: 0, color: '#64748b', fontSize: '0.84rem' }}>
            Số: <strong>{contract.contract_code}</strong> · Ngày ký: {formatDate(contract.sign_date || new Date())}
          </p>
        </div>

        {/* Thông tin Bên A và Bên B */}
        <div className="pub-card pub-section">
          <div className="pub-grid-2">
            <div>
              <h4 className="pub-sec-title">BÊN A (BÊN SỬ DỤNG DỊCH VỤ - KHÁCH HÀNG)</h4>
              <p className="pub-main-text"><strong>{contract.party_a?.name || contract.party_a_name}</strong></p>
              <p>Mã số thuế: {contract.party_a?.tax_code || '—'}</p>
              <p>Địa chỉ: {contract.party_a?.address || '—'}</p>
              <p>Đại diện: <strong>{contract.party_a?.representative || contract.party_a_representative || '—'}</strong></p>
              <p>Chức vụ: {contract.party_a?.position || contract.party_a_position || '—'}</p>
            </div>
            <div>
              <h4 className="pub-sec-title">BÊN B (BÊN CUNG CẤP DỊCH VỤ - ISOCAL)</h4>
              <p className="pub-main-text"><strong>{contract.party_b?.name || contract.party_b_name}</strong></p>
              <p>Mã số thuế: {contract.party_b?.tax_code || '0109876543'}</p>
              <p>Địa chỉ: {contract.party_b?.address || 'Khu Công Nghệ Cao, Hà Nội'}</p>
              <p>Đại diện: <strong>{contract.party_b?.representative || contract.party_b_representative || 'Ban Giám Đốc'}</strong></p>
              <p>Chức vụ: {contract.party_b?.position || contract.party_b_position || 'Giám đốc'}</p>
            </div>
          </div>
        </div>

        {/* Danh mục thiết bị & Dịch vụ */}
        <div className="pub-card pub-section">
          <h4 className="pub-sec-title">ĐIỀU 1: PHẠM VI DỊCH VỤ & GIÁ TRỊ HỢP ĐỒNG</h4>
          <div className="pub-table-wrap">
            <table className="pub-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>STT</th>
                  <th>Hạng mục dịch vụ</th>
                  <th style={{ width: '60px', textAlign: 'center' }}>SL</th>
                  <th style={{ width: '120px', textAlign: 'right' }}>Đơn giá</th>
                  <th style={{ width: '110px', textAlign: 'right' }}>Chiết khấu</th>
                  <th style={{ width: '130px', textAlign: 'right' }}>Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {(contract.items || []).map((item, idx) => (
                  <tr key={item.id || idx}>
                    <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                    <td>
                      <div className="pub-item-name">{item.name}</div>
                      {item.description ? <div className="pub-item-sub">{item.description}</div> : null}
                    </td>
                    <td style={{ textAlign: 'center' }}>{item.quantity}</td>
                    <td style={{ textAlign: 'right' }}>{formatMoney(item.unit_price)}</td>
                    <td style={{ textAlign: 'right', color: item.discount_amount > 0 ? '#b91c1c' : '#64748b' }}>
                      {item.discount_amount > 0 ? `-${formatMoney(item.discount_amount)}` : '0 đ'}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatMoney(item.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pub-totals-box">
            <div className="pub-total-row">
              <span>Cộng tiền dịch vụ:</span>
              <span>{formatMoney(contract.subtotal)}</span>
            </div>
            {contract.discount_amount > 0 ? (
              <div className="pub-total-row" style={{ color: '#b91c1c' }}>
                <span>Tổng chiết khấu:</span>
                <span>-{formatMoney(contract.discount_amount)}</span>
              </div>
            ) : null}
            {contract.travel_fee > 0 ? (
              <div className="pub-total-row">
                <span>Chi phí đi lại & vận chuyển:</span>
                <span>{formatMoney(contract.travel_fee)}</span>
              </div>
            ) : null}
            {contract.tax_amount > 0 ? (
              <div className="pub-total-row">
                <span>Thuế GTGT (VAT):</span>
                <span>{formatMoney(contract.tax_amount)}</span>
              </div>
            ) : null}
            <div className="pub-total-row highlight">
              <span>TỔNG GIÁ TRỊ HỢP ĐỒNG:</span>
              <span className="pub-grand-total">{formatMoney(contract.total_amount)}</span>
            </div>
            {contract.total_in_words ? (
              <div style={{ fontSize: '0.78rem', color: '#475569', fontStyle: 'italic', marginTop: '4px' }}>
                Bằng chữ: {contract.total_in_words}
              </div>
            ) : null}
          </div>
        </div>

        {/* Điều khoản chung */}
        <div className="pub-card pub-section">
          <h4 className="pub-sec-title">ĐIỀU 2: ĐIỀU KHOẢN CHUNG & PHÁP LÝ</h4>
          <ul style={{ paddingLeft: '20px', fontSize: '0.84rem', color: '#475569', lineHeight: '1.7', margin: 0 }}>
            <li>Thời hạn thanh toán: Trong vòng <strong>{contract.payment_term_days || 30} ngày</strong> kể từ khi hoàn tất dịch vụ và nhận đủ hoá đơn tài chính.</li>
            <li>Hợp đồng được ký kết dưới hình thức điện tử phù hợp với Luật Giao dịch Điện tử số 20/2023/QH15 và Nghị định số 130/2018/NĐ-CP của Chính phủ.</li>
            <li>Hai bên thừa nhận tính pháp lý, giá trị chứng cứ và tính ràng buộc của chữ ký điện tử đã được xác thực mã OTP qua email đại diện hợp pháp.</li>
            <li>File hợp đồng sau khi ký kết được gắn tem chứng thư số điện tử và lưu trữ toàn vẹn bằng hàm băm SHA-256.</li>
          </ul>
        </div>

        {/* KHU VỰC CHỮ KÝ SỐ HAI BÊN */}
        <div className="pub-card pub-section">
          <h4 className="pub-sec-title">ĐẠI DIỆN HAI BÊN KÝ TÊN VÀ ĐÓNG DẤU ĐIỆN TỬ</h4>
          <div className="pub-grid-2">
            {/* Cột Bên A: Khách hàng */}
            <div style={{ borderRight: '1px solid #f1f5f9', paddingRight: '16px' }}>
              <div style={{ textAlign: 'center', marginBottom: '8px' }}>
                <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>ĐẠI DIỆN BÊN A (KHÁCH HÀNG)</strong>
                <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{contract.party_a?.name || contract.party_a_name}</div>
              </div>

              {customerSignature ? (
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <DigitalSignatureStamp
                    signature={customerSignature}
                    organization={contract.party_a?.name || contract.party_a_name}
                    type="customer"
                  />
                </div>
              ) : isApproved ? (
                /* Form thực hiện ký số cho khách hàng */
                <div style={{ background: '#f8fafc', border: '1.5px dashed #059669', borderRadius: '8px', padding: '16px' }}>
                  <h5 style={{ margin: '0 0 10px', color: '#065f46', fontSize: '0.86rem' }}>✍️ Thực hiện Ký số Điện tử Bên A</h5>

                  <div className="pub-form-group" style={{ marginBottom: '10px' }}>
                    <label>Họ và tên người ký:</label>
                    <input
                      type="text"
                      placeholder="VD: Nguyễn Văn An"
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      disabled={otpSent}
                    />
                  </div>

                  <div className="pub-form-group" style={{ marginBottom: '10px' }}>
                    <label>Chức vụ:</label>
                    <input
                      type="text"
                      placeholder="VD: Giám đốc / Đại diện pháp luật"
                      value={signerPosition}
                      onChange={(e) => setSignerPosition(e.target.value)}
                      disabled={otpSent}
                    />
                  </div>

                  {!otpSent ? (
                    <div>
                      <p style={{ fontSize: '0.76rem', color: '#64748b', margin: '8px 0 12px' }}>
                        Mã OTP xác thực sẽ được gửi tới email liên hệ đã đăng ký ({contract.customer_email_masked || 'của Quý khách'}).
                      </p>
                      <button
                        type="button"
                        className="pub-btn pub-btn-success"
                        style={{ width: '100%' }}
                        onClick={handleSendOtp}
                        disabled={submitting}
                      >
                        {submitting ? 'Đang gửi mã...' : '📧 Gửi mã OTP xác thực ký số'}
                      </button>
                    </div>
                  ) : (
                    <div>
                      {otpMessage ? (
                        <div style={{ fontSize: '0.78rem', color: '#047857', background: '#ecfdf5', padding: '8px 10px', borderRadius: '6px', marginBottom: '10px' }}>
                          ✔ {otpMessage}
                        </div>
                      ) : null}

                      <div className="pub-form-group" style={{ marginBottom: '12px' }}>
                        <label>Nhập mã OTP 6 số từ email:</label>
                        <input
                          type="text"
                          maxLength={6}
                          placeholder="Nhập 6 chữ số OTP"
                          style={{ fontSize: '1.2rem', letterSpacing: '4px', textAlign: 'center', fontWeight: 'bold' }}
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value)}
                        />
                      </div>

                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', marginBottom: '14px' }}>
                        <input
                          type="checkbox"
                          id="agree-chk"
                          checked={agreed}
                          onChange={(e) => setAgreed(e.target.checked)}
                          style={{ marginTop: '2px' }}
                        />
                        <label htmlFor="agree-chk" style={{ fontSize: '0.74rem', color: '#475569', cursor: 'pointer' }}>
                          Tôi xác nhận là người có thẩm quyền đại diện Bên A và đồng ý ký số Hợp đồng này.
                        </label>
                      </div>

                      <button
                        type="button"
                        className="pub-btn pub-btn-primary"
                        style={{ width: '100%', padding: '12px', fontSize: '0.92rem' }}
                        onClick={handleSignContract}
                        disabled={submitting || !agreed || otpCode.length < 6}
                      >
                        {submitting ? 'Đang xác thực & Ký...' : '✔ Xác nhận & Ký số Hợp đồng'}
                      </button>

                      <div style={{ textAlign: 'center', marginTop: '8px' }}>
                        <button
                          type="button"
                          style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '0.74rem', cursor: 'pointer', textDecoration: 'underline' }}
                          onClick={handleSendOtp}
                          disabled={submitting}
                        >
                          Gửi lại mã OTP
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '24px 0', color: '#94a3b8', fontStyle: 'italic', fontSize: '0.84rem' }}>
                  (Hợp đồng đang chờ ISOCAL phê duyệt trước khi ký)
                </div>
              )}
            </div>

            {/* Cột Bên B: ISOCAL */}
            <div style={{ paddingLeft: '16px' }}>
              <div style={{ textAlign: 'center', marginBottom: '8px' }}>
                <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>ĐẠI DIỆN BÊN B (ISOCAL)</strong>
                <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{contract.party_b?.name || contract.party_b_name}</div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <DigitalSignatureStamp
                  signature={companySignature}
                  organization={contract.party_b?.name || contract.party_b_name}
                  type="company"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="pub-footer">
          <p>© 2026 CÔNG TY CỔ PHẦN THIẾT BỊ ĐO LƯỜNG ISOCAL</p>
          <p>Hợp đồng điện tử ký số an toàn theo tiêu chuẩn ISO/IEC 17025 và Luật Giao dịch Điện tử Việt Nam</p>
        </footer>
      </div>
    </div>
  );
}
