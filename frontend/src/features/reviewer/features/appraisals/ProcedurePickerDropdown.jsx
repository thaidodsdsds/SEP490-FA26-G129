import { useEffect, useMemo, useRef, useState } from 'react';

const formatProcedureMeta = (proc) => {
  const code = proc?.service_type?.standard_code || '';
  const version = proc?.version || '';
  if (code && version && version.toLowerCase().includes(code.toLowerCase())) {
    return version;
  }
  if (code && version) return `${code} · ${version}`;
  return code || version || 'SOP';
};

/**
 * Dropdown chọn Quy trình đo (SOP / ĐLVN) kèm nút "Xem tài liệu" nằm ngay bên cạnh
 * từng quy trình trong danh sách xổ xuống để Trưởng phòng Kỹ thuật đọc đối chiếu trước khi chọn.
 */
export default function ProcedurePickerDropdown({
  procedures = [],
  value = '',
  disabled = false,
  onChange,
  onViewDocument,
}) {
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const selectedProc = useMemo(
    () => procedures.find((p) => String(p.id) === String(value)) || null,
    [procedures, value],
  );

  const filteredProcedures = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    if (!q) return procedures;
    return procedures.filter((p) => {
      const text = `${p.service_type?.name || ''} ${p.service_type?.standard_code || ''} ${p.version || ''}`.toLowerCase();
      return text.includes(q);
    });
  }, [procedures, keyword]);

  const selectedDocs = Array.isArray(selectedProc?.reference_documents)
    ? selectedProc.reference_documents
    : [];

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      {/* Ô hiển thị quy trình đang chọn + nút Xem tài liệu ngay bên cạnh */}
      <div style={{ display: 'flex', alignItems: 'stretch', gap: '8px' }}>
        <button
          disabled={disabled}
          onClick={() => {
            if (!disabled) {
              setOpen((prev) => !prev);
              setKeyword('');
            }
          }}
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            padding: '8px 12px',
            borderRadius: '8px',
            border: open ? '1.5px solid #2563eb' : '1.5px solid #cbd5e1',
            background: disabled ? '#f1f5f9' : '#ffffff',
            color: selectedProc ? '#0f172a' : '#64748b',
            fontSize: '0.84rem',
            textAlign: 'left',
            cursor: disabled ? 'not-allowed' : 'pointer',
            boxShadow: open ? '0 0 0 3px rgba(37, 99, 235, 0.12)' : 'none',
          }}
          type="button"
        >
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontWeight: selectedProc ? 600 : 400,
            }}
          >
            {selectedProc
              ? `${selectedProc.service_type?.name || 'Quy trình'} (${formatProcedureMeta(selectedProc)})`
              : '-- Chọn Quy trình chuẩn (SOP / ĐLVN) --'}
          </span>
          <span style={{ fontSize: '0.72rem', color: '#64748b', flexShrink: 0 }}>
            {open ? '▲' : '▼'}
          </span>
        </button>

        {selectedProc && selectedDocs.length > 0 && (
          <button
            onClick={() => onViewDocument?.(selectedProc)}
            style={{
              flexShrink: 0,
              background: '#eff6ff',
              color: '#1d4ed8',
              border: '1.5px solid #93c5fd',
              borderRadius: '8px',
              padding: '0 12px',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
            title="Xem trực tiếp tài liệu quy trình đang chọn"
            type="button"
          >
            📄 Xem tài liệu ({selectedDocs.length})
          </button>
        )}
      </div>

      {/* Danh sách xổ xuống: mỗi quy trình có nút "Xem tài liệu" ngay bên cạnh */}
      {open && !disabled && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            right: 0,
            zIndex: 60,
            background: '#ffffff',
            border: '1.5px solid #cbd5e1',
            borderRadius: '10px',
            boxShadow: '0 16px 36px rgba(15, 23, 42, 0.16)',
            overflow: 'hidden',
          }}
        >
          {/* Thanh lọc nhanh */}
          <div style={{ padding: '8px 10px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
            <input
              autoFocus
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="🔍 Tìm nhanh tên quy trình hoặc mã ĐLVN..."
              style={{
                width: '100%',
                padding: '7px 10px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '0.8rem',
                background: '#ffffff',
              }}
              type="text"
              value={keyword}
            />
          </div>

          <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
            {filteredProcedures.length === 0 ? (
              <div
                style={{
                  padding: '18px 14px',
                  textAlign: 'center',
                  color: '#64748b',
                  fontSize: '0.82rem',
                }}
              >
                Không tìm thấy quy trình nào phù hợp trong lĩnh vực này.
              </div>
            ) : (
              filteredProcedures.map((proc) => {
                const isSelected = String(proc.id) === String(value);
                const docs = Array.isArray(proc.reference_documents)
                  ? proc.reference_documents
                  : [];

                return (
                  <div
                    key={proc.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '10px 12px',
                      background: isSelected ? '#eff6ff' : '#ffffff',
                      borderBottom: '1px solid #f1f5f9',
                      transition: 'background 120ms ease',
                    }}
                  >
                    {/* Vùng bấm để chọn quy trình */}
                    <button
                      onClick={() => {
                        onChange?.(String(proc.id));
                        setOpen(false);
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                      type="button"
                    >
                      <div
                        style={{
                          fontSize: '0.84rem',
                          fontWeight: isSelected ? 700 : 600,
                          color: isSelected ? '#1d4ed8' : '#0f172a',
                          lineHeight: 1.35,
                        }}
                      >
                        {isSelected && <span style={{ marginRight: '6px' }}>✓</span>}
                        {proc.service_type?.name || 'Quy trình đo'}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '2px' }}>
                        {formatProcedureMeta(proc)}
                        {proc.required_equipment?.description && (
                          <span> · Chuẩn: {proc.required_equipment.description}</span>
                        )}
                      </div>
                    </button>

                    {/* Nút Xem tài liệu đặt ngay bên cạnh từng quy trình */}
                    {docs.length > 0 ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onViewDocument?.(proc);
                        }}
                        style={{
                          flexShrink: 0,
                          background: '#e0f2fe',
                          color: '#0369a1',
                          border: '1px solid #7dd3fc',
                          borderRadius: '6px',
                          padding: '5px 10px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                        title="Xem trực tiếp tài liệu quy trình này"
                        type="button"
                      >
                        📄 Xem tài liệu ({docs.length})
                      </button>
                    ) : (
                      <span
                        style={{
                          flexShrink: 0,
                          fontSize: '0.72rem',
                          color: '#94a3b8',
                          fontStyle: 'italic',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        Chưa có tài liệu
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
