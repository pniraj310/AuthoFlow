import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { AuthFlowLogo } from './Logo';
import { NotificationDropdown } from './NotificationDropdown';
import { UserAvatar } from './UserAvatar';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { useTheme } from '../../context/ThemeContext';
import { ROLE_DASHBOARD_ROUTES } from '../../services/authService';
import { Shield, UserCheck, Stethoscope, Building2, FileCheck, LogOut, Sun, Moon, Monitor } from 'lucide-react';
import { UserRole } from '../../types';

interface NavbarProps {
  onToggleSidebar: () => void;
  isSidebarOpen: boolean;
  isMobileMenuOpen: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  onToggleSidebar,
  isSidebarOpen,
  isMobileMenuOpen
}) => {
  const { currentRole, currentUser, logout } = useAuthFlow();
  const { theme, resolvedTheme, cycleTheme } = useTheme();
  const navigate = useNavigate();

  const roleConfig: Record<UserRole, { label: string; icon: React.ReactNode; color: string }> = {
    PATIENT: { label: 'Patient', icon: <UserCheck className="w-3.5 h-3.5" />, color: 'text-sky-700 bg-sky-50 border-sky-200' },
    DOCTOR: { label: 'Doctor', icon: <Stethoscope className="w-3.5 h-3.5" />, color: 'text-teal-700 bg-teal-50 border-teal-200' },
    HOSPITAL_STAFF: { label: 'Hospital Staff', icon: <Building2 className="w-3.5 h-3.5" />, color: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
    INSURANCE_REVIEWER: { label: 'Insurance Reviewer', icon: <FileCheck className="w-3.5 h-3.5" />, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    ADMIN: { label: 'Administrator', icon: <Shield className="w-3.5 h-3.5" />, color: 'text-purple-700 bg-purple-50 border-purple-200' }
  };

  const dashboardRoute = ROLE_DASHBOARD_ROUTES[currentRole] || '/patient/dashboard';
  const activeBadge = roleConfig[currentRole];

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `transition-colors pb-0.5 whitespace-nowrap ${
      isActive ? 'text-teal-700 border-b-2 border-teal-600 font-semibold' : 'hover:text-slate-900'
    }`;

  return (
    <header className="fixed top-0 left-0 right-0 h-16 px-3 sm:px-5 bg-white border-b border-slate-200 flex items-center justify-between gap-2 z-40 shadow-2xs transition-colors duration-200">
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Always-visible animated three-line hamburger button */}
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={isMobileMenuOpen || isSidebarOpen ? 'Toggle navigation sidebar' : 'Open navigation sidebar'}
          aria-expanded={isMobileMenuOpen || isSidebarOpen}
          title="Toggle Sidebar Menu"
          className="group inline-flex flex-col items-center justify-center w-10 h-10 -ml-1 rounded-lg text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-teal-500"
        >
          <span className="sr-only">Toggle navigation menu</span>
          <span className="relative flex flex-col justify-between w-5 h-3.5" aria-hidden="true">
            <span
              className={`block h-0.5 w-full rounded-full bg-current transition-transform duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] origin-center ${
                isMobileMenuOpen
                  ? 'translate-y-[6px] rotate-45'
                  : isSidebarOpen
                  ? 'lg:w-3.5'
                  : ''
              }`}
            />
            <span
              className={`block h-0.5 w-full rounded-full bg-current transition-all duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isMobileMenuOpen ? 'opacity-0 scale-x-0' : 'opacity-100'
              }`}
            />
            <span
              className={`block h-0.5 w-full rounded-full bg-current transition-transform duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] origin-center ${
                isMobileMenuOpen
                  ? '-translate-y-[6px] -rotate-45'
                  : isSidebarOpen
                  ? 'lg:w-4'
                  : ''
              }`}
            />
          </span>
        </button>

        <NavLink
          to={dashboardRoute}
          className="outline-none focus-visible:ring-2 focus-visible:ring-teal-500 rounded-lg shrink-0"
        >
          <AuthFlowLogo
            size="sm"
            showWordmark={true}
            theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
          />
        </NavLink>
      </div>

      <nav
        aria-label="Primary Navigation"
        className="hidden xl:flex items-center gap-5 text-sm font-medium text-slate-600 min-w-0"
      >
        <NavLink to={dashboardRoute} className={navLinkClass}>
          Dashboard
        </NavLink>
        <NavLink to="/authorizations" className={navLinkClass}>
          Authorizations
        </NavLink>
        <NavLink to="/documents" className={navLinkClass}>
          Documents
        </NavLink>
        {['HOSPITAL_STAFF', 'INSURANCE_REVIEWER', 'ADMIN'].includes(currentRole) && (
          <NavLink to="/queue" className={navLinkClass}>
            Smart Queue
          </NavLink>
        )}
        {currentRole === 'ADMIN' && (
          <>
            <NavLink to="/admin/users" className={navLinkClass}>
              User Management
            </NavLink>
            <NavLink to="/admin/roles" className={navLinkClass}>
              Roles &amp; Access
            </NavLink>
          </>
        )}
      </nav>

      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <div
          className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${activeBadge.color}`}
          title="Verified Backend Role"
        >
          {activeBadge.icon}
          <span>{activeBadge.label}</span>
        </div>

        <button
          type="button"
          onClick={() => void cycleTheme()}
          title={`Theme: ${theme === 'system' ? 'System default' : theme === 'dark' ? 'Dark' : 'Light'} (click to switch)`}
          aria-label="Switch color theme"
          className="inline-flex items-center justify-center p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200 cursor-pointer"
        >
          {theme === 'light' ? (
            <Sun className="w-4 h-4 text-amber-500" />
          ) : theme === 'dark' ? (
            <Moon className="w-4 h-4 text-teal-400" />
          ) : (
            <Monitor className="w-4 h-4 text-slate-500" />
          )}
        </button>

        <NotificationDropdown />

        <div className="flex items-center gap-2 pl-1.5 sm:pl-2 border-l border-slate-200">
          <NavLink
            to="/profile"
            className="flex items-center gap-2 rounded-lg p-1 hover:bg-slate-100 transition-colors"
            title="Manage My Profile"
          >
            <UserAvatar
              avatarUrl={currentUser?.avatarUrl}
              firstName={currentUser?.firstName}
              lastName={currentUser?.lastName}
              alt={currentUser ? `${currentUser.firstName} ${currentUser.lastName}` : 'User profile'}
              className="w-8 h-8 rounded-full bg-slate-900 text-white border border-slate-200 flex items-center justify-center text-xs font-semibold font-mono shadow-xs overflow-hidden shrink-0"
            />
            <div className="hidden 2xl:block text-left leading-tight">
              <div className="text-xs font-semibold text-slate-900 truncate max-w-[140px]">
                {currentUser?.firstName} {currentUser?.lastName}
              </div>
              <div className="text-[10px] text-slate-500 truncate max-w-[140px]">{currentUser?.email}</div>
            </div>
          </NavLink>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 rounded-lg transition-colors cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
};
