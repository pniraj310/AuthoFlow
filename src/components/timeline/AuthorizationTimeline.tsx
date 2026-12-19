import React from 'react';
import { AuthorizationStatus, StatusHistoryEntry } from '../../types';
import { Check, Clock, AlertTriangle, XCircle, CheckCircle2, RotateCcw } from 'lucide-react';

interface AuthorizationTimelineProps {
  status: AuthorizationStatus;
  history: StatusHistoryEntry[];
}

export const AuthorizationTimeline: React.FC<AuthorizationTimelineProps> = ({ status, history }) => {
  // Linear workflow milestone sequence
  const milestones: { key: AuthorizationStatus; label: string }[] = [
    { key: 'SUBMITTED', label: 'Submitted' },
    { key: 'AI_VALIDATION', label: 'AI Validation' },
    { key: 'READY_FOR_REVIEW', label: 'Intake Verified' },
    { key: 'UNDER_REVIEW', label: 'Payer Review' },
    { key: 'APPROVED', label: status === 'DENIED' ? 'Denied' : status === 'ADDITIONAL_INFORMATION_REQUIRED' ? 'Info Required' : 'Determination' },
    { key: 'SCHEDULED', label: 'Treatment Scheduled' }
  ];

  const getStepState = (milestoneKey: AuthorizationStatus, index: number) => {
    if (status === 'DENIED' && milestoneKey === 'APPROVED') return 'error';
    if (status === 'ADDITIONAL_INFORMATION_REQUIRED' && milestoneKey === 'APPROVED') return 'warning';

    const statusOrder: Record<AuthorizationStatus, number> = {
      DRAFT: 0,
      SUBMITTED: 1,
      AI_VALIDATION: 2,
      DOCUMENT_VERIFICATION: 2,
      READY_FOR_REVIEW: 3,
      UNDER_REVIEW: 4,
      ADDITIONAL_INFORMATION_REQUIRED: 4,
      RESUBMITTED: 4,
      APPROVED: 5,
      DENIED: 5,
      SCHEDULED: 6,
      COMPLETED: 7,
      APPEALED: 4
    };

    const currentOrder = statusOrder[status] || 0;
    const milestoneOrder = statusOrder[milestoneKey] || 0;

    if (currentOrder > milestoneOrder) return 'completed';
    if (currentOrder === milestoneOrder) return 'active';
    return 'upcoming';
  };

  return (
    <div className="py-3 overflow-x-auto">
      {/* Horizontal Step Tracker with mobile min-width */}
      <div className="relative flex items-center justify-between min-w-[480px] sm:min-w-0 px-2">
        {/* Connecting bar */}
        <div className="absolute left-6 right-6 top-1/2 -translate-y-1/2 h-0.5 bg-slate-200 -z-0" />

        {milestones.map((milestone, idx) => {
          const stepState = getStepState(milestone.key, idx);

          return (
            <div key={milestone.key} className="relative z-10 flex flex-col items-center group">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-200 border-2 ${
                  stepState === 'completed'
                    ? 'bg-teal-600 border-teal-600 text-white'
                    : stepState === 'active'
                    ? 'bg-white border-teal-600 text-teal-700 ring-4 ring-teal-100'
                    : stepState === 'warning'
                    ? 'bg-orange-500 border-orange-500 text-white animate-pulse'
                    : stepState === 'error'
                    ? 'bg-rose-600 border-rose-600 text-white'
                    : 'bg-white border-slate-300 text-slate-400'
                }`}
              >
                {stepState === 'completed' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : stepState === 'warning' ? (
                  <AlertTriangle className="w-3.5 h-3.5" />
                ) : stepState === 'error' ? (
                  <XCircle className="w-3.5 h-3.5" />
                ) : (
                  <span className="font-mono text-[10px]">{idx + 1}</span>
                )}
              </div>
              <span
                className={`mt-1.5 text-[11px] font-medium whitespace-nowrap ${
                  stepState === 'active'
                    ? 'text-teal-900 font-semibold'
                    : stepState === 'completed'
                    ? 'text-slate-800'
                    : stepState === 'warning'
                    ? 'text-orange-800 font-semibold'
                    : stepState === 'error'
                    ? 'text-rose-800 font-semibold'
                    : 'text-slate-400'
                }`}
              >
                {milestone.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Detailed Status Transition History Log */}
      {history && history.length > 0 && (
        <div className="mt-4 pt-3 border-t border-slate-100">
          <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide block mb-2">
            Audit Transition Trail
          </span>
          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
            {history.map((h, i) => (
              <div key={h.id || i} className="text-xs flex items-baseline justify-between gap-3 text-slate-600">
                <div className="flex items-center gap-1.5 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500 shrink-0" />
                  <span className="font-medium text-slate-800">
                    {h.newStatus.replace(/_/g, ' ')}
                  </span>
                  {h.reason && (
                    <span className="text-slate-500 truncate italic">
                      — &ldquo;{h.reason}&rdquo;
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] text-slate-400">
                  <span>{h.changedBy}</span>
                  <span>·</span>
                  <span>{new Date(h.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
