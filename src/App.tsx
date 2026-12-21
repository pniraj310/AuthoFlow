import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthFlowProvider, useAuthFlow } from './context/AuthFlowContext';
import { ThemeProvider } from './context/ThemeContext';
import { Navbar } from './components/common/Navbar';
import { Sidebar } from './components/common/Sidebar';
import { MobileBottomBar } from './components/common/MobileBottomBar';
import { Footer } from './components/common/Footer';
import { shouldShowFooter } from './config/layoutConfig';
import { AuthFlowLogo } from './components/common/Logo';
import { WelcomeBanner } from './components/common/WelcomeBanner';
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
import { GoogleIntegrationsPage } from './pages/admin/GoogleIntegrationsPage';
import { AdminEmailNotificationsPage } from './pages/admin/AdminEmailNotificationsPage';
import { ProfilePage } from './pages/profile/ProfilePage';
import { DocumentsPage } from './pages/documents/DocumentsPage';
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
import { HelpCenterPage } from './pages/info/HelpCenterPage';
import { UserGuidePage } from './pages/info/UserGuidePage';
import { FaqPage } from './pages/info/FaqPage';
import { ContactSupportPage } from './pages/info/ContactSupportPage';
import { AboutPage } from './pages/info/AboutPage';
import { PrivacyPolicyPage } from './pages/info/PrivacyPolicyPage';
import { TermsPage } from './pages/info/TermsPage';
import { SecurityInfoPage } from './pages/info/SecurityInfoPage';
import { NotFoundPage } from './pages/info/NotFoundPage';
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

const SIDEBAR_PREF_KEY = 'authflow_sidebar_open';

function readDesktopSidebarPref(): boolean {
  try {
    const val = localStorage.getItem(SIDEBAR_PREF_KEY);
    if (val === '0' || val === 'false') return false;
    if (val === '1' || val === 'true') return true;
  } catch {
    // Ignore storage errors
  }
  return true;
}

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
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState<boolean>(() => readDesktopSidebarPref());
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname]);

  const handleToggleSidebar = () => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setIsDesktopSidebarOpen(prev => {
        const next = !prev;
        try {
          localStorage.setItem(SIDEBAR_PREF_KEY, next ? '1' : '0');
        } catch {
          // Ignore storage errors
        }
        // Trigger chart/layout reflow after slide transition completes
        window.setTimeout(() => {
          window.dispatchEvent(new Event('resize'));
        }, 280);
        return next;
      });
    } else {
      setIsMobileMenuOpen(prev => !prev);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans selection:bg-teal-100 selection:text-teal-900 overflow-x-clip">
      <Navbar
        onToggleSidebar={handleToggleSidebar}
        isSidebarOpen={isDesktopSidebarOpen}
        isMobileMenuOpen={isMobileMenuOpen}
      />

      {/* Middle workspace row: sidebar stays sticky below header and stops at Footer's top edge */}
      <div className="flex-1 flex pt-16 min-w-0 w-full relative">
        <Sidebar
          onOpenCreateModal={() => setIsCreateModalOpen(true)}
          isDesktopOpen={isDesktopSidebarOpen}
          isOpenMobile={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
        />

        <main className="flex-1 w-full max-w-none px-3 sm:px-5 lg:px-6 xl:px-8 py-4 sm:py-6 min-w-0">
          <WelcomeBanner />
          <div key={location.pathname} className="animate-page-enter min-w-0 w-full">
            {children}
          </div>
        </main>
      </div>

      {/* Section 15.9: Full-width dark navy Footer renders ONLY on routes enabled in layoutConfig */}
      {shouldShowFooter(location.pathname) && <Footer />}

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

const PublicInfoShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans selection:bg-teal-100 selection:text-teal-900 overflow-x-clip">
      <header className="fixed top-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        <Link
          to="/login"
          className="inline-flex items-center rounded focus-visible:outline-2 focus-visible:outline-teal-500"
        >
          <AuthFlowLogo size="sm" showWordmark={true} />
        </Link>

        <nav className="hidden md:flex items-center gap-5 text-xs font-semibold text-slate-600">
          <Link to="/help" className="hover:text-teal-700 transition-colors">
            Help Center
          </Link>
          <Link to="/user-guide" className="hover:text-teal-700 transition-colors">
            User Guide
          </Link>
          <Link to="/faq" className="hover:text-teal-700 transition-colors">
            FAQ
          </Link>
          <Link to="/contact" className="hover:text-teal-700 transition-colors">
            Contact Support
          </Link>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            to="/login"
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            Sign In
          </Link>
          <Link
            to="/register"
            className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors"
          >
            Register
          </Link>
        </div>
      </header>

      <main className="flex-1 pt-22 px-4 sm:px-6 lg:px-8 w-full min-w-0">
        <div key={location.pathname} className="animate-page-enter min-w-0 w-full">
          {children}
        </div>
      </main>

      {shouldShowFooter(location.pathname) && <Footer />}
    </div>
  );
};

interface PublicOrAppRouteProps {
  children: React.ReactNode;
  isCreateModalOpen: boolean;
  setIsCreateModalOpen: (open: boolean) => void;
  isRulesModalOpen: boolean;
  setIsRulesModalOpen: (open: boolean) => void;
}

const PublicOrAppRoute: React.FC<PublicOrAppRouteProps> = ({
  children,
  isCreateModalOpen,
  setIsCreateModalOpen,
  isRulesModalOpen,
  setIsRulesModalOpen
}) => {
  const { isAuthenticated, authInitializing } = useAuthFlow();

  if (authInitializing) {
    return <SessionLoadingScreen />;
  }

  if (isAuthenticated) {
    return (
      <AppShell
        isCreateModalOpen={isCreateModalOpen}
        setIsCreateModalOpen={setIsCreateModalOpen}
        isRulesModalOpen={isRulesModalOpen}
        setIsRulesModalOpen={setIsRulesModalOpen}
      >
        {children}
      </AppShell>
    );
  }

  return <PublicInfoShell>{children}</PublicInfoShell>;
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
        path="/documents"
        element={
          <ProtectedRoute {...shellProps}>
            <DocumentsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute {...shellProps}>
            <ProfilePage />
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
        path="/admin/integrations"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']} {...shellProps}>
            <GoogleIntegrationsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/emails"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']} {...shellProps}>
            <AdminEmailNotificationsPage />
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

      {/* Public & Authenticated Resource, Company, and Legal Routes */}
      <Route
        path="/help"
        element={
          <PublicOrAppRoute {...shellProps}>
            <HelpCenterPage />
          </PublicOrAppRoute>
        }
      />
      <Route
        path="/user-guide"
        element={
          <PublicOrAppRoute {...shellProps}>
            <UserGuidePage />
          </PublicOrAppRoute>
        }
      />
      <Route
        path="/faq"
        element={
          <PublicOrAppRoute {...shellProps}>
            <FaqPage />
          </PublicOrAppRoute>
        }
      />
      <Route
        path="/contact"
        element={
          <PublicOrAppRoute {...shellProps}>
            <ContactSupportPage />
          </PublicOrAppRoute>
        }
      />
      <Route
        path="/about"
        element={
          <PublicOrAppRoute {...shellProps}>
            <AboutPage />
          </PublicOrAppRoute>
        }
      />
      <Route
        path="/privacy-policy"
        element={
          <PublicOrAppRoute {...shellProps}>
            <PrivacyPolicyPage />
          </PublicOrAppRoute>
        }
      />
      <Route
        path="/terms"
        element={
          <PublicOrAppRoute {...shellProps}>
            <TermsPage />
          </PublicOrAppRoute>
        }
      />
      <Route
        path="/security"
        element={
          <PublicOrAppRoute {...shellProps}>
            <SecurityInfoPage />
          </PublicOrAppRoute>
        }
      />

      {/* Root & Catch-All */}
      <Route path="/" element={<RootRedirect />} />
      <Route
        path="*"
        element={
          <PublicOrAppRoute {...shellProps}>
            <NotFoundPage />
          </PublicOrAppRoute>
        }
      />
    </Routes>
  );
};

export function App() {
  return (
    <AuthFlowProvider>
      <ThemeProvider>
        <AppRoutes />
      </ThemeProvider>
    </AuthFlowProvider>
  );
}

export default App;
