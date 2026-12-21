import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { InfoPageLayout } from '../../components/common/InfoPageLayout';
import { useAuthFlow } from '../../context/AuthFlowContext';
import {
  BookOpen,
  User,
  Stethoscope,
  Building2,
  Shield,
  CheckCircle2,
  ArrowRight
} from 'lucide-react';

type GuideRoleKey = 'PATIENT' | 'DOCTOR' | 'REVIEWER_STAFF' | 'ADMIN';

interface GuideSection {
  step: string;
  title: string;
  details: string[];
}

interface RoleGuide {
  key: GuideRoleKey;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
  sections: GuideSection[];
}

const ROLE_GUIDES: RoleGuide[] = [
  {
    key: 'PATIENT',
    label: 'Patient',
    subtitle: 'Track your prior authorizations, upload requested medical PDFs, and manage your profile.',
    icon: <User className="w-4 h-4" />,
    sections: [
      {
        step: 'Step 1',
        title: 'Register and verify your account',
        details: [
          'Open the registration page and enter your name, email address, phone number, and a strong password.',
          'Check your email inbox for the verification link and complete verification before signing in.',
          'All self-registered accounts are assigned the PATIENT role by default.'
        ]
      },
      {
        step: 'Step 2',
        title: 'Sign in with password, Email OTP, or Google',
        details: [
          'You can log in using your email and password, request a short-lived Email OTP code, or use Google Sign-In.',
          'Never share your password or OTP codes with anyone.'
        ]
      },
      {
        step: 'Step 3',
        title: 'Check authorization status and history',
        details: [
          'From your Patient Dashboard, review active, pending, approved, and completed authorizations.',
          'Open Authorizations to see timeline updates, assigned status, and any reviewer messages.'
        ]
      },
      {
        step: 'Step 4',
        title: 'Upload documents & respond to additional document requests',
        details: [
          'When additional information is requested, open the notification or case detail page to see the exact document name and reason.',
          'Upload a PDF file (up to 10 MB) under the requested category. Once uploaded, the request is automatically marked as fulfilled.',
          'Optionally connect your personal Google Drive from Documents to store files you choose to sync.'
        ]
      },
      {
        step: 'Step 5',
        title: 'Manage profile, notifications, and appearance theme',
        details: [
          'Visit My Profile to update your date of birth, address, emergency contact, phone number, and profile photo.',
          'Toggle email notifications for document requests, uploads, status updates, and announcements.',
          'Switch between Light (default), Dark, and System Default themes from the header or My Profile.'
        ]
      }
    ]
  },
  {
    key: 'DOCTOR',
    label: 'Doctor',
    subtitle: 'Submit new prior authorization requests, attach clinical justifications, and respond to payer inquiries.',
    icon: <Stethoscope className="w-4 h-4" />,
    sections: [
      {
        step: 'Step 1',
        title: 'Obtain authorized doctor access',
        details: [
          'Doctor accounts are provisioned or promoted by a platform administrator; roles cannot be self-assigned during registration.',
          'Sign in using your registered email password, Email OTP, or linked Google account.'
        ]
      },
      {
        step: 'Step 2',
        title: 'Complete your clinical profile',
        details: [
          'Open My Profile to maintain your specialization, department, qualification, and medical license details.',
          'Ensure your contact email is verified to receive timely document request alerts.'
        ]
      },
      {
        step: 'Step 3',
        title: 'Submit a prior authorization request',
        details: [
          'Click New Authorization from your Doctor Dashboard or sidebar.',
          'Provide patient details, ICD-10 diagnosis code, CPT procedure code, urgency tier, and clinical justification.',
          'Submit to trigger automated intake validation and place the case into the review pipeline.'
        ]
      },
      {
        step: 'Step 4',
        title: 'Upload supporting medical PDFs',
        details: [
          'Attach prescriptions, imaging reports, lab results, referrals, or clinical justification PDFs (up to 10 MB each).',
          'Use clear document categories so automated verification and reviewers can match records quickly.'
        ]
      },
      {
        step: 'Step 5',
        title: 'Respond to additional document requests & monitor status',
        details: [
          'Review pending document requests listed on each authorization case and upload missing PDFs directly.',
          'Track status transitions from submitted through review, approval, scheduling, or appeal.'
        ]
      },
      {
        step: 'Step 6',
        title: 'Theme and notification preferences',
        details: [
          'Customize Light, Dark, or System Default theme in the top header or My Profile.',
          'Configure which workflow email alerts are sent to your inbox.'
        ]
      }
    ]
  },
  {
    key: 'REVIEWER_STAFF',
    label: 'Reviewer / Hospital Staff',
    subtitle: 'Prioritize cases in the Smart Queue, request missing clinical records, and schedule approved treatments.',
    icon: <Building2 className="w-4 h-4" />,
    sections: [
      {
        step: 'Step 1',
        title: 'Access assigned operational tools',
        details: [
          'Hospital Staff and Insurance Reviewer roles are assigned by an administrator based on operational duties.',
          'Sign in using your registered credentials, Email OTP, or Google Sign-In.'
        ]
      },
      {
        step: 'Step 2',
        title: 'Use the Smart Queue',
        details: [
          'Open Smart Queue to view cases ranked by urgency, waiting time, appointment proximity, and SLA deadline pressure.',
          'Filter and search requests by priority tier, status, payer, or PA number.'
        ]
      },
      {
        step: 'Step 3',
        title: 'Inspect documents and request missing information',
        details: [
          'Open an authorization to verify uploaded PDFs, ICD-10/CPT coding consistency, and automated completeness notes.',
          'If critical records are missing, submit an Additional Document Request specifying document name, category, reason, and due date.'
        ]
      },
      {
        step: 'Step 4',
        title: 'Schedule approved treatments (Hospital Staff)',
        details: [
          'Open Treatment Scheduling to inspect approved and scheduled authorizations.',
          'Use the Schedule action to confirm treatment date and time and update patient readiness.'
        ]
      },
      {
        step: 'Step 5',
        title: 'Maintain profile, Google Sheets export, and theme',
        details: [
          'Keep organization contact information updated in My Profile.',
          'If enabled for your role, export status summaries to Google Sheets without exposing medical PDF files.',
          'Adjust Light/Dark/System theme and email preferences anytime.'
        ]
      }
    ]
  },
  {
    key: 'ADMIN',
    label: 'Admin',
    subtitle: 'Manage user accounts, RBAC roles, audit logs, queue/SLA settings, and email notification delivery.',
    icon: <Shield className="w-4 h-4" />,
    sections: [
      {
        step: 'Step 1',
        title: 'User provisioning and role governance',
        details: [
          'Open Admin Users to view, filter, create, activate, suspend, or deactivate user accounts.',
          'Assign PATIENT, DOCTOR, HOSPITAL_STAFF, INSURANCE_REVIEWER, or ADMIN roles securely on the backend.',
          'Use Roles & Permissions to inspect and manage module-level authorization rules.'
        ]
      },
      {
        step: 'Step 2',
        title: 'Monitor audit logs and document access',
        details: [
          'Review Audit Logs for authentication events, role assignments, configuration updates, and authorization decisions.',
          'All privileged actions record actor identity, role, timestamp, and affected record.'
        ]
      },
      {
        step: 'Step 3',
        title: 'Configure queue rules, SLA targets, and policies',
        details: [
          'Adjust urgency weights, SLA hour targets (emergency, urgent, routine), and security policies in Admin Settings.',
          'Changes apply immediately to Smart Queue scoring across the platform.'
        ]
      },
      {
        step: 'Step 4',
        title: 'Track email notifications and announcements',
        details: [
          'Use Email Notifications to review delivery status (sent, failed, pending, skipped), inspect safe error summaries, and trigger retries.',
          'Publish role-targeted platform announcements with optional email delivery.'
        ]
      },
      {
        step: 'Step 5',
        title: 'Manage support tickets and workspace integrations',
        details: [
          'Review submitted user support tickets from Contact Support and update ticket statuses (OPEN, IN_REVIEW, RESOLVED).',
          'Inspect live database schema metadata and manage Google Drive / Google Sheets integration status.'
        ]
      }
    ]
  }
];

function defaultGuideRole(role?: string): GuideRoleKey {
  if (role === 'DOCTOR') return 'DOCTOR';
  if (role === 'HOSPITAL_STAFF' || role === 'INSURANCE_REVIEWER') return 'REVIEWER_STAFF';
  if (role === 'ADMIN') return 'ADMIN';
  return 'PATIENT';
}

export const UserGuidePage: React.FC = () => {
  const { isAuthenticated, currentRole } = useAuthFlow();
  const [selectedRole, setSelectedRole] = useState<GuideRoleKey>(() =>
    isAuthenticated ? defaultGuideRole(currentRole) : 'PATIENT'
  );

  const activeGuide = ROLE_GUIDES.find(g => g.key === selectedRole) || ROLE_GUIDES[0];

  return (
    <InfoPageLayout
      title="User Guide"
      description="Step-by-step instructions tailored to each AuthFlow AI role, covering onboarding, authorizations, documents, profile settings, and themes."
      breadcrumbGroup="Resources"
      icon={<BookOpen className="w-5 h-5" />}
    >
      {/* Role Selector Tabs */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2 shadow-2xs flex flex-wrap gap-2">
        {ROLE_GUIDES.map(guide => {
          const isActive = guide.key === selectedRole;
          return (
            <button
              key={guide.key}
              type="button"
              onClick={() => setSelectedRole(guide.key)}
              className={`flex-1 min-w-[160px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                isActive
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {guide.icon}
              <span>{guide.label}</span>
            </button>
          );
        })}
      </div>

      {/* Role Summary Banner */}
      <div className="bg-teal-50 border border-teal-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-teal-800">
            {activeGuide.icon}
            <h3 className="text-base font-bold text-slate-900">{activeGuide.label} Workflow Guide</h3>
          </div>
          <p className="text-sm text-slate-700">{activeGuide.subtitle}</p>
        </div>
        <Link
          to="/contact"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors shrink-0"
        >
          <span>Need help? Contact Support</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Step-by-Step Cards */}
      <div className="space-y-4">
        {activeGuide.sections.map(section => (
          <section
            key={section.step}
            className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-3"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                {section.step}
              </span>
              <h3 className="text-base font-bold text-slate-900">{section.title}</h3>
            </div>
            <ul className="space-y-2 pt-1">
              {section.details.map(line => (
                <li key={line} className="flex items-start gap-2.5 text-sm text-slate-700 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-1" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {/* Cross-links */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-5">
        <p className="text-xs text-slate-600">
          Looking for quick answers on OTP expiration, supported file formats, or theme settings?
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/help"
            className="text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline"
          >
            Browse Help Center
          </Link>
          <span className="text-slate-300">|</span>
          <Link
            to="/faq"
            className="text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline"
          >
            Read FAQs
          </Link>
        </div>
      </div>
    </InfoPageLayout>
  );
};
