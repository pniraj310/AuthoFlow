import React, { useEffect, useState } from 'react';
import { AuthService } from '../../services/authService';
import { QueueRuleConfig, SlaRuleConfig, SecurityPolicyConfig } from '../../types';
import { Settings, Save, CheckCircle2, AlertCircle, Shield, Sliders } from 'lucide-react';

export const AdminSettingsPage: React.FC = () => {
  const [queueRules, setQueueRules] = useState<QueueRuleConfig>({
    urgencyWeight: 0.35,
    waitingTimeWeight: 0.25,
    appointmentProximityWeight: 0.20,
    slaUrgencyWeight: 0.20,
    highPriorityThreshold: 70,
    mediumPriorityThreshold: 40
  });
  const [slaRules, setSlaRules] = useState<SlaRuleConfig>({
    emergencyHours: 6,
    urgentHours: 24,
    routineHours: 48
  });
  const [securityPolicy, setSecurityPolicy] = useState<SecurityPolicyConfig>({
    accessTokenTtlMinutes: 15,
    refreshTokenTtlDays: 7,
    minPasswordLength: 8,
    requireComplexPasswords: true,
    sessionIdleWarningMinutes: 15
  });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    AuthService.fetchAdminSettings()
      .then(data => {
        if (data.queueRules) setQueueRules(data.queueRules);
        if (data.slaRules) setSlaRules(data.slaRules);
        if (data.securityPolicy) setSecurityPolicy(data.securityPolicy);
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await AuthService.updateAdminSettings({ queueRules, slaRules, securityPolicy });
      setFeedback({ type: 'success', text: 'System security, SLA, and smart queue rules saved.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-teal-50 text-teal-700 border border-teal-100">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">System Security &amp; Queue Rules</h1>
            <p className="text-xs text-slate-500">Manage OAuth session token lifetimes, idle policies, and SLA queue weights.</p>
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertCircle className="w-4 h-4 text-rose-600" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Shield className="w-4 h-4 text-teal-600" />
            <span>Authentication &amp; Session Policy</span>
          </h2>
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Access JWT TTL (minutes)</label>
              <input
                type="number"
                min={5}
                max={60}
                value={securityPolicy.accessTokenTtlMinutes}
                onChange={e => setSecurityPolicy(s => ({ ...s, accessTokenTtlMinutes: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Refresh Token TTL (days)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={securityPolicy.refreshTokenTtlDays}
                onChange={e => setSecurityPolicy(s => ({ ...s, refreshTokenTtlDays: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Idle Warning (minutes)</label>
              <input
                type="number"
                min={5}
                max={120}
                value={securityPolicy.sessionIdleWarningMinutes}
                onChange={e => setSecurityPolicy(s => ({ ...s, sessionIdleWarningMinutes: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>
          </div>
          <p className="text-xs text-slate-500 pt-1">
            Authentication is enforced exclusively via Google OAuth 2.0 with server-signed JWT access and HttpOnly refresh tokens.
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Sliders className="w-4 h-4 text-teal-600" />
            <span>SLA &amp; Smart Queue Thresholds</span>
          </h2>
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Emergency SLA (hrs)</label>
              <input
                type="number"
                min={1}
                value={slaRules.emergencyHours}
                onChange={e => setSlaRules(s => ({ ...s, emergencyHours: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Urgent SLA (hrs)</label>
              <input
                type="number"
                min={1}
                value={slaRules.urgentHours}
                onChange={e => setSlaRules(s => ({ ...s, urgentHours: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Routine SLA (hrs)</label>
              <input
                type="number"
                min={1}
                value={slaRules.routineHours}
                onChange={e => setSlaRules(s => ({ ...s, routineHours: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">High Priority Threshold</label>
              <input
                type="number"
                value={queueRules.highPriorityThreshold}
                onChange={e => setQueueRules(q => ({ ...q, highPriorityThreshold: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Medium Priority Threshold</label>
              <input
                type="number"
                value={queueRules.mediumPriorityThreshold}
                onChange={e => setQueueRules(q => ({ ...q, mediumPriorityThreshold: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
              />
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};
