import React, { useState } from 'react';
import { DocumentCategory, AuthDocument } from '../../types';
import { UploadCloud, FileText, Check, Plus, AlertCircle } from 'lucide-react';

interface DocumentUploaderProps {
  onUpload: (doc: Omit<AuthDocument, 'id' | 'authorizationId' | 'uploadTimestamp' | 'verificationStatus'>) => void;
  allowedTypes?: DocumentCategory[];
}

export const DocumentUploader: React.FC<DocumentUploaderProps> = ({ onUpload, allowedTypes }) => {
  const [selectedType, setSelectedType] = useState<DocumentCategory>('PRESCRIPTION');
  const [fileName, setFileName] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);

  // Synthetic Presets for instantaneous clinical testing
  const presets: { type: DocumentCategory; name: string; size: number }[] = [
    { type: 'PRESCRIPTION', name: 'Dr_Order_Prescription_Signed.pdf', size: 380400 },
    { type: 'IMAGING_REPORT', name: 'HighRes_Diagnostic_MRI_Study.pdf', size: 2450000 },
    { type: 'CLINICAL_JUSTIFICATION', name: 'Physical_Therapy_Attendance_6Wk_Log.pdf', size: 450000 },
    { type: 'DIAGNOSIS_REPORT', name: 'Histopathology_Biopsy_Diagnostic_Panel.pdf', size: 680000 },
    { type: 'LAB_REPORT', name: 'Comprehensive_Metabolic_Panel_Lab.pdf', size: 310000 },
    { type: 'DOCTOR_REFERRAL', name: 'Specialist_Referral_Consultation_Letter.pdf', size: 290000 }
  ];

  const handleApplyPreset = (preset: typeof presets[0]) => {
    onUpload({
      uploadedBy: 'Physician / Medical Staff',
      documentType: preset.type,
      fileName: preset.name,
      fileSizeBytes: preset.size,
      verificationNotes: 'Synthetic document loaded for protocol verification'
    });
    setIsSuccess(true);
    setTimeout(() => setIsSuccess(false), 2000);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fileName.trim()) return;

    onUpload({
      uploadedBy: 'Physician / Medical Staff',
      documentType: selectedType,
      fileName: fileName.trim().endsWith('.pdf') ? fileName.trim() : `${fileName.trim()}.pdf`,
      fileSizeBytes: Math.floor(Math.random() * 800000) + 200000,
      verificationNotes: 'User uploaded clinical record'
    });
    setFileName('');
    setIsSuccess(true);
    setTimeout(() => setIsSuccess(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Quick Synthetic Document Presets for easy evaluation */}
      <div>
        <label className="text-xs font-semibold text-slate-700 block mb-1.5">
          Attach Synthetic Medical Records (1-Click Preset)
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {presets.map((preset, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleApplyPreset(preset)}
              className="flex items-center justify-between p-2 rounded-lg border border-slate-200 hover:border-teal-400 bg-white hover:bg-teal-50/50 text-left transition-colors group"
            >
              <div className="flex items-center gap-2 truncate pr-2">
                <FileText className="w-4 h-4 text-teal-600 shrink-0" />
                <div className="truncate">
                  <span className="text-xs font-medium text-slate-800 block truncate group-hover:text-teal-900">
                    {preset.name}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {preset.type.replace(/_/g, ' ')} · {(preset.size / 1024).toFixed(0)} KB
                  </span>
                </div>
              </div>
              <Plus className="w-4 h-4 text-slate-400 group-hover:text-teal-600 shrink-0" />
            </button>
          ))}
        </div>
      </div>

      {/* Manual document entry */}
      <form onSubmit={handleManualSubmit} className="pt-2 border-t border-slate-100">
        <label className="text-xs font-semibold text-slate-700 block mb-1.5">
          Or Specify Custom Clinical Document
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value as DocumentCategory)}
            className="text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="PRESCRIPTION">Prescription</option>
            <option value="DIAGNOSIS_REPORT">Diagnosis Report</option>
            <option value="IMAGING_REPORT">Imaging Report (MRI/CT)</option>
            <option value="LAB_REPORT">Lab Report</option>
            <option value="CLINICAL_JUSTIFICATION">Clinical Justification</option>
            <option value="DOCTOR_REFERRAL">Doctor Referral</option>
            <option value="INSURANCE_CARD">Insurance Card</option>
            <option value="OTHER_SUPPORTING_DOCUMENT">Other Supporting Document</option>
          </select>

          <input
            type="text"
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            placeholder="e.g. Spine_MRI_Addendum.pdf"
            className="flex-1 text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />

          <button
            type="submit"
            disabled={!fileName.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-colors"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Upload</span>
          </button>
        </div>
      </form>

      {isSuccess && (
        <div className="flex items-center gap-1.5 p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 animate-in fade-in duration-200">
          <Check className="w-3.5 h-3.5 text-emerald-600" />
          <span>Document successfully attached and queued for AI intake verification.</span>
        </div>
      )}
    </div>
  );
};
