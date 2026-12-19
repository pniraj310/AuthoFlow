import React from 'react';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { SlaCountdown } from '../../components/common/SlaCountdown';
import { AuthorizationTimeline } from '../../components/timeline/AuthorizationTimeline';
import { DocumentUploader } from '../../components/documents/DocumentUploader';
import { ShieldCheck, Phone, FileText } from 'lucide-react';

interface PatientDashboardProps {
  onSelectAuthorization: (id: string) => void;
}

export const PatientDashboard: React.FC<PatientDashboardProps> = ({ onSelectAuthorization }) => {
  const { authorizations, uploadDocumentToAuth, currentUser } = useAuthFlow();

  const fullName = currentUser ? `${currentUser.firstName} ${currentUser.lastName}` : 'Patient';
  const initials = currentUser
    ? `${currentUser.firstName[0] || ''}${currentUser.lastName[0] || ''}`.toUpperCase()
    : 'PT';
  const activeAuth = authorizations[0] || null;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-teal-600 text-white font-bold flex items-center justify-center text-lg">
              {initials}
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">{fullName}</h2>
              <div className="flex items-center gap-2 text-xs text-slate-500 font-mono mt-0.5">
                <span>{currentUser?.mrn || 'PATIENT PORTAL'}</span>
                <span>·</span>
                <span>{currentUser?.email}</span>
              </div>
            </div>
          </div>

          {currentUser?.phoneNumber && (
            <div className="flex items-center gap-2 text-xs bg-slate-50 p-2 rounded-lg border border-slate-200">
              <Phone className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-600">
                Contact: <strong>{currentUser.phoneNumber}</strong>
              </span>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-teal-50/50 border border-teal-100">
            <div className="flex items-center gap-1.5 text-teal-800 font-semibold mb-1">
              <ShieldCheck className="w-4 h-4 text-teal-600" />
              <span>Portal Access</span>
            </div>
            <span className="text-slate-800 font-medium">Authenticated Patient Account</span>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-slate-400 block font-medium">Active Authorizations</span>
            <span className="font-mono font-bold text-slate-800">{authorizations.length}</span>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-slate-400 block font-medium">Account Status</span>
            <span className="text-emerald-700 font-semibold">{currentUser?.status || 'ACTIVE'}</span>
          </div>
        </div>
      </div>

      {activeAuth ? (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold text-teal-800">{activeAuth.paNumber}</span>
                <StatusBadge status={activeAuth.status} />
              </div>
              <h3 className="text-base font-bold text-slate-900 mt-1">{activeAuth.procedureName}</h3>
            </div>

            <button
              onClick={() => onSelectAuthorization(activeAuth.id)}
              className="text-xs text-teal-700 hover:text-teal-900 font-semibold hover:underline cursor-pointer"
            >
              View Full Clinical File &rarr;
            </button>
          </div>

          <div className="mt-4">
            <SlaCountdown
              variant="banner"
              deadline={activeAuth.slaDeadline}
              requestedDate={activeAuth.requestedDate}
              urgency={activeAuth.urgency}
              isBreached={activeAuth.slaBreached}
              isTerminal={['APPROVED', 'DENIED', 'COMPLETED'].includes(activeAuth.status)}
            />
          </div>

          <div className="mt-4">
            <AuthorizationTimeline status={activeAuth.status} history={activeAuth.statusHistory} />
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100">
            <h4 className="text-xs font-semibold text-slate-800 mb-2">Upload Personal or Insurance Documents</h4>
            <DocumentUploader onUpload={(doc) => uploadDocumentToAuth(activeAuth.id, doc)} />
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center shadow-2xs space-y-2">
          <div className="mx-auto w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900">No Prior Authorization Requests Yet</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            When your attending physician submits a prior authorization request on your behalf, you will see real-time status updates and clinical milestones here.
          </p>
        </div>
      )}

      {authorizations.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide mb-3">
            Your Prior Authorizations History
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Authorization #</th>
                  <th className="py-2.5 px-3">Procedure</th>
                  <th className="py-2.5 px-3">Doctor &amp; Facility</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">SLA Target</th>
                  <th className="py-2.5 px-3">Requested Date</th>
                  <th className="py-2.5 px-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {authorizations.map(auth => (
                  <tr key={auth.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-3 font-mono font-semibold text-teal-800">{auth.paNumber}</td>
                    <td className="py-3 px-3 font-medium text-slate-800 truncate max-w-[200px]">{auth.procedureName}</td>
                    <td className="py-3 px-3 text-slate-600">{auth.doctorName} · {auth.hospitalName}</td>
                    <td className="py-3 px-3"><StatusBadge status={auth.status} size="sm" /></td>
                    <td className="py-3 px-3">
                      <SlaCountdown
                        deadline={auth.slaDeadline}
                        requestedDate={auth.requestedDate}
                        urgency={auth.urgency}
                        isBreached={auth.slaBreached}
                        isTerminal={['APPROVED', 'DENIED', 'COMPLETED'].includes(auth.status)}
                        variant="compact"
                      />
                    </td>
                    <td className="py-3 px-3 text-slate-500">{new Date(auth.requestedDate).toLocaleDateString()}</td>
                    <td className="py-3 px-3 text-right">
                      <button
                        onClick={() => onSelectAuthorization(auth.id)}
                        className="text-xs text-teal-700 font-semibold hover:underline cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
