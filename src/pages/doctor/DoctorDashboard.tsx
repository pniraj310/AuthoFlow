import React from 'react';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PriorityBadge } from '../../components/common/PriorityBadge';
import { SlaCountdown } from '../../components/common/SlaCountdown';
import { UrgentSlaMonitor } from '../../components/dashboard/UrgentSlaMonitor';
import { 
  Users, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  PlusCircle, 
  FileText, 
  Sparkles,
  ArrowRight
} from 'lucide-react';

interface DoctorDashboardProps {
  onOpenCreateModal: () => void;
  onSelectAuthorization: (id: string) => void;
}

export const DoctorDashboard: React.FC<DoctorDashboardProps> = ({ onOpenCreateModal, onSelectAuthorization }) => {
  const { authorizations, currentUser } = useAuthFlow();

  // Metrics
  const total = authorizations.length;
  const pending = authorizations.filter(a => ['SUBMITTED', 'UNDER_REVIEW', 'READY_FOR_REVIEW', 'AI_VALIDATION'].includes(a.status)).length;
  const approved = authorizations.filter(a => a.status === 'APPROVED' || a.status === 'SCHEDULED' || a.status === 'COMPLETED').length;
  const infoRequired = authorizations.filter(a => a.status === 'ADDITIONAL_INFORMATION_REQUIRED');

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Welcome back, {currentUser?.firstName} {currentUser?.lastName}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {currentUser?.organization || 'Attending Physician Portal'}
          </p>
        </div>

        <button
          onClick={onOpenCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
        >
          <PlusCircle className="w-4 h-4" />
          <span>New Prior Authorization Request</span>
        </button>
      </div>

      {/* Action Required Banner for Doctor */}
      {infoRequired.length > 0 && (
        <div className="p-4 rounded-xl border border-orange-200 bg-orange-50/50 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-orange-100 text-orange-700">
              <AlertCircle className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-orange-950">
                Action Required on {infoRequired.length} Authorization Request(s)
              </h4>
              <p className="text-xs text-orange-800 mt-0.5">
                {infoRequired[0].paNumber} ({infoRequired[0].patientName}) requires supplemental physical therapy records.
              </p>
            </div>
          </div>
          <button
            onClick={() => onSelectAuthorization(infoRequired[0].id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-orange-600 hover:bg-orange-500 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors shrink-0"
          >
            <span>Respond Now</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Live Urgent SLA Countdown Monitor */}
      <UrgentSlaMonitor
        authorizations={authorizations}
        onSelectAuthorization={onSelectAuthorization}
        title="Active SLA Deadlines"
        maxItems={4}
      />

      {/* Recent Prior Authorizations Grid */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
            Recent Physician Prior Authorizations
          </h3>
          <span className="text-xs text-slate-500">
            Showing all active patients
          </span>
        </div>

        {/* Desktop Table View */}
        <div className="overflow-x-auto hidden md:block">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Authorization</th>
                <th className="py-3 px-4">Patient</th>
                <th className="py-3 px-4">Procedure</th>
                <th className="py-3 px-4">Diagnosis</th>
                <th className="py-3 px-4">Payer</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">SLA Deadline</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {authorizations.map(auth => (
                <tr
                  key={auth.id}
                  className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  onClick={() => onSelectAuthorization(auth.id)}
                >
                  <td className="py-3.5 px-4 font-mono font-semibold text-teal-800 whitespace-nowrap">
                    {auth.paNumber}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span className="font-medium text-slate-900 block">{auth.patientName}</span>
                    <span className="text-[10px] font-mono text-slate-400">{auth.patientMrn}</span>
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="font-medium text-slate-800 block truncate max-w-[200px]" title={auth.procedureName}>
                      {auth.procedureName}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">CPT {auth.procedureCode}</span>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-600">
                    {auth.diagnosisCode}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 truncate max-w-[140px]">
                    {auth.insuranceProviderName}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <StatusBadge status={auth.status} size="sm" />
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <SlaCountdown
                      deadline={auth.slaDeadline}
                      requestedDate={auth.requestedDate}
                      urgency={auth.urgency}
                      isBreached={auth.slaBreached}
                      isTerminal={['APPROVED', 'DENIED', 'COMPLETED'].includes(auth.status)}
                    />
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectAuthorization(auth.id);
                      }}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                    >
                      Manage &rarr;
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Card Feed */}
        <div className="block md:hidden divide-y divide-slate-100">
          {authorizations.map(auth => (
            <div
              key={auth.id}
              onClick={() => onSelectAuthorization(auth.id)}
              className="p-4 hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-teal-800">{auth.paNumber}</span>
                <StatusBadge status={auth.status} size="sm" />
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-900 flex items-center justify-between">
                  <span>{auth.patientName}</span>
                  <span className="text-[10px] font-mono text-slate-400">{auth.patientMrn}</span>
                </div>
                <div className="text-xs text-slate-700 line-clamp-1 mt-0.5">
                  {auth.procedureName}
                </div>
                <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex items-center gap-2">
                  <span>CPT {auth.procedureCode}</span>
                  <span>·</span>
                  <span className="truncate">{auth.insuranceProviderName}</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2">
                <SlaCountdown
                  deadline={auth.slaDeadline}
                  requestedDate={auth.requestedDate}
                  urgency={auth.urgency}
                  isBreached={auth.slaBreached}
                  isTerminal={['APPROVED', 'DENIED', 'COMPLETED'].includes(auth.status)}
                  variant="compact"
                />
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectAuthorization(auth.id);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg cursor-pointer"
                >
                  <span>Manage</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
