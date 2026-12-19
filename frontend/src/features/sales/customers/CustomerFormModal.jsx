import { useEffect, useState } from 'react';
import { useAppContext } from '../../../app/providers.jsx';
import { isCeoAccount, isHeadSalesAccount } from '../../../app/role-routing.js';
import {
  assignCustomerToSalesApi,
  createCustomerApi,
  getSalesAssignmentsApi,
  updateCustomerApi,
} from '../../../services/customer-service.js';

const COMMON_INDUSTRIES = [
  'Sản xuất & Chế tạo (Manufacturing)',
  'Cơ khí chính xác (Mechanical Engineering)',
  'Điện & Điện tử (Electronics)',
  'Y tế & Thiết bị y tế (Medical Equipment)',
  'Chế biến thực phẩm (Food Processing)',
  'Dược phẩm & Mỹ phẩm (Pharmaceuticals)',
  'Hóa chất & Vật liệu (Chemicals)',
  'Dầu khí & Năng lượng (Oil & Energy)',
  'Môi trường & Xử lý nước (Environmental)',
  'Dệt may & Da giày (Textiles)',
  'Khác (Other)',
];

export default function CustomerFormModal({ isOpen, customer, onClose, onSuccess }) {
  const { session } = useAppContext() || {};
  const userRole = session?.user?.role_name?.toLowerCase().replace(/[^a-z0-9]/g, '');
  const canAssignSales =
    isHeadSalesAccount(session?.user) ||
    isCeoAccount(session?.user) ||
    ['headsales', 'headofsales', 'admin', 'ceo'].includes(userRole);
  const canEditContactEmail = canAssignSales;

  const isEdit = Boolean(customer?.id);

  const [companyName, setCompanyName] = useState('');
  const [taxCode, setTaxCode] = useState('');
  const [industry, setIndustry] = useState(COMMON_INDUSTRIES[0]);
  const [address, setAddress] = useState('');

  // Sales Staff Assignment (cho HeadSales / Admin / CEO)
  const [salesStaffList, setSalesStaffList] = useState([]);
  const [assignedSalesId, setAssignedSalesId] = useState('');

  // Thông tin liên hệ & email nhận tài liệu (khách hàng không cần tài khoản đăng nhập)
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setError('');
      if (canAssignSales) {
        getSalesAssignmentsApi()
          .then((res) => {
            setSalesStaffList(Array.isArray(res?.sales_staff) ? res.sales_staff : []);
          })
          .catch((err) => {
            console.error('Không thể tải danh sách nhân viên Sales:', err);
          });
      }

      if (customer) {
        setCompanyName(customer.company_name || '');
        setTaxCode(customer.tax_code || '');
        setIndustry(customer.industry || COMMON_INDUSTRIES[0]);
        setAddress(customer.address || '');
        setAssignedSalesId(
          customer.assigned_sales_id ? String(customer.assigned_sales_id) : '',
        );
        setContactName(customer.contact_name || '');
        setContactEmail(customer.contact_email || '');
        setContactPhone(customer.contact_phone || '');
      } else {
        setCompanyName('');
        setTaxCode('');
        setIndustry(COMMON_INDUSTRIES[0]);
        setAddress('');
        setAssignedSalesId('');
        setContactName('');
        setContactEmail('');
        setContactPhone('');
      }
    }
  }, [isOpen, customer, canAssignSales]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!companyName.trim()) {
      setError('Vui lòng nhập tên doanh nghiệp / khách hàng.');
      return;
    }
    if (!address.trim()) {
      setError('Vui lòng nhập địa chỉ trụ sở.');
      return;
    }
    if (!industry.trim()) {
      setError('Vui lòng chọn hoặc nhập lĩnh vực hoạt động.');
      return;
    }
    if (canEditContactEmail) {
      if (!isEdit && !contactEmail.trim()) {
        setError('Vui lòng nhập email nhận báo giá, hợp đồng và chứng nhận cho khách hàng.');
        return;
      }
      if (contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
        setError('Địa chỉ email liên hệ không hợp lệ.');
        return;
      }
    }

    setLoading(true);
    try {
      if (isEdit) {
        const payload = {
          company_name: companyName.trim(),
          tax_code: taxCode.trim() || null,
          industry: industry.trim(),
          address: address.trim(),
          contact_name: contactName.trim() || null,
          contact_phone: contactPhone.trim() || null,
          ...(canEditContactEmail
            ? { contact_email: contactEmail.trim().toLowerCase() || null }
            : {}),
        };
        const updated = await updateCustomerApi(customer.id, payload);
        if (canAssignSales) {
          const prevSalesId = customer.assigned_sales_id
            ? String(customer.assigned_sales_id)
            : '';
          if (assignedSalesId !== prevSalesId) {
            await assignCustomerToSalesApi(
              customer.id,
              assignedSalesId ? Number(assignedSalesId) : null,
            );
          }
        }
        onSuccess?.(updated, 'Cập nhật thông tin khách hàng thành công!');
      } else {
        const payload = {
          company_name: companyName.trim(),
          tax_code: taxCode.trim() || null,
          industry: industry.trim(),
          address: address.trim(),
          contact_name: contactName.trim() || null,
          contact_phone: contactPhone.trim() || null,
          ...(canEditContactEmail
            ? { contact_email: contactEmail.trim().toLowerCase() || null }
            : {}),
          ...(canAssignSales && assignedSalesId
            ? { assigned_sales_id: Number(assignedSalesId) }
            : {}),
        };
        const created = await createCustomerApi(payload);
        onSuccess?.(created, 'Thêm mới khách hàng thành công!');
      }
      onClose();
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        'Không thể lưu thông tin khách hàng. Vui lòng kiểm tra lại.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="sales-cust-modal-backdrop" onClick={onClose}>
      <div className="sales-cust-modal" onClick={(e) => e.stopPropagation()}>
        <div className="sales-cust-modal-header">
          <h3 className="sales-cust-modal-title">
            {isEdit ? 'Chỉnh sửa thông tin khách hàng' : 'Thêm mới khách hàng doanh nghiệp'}
          </h3>
          <button type="button" className="sales-cust-modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="sales-cust-modal-body">
            {error && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fca5a5',
                  color: '#b91c1c',
                  padding: '10px 14px',
                  borderRadius: 8,
                  fontSize: '0.85rem',
                }}
              >
                ⚠ {error}
              </div>
            )}

            {/* Tên công ty */}
            <div className="sales-cust-form-group">
              <label className="sales-cust-form-label">
                Tên doanh nghiệp / Đơn vị <span className="required">*</span>
              </label>
              <input
                type="text"
                className="sales-cust-form-input"
                placeholder="VD: Công ty TNHH Cơ khí Chính xác ABC"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                required
              />
            </div>

            <div className="sales-cust-grid-2">
              {/* Mã số thuế */}
              <div className="sales-cust-form-group">
                <label className="sales-cust-form-label">Mã số thuế (MST)</label>
                <input
                  type="text"
                  className="sales-cust-form-input"
                  value={taxCode}
                  onChange={(e) => setTaxCode(e.target.value)}
                />
              </div>

              {/* Lĩnh vực */}
              <div className="sales-cust-form-group">
                <label className="sales-cust-form-label">
                  Lĩnh vực hoạt động <span className="required">*</span>
                </label>
                <select
                  className="sales-cust-form-select"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                >
                  {COMMON_INDUSTRIES.map((ind) => (
                    <option key={ind} value={ind}>
                      {ind}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Địa chỉ */}
            <div className="sales-cust-form-group">
              <label className="sales-cust-form-label">
                Địa chỉ trụ sở / nhà xưởng <span className="required">*</span>
              </label>
              <textarea
                className="sales-cust-form-textarea"
                placeholder="Số nhà, tên đường, Phường/Xã, Quận/Huyện, Tỉnh/Thành phố"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
              />
            </div>

            {/* Phân công nhân viên Sales phụ trách (Dành cho HeadSales / Admin / CEO) */}
            {canAssignSales && (
              <div
                className="sales-cust-form-group"
                style={{
                  background: '#f0f9ff',
                  border: '1.5px solid #bae6fd',
                  borderRadius: 10,
                  padding: '12px 14px',
                  marginTop: 6,
                }}
              >
                <label
                  className="sales-cust-form-label"
                  style={{
                    color: '#0369a1',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    marginBottom: 6,
                  }}
                >
                  <span>👤</span> Phân công nhân viên Sales phụ trách
                </label>
                <select
                  className="sales-cust-form-select"
                  style={{
                    background: '#fff',
                    borderColor: assignedSalesId ? '#0284c7' : '#cbd5e1',
                    fontWeight: assignedSalesId ? 600 : 400,
                  }}
                  value={assignedSalesId}
                  onChange={(e) => setAssignedSalesId(e.target.value)}
                >
                  <option value="">-- Chưa phân công --</option>
                  {salesStaffList.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.full_name} ({s.code || s.email}) — Đang phụ trách {s.assigned_customers_count ?? s.active_customers_count ?? 0} khách hàng
                    </option>
                  ))}
                </select>
               
              </div>
            )}

            {/* Thông tin liên hệ & Email nhận tài liệu (Khách hàng truy cập 100% qua Email Link) */}
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                padding: 16,
                marginTop: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#1a4ea6' }}>
                ✉ Thông tin người đại diện &amp; Email nhận tài liệu
              </div>

              <div className="sales-cust-grid-2">
                <div className="sales-cust-form-group">
                  <label className="sales-cust-form-label">Họ và tên người liên hệ</label>
                  <input
                    type="text"
                    className="sales-cust-form-input"
                    placeholder="VD: Nguyễn Văn A"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                  />
                </div>
                <div className="sales-cust-form-group">
                  <label className="sales-cust-form-label">
                    {!canEditContactEmail && <span style={{ marginRight: 4 }}>🔒</span>}
                    Email nhận báo giá / hợp đồng / chứng nhận{' '}
                    {canEditContactEmail && !isEdit && <span className="required">*</span>}
                  </label>
                  <input
                    type="email"
                    className="sales-cust-form-input"
                    placeholder={
                      canEditContactEmail
                        ? 'VD: contact@doanhnghiep.vn'
                        : isEdit
                          ? 'Chưa được Trưởng phòng Kinh doanh thiết lập'
                          : 'Chỉ Trưởng phòng Kinh doanh (Head of Sales) được nhập'
                    }
                    value={contactEmail}
                    onChange={(e) => {
                      if (canEditContactEmail) setContactEmail(e.target.value);
                    }}
                    disabled={!canEditContactEmail}
                    readOnly={!canEditContactEmail}
                    required={canEditContactEmail && !isEdit}
                    style={
                      !canEditContactEmail
                        ? {
                            background: '#f1f5f9',
                            color: '#64748b',
                            cursor: 'not-allowed',
                          }
                        : undefined
                    }
                  />
                </div>
              </div>

              <div className="sales-cust-form-group">
                <label className="sales-cust-form-label">Số điện thoại liên hệ</label>
                <input
                  type="text"
                  className="sales-cust-form-input"
                  placeholder="VD: 0912345678"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                />
              </div>

              <small
                style={{
                  color: canEditContactEmail ? '#475569' : '#b45309',
                  fontSize: '0.76rem',
                  lineHeight: 1.45,
                }}
              >
                {canEditContactEmail
                  ? 'ℹ️ Khách hàng không cần tài khoản đăng nhập. Mọi đường dẫn duyệt báo giá, ký hợp đồng điện tử (OTP), giấy chứng nhận & lịch nhắc hiệu chuẩn định kỳ sẽ được gửi trực tiếp về email này.'
                  : '🔒 Vì lý do bảo mật (email dùng để nhận báo giá, hợp đồng và mã OTP ký số), nhân viên Sales không được phép nhập hoặc thay đổi email khách hàng — chỉ Trưởng phòng Kinh doanh (Head of Sales) mới có quyền này.'}
              </small>
            </div>
          </div>

          <div className="sales-cust-modal-footer">
            <button
              type="button"
              className="sales-cust-btn-secondary"
              onClick={onClose}
              disabled={loading}
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              className="sales-cust-btn-primary"
              disabled={loading}
            >
              {loading ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Tạo khách hàng'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

