import { useRef, useState } from 'react';
import { uploadFileToCloudApi } from '../../services/work-order-service.js';
import DocumentViewerModal from './DocumentViewerModal.jsx';

const ALLOWED_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.txt'];
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

const getDocIcon = (doc) => {
  if (doc?.content && !doc?.url) return '📝';
  const name = `${doc?.file_name || ''} ${doc?.url || ''} ${doc?.mime_type || ''}`.toLowerCase();
  if (name.includes('image/') || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(name)) return '🖼️';
  if (name.includes('text/plain') || name.endsWith('.txt')) return '📝';
  return '📄';
};

/**
 * Khung gắn & xem trực tiếp tài liệu tham chiếu (PDF, Ảnh, Văn bản trích yếu).
 * Không cung cấp nút tải về để bảo vệ tài liệu kỹ thuật nội bộ.
 */
export default function ReferenceDocumentsEditor({
  documents = [],
  onChange,
  folder = 'reference-docs',
  readOnly = false,
  title = 'Tài liệu kỹ thuật tham chiếu (Xem trực tiếp)',
  subtitle = 'Đính kèm văn bản ĐLVN, SOP, Giấy chứng nhận hiệu chuẩn chuẩn (PDF, ảnh) hoặc dán trích yếu văn bản để Trưởng phòng Kỹ thuật & KTV đọc trực tiếp.',
  viewerTitle = 'Tài liệu kỹ thuật tham chiếu',
}) {
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [showTextForm, setShowTextForm] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [viewerState, setViewerState] = useState({ open: false, docId: null });

  const safeDocs = Array.isArray(documents) ? documents : [];

  const handleFilePick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploadError('');
    const lowerName = file.name.toLowerCase();
    const isAllowed = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!isAllowed) {
      setUploadError(
        'Để xem trực tiếp trên trình duyệt (không tải về), vui lòng chọn tệp PDF (.pdf), Ảnh (.png, .jpg, .webp), Văn bản (.txt) hoặc dùng nút "Nhập văn bản trích yếu".',
      );
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setUploadError('Dung lượng tệp tối đa 15MB.');
      return;
    }

    setUploading(true);
    try {
      if (lowerName.endsWith('.txt')) {
        const textContent = await file.text();
        const newDoc = {
          id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title: file.name.replace(/\.txt$/i, ''),
          file_name: file.name,
          mime_type: 'text/plain',
          content: textContent,
          uploaded_at: new Date().toISOString(),
        };
        onChange?.([...safeDocs, newDoc]);
      } else {
        const uploaded = await uploadFileToCloudApi({
          file,
          fileName: file.name,
          folder,
        });
        const newDoc = {
          id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title: file.name.replace(/\.[^.]+$/, ''),
          file_name: uploaded?.file_name || file.name,
          url: uploaded?.url || '',
          mime_type: file.type || (lowerName.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
          public_id: uploaded?.public_id || undefined,
          uploaded_at: new Date().toISOString(),
        };
        onChange?.([...safeDocs, newDoc]);
      }
    } catch (err) {
      setUploadError(
        err?.response?.data?.error?.message ||
          err?.message ||
          'Không thể tải tệp lên máy chủ. Vui lòng thử lại.',
      );
    } finally {
      setUploading(false);
    }
  };

  const handleAddTextNote = () => {
    setUploadError('');
    if (!noteTitle.trim() || !noteContent.trim()) {
      setUploadError('Vui lòng nhập đầy đủ tiêu đề và nội dung văn bản trích yếu.');
      return;
    }
    const newDoc = {
      id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: noteTitle.trim(),
      file_name: `${noteTitle.trim()}.txt`,
      mime_type: 'text/note',
      content: noteContent.trim(),
      uploaded_at: new Date().toISOString(),
    };
    onChange?.([...safeDocs, newDoc]);
    setNoteTitle('');
    setNoteContent('');
    setShowTextForm(false);
  };

  const handleRemoveDoc = (docId) => {
    onChange?.(safeDocs.filter((d) => d.id !== docId));
  };

  return (
    <div
      style={{
        background: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: '10px',
        padding: '14px 16px',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '12px',
          flexWrap: 'wrap',
          marginBottom: '10px',
        }}
      >
        <div>
          <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0f172a' }}>
            📚 {title} ({safeDocs.length})
          </div>
          {subtitle && (
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px', lineHeight: 1.4 }}>
              {subtitle}
            </div>
          )}
        </div>

        {!readOnly && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
              onChange={handleFilePick}
              ref={fileInputRef}
              style={{ display: 'none' }}
              type="file"
            />
            <button
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              style={{
                background: '#e0f2fe',
                color: '#0369a1',
                border: '1px solid #7dd3fc',
                borderRadius: '7px',
                padding: '6px 11px',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: uploading ? 'wait' : 'pointer',
              }}
              type="button"
            >
              {uploading ? '⏳ Đang tải lên...' : '📎 Đính kèm PDF / Ảnh / TXT'}
            </button>
            <button
              disabled={uploading}
              onClick={() => {
                setShowTextForm((prev) => !prev);
                setUploadError('');
              }}
              style={{
                background: '#ffffff',
                color: '#334155',
                border: '1px solid #cbd5e1',
                borderRadius: '7px',
                padding: '6px 11px',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
              type="button"
            >
              📝 {showTextForm ? 'Đóng khung nhập' : 'Nhập văn bản trích yếu'}
            </button>
          </div>
        )}
      </div>

      {uploadError && (
        <div
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            borderRadius: '7px',
            padding: '8px 12px',
            fontSize: '0.78rem',
            marginBottom: '10px',
          }}
        >
          ⚠ {uploadError}
        </div>
      )}

      {!readOnly && showTextForm && (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '8px',
            padding: '12px',
            marginBottom: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <input
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="Tiêu đề tài liệu (VD: Trích yếu ĐLVN 26:2017 - Phạm vi & sai số cho phép)"
            style={{
              width: '100%',
              padding: '8px 10px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.82rem',
            }}
            type="text"
            value={noteTitle}
          />
          <textarea
            onChange={(e) => setNoteContent(e.target.value)}
            placeholder="Dán nội dung văn bản kỹ thuật, phạm vi đo, điều kiện môi trường, yêu cầu cấp chính xác chuẩn..."
            rows={4}
            style={{
              width: '100%',
              padding: '8px 10px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.82rem',
              resize: 'vertical',
            }}
            value={noteContent}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              onClick={() => setShowTextForm(false)}
              style={{
                background: '#f1f5f9',
                color: '#475569',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                padding: '5px 12px',
                fontSize: '0.78rem',
                cursor: 'pointer',
              }}
              type="button"
            >
              Hủy
            </button>
            <button
              onClick={handleAddTextNote}
              style={{
                background: '#1a4ea6',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                padding: '5px 14px',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
              type="button"
            >
              ✓ Thêm vào danh sách
            </button>
          </div>
        </div>
      )}

      {safeDocs.length === 0 ? (
        <div
          style={{
            fontSize: '0.78rem',
            color: '#64748b',
            fontStyle: 'italic',
            padding: '8px 10px',
            background: '#ffffff',
            borderRadius: '6px',
            border: '1px dashed #cbd5e1',
          }}
        >
          Chưa có tài liệu kỹ thuật nào được đính kèm.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {safeDocs.map((doc) => (
            <div
              key={doc.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '8px 12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                <span style={{ fontSize: '1rem', flexShrink: 0 }}>{getDocIcon(doc)}</span>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      color: '#0f172a',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {doc.title || doc.file_name || 'Tài liệu tham chiếu'}
                  </div>
                  {doc.file_name && (
                    <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      {doc.file_name}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                <button
                  onClick={() => setViewerState({ open: true, docId: doc.id })}
                  style={{
                    background: '#eff6ff',
                    color: '#1d4ed8',
                    border: '1px solid #bfdbfe',
                    borderRadius: '6px',
                    padding: '4px 10px',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                  type="button"
                >
                  👁 Xem trực tiếp
                </button>
                {!readOnly && (
                  <button
                    onClick={() => handleRemoveDoc(doc.id)}
                    style={{
                      background: '#fff1f2',
                      color: '#be123c',
                      border: '1px solid #fecdd3',
                      borderRadius: '6px',
                      padding: '4px 9px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                    title="Gỡ tài liệu này"
                    type="button"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <DocumentViewerModal
        documents={safeDocs}
        initialDocId={viewerState.docId}
        isOpen={viewerState.open}
        onClose={() => setViewerState({ open: false, docId: null })}
        title={viewerTitle}
      />
    </div>
  );
}
