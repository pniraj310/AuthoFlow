import React, { useState, useEffect, useRef } from 'react';
import { AuthService } from '../../services/authService';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { StoredDocumentRecord, GoogleIntegrationStatus, DocumentCategory, DocumentRequestRecord } from '../../types';
import {
  connectGoogleWorkspace,
  disconnectGoogleWorkspace,
  DRIVE_FILE_SCOPE,
  getWorkspaceAccessToken,
  getWorkspaceConnectionState,
  markWorkspaceTokenExpired
} from '../../lib/googleWorkspaceAuth';
import { GoogleWorkspaceButton } from '../../components/common/GoogleWorkspaceButton';
import {
  FileText,
  Upload,
  Eye,
  Download,
  Trash2,
  HardDrive,
  Lock,
  X,
  AlertCircle,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  FilePlus2,
  ExternalLink,
  Unplug,
  RefreshCw
} from 'lucide-react';

const CATEGORIES: Array<{ value: DocumentCategory; label: string }> = [
  { value: 'PRESCRIPTION', label: 'Prescription' },
  { value: 'DIAGNOSIS_REPORT', label: 'Medical / Diagnosis Report' },
  { value: 'LAB_REPORT', label: 'Lab Report' },
  { value: 'IMAGING_REPORT', label: 'Imaging Report' },
  { value: 'INSURANCE_CARD', label: 'Insurance Document' },
  { value: 'DOCTOR_REFERRAL', label: 'Doctor Referral' },
  { value: 'CLINICAL_JUSTIFICATION', label: 'Clinical Justification' },
  { value: 'OTHER_SUPPORTING_DOCUMENT', label: 'Other Supporting Document' }
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result || '');
      const idx = str.indexOf(',');
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error('Unable to read PDF file.'));
    reader.readAsDataURL(file);
  });
}

export const DocumentsPage: React.FC = () => {
  const { authorizations } = useAuthFlow();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [documents, setDocuments] = useState<StoredDocumentRecord[]>([]);
  const [docRequests, setDocRequests] = useState<DocumentRequestRecord[]>([]);
  const [driveStatus, setDriveStatus] = useState<GoogleIntegrationStatus | null>(null);
  const [driveTokenActive, setDriveTokenActive] = useState(Boolean(getWorkspaceAccessToken()));
  const [driveUiState, setDriveUiState] = useState<'NOT_CONNECTED' | 'CONNECTING' | 'CONNECTED' | 'EXPIRED' | 'FAILED'>('NOT_CONNECTED');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);

  // Upload modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadForm, setUploadForm] = useState({
    title: '',
    category: 'DIAGNOSIS_REPORT' as DocumentCategory,
    authorizationId: '',
    documentRequestId: '',
    useGoogleDrive: false
  });

  // Preview modal state
  const [previewDoc, setPreviewDoc] = useState<StoredDocumentRecord | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Delete confirmation state (mandatory confirmation before destructive action)
  const [deleteTarget, setDeleteTarget] = useState<StoredDocumentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [docs, status, requests] = await Promise.all([
        AuthService.fetchDocuments(),
        AuthService.fetchGoogleIntegrationStatus().catch(() => ({ drive: null, sheets: null })),
        AuthService.fetchDocumentRequests().catch(() => [])
      ]);
      setDocuments(docs);
      setDriveStatus(status.drive);
      setDocRequests(requests);
      const tokenActive = Boolean(getWorkspaceAccessToken());
      setDriveTokenActive(tokenActive);
      const connState = getWorkspaceConnectionState(DRIVE_FILE_SCOPE);
      if (tokenActive && connState === 'CONNECTED') {
        setDriveUiState('CONNECTED');
      } else if (status.drive || connState === 'EXPIRED') {
        setDriveUiState('EXPIRED');
      } else {
        setDriveUiState('NOT_CONNECTED');
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to load documents.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleConnectDrive = async () => {
    setDriveBusy(true);
    setDriveUiState('CONNECTING');
    setFeedback(null);
    try {
      const conn = await connectGoogleWorkspace([DRIVE_FILE_SCOPE]);
      const saved = await AuthService.connectGoogleDrive(conn.accessToken, conn.email);
      setDriveStatus(saved.drive);
      setDriveTokenActive(true);
      setDriveUiState('CONNECTED');
      setUploadError(null);
      setUploadForm(prev => ({ ...prev, useGoogleDrive: true }));
      setFeedback({ type: 'success', text: 'Google Drive connected. Uploads can now be saved directly to your private AuthFlow AI folder.' });
    } catch (err: any) {
      setDriveUiState('FAILED');
      setFeedback({ type: 'error', text: err.message || 'Unable to connect Google Drive.' });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleDisconnectDrive = async () => {
    setDriveBusy(true);
    setFeedback(null);
    try {
      await AuthService.disconnectGoogleDrive();
      await disconnectGoogleWorkspace();
      setDriveStatus(null);
      setDriveTokenActive(false);
      setDriveUiState('NOT_CONNECTED');
      setUploadForm(prev => ({ ...prev, useGoogleDrive: false }));
      setFeedback({ type: 'success', text: 'Google Drive disconnected. Existing Drive files remain private in your Google account.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to disconnect Google Drive.' });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setFeedback({ type: 'error', text: 'Only PDF documents (.pdf) are supported.' });
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setFeedback({ type: 'error', text: 'PDF file exceeds the 10 MB maximum size limit.' });
      e.target.value = '';
      return;
    }
    setSelectedFile(file);
    if (!uploadForm.title) {
      setUploadForm(prev => ({ ...prev, title: file.name.replace(/\.pdf$/i, '') }));
    }
  };

  const performUpload = async () => {
    if (!selectedFile) {
      setUploadError('Please select a PDF file to upload.');
      return;
    }
    setUploading(true);
    setUploadError(null);
    setFeedback(null);
    try {
      const token = uploadForm.useGoogleDrive ? getWorkspaceAccessToken() : null;
      if (uploadForm.useGoogleDrive && !token) {
        setDriveTokenActive(false);
        setDriveUiState(driveStatus ? 'EXPIRED' : 'NOT_CONNECTED');
        setUploadError('Your Google Drive session is not active. Click Reconnect Google Drive or switch to Private Server Storage.');
        setUploading(false);
        return;
      }
      const dataBase64 = await readFileAsBase64(selectedFile);
      await AuthService.uploadDocument(
        {
          title: uploadForm.title.trim(),
          category: uploadForm.category,
          authorizationId: uploadForm.authorizationId || null,
          documentRequestId: uploadForm.documentRequestId || null,
          fileName: selectedFile.name,
          mimeType: 'application/pdf',
          dataBase64,
          useGoogleDrive: uploadForm.useGoogleDrive
        },
        token
      );
      const fulfilledRequest = Boolean(uploadForm.documentRequestId);
      setUploadOpen(false);
      setSelectedFile(null);
      setUploadError(null);
      setUploadForm({
        title: '',
        category: 'DIAGNOSIS_REPORT',
        authorizationId: '',
        documentRequestId: '',
        useGoogleDrive: Boolean(getWorkspaceAccessToken())
      });
      setFeedback({
        type: 'success',
        text: fulfilledRequest
          ? 'Requested PDF uploaded securely. The requester has been notified and the request is marked fulfilled.'
          : 'PDF document uploaded securely.'
      });
      await loadData();
    } catch (err: any) {
      if (err?.code === 'GOOGLE_TOKEN_MISSING' || err?.code === 'GOOGLE_TOKEN_EXPIRED') {
        markWorkspaceTokenExpired();
        setDriveTokenActive(false);
        setDriveUiState('EXPIRED');
      }
      // Preserve selected file and form values so the user can retry cleanly.
      const msg = err.message || 'Unable to upload PDF document.';
      setUploadError(msg);
      setFeedback({ type: 'error', text: msg });
    } finally {
      setUploading(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performUpload();
  };

  const handlePreview = async (doc: StoredDocumentRecord) => {
    setPreviewDoc(doc);
    setPreviewLoading(true);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    try {
      const blob = await AuthService.fetchDocumentBlob(doc.id, {
        download: false,
        googleAccessToken: doc.storageProvider === 'GOOGLE_DRIVE' ? getWorkspaceAccessToken() : null
      });
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);
    } catch (err: any) {
      if (err?.code === 'GOOGLE_TOKEN_MISSING' || err?.code === 'GOOGLE_TOKEN_EXPIRED') {
        markWorkspaceTokenExpired();
        setDriveTokenActive(false);
        setDriveUiState('EXPIRED');
      }
      setPreviewDoc(null);
      setFeedback({ type: 'error', text: err.message || 'Unable to preview document.' });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownload = async (doc: StoredDocumentRecord) => {
    try {
      const blob = await AuthService.fetchDocumentBlob(doc.id, {
        download: true,
        googleAccessToken: doc.storageProvider === 'GOOGLE_DRIVE' ? getWorkspaceAccessToken() : null
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.originalFileName || 'document.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      if (err?.code === 'GOOGLE_TOKEN_MISSING' || err?.code === 'GOOGLE_TOKEN_EXPIRED') {
        markWorkspaceTokenExpired();
        setDriveTokenActive(false);
        setDriveUiState('EXPIRED');
      }
      setFeedback({ type: 'error', text: err.message || 'Unable to download document.' });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const res = await AuthService.deleteDocument(
        deleteTarget.id,
        deleteTarget.storageProvider === 'GOOGLE_DRIVE' ? getWorkspaceAccessToken() : null
      );
      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        text: res.warning ? `Document removed. Note: ${res.warning}` : 'Document deleted securely.'
      });
      await loadData();
    } catch (err: any) {
      if (err?.code === 'GOOGLE_TOKEN_MISSING' || err?.code === 'GOOGLE_TOKEN_EXPIRED') {
        markWorkspaceTokenExpired();
        setDriveTokenActive(false);
        setDriveUiState('EXPIRED');
      }
      setFeedback({ type: 'error', text: err.message || 'Unable to delete document.' });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Medical Documents</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload, preview, and download private PDF records linked to your prior authorizations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!driveTokenActive && (
            <GoogleWorkspaceButton
              label={driveStatus ? 'Reconnect Drive' : 'Connect Google Drive'}
              onClick={handleConnectDrive}
              loading={driveBusy}
            />
          )}
          <button
            type="button"
            onClick={() => {
              setUploadForm(prev => ({ ...prev, useGoogleDrive: Boolean(getWorkspaceAccessToken()) }));
              setUploadOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload PDF</span>
          </button>
        </div>
      </div>

      {driveUiState === 'CONNECTED' && driveStatus && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              <strong>Connected:</strong> Private Google Drive folder <strong>{driveStatus.driveFolderName || 'AuthFlow AI'}</strong>. Files are never shared publicly.
            </span>
          </div>
          <div className="flex items-center gap-2">
            {driveStatus.driveFolderUrl && (
              <a
                href={driveStatus.driveFolderUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-emerald-200 rounded-lg font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <ExternalLink className="w-3 h-3" />
                View Drive Folder
              </a>
            )}
            <button
              type="button"
              disabled={driveBusy}
              onClick={handleDisconnectDrive}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-rose-700 hover:bg-rose-50 rounded-lg font-medium cursor-pointer"
            >
              <Unplug className="w-3 h-3" />
              Disconnect
            </button>
          </div>
        </div>
      )}

      {driveUiState === 'EXPIRED' && driveStatus && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>Authorization expired:</strong> Reconnect Google Drive to upload, preview, or delete files inside <strong>{driveStatus.driveFolderName || 'AuthFlow AI'}</strong>.
            </span>
          </div>
          <div className="flex items-center gap-2">
            {driveStatus.driveFolderUrl && (
              <a
                href={driveStatus.driveFolderUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-amber-200 rounded-lg font-semibold text-amber-900 hover:bg-amber-100"
              >
                <ExternalLink className="w-3 h-3" />
                View Drive Folder
              </a>
            )}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`animate-feedback-pop flex items-start gap-2.5 p-3.5 rounded-xl border text-xs ${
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

      {/* Module 12: Pending Additional Document Requests */}
      {docRequests.filter(r => r.status === 'PENDING').length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <FilePlus2 className="w-4 h-4 text-amber-700 shrink-0" />
            <span>Pending Document Requests ({docRequests.filter(r => r.status === 'PENDING').length})</span>
          </div>
          <div className="space-y-2.5">
            {docRequests
              .filter(r => r.status === 'PENDING')
              .map(req => (
                <div
                  key={req.id}
                  className="bg-white border border-amber-200/80 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900">{req.documentName}</span>
                      <span className="font-mono text-xs text-slate-500">{req.paNumber}</span>
                      {req.dueDate && (
                        <span className="text-xs font-medium text-amber-800">Due: {req.dueDate}</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">{req.reason}</p>
                    {req.instructions && (
                      <p className="text-xs text-slate-500 italic">{req.instructions}</p>
                    )}
                    <p className="text-xs text-slate-500">Requested by {req.requestedByName}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadForm({
                        title: req.documentName,
                        category: req.category,
                        authorizationId: req.authorizationId,
                        documentRequestId: req.id,
                        useGoogleDrive: Boolean(getWorkspaceAccessToken())
                      });
                      setSelectedFile(null);
                      setUploadOpen(true);
                    }}
                    className="self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Requested Document</span>
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-xs text-slate-500 gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
            <span>Loading documents...</span>
          </div>
        ) : documents.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="text-sm font-semibold text-slate-800">No documents uploaded yet</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Upload medical reports, prescriptions, lab results, or clinical justifications as private PDFs (up to 10 MB).
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Authorization</th>
                  <th className="py-3 px-4">Storage</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-4">Uploaded</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {documents.map(doc => (
                  <tr key={doc.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{doc.title}</div>
                      <div className="text-[11px] text-slate-500 font-mono truncate max-w-[220px]">
                        {doc.originalFileName}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {doc.category.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">
                      {doc.paNumber || '—'}
                    </td>
                    <td className="py-3 px-4">
                      {doc.storageProvider === 'GOOGLE_DRIVE' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md">
                          <HardDrive className="w-3 h-3" />
                          Drive
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                          <Lock className="w-3 h-3" />
                          Private
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {formatBytes(doc.fileSizeBytes)}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {new Date(doc.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handlePreview(doc)}
                          title="Preview PDF"
                          className="p-1.5 text-slate-600 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(doc)}
                          title="Download PDF"
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(doc)}
                          title="Delete Document"
                          className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Upload Modal */}
      {uploadOpen && (
        <div className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleUploadSubmit}
            className="animate-modal-enter bg-white rounded-xl border border-slate-200 shadow-2xl max-w-lg w-full p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-slate-900">Upload Medical PDF Document</h2>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Document Title</label>
                <input
                  type="text"
                  required
                  value={uploadForm.title}
                  onChange={e => setUploadForm({ ...uploadForm, title: e.target.value })}
                  placeholder="e.g., Cardiology MRI Report"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={uploadForm.category}
                    onChange={e => setUploadForm({ ...uploadForm, category: e.target.value as DocumentCategory })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {CATEGORIES.map(c => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Related Authorization</label>
                  <select
                    value={uploadForm.authorizationId}
                    onChange={e => setUploadForm({ ...uploadForm, authorizationId: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">None (Personal Record)</option>
                    {authorizations.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.paNumber} — {a.procedureName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Storage Destination</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setUploadForm({ ...uploadForm, useGoogleDrive: false })}
                    className={`p-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                      !uploadForm.useGoogleDrive
                        ? 'border-teal-600 bg-teal-50 text-teal-900 font-semibold'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5 mb-1" />
                    Private Server Storage
                  </button>
                  <button
                    type="button"
                    disabled={!driveTokenActive}
                    onClick={() => setUploadForm({ ...uploadForm, useGoogleDrive: true })}
                    className={`p-2.5 rounded-lg border text-left text-xs transition-colors disabled:opacity-50 cursor-pointer ${
                      uploadForm.useGoogleDrive
                        ? 'border-teal-600 bg-teal-50 text-teal-900 font-semibold'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <HardDrive className="w-3.5 h-3.5 mb-1" />
                    Google Drive Folder
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">PDF File (max 10 MB)</label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleFileChange}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-900 file:text-white hover:file:bg-slate-800 cursor-pointer"
                />
                {selectedFile && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Selected: {selectedFile.name} ({formatBytes(selectedFile.size)})
                  </p>
                )}
              </div>

              {uploadForm.documentRequestId && (
                <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-800">
                  This PDF will automatically fulfill the linked document request and notify the requester.
                </div>
              )}

              {uploadError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{uploadError}</span>
                  </div>
                  {selectedFile && !uploading && (
                    <button
                      type="button"
                      onClick={() => void performUpload()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-rose-200 rounded-md font-semibold text-rose-700 hover:bg-rose-100 shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Retry
                    </button>
                  )}
                </div>
              )}

              {uploading && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>Uploading PDF securely...</span>
                    <span className="font-medium text-teal-700">Encrypting &amp; verifying</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div className="h-full w-2/5 rounded-full bg-teal-600 animate-progress-indeterminate" />
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setUploadOpen(false);
                  setUploadError(null);
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading || !selectedFile}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{uploadError ? 'Retry Upload' : 'Upload Securely'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PDF Preview Modal */}
      {previewDoc && (
        <div className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="animate-modal-enter bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl h-[82vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">{previewDoc.title}</h3>
                <p className="text-[11px] text-slate-500 font-mono truncate">{previewDoc.originalFileName}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownload(previewDoc)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (previewUrl) URL.revokeObjectURL(previewUrl);
                    setPreviewUrl(null);
                    setPreviewDoc(null);
                  }}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 flex items-center justify-center">
              {previewLoading ? (
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
                  <span>Loading secure PDF preview...</span>
                </div>
              ) : previewUrl ? (
                <iframe
                  src={previewUrl}
                  title={previewDoc.title}
                  className="w-full h-full border-0"
                />
              ) : (
                <span className="text-xs text-slate-500">Preview unavailable.</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="animate-modal-enter bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-rose-50 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Delete Document?</h3>
                <p className="text-xs text-slate-600 mt-1">
                  This will remove <strong>{deleteTarget.title}</strong> ({deleteTarget.originalFileName}) from AuthFlow AI
                  {deleteTarget.storageProvider === 'GOOGLE_DRIVE' ? ' and your private Google Drive folder if connected' : ''}. This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
