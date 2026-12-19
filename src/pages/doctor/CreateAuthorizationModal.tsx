import React, { useState } from 'react';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { INITIAL_PATIENTS, INITIAL_HOSPITALS, INITIAL_INSURANCE } from '../../data/mockData';
import { DocumentUploader } from '../../components/documents/DocumentUploader';
import { AuthDocument, UrgencyTier } from '../../types';
import { X, PlusCircle, FileText, CheckCircle2 } from 'lucide-react';

interface CreateAuthorizationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CreateAuthorizationModal: React.FC<CreateAuthorizationModalProps> = ({ isOpen, onClose }) => {
  const { createAuthorization } = useAuthFlow();

  const [selectedPatientId, setSelectedPatientId] = useState(INITIAL_PATIENTS[0].id);
  const [selectedHospitalId, setSelectedHospitalId] = useState(INITIAL_HOSPITALS[0].id);
  const [selectedInsuranceId, setSelectedInsuranceId] = useState(INITIAL_INSURANCE[0].id);
  
  // Clinical codes
  const [diagnosisCode, setDiagnosisCode] = useState('M23.22');
  const [diagnosisDescription, setDiagnosisDescription] = useState('Derangement of meniscus due to tear, right knee');
  const [procedureCode, setProcedureCode] = useState('29881');
  const [procedureName, setProcedureName] = useState('Arthroscopy, knee, surgical; with meniscectomy');
  const [treatmentType, setTreatmentType] = useState('Outpatient Orthopedic Surgery');
  const [urgency, setUrgency] = useState<UrgencyTier>('ROUTINE');
  const [clinicalJustification, setClinicalJustification] = useState(
    'Patient has failed 6 weeks of conservative therapy with persistent mechanical locking symptoms and inability to weight bear.'
  );

  const [tempDocs, setTempDocs] = useState<AuthDocument[]>([]);

  if (!isOpen) return null;

  const handleAddTempDoc = (doc: Omit<AuthDocument, 'id' | 'authorizationId' | 'uploadTimestamp' | 'verificationStatus'>) => {
    const fullDoc: AuthDocument = {
      ...doc,
      id: `doc-${Date.now()}`,
      authorizationId: '',
      uploadTimestamp: new Date().toISOString(),
      verificationStatus: 'PENDING'
    };
    setTempDocs(prev => [...prev, fullDoc]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const patient = INITIAL_PATIENTS.find(p => p.id === selectedPatientId) || INITIAL_PATIENTS[0];
    const hospital = INITIAL_HOSPITALS.find(h => h.id === selectedHospitalId) || INITIAL_HOSPITALS[0];
    const insurance = INITIAL_INSURANCE.find(i => i.id === selectedInsuranceId) || INITIAL_INSURANCE[0];

    createAuthorization({
      patientId: patient.id,
      patientName: patient.name,
      patientMrn: patient.mrn,
      patientDob: patient.dateOfBirth,
      hospitalId: hospital.id,
      hospitalName: hospital.name,
      insuranceProviderId: insurance.id,
      insuranceProviderName: insurance.name,
      policyNumber: patient.policyNumber,
      diagnosisCode,
      diagnosisDescription,
      procedureCode,
      procedureName,
      treatmentType,
      urgency,
      clinicalJustification,
      documents: tempDocs
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <PlusCircle className="w-5 h-5 text-teal-400" />
            <h3 className="text-base font-bold">New Prior Authorization Request</h3>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {/* Patient & Hospital selection */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Patient</label>
              <select
                value={selectedPatientId}
                onChange={e => setSelectedPatientId(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
              >
                {INITIAL_PATIENTS.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.mrn})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Hospital / Facility</label>
              <select
                value={selectedHospitalId}
                onChange={e => setSelectedHospitalId(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
              >
                {INITIAL_HOSPITALS.map(h => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Insurance Provider</label>
              <select
                value={selectedInsuranceId}
                onChange={e => setSelectedInsuranceId(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
              >
                {INITIAL_INSURANCE.map(i => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Diagnosis & Procedure */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Diagnosis (ICD-10 Code &amp; Title)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={diagnosisCode}
                  onChange={e => setDiagnosisCode(e.target.value)}
                  placeholder="e.g. M23.22"
                  className="w-24 text-xs font-mono rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
                  required
                />
                <input
                  type="text"
                  value={diagnosisDescription}
                  onChange={e => setDiagnosisDescription(e.target.value)}
                  placeholder="Condition description"
                  className="flex-1 text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Procedure (CPT Code &amp; Name)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={procedureCode}
                  onChange={e => setProcedureCode(e.target.value)}
                  placeholder="e.g. 29881"
                  className="w-24 text-xs font-mono rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
                  required
                />
                <input
                  type="text"
                  value={procedureName}
                  onChange={e => setProcedureName(e.target.value)}
                  placeholder="Procedure description"
                  className="flex-1 text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
                  required
                />
              </div>
            </div>
          </div>

          {/* Urgency & Treatment Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Urgency Level</label>
              <select
                value={urgency}
                onChange={e => setUrgency(e.target.value as UrgencyTier)}
                className="w-full text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800 font-medium"
              >
                <option value="ROUTINE">Routine (48-Hour SLA Target)</option>
                <option value="URGENT">Urgent (24-Hour SLA Target)</option>
                <option value="EMERGENCY">Emergency (6-Hour SLA Fast-Track)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Treatment Classification</label>
              <input
                type="text"
                value={treatmentType}
                onChange={e => setTreatmentType(e.target.value)}
                placeholder="e.g. Outpatient Surgery"
                className="w-full text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
              />
            </div>
          </div>

          {/* Clinical Justification */}
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              Clinical Justification &amp; Medical Necessity Summary
            </label>
            <textarea
              rows={3}
              value={clinicalJustification}
              onChange={e => setClinicalJustification(e.target.value)}
              className="w-full text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800 leading-relaxed"
              required
            />
          </div>

          {/* Document Upload Section */}
          <div className="pt-2 border-t border-slate-100">
            <DocumentUploader onUpload={handleAddTempDoc} />
          </div>

          {/* Attached Files List */}
          {tempDocs.length > 0 && (
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <span className="text-xs font-semibold text-slate-700 block mb-1.5">
                Attached Documents ({tempDocs.length})
              </span>
              <div className="space-y-1">
                {tempDocs.map((doc, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs text-slate-700">
                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                    <span className="font-medium">{doc.fileName}</span>
                    <span className="text-[10px] text-slate-400">({doc.documentType})</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Submit Action */}
          <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 rounded-lg shadow-sm transition-colors"
            >
              Create Authorization Draft
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
