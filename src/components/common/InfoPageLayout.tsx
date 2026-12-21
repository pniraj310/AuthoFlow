import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Home } from 'lucide-react';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { ROLE_DASHBOARD_ROUTES } from '../../services/authService';

interface InfoPageLayoutProps {
  title: string;
  description: string;
  breadcrumbGroup?: string;
  icon?: React.ReactNode;
  badge?: string;
  children: React.ReactNode;
}

export const InfoPageLayout: React.FC<InfoPageLayoutProps> = ({
  title,
  description,
  breadcrumbGroup,
  icon,
  badge,
  children
}) => {
  const { isAuthenticated, currentRole } = useAuthFlow();
  const homePath = isAuthenticated ? ROLE_DASHBOARD_ROUTES[currentRole] || '/patient/dashboard' : '/login';

  return (
    <div className="max-w-6xl mx-auto w-full space-y-6 pb-8">
      {/* Breadcrumb Navigation */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Link
          to={homePath}
          className="inline-flex items-center gap-1 hover:text-teal-700 transition-colors rounded focus-visible:outline-2 focus-visible:outline-teal-500"
        >
          <Home className="w-3.5 h-3.5" />
          <span>Home</span>
        </Link>
        {breadcrumbGroup && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span>{breadcrumbGroup}</span>
          </>
        )}
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <span className="font-semibold text-slate-800">{title}</span>
      </nav>

      {/* Page Header Card */}
      <header className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          {icon && (
            <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
              {icon}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-bold text-slate-900 tracking-tight">{title}</h1>
              {badge && (
                <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 border border-amber-200 text-amber-800">
                  {badge}
                </span>
              )}
            </div>
            <p className="text-sm text-slate-600 mt-1 max-w-3xl leading-relaxed">{description}</p>
          </div>
        </div>
      </header>

      {/* Page Content */}
      <div className="space-y-6">{children}</div>
    </div>
  );
};
