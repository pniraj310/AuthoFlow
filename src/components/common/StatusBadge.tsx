import React from 'react';
import { AuthorizationStatus } from '../../types';

interface StatusBadgeProps {
  status: AuthorizationStatus;
  size?: 'sm' | 'md';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, size = 'md' }) => {
  // Config: semantic label and subtle tone without garish puffy candy borders
  const configMap: Record<AuthorizationStatus, { label: string; text: string; dot: string; bg: string }> = {
    DRAFT: {
      label: 'Draft',
      text: 'text-slate-600',
      dot: 'bg-slate-400',
      bg: 'bg-slate-100/80 border-slate-200'
    },
    SUBMITTED: {
      label: 'Submitted',
      text: 'text-sky-700',
      dot: 'bg-sky-500',
      bg: 'bg-sky-50 border-sky-200'
    },
    AI_VALIDATION: {
      label: 'AI Validation',
      text: 'text-teal-700',
      dot: 'bg-teal-500 animate-pulse',
      bg: 'bg-teal-50 border-teal-200'
    },
    DOCUMENT_VERIFICATION: {
      label: 'Doc Verification',
      text: 'text-teal-800',
      dot: 'bg-teal-600',
      bg: 'bg-teal-50 border-teal-200'
    },
    READY_FOR_REVIEW: {
      label: 'Ready for Review',
      text: 'text-indigo-700',
      dot: 'bg-indigo-500',
      bg: 'bg-indigo-50 border-indigo-200'
    },
    UNDER_REVIEW: {
      label: 'Under Review',
      text: 'text-amber-800',
      dot: 'bg-amber-500',
      bg: 'bg-amber-50 border-amber-200'
    },
    ADDITIONAL_INFORMATION_REQUIRED: {
      label: 'Info Required',
      text: 'text-orange-800',
      dot: 'bg-orange-500 animate-pulse',
      bg: 'bg-orange-50 border-orange-200'
    },
    RESUBMITTED: {
      label: 'Resubmitted',
      text: 'text-cyan-800',
      dot: 'bg-cyan-500',
      bg: 'bg-cyan-50 border-cyan-200'
    },
    APPROVED: {
      label: 'Approved',
      text: 'text-emerald-800',
      dot: 'bg-emerald-500',
      bg: 'bg-emerald-50 border-emerald-200'
    },
    DENIED: {
      label: 'Denied',
      text: 'text-rose-800',
      dot: 'bg-rose-500',
      bg: 'bg-rose-50 border-rose-200'
    },
    SCHEDULED: {
      label: 'Scheduled',
      text: 'text-blue-800',
      dot: 'bg-blue-500',
      bg: 'bg-blue-50 border-blue-200'
    },
    COMPLETED: {
      label: 'Completed',
      text: 'text-emerald-900',
      dot: 'bg-emerald-600',
      bg: 'bg-emerald-100/60 border-emerald-300'
    },
    APPEALED: {
      label: 'Appealed',
      text: 'text-purple-800',
      dot: 'bg-purple-500',
      bg: 'bg-purple-50 border-purple-200'
    }
  };

  const current = configMap[status] || {
    label: status,
    text: 'text-slate-700',
    dot: 'bg-slate-400',
    bg: 'bg-slate-100 border-slate-200'
  };

  const isSmall = size === 'sm';

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border font-medium ${current.bg} ${current.text} ${
        isSmall ? 'text-[11px]' : 'text-xs'
      } whitespace-nowrap`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${current.dot}`} aria-hidden="true" />
      {current.label}
    </span>
  );
};
