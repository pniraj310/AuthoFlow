import React, { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useAuthFlow } from '../../context/AuthFlowContext';

export const WelcomeBanner: React.FC = () => {
  const { currentUser, dismissWelcomeBanner } = useAuthFlow();
  const [dismissing, setDismissing] = useState(false);

  if (!currentUser?.showWelcome) {
    return null;
  }

  const fullName = `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || currentUser.email;

  const handleDismiss = async () => {
    setDismissing(true);
    try {
      await dismissWelcomeBanner();
    } finally {
      setDismissing(false);
    }
  };

  return (
    <div
      role="status"
      className="mb-5 rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50 via-white to-emerald-50/70 px-5 py-4 shadow-2xs flex items-start justify-between gap-4"
    >
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="mt-0.5 shrink-0 p-2 rounded-xl bg-teal-600 text-white shadow-xs">
          <Sparkles className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-900">
            Welcome to AuthFlow AI, {fullName}!
          </h2>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed max-w-2xl">
            Your account is ready. Track prior authorizations, review clinical documentation, and receive real-time status updates and security alerts directly in your notifications center.
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => void handleDismiss()}
        disabled={dismissing}
        aria-label="Dismiss welcome message"
        className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-50 transition-colors disabled:opacity-50 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
        <span>{dismissing ? 'Dismissing...' : 'Dismiss'}</span>
      </button>
    </div>
  );
};
