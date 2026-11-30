import { Link } from 'react-router-dom';
import useReviewerWorkspace from '../../useReviewerWorkspace.js';
import DataTable from '../../shared/DataTable.jsx';
import ReviewerPageShell from '../../shared/ReviewerPageShell.jsx';
import StatusPill from '../../shared/StatusPill.jsx';
import DashboardFetchNotice from '../../../../components/ui/DashboardFetchNotice.jsx';
import useDashboardOverview from '../../../../hooks/useDashboardOverview.js';

function MetricCard({ icon, label, value, note, toneName }) {
  return (
    <article className="stat-card">
      <span className={`stat-icon ${toneName}`} aria-hidden="true">{icon}</span>
      <div><span>{label}</span><strong>{value}</strong></div>
      <small>{note}</small>
    </article>
  );
}

function ReviewerDashboardPage() {
  const { records } = useReviewerWorkspace();
  const { data, error, loading, reload } = useDashboardOverview();
  const reviewer = data.reviewer ?? {};
  const attention = reviewer.attention ?? [];
  const pendingRecords = records.filter((record) => record.status === 'Pending');

  return (
    <ReviewerPageShell
      badge="Dữ liệu thực tế"
      description="Tình hình soát xét và vận hành phòng kỹ thuật."
      hideSearch
      title="Dashboard Reviewer (Head of Tech)"
    >
      <DashboardFetchNotice error={error} loading={loading} onRetry={reload} />

      {/* Banner cảnh báo yêu cầu thẩm định kỹ thuật (ISO 17025 Clause 7.1) */}
      {(reviewer.pendingAppraisals > 0) && (
        <div
          style={{
            marginBottom: '20px',
            padding: '16px 20px',
            borderRadius: '12px',
            background: '#fffbeb',
            border: '1px solid #fde68a',
            boxShadow: '0 2px 6px rgba(245, 158, 11, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <span style={{ fontSize: '2rem', lineHeight: 1 }}>🔬</span>
            <div>
              <h3 style={{ margin: 0, fontSize: '1rem', color: '#92400e', fontWeight: 700 }}>
                Có {reviewer.pendingAppraisals} yêu cầu dịch vụ mới cần Thẩm định Năng lực Kỹ thuật (ISO/IEC 17025 Điều khoản 7.1)
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#78350f' }}>
                Khách hàng hoặc Sales vừa gửi thiết bị lên hệ thống. Vui lòng thẩm định tính khả thi, chỉ định Quy trình và Chuẩn đối chứng để tiến hành báo giá.
              </p>
            </div>
          </div>
          <Link
            className="button button-primary"
            style={{
              padding: '8px 18px',
              fontSize: '0.86rem',
              fontWeight: 600,
              background: '#2563eb',
              color: '#ffffff',
              borderRadius: '8px',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
            to="/internal/head-of-tech/technical-appraisals"
          >
            <span>Vào Thẩm định yêu cầu ngay</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      )}

      <div className="reviewer-overview">
        <div className="operations-stats">
          <Link
            style={{ textDecoration: 'none', color: 'inherit' }}
            title="Bấm để xem danh sách thẩm định kỹ thuật"
            to="/internal/head-of-tech/technical-appraisals"
          >
            <MetricCard
              icon="🔬"
              label="Yêu cầu chờ thẩm định"
              note="ISO 17025 Clause 7.1"
              toneName={reviewer.pendingAppraisals > 0 ? 'amber' : 'blue'}
              value={reviewer.pendingAppraisals ?? 0}
            />
          </Link>
          <MetricCard
            icon="▤"
            label="Work Order đang chạy"
            note={reviewer.workOrdersNote ?? 'Open · Assigned · InProgress'}
            toneName="blue"
            value={reviewer.workOrdersRunning ?? 0}
          />
          <MetricCard
            icon="◷"
            label="Tem gần đến hạn"
            note={`${reviewer.sealsActive ?? 0} tem đang hoạt động · trong 60 ngày tới`}
            toneName="amber"
            value={reviewer.sealsDueSoon ?? 0}
          />
          <MetricCard
            icon="◇"
            label="Chuẩn sắp hết hạn"
            note={`${reviewer.standardsActive ?? 0} chuẩn đang hoạt động`}
            toneName="amber"
            value={reviewer.standardsExpiring ?? 0}
          />
          <MetricCard
            icon="✓"
            label="Hồ sơ chờ soát xét"
            note="CalibrationRecord Pending"
            toneName="green"
            value={reviewer.pendingRecords ?? pendingRecords.length}
          />
        </div>
        <div className="reviewer-overview-grid">
          <section className="reviewer-card reviewer-overview-queue">
            <div className="reviewer-card-heading">
              <div><h2>Hồ sơ cần chú ý</h2><p>Ưu tiên soát xét theo thời gian trình</p></div>
              <span className="queue-counter">{pendingRecords.length} hồ sơ</span>
            </div>
            <DataTable
              columns={[
                { key: 'id', label: 'Mã hồ sơ', render: (row) => <strong>{row.id}</strong> },
                { key: 'device', label: 'Thiết bị' },
                { key: 'technician', label: 'Kỹ thuật viên' },
                { key: 'submittedAt', label: 'Thời điểm trình' },
                { key: 'environmentStatus', label: 'Môi trường', render: (row) => <StatusPill>{row.environmentStatus}</StatusPill> },
              ]}
              rows={pendingRecords.slice(0, 4)}
              empty="Không có hồ sơ đang chờ."
            />
          </section>
          <section className="reviewer-card reviewer-attention-card">
            <div className="reviewer-card-heading"><div><h2>Nhắc việc</h2><p>Điểm cần theo dõi trong phòng kỹ thuật</p></div></div>
            <div className="attention-list">
              {attention.length > 0 ? attention.map((item) => (
                <div
                  className={`attention-item attention-${item.tone === 'warning' ? 'warning' : item.tone === 'info' ? 'info' : 'neutral'}`}
                  key={item.id}
                >
                  <span>{item.tone === 'warning' ? '!' : '≡'}</span>
                  <div>
                    <strong>{item.text}</strong>
                  </div>
                </div>
              )) : (
                <p className="reviewer-empty">Không có cảnh báo cần xử lý.</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </ReviewerPageShell>
  );
}

export default ReviewerDashboardPage;
