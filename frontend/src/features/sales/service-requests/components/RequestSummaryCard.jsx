function RequestSummaryCard({
  selectedCustomer,
  locationType,
  selectedDevices,
  canSubmit,
  submittingRequest,
  formError,
  onRemoveDevice,
}) {
  return (
    <section className="sr-card sr-review-card" aria-labelledby="sr-review-heading">
      <div className="sr-section-heading">
        <span className="sr-step">3</span>
        <div>
          <h2 id="sr-review-heading">Kiểm tra & xác nhận tạo phiếu</h2>
          <p>Rà soát danh sách thiết bị yêu cầu trước khi chuyển sang bước thẩm định kỹ thuật.</p>
        </div>
      </div>

      <div className="sr-review-summary">
        <div>
          <span>Khách hàng</span>
          <strong>{selectedCustomer?.company_name || 'Chưa chọn'}</strong>
        </div>
        <div>
          <span>Thiết bị đã chọn</span>
          <strong>{selectedDevices.length} thiết bị</strong>
        </div>
        <div>
          <span>Hình thức thực hiện</span>
          <strong>{locationType === 'In-lab' ? 'Tại phòng Lab (In-lab)' : 'Tại hiện trường (On-site)'}</strong>
        </div>
        <div>
          <span>Quy trình kỹ thuật (SOP)</span>
          <strong style={{ color: '#2563eb' }}>Trưởng phòng KT thẩm định</strong>
        </div>
      </div>

      {selectedDevices.length > 0 && (
        <div className="sr-selected-breakdown">
          <span className="sr-summary-label">DANH SÁCH THIẾT BỊ ĐÃ CHỌN ({selectedDevices.length})</span>
          <div className="sr-breakdown-list">
            {selectedDevices.map((device) => (
              <div className="sr-breakdown-item" key={device.id}>
                <div className="sr-breakdown-device">
                  <strong>
                    {device.name}
                    {device.is_group2 && (
                      <span
                        className="sr-kind-tag"
                        style={{
                          marginLeft: '6px',
                          background: '#fef3c7',
                          color: '#92400e',
                          borderColor: '#fde68a',
                          fontSize: '0.7rem',
                        }}
                      >
                        ⚖ Nhóm 2 (Bắt buộc KĐ)
                      </span>
                    )}
                  </strong>
                  <small>
                    {[device.manufacturer, device.model].filter(Boolean).join(' · ') || 'Chưa có model'}
                    {device.serial_number ? ` · S/N: ${device.serial_number}` : ''} · Mã: {device.internal_code}
                  </small>
                </div>
                <div className="sr-breakdown-services">
                  <span className="sr-selected-chip">
                    <span>Đã chọn thiết bị</span>
                    <button
                      aria-label={`Bỏ chọn thiết bị ${device.name}`}
                      onClick={() => onRemoveDevice(device.id)}
                      type="button"
                    >
                      ×
                    </button>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ul className="sr-validation-list">
        <li className={selectedCustomer ? 'passed' : ''}>
          <span aria-hidden="true">{selectedCustomer ? '✓' : '○'}</span>
          Đã chọn khách hàng sở hữu thiết bị
        </li>
        <li className={selectedDevices.length > 0 ? 'passed' : ''}>
          <span aria-hidden="true">{selectedDevices.length > 0 ? '✓' : '○'}</span>
          Đã chọn ít nhất một thiết bị đo lường ({selectedDevices.length} thiết bị)
        </li>
      </ul>

      {formError && (
        <p className="sr-form-error" role="alert">
          {formError}
        </p>
      )}

      <div className="sr-submit-row">
        <span>
          Phiếu yêu cầu sẽ được chuyển đến <strong>Trưởng phòng Kỹ thuật</strong> để thẩm định tính khả thi và gán Quy trình chuẩn (SOP).
        </span>
        <button
          className="button button-primary"
          disabled={!canSubmit || submittingRequest}
          type="submit"
        >
          {submittingRequest ? 'Đang tạo phiếu yêu cầu...' : 'Tạo phiếu yêu cầu dịch vụ'}
        </button>
      </div>
    </section>
  );
}

export default RequestSummaryCard;

