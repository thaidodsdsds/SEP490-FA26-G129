import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PageHeader from '../../../components/ui/PageHeader.jsx';
import Toast from '../../../components/ui/Toast.jsx';
import {
  extractApiErrorMessage,
  getServiceRequestsForQuotationApi,
  listQuotationsApi,
} from '../../../services/quotation-service.js';
import { formatCurrency } from '../../../utils/formatters.js';
import './quotations.css';

const STATUS_META = {
  Draft: {
    label: '✎ Bản nháp (Draft)',
    bg: '#f1f5f9',
    color: '#334155',
    border: '#cbd5e1',
  },
  PendingApproval: {
    label: '⏳ Chờ HeadSales duyệt',
    bg: '#fef3c7',
    color: '#92400e',
    border: '#fcd34d',
  },
  Sent: {
    label: '✉ Đã duyệt & Gửi khách (Sent)',
    bg: '#dbeafe',
    color: '#1e40af',
    border: '#93c5fd',
  },
  Approved: {
    label: '✓ Khách đã chấp thuận (Approved)',
    bg: '#dcfce7',
    color: '#166534',
    border: '#86efac',
  },
  Rejected: {
    label: '✕ Khách từ chối (Rejected)',
    bg: '#fee2e2',
    color: '#991b1b',
    border: '#fca5a5',
  },
};

export default function QuotationListPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'pending-requests';

  const [activeTab, setActiveTab] = useState(initialTab); // 'pending-requests' | 'all-quotations'
  const [quotations, setQuotations] = useState([]);
  const [serviceRequests, setServiceRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const [search, setSearch] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [qtData, srData] = await Promise.all([
        listQuotationsApi(),
        getServiceRequestsForQuotationApi(),
      ]);
      setQuotations(Array.isArray(qtData) ? qtData : []);
      setServiceRequests(Array.isArray(srData) ? srData : []);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Không thể tải danh sách báo giá và yêu cầu dịch vụ.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Cập nhật URL query khi đổi tab
  const handleTabChange = (tabKey) => {
    setActiveTab(tabKey);
    setSearchParams({ tab: tabKey });
  };

  // Lọc danh sách SR chờ lên báo giá: Đã duyệt kỹ thuật (TechnicallyApproved)
  const pendingRequests = useMemo(() => {
    return serviceRequests.filter((sr) => {
      // Ưu tiên các yêu cầu đã được Kỹ thuật duyệt và chưa có báo giá chốt
      const isApprovedKT = sr.status === 'TechnicallyApproved';
      if (!isApprovedKT) return false;

      // Tìm kiếm từ khóa
      if (!search.trim()) return true;
      const term = search.toLowerCase();
      const code = (sr.request_code || `SR-${sr.id}`).toLowerCase();
      const company = (sr.customer?.company_name || sr.customer_name || '').toLowerCase();
      return code.includes(term) || company.includes(term);
    });
  }, [serviceRequests, search]);

  // Lọc danh sách báo giá đã tạo
  const filteredQuotations = useMemo(() => {
    return quotations.filter((qt) => {
      if (!search.trim()) return true;
      const term = search.toLowerCase();
      const code = (qt.quotation_code || `QT-${qt.id}`).toLowerCase();
      const srCode = (qt.request_code || '').toLowerCase();
      const customer = (qt.customer_name || qt.customer?.company_name || '').toLowerCase();
      return code.includes(term) || srCode.includes(term) || customer.includes(term);
    });
  }, [quotations, search]);

  return (
    <div className="qt-page-container" style={{ padding: '24px 32px' }}>
      <PageHeader
        actions={
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              className="button button-secondary"
              onClick={loadData}
              style={{ fontSize: '0.85rem' }}
              type="button"
            >
              ↻ Làm mới
            </button>
            <Link
              className="button button-primary"
              style={{ fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              to="/internal/sales/quotations/new"
            >
              + Tạo báo giá mới
            </Link>
          </div>
        }
        breadcrumbs={[
          { label: 'Trang chủ', to: '/internal/sales' },
          { label: 'Báo giá & Hợp đồng', to: '/internal/sales/quotations' },
          { label: 'Danh sách Báo giá' },
        ]}
        subtitle="Quản lý các Báo giá dịch vụ hiệu chuẩn và tiếp nhận Phiếu yêu cầu (SR) đã được Kỹ thuật thẩm định để lên báo giá."
        title="Danh sách Báo giá & Yêu cầu chờ xử lý"
      />

      {toast && (
        <Toast
          message={toast.message}
          onClose={() => setToast(null)}
          type={toast.type || 'info'}
        />
      )}

      {error && (
        <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '12px 16px', borderRadius: '8px', marginBottom: '20px', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      {/* Tabs navigation */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '2px solid #e2e8f0', marginBottom: '20px' }}>
        <button
          onClick={() => handleTabChange('pending-requests')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontSize: '0.9rem',
            fontWeight: activeTab === 'pending-requests' ? 700 : 500,
            color: activeTab === 'pending-requests' ? '#2563eb' : '#64748b',
            borderBottom: activeTab === 'pending-requests' ? '2px solid #2563eb' : '2px solid transparent',
            marginBottom: '-2px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
          type="button"
        >
          <span>📋 Yêu cầu chờ lên báo giá</span>
          <span
            style={{
              background: activeTab === 'pending-requests' ? '#dbeafe' : '#f1f5f9',
              color: activeTab === 'pending-requests' ? '#1e40af' : '#475569',
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: '12px',
            }}
          >
            {pendingRequests.length}
          </span>
        </button>

        <button
          onClick={() => handleTabChange('all-quotations')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontSize: '0.9rem',
            fontWeight: activeTab === 'all-quotations' ? 700 : 500,
            color: activeTab === 'all-quotations' ? '#2563eb' : '#64748b',
            borderBottom: activeTab === 'all-quotations' ? '2px solid #2563eb' : '2px solid transparent',
            marginBottom: '-2px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
          type="button"
        >
          <span>📑 Tất cả Báo giá đã tạo</span>
          <span
            style={{
              background: activeTab === 'all-quotations' ? '#dbeafe' : '#f1f5f9',
              color: activeTab === 'all-quotations' ? '#1e40af' : '#475569',
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: '12px',
            }}
          >
            {quotations.length}
          </span>
        </button>
      </div>

      {/* Thanh tìm kiếm */}
      <div style={{ marginBottom: '18px', display: 'flex', gap: '12px', alignItems: 'center' }}>
        <input
          onChange={(e) => setSearch(e.target.value)}
          placeholder={activeTab === 'pending-requests' ? "Tìm theo mã phiếu yêu cầu, tên khách hàng..." : "Tìm theo mã báo giá, mã SR, khách hàng..."}
          style={{
            maxWidth: '380px',
            width: '100%',
            padding: '8px 12px',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            fontSize: '0.85rem',
          }}
          type="text"
          value={search}
        />
        {search && (
          <button
            className="button button-secondary"
            onClick={() => setSearch('')}
            style={{ padding: '6px 12px', fontSize: '0.8rem' }}
            type="button"
          >
            Xóa tìm kiếm
          </button>
        )}
      </div>

      {/* ─── TAB 1: Danh sách Phiếu yêu cầu chờ lên báo giá ──────────── */}
      {activeTab === 'pending-requests' && (
        <div>
          {loading ? (
            <div style={{ padding: '48px', textAlign: 'center', color: '#64748b' }}>
              Đang tải danh sách phiếu yêu cầu chờ báo giá...
            </div>
          ) : pendingRequests.length === 0 ? (
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '48px 24px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '2rem', marginBottom: '8px' }}>🎉</div>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#1e293b', margin: '0 0 6px' }}>
                Không có phiếu yêu cầu nào đang chờ lên báo giá
              </h3>
              <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0 0 16px' }}>
                Khi khách hàng gửi yêu cầu và Trưởng phòng Kỹ thuật thẩm định xong, các phiếu sẽ xuất hiện tại đây để bạn lập báo giá.
              </p>
              <button
                className="button button-secondary"
                onClick={() => handleTabChange('all-quotations')}
                type="button"
              >
                Xem danh sách Báo giá đã tạo →
              </button>
            </div>
          ) : (
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Mã yêu cầu (SR)</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Khách hàng & Địa điểm</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Hạng mục thiết bị & Dịch vụ</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Trạng thái Kỹ thuật</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Ghi chú kỹ thuật</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, textAlign: 'right' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingRequests.map((sr) => {
                    const code = sr.request_code || `SR-${sr.id}`;
                    const customerName = sr.customer?.company_name || sr.customer_name || 'Khách hàng';
                    const items = Array.isArray(sr.items) ? sr.items : [];

                    return (
                      <tr key={sr.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                          <strong style={{ color: '#0f172a', fontSize: '0.9rem' }}>{code}</strong>
                          <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '2px' }}>
                            Ngày tạo: {sr.created_at ? new Date(sr.created_at).toLocaleDateString('vi-VN') : '—'}
                          </div>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                          <div style={{ fontWeight: 600, color: '#1e293b' }}>{customerName}</div>
                          <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '2px' }}>
                            {sr.location_type === 'On-site' ? '🚚 Tại hiện trường (On-site)' : '🔬 Tại Lab ISOCAL'}
                          </div>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                          <span style={{ fontWeight: 700, color: '#2563eb' }}>
                            {items.length} hạng mục dịch vụ
                          </span>
                          <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '3px' }}>
                            {items.slice(0, 2).map((it) => it.device_name || it.name).join(', ')}
                            {items.length > 2 ? ` (+${items.length - 2} thiết bị)` : ''}
                          </div>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 8px',
                              borderRadius: '12px',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              background: '#dcfce7',
                              color: '#166534',
                              border: '1px solid #86efac',
                            }}
                          >
                            ✓ Đã thẩm định KT (ISO 17025)
                          </span>
                          {sr.technical_reviewer_name && (
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '3px' }}>
                              Duyệt bởi: <strong>{sr.technical_reviewer_name}</strong>
                            </div>
                          )}
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'top', maxWidth: '220px' }}>
                          <span style={{ fontSize: '0.76rem', color: '#475569', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {sr.technical_review_note || 'Đạt năng lực & đã gán SOP.'}
                          </span>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'top', textAlign: 'right' }}>
                          <Link
                            className="button button-primary"
                            style={{
                              padding: '6px 14px',
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              background: '#16a34a',
                              borderColor: '#15803d',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                            to={`/internal/sales/quotations/new?requestId=${sr.id}`}
                          >
                            ₫ Lập báo giá ngay →
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 2: Danh sách Báo giá đã tạo ───────────────────────── */}
      {activeTab === 'all-quotations' && (
        <div>
          {loading ? (
            <div style={{ padding: '48px', textAlign: 'center', color: '#64748b' }}>
              Đang tải danh sách báo giá...
            </div>
          ) : filteredQuotations.length === 0 ? (
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '48px 24px',
                textAlign: 'center',
              }}
            >
              <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#1e293b', margin: '0 0 6px' }}>
                Không tìm thấy báo giá nào phù hợp
              </h3>
              <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0 0 16px' }}>
                Bạn có thể tạo báo giá mới từ danh sách yêu cầu dịch vụ đã được Kỹ thuật thẩm định.
              </p>
              <button
                className="button button-primary"
                onClick={() => handleTabChange('pending-requests')}
                type="button"
              >
                Xem các yêu cầu đang chờ lên báo giá →
              </button>
            </div>
          ) : (
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Mã báo giá</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Phiếu yêu cầu (SR)</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Khách hàng</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Tổng giá trị (VNĐ)</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Trạng thái</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600 }}>Ngày hẹn hoàn thành</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, textAlign: 'right' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredQuotations.map((qt) => {
                    const meta = STATUS_META[qt.status] || {
                      label: qt.status,
                      bg: '#f1f5f9',
                      color: '#475569',
                      border: '#cbd5e1',
                    };
                    const customerName = qt.customer_name || qt.customer?.company_name || 'Khách hàng';

                    return (
                      <tr key={qt.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                          <strong style={{ color: '#0f172a' }}>{qt.quotation_code || `QT-${qt.id}`}</strong>
                          <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                            ID: #{qt.id}
                          </div>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                          <span style={{ fontWeight: 600, color: '#2563eb' }}>
                            {qt.request_code || `SR-${qt.service_request_id}`}
                          </span>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                          <div style={{ fontWeight: 600, color: '#1e293b' }}>{customerName}</div>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                          <strong style={{ color: '#0f172a', fontSize: '0.9rem' }}>
                            {formatCurrency(qt.total_amount)}
                          </strong>
                          {qt.discount_amount > 0 && (
                            <div style={{ fontSize: '0.74rem', color: '#16a34a' }}>
                              Đã giảm: {formatCurrency(qt.discount_amount)}
                            </div>
                          )}
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 8px',
                              borderRadius: '12px',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              background: meta.bg,
                              color: meta.color,
                              border: `1px solid ${meta.border}`,
                            }}
                          >
                            {meta.label}
                          </span>
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'top', color: '#475569' }}>
                          {qt.estimated_completion_date ? new Date(qt.estimated_completion_date).toLocaleDateString('vi-VN') : '—'}
                        </td>

                        <td style={{ padding: '14px 16px', verticalAlign: 'top', textAlign: 'right' }}>
                          <Link
                            className="button button-secondary"
                            style={{ padding: '5px 12px', fontSize: '0.8rem' }}
                            to={`/internal/sales/quotations/${qt.id}`}
                          >
                            Xem chi tiết →
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
