import React, { useState } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthFlowProvider, useAuthFlow } from './context/AuthFlowContext';
import { Navbar } from './components/common/Navbar';
import { Sidebar } from './components/common/Sidebar';
import { MobileBottomBar } from './components/common/MobileBottomBar';
import { PatientDashboard } from './pages/patient/PatientDashboard';
import { DoctorDashboard } from './pages/doctor/DoctorDashboard';
import { HospitalDashboard } from './pages/hospital/HospitalDashboard';
import { SmartQueueView } from './pages/reviewer/SmartQueueView';
import { AuthorizationReviewDetail } from './pages/reviewer/AuthorizationReviewDetail';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AuditLogsView } from './pages/admin/AuditLogsView';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { AdminRolesPage } from './pages/admin/AdminRolesPage';
import { AdminPermissionsPage } from './pages/admin/AdminPermissionsPage';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage';
import { DatabaseSchemaPage } from './pages/admin/DatabaseSchemaPage';
import { CreateAuthorizationModal } from './pages/doctor/CreateAuthorizationModal';
import { QueueSettingsModal } from './pages/admin/QueueSettingsModal';
import { LoginPage } from './pages/auth/LoginPage';
import { OtpLoginPage } from './pages/auth/OtpLoginPage';
import { PatientRegisterPage } from './pages/auth/PatientRegisterPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { ChangePasswordPage } from './pages/auth/ChangePasswordPage';
import { AccessDeniedPage } from './pages/auth/AccessDeniedPage';
import { DashboardLayout } from './components/dashboard/DashboardLayout';
import { UserRole } from './types';
import { ROLE_DASHBOARD_ROUTES } from './services/authService';

const SessionLoadingScreen: React.FC = () => (
  <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-xs text-slate-600">
    <div className="w-8 h-8 border-2 border-teal-600/30 border-t-teal-600 rounded-full animate-spin" />
    <span className="font-medium">Verifying authenticated session...</span>
  </div>
);

const PublicOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, authInitializing, currentRole } = useAuthFlow();

  if (authInitializing) {
    return <SessionLoadingScreen />;
  }

  if (isAuthenticated) {
    const target = ROLE_DASHBOARD_ROUTES[currentRole] || '/patient/dashboard';
    return <Navigate to={target} replace />;
  }

  return <>{children}</>;
};

const AppShell: React.FC<{
  children: React.ReactNode;
  isCreateModalOpen: boolean;
  setIsCreateModalOpen: (open: boolean) => void;
  isRulesModalOpen: boolean;
  setIsRulesModalOpen: (open: boolean) => void;
}> = ({
  children,
  isCreateModalOpen,
  setIsCreateModalOpen,
  isRulesModalOpen,
  setIsRulesModalOpen
}) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans selection:bg-teal-100 selection:text-teal-900">
      <Navbar
        onToggleMobileMenu={() => setIsMobileMenuOpen(prev => !prev)}
        isMobileMenuOpen={isMobileMenuOpen}
      />

      <div className="flex-1 flex overflow-hidden">
        <Sidebar
          onOpenCreateModal={() => setIsCreateModalOpen(true)}
          isOpenMobile={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
        />

        <main className="flex-1 p-3 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-7xl mx-auto w-full overflow-y-auto">
          {children}
        </main>
      </div>

      <MobileBottomBar
        onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
        onOpenCreateModal={() => setIsCreateModalOpen(true)}
      />

      <CreateAuthorizationModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
      />

      <QueueSettingsModal
        isOpen={isRulesModalOpen}
        onClose={() => setIsRulesModalOpen(false)}
      />
    </div>
  );
};

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
  children: React.ReactNode;
  isCreateModalOpen: boolean;
  setIsCreateModalOpen: (open: boolean) => void;
  isRulesModalOpen: boolean;
  setIsRulesModalOpen: (open: boolean) => void;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  allowedRoles,
  children,
  isCreateModalOpen,
  setIsCreateModalOpen,
  isRulesModalOpen,
  setIsRulesModalOpen
}) => {
  const { isAuthenticated, authInitializing, currentRole } = useAuthFlow();
  const location = useLocation();

  if (authInitializing) {
    return <SessionLoadingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  const content =
    allowedRoles && !allowedRoles.includes(currentRole) ? (
      <AccessDeniedPage attemptedRole={allowedRoles[0]} />
    ) : (
      children
    );

  return (
    <AppShell
      isCreateModalOpen={isCreateModalOpen}
      setIsCreateModalOpen={setIsCreateModalOpen}
      isRulesModalOpen={isRulesModalOpen}
      setIsRulesModalOpen={setIsRulesModalOpen}
    >
      {content}
    </AppShell>
  );
};

const RootRedirect: React.FC = () => {
  const { isAuthenticated, authInitializing, currentRole } = useAuthFlow();

  if (authInitializing) {
    return <SessionLoadingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={ROLE_DASHBOARD_ROUTES[currentRole] || '/patient/dashboard'} replace />;
};

const AppRoutes: React.FC = () => {
  const { setSelectedAuthId } = useAuthFlow();
  const navigate = useNavigate();

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);

  const handleSelectAuthorization = (id: string) => {
    setSelectedAuthId(id);
    navigate('/authorizations');
  };

  const shellProps = {
    isCreateModalOpen,
    setIsCreateModalOpen,
    isRulesModalOpen,
    setIsRulesModalOpen
  };

  return (
    <Routes>
      {/* Public Authentication Routes */}
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/otp-login"
        element={
          <PublicOnlyRoute>
            <OtpLoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicOnlyRoute>
            <PatientRegisterPage />
          </PublicOnlyRoute>
        }
      />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route
        path="/forgot-password"
        element={
          <PublicOnlyRoute>
            <ForgotPasswordPage />
          </PublicOnlyRoute>
        }
      />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route
        path="/change-password"
        element={
          <ProtectedRoute {...shellProps}>
            <ChangePasswordPage />
          </ProtectedRoute>
        }
      />

      {/* Role-Specific Dashboards */}
      <Route
        path="/patient/dashboard"
        element={
          <ProtectedRoute allowedRoles={['PATIENT', 'ADMIN']} {...shellProps}>
            <DashboardLayout onSelectAuthorization={handleSelectAuthorization}>
              <PatientDashboard onSelectAuthorization={handleSelectAuthorization} />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/doctor/dashboard"
        element={
          <ProtectedRoute allowedRoles={['DOCTOR', 'ADMIN']} {...shellProps}>
            <DashboardLayout onSelectAuthorization={handleSelectAuthorization}>
              <DoctorDashboard
                onOpenCreateModal={() => setIsCreateModalOpen(true)}
                onSelectAuthorization={handleSelectAuthorization}
              />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/hospital/dashboard"
        element={
          <ProtectedRoute allowedRoles={['HOSPITAL_STAFF', 'ADMIN']} {...shellProps}>
            <DashboardLayout onSelectAuthorization={handleSelectAuthorization}>
              <HospitalDashboard onSelectAuthorization={handleSelectAuthorization} />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/reviewer/dashboard"
        element={
          <ProtectedRoute allowedRoles={['INSURANCE_REVIEWER', 'ADMIN']} {...shellProps}>
            <DashboardLayout onSelectAuthorization={handleSelectAuthorization}>
              <SmartQueueView
                onSelectAuthorization={handleSelectAuthorization}
                onOpenRulesModal={() => setIsRulesModalOpen(true)}
              />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/dashboard"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']} {...shellProps}>
            <DashboardLayout onSelectAuthorization={handleSelectAuthorization}>
              <AdminDashboard />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />

      {/* Shared & Clinical Operational Routes */}
      <Route
        path="/authorizations"
        element={
          <ProtectedRoute {...shellProps}>
            <AuthorizationReviewDetail />
          </ProtectedRoute>
        }
      />
      <Route
        path="/queue"
        element={
          <ProtectedRoute allowedRoles={['HOSPITAL_STAFF', 'INSURANCE_REVIEWER', 'ADMIN']} {...shellProps}>
            <SmartQueueView
              onSelectAuthorization={handleSelectAuthorization}
              onOpenRulesModal={() => setIsRulesModalOpen(true)}
            />
          </ProtectedRoute>
        }
      />
      <Route
        path="/appointments"
        element={
          <ProtectedRoute allowedRoles={['HOSPITAL_STAFF', 'ADMIN']} {...shellProps}>
            <HospitalDashboard onSelectAuthorization={handleSelectAuthorization} />
          </ProtectedRoute>
        }
      />

      {/* Admin RBAC & Governance Routes */}
      <Route
        path="/admin/users"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']} {...shellProps}>
            <AdminUsersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/roles"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']} {...shellProps}>
            <AdminRolesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/permissions"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']} {...shellProps}>
            <AdminPermissionsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/audit"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']} {...shellProps}>
            <AuditLogsView />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/settings"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']} {...shellProps}>
            <AdminSettingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/schema"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']} {...shellProps}>
            <DatabaseSchemaPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/access-denied"
        element={
          <ProtectedRoute {...shellProps}>
            <AccessDeniedPage />
          </ProtectedRoute>
        }
      />

      {/* Root & Catch-All */}
      <Route path="/" element={<RootRedirect />} />
      <Route path="*" element={<RootRedirect />} />
    </Routes>
  );
};

export function App() {
  return (
    <AuthFlowProvider>
      <AppRoutes />
    </AuthFlowProvider>
  );
}

export default App;
