import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { AuthService } from '../../services/authService';
import { UrgentSlaMonitor } from '../../components/dashboard/UrgentSlaMonitor';
import { AdminDashboardStats } from '../../types';
import {
  Users,
  UserCheck,
  ShieldAlert,
  Clock,
  TrendingUp,
  Activity,
  Building,
  ArrowRight,
  History,
  Megaphone,
  Send,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  CartesianGrid
} from 'recharts';

export const AdminDashboard: React.FC = () => {
  const { authorizations, setSelectedAuthId, loadNotifications } = useAuthFlow();
  const navigate = useNavigate();
  const [adminStats, setAdminStats] = useState<AdminDashboardStats | null>(null);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [announcementAudience, setAnnouncementAudience] = useState('ALL');
  const [announcementSendEmail, setAnnouncementSendEmail] = useState(false);
  const [publishingAnnouncement, setPublishingAnnouncement] = useState(false);
  const [announcementFeedback, setAnnouncementFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnnouncementFeedback(null);
    const title = announcementTitle.trim();
    const message = announcementMessage.trim();
    if (!title || !message) {
      setAnnouncementFeedback({ kind: 'error', text: 'Title and message are required.' });
      return;
    }
    setPublishingAnnouncement(true);
    try {
      const res = await AuthService.sendAdminAnnouncement({
        title,
        message,
        targetRole: announcementAudience,
        sendEmail: announcementSendEmail
      });
      setAnnouncementTitle('');
      setAnnouncementMessage('');
      setAnnouncementSendEmail(false);
      const emailSummary = announcementSendEmail
        ? ` Email delivery: ${res.emailSentCount} sent, ${res.emailFailedCount} failed.`
        : '';
      setAnnouncementFeedback({
        kind: 'success',
        text: `Announcement published to ${res.targetRole}.${emailSummary}`
      });
      void loadNotifications();
    } catch (err: any) {
      setAnnouncementFeedback({
        kind: 'error',
        text: err?.message || 'Unable to publish announcement.'
      });
    } finally {
      setPublishingAnnouncement(false);
    }
  };

  const handleSelectAuth = (id: string) => {
    setSelectedAuthId(id);
    navigate('/authorizations');
  };

  useEffect(() => {
    let mounted = true;
    AuthService.fetchAdminStats()
      .then(data => {
        if (mounted) setAdminStats(data);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const totalAuths = authorizations.length;
  const approvedCount = authorizations.filter(a => ['APPROVED', 'SCHEDULED', 'COMPLETED'].includes(a.status)).length;
  const deniedCount = authorizations.filter(a => a.status === 'DENIED').length;
  const underReviewCount = authorizations.filter(a => ['UNDER_REVIEW', 'READY_FOR_REVIEW', 'AI_VALIDATION'].includes(a.status)).length;

  const statusData = [
    { name: 'Approved', value: approvedCount, color: '#10B981' },
    { name: 'Under Review', value: underReviewCount, color: '#F59E0B' },
    { name: 'Denied', value: deniedCount, color: '#EF4444' },
    { name: 'Other / Draft', value: Math.max(0, totalAuths - (approvedCount + underReviewCount + deniedCount)), color: '#6366F1' }
  ];

  const deptData = [
    { name: 'Cardiology', requests: 5 },
    { name: 'Orthopedics', requests: 4 },
    { name: 'Oncology', requests: 3 },
    { name: 'Gen Surgery', requests: 2 },
    { name: 'Radiology', requests: 1 }
  ];

  const payerData = [
    { name: 'Apex Care National Health Plan', avgTimeHours: 16.4, compliance: 96 },
    { name: 'Horizon Blue Shield Alliance', avgTimeHours: 21.2, compliance: 91 }
  ];

  const volumeTrend = [
    { day: 'Mon', requests: 12, approved: 10 },
    { day: 'Tue', requests: 18, approved: 15 },
    { day: 'Wed', requests: 14, approved: 12 },
    { day: 'Thu', requests: 22, approved: 18 },
    { day: 'Fri', requests: 19, approved: 16 },
    { day: 'Sat', requests: 8, approved: 7 },
    { day: 'Sun', requests: 5, approved: 4 }
  ];

  return (
    <div className="space-y-6">
      {/* User & Access Governance Summary Row */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Identity &amp; Access Governance</h2>
            <p className="text-xs text-slate-500">Live account directory, status distribution, and administrative activity</p>
          </div>
          <Link
            to="/admin/users"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold transition-colors self-start sm:self-auto"
          >
            <span>Manage Users</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
            <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
              <span>Total Users</span>
              <Users className="w-4 h-4 text-slate-500" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {adminStats ? adminStats.totalUsers : '—'}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-emerald-50/30">
            <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
              <span>Active Users</span>
              <UserCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-900">
              {adminStats ? adminStats.activeUsers : '—'}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-amber-50/30">
            <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
              <span>Pending Invitations</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-900">
              {adminStats ? adminStats.pendingUsers : '—'}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-rose-50/30">
            <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
              <span>Suspended / Disabled</span>
              <ShieldAlert className="w-4 h-4 text-rose-600" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-rose-900">
              {adminStats ? adminStats.suspendedUsers + adminStats.inactiveUsers : '—'}
            </div>
          </div>
        </div>

        {/* Role Distribution & Recent Admin Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
          <div className="p-4 rounded-xl border border-slate-200">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide mb-3">
              Users by Role
            </h3>
            <div className="space-y-2">
              {(adminStats?.roleDistribution || []).length === 0 ? (
                <p className="text-xs text-slate-400">No role assignments recorded yet.</p>
              ) : (
                adminStats!.roleDistribution.map(item => (
                  <div key={item.role} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0">
                    <span className="font-mono font-semibold text-slate-700">{item.role}</span>
                    <span className="font-mono font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded">
                      {item.count}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-teal-600" />
                <span>Recent Security &amp; Admin Activity</span>
              </h3>
              <Link to="/admin/audit" className="text-[11px] font-semibold text-teal-700 hover:underline">
                View all &rarr;
              </Link>
            </div>
            <div className="space-y-2 max-h-44 overflow-y-auto">
              {(adminStats?.recentActivity || []).slice(0, 5).map(ev => (
                <div key={ev.id} className="text-xs py-1.5 border-b border-slate-100 last:border-0 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[11px] font-semibold text-slate-800">{ev.action}</span>
                    <p className="text-[11px] text-slate-500 truncate">{ev.details || ev.actor_name}</p>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {new Date(ev.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Platform Announcement Composer */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-teal-600" />
              <span>Publish Announcement</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Send a persistent in-app notification to a specific role or all users, with optional email delivery.
            </p>
          </div>
        </div>

        {announcementFeedback && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
              announcementFeedback.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {announcementFeedback.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <span>{announcementFeedback.text}</span>
          </div>
        )}

        <form onSubmit={(e) => void handlePublishAnnouncement(e)} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Announcement Title
              </label>
              <input
                type="text"
                maxLength={140}
                required
                value={announcementTitle}
                onChange={(e) => setAnnouncementTitle(e.target.value)}
                placeholder="e.g., Scheduled Maintenance Window"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Audience
              </label>
              <select
                value={announcementAudience}
                onChange={(e) => setAnnouncementAudience(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value="ALL">All Users</option>
                <option value="PATIENT">Patients</option>
                <option value="DOCTOR">Doctors</option>
                <option value="HOSPITAL_STAFF">Hospital Staff</option>
                <option value="INSURANCE_REVIEWER">Insurance Reviewers</option>
                <option value="ADMIN">Administrators</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Message
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              required
              value={announcementMessage}
              onChange={(e) => setAnnouncementMessage(e.target.value)}
              placeholder="Write a clear update for recipients..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={announcementSendEmail}
                onChange={(e) => setAnnouncementSendEmail(e.target.checked)}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>Also send email notification to active verified recipients</span>
            </label>

            <button
              type="submit"
              disabled={publishingAnnouncement}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer self-start sm:self-auto"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{publishingAnnouncement ? 'Publishing...' : 'Publish Announcement'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Real-Time Urgent SLA Countdown Monitor */}
      <UrgentSlaMonitor
        authorizations={authorizations}
        onSelectAuthorization={handleSelectAuth}
        title="Platform SLA Countdown Monitor"
        maxItems={4}
      />

      {/* Main Clinical Telemetry Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                Daily Authorization Volume &amp; Approvals
              </h3>
              <p className="text-xs text-slate-500">7-day retrospective processing rate</p>
            </div>
            <TrendingUp className="w-4 h-4 text-teal-600" />
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={volumeTrend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderRadius: '8px', color: '#fff', fontSize: '11px' }} />
                <Line type="monotone" dataKey="requests" stroke="#0D9488" strokeWidth={2.5} dot={{ r: 3 }} name="Total Requests" />
                <Line type="monotone" dataKey="approved" stroke="#10B981" strokeWidth={2} strokeDasharray="4 4" dot={{ r: 3 }} name="Approved" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                Department Workload Distribution
              </h3>
              <p className="text-xs text-slate-500">Active requests by clinical specialty</p>
            </div>
            <Activity className="w-4 h-4 text-teal-600" />
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderRadius: '8px', color: '#fff', fontSize: '11px' }} />
                <Bar dataKey="requests" fill="#0D9488" radius={[4, 4, 0, 0]} name="Active Requests" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Secondary Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide mb-1">Status Breakdown</h3>
          <p className="text-xs text-slate-500 mb-4">Current clinical authorization lifecycle</p>

          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={statusData} cx="50%" cy="50%" innerRadius={50} outerRadius={75} paddingAngle={4} dataKey="value">
                  {statusData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderRadius: '8px', color: '#fff', fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-slate-100 text-xs">
            {statusData.map((s, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span className="text-slate-600 truncate">{s.name}:</span>
                <span className="font-mono font-bold text-slate-800">{s.value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide mb-1">
            Insurance Provider Turnaround &amp; SLA Compliance
          </h3>
          <p className="text-xs text-slate-500 mb-4">Contractual review speed and compliance thresholds</p>

          <div className="space-y-4">
            {payerData.map((payer, idx) => (
              <div key={idx} className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="flex items-center justify-between text-xs mb-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-2">
                    <Building className="w-4 h-4 text-teal-600" />
                    <span>{payer.name}</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-slate-600">
                      Avg Time: <strong className="font-mono">{payer.avgTimeHours} hrs</strong>
                    </span>
                    <span className="text-emerald-700 font-semibold font-mono">SLA Adherence: {payer.compliance}%</span>
                  </div>
                </div>
                <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                  <div className="h-full bg-teal-600 rounded-full" style={{ width: `${payer.compliance}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
