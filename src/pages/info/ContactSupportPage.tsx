import React, { useCallback, useEffect, useState } from 'react';
import { InfoPageLayout } from '../../components/common/InfoPageLayout';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { AuthService } from '../../services/authService';
import { SupportTicketCategory, SupportTicketRecord } from '../../types';
import {
  Mail,
  Send,
  CheckCircle2,
  Copy,
  Check,
  AlertCircle,
  ShieldAlert,
  Clock,
  RefreshCw
} from 'lucide-react';

const SUPPORT_EMAIL = 'authflowai.platform@gmail.com';

const CATEGORY_OPTIONS: { value: SupportTicketCategory; label: string }[] = [
  { value: 'ACCOUNT_LOGIN', label: 'Account & Login / OTP' },
  { value: 'AUTHORIZATION_WORKFLOW', label: 'Authorization Workflow' },
  { value: 'DOCUMENT_UPLOAD', label: 'Document Uploads (PDF)' },
  { value: 'GOOGLE_INTEGRATION', label: 'Google Drive / Sheets Integration' },
  { value: 'NOTIFICATIONS_EMAIL', label: 'Notifications & Email' },
  { value: 'TECHNICAL_ISSUE', label: 'Technical Issue' },
  { value: 'GENERAL_INQUIRY', label: 'General Inquiry' }
];

const STATUS_BADGE: Record<'OPEN' | 'IN_REVIEW' | 'RESOLVED', string> = {
  OPEN: 'bg-blue-50 text-blue-700 border-blue-200',
  IN_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200'
};

export const ContactSupportPage: React.FC = () => {
  const { isAuthenticated, currentUser, currentRole } = useAuthFlow();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicketCategory>('GENERAL_INQUIRY');
  const [authorizationRef, setAuthorizationRef] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // Honeypot anti-spam field

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<{
    ticketRef: string;
    emailStatus: string | null;
    message: string;
  } | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated && currentUser) {
      const name = `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim();
      setFullName(prev => prev || name || currentUser.username || '');
      setEmail(prev => prev || currentUser.email || '');
    }
  }, [isAuthenticated, currentUser]);

  const loadTickets = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingTickets(true);
    setTicketError(null);
    try {
      const list = await AuthService.fetchSupportTickets();
      setTickets(list);
    } catch (err: any) {
      setTicketError(err?.message || 'Unable to load support requests.');
    } finally {
      setLoadingTickets(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmittedRef(null);

    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (subject.trim().length < 3) {
      setErrorMsg('Please enter a short subject (at least 3 characters).');
      return;
    }
    if (message.trim().length < 15) {
      setErrorMsg('Please describe your issue in at least 15 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await AuthService.submitSupportTicket({
        fullName: fullName.trim(),
        email: email.trim(),
        subject: subject.trim(),
        category,
        message: message.trim(),
        authorizationRef: authorizationRef.trim() || undefined,
        website
      });
      setSubmittedRef({
        ticketRef: res.ticketRef,
        emailStatus: res.emailStatus,
        message: res.message
      });
      setSubject('');
      setAuthorizationRef('');
      setMessage('');
      if (isAuthenticated) {
        void loadTickets();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to submit your support request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRef = async (ref: string) => {
    try {
      await navigator.clipboard.writeText(ref);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleStatusChange = async (id: string, status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED') => {
    setUpdatingId(id);
    try {
      const updated = await AuthService.updateSupportTicketStatus(id, status);
      setTickets(prev => prev.map(t => (t.id === id ? updated : t)));
    } catch (err: any) {
      setTicketError(err?.message || 'Unable to update ticket status.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <InfoPageLayout
      title="Contact Support"
      description="Submit a tracked support request directly to the AuthFlow AI platform team. Every submission receives a unique ticket reference number."
      breadcrumbGroup="Resources"
      icon={<Mail className="w-5 h-5" />}
    >
      {/* Privacy Notice */}
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-900">
        <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Privacy reminder:</strong> Please do not paste passwords, OTP codes, full medical records, or sensitive patient health details into this form. Reference an authorization ID (e.g., PA-2026-1001) only when needed so an authorized administrator can locate the record safely.
        </p>
      </div>

      {/* Success Banner */}
      {submittedRef && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 space-y-3"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-1.5 min-w-0">
              <h3 className="text-base font-bold text-emerald-900">Support request received</h3>
              <p className="text-sm text-emerald-800">{submittedRef.message}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pl-8">
            <span className="font-mono text-sm font-bold px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900">
              {submittedRef.ticketRef}
            </span>
            <button
              type="button"
              onClick={() => handleCopyRef(submittedRef.ticketRef)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-lg cursor-pointer transition-colors"
            >
              {copiedRef ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedRef ? 'Copied' : 'Copy reference'}</span>
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Support Form */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-5"
        >
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-base font-bold text-slate-900">Submit a support ticket</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Fields marked with * are required.
              {isAuthenticated && ` Submitting as ${currentRole.replace('_', ' ')}.`}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Honeypot anti-spam field */}
          <div className="hidden" aria-hidden="true">
            <label htmlFor="support-website">Website</label>
            <input
              id="support-website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={e => setWebsite(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="support-name" className="block text-xs font-semibold text-slate-700">
                Full name *
              </label>
              <input
                id="support-name"
                type="text"
                required
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                placeholder="Jane Doe"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="support-email" className="block text-xs font-semibold text-slate-700">
                Email address *
              </label>
              <input
                id="support-email"
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="support-category" className="block text-xs font-semibold text-slate-700">
                Category *
              </label>
              <select
                id="support-category"
                value={category}
                onChange={e => setCategory(e.target.value as SupportTicketCategory)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500"
              >
                {CATEGORY_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="support-auth-ref" className="block text-xs font-semibold text-slate-700">
                Authorization reference (optional)
              </label>
              <input
                id="support-auth-ref"
                type="text"
                value={authorizationRef}
                onChange={e => setAuthorizationRef(e.target.value)}
                placeholder="e.g., PA-2026-1001"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="support-subject" className="block text-xs font-semibold text-slate-700">
              Subject *
            </label>
            <input
              id="support-subject"
              type="text"
              required
              maxLength={140}
              value={subject}
              onChange={e => setSubject(e.target.value)}
              placeholder="Brief summary of your question or issue"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="support-message" className="block text-xs font-semibold text-slate-700">
              Message *
            </label>
            <textarea
              id="support-message"
              required
              rows={5}
              maxLength={4000}
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Describe what happened, any error message shown, and what you were trying to do..."
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 resize-y"
            />
            <p className="text-[11px] text-slate-500 text-right">{message.length} / 4000</p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-500">
              Rate-limited to protect support delivery.
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'Submitting...' : 'Submit request'}</span>
            </button>
          </div>
        </form>

        {/* Direct Contact Info Sidebar */}
        <aside className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
            <h3 className="text-base font-bold text-slate-900">Direct email contact</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              You can also reach the configured platform support inbox directly:
            </p>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 text-xs font-semibold hover:bg-teal-100 transition-colors break-all"
            >
              <Mail className="w-4 h-4 text-teal-600 shrink-0" />
              <span>{SUPPORT_EMAIL}</span>
            </a>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-2.5">
            <div className="flex items-center gap-2 text-slate-900">
              <Clock className="w-4 h-4 text-teal-600" />
              <h3 className="text-sm font-bold">Helpful tips for faster resolution</h3>
            </div>
            <ul className="space-y-2 text-xs text-slate-600 list-disc pl-4 leading-relaxed">
              <li>Include the exact page name where the issue occurred.</li>
              <li>Copy any visible error message text (never passwords or OTPs).</li>
              <li>Add your authorization reference ID if related to a specific case.</li>
            </ul>
          </div>
        </aside>
      </div>

      {/* Authenticated User / Admin Submitted Tickets */}
      {isAuthenticated && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {currentRole === 'ADMIN' ? 'All submitted support tickets' : 'My submitted support requests'}
              </h3>
              <p className="text-xs text-slate-500">
                {currentRole === 'ADMIN'
                  ? 'Review and update ticket status across all users.'
                  : 'Track the status of requests submitted with your account.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadTickets()}
              disabled={loadingTickets}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTickets ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {ticketError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
              {ticketError}
            </p>
          )}

          {loadingTickets && tickets.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">Loading support tickets...</p>
          ) : tickets.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No support requests submitted yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 pr-4 font-semibold">Reference</th>
                    <th className="py-2.5 pr-4 font-semibold">Subject</th>
                    {currentRole === 'ADMIN' && (
                      <th className="py-2.5 pr-4 font-semibold">Requester</th>
                    )}
                    <th className="py-2.5 pr-4 font-semibold">Category</th>
                    <th className="py-2.5 pr-4 font-semibold">Status</th>
                    <th className="py-2.5 font-semibold">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tickets.map(ticket => (
                    <tr key={ticket.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
                        {ticket.ticketRef}
                      </td>
                      <td className="py-3 pr-4 text-slate-800 max-w-xs truncate">
                        {ticket.subject}
                      </td>
                      {currentRole === 'ADMIN' && (
                        <td className="py-3 pr-4 text-slate-600 whitespace-nowrap">
                          {ticket.fullName} ({ticket.email})
                        </td>
                      )}
                      <td className="py-3 pr-4 text-slate-600 whitespace-nowrap">
                        {ticket.category.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        {currentRole === 'ADMIN' ? (
                          <select
                            aria-label={`Status for ${ticket.ticketRef}`}
                            value={ticket.status}
                            disabled={updatingId === ticket.id}
                            onChange={e =>
                              void handleStatusChange(
                                ticket.id,
                                e.target.value as 'OPEN' | 'IN_REVIEW' | 'RESOLVED'
                              )
                            }
                            className="px-2 py-1 text-xs font-semibold rounded-md border border-slate-200 bg-white text-slate-800"
                          >
                            <option value="OPEN">OPEN</option>
                            <option value="IN_REVIEW">IN REVIEW</option>
                            <option value="RESOLVED">RESOLVED</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border font-semibold ${
                              STATUS_BADGE[ticket.status]
                            }`}
                          >
                            {ticket.status.replace('_', ' ')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-slate-500 whitespace-nowrap">
                        {new Date(ticket.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </InfoPageLayout>
  );
};
