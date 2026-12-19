import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { AuthFlowLogo } from './Logo';
import { NotificationDropdown } from './NotificationDropdown';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { ROLE_DASHBOARD_ROUTES } from '../../services/authService';
import { Shield, UserCheck, Stethoscope, Building2, FileCheck, Menu, X, LogOut } from 'lucide-react';
import { UserRole } from '../../types';

interface NavbarProps {
  onToggleMobileMenu?: () => void;
  isMobileMenuOpen?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  onToggleMobileMenu,
  isMobileMenuOpen = false
}) => {
  const { currentRole, currentUser, logout } = useAuthFlow();
  const navigate = useNavigate();
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    setAvatarError(false);
  }, [currentUser?.avatarUrl]);

  const roleConfig: Record<UserRole, { label: string; icon: React.ReactNode; color: string }> = {
    PATIENT: { label: 'Patient', icon: <UserCheck className="w-3.5 h-3.5" />, color: 'text-sky-700 bg-sky-50 border-sky-200' },
    DOCTOR: { label: 'Doctor', icon: <Stethoscope className="w-3.5 h-3.5" />, color: 'text-teal-700 bg-teal-50 border-teal-200' },
    HOSPITAL_STAFF: { label: 'Hospital Staff', icon: <Building2 className="w-3.5 h-3.5" />, color: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
    INSURANCE_REVIEWER: { label: 'Insurance Reviewer', icon: <FileCheck className="w-3.5 h-3.5" />, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    ADMIN: { label: 'Administrator', icon: <Shield className="w-3.5 h-3.5" />, color: 'text-purple-700 bg-purple-50 border-purple-200' }
  };

  const dashboardRoute = ROLE_DASHBOARD_ROUTES[currentRole] || '/patient/dashboard';
  const activeBadge = roleConfig[currentRole];
  const initials = currentUser
    ? `${currentUser.firstName[0] || ''}${currentUser.lastName[0] || ''}`.toUpperCase()
    : 'AF';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="h-16 px-3 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between sticky top-0 z-30 shadow-2xs">
      <div className="flex items-center gap-2 sm:gap-4">
        {onToggleMobileMenu && (
          <button
            onClick={onToggleMobileMenu}
            aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="p-2 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg lg:hidden transition-colors"
          >
            {isMobileMenuOpen ? <X className="w-5 h-5 text-slate-800" /> : <Menu className="w-5 h-5 text-slate-800" />}
          </button>
        )}

        <NavLink to={dashboardRoute} className="outline-none focus-visible:ring-2 focus-visible:ring-teal-500 rounded-lg">
          <AuthFlowLogo size="sm" showWordmark={true} />
        </NavLink>
      </div>

      <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600">
        <NavLink
          to={dashboardRoute}
          className={({ isActive }) =>
            `transition-colors pb-0.5 ${isActive ? 'text-teal-700 border-b-2 border-teal-600 font-semibold' : 'hover:text-slate-900'}`
          }
        >
          Dashboard
        </NavLink>
        <NavLink
          to="/authorizations"
          className={({ isActive }) =>
            `transition-colors pb-0.5 ${isActive ? 'text-teal-700 border-b-2 border-teal-600 font-semibold' : 'hover:text-slate-900'}`
          }
        >
          Authorizations
        </NavLink>
        {['HOSPITAL_STAFF', 'INSURANCE_REVIEWER', 'ADMIN'].includes(currentRole) && (
          <NavLink
            to="/queue"
            className={({ isActive }) =>
              `transition-colors pb-0.5 ${isActive ? 'text-teal-700 border-b-2 border-teal-600 font-semibold' : 'hover:text-slate-900'}`
            }
          >
            Smart Queue
          </NavLink>
        )}
        {currentRole === 'ADMIN' && (
          <>
            <NavLink
              to="/admin/users"
              className={({ isActive }) =>
                `transition-colors pb-0.5 ${isActive ? 'text-teal-700 border-b-2 border-teal-600 font-semibold' : 'hover:text-slate-900'}`
              }
            >
              User Management
            </NavLink>
            <NavLink
              to="/admin/roles"
              className={({ isActive }) =>
                `transition-colors pb-0.5 ${isActive ? 'text-teal-700 border-b-2 border-teal-600 font-semibold' : 'hover:text-slate-900'}`
              }
            >
              Roles &amp; Access
            </NavLink>
          </>
        )}
      </nav>

      <div className="flex items-center gap-2 sm:gap-3">
        <div
          className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${activeBadge.color}`}
          title="Verified Backend Role"
        >
          {activeBadge.icon}
          <span>{activeBadge.label}</span>
        </div>

        <NotificationDropdown />

        <div className="flex items-center gap-2 pl-1 sm:pl-2 border-l border-slate-200">
          {currentUser?.avatarUrl && !avatarError ? (
            <img
              src={currentUser.avatarUrl}
              alt={`${currentUser.firstName} ${currentUser.lastName}`}
              referrerPolicy="no-referrer"
              onError={() => setAvatarError(true)}
              className="w-8 h-8 rounded-full object-cover border border-slate-200 shadow-xs"
              title={`${currentUser.firstName} ${currentUser.lastName} (${currentUser.email})`}
            />
          ) : (
            <div
              className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-semibold font-mono shadow-xs"
              title={currentUser ? `${currentUser.firstName} ${currentUser.lastName} (${currentUser.email})` : ''}
            >
              {initials}
            </div>
          )}
          <div className="hidden xl:block text-left leading-tight">
            <div className="text-xs font-semibold text-slate-900 truncate max-w-[140px]">
              {currentUser?.firstName} {currentUser?.lastName}
            </div>
            <div className="text-[10px] text-slate-500 truncate max-w-[140px]">{currentUser?.email}</div>
          </div>

          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 rounded-lg transition-colors cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
};
