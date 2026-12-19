import React from 'react';
import { PriorityLevel } from '../../types';

interface PriorityBadgeProps {
  priority: PriorityLevel;
  score?: number;
  showScore?: boolean;
}

export const PriorityBadge: React.FC<PriorityBadgeProps> = ({ priority, score, showScore = true }) => {
  const config = {
    HIGH: {
      label: 'High Priority',
      text: 'text-rose-700',
      dot: 'bg-rose-500',
      bg: 'bg-rose-50/70 border-rose-200'
    },
    MEDIUM: {
      label: 'Medium Priority',
      text: 'text-amber-700',
      dot: 'bg-amber-500',
      bg: 'bg-amber-50/70 border-amber-200'
    },
    NORMAL: {
      label: 'Normal Priority',
      text: 'text-slate-600',
      dot: 'bg-slate-400',
      bg: 'bg-slate-50 border-slate-200'
    }
  }[priority];

  return (
    <div className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-xs font-medium ${config.bg} ${config.text} whitespace-nowrap`}>
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} aria-hidden="true" />
      <span>{config.label}</span>
      {showScore && score !== undefined && (
        <span className="font-mono tabular-nums text-[11px] opacity-75">
          ({score.toFixed(1)})
        </span>
      )}
    </div>
  );
};
