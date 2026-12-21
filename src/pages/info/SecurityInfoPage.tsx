import React from 'react';
import { Link } from 'react-router-dom';
import { InfoPageLayout } from '../../components/common/InfoPageLayout';
import {
  Lock,
  KeyRound,
  ShieldCheck,
  FileLock2,
  HardDrive,
  Activity,
  Mail,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

const SUPPORT_EMAIL = 'authflowai.platform@gmail.com';

const CONTROLS = [
  {
    icon: <KeyRound className="w-5 h-5" />,
    title: 'Authentication & Session Protection',
    items: [
      'Server-side JWT authentication protecting API endpoints.',
      'Access tokens stored strictly in client memory rather than localStorage.',
      'Support for password login, Google Sign-In, and Email OTP verification.'
    ]
  },
  {
    icon: <ShieldCheck className="w-5 h-5" />,
    title: 'Email OTP Safeguards',
    items: [
      'Available to every eligible registered user with a verified email address.',
      'Short-lived codes verified exclusively on the backend.',
      'Enforced expiration, resend cooldown timers, attempt limits, and single-use invalidation.'
    ]
  },
  {
    icon: <Lock className="w-5 h-5" />,
    title: 'Role-Based Access Control (RBAC)',
    items: [
      'Self-registered accounts default strictly to the PATIENT role.',
      'Privileged roles (DOCTOR, HOSPITAL_STAFF, INSURANCE_REVIEWER, ADMIN) are validated and enforced server-side.',
      'Route-level and API-level authorization checks prevent cross-role or unauthorized record access.'
    ]
  },
  {
    icon: <FileLock2 className="w-5 h-5" />,
    title: 'Private Medical Document Handling',
    items: [
      'Uploads restricted to PDF format (.pdf) with size validation (up to 10 MB).',
      'Stored privately with no public sharing URLs.',
      'Ownership and role permissions verified on every preview, download, and deletion request.'
    ]
  },
  {
    icon: <HardDrive className="w-5 h-5" />,
    title: 'Scoped Google Workspace OAuth',
    items: [
      'Client-side OAuth popup flow using minimal scopes (drive.file and spreadsheets).',
      'Google access tokens kept in memory for active operations and never written in plaintext to client storage.',
      'Users can disconnect Drive or Sheets integrations at any time.'
    ]
  },
  {
    icon: <Activity className="w-5 h-5" />,
    title: 'Audit Logging & Safe Notifications',
    items: [
      'Audit logs track authentication events, role assignments, configuration edits, and document actions.',
      'Outbound emails never attach medical PDFs and omit sensitive clinical details.',
      'Public support submissions apply input validation, honeypot filtering, and per-IP rate limiting.'
    ]
  }
];

export const SecurityInfoPage: React.FC = () => {
  return (
    <InfoPageLayout
      title="Security Information"
      description="Transparent summary of the authentication, access control, document protection, and logging controls actively implemented in AuthFlow AI."
      breadcrumbGroup="Company & Legal"
      icon={<Lock className="w-5 h-5" />}
    >
      {/* Controls Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {CONTROLS.map(control => (
          <section
            key={control.title}
            className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-3"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
                {control.icon}
              </div>
              <h3 className="text-base font-bold text-slate-900">{control.title}</h3>
            </div>
            <ul className="space-y-2 pt-1">
              {control.items.map(item => (
                <li key={item} className="flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {/* Honest Scope Note */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 flex items-start gap-3 text-xs text-slate-700">
        <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Certification Notice:</strong> This page lists technical controls implemented in the application codebase. It does not claim independent third-party security certifications or formal regulatory attestations (such as SOC 2, ISO 27001, or HIPAA certification). Deployment infrastructure controls (HTTPS/TLS termination, backups, secret rotation, and network policies) depend on the hosting environment configured by your administrator.
        </p>
      </div>

      {/* Safe Reporting */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h3 className="text-base font-bold text-slate-900">Report a security concern</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            If you discover a potential vulnerability or notice unexpected account activity, please notify the platform team immediately. Do not include passwords, OTP codes, or sensitive medical records in your message.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=Security%20Inquiry%20-%20AuthFlow%20AI`}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>{SUPPORT_EMAIL}</span>
          </a>
          <Link
            to="/contact"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors"
          >
            <span>Open Support Form</span>
          </Link>
        </div>
      </section>
    </InfoPageLayout>
  );
};
