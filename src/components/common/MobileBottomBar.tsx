import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { ROLE_DASHBOARD_ROUTES } from '../../services/authService';
import {
  LayoutDashboard,
  Layers,
  FileText,
  Menu,
  PlusCircle,
  Calendar,
  Users
} from 'lucide-react';

interface MobileBottomBarProps {
  onOpenMobileMenu: () => void;
  onOpenCreateModal: () => void;
}

export const MobileBottomBar: React.FC<MobileBottomBarProps> = ({
  onOpenMobileMenu,
  onOpenCreateModal
}) => {
  const { currentRole, authorizations } = useAuthFlow();
  const navigate = useNavigate();
  const location = useLocation();
  const dashboardRoute = ROLE_DASHBOARD_ROUTES[currentRole] || '/patient/dashboard';

  const pendingCount = authorizations.filter(a =>
    ['SUBMITTED', 'UNDER_REVIEW', 'READY_FOR_REVIEW'].includes(a.status)
  ).length;

  const hasFourthTab = currentRole === 'ADMIN' || currentRole === 'HOSPITAL_STAFF';

  return (
    <nav
      aria-label="Mobile Navigation Bar"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]"
    >
      <div className={`grid ${hasFourthTab ? 'grid-cols-5' : 'grid-cols-4'} h-14 max-w-md mx-auto items-center px-1`}>
        <button
          onClick={() => navigate(dashboardRoute)}
          className={`flex flex-col items-center justify-center h-full py-1 text-[10px] font-medium cursor-pointer ${
            location.pathname === dashboardRoute ? 'text-teal-700 font-semibold' : 'text-slate-500'
          }`}
        >
          <LayoutDashboard className="w-5 h-5 mb-0.5" />
          <span className="truncate">Overview</span>
        </button>

        {['HOSPITAL_STAFF', 'INSURANCE_REVIEWER', 'ADMIN'].includes(currentRole) ? (
          <button
            onClick={() => navigate('/queue')}
            className={`relative flex flex-col items-center justify-center h-full py-1 text-[10px] font-medium cursor-pointer ${
              location.pathname === '/queue' ? 'text-teal-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <div className="relative">
              <Layers className="w-5 h-5 mb-0.5" />
              {pendingCount > 0 && (
                <span className="absolute -top-1 -right-2 w-4 h-4 rounded-full bg-teal-600 text-white font-mono text-[9px] font-bold flex items-center justify-center">
                  {pendingCount}
                </span>
              )}
            </div>
            <span className="truncate">Queue</span>
          </button>
        ) : (
          <button
            onClick={() => navigate('/authorizations')}
            className={`flex flex-col items-center justify-center h-full py-1 text-[10px] font-medium cursor-pointer ${
              location.pathname === '/authorizations' ? 'text-teal-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <FileText className="w-5 h-5 mb-0.5" />
            <span className="truncate">Requests</span>
          </button>
        )}

        {currentRole === 'DOCTOR' ? (
          <button
            onClick={onOpenCreateModal}
            className="flex flex-col items-center justify-center -mt-3.5 group cursor-pointer"
          >
            <div className="w-11 h-11 rounded-full bg-teal-600 text-white flex items-center justify-center shadow-md">
              <PlusCircle className="w-6 h-6" />
            </div>
            <span className="text-[10px] text-teal-800 mt-0.5 font-semibold">New PA</span>
          </button>
        ) : (
          <button
            onClick={() => navigate('/authorizations')}
            className={`flex flex-col items-center justify-center h-full py-1 text-[10px] font-medium cursor-pointer ${
              location.pathname === '/authorizations' ? 'text-teal-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <FileText className="w-5 h-5 mb-0.5" />
            <span className="truncate">Auths</span>
          </button>
        )}

        {currentRole === 'ADMIN' ? (
          <button
            onClick={() => navigate('/admin/users')}
            className={`flex flex-col items-center justify-center h-full py-1 text-[10px] font-medium cursor-pointer ${
              location.pathname.startsWith('/admin/users') ? 'text-teal-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <Users className="w-5 h-5 mb-0.5" />
            <span className="truncate">Users</span>
          </button>
        ) : currentRole === 'HOSPITAL_STAFF' ? (
          <button
            onClick={() => navigate('/appointments')}
            className={`flex flex-col items-center justify-center h-full py-1 text-[10px] font-medium cursor-pointer ${
              location.pathname === '/appointments' ? 'text-teal-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <Calendar className="w-5 h-5 mb-0.5" />
            <span className="truncate">Schedule</span>
          </button>
        ) : null}

        <button
          onClick={onOpenMobileMenu}
          className="flex flex-col items-center justify-center h-full py-1 text-[10px] font-medium text-slate-500 cursor-pointer"
        >
          <Menu className="w-5 h-5 mb-0.5 text-slate-500" />
          <span className="truncate">More</span>
        </button>
      </div>
    </nav>
  );
};
