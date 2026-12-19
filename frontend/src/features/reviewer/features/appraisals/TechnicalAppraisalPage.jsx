import { useCallback, useEffect, useMemo, useState } from 'react';
import { getProceduresApi } from '../../../../services/procedure-service.js';
import {
  extractApiErrorMessage,
  getTechnicalAppraisalsApi,
  submitTechnicalAppraisalApi,
} from '../../../../services/service-request-service.js';
import Modal from '../../shared/Modal.jsx';
import ReviewerPageShell from '../../shared/ReviewerPageShell.jsx';
import StatusPill from '../../shared/StatusPill.jsx';
import ConfirmModal from '../../../../components/ui/ConfirmModal.jsx';
import DocumentViewerModal from '../../../../components/ui/DocumentViewerModal.jsx';

const MEASUREMENT_FIELDS = [
  { value: '', label: '-- Tất cả lĩnh vực --' },
  { value: 'KHOILUONG', label: '⚖️ Khối lượng (Cân, Quả cân)' },
  { value: 'DIEN', label: '⚡ Điện - Điện từ (Vạn năng, Ampe...)' },
  { value: 'APSUAT', label: '💨 Áp suất (Áp kế, Huyết áp...)' },
  { value: 'NHIET', label: '🌡️ Nhiệt độ (Tủ sấy, Nhiệt ẩm...)' },
  { value: 'DODAI', label: '📏 Độ dài / Kích thước (Thước, Panme...)' },
];

function TechnicalAppraisalPage() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('pending'); // 'pending' | 'approved' | 'rejected' | 'all'
  const [feedback, setFeedback] = useState(null);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);

  // Danh mục Quy trình
  const [procedures, setProcedures] = useState([]);
  const [loadingLookups, setLoadingLookups] = useState(false);

  // Modal thẩm định
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [deviceGroups, setDeviceGroups] = useState([]);
  const [globalNote, setGlobalNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [viewerProcedure, setViewerProcedure] = useState(null);

  // Tải danh sách đơn thẩm định
  const fetchAppraisals = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getTechnicalAppraisalsApi(filter === 'all' ? undefined : filter);
      setRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      setFeedback({
        message: extractApiErrorMessage(err, 'Không thể tải danh sách thẩm định yêu cầu.'),
        tone: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [filter]);

  // Tải danh mục Quy trình
  useEffect(() => {
    const loadLookups = async () => {
      setLoadingLookups(true);
      try {
        const procsRes = await getProceduresApi();
        setProcedures(Array.isArray(procsRes) ? procsRes : []);
      } catch (err) {
        console.error('Failed to load procedures for appraisal:', err);
      } finally {
        setLoadingLookups(false);
      }
    };
    loadLookups();
  }, []);

  useEffect(() => {
    fetchAppraisals();
  }, [fetchAppraisals]);

  // Mở modal thẩm định đơn & gom nhóm theo thiết bị
  const handleOpenAppraisal = (req) => {
    setSelectedRequest(req);
    setFormError('');
    setGlobalNote(req.technical_review_note || '');

    // Gom nhóm các items theo device_id để Kỹ thuật trưởng dễ quản lý nhiều quy trình đo trên cùng 1 máy
    const map = new Map();
    (req.items || []).forEach((item, index) => {
      const devId = item.device_id;
      if (!map.has(devId)) {
        map.set(devId, {
          device_id: devId,
          device_name: item.device_name,
          model: item.model,
          serial_number: item.serial_number,
          manufacturer: item.manufacturer,
          feasibility_status: item.status === 'TechnicalRejected' ? 'Rejected' : 'Approved',
          procedures: [],
        });
      }
      const dev = map.get(devId);
      const procId = item.procedure_id ? String(item.procedure_id) : '';
      const activeProc = procId ? procedures.find((p) => p.id === Number(procId)) : null;
      const initialField = activeProc?.service_type?.field || '';

      dev.procedures.push({
        _key: `item-${item.id || index}-${Date.now()}-${index}`,
        service_request_item_id: item.id || null,
        service_type_name: item.service_type_name || '',
        field: initialField,
        procedure_id: procId,
        technical_note: item.technical_note || '',
      });
    });

    setDeviceGroups(Array.from(map.values()));
  };

  const handleCloseModal = () => {
    if (submitting) return;
    setSelectedRequest(null);
  };

  const handleDeviceFeasibilityChange = (deviceId, status) => {
    setDeviceGroups((prev) =>
      prev.map((d) => (d.device_id === deviceId ? { ...d, feasibility_status: status } : d))
    );
  };

  const handleAddProcedure = (deviceId) => {
    setDeviceGroups((prev) =>
      prev.map((d) => {
        if (d.device_id !== deviceId) return d;
        const firstField = d.procedures[0]?.field || '';
        return {
          ...d,
          procedures: [
            ...d.procedures,
            {
              _key: `new-${Date.now()}-${Math.random()}`,
              service_request_item_id: null,
              service_type_name: 'Quy trình đo bổ sung',
              field: firstField,
              procedure_id: '',
              technical_note: '',
            },
          ],
        };
      })
    );
  };

  const handleRemoveProcedure = (deviceId, key) => {
    setDeviceGroups((prev) =>
      prev.map((d) => {
        if (d.device_id !== deviceId) return d;
        return {
          ...d,
          procedures: d.procedures.filter((p) => p._key !== key),
        };
      })
    );
  };

  const handleProcedureFieldChange = (deviceId, key, field, value) => {
    setDeviceGroups((prev) =>
      prev.map((d) => {
        if (d.device_id !== deviceId) return d;
        return {
          ...d,
          procedures: d.procedures.map((p) => {
            if (p._key !== key) return p;
            if (field === 'field') {
              const currentProc = procedures.find((pr) => pr.id === Number(p.procedure_id));
              const procBelongsToNewField = !value || currentProc?.service_type?.field === value;
              return {
                ...p,
                field: value,
                procedure_id: procBelongsToNewField ? p.procedure_id : '',
              };
            }
            if (field === 'procedure_id') {
              const selectedProc = procedures.find((pr) => pr.id === Number(value));
              return {
                ...p,
                procedure_id: value,
                field: selectedProc?.service_type?.field || p.field,
              };
            }
            return { ...p, [field]: value };
          }),
        };
      })
    );
  };

  // Xác nhận Phê duyệt thẩm định (chỉ thẩm định SOP, không ép buộc chuẩn đối chứng)
  const handleApprove = async () => {
    if (!selectedRequest) return;
    setFormError('');

    const itemsPayload = [];
    for (const dev of deviceGroups) {
      if (dev.feasibility_status === 'Approved') {
        if (!dev.procedures || dev.procedures.length === 0) {
          setFormError(`Thiết bị "${dev.device_name}" phải có ít nhất 1 quy trình đo (SOP).`);
          return;
        }
        for (const p of dev.procedures) {
          if (!p.procedure_id) {
            setFormError(`Vui lòng chọn Quy trình hiệu chuẩn (SOP) cho thiết bị "${dev.device_name}".`);
            return;
          }
          itemsPayload.push({
            service_request_item_id: p.service_request_item_id || undefined,
            device_id: dev.device_id,
            procedure_id: Number(p.procedure_id),
            technical_note: p.technical_note || null,
            feasibility_status: 'Approved',
          });
        }
      } else {
        // Không khả thi (Từ chối máy này)
        for (const p of dev.procedures) {
          itemsPayload.push({
            service_request_item_id: p.service_request_item_id || undefined,
            device_id: dev.device_id,
            procedure_id: p.procedure_id ? Number(p.procedure_id) : null,
            technical_note: p.technical_note || null,
            feasibility_status: 'Rejected',
          });
        }
      }
    }

    setSubmitting(true);
    try {
      await submitTechnicalAppraisalApi(selectedRequest.id, {
        decision: 'Approve',
        technical_review_note: globalNote || 'Đã thẩm định tính khả thi và chỉ định quy trình đo (SOP) phù hợp.',
        items: itemsPayload,
      });

      setFeedback({
        message: `Đã phê duyệt thẩm định kỹ thuật cho phiếu "${selectedRequest.request_code}"`,
        tone: 'success',
      });
      setSelectedRequest(null);
      await fetchAppraisals();
    } catch (err) {
      setFormError(extractApiErrorMessage(err, 'Không thể lưu kết quả thẩm định.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = () => {
    if (!selectedRequest) return;
    setRejectModalOpen(true);
  };

  const handleConfirmReject = async () => {
    if (!selectedRequest) return;
    setRejectModalOpen(false);
    setSubmitting(true);
    try {
      await submitTechnicalAppraisalApi(selectedRequest.id, {
        decision: 'Reject',
        technical_review_note: globalNote || 'Phòng lab từ chối yêu cầu do vượt quá dải đo / không đủ chuẩn đo lường đáp ứng.',
      });

      setFeedback({
        message: `Đã từ chối thẩm định cho phiếu "${selectedRequest.request_code}".`,
        tone: 'success',
      });
      setSelectedRequest(null);
      await fetchAppraisals();
    } catch (err) {
      setFormError(extractApiErrorMessage(err, 'Không thể từ chối yêu cầu.'));
    } finally {
      setSubmitting(false);
    }
  };

  // Đếm số lượng chờ thẩm định
  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'PendingTechnicalReview').length,
    [requests],
  );

  const filteredRequests = useMemo(() => {
    if (!query) return requests;
    const q = query.toLowerCase().trim();
    return requests.filter(
      (r) =>
        (r.request_code && r.request_code.toLowerCase().includes(q)) ||
        (r.customer?.company_name && r.customer.company_name.toLowerCase().includes(q)) ||
        (r.items && r.items.some((it) => it.device_name?.toLowerCase().includes(q))),
    );
  }, [requests, query]);

  return (
    <ReviewerPageShell
      description="Xem xét tính khả thi kỹ thuật (ISO/IEC 17025 mục 7.1), chỉ định Quy trình & Chuẩn đối chứng cho thiết bị khách gửi trước khi Sale lên báo giá."
      feedback={feedback?.message}
      onFeedbackDismiss={() => setFeedback(null)}
      onSearchChange={setQuery}
      query={query}
      title="Thẩm định Yêu cầu Kỹ thuật"
    >
      {/* ─── Filter Tabs ────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '18px', flexWrap: 'wrap' }}>
        {[
          ['pending', `⏳ Chờ thẩm định ${pendingCount > 0 ? `(${pendingCount})` : ''}`],
          ['approved', '✓ Đã duyệt kỹ thuật'],
          ['rejected', '✕ Kỹ thuật từ chối'],
          ['all', 'Tất cả'],
        ].map(([val, label]) => (
          <button
            className={`filter-chip ${filter === val ? 'selected' : ''}`}
            key={val}
            onClick={() => setFilter(val)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      {/* ─── Table List ─────────────────────────────────────────── */}
      <div className="reviewer-card">
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
            Đang tải danh sách yêu cầu cần thẩm định kỹ thuật...
          </div>
        ) : filteredRequests.length === 0 ? (
          <div style={{ padding: '48px', textAlign: 'center', color: '#64748b' }}>
            Không có phiếu yêu cầu nào phù hợp trong bộ lọc này.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="reviewer-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '12px' }}>Mã yêu cầu</th>
                  <th style={{ textAlign: 'left', padding: '12px' }}>Khách hàng & Địa điểm</th>
                  <th style={{ textAlign: 'left', padding: '12px' }}>Số thiết bị</th>
                  <th style={{ textAlign: 'left', padding: '12px' }}>Trạng thái</th>
                  <th style={{ textAlign: 'left', padding: '12px' }}>Người thẩm định</th>
                  <th style={{ textAlign: 'right', padding: '12px' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredRequests.map((req) => {
                  const isPending = req.status === 'PendingTechnicalReview';
                  return (
                    <tr key={req.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '12px', verticalAlign: 'top' }}>
                        <strong style={{ color: '#0f172a' }}>{req.request_code}</strong>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          Ngày tạo: {req.created_at ? new Date(req.created_at).toLocaleDateString('vi-VN') : '—'}
                        </div>
                      </td>

                      <td style={{ padding: '12px', verticalAlign: 'top' }}>
                        <div style={{ fontWeight: 600, color: '#1e293b' }}>
                          {req.customer?.company_name || 'Khách hàng vãng lai'}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          Hình thức: {req.location_type === 'In-lab' ? '🔬 Lab ISOCAL' : '🚚 Tại hiện trường'}
                        </div>
                      </td>

                      <td style={{ padding: '12px', verticalAlign: 'top' }}>
                        <span style={{ fontWeight: 700, color: '#2563eb' }}>
                          {req.items?.length || 0} thiết bị
                        </span>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          {req.items?.slice(0, 2).map((it) => it.device_name).join(', ')}
                          {(req.items?.length || 0) > 2 ? '...' : ''}
                        </div>
                      </td>

                      <td style={{ padding: '12px', verticalAlign: 'top' }}>
                        {isPending ? (
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 8px',
                              borderRadius: '12px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              background: '#fef3c7',
                              color: '#b45309',
                              border: '1px solid #fde68a',
                            }}
                          >
                            ⏳ Chờ thẩm định
                          </span>
                        ) : req.status === 'TechnicallyApproved' ? (
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 8px',
                              borderRadius: '12px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              background: '#ecfdf5',
                              color: '#047857',
                              border: '1px solid #a7f3d0',
                            }}
                          >
                            ✓ Đã duyệt kỹ thuật
                          </span>
                        ) : req.status === 'TechnicalRejected' ? (
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 8px',
                              borderRadius: '12px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              background: '#fef2f2',
                              color: '#b91c1c',
                              border: '1px solid #fecaca',
                            }}
                          >
                            ✕ Đã từ chối
                          </span>
                        ) : (
                          <StatusPill status={req.status} />
                        )}
                      </td>

                      <td style={{ padding: '12px', verticalAlign: 'top', fontSize: '0.78rem' }}>
                        {req.technical_reviewer_name ? (
                          <div>
                            <span style={{ fontWeight: 600 }}>{req.technical_reviewer_name}</span>
                            <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                              {req.technical_reviewed_at
                                ? new Date(req.technical_reviewed_at).toLocaleDateString('vi-VN')
                                : ''}
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>Chưa duyệt</span>
                        )}
                      </td>

                      <td style={{ padding: '12px', verticalAlign: 'top', textAlign: 'right' }}>
                        {isPending ? (
                          <button
                            className="button button-primary"
                            onClick={() => handleOpenAppraisal(req)}
                            style={{ fontSize: '0.75rem', padding: '6px 14px' }}
                            type="button"
                          >
                            🔬 Thẩm định dịch vụ
                          </button>
                        ) : (
                          <button
                            className="button button-secondary"
                            onClick={() => handleOpenAppraisal(req)}
                            style={{ fontSize: '0.75rem', padding: '6px 12px' }}
                            type="button"
                          >
                            Xem kết quả
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ─── Modal Thẩm định Kỹ thuật ─────────────────────────── */}
      {selectedRequest && (
        <Modal
          eyebrow="ĐÁNH GIÁ NĂNG LỰC ĐO LƯỜNG (ISO/IEC 17025:2017 ĐIỀU 7.1)"
          onClose={handleCloseModal}
          title={`Thẩm định kỹ thuật: ${selectedRequest.request_code}`}
        >
          <div style={{ maxHeight: '72vh', overflowY: 'auto', paddingRight: '4px' }}>
            {/* Box thông tin tổng quan */}
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '14px 16px',
                marginBottom: '18px',
                fontSize: '0.82rem',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '12px',
              }}
            >
              <div>
                <span style={{ color: '#64748b' }}>Doanh nghiệp:</span>{' '}
                <strong>{selectedRequest.customer?.company_name}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Địa chỉ / MST:</span>{' '}
                <span>{selectedRequest.customer?.address} {selectedRequest.customer?.tax_code ? `(MST: ${selectedRequest.customer.tax_code})` : ''}</span>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Hình thức hiệu chuẩn:</span>{' '}
                <strong>{selectedRequest.location_type === 'In-lab' ? 'Tại Lab ISOCAL' : 'Tại hiện trường (On-site)'}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Ghi chú từ Sale / Khách:</span>{' '}
                <span>{selectedRequest.special_notes || 'Không có ghi chú đặc biệt.'}</span>
              </div>
            </div>

            {/* Danh sách thiết bị cần gán quy trình */}
            <h3 style={{ fontSize: '0.92rem', fontWeight: 700, margin: '0 0 12px' }}>
              Danh sách thiết bị ({deviceGroups.length}) — Thẩm định & Chỉ định Quy trình hiệu chuẩn (SOP):
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '20px' }}>
              {deviceGroups.map((dev, devIdx) => {
                const isRejected = dev.feasibility_status === 'Rejected';

                return (
                  <div
                    key={dev.device_id || devIdx}
                    style={{
                      border: `1px solid ${isRejected ? '#fca5a5' : '#cbd5e1'}`,
                      background: isRejected ? '#fef2f2' : '#ffffff',
                      borderRadius: '8px',
                      padding: '14px 16px',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                      transition: 'all 150ms ease',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#2563eb' }}>
                            #{devIdx + 1}
                          </span>
                          <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>{dev.device_name}</strong>
                        </div>
                        <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '2px' }}>
                          Model: <strong>{dev.model || 'N/A'}</strong> · SN: <strong>{dev.serial_number || 'N/A'}</strong> · Hãng: <strong>{dev.manufacturer || 'N/A'}</strong>
                        </div>
                      </div>

                      {/* Nút switch Khả thi / Từ chối thiết bị này */}
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.76rem' }}>
                        <input
                          checked={!isRejected}
                          disabled={submitting || selectedRequest.status !== 'PendingTechnicalReview'}
                          onChange={(e) =>
                            handleDeviceFeasibilityChange(
                              dev.device_id,
                              e.target.checked ? 'Approved' : 'Rejected',
                            )
                          }
                          type="checkbox"
                        />
                        <span style={{ fontWeight: 600, color: isRejected ? '#b91c1c' : '#15803d' }}>
                          {isRejected ? '✕ Không khả thi (Từ chối máy này)' : '✓ Đạt năng lực kỹ thuật'}
                        </span>
                      </label>
                    </div>

                    {!isRejected && (
                      <div style={{ borderTop: '1px dashed #e2e8f0', paddingTop: '10px', marginTop: '6px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#334155' }}>
                            Các quy trình đo áp dụng (SOP / Procedure) cho thiết bị:
                          </span>
                          <button
                            disabled={submitting || selectedRequest.status !== 'PendingTechnicalReview'}
                            onClick={() => handleAddProcedure(dev.device_id)}
                            style={{
                              background: '#f0fdf4',
                              color: '#15803d',
                              border: '1px solid #bbf7d0',
                              borderRadius: '4px',
                              padding: '3px 8px',
                              fontSize: '0.72rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                            type="button"
                          >
                            + Thêm quy trình đo cho máy này
                          </button>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {dev.procedures.map((procItem, procIdx) => {
                            const selectedProc = procItem.procedure_id
                              ? procedures.find((p) => String(p.id) === String(procItem.procedure_id))
                              : null;
                            const procDocs = Array.isArray(selectedProc?.reference_documents)
                              ? selectedProc.reference_documents
                              : [];
                            return (
                            <div
                              key={procItem._key}
                              style={{
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
                                borderRadius: '6px',
                                padding: '10px 12px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '8px',
                              }}
                            >
                              <div
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: 'minmax(150px, 175px) minmax(260px, 1.4fr) minmax(180px, 1fr) auto',
                                  gap: '10px',
                                  alignItems: 'center',
                                }}
                              >
                              {/* 1. Lọc Lĩnh vực đo lường */}
                              <div>
                                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>
                                  Lĩnh vực đo
                                </label>
                                <select
                                  disabled={submitting || selectedRequest.status !== 'PendingTechnicalReview'}
                                  onChange={(e) =>
                                    handleProcedureFieldChange(dev.device_id, procItem._key, 'field', e.target.value)
                                  }
                                  style={{ width: '100%', padding: '6px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', fontSize: '0.76rem', background: '#ffffff' }}
                                  value={procItem.field || ''}
                                >
                                  {MEASUREMENT_FIELDS.map((f) => (
                                    <option key={f.value} value={f.value}>
                                      {f.label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {/* 2. Quy trình hiệu chuẩn (lọc theo lĩnh vực) */}
                              <div>
                                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>
                                  Quy trình #{procIdx + 1} {procItem.service_type_name ? `(${procItem.service_type_name})` : ''} <span style={{ color: '#ef4444' }}>*</span>
                                </label>
                                <select
                                  disabled={submitting || selectedRequest.status !== 'PendingTechnicalReview'}
                                  onChange={(e) =>
                                    handleProcedureFieldChange(dev.device_id, procItem._key, 'procedure_id', e.target.value)
                                  }
                                  style={{ width: '100%', padding: '6px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', fontSize: '0.78rem', background: '#ffffff' }}
                                  value={procItem.procedure_id || ''}
                                >
                                  <option value="">-- Chọn Quy trình chuẩn (SOP) --</option>
                                  {procedures
                                    .filter((proc) => !procItem.field || proc.service_type?.field === procItem.field)
                                    .map((proc) => (
                                      <option key={proc.id} value={proc.id}>
                                        {proc.service_type?.name || 'Quy trình'} (v{proc.version}) - {proc.service_type?.standard_code || 'SOP'}
                                        {Array.isArray(proc.reference_documents) && proc.reference_documents.length > 0
                                          ? ` [📄 ${proc.reference_documents.length} tài liệu]`
                                          : ''}
                                      </option>
                                    ))}
                                </select>
                              </div>

                              {/* 3. Ghi chú kỹ thuật */}
                              <div>
                                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>
                                  Ghi chú kỹ thuật / Yêu cầu điểm đo / CMC
                                </label>
                                <input
                                  disabled={submitting || selectedRequest.status !== 'PendingTechnicalReview'}
                                  onChange={(e) =>
                                    handleProcedureFieldChange(dev.device_id, procItem._key, 'technical_note', e.target.value)
                                  }
                                  placeholder="Ví dụ: Kiểm tra điểm 0%, 50%, 100% dải đo; dung sai ±0.05%..."
                                  style={{ width: '100%', padding: '6px 8px', borderRadius: '5px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
                                  type="text"
                                  value={procItem.technical_note || ''}
                                />
                              </div>

                              <div style={{ paddingTop: '16px' }}>
                                {dev.procedures.length > 1 && (
                                  <button
                                    disabled={submitting || selectedRequest.status !== 'PendingTechnicalReview'}
                                    onClick={() => handleRemoveProcedure(dev.device_id, procItem._key)}
                                    style={{
                                      background: '#fee2e2',
                                      color: '#b91c1c',
                                      border: '1px solid #fca5a5',
                                      borderRadius: '4px',
                                      padding: '4px 8px',
                                      fontSize: '0.72rem',
                                      cursor: 'pointer',
                                    }}
                                    title="Xóa bớt quy trình này"
                                    type="button"
                                  >
                                    ✕ Xóa
                                  </button>
                                )}
                              </div>
                              </div>

                              {/* Thanh xem tài liệu tham chiếu quy trình trực tiếp để thẩm định có căn cứ */}
                              {selectedProc && (
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '10px',
                                    flexWrap: 'wrap',
                                    padding: '6px 10px',
                                    borderRadius: '6px',
                                    background: '#ffffff',
                                    border: '1px solid #e2e8f0',
                                    fontSize: '0.74rem',
                                    color: '#475569',
                                  }}
                                >
                                  <div>
                                    <strong>{selectedProc.service_type?.standard_code || 'SOP'}</strong> · Phiên bản{' '}
                                    <strong>{selectedProc.version}</strong>
                                    {selectedProc.required_equipment?.description && (
                                      <span> · Chuẩn yêu cầu: {selectedProc.required_equipment.description}</span>
                                    )}
                                  </div>
                                  {procDocs.length > 0 ? (
                                    <button
                                      onClick={() => setViewerProcedure(selectedProc)}
                                      style={{
                                        background: '#eff6ff',
                                        color: '#1d4ed8',
                                        border: '1px solid #bfdbfe',
                                        borderRadius: '6px',
                                        padding: '4px 10px',
                                        fontSize: '0.74rem',
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                        whiteSpace: 'nowrap',
                                      }}
                                      type="button"
                                    >
                                      📄 Xem trực tiếp tài liệu quy trình ({procDocs.length})
                                    </button>
                                  ) : (
                                    <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>
                                      Chưa gắn văn bản ĐLVN (có thể bổ sung tại mục Quy trình đo)
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Kết luận thẩm định chung */}
            <div style={{ marginBottom: '18px' }}>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#1e293b', marginBottom: '6px' }}>
                Kết luận thẩm định chung của Trưởng phòng Kỹ thuật:
              </label>
              <textarea
                disabled={submitting || selectedRequest.status !== 'PendingTechnicalReview'}
                onChange={(e) => setGlobalNote(e.target.value)}
                placeholder="Nhập nhận xét về tính khả thi, phân loại In-lab/On-site hoặc lưu ý cho Sales lên giá..."
                rows={3}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                value={globalNote}
              />
            </div>

            {formError && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  padding: '10px 14px',
                  borderRadius: '6px',
                  fontSize: '0.78rem',
                  marginBottom: '16px',
                }}
              >
                ⚠️ {formError}
              </div>
            )}

            {/* Nút hành động */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
              <div>
                {selectedRequest.status === 'PendingTechnicalReview' && (
                  <button
                    className="button"
                    disabled={submitting}
                    onClick={handleReject}
                    style={{ background: '#fff1f2', borderColor: '#fecdd3', color: '#e11d48', fontSize: '0.78rem' }}
                    type="button"
                  >
                    ✕ Không đáp ứng (Từ chối yêu cầu)
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  className="button button-secondary"
                  disabled={submitting}
                  onClick={handleCloseModal}
                  type="button"
                >
                  Đóng
                </button>

                {selectedRequest.status === 'PendingTechnicalReview' && (
                  <button
                    className="button button-primary"
                    disabled={submitting}
                    onClick={handleApprove}
                    type="button"
                  >
                    {submitting ? 'Đang lưu...' : '✓ Phê duyệt kỹ thuật & Gán chuẩn'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Confirm Reject Request */}
      <ConfirmModal
        busy={submitting}
        confirmText="Xác nhận từ chối"
        isOpen={rejectModalOpen}
        message={`Bạn có chắc chắn muốn TỪ CHỐI yêu cầu hiệu chuẩn "${selectedRequest?.request_code}" do không khả thi kỹ thuật?`}
        onCancel={() => setRejectModalOpen(false)}
        onConfirm={handleConfirmReject}
        title="Xác nhận từ chối thẩm định kỹ thuật"
        variant="danger"
      />

      {/* Modal: Xem trực tiếp tài liệu Quy trình đo (ĐLVN / SOP) */}
      <DocumentViewerModal
        documents={viewerProcedure?.reference_documents || []}
        isOpen={Boolean(viewerProcedure)}
        onClose={() => setViewerProcedure(null)}
        subtitle={
          viewerProcedure
            ? `Mã tiêu chuẩn: ${viewerProcedure.service_type?.standard_code || 'SOP'} · Phiên bản ${viewerProcedure.version}`
            : ''
        }
        title={
          viewerProcedure
            ? `Tài liệu quy trình: ${viewerProcedure.service_type?.name || 'Quy trình đo'}`
            : 'Tài liệu quy trình'
        }
      />
    </ReviewerPageShell>
  );
}

export default TechnicalAppraisalPage;
