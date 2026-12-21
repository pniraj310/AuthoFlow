import {
  User,
  UserRole,
  AccountStatus,
  AuthResponse,
  AuthConfigResponse,
  PatientRegistrationData,
  AdminUsersPageResponse,
  RoleDefinition,
  PermissionDefinition,
  AdminDashboardStats,
  AuditLogEntry,
  PriorAuthorization,
  QueueRuleConfig,
  SlaRuleConfig,
  SecurityPolicyConfig,
  DatabaseSchemaSnapshot,
  NotificationListResponse,
  UserProfileData,
  StoredDocumentRecord,
  GoogleWorkspaceStatusResponse,
  GoogleIntegrationStatus,
  SheetsSyncResult,
  DocumentAuditLogEntry,
  UserPreferences,
  DocumentRequestRecord,
  EmailNotificationListResponse,
  SupportTicketRecord,
  SupportTicketCreateResponse
} from '../types';

export const ROLE_DASHBOARD_ROUTES: Record<UserRole, string> = {
  PATIENT: '/patient/dashboard',
  DOCTOR: '/doctor/dashboard',
  HOSPITAL_STAFF: '/hospital/dashboard',
  INSURANCE_REVIEWER: '/reviewer/dashboard',
  ADMIN: '/admin/dashboard'
};

// Strictly in-memory session storage (no localStorage/sessionStorage for tokens or user records)
let inMemoryAccessToken: string | null = null;
let inMemoryUser: User | null = null;
let refreshPromise: Promise<AuthResponse | null> | null = null;

export interface AuthApiError extends Error {
  code?: string;
  status?: number;
  retryAfterSeconds?: number;
}

export interface PasswordStrengthResult {
  score: number;
  hasMinLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
}

export type GoogleAuthInput =
  | string
  | {
      credential: string;
      mode?: 'login' | 'register';
      termsAccepted?: boolean;
      phoneNumber?: string;
      countryCode?: string;
    };

async function buildApiError(response: Response, fallback: string): Promise<AuthApiError> {
  const err: AuthApiError = new Error(fallback);
  err.status = response.status;
  try {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = await response.json();
      err.message = body?.message || body?.error || fallback;
      if (body?.code) err.code = String(body.code);
      if (typeof body?.retryAfterSeconds === 'number') {
        err.retryAfterSeconds = body.retryAfterSeconds;
      }
      return err;
    }
    if (response.status === 403) {
      err.message = 'Access denied (HTTP 403). Your account or permissions do not permit this action.';
    }
    return err;
  } catch {
    if (response.status === 403) {
      err.message = 'Access denied (HTTP 403). Your account or permissions do not permit this action.';
    }
    return err;
  }
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  const err = await buildApiError(response, fallback);
  return err.message;
}

const AI_STUDIO_ORIGIN = 'https://authflow-ai-prior-authorization-platform.ai.studio';

function resolveApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  if (typeof window !== 'undefined' && window.location?.origin) {
    const currentOrigin = window.location.origin.replace(/\/+$/, '');
    const isAiStudioHost =
      currentOrigin === AI_STUDIO_ORIGIN ||
      currentOrigin.endsWith('.ai.studio') ||
      /^https:\/\/ais-(dev|pre)-[a-z0-9-]+\.run\.app$/i.test(currentOrigin);
    if (isAiStudioHost) {
      return currentOrigin;
    }
  }
  return configured;
}

export const API_BASE_URL = resolveApiBaseUrl();

function apiUrl(path: string): string {
  if (!path.startsWith('/') || !API_BASE_URL) return path;
  return `${API_BASE_URL}${path}`;
}

async function apiFetch(input: string, init: RequestInit = {}, retryOn401 = true): Promise<Response> {
  const headers = new Headers(init.headers || {});
  if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  const targetUrl = apiUrl(input);
  const response = await fetch(targetUrl, {
    ...init,
    headers,
    credentials: 'include'
  });

  const skipRefresh =
    input.startsWith('/api/auth/login') ||
    input.startsWith('/api/auth/register') ||
    input.startsWith('/api/auth/google') ||
    input.startsWith('/api/auth/otp/') ||
    input.startsWith('/api/auth/refresh') ||
    input.startsWith('/api/auth/bootstrap-admin');

  if (response.status === 401 && retryOn401 && !skipRefresh) {
    // Do not refresh the AuthFlow JWT when the 401 came from a missing/expired Google OAuth token.
    let isGoogleTokenError = false;
    try {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const cloned = await response.clone().json();
        const code = typeof cloned?.code === 'string' ? cloned.code : '';
        if (code.startsWith('GOOGLE_TOKEN_')) {
          isGoogleTokenError = true;
        }
      }
    } catch {
      // Ignore JSON parse errors and proceed with normal session refresh check.
    }

    if (!isGoogleTokenError) {
      const refreshed = await AuthService.refreshSession();
      if (refreshed?.token) {
        const retryHeaders = new Headers(headers);
        retryHeaders.set('Authorization', `Bearer ${refreshed.token}`);
        return fetch(targetUrl, {
          ...init,
          headers: retryHeaders,
          credentials: 'include'
        });
      }
    }
  }

  return response;
}

export class AuthService {
  static getAccessToken(): string | null {
    return inMemoryAccessToken;
  }

  static getCurrentUser(): User | null {
    return inMemoryUser;
  }

  static setSession(token: string | null, user: User | null): void {
    inMemoryAccessToken = token;
    inMemoryUser = user;
  }

  static clearSession(): void {
    inMemoryAccessToken = null;
    inMemoryUser = null;
  }

  static checkPasswordStrength(password: string): PasswordStrengthResult {
    const val = typeof password === 'string' ? password : '';
    const hasMinLength = val.length >= 8;
    const hasUpper = /[A-Z]/.test(val);
    const hasLower = /[a-z]/.test(val);
    const hasNumber = /\d/.test(val);
    const hasSpecial = /[^A-Za-z0-9]/.test(val);
    const score = [hasMinLength, hasUpper, hasLower, hasNumber, hasSpecial].filter(Boolean).length;
    return { score, hasMinLength, hasUpper, hasLower, hasNumber, hasSpecial };
  }

  static verifyRoleAccess(requiredRole: UserRole | UserRole[], actualRole: UserRole): { authorized: boolean; status: number } {
    if (actualRole === 'ADMIN') {
      return { authorized: true, status: 200 };
    }
    const allowed = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
    if (allowed.includes(actualRole)) {
      return { authorized: true, status: 200 };
    }
    return { authorized: false, status: 403 };
  }

  static async getAuthConfig(): Promise<AuthConfigResponse> {
    try {
      const res = await fetch(apiUrl('/api/auth/config'), { credentials: 'include' });
      if (!res.ok) {
        return {
          googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID || null,
          smtpConfigured: false,
          oauthCodeFlowEnabled: false
        };
      }
      return res.json();
    } catch {
      return {
        googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID || null,
        smtpConfigured: false,
        oauthCodeFlowEnabled: false
      };
    }
  }

  static async getBootstrapStatus(): Promise<{ needsAdminSetup: boolean }> {
    const url = apiUrl('/api/auth/bootstrap-status');
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, { credentials: 'include' });
        if (!res.ok) {
          return { needsAdminSetup: false };
        }
        return await res.json();
      } catch {
        if (attempt === 0) {
          await new Promise(resolve => setTimeout(resolve, 600));
        }
      }
    }
    return { needsAdminSetup: false };
  }

  static async bootstrapAdmin(payload: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    confirmPassword: string;
  }): Promise<{ success: boolean; message: string }> {
    const res = await apiFetch('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify(payload)
    }, false);
    if (!res.ok) {
      throw await buildApiError(res, 'Failed to initialize administrator account.');
    }
    return res.json();
  }

  static async registerPatient(payload: PatientRegistrationData): Promise<{
    success: boolean;
    requiresEmailVerification?: boolean;
    emailDispatched?: boolean;
    message: string;
  }> {
    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    }, false);
    if (!res.ok) {
      throw await buildApiError(res, 'Unable to register patient account.');
    }
    return res.json();
  }

  static async login(email: string, password: string): Promise<AuthResponse> {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    }, false);
    if (!res.ok) {
      throw await buildApiError(res, 'Invalid email or password.');
    }
    const data: AuthResponse = await res.json();
    inMemoryAccessToken = data.token;
    inMemoryUser = data.user;
    return data;
  }

  static async verifyEmail(token: string): Promise<{ success: boolean; message: string }> {
    const res = await apiFetch('/api/auth/email/verify', {
      method: 'POST',
      body: JSON.stringify({ token })
    }, false);
    if (!res.ok) {
      throw await buildApiError(res, 'Unable to verify email address.');
    }
    return res.json();
  }

  static async resendEmailVerification(email: string): Promise<{
    success: boolean;
    emailDispatched?: boolean;
    retryAfterSeconds?: number;
    message: string;
  }> {
    const res = await apiFetch('/api/auth/email/resend', {
      method: 'POST',
      body: JSON.stringify({ email })
    }, false);
    if (!res.ok) {
      throw await buildApiError(res, 'Unable to resend verification email.');
    }
    return res.json();
  }

  static async sendOtp(payload: { channel: 'EMAIL'; identifier: string }): Promise<{
    success: boolean;
    resendCooldownSeconds?: number;
    message: string;
  }> {
    const res = await apiFetch('/api/auth/otp/send', {
      method: 'POST',
      body: JSON.stringify(payload)
    }, false);
    if (!res.ok) {
      throw await buildApiError(res, 'Unable to send OTP verification code.');
    }
    return res.json();
  }

  static async verifyOtp(payload: { channel: 'EMAIL'; identifier: string; code: string }): Promise<AuthResponse> {
    const res = await apiFetch('/api/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify(payload)
    }, false);
    if (!res.ok) {
      throw await buildApiError(res, 'Invalid or expired OTP code.');
    }
    const data: AuthResponse = await res.json();
    inMemoryAccessToken = data.token;
    inMemoryUser = data.user;
    return data;
  }

  static async forgotPassword(email: string): Promise<{ success: boolean; message: string }> {
    const res = await apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email })
    }, false);
    if (!res.ok) {
      throw await buildApiError(res, 'Unable to process password reset request.');
    }
    return res.json();
  }

  static async resetPassword(payload: { token: string; newPassword: string }): Promise<{ success: boolean; message: string }> {
    const res = await apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload)
    }, false);
    if (!res.ok) {
      throw await buildApiError(res, 'Unable to reset password.');
    }
    return res.json();
  }

  static async changePassword(payload: { currentPassword?: string; newPassword: string }): Promise<AuthResponse> {
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      throw await buildApiError(res, 'Unable to update password.');
    }
    const data: AuthResponse = await res.json();
    inMemoryAccessToken = data.token;
    inMemoryUser = data.user;
    return data;
  }

  static async authenticateWithGoogle(input: GoogleAuthInput): Promise<AuthResponse> {
    const body = typeof input === 'string' ? { credential: input } : input;
    const res = await apiFetch('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify(body)
    }, false);
    if (!res.ok) {
      throw await buildApiError(res, 'Google authentication failed.');
    }
    const data: AuthResponse = await res.json();
    inMemoryAccessToken = data.token;
    inMemoryUser = data.user;
    return data;
  }

  static async refreshSession(): Promise<AuthResponse | null> {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      try {
        const res = await fetch(apiUrl('/api/auth/refresh'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest'
          },
          credentials: 'include'
        });
        if (!res.ok) {
          this.clearSession();
          return null;
        }
        const data: AuthResponse = await res.json();
        inMemoryAccessToken = data.token;
        inMemoryUser = data.user;
        return data;
      } catch {
        this.clearSession();
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
    return refreshPromise;
  }

  static async logout(): Promise<void> {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' }, false);
    } finally {
      this.clearSession();
    }
  }

  static async getMe(): Promise<User> {
    const res = await apiFetch('/api/auth/me');
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Session expired.'));
    }
    const user: User = await res.json();
    inMemoryUser = user;
    return user;
  }

  // ============================================================
  // ADMIN USER, ROLE, PERMISSION & SETTINGS APIs
  // ============================================================

  static async fetchAdminStats(): Promise<AdminDashboardStats> {
    const res = await apiFetch('/api/admin/stats');
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to load admin statistics.'));
    return res.json();
  }

  static async fetchAdminUsers(params: {
    search?: string;
    role?: string;
    status?: string;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
    page?: number;
    size?: number;
  }): Promise<AdminUsersPageResponse> {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.role && params.role !== 'ALL') qs.set('role', params.role);
    if (params.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.sortDir) qs.set('sortDir', params.sortDir);
    qs.set('page', String(params.page ?? 0));
    qs.set('size', String(params.size ?? 20));
    const res = await apiFetch(`/api/admin/users?${qs.toString()}`);
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to load users.'));
    return res.json();
  }

  static async createAdminUser(payload: {
    firstName: string;
    lastName: string;
    email: string;
    phoneNumber: string;
    role: string;
    organization?: string;
  }): Promise<{ user: User; message: string }> {
    const res = await apiFetch('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to create user account.'));
    return res.json();
  }

  static async updateAdminUser(
    id: string,
    payload: { firstName: string; lastName: string; phoneNumber: string; organization?: string }
  ): Promise<User> {
    const res = await apiFetch(`/api/admin/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to update user.'));
    return res.json();
  }

  static async assignUserRole(id: string, role: string): Promise<User> {
    const res = await apiFetch(`/api/admin/users/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role })
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to assign role.'));
    return res.json();
  }

  static async updateUserStatus(id: string, status: AccountStatus, reason?: string): Promise<User> {
    const res = await apiFetch(`/api/admin/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason })
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to update account status.'));
    return res.json();
  }

  static async softDeleteUser(id: string): Promise<void> {
    const res = await apiFetch(`/api/admin/users/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to deactivate user.'));
  }

  static async fetchRoles(): Promise<RoleDefinition[]> {
    const res = await apiFetch('/api/admin/roles');
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to fetch roles.'));
    return res.json();
  }

  static async createRole(payload: { roleName: string; description: string; permissions: string[] }): Promise<RoleDefinition> {
    const res = await apiFetch('/api/admin/roles', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to create role.'));
    return res.json();
  }

  static async updateRolePermissions(roleId: string, permissions: string[]): Promise<RoleDefinition> {
    const res = await apiFetch(`/api/admin/roles/${roleId}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissions })
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to update role permissions.'));
    return res.json();
  }

  static async fetchPermissions(): Promise<PermissionDefinition[]> {
    const res = await apiFetch('/api/admin/permissions');
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to fetch permissions.'));
    return res.json();
  }

  static async fetchAuditLogs(search?: string): Promise<AuditLogEntry[]> {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    const res = await apiFetch(`/api/admin/audit-logs${qs}`);
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to fetch audit logs.'));
    return res.json();
  }

  static async fetchAdminSettings(): Promise<{
    queueRules: QueueRuleConfig;
    slaRules: SlaRuleConfig;
    securityPolicy: SecurityPolicyConfig;
  }> {
    const res = await apiFetch('/api/admin/settings');
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to load settings.'));
    return res.json();
  }

  static async updateAdminSettings(payload: {
    queueRules?: QueueRuleConfig;
    slaRules?: SlaRuleConfig;
    securityPolicy?: SecurityPolicyConfig;
  }): Promise<void> {
    const res = await apiFetch('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to save settings.'));
  }

  // ============================================================
  // CLINICAL AUTHORIZATION APIs
  // ============================================================

  static async fetchAuthorizations(): Promise<PriorAuthorization[]> {
    const res = await apiFetch('/api/authorizations');
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to load authorizations.'));
    return res.json();
  }

  static async createAuthorizationApi(record: PriorAuthorization): Promise<PriorAuthorization> {
    const res = await apiFetch('/api/authorizations', {
      method: 'POST',
      body: JSON.stringify(record)
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to create authorization.'));
    return res.json();
  }

  static async updateAuthorizationApi(id: string, record: Partial<PriorAuthorization>): Promise<PriorAuthorization> {
    const res = await apiFetch(`/api/authorizations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(record)
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to update authorization.'));
    return res.json();
  }

  static async fetchDatabaseSchema(): Promise<DatabaseSchemaSnapshot> {
    const res = await apiFetch('/api/admin/schema');
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to inspect live database schema.'));
    return res.json();
  }

  // ============================================================
  // NOTIFICATIONS, WELCOME STATE & ADMIN ANNOUNCEMENTS
  // ============================================================

  static async fetchNotifications(): Promise<NotificationListResponse> {
    const res = await apiFetch('/api/notifications');
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to load notifications.'));
    return res.json();
  }

  static async markNotificationRead(id: string): Promise<{ success: boolean; id: string; isRead: boolean; readAt: string }> {
    const res = await apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH'
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to mark notification as read.'));
    return res.json();
  }

  static async markAllNotificationsRead(): Promise<{ success: boolean }> {
    const res = await apiFetch('/api/notifications/read-all', {
      method: 'POST'
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to mark all notifications as read.'));
    return res.json();
  }

  static async dismissWelcomeBanner(): Promise<{ success: boolean; welcomeShownAt: string }> {
    const res = await apiFetch('/api/notifications/welcome-seen', {
      method: 'POST'
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to update welcome preference.'));
    return res.json();
  }

  static async sendAdminAnnouncement(payload: {
    title: string;
    message: string;
    targetRole: string;
    sendEmail: boolean;
  }): Promise<{
    success: boolean;
    id: string;
    targetRole: string;
    emailSentCount: number;
    emailFailedCount: number;
  }> {
    const res = await apiFetch('/api/admin/announcements', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Unable to publish announcement.'));
    return res.json();
  }

  // ============================================================
  // PROFILE MANAGEMENT APIs
  // ============================================================

  static async fetchProfile(): Promise<UserProfileData> {
    const res = await apiFetch('/api/profile');
    if (!res.ok) throw await buildApiError(res, 'Unable to load profile.');
    return res.json();
  }

  static async updateProfile(payload: Partial<UserProfileData>): Promise<UserProfileData> {
    const res = await apiFetch('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to save profile.');
    return res.json();
  }

  static async uploadProfileAvatar(payload: {
    fileName: string;
    mimeType: string;
    dataBase64: string;
  }): Promise<{ success: boolean; avatarUrl: string; mimeType: string; sizeBytes: number }> {
    const res = await apiFetch('/api/profile/avatar', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to upload profile picture.');
    return res.json();
  }

  static async removeProfileAvatar(): Promise<{ success: boolean; avatarUrl: null }> {
    const res = await apiFetch('/api/profile/avatar', { method: 'DELETE' });
    if (!res.ok) throw await buildApiError(res, 'Unable to remove profile picture.');
    return res.json();
  }

  static async fetchAvatarBlob(avatarUrl: string): Promise<Blob> {
    const res = await apiFetch(avatarUrl, { cache: 'no-store' });
    if (!res.ok) throw await buildApiError(res, 'Unable to load profile picture.');
    return res.blob();
  }

  static async fetchAdminUserProfile(userId: string): Promise<UserProfileData> {
    const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/profile`);
    if (!res.ok) throw await buildApiError(res, 'Unable to load user profile.');
    return res.json();
  }

  static async updateAdminUserProfile(userId: string, payload: Partial<UserProfileData>): Promise<UserProfileData> {
    const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/profile`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to update user profile.');
    return res.json();
  }

  // ============================================================
  // DOCUMENTS & GOOGLE DRIVE / SHEETS APIs
  // ============================================================

  static async fetchDocuments(): Promise<StoredDocumentRecord[]> {
    const res = await apiFetch('/api/documents');
    if (!res.ok) throw await buildApiError(res, 'Unable to load documents.');
    return res.json();
  }

  static async uploadDocument(
    payload: {
      title: string;
      category: string;
      authorizationId?: string | null;
      documentRequestId?: string | null;
      fileName: string;
      mimeType: string;
      dataBase64: string;
      useGoogleDrive?: boolean;
    },
    googleAccessToken?: string | null
  ): Promise<StoredDocumentRecord> {
    const headers: Record<string, string> = {};
    if (googleAccessToken) headers['X-Google-Access-Token'] = googleAccessToken;
    const res = await apiFetch('/api/documents', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to upload document.');
    return res.json();
  }

  static async fetchDocumentBlob(
    id: string,
    options?: { download?: boolean; googleAccessToken?: string | null }
  ): Promise<Blob> {
    const headers: Record<string, string> = {};
    if (options?.googleAccessToken) headers['X-Google-Access-Token'] = options.googleAccessToken;
    const q = options?.download ? '?download=1' : '';
    const res = await apiFetch(`/api/documents/${encodeURIComponent(id)}/content${q}`, { headers });
    if (!res.ok) throw await buildApiError(res, 'Unable to access document file.');
    return res.blob();
  }

  static async deleteDocument(
    id: string,
    googleAccessToken?: string | null
  ): Promise<{ success: boolean; driveDeleted: boolean; warning?: string | null }> {
    const headers: Record<string, string> = {};
    if (googleAccessToken) headers['X-Google-Access-Token'] = googleAccessToken;
    const res = await apiFetch(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to delete document.');
    return res.json();
  }

  static async fetchGoogleIntegrationStatus(): Promise<GoogleWorkspaceStatusResponse> {
    const res = await apiFetch('/api/integrations/google/status');
    if (!res.ok) throw await buildApiError(res, 'Unable to load Google integration status.');
    return res.json();
  }

  static async connectGoogleDrive(
    googleAccessToken: string,
    connectedEmail?: string
  ): Promise<{ success: boolean; drive: GoogleIntegrationStatus }> {
    const res = await apiFetch('/api/integrations/google/drive/connect', {
      method: 'POST',
      headers: { 'X-Google-Access-Token': googleAccessToken },
      body: JSON.stringify({ connectedEmail })
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to connect Google Drive.');
    return res.json();
  }

  static async disconnectGoogleDrive(): Promise<void> {
    const res = await apiFetch('/api/integrations/google/drive', { method: 'DELETE' });
    if (!res.ok) throw await buildApiError(res, 'Unable to disconnect Google Drive.');
  }

  static async exportToGoogleSheets(
    googleAccessToken: string,
    payload: {
      dateFrom?: string | null;
      dateTo?: string | null;
      createNew?: boolean;
      autoSyncEnabled?: boolean;
      connectedEmail?: string;
    }
  ): Promise<{ success: boolean; syncResult: SheetsSyncResult; sheets: GoogleIntegrationStatus }> {
    const res = await apiFetch('/api/integrations/google/sheets/export', {
      method: 'POST',
      headers: { 'X-Google-Access-Token': googleAccessToken },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to export to Google Sheets.');
    return res.json();
  }

  static async updateGoogleSheetsConfig(payload: {
    autoSyncEnabled?: boolean;
    dateFrom?: string | null;
    dateTo?: string | null;
  }): Promise<{ success: boolean; sheets: GoogleIntegrationStatus }> {
    const res = await apiFetch('/api/integrations/google/sheets/config', {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to update Google Sheets settings.');
    return res.json();
  }

  static async disconnectGoogleSheets(): Promise<void> {
    const res = await apiFetch('/api/integrations/google/sheets', { method: 'DELETE' });
    if (!res.ok) throw await buildApiError(res, 'Unable to disconnect Google Sheets.');
  }

  static async fetchGoogleSheetsInfo(): Promise<{ sheets: GoogleIntegrationStatus | null }> {
    const res = await apiFetch('/api/integrations/google/sheets');
    if (!res.ok) throw await buildApiError(res, 'Unable to load Google Sheets details.');
    return res.json();
  }

  static async createGoogleSheetsTracker(
    googleAccessToken: string,
    payload: {
      dateFrom?: string | null;
      dateTo?: string | null;
      replace?: boolean;
      autoSyncEnabled?: boolean;
      connectedEmail?: string;
    } = {}
  ): Promise<{ success: boolean; syncResult: SheetsSyncResult; sheets: GoogleIntegrationStatus }> {
    const res = await apiFetch('/api/integrations/google/sheets/create', {
      method: 'POST',
      headers: { 'X-Google-Access-Token': googleAccessToken },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to create Google Sheets tracking spreadsheet.');
    return res.json();
  }

  static async downloadExcelWorkbook(params?: {
    dateFrom?: string | null;
    dateTo?: string | null;
  }): Promise<{ blob: Blob; fileName: string }> {
    const qs = new URLSearchParams();
    if (params?.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params?.dateTo) qs.set('dateTo', params.dateTo);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiFetch(`/api/integrations/excel/export${suffix}`);
    if (!res.ok) throw await buildApiError(res, 'Unable to generate Excel (.xlsx) workbook.');
    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="?([^";]+)"?/i);
    const fileName = match?.[1] || `authflow-prior-authorizations-${new Date().toISOString().slice(0, 10)}.xlsx`;
    const blob = await res.blob();
    return { blob, fileName };
  }

  static async fetchDocumentAuditLogs(): Promise<DocumentAuditLogEntry[]> {
    const res = await apiFetch('/api/admin/documents/audit');
    if (!res.ok) throw await buildApiError(res, 'Unable to load document audit logs.');
    return res.json();
  }

  // ============================================================
  // USER PREFERENCES, THEME & EMAIL NOTIFICATIONS (V7)
  // ============================================================

  static async fetchPreferences(): Promise<UserPreferences> {
    const res = await apiFetch('/api/preferences');
    if (!res.ok) throw await buildApiError(res, 'Unable to load preferences.');
    return res.json();
  }

  static async updatePreferences(
    patch: Partial<Omit<UserPreferences, 'userId' | 'updatedAt'>>
  ): Promise<UserPreferences> {
    const res = await apiFetch('/api/preferences', {
      method: 'PUT',
      body: JSON.stringify(patch)
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to save preferences.');
    return res.json();
  }

  // ============================================================
  // ADDITIONAL DOCUMENT REQUESTS (MODULE 12)
  // ============================================================

  static async createDocumentRequest(
    authorizationId: string,
    payload: {
      documentName: string;
      category: string;
      reason: string;
      instructions?: string;
      dueDate?: string | null;
      assignedUserId?: string | null;
      assignedEmail?: string | null;
    }
  ): Promise<DocumentRequestRecord> {
    const res = await apiFetch(`/api/authorizations/${encodeURIComponent(authorizationId)}/document-requests`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to create document request.');
    return res.json();
  }

  static async fetchDocumentRequests(params?: {
    authorizationId?: string;
    status?: 'PENDING' | 'FULFILLED' | 'CANCELLED';
  }): Promise<DocumentRequestRecord[]> {
    const qs = new URLSearchParams();
    if (params?.authorizationId) qs.set('authorizationId', params.authorizationId);
    if (params?.status) qs.set('status', params.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiFetch(`/api/document-requests${suffix}`);
    if (!res.ok) throw await buildApiError(res, 'Unable to load document requests.');
    return res.json();
  }

  static async cancelDocumentRequest(id: string): Promise<DocumentRequestRecord> {
    const res = await apiFetch(`/api/document-requests/${encodeURIComponent(id)}/cancel`, {
      method: 'PATCH'
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to cancel document request.');
    return res.json();
  }

  // ============================================================
  // ADMIN EMAIL NOTIFICATION MANAGEMENT (MODULE 13)
  // ============================================================

  static async fetchEmailNotificationLogs(params?: {
    status?: string;
    eventType?: string;
  }): Promise<EmailNotificationListResponse> {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.eventType && params.eventType !== 'ALL') qs.set('eventType', params.eventType);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiFetch(`/api/admin/email-notifications${suffix}`);
    if (!res.ok) throw await buildApiError(res, 'Unable to load email notification logs.');
    return res.json();
  }

  static async retryEmailNotification(
    id: string
  ): Promise<{ logId: string; status: string; sent: boolean; error?: string }> {
    const res = await apiFetch(`/api/admin/email-notifications/${encodeURIComponent(id)}/retry`, {
      method: 'POST'
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to retry email notification.');
    return res.json();
  }

  static async processEmailRetries(): Promise<{ checked: number; sent: number; failed: number }> {
    const res = await apiFetch('/api/admin/email-notifications/process-retries', {
      method: 'POST'
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to process pending email retries.');
    return res.json();
  }

  // ============================================================
  // CONTACT SUPPORT TICKETS (MODULE 16)
  // ============================================================

  static async submitSupportTicket(payload: {
    fullName: string;
    email: string;
    subject: string;
    category: string;
    message: string;
    authorizationRef?: string;
    website?: string;
  }): Promise<SupportTicketCreateResponse> {
    const res = await apiFetch('/api/support-tickets', {
      method: 'POST',
      body: JSON.stringify(payload)
    }, false);
    if (!res.ok) throw await buildApiError(res, 'Unable to submit support request.');
    return res.json();
  }

  static async fetchSupportTickets(): Promise<SupportTicketRecord[]> {
    const res = await apiFetch('/api/support-tickets');
    if (!res.ok) throw await buildApiError(res, 'Unable to load support requests.');
    return res.json();
  }

  static async updateSupportTicketStatus(
    id: string,
    status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED'
  ): Promise<SupportTicketRecord> {
    const res = await apiFetch(`/api/support-tickets/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    if (!res.ok) throw await buildApiError(res, 'Unable to update support ticket status.');
    return res.json();
  }
}
