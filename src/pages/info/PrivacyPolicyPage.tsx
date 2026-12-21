import React from 'react';
import { Link } from 'react-router-dom';
import { InfoPageLayout } from '../../components/common/InfoPageLayout';
import { ShieldCheck, AlertTriangle, Mail } from 'lucide-react';

const SUPPORT_EMAIL = 'authflowai.platform@gmail.com';

const SECTIONS: { num: string; title: string; body: React.ReactNode }[] = [
  {
    num: '1',
    title: 'Overview and scope',
    body: (
      <p>
        This Privacy Policy explains how the AuthFlow AI web application collects, uses, stores, and protects account and workflow data submitted by registered users and visitors. Formal legal entity identification, governing jurisdiction, and regulatory applicability must be confirmed by the deploying organization&apos;s administrator or legal counsel before production publication.
      </p>
    )
  },
  {
    num: '2',
    title: 'Information we collect',
    body: (
      <ul className="list-disc pl-5 space-y-1.5">
        <li><strong>Account &amp; identity details:</strong> Full name, email address, username, phone number, assigned role, account status, and authentication timestamps.</li>
        <li><strong>Profile information:</strong> Optional date of birth, address, profile photo, emergency contact, clinical license/department fields, or organization contact info saved in My Profile.</li>
        <li><strong>Authorization &amp; workflow data:</strong> Prior authorization records, status history, document requests, support tickets, and user preferences (theme and email toggles).</li>
        <li><strong>Uploaded documents:</strong> Private PDF medical documents uploaded voluntarily by authorized users, along with metadata such as category, file size, and SHA-256 hash.</li>
        <li><strong>Security &amp; audit metadata:</strong> Authentication events, role changes, document access logs, and request IP addresses recorded for security auditing.</li>
      </ul>
    )
  },
  {
    num: '3',
    title: 'How we use information',
    body: (
      <ul className="list-disc pl-5 space-y-1.5">
        <li>To authenticate users using passwords, Email OTP codes, or Google Sign-In.</li>
        <li>To enforce role-based access control across dashboards, authorizations, and documents.</li>
        <li>To deliver requested workflow features, including document requests, Smart Queue sorting, treatment scheduling, and support ticket tracking.</li>
        <li>To send account and workflow email notifications in line with your saved preferences.</li>
        <li>To maintain audit trails, prevent abuse, and troubleshoot delivery or operational issues.</li>
      </ul>
    )
  },
  {
    num: '4',
    title: 'Medical documents and sensitive data',
    body: (
      <p>
        Uploaded PDFs are kept private and are not published to public links. Access is limited to the document owner, authorized care or review roles associated with the relevant authorization, and administrators. Outbound email notifications and support confirmation emails do not attach medical PDFs and avoid embedding sensitive clinical details.
      </p>
    )
  },
  {
    num: '5',
    title: 'Authentication data and cookies',
    body: (
      <p>
        AuthFlow AI uses short-lived access tokens kept in memory on the client and HTTP-only refresh cookies where configured to maintain authenticated sessions. Email OTP codes are time-limited, single-use, and protected by resend cooldowns and attempt limits. Passwords are stored using secure hashing rather than plaintext.
      </p>
    )
  },
  {
    num: '6',
    title: 'Google Drive and Google Sheets integration',
    body: (
      <p>
        Connecting Google Drive or Google Sheets is optional and initiated solely through your personal Google account OAuth consent popup. Requested scopes are limited to <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">drive.file</code> and <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">spreadsheets</code>. Temporary OAuth access tokens are held in memory for active operations and may be disconnected at any time from your integration settings.
      </p>
    )
  },
  {
    num: '7',
    title: 'Email communications and SMTP delivery',
    body: (
      <p>
        Transactional emails (verification links, password resets, Email OTP codes, welcome emails, document request alerts, announcements, and support ticket notifications) are sent through the configured SMTP mail service. Delivery status and safe error codes are logged so administrators can monitor failures without logging OTP codes, passwords, or medical attachments.
      </p>
    )
  },
  {
    num: '8',
    title: 'Data sharing and third parties',
    body: (
      <p>
        AuthFlow AI does not sell user information. Data is accessible only to authorized participants within the platform according to assigned role permissions, or to services you explicitly authorize (such as your connected Google Drive or Google Sheets account). Any external business associate agreements or vendor disclosures require review by the deploying organization.
      </p>
    )
  },
  {
    num: '9',
    title: 'Data retention and deletion',
    body: (
      <p>
        Account records, authorization histories, audit logs, uploaded documents, and support tickets remain stored until updated or removed in accordance with the deploying organization&apos;s retention schedule. Specific legal retention periods (such as healthcare record retention laws) must be defined and confirmed by the organization&apos;s administrator or legal counsel.
      </p>
    )
  },
  {
    num: '10',
    title: 'Your choices and access rights',
    body: (
      <ul className="list-disc pl-5 space-y-1.5">
        <li>View and update your personal details and profile photo anytime under My Profile.</li>
        <li>Manage theme and email notification preferences directly inside your account.</li>
        <li>Disconnect optional Google Drive or Google Sheets integrations at any time.</li>
        <li>Contact the platform administrator to request account review, correction, or deactivation.</li>
      </ul>
    )
  },
  {
    num: '11',
    title: 'Contact and policy updates',
    body: (
      <p>
        For privacy questions or data inquiries for this deployment, contact{' '}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-teal-700 hover:underline">
          {SUPPORT_EMAIL}
        </a>{' '}
        or submit a request via the{' '}
        <Link to="/contact" className="font-semibold text-teal-700 hover:underline">
          Contact Support
        </Link>{' '}
        page. Updates to this policy should be reviewed and approved before operational publication.
      </p>
    )
  }
];

export const PrivacyPolicyPage: React.FC = () => {
  return (
    <InfoPageLayout
      title="Privacy Policy"
      description="Overview of data handling practices currently implemented in AuthFlow AI, alongside items that require formal legal and administrative confirmation before public deployment."
      breadcrumbGroup="Company & Legal"
      icon={<ShieldCheck className="w-5 h-5" />}
      badge="Legal Review Notice"
    >
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3 text-xs text-amber-900">
        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1 leading-relaxed">
          <p className="font-bold">Administrative &amp; Legal Review Required</p>
          <p>
            This document accurately describes the technical data-handling behavior implemented in AuthFlow AI. It does not invent a legal entity name, registered address, or regulatory compliance certification (such as HIPAA, SOC 2, or GDPR certification). Your organization&apos;s legal counsel should confirm legal entity details, retention periods, and applicable healthcare privacy requirements before production use.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {SECTIONS.map(section => (
          <section
            key={section.num}
            className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-2.5"
          >
            <h3 className="text-base font-bold text-slate-900">
              {section.num}. {section.title}
            </h3>
            <div className="text-sm text-slate-700 leading-relaxed">{section.body}</div>
          </section>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
        <span className="inline-flex items-center gap-2">
          <Mail className="w-4 h-4 text-teal-600" />
          Privacy inquiries: <strong className="text-slate-800">{SUPPORT_EMAIL}</strong>
        </span>
        <Link to="/security" className="font-semibold text-teal-700 hover:underline">
          View Security Information &rarr;
        </Link>
      </div>
    </InfoPageLayout>
  );
};
