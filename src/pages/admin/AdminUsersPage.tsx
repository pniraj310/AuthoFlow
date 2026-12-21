import React, { useState, useEffect, useCallback } from 'react';
import { AuthService } from '../../services/authService';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { User, AccountStatus, RoleDefinition } from '../../types';
import { UserAvatar } from '../../components/common/UserAvatar';
import {
  Users,
  Search,
  UserPlus,
  Shield,
  Ban,
  CheckCircle2,
  Trash2,
  Edit3,
  AlertCircle,
  X,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

export const AdminUsersPage: React.FC = () => {
  const { currentUser } = useAuthFlow();

  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(0);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const [editUser, setEditUser] = useState<User | null>(null);
  const [roleUser, setRoleUser] = useState<User | null>(null);
  const [nextRole, setNextRole] = useState('');

  const [confirmAction, setConfirmAction] = useState<{
    user: User;
    type: 'SUSPEND' | 'DEACTIVATE' | 'ACTIVATE' | 'DELETE';
  } | null>(null);
  const [actionReason, setActionReason] = useState('');

  // Create form state
  const [newUserForm, setNewUserForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phoneNumber: '',
    role: 'DOCTOR',
    organization: ''
  });

  // Edit form state
  const [editForm, setEditForm] = useState({
    firstName: '',
    lastName: '',
    phoneNumber: '',
    organization: '',
    dateOfBirth: '',
    address: '',
    emergencyContact: '',
    specialization: '',
    department: '',
    qualification: '',
    licenseNumber: '',
    adminTitle: ''
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, rolesRes] = await Promise.all([
        AuthService.fetchAdminUsers({
          search,
          role: roleFilter,
          status: statusFilter,
          sortBy,
          sortDir,
          page,
          size: 12
        }),
        AuthService.fetchRoles()
      ]);
      setUsers(usersRes.content);
      setTotalElements(usersRes.totalElements);
      setTotalPages(usersRes.totalPages);
      setRoles(rolesRes);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to load user directory.' });
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter, sortBy, sortDir, page]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await AuthService.createAdminUser(newUserForm);
      setCreateModalOpen(false);
      setNewUserForm({ firstName: '', lastName: '', email: '', phoneNumber: '', role: 'DOCTOR', organization: '' });
      setFeedback({
        type: 'success',
        text: res.message || `Account provisioned for ${res.user.email}. User can now sign in with Google.`
      });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to provision user account.' });
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    try {
      await AuthService.updateAdminUserProfile(editUser.id, editForm);
      setEditUser(null);
      setFeedback({ type: 'success', text: 'User profile updated successfully.' });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to update user profile.' });
    }
  };

  const handleAssignRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleUser) return;
    try {
      await AuthService.assignUserRole(roleUser.id, nextRole);
      setRoleUser(null);
      setFeedback({ type: 'success', text: `Role updated to ${nextRole}. Active sessions revoked.` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to change user role.' });
    }
  };

  const handleExecuteStatusAction = async () => {
    if (!confirmAction) return;
    const { user, type } = confirmAction;
    try {
      if (type === 'DELETE') {
        await AuthService.softDeleteUser(user.id);
        setFeedback({ type: 'success', text: `Account for ${user.email} has been soft-deleted and sessions revoked.` });
      } else {
        const nextStatus: AccountStatus =
          type === 'ACTIVATE' ? 'ACTIVE' : type === 'SUSPEND' ? 'SUSPENDED' : 'INACTIVE';
        await AuthService.updateUserStatus(user.id, nextStatus, actionReason || undefined);
        setFeedback({ type: 'success', text: `Account status changed to ${nextStatus}.` });
      }
      setConfirmAction(null);
      setActionReason('');
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Action failed.' });
    }
  };


  const statusBadgeStyle = (status: AccountStatus) => {
    switch (status) {
      case 'ACTIVE':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'PENDING':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'SUSPENDED':
        return 'bg-rose-50 text-rose-800 border-rose-200';
      case 'INACTIVE':
        return 'bg-slate-100 text-slate-700 border-slate-300';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-teal-50 text-teal-700 border border-teal-100">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">User &amp; Access Management</h1>
              <p className="text-xs text-slate-500">
                Provision clinical accounts, assign RBAC roles, and manage Google OAuth access statuses.
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              setCreateModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
          >
            <UserPlus className="w-4 h-4" />
            <span>Create User</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button onClick={() => setFeedback(null)} className="text-slate-500 hover:text-slate-800 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Search, Filter & Sort Toolbar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search by name, email, or organization..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(0);
            }}
            className="text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="ALL">All Roles</option>
            {roles.map(r => (
              <option key={r.id} value={r.roleName}>{r.roleName}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(0);
            }}
            className="text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="PENDING">PENDING</option>
            <option value="SUSPENDED">SUSPENDED</option>
            <option value="INACTIVE">INACTIVE</option>
          </select>

          <select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [field, dir] = e.target.value.split(':');
              setSortBy(field);
              setSortDir(dir as 'asc' | 'desc');
            }}
            className="text-xs rounded-lg border border-slate-200 px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="createdAt:desc">Newest Registered</option>
            <option value="createdAt:asc">Oldest Registered</option>
            <option value="firstName:asc">Name (A-Z)</option>
            <option value="lastLoginAt:desc">Most Recent Login</option>
            <option value="role:asc">Role (A-Z)</option>
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">User ID</th>
                <th className="py-3 px-4">Full Name</th>
                <th className="py-3 px-4">Email &amp; Phone</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Registered</th>
                <th className="py-3 px-4">Last Login</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Loading registered users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No user accounts match the current filters.
                  </td>
                </tr>
              ) : (
                users.map(u => {
                  const isSelf = currentUser?.id === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap" title={u.id}>
                        {u.id.slice(0, 8)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar
                            avatarUrl={u.avatarUrl}
                            firstName={u.firstName}
                            lastName={u.lastName}
                            alt={`${u.firstName} ${u.lastName}`}
                            className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center text-[11px] font-bold font-mono overflow-hidden shrink-0 border border-slate-200"
                          />
                          <div>
                            <div className="font-semibold text-slate-900">
                              {u.firstName} {u.lastName} {isSelf && <span className="text-[10px] text-teal-700 font-mono">(You)</span>}
                            </div>
                            {u.organization && <div className="text-[11px] text-slate-500">{u.organization}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-slate-800">
                          <span>{u.email}</span>
                          <span
                            className={`text-[10px] font-medium ${
                              u.emailVerified ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            ({u.emailVerified ? 'Verified' : 'Unverified'})
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {u.phoneNumber || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded border ${statusBadgeStyle(u.status)}`}>
                          {u.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : 'Never'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={async () => {
                              setEditUser(u);
                              setEditForm({
                                firstName: u.firstName,
                                lastName: u.lastName,
                                phoneNumber: u.phoneNumber || '',
                                organization: u.organization || '',
                                dateOfBirth: '',
                                address: '',
                                emergencyContact: '',
                                specialization: '',
                                department: '',
                                qualification: '',
                                licenseNumber: '',
                                adminTitle: ''
                              });
                              try {
                                const full = await AuthService.fetchAdminUserProfile(u.id);
                                setEditForm({
                                  firstName: full.firstName || u.firstName,
                                  lastName: full.lastName || u.lastName,
                                  phoneNumber: full.phoneNumber || '',
                                  organization: full.organization || '',
                                  dateOfBirth: full.dateOfBirth || '',
                                  address: full.address || '',
                                  emergencyContact: full.emergencyContact || '',
                                  specialization: full.specialization || '',
                                  department: full.department || '',
                                  qualification: full.qualification || '',
                                  licenseNumber: full.licenseNumber || '',
                                  adminTitle: full.adminTitle || ''
                                });
                              } catch {
                                // Keep basic fields populated if extended profile fails to fetch
                              }
                            }}
                            title="Edit full profile"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            disabled={isSelf}
                            onClick={() => {
                              setRoleUser(u);
                              setNextRole(u.role);
                            }}
                            title={isSelf ? 'Cannot change your own role' : 'Change role'}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 disabled:opacity-30 cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5" />
                          </button>
                          {u.status === 'ACTIVE' ? (
                            <button
                              disabled={isSelf}
                              onClick={() => setConfirmAction({ user: u, type: 'SUSPEND' })}
                              title={isSelf ? 'Cannot suspend own account' : 'Suspend account'}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 disabled:opacity-30 cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              onClick={() => setConfirmAction({ user: u, type: 'ACTIVATE' })}
                              title="Activate account"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            disabled={isSelf}
                            onClick={() => setConfirmAction({ user: u, type: 'DELETE' })}
                            title={isSelf ? 'Cannot deactivate own account' : 'Soft-delete / deactivate account'}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span className="font-mono">
            {totalElements} user{totalElements === 1 ? '' : 's'} total · Page {page + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page === 0}
              onClick={() => setPage(p => Math.max(0, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              disabled={page + 1 >= totalPages}
              onClick={() => setPage(p => p + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Modal: Provision User */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Provision User Account</h3>
              <button onClick={() => setCreateModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">First Name</label>
                  <input
                    type="text"
                    required
                    value={newUserForm.firstName}
                    onChange={e => setNewUserForm(f => ({ ...f, firstName: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Last Name</label>
                  <input
                    type="text"
                    required
                    value={newUserForm.lastName}
                    onChange={e => setNewUserForm(f => ({ ...f, lastName: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Google Email</label>
                  <input
                    type="email"
                    required
                    value={newUserForm.email}
                    onChange={e => setNewUserForm(f => ({ ...f, email: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    required
                    value={newUserForm.phoneNumber}
                    onChange={e => setNewUserForm(f => ({ ...f, phoneNumber: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Role</label>
                  <select
                    value={newUserForm.role}
                    onChange={e => setNewUserForm(f => ({ ...f, role: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-teal-500"
                  >
                    {roles.map(r => (
                      <option key={r.id} value={r.roleName}>{r.roleName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Organization</label>
                  <input
                    type="text"
                    value={newUserForm.organization}
                    onChange={e => setNewUserForm(f => ({ ...f, organization: e.target.value }))}
                    placeholder="e.g. MetroHealth Medical Center"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500 pt-1">
                Account is provisioned as <strong>ACTIVE</strong> so the user can immediately sign in via Google OAuth 2.0 using this email.
              </p>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 rounded-xl hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 rounded-xl cursor-pointer"
                >
                  Provision Active User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Profile */}
      {editUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Edit User Details</h3>
              <button onClick={() => setEditUser(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">First Name</label>
                  <input
                    type="text"
                    required
                    value={editForm.firstName}
                    onChange={e => setEditForm(f => ({ ...f, firstName: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Last Name</label>
                  <input
                    type="text"
                    required
                    value={editForm.lastName}
                    onChange={e => setEditForm(f => ({ ...f, lastName: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
                <input
                  type="tel"
                  required
                  value={editForm.phoneNumber}
                  onChange={e => setEditForm(f => ({ ...f, phoneNumber: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Organization</label>
                <input
                  type="text"
                  value={editForm.organization}
                  onChange={e => setEditForm(f => ({ ...f, organization: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={editForm.dateOfBirth}
                    onChange={e => setEditForm(f => ({ ...f, dateOfBirth: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Emergency Contact</label>
                  <input
                    type="text"
                    value={editForm.emergencyContact}
                    onChange={e => setEditForm(f => ({ ...f, emergencyContact: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={editForm.address}
                  onChange={e => setEditForm(f => ({ ...f, address: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                />
              </div>
              {editUser.role === 'DOCTOR' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Specialization</label>
                    <input
                      type="text"
                      value={editForm.specialization}
                      onChange={e => setEditForm(f => ({ ...f, specialization: e.target.value }))}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">License / NPI</label>
                    <input
                      type="text"
                      value={editForm.licenseNumber}
                      onChange={e => setEditForm(f => ({ ...f, licenseNumber: e.target.value }))}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                    />
                  </div>
                </div>
              )}
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setEditUser(null)} className="px-4 py-2 text-xs font-semibold text-slate-600 rounded-xl">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 rounded-xl cursor-pointer">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Assign Role */}
      {roleUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Assign Role</h3>
              <button onClick={() => setRoleUser(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAssignRole} className="space-y-4">
              <p className="text-xs text-slate-600">
                Change assigned role for <strong>{roleUser.firstName} {roleUser.lastName}</strong> ({roleUser.email}). Active sessions will be revoked so new permissions take effect immediately.
              </p>
              <select
                value={nextRole}
                onChange={e => setNextRole(e.target.value)}
                className="w-full px-3 py-2.5 text-xs rounded-xl border border-slate-200 bg-white font-semibold"
              >
                {roles.map(r => (
                  <option key={r.id} value={r.roleName}>{r.roleName}</option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRoleUser(null)} className="px-4 py-2 text-xs font-semibold text-slate-600 rounded-xl">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 rounded-xl cursor-pointer">
                  Confirm Role Change
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirm Status / Soft Delete */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Confirm Account {confirmAction.type === 'ACTIVATE' ? 'Activation' : confirmAction.type === 'SUSPEND' ? 'Suspension' : 'Deactivation'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {confirmAction.type === 'ACTIVATE'
                ? `Restore ACTIVE platform access for ${confirmAction.user.email}?`
                : `This will immediately revoke active sessions and prevent ${confirmAction.user.email} from signing in or calling protected APIs.`}
            </p>
            {confirmAction.type !== 'ACTIVATE' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Audit Reason (Optional)</label>
                <input
                  type="text"
                  value={actionReason}
                  onChange={e => setActionReason(e.target.value)}
                  placeholder="Enter administrative reason"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => {
                  setConfirmAction(null);
                  setActionReason('');
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-600 rounded-xl hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                onClick={handleExecuteStatusAction}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-xl cursor-pointer ${
                  confirmAction.type === 'ACTIVATE' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
