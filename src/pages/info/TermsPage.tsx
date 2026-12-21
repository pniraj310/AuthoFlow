import React from 'react';
import { Link } from 'react-router-dom';
import { InfoPageLayout } from '../../components/common/InfoPageLayout';
import { FileText, AlertTriangle, Mail } from 'lucide-react';

const SUPPORT_EMAIL = 'authflowai.platform@gmail.com';

const TERMS_SECTIONS: { num: string; title: string; body: React.ReactNode }[] = [
  {
    num: '1',
    title: 'Acceptance of terms',
    body: (
      <p>
        By accessing or using the AuthFlow AI platform, you agree to comply with these Terms and Conditions and any additional policies published by the deploying organization. If you do not agree, do not use the platform.
      </p>
    )
  },
  {
    num: '2',
    title: 'Purpose of the platform',
    body: (
      <p>
        AuthFlow AI provides software tools to coordinate healthcare prior authorization workflows, documentation tracking, queue prioritization, scheduling, and notifications. It is not a medical device, does not provide medical advice, and does not replace independent clinical or coverage judgment.
      </p>
    )
  },
  {
    num: '3',
    title: 'Account registration and accuracy',
    body: (
      <p>
        You agree to provide accurate, current, and complete information during registration and profile updates. Self-registered accounts receive the default PATIENT role. Attempting to misrepresent your identity or professional credentials is prohibited.
      </p>
    )
  },
  {
    num: '4',
    title: 'Account security and authentication',
    body: (
      <p>
        You are responsible for safeguarding your login credentials, Email OTP codes, and linked Google account access. Notify an administrator or contact support immediately if you suspect unauthorized access to your account.
      </p>
    )
  },
  {
    num: '5',
    title: 'Roles, permissions, and authorized access',
    body: (
      <p>
        Access to platform features is restricted by server-enforced role permissions (Patient, Doctor, Hospital Staff, Insurance Reviewer, and Administrator). You may only access records and perform actions authorized for your assigned role.
      </p>
    )
  },
  {
    num: '6',
    title: 'Acceptable use',
    body: (
      <ul className="list-disc pl-5 space-y-1.5">
        <li>Do not attempt to bypass authentication, role-based access control, or rate limits.</li>
        <li>Do not upload malicious, corrupted, unlawful, or non-PDF files as medical documents.</li>
        <li>Do not submit automated spam or abusive content through forms or support tickets.</li>
        <li>Do not scrape, reverse engineer, or disrupt platform availability.</li>
      </ul>
    )
  },
  {
    num: '7',
    title: 'Uploaded documents and content responsibility',
    body: (
      <p>
        Users who upload documents confirm they have the necessary right and authorization to upload and share those files within the relevant workflow. Uploaded files must remain accurate, relevant to the authorization, and within platform size limits (PDF up to 10 MB).
      </p>
    )
  },
  {
    num: '8',
    title: 'Third-party integrations (Google Workspace)',
    body: (
      <p>
        Optional Google Sign-In, Google Drive, and Google Sheets features rely on Google services and are subject to Google&apos;s own terms and policies. You are responsible for managing access and permissions within your connected Google account.
      </p>
    )
  },
  {
    num: '9',
    title: 'AI-assisted checks and workflow notices',
    body: (
      <p>
        Any automated completeness scores, document verification notes, or priority rankings displayed by AuthFlow AI are assistive outputs only. Authorized clinicians, staff, and reviewers must independently verify clinical information and final determinations.
      </p>
    )
  },
  {
    num: '10',
    title: 'Service availability and changes',
    body: (
      <p>
        Features, interfaces, and email notification delivery may be updated, maintained, or temporarily unavailable during scheduled or emergency maintenance. No specific uptime guarantee is stated in this draft; service-level terms must be defined by the deploying organization.
      </p>
    )
  },
  {
    num: '11',
    title: 'Suspension and termination',
    body: (
      <p>
        Platform administrators may suspend or deactivate accounts that violate these terms, present security risks, or are no longer authorized to participate in organizational workflows.
      </p>
    )
  },
  {
    num: '12',
    title: 'Disclaimers and limitation of liability',
    body: (
      <p>
        To the extent permitted by applicable law, formal warranty disclaimers, indemnification clauses, liability caps, and governing law provisions must be supplied and approved by the deploying organization&apos;s legal counsel before commercial or clinical publication.
      </p>
    )
  },
  {
    num: '13',
    title: 'Contact information and revisions',
    body: (
      <p>
        Questions regarding these terms may be sent to{' '}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-teal-700 hover:underline">
          {SUPPORT_EMAIL}
        </a>{' '}
        or through the{' '}
        <Link to="/contact" className="font-semibold text-teal-700 hover:underline">
          Contact Support
        </Link>{' '}
        page. These terms may be revised periodically following legal and administrative review.
      </p>
    )
  }
];

export const TermsPage: React.FC = () => {
  return (
    <InfoPageLayout
      title="Terms and Conditions"
      description="Platform usage terms, role responsibilities, acceptable use guidelines, and integration rules for AuthFlow AI."
      breadcrumbGroup="Company & Legal"
      icon={<FileText className="w-5 h-5" />}
      badge="Legal Review Required"
    >
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3 text-xs text-amber-900">
        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1 leading-relaxed">
          <p className="font-bold">Draft Marked for Legal Review</p>
          <p>
            These Terms and Conditions are provided as a clear operational baseline reflecting actual platform capabilities. No corporate registration details, governing jurisdiction, or formal SLA guarantees have been invented. Have qualified legal counsel review and finalize this document prior to public launch.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {TERMS_SECTIONS.map(section => (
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
          Terms inquiries: <strong className="text-slate-800">{SUPPORT_EMAIL}</strong>
        </span>
        <Link to="/privacy-policy" className="font-semibold text-teal-700 hover:underline">
          View Privacy Policy &rarr;
        </Link>
      </div>
    </InfoPageLayout>
  );
};
