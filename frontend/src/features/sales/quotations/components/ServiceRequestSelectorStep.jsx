import { useState } from 'react';

function ServiceRequestSelectorStep({
  serviceRequests,
  loadingRequests,
  selectedRequestId,
  selectedRequest,
  estimatedCompletionDate,
  onSelectRequest,
  onDateChange,
  onRefreshRequests,
}) {
  const [showDropdown, setShowDropdown] = useState(false);

  return (
    <section className="qt-card" aria-labelledby="qt-step1-heading">
      <div className="qt-section-heading qt-heading-between">
        <div className="qt-heading-left">
          <span className="qt-step">1</span>
          <div>
            <h2 id="qt-step1-heading">Thông tin Phiếu yêu cầu & Thời gian dự kiến</h2>
            <p>
              Báo giá được liên kết trực tiếp với phiếu yêu cầu dịch vụ đã được Kỹ thuật thẩm định.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {selectedRequest && !showDropdown && (
            <button
              className="button button-secondary qt-reset-btn"
              onClick={() => setShowDropdown(true)}
              style={{ fontSize: '0.8rem' }}
              type="button"
            >
              ⇄ Đổi phiếu yêu cầu khác
            </button>
          )}
          {onRefreshRequests && (
            <button
              className="button button-secondary qt-reset-btn"
              disabled={loadingRequests}
              onClick={onRefreshRequests}
              type="button"
            >
              {loadingRequests ? 'Đang tải...' : '↻ Làm mới'}
            </button>
          )}
        </div>
      </div>

      {/* Hiển thị dropdown nếu chưa chọn hoặc bấm nút đổi */}
      {(!selectedRequest || showDropdown) && (
        <div className="qt-top-grid" style={{ marginBottom: '16px' }}>
          <label className="qt-field">
            <span>Chọn Phiếu yêu cầu dịch vụ (Service Request) <b>*</b></span>
            <select
              disabled={loadingRequests}
              onChange={(event) => {
                onSelectRequest(event.target.value);
                if (event.target.value) setShowDropdown(false);
              }}
              required
              value={selectedRequestId}
            >
              <option value="">
                {loadingRequests
                  ? '-- Đang tải danh sách phiếu yêu cầu từ máy chủ... --'
                  : '-- Chọn phiếu yêu cầu cần lập báo giá --'}
              </option>
              {serviceRequests.map((request) => {
                const statusDisplay =
                  request.status === 'TechnicallyApproved'
                    ? '✓ Đã duyệt KT'
                    : request.status === 'PendingTechnicalReview'
                    ? '⏳ Chờ KT duyệt'
                    : request.status === 'TechnicalRejected'
                    ? '✕ KT từ chối'
                    : request.status;
                return (
                  <option key={request.id} value={String(request.id)}>
                    {request.request_code} · {request.customer_name} ({request.items.length} hạng mục · {request.location_type} · {statusDisplay})
                  </option>
                );
              })}
            </select>
          </label>

          <label className="qt-field">
            <span>Ngày dự kiến hoàn thành (estimated_completion_date)</span>
            <input
              onChange={(event) => onDateChange(event.target.value)}
              type="date"
              value={estimatedCompletionDate}
            />
          </label>
        </div>
      )}

      {/* Card thông tin chi tiết cố định khi đã có Phiếu yêu cầu */}
      {selectedRequest ? (
        <div className="qt-request-banner" style={{ marginTop: showDropdown ? '12px' : '0' }}>
          <div className="qt-request-banner-main">
            <span className="qt-summary-label">
              ĐANG LẬP BÁO GIÁ CHO PHIẾU: #{selectedRequest.request_code}
            </span>
            <strong>{selectedRequest.customer_name}</strong>
            <p>
              Mã số thuế: <b>{selectedRequest.tax_code || 'Chưa cập nhật'}</b> · Địa chỉ:{' '}
              <b>{selectedRequest.address || 'Chưa cập nhật'}</b>
            </p>
          </div>
          <div className="qt-request-badges">
            <span className={`qt-badge ${selectedRequest.location_type === 'On-site' ? 'qt-badge--onsite' : 'qt-badge--inlab'}`}>
              {selectedRequest.location_type === 'On-site' ? '⌖ Thực hiện On-site' : '⌂ Thực hiện In-lab'}
            </span>
            <span className={`qt-badge ${
              selectedRequest.status === 'TechnicallyApproved'
                ? 'qt-badge--onsite'
                : selectedRequest.status === 'TechnicalRejected'
                ? 'qt-badge--error'
                : 'qt-badge--neutral'
            }`}>
              {selectedRequest.status === 'TechnicallyApproved'
                ? '✓ Đã thẩm định KT (ISO 17025)'
                : selectedRequest.status === 'PendingTechnicalReview'
                ? '⏳ Chờ Kỹ thuật thẩm định'
                : selectedRequest.status === 'TechnicalRejected'
                ? '✕ Kỹ thuật từ chối nhận'
                : `Trạng thái: ${selectedRequest.status}`}
            </span>
            <span className="qt-badge qt-badge--neutral">
              {selectedRequest.items.length} hạng mục dịch vụ
            </span>
          </div>

          {!showDropdown && (
            <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px dashed #cbd5e1', display: 'flex', alignItems: 'center', gap: '16px' }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>Ngày dự kiến hoàn thành:</span>
                <input
                  onChange={(event) => onDateChange(event.target.value)}
                  style={{ padding: '6px 10px', borderRadius: '5px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                  type="date"
                  value={estimatedCompletionDate}
                />
              </label>
            </div>
          )}
        </div>
      ) : (
        <div className="qt-request-placeholder">
          Vui lòng chọn một phiếu yêu cầu dịch vụ từ danh sách trên để tự động tải thông tin khách hàng và danh sách thiết bị.
        </div>
      )}
    </section>
  );
}

export default ServiceRequestSelectorStep;
