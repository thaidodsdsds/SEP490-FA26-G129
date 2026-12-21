import { Navigate, RouterProvider, createBrowserRouter } from 'react-router-dom';
import PublicLayout from '../layouts/PublicLayout.jsx';
import CustomerLayout from '../layouts/CustomerLayout.jsx';
import AccountantLayout from '../layouts/AccountantLayout.jsx';
import AdminLayout from '../layouts/AdminLayout.jsx';
import HeadOfTechLayout from '../layouts/HeadOfTechLayout.jsx';
import TechnicianLayout from '../layouts/TechnicianLayout.jsx';
import CustomerDashboardPage from '../features/dashboards/customer/CustomerDashboardPage.jsx';
import CustomerServiceRequestCreatePage from '../features/customer/service-requests/CustomerServiceRequestCreatePage.jsx';
import CustomerServiceRequestListPage from '../features/customer/service-requests/CustomerServiceRequestListPage.jsx';
import CustomerServiceRequestDetailPage from '../features/customer/service-requests/CustomerServiceRequestDetailPage.jsx';
import CustomerCertificatesPage from '../features/customer/records/CustomerCertificatesPage.jsx';
import CustomerSealsPage from '../features/customer/records/CustomerSealsPage.jsx';
import AccountantDashboardPage from '../features/dashboards/accountant/AccountantDashboardPage.jsx';
import AdminDashboardPage from '../features/dashboards/admin/AdminDashboardPage.jsx';
import AccountsPage from '../features/dashboards/admin/AccountsPage.jsx';
import RolesPage from '../features/dashboards/admin/RolesPage.jsx';
import SalesDashboardPage from '../features/dashboards/sales/SalesDashboardPage.jsx';
import SalesCustomerListPage from '../features/sales/customers/SalesCustomerListPage.jsx';
import SalesCustomerDetailPage from '../features/sales/customers/SalesCustomerDetailPage.jsx';
import HeadSalesCustomerAssignmentPage from '../features/sales/customers/HeadSalesCustomerAssignmentPage.jsx';
import ServiceRequestCreatePage from '../features/sales/service-requests/ServiceRequestCreatePage.jsx';
import QuotationCreatePage from '../features/sales/quotations/QuotationCreatePage.jsx';
import QuotationListPage from '../features/sales/quotations/QuotationListPage.jsx';
import QuotationDetailPage from '../features/sales/quotations/QuotationDetailPage.jsx';
import HeadSalesQuotationApprovalPage from '../features/sales/quotations/HeadSalesQuotationApprovalPage.jsx';
import ContractListPage from '../features/contracts/ContractListPage.jsx';
import ContractFormPage from '../features/contracts/ContractFormPage.jsx';
import ContractDetailPage from '../features/contracts/ContractDetailPage.jsx';
import SalesWorkOrderListPage from '../features/sales/work-orders/SalesWorkOrderListPage.jsx';
import CrmPeriodicSchedulesPage from '../features/sales/crm/CrmPeriodicSchedulesPage.jsx';
import WarehouseDashboardPage from '../features/dashboards/warehouse/WarehouseDashboardPage.jsx';
import SalesLayout from '../layouts/SalesLayout.jsx';
import WarehouseLayout from '../layouts/WarehouseLayout.jsx';
import HeadOfTechPage from '../features/operations/HeadOfTechPage.jsx';

import ReviewerWorkspaceProvider from '../features/reviewer/ReviewerWorkspaceProvider.jsx';
import ReviewerDashboardPage from '../features/reviewer/pages/dashboard/ReviewerDashboardPage.jsx';
import TechnicalAppraisalPage from '../features/reviewer/features/appraisals/TechnicalAppraisalPage.jsx';
import WorkOrdersPage from '../features/reviewer/features/work-orders/WorkOrdersPage.jsx';
import AssignmentsPage from '../features/reviewer/features/assignments/AssignmentsPage.jsx';
import ServiceTypesPage from '../features/reviewer/features/service-types/ServiceTypesPage.jsx';
import ProceduresPage from '../features/reviewer/features/procedures/ProceduresPage.jsx';
import ProcedureHeaderPage from '../features/reviewer/features/procedures/ProcedureHeaderPage.jsx';
import ProcedureStepsPage from '../features/reviewer/features/procedures/ProcedureStepsPage.jsx';
import ProcedureParametersPage from '../features/reviewer/features/procedures/ProcedureParametersPage.jsx';
import ProcedurePreviewPage from '../features/reviewer/features/procedures/ProcedurePreviewPage.jsx';
import ProcedureDetailPage from '../features/reviewer/features/procedures/ProcedureDetailPage.jsx';
import StandardsPage from '../features/reviewer/features/standards/StandardsPage.jsx';
import ReviewQueuePage from '../features/reviewer/features/review-queue/ReviewQueuePage.jsx';
import DriftPage from '../features/reviewer/features/drift/DriftPage.jsx';
import CertificatesPage from '../features/reviewer/features/certificates/CertificatesPage.jsx';
import SealsPage from '../features/reviewer/features/seals/SealsPage.jsx';
import ChatPage from '../features/reviewer/features/chat/ChatPage.jsx';
import NotificationsPage from '../features/reviewer/features/notifications/NotificationsPage.jsx';
import WarehouseInboundPage from '../features/warehouse/WarehouseInboundPage.jsx';
import WarehouseOutboundPage from '../features/warehouse/WarehouseOutboundPage.jsx';
import WarehouseHistoryPage from '../features/warehouse/WarehouseHistoryPage.jsx';
import TechnicianPage from '../features/operations/TechnicianPage.jsx';
import { useAppContext } from './providers.jsx';
import { getRoleDashboardPath } from './role-routing.js';
import RoleDashboardGate from './RoleDashboardGate.jsx';
import ProtectedRoute from '../components/auth/ProtectedRoute.jsx';

// Auth pages
import { CustomerLoginPage } from '../features/auth/CustomerLoginPage.jsx';
import { StaffLoginPage } from '../features/auth/StaffLoginPage.jsx';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage.jsx';
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage.jsx';
import SealVerificationPage from '../features/public/SealVerificationPage.jsx';
import PublicQuotationPage from '../features/public/PublicQuotationPage.jsx';
import PublicContractSignPage from '../features/public/PublicContractSignPage.jsx';
import PublicCertificatePage from '../features/public/PublicCertificatePage.jsx';
import ProfilePage from '../features/profile/ProfilePage.jsx';
import DeviceListPage from '../features/devices/DeviceListPage.jsx';
import DeviceDetailPage from '../features/devices/DeviceDetailPage.jsx';
import MobileTechnicianApp from '../features/mobile-technician/MobileTechnicianApp.jsx';

const publicRoutes = [
  // Standalone auth pages — no wrapping layout, each manages its own shell
  { path: '/login', element: <CustomerLoginPage /> },
  { path: '/staff-login', element: <StaffLoginPage /> },
  { path: '/register', element: <Navigate to="/login" replace /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  // Standalone Mobile PWA routes for Technician Offline App
  { path: '/mobile/technician', element: <MobileTechnicianApp /> },
  { path: '/mobile', element: <Navigate to="/mobile/technician" replace /> },
  // Public Seal Verification — khớp URL QR được sinh trên tem/sticker
  { path: '/verify', element: <SealVerificationPage /> },
  { path: '/verify/:sealCode', element: <SealVerificationPage /> },
  // Khách hàng thao tác trực tiếp qua Email Link (Không cần đăng nhập)
  { path: '/public/quotations/:token', element: <PublicQuotationPage /> },
  { path: '/quotations/:token', element: <PublicQuotationPage /> },
  { path: '/public/contracts/:token', element: <PublicContractSignPage /> },
  { path: '/contracts/:token', element: <PublicContractSignPage /> },
  { path: '/public/certificates/:token', element: <PublicCertificatePage /> },
  { path: '/certificates/:token', element: <PublicCertificatePage /> },
  {
    path: '/',
    element: <PublicLayout />,
    children: [
      { index: true, element: <PublicLandingPage /> },
    ],
  },
];

const customerRoutes = [
  {
    path: '/internal/customer',
    element: (
      <ProtectedRoute allowedRoles={['customer']} portalType="customer">
        <CustomerLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: (
          <RoleDashboardGate dashboardPath="/internal/customer">
            <CustomerDashboardPage />
          </RoleDashboardGate>
        ),
      },
      { path: 'service-requests', element: <CustomerServiceRequestListPage role="customer" /> },
      { path: 'service-requests/:id', element: <CustomerServiceRequestDetailPage role="customer" /> },
      { path: 'devices', element: <DeviceListPage role="customer" basePath="/internal/customer/devices" /> },
      { path: 'devices/:id', element: <DeviceDetailPage role="customer" basePath="/internal/customer/devices" /> },
      { path: 'quotations/:id', element: <QuotationDetailPage role="customer" /> },
      { path: 'contracts', element: <ContractListPage basePath="/internal/customer/contracts" /> },
      { path: 'contracts/:id', element: <ContractDetailPage basePath="/internal/customer/contracts" /> },
      { path: 'certificates', element: <CustomerCertificatesPage /> },
      { path: 'seals', element: <CustomerSealsPage /> },
      { path: 'service-requests/new', element: <CustomerServiceRequestCreatePage /> },
      { path: 'profile', element: <ProfilePage /> },
    ],
  },
];

const accountantRoutes = [
  {
    path: '/internal/accountant',
    element: (
      <ProtectedRoute allowedRoles={['accountant', 'admin']} portalType="staff">
        <AccountantLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: (
          <RoleDashboardGate dashboardPath="/internal/accountant">
            <AccountantDashboardPage />
          </RoleDashboardGate>
        ),
      },
      { path: 'profile', element: <ProfilePage /> },
      { path: 'contracts', element: <ContractListPage basePath="/internal/accountant/contracts" /> },
      { path: 'contracts/:id', element: <ContractDetailPage basePath="/internal/accountant/contracts" /> },
    ],
  },
];

const adminRoutes = [
  {
    path: '/internal/admin',
    element: (
      <ProtectedRoute allowedRoles={['admin']} portalType="staff">
        <AdminLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: (
          <RoleDashboardGate dashboardPath="/internal/admin">
            <AdminDashboardPage />
          </RoleDashboardGate>
        ),
      },
      { path: 'accounts', element: <AccountsPage /> },
      { path: 'roles', element: <RolesPage /> },
      { path: 'service-types', element: <ServiceTypesPage /> },
      { path: 'procedures', element: <ProceduresPage /> },
      { path: 'procedures/new', element: <ProcedureHeaderPage /> },
      { path: 'procedures/:id', element: <ProcedureDetailPage /> },
      { path: 'procedures/:id/edit', element: <ProcedureHeaderPage /> },
      { path: 'procedures/:id/steps', element: <ProcedureStepsPage /> },
      { path: 'procedures/:id/parameters', element: <ProcedureParametersPage /> },
      { path: 'procedures/:id/preview', element: <ProcedurePreviewPage /> },
      { path: 'standards', element: <StandardsPage /> },
      { path: 'contracts', element: <ContractListPage basePath="/internal/admin/contracts" canCreate /> },
      { path: 'contracts/new', element: <ContractFormPage basePath="/internal/admin/contracts" /> },
      { path: 'contracts/:id', element: <ContractDetailPage basePath="/internal/admin/contracts" /> },
      { path: 'contracts/:id/edit', element: <ContractFormPage basePath="/internal/admin/contracts" /> },
      {
        element: (
          <RoleDashboardGate dashboardPath="/internal/admin">
            <ReviewerWorkspaceProvider />
          </RoleDashboardGate>
        ),
        children: [
          { path: 'certificates', element: <CertificatesPage /> },
          { path: 'seals', element: <SealsPage /> },
        ],
      },
      { path: 'profile', element: <ProfilePage /> },
    ],
  },
];

const salesRoutes = [
  {
    path: '/internal/sales',
    element: (
      <ProtectedRoute allowedRoles={['sales', 'headsales', 'admin', 'ceo']} portalType="staff">
        <SalesLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: (
          <RoleDashboardGate dashboardPath="/internal/sales">
            <SalesDashboardPage />
          </RoleDashboardGate>
        ),
      },
      {
        path: 'customer-assignments',
        element: (
          <ProtectedRoute allowedRoles={['headsales', 'admin', 'ceo']} portalType="staff">
            <HeadSalesCustomerAssignmentPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'quotation-approvals',
        element: (
          <ProtectedRoute allowedRoles={['headsales', 'admin', 'ceo']} portalType="staff">
            <HeadSalesQuotationApprovalPage />
          </ProtectedRoute>
        ),
      },
      { path: 'customers', element: <SalesCustomerListPage /> },
      { path: 'customers/:id', element: <SalesCustomerDetailPage /> },
      { path: 'devices', element: <DeviceListPage role="sales" basePath="/internal/sales/devices" /> },
      { path: 'devices/:id', element: <DeviceDetailPage role="sales" basePath="/internal/sales/devices" /> },
      { path: 'service-requests', element: <CustomerServiceRequestListPage role="sales" /> },
      { path: 'service-requests/new', element: <ServiceRequestCreatePage /> },
      { path: 'service-requests/:id', element: <CustomerServiceRequestDetailPage role="sales" /> },
      { path: 'quotations', element: <QuotationListPage /> },
      { path: 'quotations/new', element: <QuotationCreatePage /> },
      { path: 'quotations/:id', element: <QuotationDetailPage role="sales" /> },
      { path: 'contracts', element: <ContractListPage basePath="/internal/sales/contracts" canCreate /> },
      { path: 'contracts/new', element: <ContractFormPage basePath="/internal/sales/contracts" /> },
      { path: 'contracts/:id', element: <ContractDetailPage basePath="/internal/sales/contracts" /> },
      { path: 'contracts/:id/edit', element: <ContractFormPage basePath="/internal/sales/contracts" /> },
      { path: 'work-orders', element: <SalesWorkOrderListPage /> },
      { path: 'crm-schedules', element: <CrmPeriodicSchedulesPage /> },
      { path: 'profile', element: <ProfilePage /> },
    ],
  },
];

const warehouseRoutes = [
  {
    path: '/internal/warehouse',
    element: (
      <ProtectedRoute allowedRoles={['warehouse', 'warehousestaff', 'headofwarehouse', 'head of warehouse', 'headwarehouse', 'admin']} portalType="staff">
        <WarehouseLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: (
          <RoleDashboardGate dashboardPath="/internal/warehouse">
            <WarehouseDashboardPage />
          </RoleDashboardGate>
        ),
      },
      { path: 'devices', element: <DeviceListPage role="warehouse" basePath="/internal/warehouse/devices" /> },
      { path: 'devices/:id', element: <DeviceDetailPage role="warehouse" basePath="/internal/warehouse/devices" /> },
      { path: 'inbound', element: <WarehouseInboundPage /> },
      { path: 'outbound', element: <WarehouseOutboundPage /> },
      { path: 'transactions', element: <WarehouseHistoryPage /> },
      { path: 'chat', element: <ChatPage /> },
      { path: 'notifications', element: <NotificationsPage /> },
      { path: 'profile', element: <ProfilePage /> },
    ],
  },
];

const legacyRoutes = [
  { path: '/customer', element: <Navigate replace to="/internal/customer" /> },
];

const internalRoutes = [
  {
    path: '/internal',
    element: (
      <ProtectedRoute portalType="staff">
        <InternalDashboardLanding />
      </ProtectedRoute>
    ),
  },
  {
    path: '/internal/head-of-tech',
    element: (
      <ProtectedRoute allowedRoles={['reviewer', 'headtechnician', 'labmanager', 'headoftech', 'admin']} portalType="staff">
        <HeadOfTechLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        element: (
          <RoleDashboardGate
            allowedDashboardPaths={['/internal/head-of-tech', '/internal']}
            dashboardPath="/internal/head-of-tech"
          >
            <ReviewerWorkspaceProvider />
          </RoleDashboardGate>
        ),
        children: [
          { index: true, element: <ReviewerDashboardPage /> },
          { path: 'technical-appraisals', element: <TechnicalAppraisalPage /> },
          { path: 'work-orders', element: <WorkOrdersPage /> },
          { path: 'assignments', element: <AssignmentsPage /> },
          { path: 'crm-schedules', element: <CrmPeriodicSchedulesPage /> },
          { path: 'service-types', element: <ServiceTypesPage /> },
          { path: 'procedures', element: <ProceduresPage /> },
          { path: 'procedures/new', element: <ProcedureHeaderPage /> },
          { path: 'procedures/:id', element: <ProcedureDetailPage /> },
          { path: 'procedures/:id/edit', element: <ProcedureHeaderPage /> },
          { path: 'procedures/:id/steps', element: <ProcedureStepsPage /> },
          { path: 'procedures/:id/parameters', element: <ProcedureParametersPage /> },
          { path: 'procedures/:id/preview', element: <ProcedurePreviewPage /> },
          { path: 'standards', element: <StandardsPage /> },
          { path: 'review-queue', element: <ReviewQueuePage /> },
          { path: 'drift', element: <DriftPage /> },
          { path: 'certificates', element: <CertificatesPage /> },
          { path: 'seals', element: <SealsPage /> },
          { path: 'chat', element: <ChatPage /> },
          { path: 'notifications', element: <NotificationsPage /> },
        ],
      },
      { path: 'profile', element: <ProfilePage /> },
    ],
  },
  {
    path: '/internal/technician',
    element: (
      <ProtectedRoute allowedRoles={['technician', 'admin']} portalType="staff">
        <TechnicianLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: (
          <RoleDashboardGate dashboardPath="/internal/technician">
            <TechnicianPage />
          </RoleDashboardGate>
        ),
      },
      { path: 'profile', element: <ProfilePage /> },
    ],
  },
];

const router = createBrowserRouter([
  ...publicRoutes,
  ...legacyRoutes,
  ...customerRoutes,
  ...accountantRoutes,
  ...adminRoutes,
  ...salesRoutes,
  ...warehouseRoutes,
  ...internalRoutes,
  { path: '*', element: <Navigate to="/" replace /> },
]);

function PublicLandingPage() {
  const { session } = useAppContext();
  const destination = getRoleDashboardPath(session.user);
  // If logged in, go to dashboard; otherwise redirect to login page
  return destination ? <Navigate replace to={destination} /> : <Navigate replace to="/login" />;
}

function InternalDashboardLanding() {
  const { session } = useAppContext();
  const destination = getRoleDashboardPath(session.user);
  const dashboardPath = destination && destination !== '/internal' ? destination : '/login';
  return <Navigate replace to={dashboardPath} />;
}

function HomePage() {
  return (
    <section className="page-panel">
      <p className="eyebrow">NỀN TẢNG QUẢN LÝ HIỆU CHUẨN</p>
      <h1>ISOCAL</h1>
      <p>Quản lý các quy trình dịch vụ hiệu chuẩn trong một nơi.</p>
    </section>
  );
}

// LoginPage removed — replaced by CustomerLoginPage at /login route

export function AppRouter() {
  return <RouterProvider router={router} />;
}
