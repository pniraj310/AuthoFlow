import React, { useState } from 'react';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { Sliders, X, Check, RotateCcw, AlertTriangle } from 'lucide-react';
import { QueueRuleConfig, SlaRuleConfig } from '../../types';

interface QueueSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const QueueSettingsModal: React.FC<QueueSettingsModalProps> = ({ isOpen, onClose }) => {
  const { queueRules, updateQueueRules, slaRules, updateSlaRules, recalculateQueue } = useAuthFlow();

  const [formQueue, setFormQueue] = useState<QueueRuleConfig>({ ...queueRules });
  const [formSla, setFormSla] = useState<SlaRuleConfig>({ ...slaRules });
  const [isSaved, setIsSaved] = useState(false);

  if (!isOpen) return null;

  const totalWeights = (
    formQueue.urgencyWeight +
    formQueue.waitingTimeWeight +
    formQueue.appointmentProximityWeight +
    formQueue.slaUrgencyWeight
  ).toFixed(2);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateQueueRules(formQueue);
    updateSlaRules(formSla);
    recalculateQueue();
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 800);
  };

  const handleResetDefaults = () => {
    setFormQueue({
      urgencyWeight: 0.35,
      waitingTimeWeight: 0.25,
      appointmentProximityWeight: 0.20,
      slaUrgencyWeight: 0.20,
      highPriorityThreshold: 70.0,
      mediumPriorityThreshold: 40.0
    });
    setFormSla({
      emergencyHours: 6,
      urgentHours: 24,
      routineHours: 48
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-teal-400" />
            <h3 className="text-base font-bold">Smart Queue &amp; SLA Rule Configuration</h3>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-5">
          {/* Priority Score Weight Sliders */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                Priority Score Weights (Sum: {totalWeights})
              </h4>
              <button
                type="button"
                onClick={handleResetDefaults}
                className="text-xs text-teal-700 hover:text-teal-900 font-semibold flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Defaults</span>
              </button>
            </div>

            <div className="space-y-3.5 bg-slate-50 p-4 rounded-xl border border-slate-200">
              {/* Urgency */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-700">Clinical Urgency Weight</span>
                  <span className="font-mono font-bold text-teal-700">{formQueue.urgencyWeight.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.05"
                  max="0.80"
                  step="0.05"
                  value={formQueue.urgencyWeight}
                  onChange={e => setFormQueue({ ...formQueue, urgencyWeight: parseFloat(e.target.value) })}
                  className="w-full accent-teal-600"
                />
              </div>

              {/* Waiting Time */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-700">Waiting Time Weight</span>
                  <span className="font-mono font-bold text-teal-700">{formQueue.waitingTimeWeight.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.05"
                  max="0.80"
                  step="0.05"
                  value={formQueue.waitingTimeWeight}
                  onChange={e => setFormQueue({ ...formQueue, waitingTimeWeight: parseFloat(e.target.value) })}
                  className="w-full accent-teal-600"
                />
              </div>

              {/* Appointment Proximity */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-700">Appointment Proximity Weight</span>
                  <span className="font-mono font-bold text-teal-700">{formQueue.appointmentProximityWeight.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.05"
                  max="0.80"
                  step="0.05"
                  value={formQueue.appointmentProximityWeight}
                  onChange={e => setFormQueue({ ...formQueue, appointmentProximityWeight: parseFloat(e.target.value) })}
                  className="w-full accent-teal-600"
                />
              </div>

              {/* SLA Urgency */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-700">SLA Proximity / Risk Weight</span>
                  <span className="font-mono font-bold text-teal-700">{formQueue.slaUrgencyWeight.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.05"
                  max="0.80"
                  step="0.05"
                  value={formQueue.slaUrgencyWeight}
                  onChange={e => setFormQueue({ ...formQueue, slaUrgencyWeight: parseFloat(e.target.value) })}
                  className="w-full accent-teal-600"
                />
              </div>
            </div>
          </div>

          {/* Thresholds */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">High Priority Threshold (&ge;)</label>
              <input
                type="number"
                value={formQueue.highPriorityThreshold}
                onChange={e => setFormQueue({ ...formQueue, highPriorityThreshold: parseFloat(e.target.value) })}
                className="w-full text-xs font-mono rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Medium Priority Threshold (&ge;)</label>
              <input
                type="number"
                value={formQueue.mediumPriorityThreshold}
                onChange={e => setFormQueue({ ...formQueue, mediumPriorityThreshold: parseFloat(e.target.value) })}
                className="w-full text-xs font-mono rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
              />
            </div>
          </div>

          {/* SLA Hours Configuration */}
          <div className="pt-3 border-t border-slate-100">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide mb-3">
              Contractual SLA Resolution Windows (Hours)
            </h4>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Emergency (Hours)</label>
                <input
                  type="number"
                  value={formSla.emergencyHours}
                  onChange={e => setFormSla({ ...formSla, emergencyHours: parseInt(e.target.value) })}
                  className="w-full text-xs font-mono rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Urgent (Hours)</label>
                <input
                  type="number"
                  value={formSla.urgentHours}
                  onChange={e => setFormSla({ ...formSla, urgentHours: parseInt(e.target.value) })}
                  className="w-full text-xs font-mono rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Routine (Hours)</label>
                <input
                  type="number"
                  value={formSla.routineHours}
                  onChange={e => setFormSla({ ...formSla, routineHours: parseInt(e.target.value) })}
                  className="w-full text-xs font-mono rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800"
                />
              </div>
            </div>
          </div>

          {/* Footer Save */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-100">
            {isSaved ? (
              <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                <Check className="w-4 h-4" />
                <span>Updated &amp; Recalculated!</span>
              </span>
            ) : <span />}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 rounded-lg shadow-sm"
              >
                Save &amp; Apply Weights
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
