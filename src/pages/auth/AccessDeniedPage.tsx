import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, ArrowLeft, LogOut, Lock, AlertTriangle } from 'lucide-react';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { ROLE_DASHBOARD_ROUTES } from '../../services/authService';
import { AuthFlowLogo } from '../../components/common/Logo';

interface AccessDeniedPageProps {
  attemptedRole?: string;
}

export const AccessDeniedPage: React.FC<AccessDeniedPageProps> = ({ attemptedRole }) => {
  const { currentRole, logout } = useAuthFlow();
  const navigate = useNavigate();

  const handleReturn = () => {
    navigate(ROLE_DASHBOARD_ROUTES[currentRole] || '/login', { replace: true });
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-[80vh] flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden text-center p-8 space-y-6">
        <div className="flex justify-center">
          <AuthFlowLogo size="md" showWordmark={true} />
        </div>

        <div className="mx-auto w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shadow-xs">
          <ShieldAlert className="w-9 h-9" />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-100 text-rose-800 text-xs font-semibold">
            <Lock className="w-3.5 h-3.5" />
            <span>Access Restricted (403)</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">You Don&apos;t Have Access to This Page</h1>
          <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
            Your account is signed in with the <strong className="font-semibold text-slate-900">{currentRole.replace(/_/g, ' ')}</strong> role, which does not include permission to view this area.
          </p>
        </div>

        <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 text-left space-y-2 text-xs text-slate-600">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <span>Need Different Access?</span>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500">
            This area is reserved for authorized {attemptedRole ? attemptedRole.toLowerCase().replace(/_/g, ' ') : 'team'} accounts. If you believe you should have access, please contact your system administrator.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            onClick={handleReturn}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to Your Dashboard</span>
          </button>

          <button
            onClick={handleLogout}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-slate-500" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
};
