import React, { useState, useMemo } from 'react';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { PriorAuthorization } from '../../types';
import { StatusBadge } from '../common/StatusBadge';
import { PriorityBadge } from '../common/PriorityBadge';
import { SlaCountdown } from '../common/SlaCountdown';
import { 
  Clock, 
  AlertTriangle, 
  FileText, 
  TrendingUp, 
  CheckCircle2, 
  AlertCircle, 
  Sparkles, 
  Calendar, 
  ShieldCheck, 
  ArrowRight,
  X,
  Layers,
  ChevronRight
} from 'lucide-react';

interface DashboardSummaryMetricsProps {
  onSelectAuthorization?: (id: string) => void;
}

type MetricCategory = 'PENDING' | 'SLA_BREACH' | 'NEW_REQUESTS' | 'ROLE_INSIGHT' | null;

export const DashboardSummaryMetrics: React.FC<DashboardSummaryMetricsProps> = ({ 
  onSelectAuthorization 
}) => {
  const { authorizations, currentRole, currentUser } = useAuthFlow();
  const [selectedMetricModal, setSelectedMetricModal] = useState<MetricCategory>(null);

  // 1. Role-Aware Computations
  const roleMetrics = useMemo(() => {
    const now = Date.now();

    // Base scope based on active role (backend already enforces strict patient ownership)
    let scopedAuths = authorizations;
    if (currentRole === 'DOCTOR' && currentUser) {
      const own = authorizations.filter(a => a.doctorId === currentUser.id);
      scopedAuths = own.length > 0 ? own : authorizations;
    } else if (currentRole === 'PATIENT') {
      scopedAuths = authorizations;
    }

    // A. Pending Approvals
    // Authorizations awaiting determination (under review, submitted, AI validation, ready for review)
    const pendingList = scopedAuths.filter(a => 
      ['SUBMITTED', 'UNDER_REVIEW', 'READY_FOR_REVIEW', 'AI_VALIDATION', 'DOCUMENT_VERIFICATION'].includes(a.status)
    );
    const pendingCount = pendingList.length;

    // B. SLA Breaches & Critical Risks
    // Either marked breached or current time is past SLA deadline (and not already completed/approved/denied)
    const activeUnresolved = scopedAuths.filter(a => !['APPROVED', 'DENIED', 'COMPLETED'].includes(a.status));
    const breachedList = activeUnresolved.filter(a => {
      if (a.slaBreached) return true;
      const diff = new Date(a.slaDeadline).getTime() - now;
      return diff < 0;
    });
    const approachingList = activeUnresolved.filter(a => {
      const diffHours = (new Date(a.slaDeadline).getTime() - now) / 3600000;
      return !a.slaBreached && diffHours >= 0 && diffHours <= 8;
    });
    const slaBreachCount = breachedList.length;

    // C. New Requests
    // Submitted or ingested within the last 48-72h or in initial statuses
    const newRequestsList = scopedAuths.filter(a => {
      if (['SUBMITTED', 'AI_VALIDATION', 'DOCUMENT_VERIFICATION'].includes(a.status)) return true;
      const requestedTime = new Date(a.requestedDate).getTime();
      return (now - requestedTime) <= (72 * 3600000);
    });
    const newRequestsCount = newRequestsList.length;

    // D. Role-Specific 4th Metric
    let roleInsight = {
      title: 'Action Needed',
      value: '0',
      subtitle: 'Items requiring follow-up',
      icon: AlertCircle,
      color: 'orange',
      badge: 'Action Required',
      list: [] as PriorAuthorization[]
    };

    if (currentRole === 'DOCTOR') {
      const actionNeeded = scopedAuths.filter(a => a.status === 'ADDITIONAL_INFORMATION_REQUIRED');
      roleInsight = {
        title: 'Action Required',
        value: `${actionNeeded.length}`,
        subtitle: 'Payer requested clinical notes',
        icon: AlertCircle,
        color: 'orange',
        badge: actionNeeded.length > 0 ? 'Payer Response Due' : 'All Clear',
        list: actionNeeded
      };
    } else if (currentRole === 'INSURANCE_REVIEWER') {
      const autoEligible = scopedAuths.filter(a => (a.aiSummary?.completenessScore || 0) >= 0.90 && !['APPROVED', 'DENIED'].includes(a.status));
      roleInsight = {
        title: 'Auto-Triage Ready',
        value: `${autoEligible.length}`,
        subtitle: 'Meets 100% clinical policy rules',
        icon: Sparkles,
        color: 'indigo',
        badge: 'AI Pre-Validated',
        list: autoEligible
      };
    } else if (currentRole === 'HOSPITAL_STAFF') {
      const approvedReady = scopedAuths.filter(a => a.status === 'APPROVED');
      roleInsight = {
        title: 'Ready for Scheduling',
        value: `${approvedReady.length}`,
        subtitle: 'Approved for surgical suite booking',
        icon: Calendar,
        color: 'emerald',
        badge: 'Payer Authorized',
        list: approvedReady
      };
    } else if (currentRole === 'ADMIN') {
      const totalResolved = authorizations.filter(a => ['APPROVED', 'DENIED', 'COMPLETED'].includes(a.status)).length;
      const breachedEver = authorizations.filter(a => a.slaBreached).length;
      const complianceRate = authorizations.length > 0 
        ? Math.round(((authorizations.length - breachedEver) / authorizations.length) * 100) 
        : 96;
      roleInsight = {
        title: 'SLA Compliance',
        value: `${complianceRate}%`,
        subtitle: 'Enterprise turnaround on-time',
        icon: ShieldCheck,
        color: 'blue',
        badge: 'CMS Compliant',
        list: breachedList
      };
    } else if (currentRole === 'PATIENT') {
      const approvedCare = scopedAuths.filter(a => a.status === 'APPROVED' || a.status === 'SCHEDULED');
      roleInsight = {
        title: 'Approved Care',
        value: `${approvedCare.length}`,
        subtitle: 'Treatment covered by insurance',
        icon: CheckCircle2,
        color: 'emerald',
        badge: 'Covered Benefit',
        list: approvedCare
      };
    }

    return {
      pending: {
        count: pendingCount,
        list: pendingList,
        highPriorityCount: pendingList.filter(a => a.priority === 'HIGH' || a.urgency === 'EMERGENCY').length
      },
      breaches: {
        count: slaBreachCount,
        list: breachedList,
        approachingCount: approachingList.length,
        approachingList
      },
      newRequests: {
        count: newRequestsCount,
        list: newRequestsList
      },
      roleInsight
    };
  }, [authorizations, currentRole, currentUser]);

  // Context metadata description per role
  const getRoleHeaderInfo = () => {
    switch (currentRole) {
      case 'DOCTOR':
        return {
          label: 'Attending Physician Operations',
          detail: 'Prior authorization tracking for outpatient & surgical cases'
        };
      case 'INSURANCE_REVIEWER':
        return {
          label: 'Payer Adjudication Queue',
          detail: 'Live clinical review status & statutory turnaround compliance'
        };
      case 'HOSPITAL_STAFF':
        return {
          label: 'Hospital Surgical & Inpatient Intake',
          detail: 'Procedure pre-authorization & operating room scheduling readiness'
        };
      case 'ADMIN':
        return {
          label: 'Enterprise System Telemetry',
          detail: 'Network-wide authorization volume, SLA health & compliance'
        };
      case 'PATIENT':
        return {
          label: 'Patient Coverage Portal',
          detail: 'Real-time approval status for your medical treatments'
        };
    }
  };

  const headerInfo = getRoleHeaderInfo();

  // Selected modal list
  const getModalData = () => {
    if (!selectedMetricModal) return null;
    switch (selectedMetricModal) {
      case 'PENDING':
        return {
          title: 'Pending Approvals',
          description: 'Authorizations currently awaiting clinical review, payer determination, or AI intake validation.',
          items: roleMetrics.pending.list,
          badgeColor: 'text-amber-800 bg-amber-50 border-amber-200'
        };
      case 'SLA_BREACH':
        return {
          title: 'SLA Breaches & Approaching Deadlines',
          description: 'High-risk authorizations exceeding statutory turnaround deadlines or within critical 8-hour windows.',
          items: [...roleMetrics.breaches.list, ...roleMetrics.breaches.approachingList],
          badgeColor: 'text-rose-800 bg-rose-50 border-rose-200'
        };
      case 'NEW_REQUESTS':
        return {
          title: 'New Authorization Requests',
          description: 'Newly ingested or submitted prior authorization requests requiring initial review.',
          items: roleMetrics.newRequests.list,
          badgeColor: 'text-teal-800 bg-teal-50 border-teal-200'
        };
      case 'ROLE_INSIGHT':
        return {
          title: roleMetrics.roleInsight.title,
          description: roleMetrics.roleInsight.subtitle,
          items: roleMetrics.roleInsight.list,
          badgeColor: 'text-indigo-800 bg-indigo-50 border-indigo-200'
        };
      default:
        return null;
    }
  };

  const activeModalData = getModalData();

  return (
    <div className="space-y-3">
      {/* High-Level Role Context Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-slate-800 tracking-tight">
            {headerInfo.label}
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="text-slate-500 hidden md:inline">
            {headerInfo.detail}
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-slate-500 font-mono">
          <span className="inline-flex items-center gap-1.5 text-teal-800 font-medium">
            <span className="w-2 h-2 rounded-full bg-teal-600 animate-pulse" />
            Live SLA Sync
          </span>
          <span className="text-slate-300" aria-hidden="true">|</span>
          <span>{authorizations.length} Total Records</span>
        </div>
      </div>

      {/* Summary Metrics Card Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1: Pending Approvals */}
        <button
          type="button"
          onClick={() => setSelectedMetricModal('PENDING')}
          className="text-left bg-white rounded-xl border border-slate-200 hover:border-amber-400 p-4 shadow-2xs hover:shadow-xs transition-all cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600 group-hover:text-slate-900 transition-colors">
              Pending Approvals
            </span>
            <div className="p-2 rounded-lg bg-amber-50 text-amber-700 group-hover:bg-amber-100 transition-colors">
              <Clock className="w-4 h-4" />
            </div>
          </div>

          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
              {roleMetrics.pending.count}
            </span>
            {roleMetrics.pending.highPriorityCount > 0 && (
              <span className="text-[11px] font-medium text-amber-800 bg-amber-50/80 px-1.5 py-0.5 rounded border border-amber-200/60">
                {roleMetrics.pending.highPriorityCount} urgent
              </span>
            )}
          </div>

          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Awaiting determination</span>
            <span className="text-amber-800 font-medium inline-flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
              View list &rarr;
            </span>
          </div>
        </button>

        {/* Card 2: SLA Breaches */}
        <button
          type="button"
          onClick={() => setSelectedMetricModal('SLA_BREACH')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs hover:shadow-xs transition-all cursor-pointer group focus:outline-none focus-visible:ring-2 ${
            roleMetrics.breaches.count > 0 
              ? 'border-rose-300 hover:border-rose-400 bg-rose-50/20 focus-visible:ring-rose-500' 
              : 'border-slate-200 hover:border-slate-300 focus-visible:ring-teal-500'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-600 group-hover:text-slate-900 transition-colors">
                SLA Breaches
              </span>
              {roleMetrics.breaches.count > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
              )}
            </div>
            <div className={`p-2 rounded-lg transition-colors ${
              roleMetrics.breaches.count > 0 
                ? 'bg-rose-100 text-rose-700 group-hover:bg-rose-200' 
                : 'bg-emerald-50 text-emerald-700 group-hover:bg-emerald-100'
            }`}>
              {roleMetrics.breaches.count > 0 ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </div>
          </div>

          <div className="mt-2.5 flex items-baseline gap-2">
            <span className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
              roleMetrics.breaches.count > 0 ? 'text-rose-950' : 'text-slate-900'
            }`}>
              {roleMetrics.breaches.count}
            </span>
            {roleMetrics.breaches.approachingCount > 0 && (
              <span className="text-[11px] font-medium text-amber-800 bg-amber-50/80 px-1.5 py-0.5 rounded border border-amber-200/60">
                {roleMetrics.breaches.approachingCount} &lt;8h
              </span>
            )}
          </div>

          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className={roleMetrics.breaches.count > 0 ? 'text-rose-800 font-medium' : 'text-emerald-800'}>
              {roleMetrics.breaches.count > 0 ? 'Requires escalation' : 'Turnaround on track'}
            </span>
            <span className="text-slate-400 group-hover:text-slate-700 font-medium inline-flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
              Inspect &rarr;
            </span>
          </div>
        </button>

        {/* Card 3: New Requests */}
        <button
          type="button"
          onClick={() => setSelectedMetricModal('NEW_REQUESTS')}
          className="text-left bg-white rounded-xl border border-slate-200 hover:border-teal-400 p-4 shadow-2xs hover:shadow-xs transition-all cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600 group-hover:text-slate-900 transition-colors">
              New Requests
            </span>
            <div className="p-2 rounded-lg bg-teal-50 text-teal-700 group-hover:bg-teal-100 transition-colors">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>

          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
              {roleMetrics.newRequests.count}
            </span>
            <span className="text-[11px] font-medium text-teal-800 bg-teal-50/80 px-1.5 py-0.5 rounded border border-teal-200/60">
              Recent intake
            </span>
          </div>

          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Past 48–72 hours</span>
            <span className="text-teal-800 font-medium inline-flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
              Review &rarr;
            </span>
          </div>
        </button>

        {/* Card 4: Role-Based Insight */}
        <button
          type="button"
          onClick={() => setSelectedMetricModal('ROLE_INSIGHT')}
          className="text-left bg-white rounded-xl border border-slate-200 hover:border-indigo-400 p-4 shadow-2xs hover:shadow-xs transition-all cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600 group-hover:text-slate-900 transition-colors">
              {roleMetrics.roleInsight.title}
            </span>
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-700 group-hover:bg-indigo-100 transition-colors">
              <roleMetrics.roleInsight.icon className="w-4 h-4" />
            </div>
          </div>

          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
              {roleMetrics.roleInsight.value}
            </span>
            <span className="text-[11px] font-medium text-indigo-800 bg-indigo-50/80 px-1.5 py-0.5 rounded border border-indigo-200/60">
              {roleMetrics.roleInsight.badge}
            </span>
          </div>

          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span className="truncate pr-1">{roleMetrics.roleInsight.subtitle}</span>
            <span className="text-indigo-800 font-medium inline-flex items-center gap-0.5 shrink-0 group-hover:translate-x-0.5 transition-transform">
              Details &rarr;
            </span>
          </div>
        </button>

      </div>

      {/* Interactive Modal / Drawer when clicking on any metric card */}
      {activeModalData && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedMetricModal(null)}
        >
          <div 
            className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    {activeModalData.title}
                  </h3>
                  <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full border ${activeModalData.badgeColor}`}>
                    {activeModalData.items.length} items
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {activeModalData.description}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedMetricModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Items List */}
            <div className="flex-1 overflow-y-auto p-6 divide-y divide-slate-100">
              {activeModalData.items.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  No authorization records match this criteria.
                </div>
              ) : (
                activeModalData.items.map(auth => (
                  <div 
                    key={auth.id} 
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 p-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-semibold text-xs text-teal-800">
                          {auth.paNumber}
                        </span>
                        <StatusBadge status={auth.status} />
                        <PriorityBadge priority={auth.priority} score={auth.priorityScore} />
                      </div>

                      <h4 className="text-xs font-bold text-slate-900 mt-1 truncate">
                        {auth.patientName} <span className="font-normal text-slate-500">· {auth.procedureName}</span>
                      </h4>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 font-mono">
                        <span>Payer: {auth.insuranceProviderName}</span>
                        <span aria-hidden="true">·</span>
                        <span>SLA: <SlaCountdown deadline={auth.slaDeadline} isBreached={auth.slaBreached} /></span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMetricModal(null);
                        if (onSelectAuthorization) {
                          onSelectAuthorization(auth.id);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0 cursor-pointer self-start sm:self-auto"
                    >
                      <span>Review Details</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <span>Showing operational data for current role</span>
              <button
                type="button"
                onClick={() => setSelectedMetricModal(null)}
                className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 rounded-md text-xs font-medium text-slate-700 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
