import React from 'react';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { SlaCountdown } from '../../components/common/SlaCountdown';
import { UrgentSlaMonitor } from '../../components/dashboard/UrgentSlaMonitor';
import { Building2, Calendar, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';

interface HospitalDashboardProps {
  onSelectAuthorization: (id: string) => void;
}

export const HospitalDashboard: React.FC<HospitalDashboardProps> = ({ onSelectAuthorization }) => {
  const { authorizations, scheduleTreatment } = useAuthFlow();

  const approvedForScheduling = authorizations.filter(a => a.status === 'APPROVED');
  const alreadyScheduled = authorizations.filter(a => a.status === 'SCHEDULED');

  return (
    <div className="space-y-6">
      {/* Hospital Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              MetroHealth Academic Medical Center
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Hospital Operations · Surgical Suite &amp; Inpatient Scheduling Intake
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6">
          <div className="p-4 rounded-lg bg-emerald-50/50 border border-emerald-100">
            <span className="text-xs font-semibold text-emerald-800 block">Ready for Scheduling</span>
            <div className="text-2xl font-bold font-mono text-emerald-900 mt-1">
              {approvedForScheduling.length} cases
            </div>
            <span className="text-[11px] text-emerald-700 mt-0.5 block">Approved by payer</span>
          </div>

          <div className="p-4 rounded-lg bg-blue-50/50 border border-blue-100">
            <span className="text-xs font-semibold text-blue-800 block">Confirmed Appointments</span>
            <div className="text-2xl font-bold font-mono text-blue-900 mt-1">
              {alreadyScheduled.length} cases
            </div>
            <span className="text-[11px] text-blue-700 mt-0.5 block">Operating room assigned</span>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-xs font-semibold text-slate-700 block">Total Active In Hospital</span>
            <div className="text-2xl font-bold font-mono text-slate-900 mt-1">
              {authorizations.length} cases
            </div>
            <span className="text-[11px] text-slate-500 mt-0.5 block">Across all medical specialties</span>
          </div>
        </div>
      </div>

      {/* Live Urgent SLA Countdown Monitor */}
      <UrgentSlaMonitor
        authorizations={authorizations}
        onSelectAuthorization={onSelectAuthorization}
        title="Pending Authorization SLA Monitor"
        maxItems={4}
      />

      {/* Action Required: Approved Cases Awaiting Scheduling */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs">
        <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide mb-3 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-teal-600" />
          <span>Approved Authorizations Ready for Procedure Scheduling</span>
        </h3>

        {approvedForScheduling.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No approved authorizations currently pending surgical scheduling.
          </div>
        ) : (
          <div>
            {/* Desktop Table */}
            <div className="overflow-x-auto hidden md:block">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Authorization #</th>
                    <th className="py-2.5 px-3">Patient</th>
                    <th className="py-2.5 px-3">Procedure</th>
                    <th className="py-2.5 px-3">Attending Physician</th>
                    <th className="py-2.5 px-3">Payer Determination</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {approvedForScheduling.map(auth => (
                    <tr key={auth.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-3 font-mono font-semibold text-teal-800">{auth.paNumber}</td>
                      <td className="py-3 px-3 font-medium text-slate-800">{auth.patientName}</td>
                      <td className="py-3 px-3 truncate max-w-[200px]">{auth.procedureName}</td>
                      <td className="py-3 px-3 text-slate-600">{auth.doctorName}</td>
                      <td className="py-3 px-3 text-emerald-700 font-medium">✓ Approved</td>
                      <td className="py-3 px-3 text-right">
                        <button
                          onClick={() => onSelectAuthorization(auth.id)}
                          className="inline-flex items-center gap-1 px-3 py-1 bg-teal-600 hover:bg-teal-500 text-white rounded text-xs font-semibold shadow-2xs cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Schedule</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Feed */}
            <div className="block md:hidden divide-y divide-slate-100">
              {approvedForScheduling.map(auth => (
                <div key={auth.id} className="p-4 space-y-2 hover:bg-slate-50 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-teal-800">{auth.paNumber}</span>
                    <span className="text-xs text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      ✓ Approved
                    </span>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{auth.patientName}</div>
                    <div className="text-xs text-slate-700 line-clamp-1">{auth.procedureName}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{auth.doctorName}</div>
                  </div>
                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={() => onSelectAuthorization(auth.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-semibold shadow-2xs cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Schedule Procedure</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
