function DeviceServiceCard({
  device,
  isSelected,
  onToggleDevice,
}) {
  return (
    <article
      className={`sr-device-card${isSelected ? ' selected' : ''}`}
      onClick={() => onToggleDevice(device.id)}
      style={{ cursor: 'pointer' }}
    >
      <label className="sr-device-select" onClick={(e) => e.stopPropagation()}>
        <input
          checked={isSelected}
          onChange={() => onToggleDevice(device.id)}
          type="checkbox"
        />
        <span className="sr-device-icon" aria-hidden="true">▣</span>
        <span className="sr-device-info">
          <strong>
            {device.name}
            {device.is_group2 && (
              <span
                className="sr-kind-tag"
                style={{
                  marginLeft: '8px',
                  background: '#fef3c7',
                  color: '#92400e',
                  borderColor: '#fde68a',
                  fontSize: '0.72rem',
                }}
              >
                ⚖ Nhóm 2 (Bắt buộc KĐ)
              </span>
            )}
          </strong>
          <small>
            {[device.manufacturer, device.model].filter(Boolean).join(' · ') || 'Chưa cập nhật hãng / model'}
          </small>
        </span>
        <span className="sr-device-identifiers">
          {device.serial_number && <small>S/N: <b>{device.serial_number}</b></small>}
          <small>Mã TB: <b>{device.internal_code}</b></small>
        </span>
        <span
          className={`sr-device-badge${
            isSelected ? ' sr-device-badge--active' : ''
          }`}
        >
          {isSelected ? '✓ Đã chọn thiết bị' : 'Chưa chọn'}
        </span>
      </label>
    </article>
  );
}

export default DeviceServiceCard;

