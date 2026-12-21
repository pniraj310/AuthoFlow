import React, { useState, useEffect, useCallback } from 'react';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { AuthService } from '../../services/authService';
import { DocumentCategory, DocumentRequestRecord } from '../../types';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PriorityBadge } from '../../components/common/PriorityBadge';
import { SlaCountdown } from '../../components/common/SlaCountdown';
import { AuthorizationTimeline } from '../../components/timeline/AuthorizationTimeline';
import { AiVerificationCard } from '../../components/ai/AiVerificationCard';
import { AiConfidenceVisualization } from '../../components/ai/AiConfidenceVisualization';
import { DocumentUploader } from '../../components/documents/DocumentUploader';
import {
  CheckCircle2,
  XCircle,
  HelpCircle,
  Send,
  Calendar,
  RotateCcw,
  FileText,
  User,
  Hospital,
  Shield,
  AlertCircle,
  Clock,
  Sparkles,
  FilePlus2,
  Loader2,
  X
} from 'lucide-react';

export const AuthorizationReviewDetail: React.FC = () => {
  const { 
    selectedAuth, 
    currentRole, 
    approveAuthorization, 
    denyAuthorization, 
    requestAdditionalInfo,
    resubmitAuthorization,
    scheduleTreatment,
    appealDenial,
    triggerAiVerification,
    uploadDocumentToAuth,
    submitAuthorization
  } = useAuthFlow();

  const [denyReason, setDenyReason] = useState('');
  const [showDenyModal, setShowDenyModal] = useState(false);

  const [infoRequestMsg, setInfoRequestMsg] = useState('');
  const [showInfoModal, setShowInfoModal] = useState(false);

  const [scheduleDate, setScheduleDate] = useState(new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0]);
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  const [appealReason, setAppealReason] = useState('');
  const [showAppealModal, setShowAppealModal] = useState(false);

  const [isAiLoading, setIsAiLoading] = useState(false);

  // Module 12: Additional Document Requests state
  const [docRequests, setDocRequests] = useState<DocumentRequestRecord[]>([]);
  const [showDocRequestModal, setShowDocRequestModal] = useState(false);
  const [docReqBusy, setDocReqBusy] = useState(false);
  const [docReqFeedback, setDocReqFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [docReqForm, setDocReqForm] = useState({
    documentName: '',
    category: 'DIAGNOSIS_REPORT' as DocumentCategory,
    reason: '',
    instructions: '',
    dueDate: '',
    assignedEmail: ''
  });

  const canRequestDocuments = ['DOCTOR', 'INSURANCE_REVIEWER', 'HOSPITAL_STAFF', 'ADMIN'].includes(currentRole);

  const loadDocRequests = useCallback(async (authId: string) => {
    try {
      const list = await AuthService.fetchDocumentRequests({ authorizationId: authId });
      setDocRequests(list);
    } catch {
      setDocRequests([]);
    }
  }, []);

  useEffect(() => {
    if (selectedAuth?.id) {
      void loadDocRequests(selectedAuth.id);
    }
  }, [selectedAuth?.id, loadDocRequests]);

  if (!selectedAuth) {
    return (
      <div className="p-12 text-center text-slate-500 text-sm">
        Select a prior authorization request from the list to inspect clinical details.
      </div>
    );
  }

  const handleRunAi = async () => {
    setIsAiLoading(true);
    await triggerAiVerification(selectedAuth.id);
    setIsAiLoading(false);
  };

  const handleDeny = () => {
    if (!denyReason.trim()) return;
    denyAuthorization(selectedAuth.id, denyReason);
    setShowDenyModal(false);
    setDenyReason('');
  };

  const handleRequestInfo = () => {
    if (!infoRequestMsg.trim()) return;
    requestAdditionalInfo(selectedAuth.id, infoRequestMsg);
    setShowInfoModal(false);
    setInfoRequestMsg('');
  };

  const handleSchedule = () => {
    scheduleTreatment(selectedAuth.id, scheduleDate);
    setShowScheduleModal(false);
  };

  const handleAppeal = () => {
    if (!appealReason.trim()) return;
    appealDenial(selectedAuth.id, appealReason);
    setShowAppealModal(false);
    setAppealReason('');
  };

  const handleSubmitDocRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docReqForm.documentName.trim() || !docReqForm.reason.trim()) return;
    setDocReqBusy(true);
    setDocReqFeedback(null);
    try {
      const created = await AuthService.createDocumentRequest(selectedAuth.id, {
        documentName: docReqForm.documentName.trim(),
        category: docReqForm.category,
        reason: docReqForm.reason.trim(),
        instructions: docReqForm.instructions.trim() || undefined,
        dueDate: docReqForm.dueDate || null,
        assignedEmail: docReqForm.assignedEmail.trim() || null
      });
      setShowDocRequestModal(false);
      setDocReqForm({
        documentName: '',
        category: 'DIAGNOSIS_REPORT',
        reason: '',
        instructions: '',
        dueDate: '',
        assignedEmail: ''
      });
      setDocReqFeedback({
        type: 'success',
        text: `Document request "${created.documentName}" saved${created.emailStatus ? ` (email: ${created.emailStatus})` : ''}.`
      });
      await loadDocRequests(selectedAuth.id);
    } catch (err: any) {
      setDocReqFeedback({ type: 'error', text: err.message || 'Unable to create document request.' });
    } finally {
      setDocReqBusy(false);
    }
  };

  const handleCancelDocRequest = async (requestId: string) => {
    try {
      await AuthService.cancelDocumentRequest(requestId);
      setDocReqFeedback({ type: 'success', text: 'Document request cancelled.' });
      await loadDocRequests(selectedAuth.id);
    } catch (err: any) {
      setDocReqFeedback({ type: 'error', text: err.message || 'Unable to cancel document request.' });
    }
  };

  const isTerminal = ['APPROVED', 'DENIED', 'COMPLETED'].includes(selectedAuth.status);

  return (
    <div className="space-y-6">
      {/* Top Banner Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h2 className="text-xl font-bold font-mono text-slate-900">
                {selectedAuth.paNumber}
              </h2>
              <StatusBadge status={selectedAuth.status} />
              <PriorityBadge priority={selectedAuth.priority} score={selectedAuth.priorityScore} />
            </div>
            <p className="text-sm font-semibold text-slate-700 mt-1">
              {selectedAuth.procedureName}
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <div className="flex flex-col items-start lg:items-end">
              <span className="text-slate-400 font-medium">SLA Resolution Target</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 mt-0.5">
                {new Date(selectedAuth.slaDeadline).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </span>
            </div>
          </div>
        </div>

        {/* Real-Time SLA Countdown Banner */}
        <div className="mt-4">
          <SlaCountdown
            variant="banner"
            deadline={selectedAuth.slaDeadline}
            requestedDate={selectedAuth.requestedDate}
            urgency={selectedAuth.urgency}
            isBreached={selectedAuth.slaBreached}
            isTerminal={isTerminal}
          />
        </div>

        {/* Demographics & Provider Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-4 pt-1 text-xs">
          <div className="flex items-start gap-2.5">
            <User className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
            <div>
              <span className="text-slate-400 block font-medium">Patient</span>
              <span className="font-semibold text-slate-800 text-sm">{selectedAuth.patientName}</span>
              <span className="text-slate-500 block font-mono text-[11px]">{selectedAuth.patientMrn} · DOB: {selectedAuth.patientDob}</span>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <Hospital className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
            <div>
              <span className="text-slate-400 block font-medium">Attending Physician &amp; Facility</span>
              <span className="font-semibold text-slate-800">{selectedAuth.doctorName}</span>
              <span className="text-slate-500 block text-[11px] truncate max-w-[200px]">{selectedAuth.hospitalName}</span>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <Shield className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
            <div>
              <span className="text-slate-400 block font-medium">Payer &amp; Policy</span>
              <span className="font-semibold text-slate-800 truncate block max-w-[200px]">{selectedAuth.insuranceProviderName}</span>
              <span className="text-slate-500 block font-mono text-[11px]">Policy: {selectedAuth.policyNumber}</span>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
            <div>
              <span className="text-slate-400 block font-medium">Timeline &amp; Urgency</span>
              <span className="font-semibold text-slate-800 uppercase">{selectedAuth.urgency}</span>
              <span className="text-slate-500 block text-[11px]">Requested {new Date(selectedAuth.requestedDate).toLocaleDateString()}</span>
            </div>
          </div>
        </div>

        {/* Workflow State Tracker */}
        <div className="mt-6 pt-5 border-t border-slate-100">
          <AuthorizationTimeline status={selectedAuth.status} history={selectedAuth.statusHistory} />
        </div>
      </div>

      {/* Role-Based Action Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Available Actions ({currentRole}):</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Draft submission */}
          {selectedAuth.status === 'DRAFT' && (currentRole === 'DOCTOR' || currentRole === 'ADMIN') && (
            <button
              onClick={() => submitAuthorization(selectedAuth.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Submit to Insurance</span>
            </button>
          )}

          {/* AI Intake Audit Trigger */}
          {['SUBMITTED', 'DRAFT', 'RESUBMITTED'].includes(selectedAuth.status) && (
            <button
              onClick={handleRunAi}
              disabled={isAiLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-teal-400" />
              <span>{isAiLoading ? 'Analyzing...' : 'Run AI Intake Verification'}</span>
            </button>
          )}

          {/* Module 12: Request Additional Documents */}
          {canRequestDocuments && (
            <button
              type="button"
              onClick={() => {
                setDocReqFeedback(null);
                setShowDocRequestModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Request Additional Documents</span>
            </button>
          )}

          {/* Reviewer Decisions */}
          {(currentRole === 'INSURANCE_REVIEWER' || currentRole === 'ADMIN') && 
           ['UNDER_REVIEW', 'READY_FOR_REVIEW', 'RESUBMITTED'].includes(selectedAuth.status) && (
            <>
              <button
                onClick={() => setShowInfoModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-800 rounded-lg text-xs font-semibold transition-colors"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Request Additional Info</span>
              </button>

              <button
                onClick={() => setShowDenyModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 rounded-lg text-xs font-semibold transition-colors"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Deny Request</span>
              </button>

              <button
                onClick={() => approveAuthorization(selectedAuth.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Approve Authorization</span>
              </button>
            </>
          )}

          {/* Doctor Resubmission when info requested */}
          {selectedAuth.status === 'ADDITIONAL_INFORMATION_REQUIRED' && (currentRole === 'DOCTOR' || currentRole === 'ADMIN') && (
            <button
              onClick={() => resubmitAuthorization(selectedAuth.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Resubmit with Supplemental Records</span>
            </button>
          )}

          {/* Scheduling for approved cases */}
          {selectedAuth.status === 'APPROVED' && (currentRole === 'HOSPITAL_STAFF' || currentRole === 'ADMIN') && (
            <button
              onClick={() => setShowScheduleModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Schedule Procedure Appointment</span>
            </button>
          )}

          {/* Appeal for Denied Cases */}
          {selectedAuth.status === 'DENIED' && (currentRole === 'DOCTOR' || currentRole === 'PATIENT' || currentRole === 'ADMIN') && (
            <button
              onClick={() => setShowAppealModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>File Clinical Appeal</span>
            </button>
          )}
        </div>
      </div>

      {docReqFeedback && (
        <div
          className={`animate-feedback-pop flex items-start gap-2.5 p-3.5 rounded-xl border text-sm ${
            docReqFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {docReqFeedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          )}
          <span>{docReqFeedback.text}</span>
        </div>
      )}

      {/* Module 12: Requested Additional Documents Panel */}
      {docRequests.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FilePlus2 className="w-4 h-4 text-teal-600" />
              <span>Requested Additional Documents ({docRequests.length})</span>
            </h3>
          </div>
          <div className="space-y-2.5">
            {docRequests.map(req => (
              <div
                key={req.id}
                className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900">{req.documentName}</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${
                        req.status === 'FULFILLED'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : req.status === 'CANCELLED'
                          ? 'bg-slate-100 border-slate-200 text-slate-600'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}
                    >
                      {req.status}
                    </span>
                    <span className="text-xs text-slate-500">{req.category.replace(/_/g, ' ')}</span>
                  </div>
                  <p className="text-xs text-slate-600">{req.reason}</p>
                  {req.instructions && <p className="text-xs text-slate-500 italic">Instructions: {req.instructions}</p>}
                  <div className="text-xs text-slate-500 flex flex-wrap gap-3">
                    <span>Requested by {req.requestedByName}</span>
                    {req.dueDate && <span>Due: {req.dueDate}</span>}
                    {req.assignedEmail && <span>Recipient: {req.assignedEmail}</span>}
                  </div>
                </div>
                {req.status === 'PENDING' && canRequestDocuments && (
                  <button
                    type="button"
                    onClick={() => void handleCancelDocRequest(req.id)}
                    className="self-start sm:self-center px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Two Column Layout: Clinical & AI Verification */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Clinical Codes & Documentation (2 Cols) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Clinical Justification Card */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide mb-3 flex items-center gap-2">
              <FileText className="w-4 h-4 text-teal-600" />
              <span>Clinical Necessity &amp; Diagnostic Coding</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-slate-400 block font-medium">ICD-10 Diagnosis</span>
                <span className="font-mono font-bold text-slate-800 text-sm">{selectedAuth.diagnosisCode}</span>
                <p className="text-slate-600 mt-0.5">{selectedAuth.diagnosisDescription}</p>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-slate-400 block font-medium">CPT / HCPCS Procedure</span>
                <span className="font-mono font-bold text-slate-800 text-sm">{selectedAuth.procedureCode}</span>
                <p className="text-slate-600 mt-0.5">{selectedAuth.procedureName}</p>
              </div>
            </div>

            <div>
              <span className="text-xs font-semibold text-slate-700 block mb-1">Physician Justification</span>
              <div className="p-3.5 rounded-lg bg-slate-50/70 border border-slate-200 text-xs text-slate-700 leading-relaxed font-sans">
                {selectedAuth.clinicalJustification}
              </div>
            </div>

            {/* Additional Info Request or Denial Reason Banner if applicable */}
            {selectedAuth.additionalInfoRequested && (
              <div className="mt-4 p-3.5 rounded-lg bg-orange-50 border border-orange-200 text-xs text-orange-900">
                <div className="flex items-center gap-1.5 font-bold mb-1">
                  <AlertCircle className="w-3.5 h-3.5 text-orange-600" />
                  <span>Reviewer Request for Additional Information</span>
                </div>
                <p className="italic">&ldquo;{selectedAuth.additionalInfoRequested}&rdquo;</p>
              </div>
            )}

            {selectedAuth.decisionReason && (
              <div className={`mt-4 p-3.5 rounded-lg border text-xs ${
                selectedAuth.status === 'APPROVED' 
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900' 
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}>
                <div className="flex items-center gap-1.5 font-bold mb-1">
                  {selectedAuth.status === 'APPROVED' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-600" />
                  )}
                  <span>Reviewer Determination Rationale</span>
                </div>
                <p>&ldquo;{selectedAuth.decisionReason}&rdquo;</p>
              </div>
            )}
          </div>

          {/* AI Confidence Score & Document Verification Visualization */}
          <AiConfidenceVisualization
            summary={selectedAuth.aiSummary}
            documents={selectedAuth.documents}
            patientName={selectedAuth.patientName}
            patientMrn={selectedAuth.patientMrn}
            procedureCode={selectedAuth.procedureCode}
            diagnosisCode={selectedAuth.diagnosisCode}
            onTriggerAiCheck={handleRunAi}
            isLoading={isAiLoading}
          />

          {/* Upload Documents Component */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide mb-3 flex items-center gap-2">
              <FileText className="w-4 h-4 text-teal-600" />
              <span>Attach Supplemental Clinical Records</span>
            </h3>
            <DocumentUploader
              onUpload={(doc) => uploadDocumentToAuth(selectedAuth.id, doc)}
            />
          </div>
        </div>

        {/* Right Column: AI Microservice Verification & Completeness Card (1 Col) */}
        <div className="space-y-6">
          <AiVerificationCard
            summary={selectedAuth.aiSummary}
            documents={selectedAuth.documents}
            onTriggerAiCheck={handleRunAi}
            isLoading={isAiLoading}
          />
        </div>
      </div>

      {/* Denial Reason Modal */}
      {showDenyModal && (
        <div className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="animate-modal-enter w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-2">Denial of Authorization</h3>
            <p className="text-xs text-slate-500 mb-4">
              Enter clinical rationale for denial per payer coverage policy guidelines. Reason will be recorded in audit log.
            </p>
            <textarea
              rows={4}
              value={denyReason}
              onChange={e => setDenyReason(e.target.value)}
              placeholder="e.g. Clinical documentation does not meet policy criteria CP-ORTHO-02; conservative therapy minimum duration unfulfilled."
              className="w-full text-xs rounded-lg border border-slate-200 p-3 bg-white text-slate-800 mb-4 focus:ring-2 focus:ring-rose-500"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowDenyModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                onClick={handleDeny}
                disabled={!denyReason.trim()}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-50 rounded-lg"
              >
                Confirm Denial
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Request Additional Info Modal */}
      {showInfoModal && (
        <div className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="animate-modal-enter w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-2">Request Additional Clinical Info</h3>
            <p className="text-xs text-slate-500 mb-4">
              Specify the missing records or clinical clarifications required from the provider.
            </p>
            <textarea
              rows={4}
              value={infoRequestMsg}
              onChange={e => setInfoRequestMsg(e.target.value)}
              placeholder="e.g. Please provide signed physical therapy progress notes with functional range of motion scores."
              className="w-full text-xs rounded-lg border border-slate-200 p-3 bg-white text-slate-800 mb-4 focus:ring-2 focus:ring-orange-500"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowInfoModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                onClick={handleRequestInfo}
                disabled={!infoRequestMsg.trim()}
                className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 disabled:opacity-50 rounded-lg"
              >
                Send Request to Doctor
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Schedule Treatment Modal */}
      {showScheduleModal && (
        <div className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="animate-modal-enter w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-2">Schedule Authorized Treatment</h3>
            <p className="text-xs text-slate-500 mb-4">
              Coordinate procedure date with hospital surgical suite and patient.
            </p>
            <div className="mb-4">
              <label className="text-xs font-semibold text-slate-700 block mb-1">Appointment Date</label>
              <input
                type="date"
                value={scheduleDate}
                onChange={e => setScheduleDate(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 p-2.5 bg-white text-slate-800"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowScheduleModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                onClick={handleSchedule}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg"
              >
                Confirm Appointment Date
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Appeal Denial Modal */}
      {showAppealModal && (
        <div className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="animate-modal-enter w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-2">Formal Medical Necessity Appeal</h3>
            <p className="text-xs text-slate-500 mb-4">
              Provide peer-to-peer rebuttal justification and counter-evidence for reconsideration.
            </p>
            <textarea
              rows={4}
              value={appealReason}
              onChange={e => setAppealReason(e.target.value)}
              placeholder="e.g. Patient contraindication to standard conservative drug therapy due to renal insufficiency; surgical intervention remains sole viable clinical option."
              className="w-full text-xs rounded-lg border border-slate-200 p-3 bg-white text-slate-800 mb-4 focus:ring-2 focus:ring-purple-500"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowAppealModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                onClick={handleAppeal}
                disabled={!appealReason.trim()}
                className="px-4 py-2 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-500 disabled:opacity-50 rounded-lg"
              >
                Submit Clinical Appeal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Module 12: Request Additional Documents Modal */}
      {showDocRequestModal && (
        <div className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <form
            onSubmit={handleSubmitDocRequest}
            className="animate-modal-enter w-full max-w-lg bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Request Additional Documents</h3>
                <p className="text-xs text-slate-500 mt-0.5">Case {selectedAuth.paNumber} — {selectedAuth.procedureName}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowDocRequestModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Requested Document Name</label>
                <input
                  type="text"
                  required
                  value={docReqForm.documentName}
                  onChange={e => setDocReqForm({ ...docReqForm, documentName: e.target.value })}
                  placeholder="e.g., Updated Physical Therapy Progress Notes"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={docReqForm.category}
                    onChange={e => setDocReqForm({ ...docReqForm, category: e.target.value as DocumentCategory })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    <option value="PRESCRIPTION">Prescription</option>
                    <option value="DIAGNOSIS_REPORT">Diagnosis Report</option>
                    <option value="LAB_REPORT">Lab Report</option>
                    <option value="IMAGING_REPORT">Imaging Report</option>
                    <option value="INSURANCE_CARD">Insurance Card</option>
                    <option value="DOCTOR_REFERRAL">Doctor Referral</option>
                    <option value="CLINICAL_JUSTIFICATION">Clinical Justification</option>
                    <option value="OTHER_SUPPORTING_DOCUMENT">Other Supporting Document</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Optional Due Date</label>
                  <input
                    type="date"
                    value={docReqForm.dueDate}
                    onChange={e => setDocReqForm({ ...docReqForm, dueDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reason for Request</label>
                <textarea
                  rows={2}
                  required
                  value={docReqForm.reason}
                  onChange={e => setDocReqForm({ ...docReqForm, reason: e.target.value })}
                  placeholder="Explain why this supporting document is required for review."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Upload Instructions (Optional)</label>
                <textarea
                  rows={2}
                  value={docReqForm.instructions}
                  onChange={e => setDocReqForm({ ...docReqForm, instructions: e.target.value })}
                  placeholder="e.g., Ensure signed PDF is clear and legible without unnecessary sensitive attachments."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Recipient Email Override (Optional)</label>
                <input
                  type="email"
                  value={docReqForm.assignedEmail}
                  onChange={e => setDocReqForm({ ...docReqForm, assignedEmail: e.target.value })}
                  placeholder="Leave blank to notify the assigned patient/clinician automatically"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowDocRequestModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={docReqBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {docReqBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Send Document Request</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
