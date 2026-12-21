import { useEffect, useMemo, useState } from 'react';
import apiClient from '../../services/api-client.js';

const resolveDocumentUrl = (rawUrl) => {
  if (!rawUrl) return '';
  if (/^https?:\/\//i.test(rawUrl) || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) {
    return rawUrl;
  }
  const rawBase = (apiClient?.defaults?.baseURL || '/api/v1').replace(/\/+$/, '');
  const originBase = rawBase.replace(/\/api\/v1$/i, '');
  if (rawUrl.startsWith('/uploads/')) {
    // Ưu tiên đi qua /uploads (có proxy trong vite.config.js), đồng thời hỗ trợ full origin nếu có
    return originBase ? `${originBase}${rawUrl}` : rawUrl;
  }
  if (rawUrl.startsWith('/')) {
    return `${originBase}${rawUrl}`;
  }
  return `${originBase}/${rawUrl}`;
};

const detectDocKind = (doc) => {
  if (!doc) return 'empty';
  if (doc.content && doc.content.trim() && !doc.url) return 'text';
  const mime = String(doc.mime_type || '').toLowerCase();
  const name = `${doc.file_name || ''} ${doc.url || ''}`.toLowerCase();
  if (mime.includes('text/plain') || mime === 'text/note' || name.endsWith('.txt')) {
    return doc.content ? 'text' : 'iframe';
  }
  if (
    mime.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp)(\?.*)?$/i.test(name)
  ) {
    return 'image';
  }
  if (mime.includes('pdf') || /\.pdf(\?.*)?$/i.test(name)) {
    return 'pdf';
  }
  if (doc.content && doc.content.trim()) return 'text';
  return 'iframe';
};

/**
 * Modal xem tài liệu kỹ thuật trực tiếp (chỉ đọc — không có nút tải xuống).
 */
export default function DocumentViewerModal({
  isOpen,
  title = 'Tài liệu kỹ thuật tham chiếu',
  subtitle = '',
  documents = [],
  initialDocId = null,
  onClose,
}) {
  const safeDocs = useMemo(
    () => (Array.isArray(documents) ? documents.filter(Boolean) : []),
    [documents],
  );
  const [activeId, setActiveId] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialDocId && safeDocs.some((d) => d.id === initialDocId)) {
      setActiveId(initialDocId);
    } else if (safeDocs.length > 0) {
      setActiveId(safeDocs[0].id);
    } else {
      setActiveId(null);
    }
  }, [isOpen, initialDocId, safeDocs]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeDoc = safeDocs.find((d) => d.id === activeId) || safeDocs[0] || null;
  const docKind = detectDocKind(activeDoc);
  const resolvedUrl = resolveDocumentUrl(activeDoc?.url || '');
  const pdfInlineUrl =
    docKind === 'pdf' && resolvedUrl
      ? `${resolvedUrl}${resolvedUrl.includes('#') ? '&' : '#'}toolbar=0&navpanes=0&scrollbar=1`
      : resolvedUrl;

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(1040px, 96vw)',
          height: 'min(88vh, 860px)',
          background: '#ffffff',
          borderRadius: '14px',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 20px',
            background: '#0f172a',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '1.05rem' }}>📄</span>
              <strong style={{ fontSize: '0.98rem', color: '#ffffff' }}>{title}</strong>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.2)',
                  color: '#7dd3fc',
                }}
              >
                🔒 Chế độ xem trực tiếp
              </span>
            </div>
            {subtitle && (
              <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginTop: '3px' }}>
                {subtitle}
              </div>
            )}
          </div>
          <button
            aria-label="Đóng trình xem tài liệu"
            onClick={onClose}
            style={{
              background: 'rgba(255, 255, 255, 0.12)',
              color: '#ffffff',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: '8px',
              padding: '6px 12px',
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer',
              flexShrink: 0,
            }}
            type="button"
          >
            ✕ Đóng
          </button>
        </div>

        {/* Multi-document Tabs */}
        {safeDocs.length > 1 && (
          <div
            style={{
              display: 'flex',
              gap: '8px',
              padding: '10px 16px',
              background: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              overflowX: 'auto',
              flexShrink: 0,
            }}
          >
            {safeDocs.map((doc) => {
              const isSelected = activeDoc?.id === doc.id;
              const kind = detectDocKind(doc);
              const icon = kind === 'image' ? '🖼️' : kind === 'text' ? '📝' : '📄';
              return (
                <button
                  key={doc.id}
                  onClick={() => setActiveId(doc.id)}
                  style={{
                    border: isSelected ? '1.5px solid #1a4ea6' : '1px solid #cbd5e1',
                    background: isSelected ? '#e0edff' : '#ffffff',
                    color: isSelected ? '#1a4ea6' : '#334155',
                    borderRadius: '8px',
                    padding: '6px 12px',
                    fontSize: '0.78rem',
                    fontWeight: isSelected ? 700 : 500,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                  type="button"
                >
                  <span>{icon}</span>
                  <span>{doc.title || doc.file_name || 'Tài liệu'}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Active Document Metadata Bar */}
        {activeDoc && (
          <div
            style={{
              padding: '8px 20px',
              background: '#f1f5f9',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              fontSize: '0.78rem',
              color: '#475569',
              flexShrink: 0,
            }}
          >
            <div style={{ fontWeight: 600, color: '#0f172a' }}>
              {activeDoc.title || activeDoc.file_name || 'Tài liệu tham chiếu'}
              {activeDoc.file_name && activeDoc.file_name !== activeDoc.title && (
                <span style={{ fontWeight: 400, color: '#64748b', marginLeft: '8px' }}>
                  ({activeDoc.file_name})
                </span>
              )}
            </div>
            {activeDoc.uploaded_at && (
              <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                Cập nhật: {new Date(activeDoc.uploaded_at).toLocaleDateString('vi-VN')}
              </span>
            )}
          </div>
        )}

        {/* Viewer Body */}
        <div
          onContextMenu={(e) => e.preventDefault()}
          style={{
            flex: 1,
            minHeight: 0,
            background: '#e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'auto',
          }}
        >
          {!activeDoc ? (
            <div style={{ textAlign: 'center', color: '#64748b', padding: '40px' }}>
              <div style={{ fontSize: '2.2rem', marginBottom: '8px' }}>📂</div>
              <p style={{ margin: 0, fontWeight: 600 }}>Chưa có tài liệu đính kèm.</p>
            </div>
          ) : docKind === 'text' ? (
            <div
              style={{
                width: '100%',
                height: '100%',
                overflowY: 'auto',
                padding: '28px 34px',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: '0.92rem',
                lineHeight: 1.7,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                userSelect: 'text',
              }}
            >
              {activeDoc.content}
            </div>
          ) : docKind === 'image' ? (
            <div
              style={{
                width: '100%',
                height: '100%',
                overflow: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '20px',
                background: '#0f172a',
              }}
            >
              <img
                alt={activeDoc.title || 'Tài liệu'}
                draggable={false}
                src={resolvedUrl}
                style={{
                  maxWidth: '100%',
                  maxHeight: '100%',
                  objectFit: 'contain',
                  borderRadius: '6px',
                  boxShadow: '0 8px 30px rgba(0, 0, 0, 0.45)',
                }}
              />
            </div>
          ) : (
            <iframe
              src={pdfInlineUrl}
              style={{
                width: '100%',
                height: '100%',
                border: 'none',
                background: '#ffffff',
              }}
              title={activeDoc.title || 'Xem tài liệu trực tiếp'}
            />
          )}
        </div>
      </div>
    </div>
  );
}
