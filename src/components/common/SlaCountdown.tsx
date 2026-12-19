import React, { useState, useEffect } from 'react';
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';

interface SlaCountdownProps {
  deadline: string;
  isBreached?: boolean;
  isTerminal?: boolean; // Approved, Denied, Completed
}

export const SlaCountdown: React.FC<SlaCountdownProps> = ({ deadline, isBreached, isTerminal = false }) => {
  const [timeLeft, setTimeLeft] = useState<{ hours: number; minutes: number; isNegative: boolean }>({
    hours: 0,
    minutes: 0,
    isNegative: false
  });

  useEffect(() => {
    const calculate = () => {
      const target = new Date(deadline).getTime();
      const current = Date.now();
      const diffMs = target - current;

      const isNegative = diffMs < 0;
      const absDiff = Math.abs(diffMs);
      const hours = Math.floor(absDiff / (1000 * 60 * 60));
      const minutes = Math.floor((absDiff % (1000 * 60 * 60)) / (1000 * 60));

      setTimeLeft({ hours, minutes, isNegative });
    };

    calculate();
    const interval = setInterval(calculate, 30000); // refresh every 30s
    return () => clearInterval(interval);
  }, [deadline]);

  if (isTerminal) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-500 font-mono tabular-nums">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
        <span>SLA Closed</span>
      </span>
    );
  }

  const isOverdue = timeLeft.isNegative || isBreached;
  const isApproaching = !isOverdue && timeLeft.hours < 8;

  if (isOverdue) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-rose-200 bg-rose-50 text-rose-700 text-xs font-medium font-mono tabular-nums">
        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 animate-pulse" />
        <span>Breached (-{timeLeft.hours}h {timeLeft.minutes}m)</span>
      </span>
    );
  }

  if (isApproaching) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 text-xs font-medium font-mono tabular-nums">
        <Clock className="w-3.5 h-3.5 text-amber-600 animate-pulse" />
        <span>Approaching ({timeLeft.hours}h {timeLeft.minutes}m)</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 font-mono tabular-nums">
      <Clock className="w-3.5 h-3.5 text-slate-400" />
      <span>{timeLeft.hours}h {timeLeft.minutes}m remaining</span>
    </span>
  );
};
