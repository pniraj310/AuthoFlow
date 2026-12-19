import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthService } from '../../services/authService';
import { RoleDefinition, PermissionDefinition } from '../../types';
import { ShieldCheck, Plus, Users, KeyRound, AlertCircle, X } from 'lucide-react';

export const AdminRolesPage: React.FC = () => {
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [permissions, setPermissions] = useState<PermissionDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [roleName, setRoleName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);

  const loadRoles = async () => {
    setLoading(true);
    try {
      const [rList, pList] = await Promise.all([AuthService.fetchRoles(), AuthService.fetchPermissions()]);
      setRoles(rList);
      setPermissions(pList);
    } catch (err: any) {
      setError(err.message || 'Unable to load roles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRoles();
  }, []);

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await AuthService.createRole({ roleName, description, permissions: selectedPerms });
      setCreateOpen(false);
      setRoleName('');
      setDescription('');
      setSelectedPerms([]);
      await loadRoles();
    } catch (err: any) {
      setError(err.message || 'Failed to create role.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-teal-50 text-teal-700 border border-teal-100">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Platform Roles</h1>
            <p className="text-xs text-slate-500">Manage system and custom authorization roles and inspect active member counts.</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/admin/permissions"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <KeyRound className="w-3.5 h-3.5 text-teal-600" />
            <span>Edit Permissions Matrix</span>
          </Link>
          <button
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Role</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full py-12 text-center text-xs text-slate-400">Loading roles...</div>
        ) : (
          roles.map(r => (
            <div key={r.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-slate-900">{r.roleName}</span>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                      r.isSystem ? 'bg-slate-100 text-slate-700 border-slate-200' : 'bg-teal-50 text-teal-700 border-teal-200'
                    }`}
                  >
                    {r.isSystem ? 'SYSTEM' : 'CUSTOM'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{r.description || 'Custom platform role'}</p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-500 font-mono">
                  <Users className="w-3.5 h-3.5" />
                  <span>{r.userCount} users</span>
                </span>
                <span className="font-mono text-teal-700 font-semibold">{r.permissions.length} permissions</span>
              </div>
            </div>
          ))
        )}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Create Custom Role</h3>
              <button onClick={() => setCreateOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRole} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Role Identifier</label>
                <input
                  type="text"
                  required
                  value={roleName}
                  onChange={e => setRoleName(e.target.value)}
                  placeholder="e.g. COMPLIANCE_AUDITOR"
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Scope of access and responsibilities"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Initial Permissions</label>
                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1">
                  {permissions.map(p => (
                    <label key={p.id} className="flex items-center gap-2 text-xs p-1 hover:bg-slate-50 rounded cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedPerms.includes(p.permissionName)}
                        onChange={e => {
                          setSelectedPerms(prev =>
                            e.target.checked ? [...prev, p.permissionName] : prev.filter(x => x !== p.permissionName)
                          );
                        }}
                      />
                      <span className="font-mono text-[11px] font-semibold text-slate-800">{p.permissionName}</span>
                      <span className="text-[11px] text-slate-400 truncate">({p.module})</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-600 rounded-xl">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 rounded-xl cursor-pointer">
                  Create Role
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
