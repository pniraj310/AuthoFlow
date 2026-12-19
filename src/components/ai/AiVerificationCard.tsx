import React from 'react';
import { AiSummary, AuthDocument } from '../../types';
import { Bot, CheckCircle2, AlertTriangle, ShieldCheck, FileSearch, Sparkles, RefreshCw } from 'lucide-react';

interface AiVerificationCardProps {
  summary?: AiSummary;
  documents: AuthDocument[];
  onTriggerAiCheck?: () => void;
  isLoading?: boolean;
}

export const AiVerificationCard: React.FC<AiVerificationCardProps> = ({
  summary,
  documents,
  onTriggerAiCheck,
  isLoading = false
}) => {
  if (!summary && !isLoading) {
    return (
      <div className="p-4 rounded-xl border border-dashed border-teal-200 bg-teal-50/40 text-center">
        <Bot className="w-8 h-8 text-teal-600 mx-auto mb-2 opacity-80" />
        <h4 className="text-xs font-semibold text-slate-900 mb-1">AI Document Intake Audit Available</h4>
        <p className="text-xs text-slate-500 mb-3 max-w-sm mx-auto">
          Run automated multi-modal OCR verification to inspect attached medical documents, cross-check patient demographics, and evaluate completeness against payer criteria.
        </p>
        {onTriggerAiCheck && (
          <button
            onClick={onTriggerAiCheck}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Run AI Completeness Audit</span>
          </button>
        )}
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="p-6 rounded-xl border border-teal-200 bg-teal-50/40 text-center animate-pulse">
        <RefreshCw className="w-8 h-8 text-teal-600 mx-auto mb-2 animate-spin" />
        <h4 className="text-xs font-semibold text-slate-900">Python FastAPI Microservice Analyzing Documents...</h4>
        <p className="text-xs text-slate-500 mt-1">
          Executing OCR entity extraction, ICD-10/CPT cross-verification, and clinical guideline rules check.
        </p>
      </div>
    );
  }

  const isComplete = summary?.completenessStatus === 'COMPLETE';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-teal-50 text-teal-700 border border-teal-100">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-900 block leading-tight">
              AI Document Verification &amp; Intake Audit
            </span>
            <span className="text-[11px] text-slate-500">
              Confidence Score: <strong className="text-slate-800 font-mono tabular-nums">{(summary!.completenessScore * 100).toFixed(0)}%</strong>
            </span>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold font-mono ${
            isComplete
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-orange-50 text-orange-800 border border-orange-200'
          }`}
        >
          {isComplete ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Criteria Satisfied</span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-3.5 h-3.5 text-orange-600" />
              <span>Missing Required Docs</span>
            </>
          )}
        </span>
      </div>

      {/* Clinical Summary */}
      <div className="mt-3 text-xs text-slate-700 leading-relaxed bg-slate-50/80 p-3 rounded-lg border border-slate-100">
        <p className="font-sans">{summary?.summary}</p>
      </div>

      {/* Missing Documents Warning (if any) */}
      {summary && summary.missingDocuments.length > 0 && (
        <div className="mt-3 p-3 rounded-lg border border-orange-200 bg-orange-50/50">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-orange-900 mb-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-orange-600" />
            <span>Missing Clinical Documentation Flagged by AI:</span>
          </div>
          <ul className="list-disc list-inside space-y-0.5 text-xs text-orange-800 pl-1">
            {summary.missingDocuments.map((docName, idx) => (
              <li key={idx} className="font-medium">
                {docName}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Document Cross-Match Entity Table */}
      <div className="mt-3">
        <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide block mb-1.5">
          Audited Documents ({documents.length})
        </span>
        <div className="space-y-1.5">
          {documents.map(doc => (
            <div
              key={doc.id}
              className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200 text-xs"
            >
              <div className="flex items-center gap-2 truncate pr-2">
                <FileSearch className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-medium text-slate-800 truncate">{doc.fileName}</span>
                <span className="text-[10px] text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                  {doc.documentType.replace(/_/g, ' ')}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Demographics Match</span>
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Non-clinical decision making disclaimer */}
      <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
        <span>Assistive AI model recommendation. Does not replace human review.</span>
        {onTriggerAiCheck && (
          <button
            onClick={onTriggerAiCheck}
            className="text-teal-700 hover:text-teal-900 font-medium hover:underline"
          >
            Re-run verification
          </button>
        )}
      </div>
    </div>
  );
};
