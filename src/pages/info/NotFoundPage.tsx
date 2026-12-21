import React from 'react';
import { Link } from 'react-router-dom';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { ROLE_DASHBOARD_ROUTES } from '../../services/authService';
import { Compass, Home, HelpCircle, Mail } from 'lucide-react';

export const NotFoundPage: React.FC = () => {
  const { isAuthenticated, currentRole } = useAuthFlow();
  const primaryRoute = isAuthenticated ? ROLE_DASHBOARD_ROUTES[currentRole] || '/patient/dashboard' : '/login';
  const primaryLabel = isAuthenticated ? 'Back to Dashboard' : 'Go to Sign In';

  return (
    <div className="max-w-2xl mx-auto py-16 px-4 text-center space-y-6">
      <div className="w-16 h-16 rounded-2xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center mx-auto">
        <Compass className="w-8 h-8" />
      </div>

      <div className="space-y-2">
        <div className="text-xs font-mono font-semibold uppercase tracking-widest text-teal-700">
          Error 404
        </div>
        <h1 className="font-bold text-slate-900">Page Not Found</h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          The page you are looking for may have moved, been removed, or the URL may be incorrect.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <Link
          to={primaryRoute}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          <Home className="w-4 h-4" />
          <span>{primaryLabel}</span>
        </Link>
        <Link
          to="/help"
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-medium rounded-lg transition-colors"
        >
          <HelpCircle className="w-4 h-4" />
          <span>Help Center</span>
        </Link>
        <Link
          to="/contact"
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-medium rounded-lg transition-colors"
        >
          <Mail className="w-4 h-4" />
          <span>Contact Support</span>
        </Link>
      </div>
    </div>
  );
};
