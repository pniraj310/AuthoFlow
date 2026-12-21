import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { InfoPageLayout } from '../../components/common/InfoPageLayout';
import {
  MessageSquare,
  Search,
  ChevronDown,
  ArrowRight
} from 'lucide-react';

interface FaqItem {
  id: string;
  category: string;
  question: string;
  answer: string;
}

const FAQ_CATEGORIES = [
  'All',
  'Accounts & Login',
  'Authorizations',
  'Documents & Google',
  'Privacy & Security',
  'Notifications & Theme'
];

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'sign-in',
    category: 'Accounts & Login',
    question: 'How do I sign in to AuthFlow AI?',
    answer:
      'Registered users can sign in using their email and password, Email OTP verification, or Google Sign-In. All authentication requests are verified securely on the backend.'
  },
  {
    id: 'otp-missing',
    category: 'Accounts & Login',
    question: 'Why am I not receiving my OTP email?',
    answer:
      'Every eligible registered user with a valid, verified email address can request an Email OTP. If you do not see the email, check your spam or junk folder, confirm you entered the exact registered email address, and wait for the resend cooldown timer to finish before requesting another code. If the issue persists, submit a ticket through Contact Support.'
  },
  {
    id: 'role-permissions',
    category: 'Accounts & Login',
    question: 'Who assigns and manages user roles and permissions?',
    answer:
      'New self-registered accounts automatically receive the PATIENT role. Clinical and operational roles (Doctor, Hospital Staff, Insurance Reviewer, and Admin) are assigned and enforced strictly on the backend by authorized platform administrators.'
  },
  {
    id: 'reset-password',
    category: 'Accounts & Login',
    question: 'How do I reset a forgotten password?',
    answer:
      'Click Forgot Password on the login page and enter your registered email address. If eligible, you will receive a time-limited reset link. Once signed in, you can also update your password anytime from your account security page.'
  },
  {
    id: 'update-profile',
    category: 'Accounts & Login',
    question: 'How do I update my profile and picture?',
    answer:
      'Open My Profile from the sidebar or header menu. You can upload, replace, or remove your profile picture, update your name, phone number, date of birth, address, and maintain role-specific information such as emergency contact or medical license details.'
  },
  {
    id: 'doc-formats',
    category: 'Documents & Google',
    question: 'What document file types and sizes are supported?',
    answer:
      'Medical documents must be uploaded as PDF files (.pdf) up to 10 MB per file. Assign the matching document category (for example, Prescription, Lab Report, Imaging Report, or Clinical Justification) and link it to the relevant authorization when applicable.'
  },
  {
    id: 'doc-privacy',
    category: 'Privacy & Security',
    question: 'Are uploaded medical documents kept private?',
    answer:
      'Yes. Uploaded PDFs are stored privately and are never exposed via public share links. Access is restricted strictly to the document owner, authorized care or review roles associated with the authorization, and platform administrators. Every access action is audit-logged.'
  },
  {
    id: 'google-drive',
    category: 'Documents & Google',
    question: 'How does Google Drive and Google Sheets integration work?',
    answer:
      'You can optionally connect your own Google account via a client-side OAuth consent popup to store PDFs in your personal Google Drive folder (drive.file scope) or export non-PHI status summaries to Google Sheets. Temporary Google access tokens are held in memory only and you can disconnect anytime.'
  },
  {
    id: 'additional-doc-request',
    category: 'Authorizations',
    question: 'What should I do when additional documents are requested?',
    answer:
      'Open the authorization detail page or follow the alert from your notifications bell. Review the requested document name, category, reason, and due date, then upload the requested PDF file directly. Submitting the file fulfills the request and notifies the requesting reviewer.'
  },
  {
    id: 'change-theme',
    category: 'Notifications & Theme',
    question: 'How do I change the application theme?',
    answer:
      'AuthFlow AI defaults to a clean Light (white) theme before login. After signing in, use the theme switcher button in the top navigation bar or visit My Profile to choose Light, Dark, or System Default. Your choice is saved to your account preferences.'
  },
  {
    id: 'email-prefs',
    category: 'Notifications & Theme',
    question: 'Can I control which email notifications I receive?',
    answer:
      'Yes. Under My Profile, you can enable or disable email alerts for document requests, document uploads, authorization status updates, and platform announcements. Notification emails never include medical PDF attachments or sensitive clinical details.'
  },
  {
    id: 'contact-help',
    category: 'Notifications & Theme',
    question: 'How do I reach support for a technical or account issue?',
    answer:
      'Visit the Contact Support page to submit a validated support request. You will receive a unique ticket reference number (SUP-YYYYMMDD-XXXXXX), and authenticated users can track submitted requests right on the page.'
  }
];

export const FaqPage: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({ 'sign-in': true });

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FAQ_ITEMS.filter(item => {
      const catMatch = activeCategory === 'All' || item.category === activeCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, activeCategory]);

  const toggleItem = (id: string) => {
    setOpenIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <InfoPageLayout
      title="Frequently Asked Questions"
      description="Find quick, clear answers about signing in, OTP delivery, medical document uploads, Google Drive integration, privacy, and workspace settings."
      breadcrumbGroup="Resources"
      icon={<MessageSquare className="w-5 h-5" />}
    >
      {/* Search + Category Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search frequently asked questions"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search questions (e.g., OTP, PDF, theme, Drive, roles)..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 transition-all"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {FAQ_CATEGORIES.map(category => {
            const selected = activeCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setActiveCategory(category)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  selected
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      </div>

      {/* Accordion List */}
      {filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800">No FAQs matched your search.</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setActiveCategory('All');
            }}
            className="px-4 py-2 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map(item => {
            const isOpen = Boolean(openIds[item.id]);
            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs transition-colors hover:border-slate-300"
              >
                <button
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  aria-expanded={isOpen}
                  aria-controls={`faq-panel-${item.id}`}
                  className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-slate-50/70 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                      {item.category}
                    </span>
                    <p className="text-sm sm:text-base font-semibold text-slate-900">
                      {item.question}
                    </p>
                  </div>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-500 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-teal-600' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div
                    id={`faq-panel-${item.id}`}
                    className="px-6 pb-5 pt-1 text-sm text-slate-600 leading-relaxed border-t border-slate-100"
                  >
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Support Callout */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-900">Still have a question?</h3>
          <p className="text-xs text-slate-600">
            Submit a support request and our platform team will follow up via email.
          </p>
        </div>
        <Link
          to="/contact"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors shrink-0"
        >
          <span>Contact Support</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </InfoPageLayout>
  );
};
