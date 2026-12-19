import React, { useEffect, useMemo, useState } from 'react';
import { PriorAuthorization } from '../../types';
import { computeSlaBreakdown, formatSlaClock } from '../common/SlaCountdown';
import { AlertTriangle, CheckCircle2, Clock, ArrowRight } from 'lucide-react';

interface UrgentSlaMonitorProps {
  authorizations: PriorAuthorization[];
  onSelectAuthorization: (id: string) => void;
  title?: string;
  maxItems?: number;
}

const TERMINAL_STATUSES = new Set(['APPROVED', 'DENIED', 'COMPLETED']);

export const UrgentSlaMonitor: React.FC<UrgentSlaMonitorProps> = ({
  authorizations,
  onSelectAuthorization,
  title = 'Live SLA Countdown Monitor',
  maxItems = 5
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [filterMode, setFilterMode] = useState<'urgent' | 'all'>('all');

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  const { counts, rows } = useMemo(() => {
    const active = authorizations.filter(a => !TERMINAL_STATUSES.has(a.status));

    const enriched = active
      .map(auth => {
        const breakdown = computeSlaBreakdown(auth.slaDeadline, nowMs, {
          requestedDate: auth.requestedDate,
          isBreached: auth.slaBreached,
          urgency: auth.urgency
        });
        const deadlineMs = new Date(auth.slaDeadline).getTime();
        return {
          auth,
          breakdown,
          sortKey: Number.isNaN(deadlineMs) ? Number.MAX_SAFE_INTEGER : deadlineMs
        };
      })
      .sort((a, b) => {
        const rank = (status: string) => {
          if (status === 'BREACHED') return 0;
          if (status === 'CRITICAL') return 1;
          if (status === 'AT_RISK') return 2;
          return 3;
        };
        const rDiff = rank(a.breakdown.status) - rank(b.breakdown.status);
        if (rDiff !== 0) return rDiff;
        return a.sortKey - b.sortKey;
      });

    const breached = enriched.filter(e => e.breakdown.status === 'BREACHED').length;
    const critical = enriched.filter(e => e.breakdown.status === 'CRITICAL').length;
    const atRisk = enriched.filter(e => e.breakdown.status === 'AT_RISK').length;
    const onTrack = enriched.filter(e => e.breakdown.status === 'ON_TRACK').length;

    const filtered =
      filterMode === 'urgent'
        ? enriched.filter(
            e =>
              e.breakdown.status === 'BREACHED' ||
              e.breakdown.status === 'CRITICAL' ||
              e.breakdown.status === 'AT_RISK' ||
              e.auth.urgency === 'EMERGENCY' ||
              e.auth.urgency === 'URGENT'
          )
        : enriched;

    return {
      counts: { total: enriched.length, breached, critical, atRisk, onTrack },
      rows: filtered.slice(0, maxItems)
    };
  }, [authorizations, nowMs, filterMode, maxItems]);

  return (
    <section
      aria-label={title}
      className="bg-white rounded-xl border border-slate-200 overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-teal-700 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 truncate">{title}</h3>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-600">
            <span className={counts.breached > 0 ? 'font-semibold text-rose-700' : 'text-slate-500'}>
              {counts.breached} overdue
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className={counts.critical > 0 ? 'font-semibold text-rose-700' : 'text-slate-500'}>
              {counts.critical} critical (&le;2h)
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className={counts.atRisk > 0 ? 'font-semibold text-amber-800' : 'text-slate-500'}>
              {counts.atRisk} at risk (&le;8h)
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-teal-800">{counts.onTrack} on track</span>
          </div>
        </div>

        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filterMode === 'all'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Active ({counts.total})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('urgent')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filterMode === 'urgent'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Urgent &amp; Due Soon
          </button>
        </div>
      </div>

      {/* Rows */}
      {rows.length === 0 ? (
        <div className="px-5 py-8 text-center flex flex-col items-center gap-1.5">
          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          <p className="text-xs font-medium text-slate-700">
            {filterMode === 'urgent'
              ? 'No urgent or overdue prior authorizations right now.'
              : 'No active prior authorizations pending SLA resolution.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {rows.map(({ auth, breakdown }) => {
            const clockText = formatSlaClock(breakdown);
            const targetTime = new Date(auth.slaDeadline);
            const dueLabel = Number.isNaN(targetTime.getTime())
              ? 'No deadline'
              : targetTime.toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit'
                });

            const barColor =
              breakdown.status === 'BREACHED'
                ? 'bg-rose-600'
                : breakdown.status === 'CRITICAL'
                  ? 'bg-rose-500'
                  : breakdown.status === 'AT_RISK'
                    ? 'bg-amber-500'
                    : 'bg-teal-600';

            const textColor =
              breakdown.status === 'BREACHED' || breakdown.status === 'CRITICAL'
                ? 'text-rose-700'
                : breakdown.status === 'AT_RISK'
                  ? 'text-amber-800'
                  : 'text-teal-800';

            return (
              <button
                key={auth.id}
                type="button"
                onClick={() => onSelectAuthorization(auth.id)}
                className="w-full px-5 py-3.5 text-left hover:bg-slate-50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-mono font-bold text-slate-900">{auth.paNumber}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-medium text-slate-800 truncate">{auth.patientName}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-[11px] font-medium text-slate-500">{auth.urgency}</span>
                  </div>

                  <p className="text-xs text-slate-600 truncate max-w-xl">{auth.procedureName}</p>

                  <div className="flex items-center gap-2.5 max-w-md">
                    <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                        style={{ width: `${Math.round(breakdown.elapsedPercent)}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-slate-500 shrink-0">
                      {Math.round(breakdown.elapsedPercent)}% elapsed
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                  <div className="md:text-right">
                    <div className={`inline-flex items-center gap-1.5 font-mono tabular-nums text-sm font-bold ${textColor}`}>
                      {breakdown.status === 'BREACHED' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                      <span>{clockText}</span>
                    </div>
                    <div className="text-[10.5px] font-mono tabular-nums text-slate-500">
                      {breakdown.label} · Due {dueLabel}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-300 shrink-0 hidden sm:block" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
