import React from 'react';
import { Link } from 'react-router-dom';
import { AuthFlowLogo } from './Logo';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { ROLE_DASHBOARD_ROUTES } from '../../services/authService';
import { Mail } from 'lucide-react';

const SUPPORT_EMAIL = 'authflowai.platform@gmail.com';
const APP_VERSION = (import.meta.env.VITE_APP_VERSION || '').trim();

export const Footer: React.FC = () => {
  const { isAuthenticated, currentRole } = useAuthFlow();
  const currentYear = new Date().getFullYear();
  const dashboardRoute = isAuthenticated
    ? ROLE_DASHBOARD_ROUTES[currentRole] || '/patient/dashboard'
    : '/login';

  const canAccessQueue =
    isAuthenticated && ['HOSPITAL_STAFF', 'INSURANCE_REVIEWER', 'ADMIN'].includes(currentRole);
  const canAccessScheduling =
    isAuthenticated && ['HOSPITAL_STAFF', 'ADMIN'].includes(currentRole);

  const linkClass =
    'text-sm text-slate-300 hover:text-teal-300 transition-colors duration-180 cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-teal-400 focus-visible:outline-offset-2 text-left inline-block';

  return (
    <footer
      className="relative z-10 w-full bg-[#0b1628] text-slate-300 border-t border-slate-800/90 mt-auto pb-20 lg:pb-0"
      aria-label="Application Footer"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-8">
        {/* Multi-column footer grid: 1 col mobile -> 2 col tablet -> 4 col desktop */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-8">
          {/* Column 1 – AuthFlow AI */}
          <div className="space-y-3.5 min-w-0">
            <Link to={dashboardRoute} className="inline-block rounded focus-visible:outline-2 focus-visible:outline-teal-400">
              <AuthFlowLogo size="sm" showWordmark={true} theme="dark" />
            </Link>
            <p className="text-sm font-semibold text-white">
              Healthcare Prior Authorization Automation
            </p>
            <p className="text-xs leading-relaxed text-[#a8b6cc] max-w-xs">
              Streamlining clinical documentation, AI-assisted intake verification, SLA tracking, and secure role-based approval workflows.
            </p>
          </div>

          {/* Column 2 – Platform */}
          <div className="space-y-3.5">
            <h3 className="text-sm font-semibold text-white tracking-wide uppercase">
              Platform
            </h3>
            <ul className="space-y-2.5">
              <li>
                <Link to={dashboardRoute} className={linkClass}>
                  Dashboard
                </Link>
              </li>
              <li>
                <Link to="/authorizations" className={linkClass}>
                  Authorizations
                </Link>
              </li>
              <li>
                <Link to="/documents" className={linkClass}>
                  Documents
                </Link>
              </li>
              {canAccessQueue && (
                <li>
                  <Link to="/queue" className={linkClass}>
                    Smart Queue
                  </Link>
                </li>
              )}
              {canAccessScheduling && (
                <li>
                  <Link to="/appointments" className={linkClass}>
                    Treatment Scheduling
                  </Link>
                </li>
              )}
              {isAuthenticated && !canAccessQueue && (
                <li>
                  <Link to="/profile" className={linkClass}>
                    My Profile
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {/* Column 3 – Resources */}
          <div className="space-y-3.5">
            <h3 className="text-sm font-semibold text-white tracking-wide uppercase">
              Resources
            </h3>
            <ul className="space-y-2.5">
              <li>
                <Link to="/help" className={linkClass}>
                  Help Center
                </Link>
              </li>
              <li>
                <Link to="/user-guide" className={linkClass}>
                  User Guide
                </Link>
              </li>
              <li>
                <Link to="/faq" className={linkClass}>
                  Frequently Asked Questions
                </Link>
              </li>
              <li>
                <Link to="/contact" className={linkClass}>
                  Contact Support
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 4 – Company and Legal */}
          <div className="space-y-3.5">
            <h3 className="text-sm font-semibold text-white tracking-wide uppercase">
              Company &amp; Legal
            </h3>
            <ul className="space-y-2.5">
              <li>
                <Link to="/about" className={linkClass}>
                  About AuthFlow AI
                </Link>
              </li>
              <li>
                <Link to="/privacy-policy" className={linkClass}>
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms" className={linkClass}>
                  Terms and Conditions
                </Link>
              </li>
              <li>
                <Link to="/security" className={linkClass}>
                  Security Information
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Subtle divider & centered bottom copyright bar */}
        <div className="mt-10 pt-6 border-t border-slate-700/60 flex flex-col items-center justify-center gap-2 text-center">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-[#a8b6cc]">
            <p>&copy; {currentYear} AuthFlow AI. All rights reserved.</p>
            {APP_VERSION && (
              <span className="font-mono px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700 text-slate-300">
                v{APP_VERSION}
              </span>
            )}
          </div>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-teal-300 transition-colors rounded focus-visible:outline-2 focus-visible:outline-teal-400"
          >
            <Mail className="w-3.5 h-3.5 shrink-0" />
            <span>{SUPPORT_EMAIL}</span>
          </a>
        </div>
      </div>
    </footer>
  );
};
