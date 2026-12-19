import React, { useState, useEffect } from 'react';
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { UrgencyTier } from '../../types';

export interface SlaTimeBreakdown {
  isValid: boolean;
  isNegative: boolean;
  totalSeconds: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  elapsedPercent: number;
  status: 'CLOSED' | 'BREACHED' | 'CRITICAL' | 'AT_RISK' | 'ON_TRACK';
  label: string;
}

export function computeSlaBreakdown(
  deadline: string,
  nowMs: number,
  options?: {
    requestedDate?: string;
    isBreached?: boolean;
    isTerminal?: boolean;
    urgency?: UrgencyTier;
  }
): SlaTimeBreakdown {
  if (options?.isTerminal) {
    return {
      isValid: true,
      isNegative: false,
      totalSeconds: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      elapsedPercent: 100,
      status: 'CLOSED',
      label: 'SLA Closed'
    };
  }

  const targetMs = new Date(deadline).getTime();
  if (Number.isNaN(targetMs)) {
    return {
      isValid: false,
      isNegative: false,
      totalSeconds: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      elapsedPercent: 0,
      status: 'ON_TRACK',
      label: 'No SLA Target'
    };
  }

  const diffMs = targetMs - nowMs;
  const isNegative = diffMs < 0;
  const absSec = Math.floor(Math.abs(diffMs) / 1000);
  const days = Math.floor(absSec / 86400);
  const hours = Math.floor((absSec % 86400) / 3600);
  const minutes = Math.floor((absSec % 3600) / 60);
  const seconds = absSec % 60;

  let elapsedPercent = isNegative ? 100 : 0;
  if (options?.requestedDate) {
    const startMs = new Date(options.requestedDate).getTime();
    if (!Number.isNaN(startMs) && targetMs > startMs) {
      elapsedPercent = Math.min(100, Math.max(0, ((nowMs - startMs) / (targetMs - startMs)) * 100));
    }
  } else if (!isNegative) {
    // Fallback window heuristic when requestedDate is omitted
    const totalWindowHours =
      options?.urgency === 'EMERGENCY' ? 6 : options?.urgency === 'URGENT' ? 24 : 48;
    const windowMs = totalWindowHours * 3600 * 1000;
    elapsedPercent = Math.min(100, Math.max(0, ((windowMs - diffMs) / windowMs) * 100));
  }

  const totalHoursLeft = diffMs / 3600000;
  const overdue = isNegative || Boolean(options?.isBreached);

  let status: SlaTimeBreakdown['status'] = 'ON_TRACK';
  let label = 'On Track';
  if (overdue) {
    status = 'BREACHED';
    label = 'SLA Breached';
  } else if (totalHoursLeft <= 2) {
    status = 'CRITICAL';
    label = 'Critical';
  } else if (totalHoursLeft <= 8) {
    status = 'AT_RISK';
    label = 'At Risk';
  }

  return {
    isValid: true,
    isNegative,
    totalSeconds: absSec,
    days,
    hours,
    minutes,
    seconds,
    elapsedPercent,
    status,
    label
  };
}

export function formatSlaClock(breakdown: SlaTimeBreakdown): string {
  if (!breakdown.isValid) return '--:--:--';
  const pad = (n: number) => String(n).padStart(2, '0');
  const sign = breakdown.isNegative ? '-' : '';
  if (breakdown.days > 0) {
    return `${sign}${breakdown.days}d ${pad(breakdown.hours)}:${pad(breakdown.minutes)}:${pad(breakdown.seconds)}`;
  }
  return `${sign}${pad(breakdown.hours)}:${pad(breakdown.minutes)}:${pad(breakdown.seconds)}`;
}

interface SlaCountdownProps {
  deadline: string;
  requestedDate?: string;
  urgency?: UrgencyTier;
  isBreached?: boolean;
  isTerminal?: boolean;
  variant?: 'inline' | 'compact' | 'banner';
  className?: string;
}

export const SlaCountdown: React.FC<SlaCountdownProps> = ({
  deadline,
  requestedDate,
  urgency,
  isBreached,
  isTerminal = false,
  variant = 'inline',
  className = ''
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (isTerminal) return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [deadline, isTerminal]);

  const breakdown = computeSlaBreakdown(deadline, nowMs, {
    requestedDate,
    isBreached,
    isTerminal,
    urgency
  });
  const clockText = formatSlaClock(breakdown);

  const deadlineDate = new Date(deadline);
  const formattedTarget = Number.isNaN(deadlineDate.getTime())
    ? 'Unspecified'
    : deadlineDate.toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });

  if (variant === 'banner') {
    const tone =
      breakdown.status === 'CLOSED'
        ? {
            wrapper: 'bg-slate-50 border-slate-200 text-slate-800',
            text: 'text-emerald-700',
            bar: 'bg-emerald-600',
            sub: 'text-slate-500'
          }
        : breakdown.status === 'BREACHED'
          ? {
              wrapper: 'bg-rose-50/80 border-rose-200 text-rose-950',
              text: 'text-rose-700',
              bar: 'bg-rose-600',
              sub: 'text-rose-700/80'
            }
          : breakdown.status === 'CRITICAL'
            ? {
                wrapper: 'bg-rose-50/50 border-rose-200 text-rose-950',
                text: 'text-rose-700',
                bar: 'bg-rose-500',
                sub: 'text-rose-700/80'
              }
            : breakdown.status === 'AT_RISK'
              ? {
                  wrapper: 'bg-amber-50/80 border-amber-200 text-amber-950',
                  text: 'text-amber-800',
                  bar: 'bg-amber-500',
                  sub: 'text-amber-800/80'
                }
              : {
                  wrapper: 'bg-teal-50/60 border-teal-200 text-slate-900',
                  text: 'text-teal-800',
                  bar: 'bg-teal-600',
                  sub: 'text-slate-600'
                };

    return (
      <div
        role="timer"
        aria-live="off"
        className={`rounded-xl border px-4 py-3 ${tone.wrapper} ${className}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {breakdown.status === 'CLOSED' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : breakdown.status === 'BREACHED' || breakdown.status === 'CRITICAL' ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <Clock className={`w-4 h-4 shrink-0 ${tone.text}`} />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <span className={tone.text}>{breakdown.label}</span>
                {urgency && breakdown.status !== 'CLOSED' && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-slate-600 font-medium">{urgency} SLA</span>
                  </>
                )}
              </div>
              <div className={`text-[11px] font-mono tabular-nums ${tone.sub}`}>
                {breakdown.status === 'CLOSED'
                  ? 'Determination finalized'
                  : `Target deadline: ${formattedTarget}`}
              </div>
            </div>
          </div>

          <div className="sm:text-right shrink-0">
            <div className={`font-mono tabular-nums text-xl font-bold tracking-tight ${tone.text}`}>
              {breakdown.status === 'CLOSED' ? 'Closed' : clockText}
            </div>
            {breakdown.status !== 'CLOSED' && (
              <div className={`text-[10.5px] font-medium ${tone.sub}`}>
                {breakdown.isNegative ? 'Time overdue' : 'Time remaining'}
              </div>
            )}
          </div>
        </div>

        {breakdown.status !== 'CLOSED' && (
          <div className="mt-2.5 space-y-1">
            <div className="h-1.5 w-full rounded-full bg-white/80 border border-black/5 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${tone.bar}`}
                style={{ width: `${Math.round(breakdown.elapsedPercent)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
              <span>{Math.round(breakdown.elapsedPercent)}% of SLA window elapsed</span>
              <span>{breakdown.isNegative ? 'Immediate escalation' : `Due ${formattedTarget}`}</span>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (breakdown.status === 'CLOSED') {
    return (
      <span className={`inline-flex items-center gap-1 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap ${className}`}>
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>SLA Closed</span>
      </span>
    );
  }

  if (breakdown.status === 'BREACHED') {
    return (
      <span
        role="timer"
        aria-live="off"
        title={`Overdue since ${formattedTarget}`}
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold font-mono tabular-nums whitespace-nowrap ${className}`}
      >
        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
        <span>{variant === 'compact' ? clockText : `Overdue ${clockText}`}</span>
      </span>
    );
  }

  if (breakdown.status === 'CRITICAL') {
    return (
      <span
        role="timer"
        aria-live="off"
        title={`Due ${formattedTarget}`}
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-rose-200 bg-rose-50/70 text-rose-800 text-xs font-semibold font-mono tabular-nums whitespace-nowrap ${className}`}
      >
        <Clock className="w-3.5 h-3.5 text-rose-600 shrink-0" />
        <span>{variant === 'compact' ? clockText : `Critical ${clockText}`}</span>
      </span>
    );
  }

  if (breakdown.status === 'AT_RISK') {
    return (
      <span
        role="timer"
        aria-live="off"
        title={`Due ${formattedTarget}`}
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 text-xs font-medium font-mono tabular-nums whitespace-nowrap ${className}`}
      >
        <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
        <span>{variant === 'compact' ? clockText : `At Risk ${clockText}`}</span>
      </span>
    );
  }

  return (
    <span
      role="timer"
      aria-live="off"
      title={`Due ${formattedTarget}`}
      className={`inline-flex items-center gap-1.5 text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap ${className}`}
    >
      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      <span>{variant === 'compact' ? clockText : `${clockText} left`}</span>
    </span>
  );
};
