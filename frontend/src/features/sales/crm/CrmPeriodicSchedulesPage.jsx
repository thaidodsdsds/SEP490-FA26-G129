import { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { getAuthToken } from '../../../utils/authStorage.js';
import './crm-schedules.css';

export default function CrmPeriodicSchedulesPage() {
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [actionBusy, setActionBusy] = useState(null);
  const [toast, setToast] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState('all'); // all, due30, wo_created, pending_wo

  const token = getAuthToken() || '';

  const fetchSchedules = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/crm/schedules', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data?.data) {
        setSchedules(data.data);
      }
    } catch (err) {
      console.error('Failed to load CRM periodic schedules:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSchedules();
  }, []);

  const handleScanCrm = async () => {
    setScanning(true);
    try {
      const res = await fetch('/api/v1/crm/scan', {
        method: 'POST',
        headers: { credentials: 'include', Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Lỗi khi quét CRM');
      const details = data.data;
      const countWo = details.created_work_orders?.length || 0;
      const count30 = details.sent_30d_reminders?.length || 0;
      const count7 = details.sent_7d_reminders?.length || 0;

      setToast(
        `Quét CRM thành công! Đã tự động tạo ${countWo} Lệnh công việc (Work Order) và gửi email nhắc nhở (${count30} thông báo 30 ngày, ${count7} cảnh báo khẩn 7 ngày).`
      );
      await fetchSchedules();
    } catch (err) {
      alert(`Lỗi quét CRM: ${err.message}`);
    } finally {
      setScanning(false);
    }
  };

  const handleCreateWorkOrder = async (scheduleId) => {
    setActionBusy(scheduleId);
    try {
      const res = await fetch(`/api/v1/crm/schedules/${scheduleId}/create-work-order`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Không thể tạo Lệnh công việc.');
      setToast(`Đã tạo thành công Lệnh công việc (Work Order #${data.data.work_order_id}) và gửi email thông báo cho Khách hàng & Head of Tech!`);
      await fetchSchedules();
    } catch (err) {
      alert(`Lỗi: ${err.message}`);
    } finally {
      setActionBusy(null);
    }
  };

  const handleSendReminder = async (scheduleId) => {
    setActionBusy(scheduleId);
    try {
      const res = await fetch(`/api/v1/crm/schedules/${scheduleId}/send-reminder`, {
        method: 'POST',
        headers: { credentials: 'include', Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Không thể gửi email nhắc nhở.');
      setToast('Đã gửi email nhắc nhở hạn hiệu chuẩn định kỳ tới khách hàng!');
      await fetchSchedules();
    } catch (err) {
      alert(`Lỗi: ${err.message}`);
    } finally {
      setActionBusy(null);
    }
  };

  // Metrics
  const totalCount = schedules.length;
  const due30Count = schedules.filter((s) => s.days_remaining <= 30 && s.days_remaining >= 0).length;
  const due7Count = schedules.filter((s) => s.days_remaining <= 7 && s.days_remaining >= 0).length;
  const woCreatedCount = schedules.filter((s) => s.work_order_id != null).length;

  // Filtered schedules
  const filteredSchedules = useMemo(() => {
    return schedules.filter((s) => {
      // Tab filter
      if (activeTab === 'due30' && (s.days_remaining > 30 || s.days_remaining < 0)) return false;
      if (activeTab === 'due7' && (s.days_remaining > 7 || s.days_remaining < 0)) return false;
      if (activeTab === 'wo_created' && !s.work_order_id) return false;
      if (activeTab === 'pending_wo' && s.work_order_id) return false;

      // Search filter
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchCust = s.company_name?.toLowerCase().includes(query);
        const matchDev = s.device_name?.toLowerCase().includes(query);
        const matchCode = s.contract_code?.toLowerCase().includes(query);
        const matchSerial = s.serial_number?.toLowerCase().includes(query);
        return matchCust || matchDev || matchCode || matchSerial;
      }
      return true;
    });
  }, [schedules, activeTab, searchTerm]);

  return (
    <div className="crm-schedules-page">
      {/* Header */}
      <div className="crm-header">
        <div>
          <h1>CRM &amp; Quản lý Hiệu chuẩn Định kỳ</h1>
          <p>
            Cơ chế tự động sắp lịch các đợt hiệu chuẩn định kỳ (Năm 1, Năm 2, Năm 3...).
            Trước 1 tháng tự động thiết lập Lệnh công việc (Work Order) và thông báo cho Head of Tech &amp; Sales; trước 1 tuần gửi cảnh báo khẩn cấp.
          </p>
        </div>
        <div className="crm-header-actions">
          <button
            type="button"
            className="crm-btn-scan"
            onClick={handleScanCrm}
            disabled={scanning}
          >
            {scanning ? '⏳ Đang quét & kích hoạt...' : '⚡ Quét & Bắn thông báo tự động'}
          </button>
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div className="crm-toast-banner">
          <span>✔ {toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Metric Cards */}
      <div className="crm-metrics">
        <div
          className={`crm-metric-card ${activeTab === 'all' ? 'active' : ''}`}
          onClick={() => setActiveTab('all')}
        >
          <div className="crm-metric-header">
            <span className="crm-metric-label">Tổng lịch định kỳ</span>
            <span className="crm-metric-icon">📅</span>
          </div>
          <div className="crm-metric-value">{totalCount}</div>
          <div className="crm-metric-hint">Tất cả các mốc năm cam kết</div>
        </div>

        <div
          className={`crm-metric-card ${activeTab === 'due30' ? 'active' : ''}`}
          onClick={() => setActiveTab('due30')}
        >
          <div className="crm-metric-header">
            <span className="crm-metric-label">Đến hạn ≤ 30 ngày</span>
            <span className="crm-metric-icon">⏰</span>
          </div>
          <div className="crm-metric-value" style={{ color: '#d97706' }}>
            {due30Count}
          </div>
          <div className="crm-metric-hint">Mốc hệ thống tự lập Lệnh công việc</div>
        </div>

        <div
          className={`crm-metric-card ${activeTab === 'due7' ? 'active' : ''}`}
          onClick={() => setActiveTab('due7')}
        >
          <div className="crm-metric-header">
            <span className="crm-metric-label">Khẩn cấp ≤ 7 ngày</span>
            <span className="crm-metric-icon">🚨</span>
          </div>
          <div className="crm-metric-value" style={{ color: '#dc2626' }}>
            {due7Count}
          </div>
          <div className="crm-metric-hint">Cần nhắc nhở khách hàng gấp</div>
        </div>

        <div
          className={`crm-metric-card ${activeTab === 'wo_created' ? 'active' : ''}`}
          onClick={() => setActiveTab('wo_created')}
        >
          <div className="crm-metric-header">
            <span className="crm-metric-label">Đã tạo Lệnh công việc</span>
            <span className="crm-metric-icon">📋</span>
          </div>
          <div className="crm-metric-value" style={{ color: '#16a34a' }}>
            {woCreatedCount}
          </div>
          <div className="crm-metric-hint">Đang chuyển giao cho Kỹ thuật</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="crm-filter-bar">
        <div className="crm-search-box">
          <span className="crm-search-icon">🔍</span>
          <input
            type="text"
            className="crm-search-input"
            placeholder="Tìm theo tên khách hàng, thiết bị, mã hợp đồng..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="crm-tabs">
          <button
            type="button"
            className={`crm-tab ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            Tất cả ({totalCount})
          </button>
          <button
            type="button"
            className={`crm-tab ${activeTab === 'due30' ? 'active' : ''}`}
            onClick={() => setActiveTab('due30')}
          >
            Đến hạn ≤ 30 ngày ({due30Count})
          </button>
          <button
            type="button"
            className={`crm-tab ${activeTab === 'pending_wo' ? 'active' : ''}`}
            onClick={() => setActiveTab('pending_wo')}
          >
            Chờ tạo Lệnh ({totalCount - woCreatedCount})
          </button>
          <button
            type="button"
            className={`crm-tab ${activeTab === 'wo_created' ? 'active' : ''}`}
            onClick={() => setActiveTab('wo_created')}
          >
            Đã có Lệnh WO ({woCreatedCount})
          </button>
        </div>
      </div>

      {/* Table Card */}
      <div className="crm-table-card">
        {loading ? (
          <div style={{ padding: '36px', textAlign: 'center', color: '#64748b' }}>
            Đang tải dữ liệu lịch hiệu chuẩn định kỳ CRM...
          </div>
        ) : filteredSchedules.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>
            Không tìm thấy lịch hiệu chuẩn nào phù hợp điều kiện lọc.
          </div>
        ) : (
          <table className="crm-table">
            <thead>
              <tr>
                <th>Khách hàng &amp; Hợp đồng</th>
                <th>Thiết bị &amp; Số seri</th>
                <th>Kỳ định kỳ</th>
                <th>Ngày dự kiến</th>
                <th>Đếm ngược</th>
                <th>Lệnh công việc (WO)</th>
                <th>Email đã nhắc</th>
                <th style={{ textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredSchedules.map((item) => {
                const days = item.days_remaining;
                const isOverdue = days < 0;
                const isUrgent = days <= 7 && days >= 0;
                const isNear = days <= 30 && days > 7;

                return (
                  <tr key={item.id}>
                    <td>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>
                        {item.company_name}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                        <Link
                          to={`/internal/sales/contracts/${item.contract_id}`}
                          style={{ color: '#2563eb', textDecoration: 'none', fontWeight: 600 }}
                        >
                          HĐ: {item.contract_code}
                        </Link>{' '}
                        · Cam kết {item.committed_years} năm
                      </div>
                    </td>

                    <td>
                      <div style={{ fontWeight: 600 }}>{item.device_name}</div>
                      <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                        Model: {item.model || '—'} · SN: {item.serial_number || '—'}
                      </div>
                    </td>

                    <td>
                      <span className="crm-badge crm-badge-scheduled">
                        Đợt Năm {item.cycle_year}
                      </span>
                    </td>

                    <td>
                      <span style={{ fontWeight: 600 }}>
                        {item.scheduled_date ? item.scheduled_date.slice(0, 10) : '—'}
                      </span>
                    </td>

                    <td>
                      {isOverdue ? (
                        <span className="crm-badge crm-badge-urgent">
                          ⚠ Quá hạn {Math.abs(days)} ngày
                        </span>
                      ) : isUrgent ? (
                        <span className="crm-badge crm-badge-urgent">
                          🚨 Còn {days} ngày (GẤP)
                        </span>
                      ) : isNear ? (
                        <span className="crm-badge crm-badge-warning">
                          ⏰ Còn {days} ngày
                        </span>
                      ) : (
                        <span className="crm-badge crm-badge-neutral">
                          Còn {days} ngày
                        </span>
                      )}
                    </td>

                    <td>
                      {item.work_order_id ? (
                        <div>
                          <span className="crm-badge crm-badge-wo">
                            ✔ Lệnh #{item.work_order_id} ({item.wo_status || 'Open'})
                          </span>
                          <div style={{ fontSize: '0.74rem', color: '#059669', marginTop: '3px' }}>
                            KTV: {item.technician_name || 'Chờ phân công'}
                          </div>
                        </div>
                      ) : (
                        <span className="crm-badge crm-badge-neutral">
                          Chưa lập Lệnh
                        </span>
                      )}
                    </td>

                    <td>
                      <div style={{ fontSize: '0.76rem', color: '#475569' }}>
                        {item.reminder_30d_sent_at ? (
                          <div>✔ Nhắc 30d: {item.reminder_30d_sent_at.slice(0, 10)}</div>
                        ) : null}
                        {item.reminder_7d_sent_at ? (
                          <div style={{ color: '#b91c1c' }}>
                            ✔ Khẩn 7d: {item.reminder_7d_sent_at.slice(0, 10)}
                          </div>
                        ) : null}
                        {!item.reminder_30d_sent_at && !item.reminder_7d_sent_at ? (
                          <span style={{ color: '#94a3b8' }}>Chưa gửi</span>
                        ) : null}
                      </div>
                    </td>

                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        {!item.work_order_id && (
                          <button
                            type="button"
                            className="crm-action-btn crm-action-btn-primary"
                            disabled={actionBusy === item.id}
                            onClick={() => handleCreateWorkOrder(item.id)}
                            title="Tạo trước Lệnh công việc chuyển Head of Tech phân công"
                          >
                            ⚡ Tạo Lệnh WO
                          </button>
                        )}
                        <button
                          type="button"
                          className="crm-action-btn crm-action-btn-secondary"
                          disabled={actionBusy === item.id}
                          onClick={() => handleSendReminder(item.id)}
                          title="Bắn email nhắc hạn hiệu chuẩn cho khách hàng"
                        >
                          📧 Gửi nhắc
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
