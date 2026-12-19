import React, { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { ROLE_DASHBOARD_ROUTES } from '../../services/authService';
import {
  LayoutDashboard,
  FileText,
  Layers,
  History,
  Calendar,
  PlusCircle,
  ShieldAlert,
  Users,
  ShieldCheck,
  KeyRound,
  Settings,
  Database,
  X
} from 'lucide-react';
import { AuthFlowLogo } from './Logo';

interface SidebarProps {
  onOpenCreateModal: () => void;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  onOpenCreateModal,
  isOpenMobile = false,
  onCloseMobile
}) => {
  const { currentRole, authorizations, currentUser } = useAuthFlow();
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    setAvatarError(false);
  }, [currentUser?.avatarUrl]);

  const dashboardRoute = ROLE_DASHBOARD_ROUTES[currentRole] || '/patient/dashboard';
  const pendingCount = authorizations.filter(a => ['SUBMITTED', 'UNDER_REVIEW', 'READY_FOR_REVIEW'].includes(a.status)).length;
  const actionRequiredCount = authorizations.filter(a => a.status === 'ADDITIONAL_INFORMATION_REQUIRED').length;

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `w-full min-h-[42px] flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
      isActive ? 'bg-slate-800 text-teal-400 font-semibold' : 'hover:bg-slate-800/60 hover:text-white text-slate-300'
    }`;

  const handleClose = () => {
    if (onCloseMobile) onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {currentRole === 'DOCTOR' && (
        <div className="p-4 pb-2">
          <button
            onClick={() => {
              onOpenCreateModal();
              handleClose();
            }}
            className="w-full min-h-[42px] flex items-center justify-center gap-2 px-4 py-2.5 bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors shadow-sm cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>New Authorization</span>
          </button>
        </div>
      )}

      <div className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <NavLink to={dashboardRoute} onClick={handleClose} className={linkClass}>
          <div className="flex items-center gap-3">
            <LayoutDashboard className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Dashboard Overview</span>
          </div>
        </NavLink>

        <NavLink to="/authorizations" onClick={handleClose} className={linkClass}>
          <div className="flex items-center gap-3">
            <FileText className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Authorizations</span>
          </div>
          <span className="font-mono tabular-nums text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-400">
            {authorizations.length}
          </span>
        </NavLink>

        {['HOSPITAL_STAFF', 'INSURANCE_REVIEWER', 'ADMIN'].includes(currentRole) && (
          <NavLink to="/queue" onClick={handleClose} className={linkClass}>
            <div className="flex items-center gap-3">
              <Layers className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Smart Queue</span>
            </div>
            {pendingCount > 0 && (
              <span className="font-mono tabular-nums text-[11px] px-2 py-0.5 rounded bg-teal-950 text-teal-300 border border-teal-800/50">
                {pendingCount}
              </span>
            )}
          </NavLink>
        )}

        {currentRole === 'DOCTOR' && actionRequiredCount > 0 && (
          <NavLink
            to="/authorizations"
            onClick={handleClose}
            className="w-full min-h-[42px] flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg bg-orange-950/40 text-orange-300 border border-orange-800/40"
          >
            <div className="flex items-center gap-3">
              <ShieldAlert className="w-4 h-4 text-orange-400 shrink-0" />
              <span>Info Required</span>
            </div>
            <span className="font-mono tabular-nums text-[11px] font-bold">{actionRequiredCount}</span>
          </NavLink>
        )}

        {(currentRole === 'HOSPITAL_STAFF' || currentRole === 'ADMIN') && (
          <NavLink to="/appointments" onClick={handleClose} className={linkClass}>
            <div className="flex items-center gap-3">
              <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Treatment Scheduling</span>
            </div>
          </NavLink>
        )}

        {currentRole === 'ADMIN' && (
          <div className="pt-4 mt-4 border-t border-slate-800/80 space-y-1">
            <span className="px-3 text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-2">
              Administration &amp; RBAC
            </span>
            <NavLink to="/admin/users" onClick={handleClose} className={linkClass}>
              <div className="flex items-center gap-3">
                <Users className="w-4 h-4 text-slate-400 shrink-0" />
                <span>User Management</span>
              </div>
            </NavLink>
            <NavLink to="/admin/roles" onClick={handleClose} className={linkClass}>
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Roles</span>
              </div>
            </NavLink>
            <NavLink to="/admin/permissions" onClick={handleClose} className={linkClass}>
              <div className="flex items-center gap-3">
                <KeyRound className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Permissions Matrix</span>
              </div>
            </NavLink>
            <NavLink to="/admin/audit" onClick={handleClose} className={linkClass}>
              <div className="flex items-center gap-3">
                <History className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Audit Trail Logs</span>
              </div>
            </NavLink>
            <NavLink to="/admin/settings" onClick={handleClose} className={linkClass}>
              <div className="flex items-center gap-3">
                <Settings className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Security &amp; Queue Rules</span>
              </div>
            </NavLink>
            <NavLink to="/admin/schema" onClick={handleClose} className={linkClass}>
              <div className="flex items-center gap-3">
                <Database className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Schema &amp; ER Diagram</span>
              </div>
            </NavLink>
          </div>
        )}

      </div>

      <div className="p-3 m-3 rounded-lg bg-slate-950/80 border border-slate-800/70 text-[11px] text-slate-400 leading-relaxed shrink-0">
        <span className="text-teal-400 font-semibold block mb-0.5">Protected Healthcare Session</span>
        Authenticated RBAC session enforced by server-side access controls.
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex w-64 bg-slate-900 text-slate-300 flex-col shrink-0 border-r border-slate-800 min-h-[calc(100vh-4rem)]">
        {sidebarContent}
      </aside>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div onClick={onCloseMobile} className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" aria-hidden="true" />
          <div className="relative w-72 max-w-[85vw] bg-slate-900 text-slate-300 flex flex-col h-full shadow-2xl z-10 border-r border-slate-800">
            <div className="h-16 px-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <AuthFlowLogo size="sm" showWordmark={true} />
              <button
                onClick={onCloseMobile}
                aria-label="Close navigation drawer"
                className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {currentUser && (
              <div className="px-4 py-3 bg-slate-950/50 border-b border-slate-800/70 flex items-center gap-3 shrink-0">
                {currentUser.avatarUrl && !avatarError ? (
                  <img
                    src={currentUser.avatarUrl}
                    alt={`${currentUser.firstName} ${currentUser.lastName}`}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarError(true)}
                    className="w-8 h-8 rounded-full object-cover border border-slate-700"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-teal-600 text-white flex items-center justify-center text-xs font-bold font-mono">
                    {currentUser.firstName[0]}{currentUser.lastName[0]}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-white truncate">
                    {currentUser.firstName} {currentUser.lastName}
                  </div>
                  <div className="text-[10px] text-teal-400 font-mono">{currentUser.role}</div>
                </div>
              </div>
            )}
            <div className="flex-1 overflow-y-auto">{sidebarContent}</div>
          </div>
        </div>
      )}
    </>
  );
};
