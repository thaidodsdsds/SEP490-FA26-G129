import RoleDashboardLayout from './RoleDashboardLayout.jsx';

const links = [
  { to: '/internal/admin', label: 'Tổng quan', icon: '▦' },
  {
    id: 'admin-users',
    icon: '👥',
    label: 'Người dùng & Quyền',
    children: [
      { to: '/internal/admin/accounts', label: 'Tài khoản' },
      { to: '/internal/admin/roles', label: 'Vai trò & quyền' },
    ],
  },

  {
    id: 'admin-system',
    icon: '⚙️',
    label: 'Hệ thống & Cấu hình',
    children: [
      { to: '/internal/admin/audit-log', label: 'Nhật ký hệ thống', soon: true },
      { to: '/internal/admin/settings', label: 'Cấu hình', soon: true },
    ],
  },
];

function AdminLayout() {
  return (
    <RoleDashboardLayout
      initials="AD"
      links={links}
      name="Quản trị"
      profilePath="/internal/admin/profile"
      role="Admin"
    />
  );
}

export default AdminLayout;
