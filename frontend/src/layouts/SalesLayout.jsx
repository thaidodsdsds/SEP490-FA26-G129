import { useAppContext } from '../app/providers.jsx';
import { getUserInitials, isHeadSalesAccount, isCeoAccount } from '../app/role-routing.js';
import RoleDashboardLayout from './RoleDashboardLayout.jsx';

function SalesLayout() {
  const { session } = useAppContext() || {};
  const user = session?.user;
  const isHeadSales = isHeadSalesAccount(user);
  const isCeo = isCeoAccount(user);

  const navLinks = [
    { to: '/internal/sales', label: 'Tổng quan kinh doanh', icon: '▦' },

    // Nhóm Quản trị & Phê duyệt (cho CEO hoặc Trưởng phòng Sales)
    ...(isHeadSales || isCeo
      ? [
          {
            id: 'sales-admin',
            icon: isCeo ? '⚖️' : '👑',
            label: isCeo ? 'Ban Giám đốc & Phê duyệt' : 'Quản trị & Phê duyệt',
            children: [
              ...(isCeo ? [{ to: '/internal/sales/contracts', label: 'Duyệt & Ký số Hợp đồng (CEO)' }] : []),
              { to: '/internal/sales/quotation-approvals', label: 'Duyệt báo giá (HeadSales)' },
              { to: '/internal/sales/customer-assignments', label: 'Phân công khách cho Sales' },
            ],
          },
        ]
      : []),

    // Nhóm CRM & Lịch định kỳ
    {
      id: 'sales-crm',
      icon: '⏰',
      label: 'CRM & Định kỳ',
      children: [
        { to: '/internal/sales/crm-schedules', label: 'Lịch định kỳ & Hạn kiểm định' },
      ],
    },

    // Nhóm Khách hàng & Thiết bị
    {
      id: 'sales-customers',
      icon: '👥',
      label: 'Khách hàng & Thiết bị',
      children: [
        { to: '/internal/sales/customers', label: 'Khách hàng' },
        { to: '/internal/sales/devices', label: 'Thiết bị & Sở hữu' },
      ],
    },

    // Nhóm Yêu cầu & Dịch vụ
    {
      id: 'sales-requests',
      icon: '📋',
      label: 'Yêu cầu & Dịch vụ',
      children: [
        { to: '/internal/sales/service-requests', label: 'Đơn dịch vụ' },
        { to: '/internal/sales/service-requests/new', label: 'Tạo yêu cầu dịch vụ' },
        { to: '/internal/sales/work-orders', label: 'Lệnh thực hiện (Work Orders)' },
      ],
    },

    {
      id: 'sales-commercial',
      icon: '📑',
      label: 'Báo giá & Hợp đồng',
      children: [
        { to: '/internal/sales/quotations', label: 'Lập báo giá (Quotations)' },
        { to: '/internal/sales/contracts', label: 'Hợp đồng' },
      ],
    },
  ];

  return (
    <RoleDashboardLayout
      initials={getUserInitials(user, isCeo ? 'LĐL' : isHeadSales ? 'HS' : 'SL')}
      links={navLinks}
      name={user?.full_name || (isCeo ? 'Lê Đắc Luật' : isHeadSales ? 'Lê Hoàng Bách' : 'Nguyễn Văn An')}
      profilePath="/internal/sales/profile"
      role={isCeo ? 'Tổng Giám đốc · CEO' : isHeadSales ? 'Trưởng phòng KD · HeadSales' : 'Nhân viên KD · Sales'}
    />
  );
}

export default SalesLayout;
