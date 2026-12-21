import React from 'react';
import { Link } from 'react-router-dom';
import { InfoPageLayout } from '../../components/common/InfoPageLayout';
import {
  Info,
  ClipboardCheck,
  Users,
  ShieldCheck,
  FileText,
  Clock,
  HardDrive,
  ArrowRight
} from 'lucide-react';

const CAPABILITIES = [
  {
    icon: <ClipboardCheck className="w-5 h-5" />,
    title: 'Prior Authorization Coordination',
    description:
      'Centralizes authorization requests, ICD-10 and CPT coding details, clinical justifications, and status histories in one structured record.'
  },
  {
    icon: <Clock className="w-5 h-5" />,
    title: 'Smart Queue & SLA Monitoring',
    description:
      'Prioritizes pending cases using configurable urgency, waiting time, appointment proximity, and SLA deadline rules.'
  },
  {
    icon: <FileText className="w-5 h-5" />,
    title: 'Private Medical Document Workflows',
    description:
      'Supports private PDF uploads (up to 10 MB), category tagging, additional document requests, and role-checked previews and downloads.'
  },
  {
    icon: <HardDrive className="w-5 h-5" />,
    title: 'Optional Google Workspace Connections',
    description:
      'Users can optionally connect their personal Google Drive for document storage and authorized staff can export status summaries to Google Sheets.'
  },
  {
    icon: <Users className="w-5 h-5" />,
    title: 'Role-Based Dashboards',
    description:
      'Dedicated views tailored to Patients, Doctors, Hospital Staff, Insurance Reviewers, and Administrators with backend permission checks.'
  },
  {
    icon: <ShieldCheck className="w-5 h-5" />,
    title: 'Auditability & Notification Tracking',
    description:
      'Logs key account, authorization, and document access events alongside tracked, PHI-free email notifications for workflow updates.'
  }
];

const ROLES = [
  { name: 'Patient', summary: 'Monitors authorization progress, uploads requested PDFs, and manages personal profile and notification preferences.' },
  { name: 'Doctor', summary: 'Submits prior authorization requests with clinical justification, attaches medical records, and responds to reviewer requests.' },
  { name: 'Hospital Staff', summary: 'Coordinates operational queues, confirms treatment scheduling for approved authorizations, and tracks readiness.' },
  { name: 'Insurance Reviewer', summary: 'Evaluates submitted documentation, monitors SLA deadlines, requests missing records, and documents review outcomes.' },
  { name: 'Administrator', summary: 'Manages user accounts, role assignments, queue/SLA settings, audit logs, email delivery logs, and support tickets.' }
];

export const AboutPage: React.FC = () => {
  return (
    <InfoPageLayout
      title="About AuthFlow AI"
      description="Healthcare Prior Authorization Automation designed to coordinate patients, clinicians, hospital teams, insurance reviewers, and administrators inside a single structured workspace."
      breadcrumbGroup="Company & Legal"
      icon={<Info className="w-5 h-5" />}
    >
      {/* Mission / Overview */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-2xs space-y-4">
        <h3 className="text-lg font-bold text-slate-900">Why AuthFlow AI exists</h3>
        <p className="text-sm text-slate-700 leading-relaxed max-w-4xl">
          Prior authorization workflows frequently suffer from scattered PDFs, unclear status updates, missed documentation requests, and manual queue tracking across disconnected systems. AuthFlow AI brings these steps together into one role-based web application so every authorized participant sees the status, required documents, and next action relevant to their responsibilities.
        </p>
        <p className="text-sm text-slate-600 leading-relaxed max-w-4xl">
          Note: Automated intake checks and AI-assisted document verification notes are intended strictly as workflow support for human review. Clinical judgment and final authorization decisions remain the responsibility of qualified clinicians and authorized reviewers.
        </p>
      </section>

      {/* Capabilities Grid */}
      <section className="space-y-4">
        <h3 className="text-base font-bold text-slate-900 px-1">Core platform capabilities</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {CAPABILITIES.map(item => (
            <div
              key={item.title}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-2.5 hover:border-teal-300 transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center">
                {item.icon}
              </div>
              <p className="text-sm font-bold text-slate-900">{item.title}</p>
              <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Supported Roles */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-4">
        <h3 className="text-base font-bold text-slate-900">Who uses AuthFlow AI</h3>
        <div className="divide-y divide-slate-100">
          {ROLES.map(role => (
            <div key={role.name} className="py-3 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-6">
              <span className="text-sm font-semibold text-teal-800 sm:w-44 shrink-0">{role.name}</span>
              <span className="text-xs text-slate-600 leading-relaxed">{role.summary}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Links to Security & Support */}
      <div className="bg-teal-50 border border-teal-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-900">Want to learn how AuthFlow AI protects accounts and records?</h3>
          <p className="text-xs text-slate-700">
            Review our implemented security controls or contact the platform team with questions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/security"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-teal-800 bg-white border border-teal-300 hover:bg-teal-100 rounded-lg transition-colors"
          >
            <span>Security Information</span>
          </Link>
          <Link
            to="/contact"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors"
          >
            <span>Contact Support</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </InfoPageLayout>
  );
};
