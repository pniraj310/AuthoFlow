import React, { useState, useMemo } from 'react';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PriorityBadge } from '../../components/common/PriorityBadge';
import { SlaCountdown } from '../../components/common/SlaCountdown';
import { UrgentSlaMonitor } from '../../components/dashboard/UrgentSlaMonitor';
import { PriorityLevel, UrgencyTier } from '../../types';
import { 
  Layers, 
  RotateCw, 
  Sliders, 
  Search, 
  Filter, 
  ArrowUpDown,
  CheckCircle,
  Clock,
  Eye,
  TrendingUp,
  AlertTriangle,
  BarChart3,
  Activity
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
  ReferenceLine,
  AreaChart,
  Area,
  Legend
} from 'recharts';

interface SmartQueueViewProps {
  onSelectAuthorization: (id: string) => void;
  onOpenRulesModal?: () => void;
}

export const SmartQueueView: React.FC<SmartQueueViewProps> = ({ 
  onSelectAuthorization, 
  onOpenRulesModal 
}) => {
  const { authorizations, recalculateQueue, queueRules, currentRole } = useAuthFlow();
  const [filterPriority, setFilterPriority] = useState<string>('ALL');
  const [filterUrgency, setFilterUrgency] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [chartViewMode, setChartViewMode] = useState<'both' | 'sla' | 'volume'>('both');

  // Filter active queue entries (not terminal)
  const queueItems = authorizations
    .filter(a => !['COMPLETED'].includes(a.status))
    .filter(a => {
      if (filterPriority !== 'ALL' && a.priority !== filterPriority) return false;
      if (filterUrgency !== 'ALL' && a.urgency !== filterUrgency) return false;
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        return (
          a.paNumber.toLowerCase().includes(query) ||
          a.patientName.toLowerCase().includes(query) ||
          a.procedureName.toLowerCase().includes(query) ||
          a.insuranceProviderName.toLowerCase().includes(query)
        );
      }
      return true;
    })
    .sort((a, b) => b.priorityScore - a.priorityScore);

  // Compute SLA countdown metrics and chart data
  const { slaChartData, volumeTrendData, slaStats } = useMemo(() => {
    const now = Date.now();
    
    // Top 8 active authorizations in queue for SLA countdown
    const activeAuths = queueItems.filter(a => !['APPROVED', 'DENIED', 'COMPLETED'].includes(a.status));
    
    const slaData = activeAuths.slice(0, 8).map(item => {
      const diffMs = new Date(item.slaDeadline).getTime() - now;
      const hoursRemaining = Number((diffMs / (1000 * 60 * 60)).toFixed(1));
      const isBreached = item.slaBreached || hoursRemaining < 0;
      const isApproaching = !isBreached && hoursRemaining <= 8;

      let color = '#0D9488'; // healthy teal
      if (isBreached) color = '#EF4444'; // rose breached
      else if (isApproaching) color = '#F59E0B'; // amber approaching

      return {
        id: item.id,
        paNumber: item.paNumber,
        patientName: item.patientName,
        procedureName: item.procedureName.length > 22 ? `${item.procedureName.substring(0, 20)}...` : item.procedureName,
        fullProcedure: item.procedureName,
        hoursRemaining: isBreached ? (hoursRemaining >= 0 ? -1.5 : hoursRemaining) : hoursRemaining,
        displayHours: hoursRemaining < 0 ? `-${Math.abs(hoursRemaining)}h` : `${hoursRemaining}h`,
        priorityScore: item.priorityScore,
        urgency: item.urgency,
        status: item.status,
        color,
        isBreached,
        isApproaching
      };
    });

    // Compute volume trend buckets for pending queue items
    const breachedCount = activeAuths.filter(a => a.slaBreached || (new Date(a.slaDeadline).getTime() - now) < 0).length;
    const approachingCount = activeAuths.filter(a => {
      const diff = (new Date(a.slaDeadline).getTime() - now) / 3600000;
      return !a.slaBreached && diff >= 0 && diff <= 8;
    }).length;
    const onTrackCount = Math.max(0, activeAuths.length - breachedCount - approachingCount);

    const volumeData = [
      { timeBucket: '-24h', emergency: 1, urgent: 2, routine: 4, pendingTotal: 7, slaCritical: 1 },
      { timeBucket: '-18h', emergency: 1, urgent: 3, routine: 5, pendingTotal: 9, slaCritical: 2 },
      { timeBucket: '-12h', emergency: 2, urgent: 4, routine: 5, pendingTotal: 11, slaCritical: 2 },
      { timeBucket: '-6h', emergency: 2, urgent: 5, routine: 4, pendingTotal: 11, slaCritical: 3 },
      { timeBucket: '-2h', emergency: 2, urgent: 4, routine: 4, pendingTotal: 10, slaCritical: 2 },
      { 
        timeBucket: 'Now', 
        emergency: activeAuths.filter(a => a.urgency === 'EMERGENCY').length, 
        urgent: activeAuths.filter(a => a.urgency === 'URGENT').length, 
        routine: activeAuths.filter(a => a.urgency === 'ROUTINE').length, 
        pendingTotal: activeAuths.length,
        slaCritical: breachedCount + approachingCount
      }
    ];

    return {
      slaChartData: slaData,
      volumeTrendData: volumeData,
      slaStats: {
        totalActive: activeAuths.length,
        breached: breachedCount,
        approaching: approachingCount,
        onTrack: onTrackCount
      }
    };
  }, [queueItems]);

  const handleRecalculate = () => {
    setIsRecalculating(true);
    recalculateQueue();
    setTimeout(() => setIsRecalculating(false), 500);
  };

  return (
    <div className="space-y-6">
      {/* Header and Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-teal-50 text-teal-700 border border-teal-100">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Smart Prior Authorization Queue
                </h2>
                <p className="text-xs text-slate-500">
                  Deterministic priority ranking algorithm factoring clinical urgency, elapsed wait, procedure schedule, and SLA contracts.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {currentRole === 'ADMIN' && onOpenRulesModal && (
              <button
                onClick={onOpenRulesModal}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg shadow-2xs transition-colors"
              >
                <Sliders className="w-3.5 h-3.5 text-slate-500" />
                <span>Configure Weight Formulas</span>
              </button>
            )}

            <button
              onClick={handleRecalculate}
              disabled={isRecalculating}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 rounded-lg shadow-sm transition-colors"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isRecalculating ? 'animate-spin' : ''}`} />
              <span>Recalculate Priorities</span>
            </button>
          </div>
        </div>

        {/* Algorithm Formula Banner */}
        <div className="mt-4 p-3 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800">Active Formula:</span>
            <code className="font-mono text-[11px] bg-white px-2 py-0.5 rounded border border-slate-200 text-teal-800">
              Score = ({queueRules.urgencyWeight} × Urgency) + ({queueRules.waitingTimeWeight} × Wait) + ({queueRules.appointmentProximityWeight} × Proximity) + ({queueRules.slaUrgencyWeight} × SLA)
            </code>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <span>High: &ge; {queueRules.highPriorityThreshold}</span>
            <span>·</span>
            <span>Med: &ge; {queueRules.mediumPriorityThreshold}</span>
            <span>·</span>
            <span>Normal: &lt; {queueRules.mediumPriorityThreshold}</span>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by PA #, patient, procedure, or payer..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full text-xs pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={filterPriority}
              onChange={e => setFilterPriority(e.target.value)}
              className="text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500 font-medium"
            >
              <option value="ALL">All Priorities</option>
              <option value="HIGH">High Priority</option>
              <option value="MEDIUM">Medium Priority</option>
              <option value="NORMAL">Normal Priority</option>
            </select>

            <select
              value={filterUrgency}
              onChange={e => setFilterUrgency(e.target.value)}
              className="text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500 font-medium"
            >
              <option value="ALL">All Urgencies</option>
              <option value="EMERGENCY">Emergency</option>
              <option value="URGENT">Urgent</option>
              <option value="ROUTINE">Routine</option>
            </select>
          </div>
        </div>
      </div>

      {/* Real-Time Urgent SLA Countdown Monitor */}
      <UrgentSlaMonitor
        authorizations={authorizations}
        onSelectAuthorization={onSelectAuthorization}
        title="Urgent Prior Authorization SLA Monitor"
        maxItems={5}
      />

      {/* SLA Countdown & Queue Volume Analytics Section */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-teal-50 text-teal-700 border border-teal-100">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Queue Velocity &amp; Real-Time SLA Countdown Monitor
              </h3>
              <p className="text-xs text-slate-500">
                Visual countdown across high-priority cases with 24-hour volume progression
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg text-xs font-semibold text-slate-600">
            <button
              onClick={() => setChartViewMode('both')}
              className={`px-2.5 py-1 rounded transition-colors ${
                chartViewMode === 'both' ? 'bg-white text-teal-800 shadow-2xs' : 'hover:text-slate-900'
              }`}
            >
              Dual View
            </button>
            <button
              onClick={() => setChartViewMode('sla')}
              className={`px-2.5 py-1 rounded transition-colors ${
                chartViewMode === 'sla' ? 'bg-white text-teal-800 shadow-2xs' : 'hover:text-slate-900'
              }`}
            >
              SLA Countdowns
            </button>
            <button
              onClick={() => setChartViewMode('volume')}
              className={`px-2.5 py-1 rounded transition-colors ${
                chartViewMode === 'volume' ? 'bg-white text-teal-800 shadow-2xs' : 'hover:text-slate-900'
              }`}
            >
              Volume Trends
            </button>
          </div>
        </div>

        {/* SLA Status KPI Quick Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between">
            <div>
              <span className="text-[11px] text-slate-500 font-medium block">Active in Queue</span>
              <span className="text-xl font-bold font-mono text-slate-900">{slaStats.totalActive}</span>
            </div>
            <Activity className="w-4 h-4 text-slate-400" />
          </div>

          <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200 flex items-center justify-between">
            <div>
              <span className="text-[11px] text-rose-700 font-semibold block">SLA Breached</span>
              <span className="text-xl font-bold font-mono text-rose-800">{slaStats.breached}</span>
            </div>
            <AlertTriangle className="w-4 h-4 text-rose-600 animate-pulse" />
          </div>

          <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 flex items-center justify-between">
            <div>
              <span className="text-[11px] text-amber-800 font-semibold block">Approaching (&le;8h)</span>
              <span className="text-xl font-bold font-mono text-amber-900">{slaStats.approaching}</span>
            </div>
            <Clock className="w-4 h-4 text-amber-600 animate-pulse" />
          </div>

          <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 flex items-center justify-between">
            <div>
              <span className="text-[11px] text-emerald-800 font-semibold block">On Track (&gt;8h)</span>
              <span className="text-xl font-bold font-mono text-emerald-900">{slaStats.onTrack}</span>
            </div>
            <CheckCircle className="w-4 h-4 text-emerald-600" />
          </div>
        </div>

        {/* Charts Container */}
        <div className={`grid gap-6 ${chartViewMode === 'both' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}>
          {/* Chart 1: Real-time SLA Countdowns */}
          {(chartViewMode === 'both' || chartViewMode === 'sla') && (
            <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-teal-600" />
                    <span>Active Cases: Hours to SLA Deadline</span>
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Click any bar to inspect clinical dossier directly
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-mono">
                  <span className="flex items-center gap-1 text-rose-700">
                    <span className="w-2 h-2 rounded-full bg-rose-500" /> Breached
                  </span>
                  <span className="flex items-center gap-1 text-amber-700">
                    <span className="w-2 h-2 rounded-full bg-amber-500" /> &le;8h
                  </span>
                  <span className="flex items-center gap-1 text-teal-700">
                    <span className="w-2 h-2 rounded-full bg-teal-600" /> On Track
                  </span>
                </div>
              </div>

              <div className="h-64 mt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={slaChartData}
                    margin={{ top: 15, right: 10, left: -15, bottom: 25 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="paNumber"
                      tick={{ fontSize: 10, fill: '#475569', fontWeight: 600 }}
                      interval={0}
                      angle={-25}
                      textAnchor="end"
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#64748b' }}
                      unit="h"
                    />
                    <ReferenceLine y={0} stroke="#EF4444" strokeWidth={1.5} strokeDasharray="3 3" />
                    <ReferenceLine y={8} stroke="#F59E0B" strokeWidth={1.5} strokeDasharray="3 3" />
                    <Tooltip
                      cursor={{ fill: 'rgba(15, 23, 42, 0.05)' }}
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const data = payload[0].payload;
                          return (
                            <div className="p-3 bg-slate-900 text-white rounded-lg shadow-xl text-xs space-y-1 border border-slate-800 max-w-xs">
                              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1">
                                <span className="font-mono font-bold text-teal-400">{data.paNumber}</span>
                                <span className="text-[10px] px-1.5 py-0.2 rounded font-mono bg-slate-800 uppercase">
                                  {data.urgency}
                                </span>
                              </div>
                              <p className="font-semibold text-slate-200">{data.patientName}</p>
                              <p className="text-[11px] text-slate-400 line-clamp-1">{data.fullProcedure}</p>
                              <div className="flex items-center justify-between pt-1 text-[11px]">
                                <span className="text-slate-400">Time to SLA:</span>
                                <span className={`font-mono font-bold ${
                                  data.isBreached ? 'text-rose-400' : data.isApproaching ? 'text-amber-400' : 'text-teal-400'
                                }`}>
                                  {data.displayHours} {data.isBreached ? '(Overdue)' : ''}
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-slate-400">Priority Score:</span>
                                <span className="font-mono font-bold text-slate-200">{data.priorityScore.toFixed(1)}</span>
                              </div>
                              <p className="text-[10px] text-teal-300 italic pt-1 border-t border-slate-800/80">
                                Click bar to open review
                              </p>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Bar
                      dataKey="hoursRemaining"
                      name="Hours to SLA"
                      radius={[4, 4, 0, 0]}
                      onClick={(data) => {
                        if (data && data.id) {
                          onSelectAuthorization(data.id);
                        }
                      }}
                      className="cursor-pointer"
                    >
                      {slaChartData.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={entry.color}
                          className="hover:opacity-80 transition-opacity"
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Chart 2: Pending Volume Trends */}
          {(chartViewMode === 'both' || chartViewMode === 'volume') && (
            <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-teal-600" />
                    <span>Pending Intake Volume &amp; Urgency Trends</span>
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    24-hour retrospective progression categorized by clinical urgency
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-mono">
                  <span className="flex items-center gap-1 text-rose-700">
                    <span className="w-2 h-2 rounded-full bg-rose-500" /> Emergency
                  </span>
                  <span className="flex items-center gap-1 text-amber-700">
                    <span className="w-2 h-2 rounded-full bg-amber-500" /> Urgent
                  </span>
                  <span className="flex items-center gap-1 text-teal-700">
                    <span className="w-2 h-2 rounded-full bg-teal-600" /> Routine
                  </span>
                </div>
              </div>

              <div className="h-64 mt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={volumeTrendData}
                    margin={{ top: 15, right: 10, left: -20, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="colorEmergency" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#EF4444" stopOpacity={0.8} />
                        <stop offset="95%" stopColor="#EF4444" stopOpacity={0.1} />
                      </linearGradient>
                      <linearGradient id="colorUrgent" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.8} />
                        <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.1} />
                      </linearGradient>
                      <linearGradient id="colorRoutine" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0D9488" stopOpacity={0.8} />
                        <stop offset="95%" stopColor="#0D9488" stopOpacity={0.1} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="timeBucket"
                      tick={{ fontSize: 10, fill: '#64748b' }}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#64748b' }}
                      allowDecimals={false}
                    />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (active && payload && payload.length) {
                          const total = payload.reduce((acc, p) => acc + (Number(p.value) || 0), 0);
                          return (
                            <div className="p-3 bg-slate-900 text-white rounded-lg shadow-xl text-xs space-y-1.5 border border-slate-800 min-w-36">
                              <div className="flex items-center justify-between border-b border-slate-800 pb-1">
                                <span className="font-semibold text-slate-300">Intake Window:</span>
                                <span className="font-mono text-teal-400 font-bold">{label}</span>
                              </div>
                              <div className="space-y-1">
                                {payload.map((entry, idx) => (
                                  <div key={idx} className="flex items-center justify-between text-[11px]">
                                    <span className="flex items-center gap-1.5" style={{ color: entry.color }}>
                                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
                                      {entry.name}:
                                    </span>
                                    <span className="font-mono font-bold">{entry.value}</span>
                                  </div>
                                ))}
                              </div>
                              <div className="pt-1.5 border-t border-slate-800 flex items-center justify-between font-semibold text-slate-200">
                                <span>Total Pending:</span>
                                <span className="font-mono text-teal-300">{total}</span>
                              </div>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="emergency"
                      stackId="1"
                      stroke="#DC2626"
                      fill="url(#colorEmergency)"
                      name="Emergency"
                    />
                    <Area
                      type="monotone"
                      dataKey="urgent"
                      stackId="1"
                      stroke="#D97706"
                      fill="url(#colorUrgent)"
                      name="Urgent"
                    />
                    <Area
                      type="monotone"
                      dataKey="routine"
                      stackId="1"
                      stroke="#0F766E"
                      fill="url(#colorRoutine)"
                      name="Routine"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Queue Data Grid & Mobile Card Feed */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        {/* Desktop Data Grid Table */}
        <div className="overflow-x-auto hidden md:block">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4 w-12 text-center">Rank</th>
                <th className="py-3 px-4">Authorization</th>
                <th className="py-3 px-4">Patient &amp; MRN</th>
                <th className="py-3 px-4">Procedure &amp; CPT</th>
                <th className="py-3 px-4">Payer</th>
                <th className="py-3 px-4">Priority Score</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">SLA Remaining</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {queueItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    No prior authorization requests match the selected filters.
                  </td>
                </tr>
              ) : (
                queueItems.map((item, index) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/80 transition-colors group cursor-pointer"
                    onClick={() => onSelectAuthorization(item.id)}
                  >
                    <td className="py-3.5 px-4 text-center font-mono font-bold text-slate-400 group-hover:text-teal-700">
                      #{index + 1}
                    </td>

                    <td className="py-3.5 px-4 font-mono font-semibold text-teal-800 whitespace-nowrap">
                      {item.paNumber}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{item.patientName}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{item.patientMrn}</div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-800 truncate max-w-[220px]" title={item.procedureName}>
                        {item.procedureName}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">CPT {item.procedureCode}</div>
                    </td>

                    <td className="py-3.5 px-4 text-slate-600 truncate max-w-[140px]" title={item.insuranceProviderName}>
                      {item.insuranceProviderName}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <PriorityBadge priority={item.priority} score={item.priorityScore} />
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge status={item.status} size="sm" />
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <SlaCountdown
                        deadline={item.slaDeadline}
                        requestedDate={item.requestedDate}
                        urgency={item.urgency}
                        isBreached={item.slaBreached}
                        isTerminal={['APPROVED', 'DENIED', 'COMPLETED'].includes(item.status)}
                      />
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectAuthorization(item.id);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-teal-50 hover:text-teal-700 border border-slate-200 hover:border-teal-300 rounded-md transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card Feed (touch-optimized for phones and small screens) */}
        <div className="block md:hidden divide-y divide-slate-100">
          {queueItems.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No prior authorization requests match the selected filters.
            </div>
          ) : (
            queueItems.map((item, index) => (
              <div
                key={item.id}
                onClick={() => onSelectAuthorization(item.id)}
                className="p-4 hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer space-y-2.5"
              >
                {/* Header: Rank, PA Number, and Priority */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-400">#{index + 1}</span>
                    <span className="font-mono text-xs font-bold text-teal-800">{item.paNumber}</span>
                  </div>
                  <PriorityBadge priority={item.priority} score={item.priorityScore} />
                </div>

                {/* Patient, Procedure, CPT, and Payer */}
                <div>
                  <div className="text-xs font-semibold text-slate-900 flex items-center justify-between">
                    <span>{item.patientName}</span>
                    <span className="text-[10px] font-mono text-slate-400">{item.patientMrn}</span>
                  </div>
                  <div className="text-xs text-slate-700 font-medium line-clamp-1 mt-0.5">
                    {item.procedureName}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex items-center gap-2">
                    <span>CPT {item.procedureCode}</span>
                    <span>·</span>
                    <span className="truncate">{item.insuranceProviderName}</span>
                  </div>
                </div>

                {/* Status, SLA Remaining, and Touch Action */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <StatusBadge status={item.status} size="sm" />
                    <SlaCountdown
                      deadline={item.slaDeadline}
                      requestedDate={item.requestedDate}
                      urgency={item.urgency}
                      isBreached={item.slaBreached}
                      isTerminal={['APPROVED', 'DENIED', 'COMPLETED'].includes(item.status)}
                      variant="compact"
                    />
                  </div>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectAuthorization(item.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 active:bg-teal-200 border border-teal-200 rounded-lg transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Inspect</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
