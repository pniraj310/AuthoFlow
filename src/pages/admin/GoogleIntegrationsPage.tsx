import React, { useState, useEffect } from 'react';
import { AuthService } from '../../services/authService';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { GoogleIntegrationStatus, DocumentAuditLogEntry } from '../../types';
import {
  connectGoogleWorkspace,
  disconnectGoogleWorkspace,
  DRIVE_FILE_SCOPE,
  SHEETS_SCOPE,
  getWorkspaceAccessToken,
  getWorkspaceConnectedEmail,
  getWorkspaceConnectionState,
  hasWorkspaceScope,
  markWorkspaceTokenExpired
} from '../../lib/googleWorkspaceAuth';
import { GoogleWorkspaceButton } from '../../components/common/GoogleWorkspaceButton';
import {
  FileSpreadsheet,
  FileDown,
  RefreshCw,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Unplug,
  ShieldCheck,
  AlertTriangle,
  PlusCircle
} from 'lucide-react';

type SheetsUiState = 'NOT_CONNECTED' | 'CONNECTING' | 'CONNECTED' | 'EXPIRED' | 'FAILED';

export const GoogleIntegrationsPage: React.FC = () => {
  const { authorizations } = useAuthFlow();

  const [sheetsStatus, setSheetsStatus] = useState<GoogleIntegrationStatus | null>(null);
  const [auditLogs, setAuditLogs] = useState<DocumentAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [excelBusy, setExcelBusy] = useState(false);
  const [sheetsUiState, setSheetsUiState] = useState<SheetsUiState>('NOT_CONNECTED');
  const [sheetsError, setSheetsError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState<{ mode: 'sync' | 'replace' } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [sheetsRes, logs] = await Promise.all([
        AuthService.fetchGoogleSheetsInfo().catch(() => AuthService.fetchGoogleIntegrationStatus().then(s => ({ sheets: s.sheets }))),
        AuthService.fetchDocumentAuditLogs().catch(() => [])
      ]);
      const currentSheets = sheetsRes.sheets || null;
      setSheetsStatus(currentSheets);
      setAuditLogs(logs);

      const connState = getWorkspaceConnectionState(SHEETS_SCOPE);
      if (hasWorkspaceScope(SHEETS_SCOPE) && connState === 'CONNECTED') {
        setSheetsUiState('CONNECTED');
      } else if (currentSheets || connState === 'EXPIRED') {
        setSheetsUiState('EXPIRED');
      } else {
        setSheetsUiState('NOT_CONNECTED');
      }

      if (currentSheets) {
        setAutoSyncEnabled(Boolean(currentSheets.autoSyncEnabled));
        setDateFrom(currentSheets.filterDateFrom || '');
        setDateTo(currentSheets.filterDateTo || '');
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to load Google Sheets integration settings.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const filteredAuths = authorizations.filter(a => {
    const raw = a.requestedDate;
    if (!raw) return true;
    const ms = new Date(raw).getTime();
    if (dateFrom && ms < new Date(`${dateFrom}T00:00:00.000Z`).getTime()) return false;
    if (dateTo && ms > new Date(`${dateTo}T23:59:59.999Z`).getTime()) return false;
    return true;
  });

  const pendingCount = filteredAuths.filter(
    a => !['APPROVED', 'DENIED', 'COMPLETED', 'SCHEDULED'].includes(a.status)
  ).length;
  const approvedCount = filteredAuths.filter(a =>
    ['APPROVED', 'SCHEDULED', 'COMPLETED'].includes(a.status)
  ).length;
  const rejectedCount = filteredAuths.filter(a => a.status === 'DENIED').length;

  const ensureSheetsToken = async (): Promise<{ token: string; email?: string }> => {
    let token = getWorkspaceAccessToken();
    let email = getWorkspaceConnectedEmail() || undefined;
    if (!token || !hasWorkspaceScope(SHEETS_SCOPE)) {
      const conn = await connectGoogleWorkspace([DRIVE_FILE_SCOPE, SHEETS_SCOPE]);
      token = conn.accessToken;
      email = conn.email;
      setSheetsUiState('CONNECTED');
    }
    return { token, email };
  };

  const handleConnectSheets = async () => {
    setBusy(true);
    setSheetsUiState('CONNECTING');
    setSheetsError(null);
    setFeedback(null);
    try {
      await connectGoogleWorkspace([DRIVE_FILE_SCOPE, SHEETS_SCOPE]);
      setSheetsUiState('CONNECTED');
      setFeedback({
        type: 'success',
        text: 'Google Sheets connected for this session. You can now create or sync your Authorization Tracking Spreadsheet.'
      });
    } catch (err: any) {
      const msg = err.message || 'Google Sheets authorization was cancelled or failed.';
      setSheetsUiState('FAILED');
      setSheetsError(msg);
      setFeedback({ type: 'error', text: msg });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSpreadsheet = async (replace = false) => {
    setConfirmOverwrite(null);
    setBusy(true);
    setSheetsError(null);
    setFeedback(null);
    try {
      const { token, email } = await ensureSheetsToken();
      const res = await AuthService.createGoogleSheetsTracker(token, {
        dateFrom: dateFrom || null,
        dateTo: dateTo || null,
        replace,
        autoSyncEnabled,
        connectedEmail: email
      });
      setSheetsStatus(res.sheets);
      setSheetsUiState('CONNECTED');
      setFeedback({
        type: 'success',
        text: `Created "${res.sheets.spreadsheetName || 'AuthFlow AI Prior Authorization Tracker'}" and synced ${res.syncResult.totalRowsExported} live records across 4 tabs.`
      });
      await loadData();
    } catch (err: any) {
      if (err?.code === 'GOOGLE_TOKEN_EXPIRED' || err?.code === 'GOOGLE_TOKEN_MISSING') {
        markWorkspaceTokenExpired();
        setSheetsUiState('EXPIRED');
      } else if (err?.code !== 'SPREADSHEET_ALREADY_EXISTS') {
        setSheetsError(err.message || 'Unable to create Google Sheets tracking spreadsheet.');
      }
      setFeedback({ type: 'error', text: err.message || 'Unable to create Google Sheets tracking spreadsheet.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setConfirmOverwrite(null);
    setBusy(true);
    setSheetsError(null);
    setFeedback(null);
    try {
      const { token, email } = await ensureSheetsToken();
      const res = await AuthService.exportToGoogleSheets(token, {
        dateFrom: dateFrom || null,
        dateTo: dateTo || null,
        createNew: false,
        autoSyncEnabled,
        connectedEmail: email
      });
      setSheetsStatus(res.sheets);
      setSheetsUiState('CONNECTED');
      setFeedback({
        type: 'success',
        text: `Synced ${res.syncResult.totalRowsExported} records (${res.syncResult.createdCount} added, ${res.syncResult.updatedCount} updated — duplicates prevented).`
      });
      await loadData();
    } catch (err: any) {
      if (err?.code === 'GOOGLE_TOKEN_EXPIRED' || err?.code === 'GOOGLE_TOKEN_MISSING') {
        markWorkspaceTokenExpired();
        setSheetsUiState('EXPIRED');
      }
      const msg = err.message || 'Unable to sync authorization data to Google Sheets.';
      setSheetsError(msg);
      setFeedback({ type: 'error', text: msg });
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadExcel = async () => {
    setExcelBusy(true);
    setFeedback(null);
    try {
      const { blob, fileName } = await AuthService.downloadExcelWorkbook({
        dateFrom: dateFrom || null,
        dateTo: dateTo || null
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setFeedback({
        type: 'success',
        text: `Downloaded Excel workbook "${fileName}" with All Requests, Pending, Approved, and Rejected worksheets.`
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to generate Excel (.xlsx) workbook.' });
    } finally {
      setExcelBusy(false);
    }
  };

  const handleToggleAutoSync = async () => {
    const next = !autoSyncEnabled;
    setAutoSyncEnabled(next);
    if (!sheetsStatus?.spreadsheetId) return;
    try {
      const res = await AuthService.updateGoogleSheetsConfig({
        autoSyncEnabled: next,
        dateFrom: dateFrom || null,
        dateTo: dateTo || null
      });
      setSheetsStatus(res.sheets);
      setFeedback({
        type: 'success',
        text: next
          ? 'Auto-sync enabled for status updates while an admin Google Sheets session is active.'
          : 'Auto-sync disabled. Use Sync Now when you want to update the spreadsheet.'
      });
    } catch (err: any) {
      setAutoSyncEnabled(!next);
      setFeedback({ type: 'error', text: err.message || 'Unable to update auto-sync setting.' });
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    setSheetsError(null);
    setFeedback(null);
    try {
      await AuthService.disconnectGoogleSheets();
      await disconnectGoogleWorkspace();
      setSheetsStatus(null);
      setSheetsUiState('NOT_CONNECTED');
      setAutoSyncEnabled(false);
      setFeedback({
        type: 'success',
        text: 'Disconnected Google Sheets tracker metadata. Your existing spreadsheet remains untouched in your Google Drive.'
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to disconnect Google Sheets.' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-xs text-slate-500 gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
        <span>Loading Google Sheets &amp; Excel reporting console...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Google Sheets Sync &amp; Excel Exports</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Sync live prior authorizations to a cloud Google Sheet or download a standalone Excel (.xlsx) workbook anytime.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {sheetsUiState === 'CONNECTED' ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleDisconnect}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer disabled:opacity-60"
            >
              <Unplug className="w-3.5 h-3.5" />
              <span>Disconnect Google Sheets</span>
            </button>
          ) : (
            <GoogleWorkspaceButton
              label={
                sheetsUiState === 'EXPIRED'
                  ? 'Reconnect Google Sheets'
                  : sheetsUiState === 'FAILED'
                  ? 'Retry Connection'
                  : 'Connect Google Sheets'
              }
              onClick={handleConnectSheets}
              loading={busy}
            />
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-xs ${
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

      {/* Shared Date Range Filters & Live Counts */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">From Submission Date</label>
            <input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">To Submission Date</label>
            <input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
            />
          </div>
          <div className="text-[11px] text-slate-500 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            Both Google Sheets sync and Excel (.xlsx) download apply these filters and mask patient names (MRN/initials only).
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-[11px] text-slate-500">All Requests</div>
            <div className="text-lg font-bold font-mono text-slate-900">{filteredAuths.length}</div>
          </div>
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
            <div className="text-[11px] text-amber-800">Pending Tab</div>
            <div className="text-lg font-bold font-mono text-amber-900">{pendingCount}</div>
          </div>
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
            <div className="text-[11px] text-emerald-800">Approved Tab</div>
            <div className="text-lg font-bold font-mono text-emerald-900">{approvedCount}</div>
          </div>
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg">
            <div className="text-[11px] text-rose-800">Rejected Tab</div>
            <div className="text-lg font-bold font-mono text-rose-900">{rejectedCount}</div>
          </div>
        </div>
      </div>

      {/* Distinct Card 1: Google Sheets (Cloud Spreadsheet) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-2xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">Google Sheets (Cloud Spreadsheet)</h3>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    sheetsUiState === 'CONNECTED'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : sheetsUiState === 'CONNECTING'
                      ? 'bg-sky-50 text-sky-800 border-sky-200'
                      : sheetsUiState === 'EXPIRED'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : sheetsUiState === 'FAILED'
                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {sheetsUiState === 'CONNECTED'
                    ? 'Connected'
                    : sheetsUiState === 'CONNECTING'
                    ? 'Connecting...'
                    : sheetsUiState === 'EXPIRED'
                    ? 'Authorization expired'
                    : sheetsUiState === 'FAILED'
                    ? 'Connection failed'
                    : 'Not connected'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Creates and syncs a private spreadsheet inside your Google Drive with tabs: <strong>All Requests</strong>, <strong>Pending</strong>, <strong>Approved</strong>, and <strong>Rejected</strong>.
              </p>
            </div>
          </div>

          {sheetsStatus?.spreadsheetUrl && (
            <a
              href={sheetsStatus.spreadsheetUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shrink-0 transition-colors"
            >
              <span>Open Google Spreadsheet</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        {sheetsError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{sheetsError}</span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => (sheetsStatus?.spreadsheetId ? void handleSyncNow() : void handleCreateSpreadsheet(false))}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-rose-200 rounded-md font-semibold text-rose-700 hover:bg-rose-100 shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              Retry
            </button>
          </div>
        )}

        {sheetsStatus?.spreadsheetId && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700">
            <div>
              <div className="text-[11px] text-slate-500">Spreadsheet Name</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {sheetsStatus.spreadsheetName || 'AuthFlow AI Prior Authorization Tracker'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Connected Google Account</div>
              <div className="font-medium text-slate-900 mt-0.5">
                {getWorkspaceConnectedEmail() || sheetsStatus.connectedEmail || 'Authorized account'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Last Successful Sync</div>
              <div className="font-medium text-slate-900 mt-0.5">
                {sheetsStatus.lastSyncAt ? new Date(sheetsStatus.lastSyncAt).toLocaleString() : 'Never synced'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Sync Summary</div>
              <div className="text-slate-700 mt-0.5">{sheetsStatus.lastSyncSummary || '—'}</div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer text-xs text-slate-700">
            <input
              type="checkbox"
              checked={autoSyncEnabled}
              onChange={handleToggleAutoSync}
              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            <span>Auto-sync on status changes (while session active)</span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {sheetsStatus?.spreadsheetId ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmOverwrite({ mode: 'replace' })}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                >
                  Create Replacement Sheet
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmOverwrite({ mode: 'sync' })}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>Sync Now</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreateSpreadsheet(false)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlusCircle className="w-3.5 h-3.5" />}
                <span>Create Authorization Tracking Spreadsheet</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Distinct Card 2: Excel Workbook (.xlsx Download) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
            <FileDown className="w-5 h-5 text-sky-700" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Excel Workbook Export (.xlsx Download)</h3>
            <p className="text-xs text-slate-500 mt-1">
              Download a formatted Excel file generated directly from live AuthFlow AI database records — no Google account connection required. Includes <strong>All Requests</strong>, <strong>Pending</strong>, <strong>Approved</strong>, and <strong>Rejected</strong> worksheets.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={excelBusy}
          onClick={() => void handleDownloadExcel()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg shrink-0 disabled:opacity-60 cursor-pointer"
        >
          {excelBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
          <span>Download Excel (.xlsx)</span>
        </button>
      </div>

      {/* Document Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-teal-600" />
          <h3 className="text-sm font-bold text-slate-900">Document Access &amp; Security Audit</h3>
        </div>
        {auditLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No document events recorded yet. Uploads, previews, downloads, deletions, and blocked access attempts appear here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-2.5 px-4">Time</th>
                  <th className="py-2.5 px-4">Actor</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Storage</th>
                  <th className="py-2.5 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map(log => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800 font-medium">
                      {log.actor_name || 'User'}{' '}
                      <span className="text-[10px] text-slate-500">({log.actor_role})</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700">{log.action}</td>
                    <td className="py-2.5 px-4 text-slate-600">{log.storage_provider || '—'}</td>
                    <td className="py-2.5 px-4 text-slate-600 max-w-sm truncate">{log.details || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirmation Dialog */}
      {confirmOverwrite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-amber-50 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {confirmOverwrite.mode === 'replace'
                    ? 'Create Replacement Tracking Spreadsheet?'
                    : 'Sync Google Sheets Tracker Now?'}
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  {confirmOverwrite.mode === 'replace'
                    ? `This will create a brand-new Google Sheet and replace the active spreadsheet link in AuthFlow AI with ${filteredAuths.length} matching records. Your previous sheet remains in Google Drive.`
                    : `This will update all 4 tabs (All Requests, Pending, Approved, Rejected) in your connected spreadsheet using ${filteredAuths.length} matching records. Rows are matched by Request ID to prevent duplicates.`}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOverwrite(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  confirmOverwrite.mode === 'replace' ? void handleCreateSpreadsheet(true) : void handleSyncNow()
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{confirmOverwrite.mode === 'replace' ? 'Create Replacement' : 'Confirm & Sync'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
