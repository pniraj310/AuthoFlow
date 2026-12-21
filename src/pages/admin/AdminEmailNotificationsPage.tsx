import React, { useState, useEffect, useCallback } from 'react';
import { AuthService } from '../../services/authService';
import { EmailNotificationLogEntry } from '../../types';
import {
  Mail,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
  SkipForward,
  RotateCcw,
  Loader2,
  Filter
} from 'lucide-react';

const STATUS_FILTERS = ['ALL', 'SENT', 'FAILED', 'PENDING', 'SKIPPED'] as const;

const EVENT_TYPES = [
  'ALL',
  'WELCOME',
  'ADDITIONAL_DOCUMENT_REQUEST',
  'DOCUMENT_UPLOAD_CONFIRMATION',
  'REVIEWER_DOCUMENT_UPLOADED',
  'AUTHORIZATION_STATUS_UPDATE',
  'ANNOUNCEMENT',
  'SECURITY_ALERT'
] as const;

export const AdminEmailNotificationsPage: React.FC = () => {
  const [items, setItems] = useState<EmailNotificationLogEntry[]>([]);
  const [counts, setCounts] = useState({ SENT: 0, FAILED: 0, PENDING: 0, SKIPPED: 0 });
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [eventFilter, setEventFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [processingAll, setProcessingAll] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await AuthService.fetchEmailNotificationLogs({
        status: statusFilter,
        eventType: eventFilter
      });
      setItems(data.items || []);
      setCounts(data.counts || { SENT: 0, FAILED: 0, PENDING: 0, SKIPPED: 0 });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to load email notification logs.' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, eventFilter]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleRetryOne = async (id: string) => {
    setRetryingId(id);
    setFeedback(null);
    try {
      const res = await AuthService.retryEmailNotification(id);
      setFeedback({
        type: res.sent ? 'success' : 'error',
        text: res.sent
          ? 'Email delivery succeeded.'
          : `Retry attempt failed: ${res.error || res.status}`
      });
      await loadLogs();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to retry email notification.' });
    } finally {
      setRetryingId(null);
    }
  };

  const handleProcessRetries = async () => {
    setProcessingAll(true);
    setFeedback(null);
    try {
      const res = await AuthService.processEmailRetries();
      setFeedback({
        type: 'success',
        text: `Processed ${res.checked} eligible record(s): ${res.sent} sent, ${res.failed} failed.`
      });
      await loadLogs();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to process pending retries.' });
    } finally {
      setProcessingAll(false);
    }
  };

  const statusBadge = (status: EmailNotificationLogEntry['status']) => {
    if (status === 'SENT') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 border border-emerald-200 text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Sent
        </span>
      );
    }
    if (status === 'FAILED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-700">
          <AlertCircle className="w-3.5 h-3.5" />
          Failed
        </span>
      );
    }
    if (status === 'SKIPPED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-slate-100 border border-slate-200 text-slate-600">
          <SkipForward className="w-3.5 h-3.5" />
          Skipped
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 border border-amber-200 text-amber-800">
        <Clock className="w-3.5 h-3.5" />
        Pending
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-bold text-slate-900 flex items-center gap-2.5">
            <Mail className="w-6 h-6 text-teal-600" />
            <span>Email Notifications</span>
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Monitor Gmail SMTP delivery status, prevent duplicate dispatches, and safely retry failed emails.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadLogs()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleProcessRetries}
            disabled={processingAll || counts.FAILED + counts.PENDING === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer disabled:opacity-50"
          >
            {processingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
            <span>Process Pending Retries</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`animate-feedback-pop flex items-start gap-2.5 p-3.5 rounded-xl border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Delivery Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="interactive-card bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Sent</div>
          <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">{counts.SENT}</div>
        </div>
        <div className="interactive-card bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Failed</div>
          <div className="text-2xl font-bold text-rose-700 tabular-nums mt-1">{counts.FAILED}</div>
        </div>
        <div className="interactive-card bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Pending</div>
          <div className="text-2xl font-bold text-amber-700 tabular-nums mt-1">{counts.PENDING}</div>
        </div>
        <div className="interactive-card bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Skipped</div>
          <div className="text-2xl font-bold text-slate-600 tabular-nums mt-1">{counts.SKIPPED}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <Filter className="w-4 h-4 text-teal-600" />
          <span>Filters:</span>
        </div>

        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          aria-label="Filter by delivery status"
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30"
        >
          {STATUS_FILTERS.map(s => (
            <option key={s} value={s}>
              Status: {s}
            </option>
          ))}
        </select>

        <select
          value={eventFilter}
          onChange={e => setEventFilter(e.target.value)}
          aria-label="Filter by event type"
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30"
        >
          {EVENT_TYPES.map(ev => (
            <option key={ev} value={ev}>
              Event: {ev.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      </div>

      {/* Logs Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map(n => (
              <div key={n} className="h-10 rounded-lg skeleton-shimmer" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <Mail className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="text-base font-semibold text-slate-800">No email logs match these filters</h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Welcome emails, document requests, upload confirmations, and authorization status updates appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Recipient</th>
                  <th className="py-3 px-4">Event</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Attempts</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map(row => (
                  <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{row.recipientName || 'Recipient'}</div>
                      <div className="text-xs text-slate-500 font-mono">{row.recipientEmail}</div>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-slate-700">
                      {row.eventType.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-4 max-w-[260px]">
                      <div className="text-slate-800 truncate" title={row.subject}>
                        {row.subject}
                      </div>
                      {row.lastError && (
                        <div className="text-xs text-rose-700 truncate mt-0.5" title={row.lastError}>
                          {row.lastError}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">{statusBadge(row.status)}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                      {row.attempts}/{row.maxAttempts}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {new Date(row.sentAt || row.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {row.status === 'FAILED' || row.status === 'PENDING' ? (
                        <button
                          type="button"
                          disabled={retryingId === row.id}
                          onClick={() => void handleRetryOne(row.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer disabled:opacity-60"
                        >
                          {retryingId === row.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5" />
                          )}
                          <span>Retry</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
