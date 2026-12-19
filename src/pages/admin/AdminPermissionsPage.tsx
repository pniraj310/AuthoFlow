import React, { useEffect, useState } from 'react';
import { AuthService } from '../../services/authService';
import { RoleDefinition, PermissionDefinition } from '../../types';
import { KeyRound, Save, CheckCircle2, AlertCircle, Lock } from 'lucide-react';

const PROTECTED_ADMIN_PERMS = new Set([
  'USER_READ',
  'USER_CREATE',
  'USER_UPDATE',
  'USER_ROLE_ASSIGN',
  'USER_STATUS_MANAGE',
  'USER_PASSWORD_RESET',
  'ROLE_MANAGE',
  'PERMISSION_MANAGE'
]);

export const AdminPermissionsPage: React.FC = () => {
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [permissions, setPermissions] = useState<PermissionDefinition[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [draftPerms, setDraftPerms] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    Promise.all([AuthService.fetchRoles(), AuthService.fetchPermissions()])
      .then(([rList, pList]) => {
        setRoles(rList);
        setPermissions(pList);
        if (rList.length > 0) {
          setSelectedRoleId(rList[0].id);
          setDraftPerms(rList[0].permissions);
        }
      })
      .catch(err => setMessage({ type: 'error', text: err.message }));
  }, []);

  const selectedRole = roles.find(r => r.id === selectedRoleId) || null;

  const handleSelectRole = (role: RoleDefinition) => {
    setSelectedRoleId(role.id);
    setDraftPerms(role.permissions);
    setMessage(null);
  };

  const togglePermission = (permName: string) => {
    if (selectedRole?.roleName === 'ADMIN' && PROTECTED_ADMIN_PERMS.has(permName)) {
      return;
    }
    setDraftPerms(prev =>
      prev.includes(permName) ? prev.filter(p => p !== permName) : [...prev, permName]
    );
  };

  const handleSave = async () => {
    if (!selectedRole) return;
    setSaving(true);
    setMessage(null);
    try {
      const updated = await AuthService.updateRolePermissions(selectedRole.id, draftPerms);
      setRoles(prev => prev.map(r => (r.id === updated.id ? { ...r, permissions: updated.permissions } : r)));
      setMessage({ type: 'success', text: `Permissions updated for ${selectedRole.roleName}.` });
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Unable to save permissions.' });
    } finally {
      setSaving(false);
    }
  };

  const modules = Array.from(new Set(permissions.map(p => p.module)));

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-teal-50 text-teal-700 border border-teal-100">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Permissions Matrix</h1>
            <p className="text-xs text-slate-500">
              Configure granular module and action permissions per role. Core ADMIN safeguards remain locked.
            </p>
          </div>
        </div>

        <button
          onClick={handleSave}
          disabled={saving || !selectedRole}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Role Permissions'}</span>
        </button>
      </div>

      {message && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-2 h-fit">
          <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wider px-2 pb-1">Select Role</h2>
          {roles.map(r => (
            <button
              key={r.id}
              onClick={() => handleSelectRole(r)}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-xs transition-colors flex items-center justify-between cursor-pointer ${
                r.id === selectedRoleId
                  ? 'bg-teal-50 text-teal-900 border border-teal-200 font-semibold'
                  : 'hover:bg-slate-50 text-slate-700'
              }`}
            >
              <span className="font-mono">{r.roleName}</span>
              <span className="text-[11px] font-mono text-slate-500">{r.permissions.length}</span>
            </button>
          ))}
        </div>

        <div className="lg:col-span-3 space-y-4">
          {modules.map(mod => {
            const modPerms = permissions.filter(p => p.module === mod);
            return (
              <div key={mod} className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide border-b border-slate-100 pb-2">
                  {mod}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {modPerms.map(perm => {
                    const checked = draftPerms.includes(perm.permissionName);
                    const locked = selectedRole?.roleName === 'ADMIN' && PROTECTED_ADMIN_PERMS.has(perm.permissionName);
                    return (
                      <label
                        key={perm.id}
                        className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs transition-colors ${
                          checked ? 'border-teal-200 bg-teal-50/40' : 'border-slate-200 hover:bg-slate-50'
                        } ${locked ? 'opacity-80 cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={locked}
                          onChange={() => togglePermission(perm.permissionName)}
                          className="mt-0.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-800">
                            <span>{perm.permissionName}</span>
                            {locked && (
                              <span title="Protected administrative permission">
                                <Lock className="w-3 h-3 text-slate-400" />
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">{perm.description}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
