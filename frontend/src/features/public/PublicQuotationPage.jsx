import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import './PublicPortal.css';

const formatMoney = (val) => `${new Intl.NumberFormat('vi-VN').format(Number(val) || 0)} đ`;
const formatDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? val : d.toLocaleDateString('vi-VN');
};

export default function PublicQuotationPage() {
  const { token } = useParams();
  const [quotation, setQuotation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [actionModal, setActionModal] = useState(null); // 'approve' | 'reject'
  const [rejectReason, setRejectReason] = useState('');
  const [signerName, setSignerName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState(null);

  const fetchQuotation = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/public/quotations/${token}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error?.message || 'Không thể tải báo giá.');
      }
      setQuotation(data.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQuotation();
  }, [token]);

  const handleRespond = async (action) => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/public/quotations/${token}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          reject_reason: action === 'reject' ? rejectReason : undefined,
          signer_name: signerName.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error?.message || 'Thao tác không thành công.');
      }
      setActionModal(null);
      setSuccessMessage(
        action === 'approve'
          ? 'Quý khách đã chấp thuận báo giá thành công! ISOCAL sẽ tiến hành lập Hợp đồng dịch vụ.'
          : 'Quý khách đã gửi yêu cầu điều chỉnh báo giá tới ISOCAL.',
      );
      fetchQuotation();
    } catch (err) {
      alert(`Lỗi: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="pub-wrapper">
        <div className="pub-card loading-box">
          <div className="pub-spinner" />
          <p>Đang tải thông tin báo giá từ ISOCAL...</p>
        </div>
      </div>
    );
  }

  if (error || !quotation) {
    return (
      <div className="pub-wrapper">
        <div className="pub-card error-box">
          <h2>Không tìm thấy báo giá</h2>
          <p className="pub-error-desc">{error || 'Liên kết không tồn tại hoặc đã hết hạn.'}</p>
          <p>Vui lòng liên hệ bộ phận kinh doanh ISOCAL qua Hotline: <strong>1900-ISOCAL</strong> để được hỗ trợ.</p>
        </div>
      </div>
    );
  }

  const isSent = quotation.status === 'Sent';
  const isApproved = quotation.status === 'Approved';
  const isRejected = quotation.status === 'Rejected';

  return (
    <div className="pub-wrapper">
      <div className="pub-container">
        {/* Header */}
        <header className="pub-header">
          <div className="pub-brand">
            <span className="pub-logo">⚖️ ISOCAL</span>
            <span className="pub-brand-sub">Hệ thống Quản lý Hiệu chuẩn & Kiểm định Đo lường</span>
          </div>
          <div className="pub-doc-code">
            <span className="pub-code-badge">BÁO GIÁ DỊCH VỤ</span>
            <h3>{quotation.quotation_code}</h3>
          </div>
        </header>

        {/* Thông báo kết quả thao tác */}
        {successMessage ? (
          <div className="pub-alert success">
            <span>✔</span> {successMessage}
          </div>
        ) : null}

        {/* Trạng thái Báo giá */}
        {isApproved ? (
          <div className="pub-alert approved">
            <strong>✔ BÁO GIÁ ĐÃ ĐƯỢC CHẤP THUẬN</strong>
            <p>Quý khách đã duyệt báo giá này vào ngày {formatDate(quotation.customer_responded_at || new Date())}. Nhân viên ISOCAL đang chuẩn bị Hợp đồng kinh tế gửi Quý khách.</p>
          </div>
        ) : isRejected ? (
          <div className="pub-alert rejected">
            <strong>✕ BÁO GIÁ ĐÃ BỊ TỪ CHỐI / YÊU CẦU ĐIỀU CHỈNH</strong>
            {quotation.customer_reject_reason ? <p>Lý do: {quotation.customer_reject_reason}</p> : null}
          </div>
        ) : null}

        {/* Thông tin khách hàng & Phiếu yêu cầu */}
        <div className="pub-card pub-section">
          <div className="pub-grid-2">
            <div>
              <h4 className="pub-sec-title">Đơn vị nhận báo giá (Khách hàng)</h4>
              <p className="pub-main-text"><strong>{quotation.customer?.company_name}</strong></p>
              {quotation.customer?.tax_code ? <p>Mã số thuế: {quotation.customer.tax_code}</p> : null}
              <p>Địa chỉ: {quotation.customer?.address || '—'}</p>
            </div>
            <div>
              <h4 className="pub-sec-title">Thông tin yêu cầu dịch vụ</h4>
              <p>Mã yêu cầu: <strong>{quotation.service_request?.request_code}</strong></p>
              <p>Địa điểm hiệu chuẩn: <strong>{quotation.service_request?.location_type === 'On-site' ? 'Tại hiện trường (On-site)' : 'Tại phòng thí nghiệm ISOCAL (In-lab)'}</strong></p>
              <p>Ngày mong muốn: {formatDate(quotation.service_request?.preferred_date)}</p>
            </div>
          </div>
        </div>

        {/* Bảng hạng mục báo giá */}
        <div className="pub-card pub-section">
          <h4 className="pub-sec-title">Chi tiết danh mục thiết bị & đơn giá hiệu chuẩn</h4>
          <div className="pub-table-wrap">
            <table className="pub-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>STT</th>
                  <th>Thiết bị & Quy trình đo</th>
                  <th style={{ width: '60px', textAlign: 'center' }}>SL</th>
                  <th style={{ width: '120px', textAlign: 'right' }}>Đơn giá</th>
                  <th style={{ width: '110px', textAlign: 'right' }}>Chiết khấu</th>
                  <th style={{ width: '130px', textAlign: 'right' }}>Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {(quotation.line_items || []).map((item, idx) => (
                  <tr key={item.id || idx}>
                    <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                    <td>
                      <div className="pub-item-name">{item.device_name || item.device?.name || 'Thiết bị đo'}</div>
                      <div className="pub-item-sub">
                        {item.device_model ? `Model: ${item.device_model} · ` : ''}
                        {item.device_serial ? `Số máy: ${item.device_serial} · ` : ''}
                        Quy trình: <em>{item.procedure_name || item.procedure?.name || 'SOP Chuẩn'}</em>
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }}>{item.quantity}</td>
                    <td style={{ textAlign: 'right' }}>{formatMoney(item.unit_price)}</td>
                    <td style={{ textAlign: 'right', color: item.discount_amount > 0 ? '#b91c1c' : '#64748b' }}>
                      {item.discount_amount > 0 ? `-${formatMoney(item.discount_amount)}` : '0 đ'}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatMoney(item.line_total || item.total_price || item.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Tổng tiền */}
          <div className="pub-totals-box">
            <div className="pub-total-row">
              <span>Cộng tiền dịch vụ:</span>
              <span>{formatMoney(quotation.subtotal)}</span>
            </div>
            {quotation.discount_amount > 0 ? (
              <div className="pub-total-row" style={{ color: '#b91c1c' }}>
                <span>Tổng chiết khấu:</span>
                <span>-{formatMoney(quotation.discount_amount)}</span>
              </div>
            ) : null}
            {quotation.travel_fee > 0 ? (
              <div className="pub-total-row">
                <span>Phí đi lại & vận chuyển:</span>
                <span>{formatMoney(quotation.travel_fee)}</span>
              </div>
            ) : null}
            <div className="pub-total-row highlight">
              <span>TỔNG CỘNG THANH TOÁN:</span>
              <span className="pub-grand-total">{formatMoney(quotation.total_amount)}</span>
            </div>
          </div>
        </div>

        {/* Thanh tác vụ Duyệt / Từ chối dành cho Khách hàng */}
        {isSent ? (
          <div className="pub-action-bar">
            <div className="pub-action-info">
              <span>💡 Quý khách có thể chấp thuận hoặc yêu cầu điều chỉnh báo giá trực tuyến ngay tại đây mà không cần đăng nhập.</span>
            </div>
            <div className="pub-action-btns">
              <button
                type="button"
                className="pub-btn pub-btn-danger"
                onClick={() => setActionModal('reject')}
              >
                ✕ Yêu cầu điều chỉnh / Từ chối
              </button>
              <button
                type="button"
                className="pub-btn pub-btn-primary"
                onClick={() => setActionModal('approve')}
              >
                ✓ Chấp thuận Báo giá ngay
              </button>
            </div>
          </div>
        ) : null}

        {/* Footer */}
        <footer className="pub-footer">
          <p>© 2026 CÔNG TY CỔ PHẦN THIẾT BỊ ĐO LƯỜNG ISOCAL</p>
          <p>Phòng Thí nghiệm Hiệu chuẩn Đạt chuẩn Quốc tế ISO/IEC 17025:2017</p>
        </footer>
      </div>

      {/* Modal Chấp thuận */}
      {actionModal === 'approve' ? (
        <div className="pub-modal-overlay">
          <div className="pub-modal">
            <h3>Xác nhận Chấp thuận Báo giá</h3>
            <p>Quý khách đồng ý với phạm vi công việc và đơn giá trong Báo giá <strong>{quotation.quotation_code}</strong>?</p>
            <div className="pub-form-group">
              <label>Họ và tên người đại diện duyệt (tùy chọn):</label>
              <input
                type="text"
                placeholder="VD: Nguyễn Văn A (Phụ trách thiết bị)"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
              />
            </div>
            <div className="pub-modal-actions">
              <button type="button" className="pub-btn pub-btn-gray" onClick={() => setActionModal(null)} disabled={submitting}>
                Đóng
              </button>
              <button type="button" className="pub-btn pub-btn-primary" onClick={() => handleRespond('approve')} disabled={submitting}>
                {submitting ? 'Đang xử lý...' : 'Xác nhận Chấp thuận'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal Từ chối */}
      {actionModal === 'reject' ? (
        <div className="pub-modal-overlay">
          <div className="pub-modal">
            <h3>Yêu cầu Điều chỉnh / Từ chối Báo giá</h3>
            <p>Quý khách vui lòng cho biết lý do hoặc các điểm cần điều chỉnh (đơn giá, số lượng, thời gian thực hiện):</p>
            <div className="pub-form-group">
              <textarea
                rows={3}
                placeholder="Nhập lý do hoặc yêu cầu điều chỉnh..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </div>
            <div className="pub-modal-actions">
              <button type="button" className="pub-btn pub-btn-gray" onClick={() => setActionModal(null)} disabled={submitting}>
                Đóng
              </button>
              <button type="button" className="pub-btn pub-btn-danger" onClick={() => handleRespond('reject')} disabled={submitting}>
                {submitting ? 'Đang gửi...' : 'Gửi yêu cầu'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
