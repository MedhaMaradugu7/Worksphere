import { createBrowserRouter, Navigate, Outlet } from "react-router-dom";
import AppShell from "../layouts/AppShell";
import ProtectedRoute from "../features/auth/components/ProtectedRoute";
import RequireOrganization from "../features/auth/components/RequireOrganization";
import LandingPage from "../pages/LandingPage";
import LoginPage from "../pages/LoginPage";
import RegisterPage from "../pages/RegisterPage";
import ForgotPasswordPage from "../pages/ForgotPasswordPage";
import ResetPasswordPage from "../pages/ResetPasswordPage";
import VerifyEmailPage from "../pages/VerifyEmailPage";
import AccountSecurityPage from "../pages/AccountSecurityPage";
import DashboardPage from "../pages/DashboardPage";
import ProjectListPage from "../pages/ProjectListPage";
import ProjectDetailPage from "../pages/ProjectDetailPage";
import MyTasksPage from "../pages/MyTasksPage";
import LeaveManagementPage from "../pages/LeaveManagementPage";
import WorkforceCoordinationPage from "../pages/WorkforceCoordinationPage";
import NotificationsPage from "../pages/NotificationsPage";
import AuditLogsPage from "../pages/AuditLogsPage";
import OrganizationOnboardingPage from "../pages/OrganizationOnboardingPage";
import CreateOrganizationPage from "../pages/CreateOrganizationPage";
import SelectOrganizationPage from "../pages/SelectOrganizationPage";
import OrganizationSettingsPage from "../pages/OrganizationSettingsPage";
import OrganizationMembersPage from "../pages/OrganizationMembersPage";
import InvitationManagementPage from "../pages/InvitationManagementPage";
import AcceptInvitationPage from "../pages/AcceptInvitationPage";
import EmployeeDirectoryPage from "../pages/EmployeeDirectoryPage";
import EmployeeDetailsPage from "../pages/EmployeeDetailsPage";
import DepartmentManagementPage from "../pages/DepartmentManagementPage";
import DepartmentDetailsPage from "../pages/DepartmentDetailsPage";
import MyProfilePage from "../pages/MyProfilePage";

export const router = createBrowserRouter([
  { path: "/", element: <LandingPage /> },
  { path: "/login", element: <LoginPage /> },
  { path: "/register", element: <RegisterPage /> },
  { path: "/forgot-password", element: <ForgotPasswordPage /> },
  { path: "/reset-password", element: <ResetPasswordPage /> },
  { path: "/verify-email", element: <VerifyEmailPage /> },

  // Invitation acceptance is reachable signed-out (preview) and
  // signed-in (accept); the page itself explains both states.
  { path: "/invitations/accept", element: <AcceptInvitationPage /> },

  // Authenticated but organization-less area.
  {
    element: (
      <ProtectedRoute>
        <OutletlessShell />
      </ProtectedRoute>
    ),
    children: [
      { path: "/onboarding", element: <OrganizationOnboardingPage /> },
      { path: "/organizations/new", element: <CreateOrganizationPage /> },
      { path: "/organizations/select", element: <SelectOrganizationPage /> },
    ],
  },

  // Authenticated + belongs to an organization.
  {
    element: (
      <ProtectedRoute>
        <RequireOrganization>
          <AppShell />
        </RequireOrganization>
      </ProtectedRoute>
    ),
    children: [
      { path: "/dashboard", element: <DashboardPage /> },
      { path: "/projects", element: <ProjectListPage /> },
      { path: "/projects/:id", element: <ProjectDetailPage /> },
      { path: "/my-tasks", element: <MyTasksPage /> },
      { path: "/leaves", element: <LeaveManagementPage /> },
      { path: "/coordination", element: <WorkforceCoordinationPage /> },
      { path: "/notifications", element: <NotificationsPage /> },
      { path: "/audit-logs", element: <AuditLogsPage /> },
      { path: "/employees", element: <EmployeeDirectoryPage /> },
      { path: "/employees/:id", element: <EmployeeDetailsPage /> },
      { path: "/departments", element: <DepartmentManagementPage /> },
      { path: "/departments/:id", element: <DepartmentDetailsPage /> },
      { path: "/my-profile", element: <MyProfilePage /> },
      { path: "/security", element: <AccountSecurityPage /> },
      { path: "/organization/settings", element: <OrganizationSettingsPage /> },
      { path: "/organization/members", element: <OrganizationMembersPage /> },
      { path: "/organization/invitations", element: <InvitationManagementPage /> },
    ],
  },

  { path: "*", element: <Navigate to="/dashboard" replace /> },
]);

// Minimal shell for onboarding screens (no sidebar/org context yet).
function OutletlessShell() {
  return (
    <div style={{ minHeight: "100vh", background: "var(--ws-bg)" }}>
      <Outlet />
    </div>
  );
}
