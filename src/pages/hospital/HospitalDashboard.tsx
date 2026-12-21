import React, { useState } from 'react';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { UrgentSlaMonitor } from '../../components/dashboard/UrgentSlaMonitor';
import { Building2, Calendar, CheckCircle2, Clock, X } from 'lucide-react';

interface HospitalDashboardProps {
  onSelectAuthorization: (id: string) => void;
}

export const HospitalDashboard: React.FC<HospitalDashboardProps> = ({ onSelectAuthorization }) => {
  const { authorizations, scheduleTreatment } = useAuthFlow();

  const [scheduleTarget, setScheduleTarget] = useState<{ id: string; paNumber: string; patientName: string; procedureName: string } | null>(null);
  const [scheduleDate, setScheduleDate] = useState(new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0]);
  const [scheduleTime, setScheduleTime] = useState('09:30');
  const [feedback, setFeedback] = useState<string | null>(null);

  const approvedForScheduling = authorizations.filter(a => a.status === 'APPROVED');
  const alreadyScheduled = authorizations.filter(a => a.status === 'SCHEDULED');

  const handleConfirmSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleTarget || !scheduleDate) return;
    const combined = scheduleTime ? `${scheduleDate} ${scheduleTime}` : scheduleDate;
    scheduleTreatment(scheduleTarget.id, combined);
    setFeedback(`Treatment scheduled for ${scheduleTarget.paNumber} on ${scheduleDate}${scheduleTime ? ` at ${scheduleTime}` : ''}.`);
    setScheduleTarget(null);
  };

  return (
    <div className="space-y-6">
      {/* Hospital Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-bold text-slate-900">
              Treatment Scheduling
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Hospital Operations · Authorized Procedure &amp; Inpatient Scheduling Intake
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
            <span className="text-[11px] text-blue-700 mt-0.5 block">Schedule assigned</span>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-xs font-semibold text-slate-700 block">Total Active Cases</span>
            <div className="text-2xl font-bold font-mono text-slate-900 mt-1">
              {authorizations.length} cases
            </div>
            <span className="text-[11px] text-slate-500 mt-0.5 block">Across authorized specialties</span>
          </div>
        </div>
      </div>

      {feedback && (
        <div className="animate-feedback-pop flex items-center gap-2 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Live Urgent SLA Countdown Monitor */}
      <UrgentSlaMonitor
        authorizations={authorizations}
        onSelectAuthorization={onSelectAuthorization}
        title="Pending Authorization SLA Monitor"
        maxItems={4}
      />

      {/* Action Required: Approved Cases Awaiting Scheduling */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide mb-3 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-teal-600" />
          <span>Approved Authorizations Ready for Procedure Scheduling</span>
        </h2>

        {approvedForScheduling.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            No approved authorizations currently pending treatment scheduling.
          </div>
        ) : (
          <div>
            <div className="overflow-x-auto hidden md:block">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Authorization #</th>
                    <th className="py-2.5 px-3">Patient Reference</th>
                    <th className="py-2.5 px-3">Procedure</th>
                    <th className="py-2.5 px-3">Attending Physician</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {approvedForScheduling.map(auth => (
                    <tr key={auth.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-3 font-mono font-semibold text-teal-800">{auth.paNumber}</td>
                      <td className="py-3 px-3 font-medium text-slate-800">
                        <div>{auth.patientName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{auth.patientMrn}</div>
                      </td>
                      <td className="py-3 px-3 truncate max-w-[200px]">{auth.procedureName}</td>
                      <td className="py-3 px-3 text-slate-600">{auth.doctorName}</td>
                      <td className="py-3 px-3"><StatusBadge status={auth.status} /></td>
                      <td className="py-3 px-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() =>
                            setScheduleTarget({
                              id: auth.id,
                              paNumber: auth.paNumber,
                              patientName: auth.patientName,
                              procedureName: auth.procedureName
                            })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white rounded text-xs font-semibold shadow-2xs cursor-pointer"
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

            <div className="block md:hidden divide-y divide-slate-100">
              {approvedForScheduling.map(auth => (
                <div key={auth.id} className="p-4 space-y-2 hover:bg-slate-50 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-teal-800">{auth.paNumber}</span>
                    <StatusBadge status={auth.status} />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{auth.patientName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{auth.patientMrn}</div>
                    <div className="text-xs text-slate-700 line-clamp-1 mt-0.5">{auth.procedureName}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{auth.doctorName}</div>
                  </div>
                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setScheduleTarget({
                          id: auth.id,
                          paNumber: auth.paNumber,
                          patientName: auth.patientName,
                          procedureName: auth.procedureName
                        })
                      }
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

      {/* Confirmed Scheduled Treatments */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide mb-3 flex items-center gap-2">
          <Clock className="w-4 h-4 text-blue-600" />
          <span>Confirmed Treatment Schedules</span>
        </h2>

        {alreadyScheduled.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            No treatments have been scheduled yet. Approved authorizations appear above for scheduling.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Authorization #</th>
                  <th className="py-2.5 px-3">Patient Reference</th>
                  <th className="py-2.5 px-3">Attending Physician</th>
                  <th className="py-2.5 px-3">Treatment Date &amp; Time</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alreadyScheduled.map(auth => (
                  <tr key={auth.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-3 font-mono font-semibold text-teal-800">{auth.paNumber}</td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-900">{auth.patientName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{auth.patientMrn}</div>
                    </td>
                    <td className="py-3 px-3 text-slate-700">{auth.doctorName}</td>
                    <td className="py-3 px-3 font-mono text-slate-700">
                      {auth.appointmentDate || 'Pending time confirmation'}
                    </td>
                    <td className="py-3 px-3"><StatusBadge status={auth.status} /></td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectAuthorization(auth.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
                      >
                        View Case
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inline Scheduling Modal */}
      {scheduleTarget && (
        <div
          className="animate-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          onClick={() => setScheduleTarget(null)}
        >
          <form
            onSubmit={handleConfirmSchedule}
            onClick={e => e.stopPropagation()}
            className="animate-modal-enter w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Schedule Treatment</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {scheduleTarget.paNumber} · {scheduleTarget.patientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScheduleTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">{scheduleTarget.procedureName}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Treatment Date</label>
                <input
                  type="date"
                  required
                  value={scheduleDate}
                  onChange={e => setScheduleDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Time</label>
                <input
                  type="time"
                  required
                  value={scheduleTime}
                  onChange={e => setScheduleTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setScheduleTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
              >
                Confirm Schedule
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
