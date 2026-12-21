import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { AuthService } from '../../services/authService';
import { useAuthFlow } from '../../context/AuthFlowContext';
import { useTheme } from '../../context/ThemeContext';
import { UserProfileData, GoogleIntegrationStatus, UserPreferences, ThemePreference } from '../../types';
import {
  connectGoogleWorkspace,
  disconnectGoogleWorkspace,
  DRIVE_FILE_SCOPE,
  getWorkspaceAccessToken,
  getWorkspaceConnectedEmail,
  getWorkspaceConnectionState,
  markWorkspaceTokenExpired
} from '../../lib/googleWorkspaceAuth';
import { GoogleWorkspaceButton } from '../../components/common/GoogleWorkspaceButton';
import { UserAvatar, clearCachedAvatarUrl } from '../../components/common/UserAvatar';
import {
  User as UserIcon,
  Camera,
  Trash2,
  Save,
  Shield,
  Mail,
  CheckCircle2,
  AlertCircle,
  HardDrive,
  Unplug,
  Loader2,
  Sun,
  Moon,
  Monitor,
  Bell,
  ExternalLink,
  Upload,
  RefreshCw
} from 'lucide-react';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Unable to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export const ProfilePage: React.FC = () => {
  const { refreshUserSession } = useAuthFlow();
  const { theme, setTheme, syncingTheme } = useTheme();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [driveStatus, setDriveStatus] = useState<GoogleIntegrationStatus | null>(null);
  const [driveUiState, setDriveUiState] = useState<'NOT_CONNECTED' | 'CONNECTING' | 'CONNECTED' | 'EXPIRED' | 'FAILED'>('NOT_CONNECTED');
  const [driveError, setDriveError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    phoneNumber: '',
    dateOfBirth: '',
    organization: '',
    address: '',
    bio: '',
    emergencyContact: '',
    insuranceProvider: '',
    insurancePolicyNumber: '',
    specialization: '',
    department: '',
    qualification: '',
    licenseNumber: '',
    hospitalContactName: '',
    hospitalContactPhone: '',
    hospitalContactEmail: '',
    adminTitle: '',
    adminDepartment: '',
    requestedEmail: ''
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [profileData, integrationData, prefData] = await Promise.all([
        AuthService.fetchProfile(),
        AuthService.fetchGoogleIntegrationStatus().catch(() => ({ drive: null, sheets: null })),
        AuthService.fetchPreferences().catch(() => null)
      ]);
      setProfile(profileData);
      setDriveStatus(integrationData.drive);
      setPrefs(prefData);
      const tokenState = getWorkspaceConnectionState(DRIVE_FILE_SCOPE);
      if (tokenState === 'CONNECTED' && getWorkspaceAccessToken()) {
        setDriveUiState('CONNECTED');
      } else if (integrationData.drive || tokenState === 'EXPIRED') {
        setDriveUiState('EXPIRED');
      } else {
        setDriveUiState('NOT_CONNECTED');
      }
      setDriveError(null);
      setForm({
        fullName: profileData.fullName || '',
        phoneNumber: profileData.phoneNumber || '',
        dateOfBirth: profileData.dateOfBirth || '',
        organization: profileData.organization || '',
        address: profileData.address || '',
        bio: profileData.bio || '',
        emergencyContact: profileData.emergencyContact || '',
        insuranceProvider: profileData.insuranceProvider || '',
        insurancePolicyNumber: profileData.insurancePolicyNumber || '',
        specialization: profileData.specialization || '',
        department: profileData.department || '',
        qualification: profileData.qualification || '',
        licenseNumber: profileData.licenseNumber || '',
        hospitalContactName: profileData.hospitalContactName || '',
        hospitalContactPhone: profileData.hospitalContactPhone || '',
        hospitalContactEmail: profileData.hospitalContactEmail || '',
        adminTitle: profileData.adminTitle || '',
        adminDepartment: profileData.adminDepartment || '',
        requestedEmail: profileData.email || ''
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to load profile details.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payload: Partial<UserProfileData> = {
        fullName: form.fullName,
        phoneNumber: form.phoneNumber,
        dateOfBirth: form.dateOfBirth,
        organization: form.organization,
        address: form.address,
        bio: form.bio,
        emergencyContact: form.emergencyContact,
        insuranceProvider: form.insuranceProvider,
        insurancePolicyNumber: form.insurancePolicyNumber,
        specialization: form.specialization,
        department: form.department,
        qualification: form.qualification,
        licenseNumber: form.licenseNumber,
        hospitalContactName: form.hospitalContactName,
        hospitalContactPhone: form.hospitalContactPhone,
        hospitalContactEmail: form.hospitalContactEmail,
        adminTitle: form.adminTitle,
        adminDepartment: form.adminDepartment
      };
      if (form.requestedEmail.trim().toLowerCase() !== profile.email.toLowerCase()) {
        payload.email = form.requestedEmail.trim();
      }
      const updated = await AuthService.updateProfile(payload);
      setProfile(updated);
      await refreshUserSession();
      setFeedback({
        type: 'success',
        text: updated.message || 'Profile saved successfully.'
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to save profile.' });
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setFeedback({ type: 'error', text: 'Please select a valid PNG, JPEG, or WebP image.' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFeedback({ type: 'error', text: 'Profile picture must be 2 MB or smaller.' });
      return;
    }

    setAvatarBusy(true);
    setFeedback(null);
    try {
      const dataBase64 = await readFileAsBase64(file);
      const previousUrl = profile?.avatarUrl;
      const res = await AuthService.uploadProfileAvatar({
        fileName: file.name,
        mimeType: file.type,
        dataBase64
      });
      if (previousUrl) clearCachedAvatarUrl(previousUrl);
      setProfile(prev => (prev ? { ...prev, avatarUrl: res.avatarUrl } : prev));
      await refreshUserSession();
      setFeedback({ type: 'success', text: 'Profile picture updated successfully.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to upload profile picture.' });
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    setFeedback(null);
    try {
      const previousUrl = profile?.avatarUrl;
      await AuthService.removeProfileAvatar();
      if (previousUrl) clearCachedAvatarUrl(previousUrl);
      setProfile(prev => (prev ? { ...prev, avatarUrl: null } : prev));
      await refreshUserSession();
      setFeedback({ type: 'success', text: 'Profile picture removed.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to remove profile picture.' });
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleConnectDrive = async () => {
    setDriveBusy(true);
    setDriveUiState('CONNECTING');
    setDriveError(null);
    setFeedback(null);
    try {
      const conn = await connectGoogleWorkspace([DRIVE_FILE_SCOPE]);
      const saved = await AuthService.connectGoogleDrive(conn.accessToken, conn.email);
      setDriveStatus(saved.drive);
      setDriveUiState('CONNECTED');
      setFeedback({
        type: 'success',
        text: `Connected Google Drive folder "${saved.drive.driveFolderName || 'AuthFlow AI'}" privately.`
      });
    } catch (err: any) {
      const msg = err.message || 'Google Drive connection was cancelled or failed.';
      if (err?.code === 'GOOGLE_TOKEN_EXPIRED' || err?.code === 'GOOGLE_TOKEN_MISSING') {
        markWorkspaceTokenExpired();
        setDriveUiState('EXPIRED');
      } else {
        setDriveUiState('FAILED');
      }
      setDriveError(msg);
      setFeedback({ type: 'error', text: msg });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleDisconnectDrive = async () => {
    setDriveBusy(true);
    setDriveError(null);
    setFeedback(null);
    try {
      await AuthService.disconnectGoogleDrive();
      await disconnectGoogleWorkspace();
      setDriveStatus(null);
      setDriveUiState('NOT_CONNECTED');
      setFeedback({
        type: 'success',
        text: 'Google Drive disconnected. Your existing Drive files remain private in your Google account.'
      });
    } catch (err: any) {
      const msg = err.message || 'Unable to disconnect Google Drive.';
      setDriveError(msg);
      setFeedback({ type: 'error', text: msg });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleThemeSelect = async (next: ThemePreference) => {
    setFeedback(null);
    await setTheme(next);
    setPrefs(prev => (prev ? { ...prev, theme: next } : prev));
    setFeedback({
      type: 'success',
      text: `Appearance updated to ${next === 'system' ? 'System default' : next === 'dark' ? 'Dark' : 'Light'} theme.`
    });
  };

  const handleTogglePref = async (
    key: 'emailWelcome' | 'emailDocRequests' | 'emailDocUploads' | 'emailStatusUpdates' | 'emailAnnouncements'
  ) => {
    if (!prefs) return;
    const nextValue = !prefs[key];
    setSavingPrefs(true);
    setFeedback(null);
    try {
      const updated = await AuthService.updatePreferences({ [key]: nextValue });
      setPrefs(updated);
      setFeedback({ type: 'success', text: 'Email notification preferences saved.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Unable to update notification preferences.' });
    } finally {
      setSavingPrefs(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-xs text-slate-500 gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
        <span>Loading profile...</span>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-xs text-rose-800">
        Unable to load your profile. Please refresh the page.
      </div>
    );
  }

  const inputClass =
    'w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 transition-colors';
  const labelClass = 'block text-[11px] font-semibold text-slate-700 mb-1';

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Profile Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage your account information, role-specific credentials, profile picture, and Google Drive storage.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-teal-300 text-xs font-semibold rounded-lg self-start">
          <Shield className="w-3.5 h-3.5" />
          <span>{profile.role.replace(/_/g, ' ')}</span>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-xs ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Avatar & Identity Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center gap-5">
        <div className="relative shrink-0">
          <UserAvatar
            avatarUrl={profile.avatarUrl}
            firstName={profile.firstName}
            lastName={profile.lastName}
            name={profile.fullName}
            alt={profile.fullName}
            className="w-20 h-20 rounded-full bg-slate-900 text-white border-2 border-teal-500/30 flex items-center justify-center text-xl font-bold font-mono shadow-xs overflow-hidden"
          />
        </div>

        <div className="flex-1 min-w-0 space-y-1">
          <h3 className="text-base font-bold text-slate-900 truncate">{profile.fullName}</h3>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1">
              <Mail className="w-3.5 h-3.5 text-slate-400" />
              {profile.email}
            </span>
            {profile.emailVerified && (
              <span className="text-[11px] font-medium text-emerald-700">Verified</span>
            )}
          </div>
          <p className="text-[11px] text-slate-400">
            Accepted formats: PNG, JPEG, or WebP (max 2 MB). SVG uploads are blocked for security.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAvatarSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
            >
              {avatarBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
              <span>{profile.avatarUrl ? 'Change Picture' : 'Upload Picture'}</span>
            </button>
            {profile.avatarUrl && (
              <button
                type="button"
                disabled={avatarBusy}
                onClick={handleRemoveAvatar}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-slate-200 hover:border-rose-200 text-xs font-medium rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Profile Form */}
      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-2xs space-y-6">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <UserIcon className="w-4 h-4 text-teal-600" />
          <h3 className="text-sm font-bold text-slate-900">Personal Details</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>Full Name</label>
            <input
              type="text"
              required
              value={form.fullName}
              onChange={e => setForm({ ...form, fullName: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Phone Number</label>
            <input
              type="tel"
              value={form.phoneNumber}
              onChange={e => setForm({ ...form, phoneNumber: e.target.value })}
              placeholder="+1 (555) 000-0000"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Date of Birth</label>
            <input
              type="date"
              value={form.dateOfBirth}
              onChange={e => setForm({ ...form, dateOfBirth: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Assigned Role (Read-Only)</label>
            <input
              type="text"
              readOnly
              value={profile.role.replace(/_/g, ' ')}
              className={`${inputClass} bg-slate-50 text-slate-500 cursor-not-allowed`}
            />
          </div>

          <div className="sm:col-span-2">
            <label className={labelClass}>Registered Email Address</label>
            <input
              type="email"
              value={form.requestedEmail}
              onChange={e => setForm({ ...form, requestedEmail: e.target.value })}
              className={inputClass}
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Changing your email requires verification. Your active login email ({profile.email}) remains unchanged until verified.
              {profile.pendingEmailChange && (
                <span className="text-amber-700 font-medium block mt-0.5">
                  Pending email change request: {profile.pendingEmailChange}
                </span>
              )}
            </p>
          </div>

          <div className="sm:col-span-2">
            <label className={labelClass}>Address</label>
            <input
              type="text"
              value={form.address}
              onChange={e => setForm({ ...form, address: e.target.value })}
              placeholder="Street, City, State, Postal Code"
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label className={labelClass}>Personal / Professional Summary</label>
            <textarea
              rows={2}
              value={form.bio}
              onChange={e => setForm({ ...form, bio: e.target.value })}
              placeholder="Brief bio or relevant notes"
              className={inputClass}
            />
          </div>
        </div>

        {/* Role-Specific Sections */}
        {profile.role === 'PATIENT' && (
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Patient Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Emergency Contact</label>
                <input
                  type="text"
                  value={form.emergencyContact}
                  onChange={e => setForm({ ...form, emergencyContact: e.target.value })}
                  placeholder="Name & phone number"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Medical Record Number (MRN)</label>
                <input
                  type="text"
                  readOnly
                  value={profile.mrn || 'Assigned on intake'}
                  className={`${inputClass} bg-slate-50 text-slate-500 cursor-not-allowed`}
                />
              </div>
              <div>
                <label className={labelClass}>Insurance Provider</label>
                <input
                  type="text"
                  value={form.insuranceProvider}
                  onChange={e => setForm({ ...form, insuranceProvider: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Policy Number</label>
                <input
                  type="text"
                  value={form.insurancePolicyNumber}
                  onChange={e => setForm({ ...form, insurancePolicyNumber: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>
          </div>
        )}

        {profile.role === 'DOCTOR' && (
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Physician Credentials</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Specialization</label>
                <input
                  type="text"
                  value={form.specialization}
                  onChange={e => setForm({ ...form, specialization: e.target.value })}
                  placeholder="e.g., Cardiology, Oncology"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Department</label>
                <input
                  type="text"
                  value={form.department}
                  onChange={e => setForm({ ...form, department: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Qualification</label>
                <input
                  type="text"
                  value={form.qualification}
                  onChange={e => setForm({ ...form, qualification: e.target.value })}
                  placeholder="e.g., MD, FACC"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Medical License / NPI</label>
                <input
                  type="text"
                  value={form.licenseNumber}
                  onChange={e => setForm({ ...form, licenseNumber: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>
          </div>
        )}

        {(profile.role === 'HOSPITAL_STAFF' || profile.role === 'INSURANCE_REVIEWER') && (
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Organization Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Organization Name</label>
                <input
                  type="text"
                  value={form.organization}
                  onChange={e => setForm({ ...form, organization: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Contact Person</label>
                <input
                  type="text"
                  value={form.hospitalContactName}
                  onChange={e => setForm({ ...form, hospitalContactName: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Contact Phone</label>
                <input
                  type="tel"
                  value={form.hospitalContactPhone}
                  onChange={e => setForm({ ...form, hospitalContactPhone: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Contact Email</label>
                <input
                  type="email"
                  value={form.hospitalContactEmail}
                  onChange={e => setForm({ ...form, hospitalContactEmail: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>
          </div>
        )}

        {profile.role === 'ADMIN' && (
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Administrator Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Administrative Title</label>
                <input
                  type="text"
                  value={form.adminTitle}
                  onChange={e => setForm({ ...form, adminTitle: e.target.value })}
                  placeholder="e.g., Platform Security Administrator"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Governance Unit / Department</label>
                <input
                  type="text"
                  value={form.adminDepartment}
                  onChange={e => setForm({ ...form, adminDepartment: e.target.value })}
                  placeholder="e.g., Healthcare Compliance & IT"
                  className={inputClass}
                />
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-3 border-t border-slate-100">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Profile Changes</span>
          </button>
        </div>
      </form>

      {/* Google Drive Connection Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
              <HardDrive className="w-4 h-4 text-teal-700" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">Google Drive Document Storage</h3>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    driveUiState === 'CONNECTED'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : driveUiState === 'CONNECTING'
                      ? 'bg-sky-50 text-sky-800 border-sky-200'
                      : driveUiState === 'EXPIRED'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : driveUiState === 'FAILED'
                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {driveUiState === 'CONNECTED'
                    ? 'Connected'
                    : driveUiState === 'CONNECTING'
                    ? 'Connecting...'
                    : driveUiState === 'EXPIRED'
                    ? 'Authorization expired'
                    : driveUiState === 'FAILED'
                    ? 'Connection failed'
                    : 'Not connected'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Separate from AuthFlow Sign-In. Authorizes minimal <code className="font-mono text-[11px]">drive.file</code> access to store your private medical PDFs in an <strong>AuthFlow AI</strong> Drive folder.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {driveUiState === 'CONNECTED' ? (
              <button
                type="button"
                disabled={driveBusy}
                onClick={handleDisconnectDrive}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer disabled:opacity-60"
              >
                <Unplug className="w-3.5 h-3.5" />
                <span>Disconnect Drive</span>
              </button>
            ) : (
              <GoogleWorkspaceButton
                label={
                  driveUiState === 'EXPIRED'
                    ? 'Reconnect Google Drive'
                    : driveUiState === 'FAILED'
                    ? 'Retry Connection'
                    : 'Connect Google Drive'
                }
                onClick={handleConnectDrive}
                loading={driveBusy}
              />
            )}
          </div>
        </div>

        {driveError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{driveError}</span>
            </div>
            <button
              type="button"
              disabled={driveBusy}
              onClick={handleConnectDrive}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-rose-200 rounded-md text-rose-700 font-semibold hover:bg-rose-100 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-3 h-3" />
              Retry
            </button>
          </div>
        )}

        {driveStatus ? (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
            <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-slate-700">
              <span>
                <strong>Folder:</strong> {driveStatus.driveFolderName || 'AuthFlow AI'}
              </span>
              <span>
                <strong>Connected Google Account:</strong>{' '}
                {getWorkspaceConnectedEmail() || driveStatus.connectedEmail || 'Unknown'}
              </span>
              <span>
                <strong>Privacy:</strong> Private folder only (never shared publicly)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {driveStatus.driveFolderUrl && (
                <a
                  href={driveStatus.driveFolderUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-800 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-teal-600" />
                  <span>View Drive Folder</span>
                </a>
              )}
              <Link
                to="/documents"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 rounded-lg text-xs font-semibold text-white transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Medical Document</span>
              </Link>
              {driveUiState === 'EXPIRED' && (
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={handleDisconnectDrive}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                >
                  <Unplug className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
            Session authorization uses Google OAuth popup consent and keeps the access token strictly in browser memory. Reconnect whenever you start a new browser session.
          </div>
        )}
      </div>

      {/* Module 10: Appearance (Theme) Settings */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Appearance &amp; Theme</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose how AuthFlow AI looks across dashboards, tables, and forms. Your preference syncs to your account.
            </p>
          </div>
          {syncingTheme && <Loader2 className="w-4 h-4 animate-spin text-teal-600 shrink-0 mt-1" />}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              { value: 'light', label: 'Light', desc: 'Crisp bright clinical surfaces', icon: Sun },
              { value: 'dark', label: 'Dark', desc: 'Low-glare dark workspace', icon: Moon },
              { value: 'system', label: 'System Default', desc: 'Match your device setting', icon: Monitor }
            ] as const
          ).map(opt => {
            const Icon = opt.icon;
            const active = theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => void handleThemeSelect(opt.value)}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'border-teal-600 bg-teal-50 text-teal-900 ring-1 ring-teal-500/30'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <Icon className={`w-4 h-4 ${active ? 'text-teal-600' : 'text-slate-500'}`} />
                  <span>{opt.label}</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">{opt.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Module 13: Email Notification Preferences */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Bell className="w-4 h-4 text-teal-600" />
          <div>
            <h3 className="text-base font-bold text-slate-900">Email Notification Preferences</h3>
            <p className="text-xs text-slate-500">
              Control which platform email alerts are sent to your registered email address. Security alerts remain enabled.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {(
            [
              {
                key: 'emailDocRequests',
                label: 'Additional Document Requests',
                desc: 'Get emailed when a clinician or reviewer requests supplemental PDF records.'
              },
              {
                key: 'emailDocUploads',
                label: 'Document Upload Confirmations',
                desc: 'Receive confirmation when requested or clinical PDF documents are uploaded.'
              },
              {
                key: 'emailStatusUpdates',
                label: 'Authorization Status Updates',
                desc: 'Be notified when a prior authorization moves to approved, denied, or scheduled.'
              },
              {
                key: 'emailAnnouncements',
                label: 'Platform Announcements',
                desc: 'Receive official notices and operational updates from administrators.'
              },
              {
                key: 'emailWelcome',
                label: 'Welcome & Onboarding Emails',
                desc: 'One-time welcome message for newly registered accounts.'
              }
            ] as const
          ).map(item => {
            const enabled = prefs ? Boolean(prefs[item.key]) : true;
            return (
              <div key={item.key} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{item.label}</div>
                  <div className="text-xs text-slate-500">{item.desc}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  disabled={!prefs || savingPrefs}
                  onClick={() => void handleTogglePref(item.key)}
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer disabled:opacity-50 ${
                    enabled ? 'bg-teal-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
