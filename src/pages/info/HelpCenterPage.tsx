import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { InfoPageLayout } from '../../components/common/InfoPageLayout';
import {
  HelpCircle,
  Search,
  UserPlus,
  KeyRound,
  UserCog,
  ClipboardCheck,
  FileUp,
  HardDrive,
  Bell,
  SlidersHorizontal,
  ArrowRight,
  BookOpen,
  MessageSquare,
  Mail
} from 'lucide-react';

interface HelpCategory {
  id: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  articles: { title: string; summary: string }[];
  relatedLink?: { label: string; to: string };
}

const HELP_CATEGORIES: HelpCategory[] = [
  {
    id: 'account',
    title: 'Account and registration',
    description: 'Creating a patient account, email verification, and understanding assigned roles.',
    icon: <UserPlus className="w-5 h-5" />,
    articles: [
      {
        title: 'Registering a new patient account',
        summary:
          'New self-registered accounts receive the PATIENT role by default. Use the registration page, provide a valid email address, and verify it before signing in.'
      },
      {
        title: 'Verifying your email address',
        summary:
          'Open the verification link sent to your inbox after registering. If you do not see the message, check your spam folder or request a fresh verification link from the login screen.'
      },
      {
        title: 'Obtaining clinical or staff access',
        summary:
          'Doctor, Hospital Staff, Insurance Reviewer, and Administrator roles cannot be self-assigned. Contact your platform administrator to request role assignment.'
      }
    ],
    relatedLink: { label: 'Read the User Guide', to: '/user-guide' }
  },
  {
    id: 'login',
    title: 'Login and authentication',
    description: 'Signing in with password, Email OTP, Google Sign-In, and password resets.',
    icon: <KeyRound className="w-5 h-5" />,
    articles: [
      {
        title: 'Signing in with Email OTP',
        summary:
          'Every eligible registered user with a verified email can request a one-time passcode. Codes expire after a short window, are single-use, and enforce resend cooldowns and attempt limits.'
      },
      {
        title: 'Using Google Sign-In',
        summary:
          'Sign in with the Google account linked to your registered email address. If your email is not yet registered, new accounts are provisioned with the default PATIENT role.'
      },
      {
        title: 'Resetting a forgotten password',
        summary:
          'Select Forgot Password on the sign-in screen to receive a time-limited reset link via email. Once inside your account, you can also update your password anytime.'
      }
    ],
    relatedLink: { label: 'View Authentication FAQs', to: '/faq' }
  },
  {
    id: 'profile',
    title: 'User profile management',
    description: 'Updating contact details, role-specific fields, profile photos, and email address.',
    icon: <UserCog className="w-5 h-5" />,
    articles: [
      {
        title: 'Editing personal and role-specific information',
        summary:
          'Open My Profile to update your full name, phone number, date of birth, address, and role fields such as emergency contact, medical license details, or organization contact info.'
      },
      {
        title: 'Uploading or removing a profile picture',
        summary:
          'Upload a supported image directly from My Profile. You can replace or remove your photo at any time; your registered role and email permissions remain protected.'
      }
    ]
  },
  {
    id: 'authorizations',
    title: 'Authorization management',
    description: 'Submitting requests, reviewing clinical coding, status transitions, and SLA deadlines.',
    icon: <ClipboardCheck className="w-5 h-5" />,
    articles: [
      {
        title: 'Tracking request status and priority',
        summary:
          'Open Authorizations to search and filter cases by status, urgency tier, or PA number. Reviewers also see priority scores calculated from urgency, wait time, and SLA proximity.'
      },
      {
        title: 'Responding to additional document requests',
        summary:
          'When a reviewer requests extra documentation, the request appears on the authorization detail page and triggers an alert. Upload the requested PDF directly to mark it fulfilled.'
      },
      {
        title: 'Scheduling approved treatments',
        summary:
          'Hospital staff and administrators can schedule confirmed treatment dates for approved cases in the Treatment Scheduling workspace.'
      }
    ]
  },
  {
    id: 'documents',
    title: 'Document uploads',
    description: 'Uploading, previewing, downloading, and deleting private PDF medical records.',
    icon: <FileUp className="w-5 h-5" />,
    articles: [
      {
        title: 'Supported file format and size limit',
        summary:
          'Medical records must be uploaded in PDF format (.pdf) up to 10 MB per file. Select the appropriate document category and associate it with an authorization whenever applicable.'
      },
      {
        title: 'Private storage and access control',
        summary:
          'Uploaded PDFs are never exposed via public links. Only the document owner, authorized care/review roles assigned to the case, and administrators can preview or download files.'
      }
    ]
  },
  {
    id: 'google-drive',
    title: 'Google Drive integration',
    description: 'Connecting your personal Google Drive for optional file storage and Sheets exports.',
    icon: <HardDrive className="w-5 h-5" />,
    articles: [
      {
        title: 'Connecting Google Drive',
        summary:
          'From the Documents page, connect your personal Google account using the OAuth consent popup. AuthFlow AI requests file-level access only to store documents you choose to upload.'
      },
      {
        title: 'Exporting summaries to Google Sheets',
        summary:
          'Authorized staff and administrators can export authorization status summaries to their own Google Sheets without sending sensitive medical PDF attachments.'
      },
      {
        title: 'Disconnecting an integration',
        summary:
          'You may disconnect Google Drive or Google Sheets at any time from your integration settings. Temporary OAuth access tokens are kept in memory and never stored in plaintext.'
      }
    ]
  },
  {
    id: 'notifications',
    title: 'Notifications and email',
    description: 'Managing in-app alerts, email notification preferences, and delivery troubleshooting.',
    icon: <Bell className="w-5 h-5" />,
    articles: [
      {
        title: 'Choosing which emails you receive',
        summary:
          'Visit My Profile to toggle email notifications for document requests, document uploads, authorization status updates, and platform announcements.'
      },
      {
        title: 'Privacy in email alerts',
        summary:
          'Outbound emails notify you of workflow events without attaching medical PDFs or including sensitive clinical details. Always sign in to view case records securely.'
      },
      {
        title: 'Not receiving OTP or notification emails',
        summary:
          'Verify your spam/junk folder, confirm the email matches your registered account, and wait for the resend cooldown before trying again. Contact Support if the issue persists.'
      }
    ]
  },
  {
    id: 'dashboard',
    title: 'Dashboard and settings',
    description: 'Customizing appearance themes, collapsible sidebar navigation, and mobile usage.',
    icon: <SlidersHorizontal className="w-5 h-5" />,
    articles: [
      {
        title: 'Switching between Light, Dark, and System themes',
        summary:
          'AuthFlow AI defaults to Light (white) before login. Once signed in, use the theme switcher in the top header or My Profile to persist your preference across devices.'
      },
      {
        title: 'Collapsing the left navigation sidebar',
        summary:
          'Click the three-line menu icon in the top-left header to expand the workspace width. Your desktop preference is remembered while navigating, and mobile opens a slide-out drawer.'
      }
    ]
  }
];

export const HelpCenterPage: React.FC = () => {
  const [query, setQuery] = useState('');

  const filteredCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return HELP_CATEGORIES;
    return HELP_CATEGORIES.map(category => {
      const categoryMatches =
        category.title.toLowerCase().includes(q) ||
        category.description.toLowerCase().includes(q);
      const matchingArticles = category.articles.filter(
        a =>
          a.title.toLowerCase().includes(q) ||
          a.summary.toLowerCase().includes(q)
      );
      if (categoryMatches) return category;
      if (matchingArticles.length > 0) {
        return { ...category, articles: matchingArticles };
      }
      return null;
    }).filter((item): item is HelpCategory => item !== null);
  }, [query]);

  return (
    <InfoPageLayout
      title="Help Center"
      description="Browse step-by-step guidance across accounts, authentication, prior authorizations, documents, integrations, notifications, and workspace settings."
      breadcrumbGroup="Resources"
      icon={<HelpCircle className="w-5 h-5" />}
    >
      {/* Search Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
        <label htmlFor="help-search" className="block text-xs font-semibold text-slate-700 mb-2">
          Search help topics
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="help-search"
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search by keyword (e.g., OTP, PDF, Google Drive, theme, role)..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 transition-all"
          />
        </div>
        {query.trim() && (
          <p className="text-xs text-slate-500 mt-2">
            Showing {filteredCategories.length}{' '}
            {filteredCategories.length === 1 ? 'category' : 'categories'} matching &ldquo;{query.trim()}&rdquo;.
          </p>
        )}
      </div>

      {/* Category Grid */}
      {filteredCategories.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800">No matching help topics found.</p>
          <p className="text-xs text-slate-500">
            Try a different keyword, browse the FAQ, or contact support directly.
          </p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="px-4 py-2 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer transition-colors"
          >
            Clear search
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredCategories.map(category => (
            <section
              key={category.id}
              id={category.id}
              className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs flex flex-col justify-between gap-4 hover:border-teal-300 transition-colors"
            >
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
                    {category.icon}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900">{category.title}</h3>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      {category.description}
                    </p>
                  </div>
                </div>

                <ul className="space-y-3 border-t border-slate-100 pt-4">
                  {category.articles.map(article => (
                    <li key={article.title} className="space-y-1">
                      <p className="text-sm font-semibold text-slate-800">{article.title}</p>
                      <p className="text-xs text-slate-600 leading-relaxed">{article.summary}</p>
                    </li>
                  ))}
                </ul>
              </div>

              {category.relatedLink && (
                <div className="pt-2 border-t border-slate-100">
                  <Link
                    to={category.relatedLink.to}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800 transition-colors"
                  >
                    <span>{category.relatedLink.label}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Quick Action Footer Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Link
          to="/user-guide"
          className="bg-white border border-slate-200 rounded-xl p-5 hover:border-teal-300 transition-colors group space-y-1.5"
        >
          <div className="flex items-center gap-2 text-teal-700">
            <BookOpen className="w-4 h-4" />
            <span className="text-sm font-bold text-slate-900 group-hover:text-teal-700 transition-colors">
              User Guide
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Role-specific walkthroughs for patients, doctors, reviewers, and admins.
          </p>
        </Link>

        <Link
          to="/faq"
          className="bg-white border border-slate-200 rounded-xl p-5 hover:border-teal-300 transition-colors group space-y-1.5"
        >
          <div className="flex items-center gap-2 text-teal-700">
            <MessageSquare className="w-4 h-4" />
            <span className="text-sm font-bold text-slate-900 group-hover:text-teal-700 transition-colors">
              Frequently Asked Questions
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Quick answers to common login, upload, privacy, and workflow questions.
          </p>
        </Link>

        <Link
          to="/contact"
          className="bg-white border border-slate-200 rounded-xl p-5 hover:border-teal-300 transition-colors group space-y-1.5"
        >
          <div className="flex items-center gap-2 text-teal-700">
            <Mail className="w-4 h-4" />
            <span className="text-sm font-bold text-slate-900 group-hover:text-teal-700 transition-colors">
              Contact Support
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Submit a tracked support ticket and receive a unique reference number.
          </p>
        </Link>
      </div>
    </InfoPageLayout>
  );
};
