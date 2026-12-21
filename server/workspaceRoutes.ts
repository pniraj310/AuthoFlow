import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { toDbBool, normalizeEmail, isPrimaryAdminEmail, type DbAdapter } from './db.ts';
import {
  decodeBase64Payload,
  validatePdfBuffer,
  validateImageBuffer,
  savePrivateFile,
  readPrivateFile,
  deletePrivateFile,
  scanFileForMalware,
  sanitizeFileName
} from './fileSecurity.ts';
import {
  findOrCreateAuthFlowFolder,
  uploadPdfToDrive,
  downloadDriveFile,
  deleteDriveFile,
  createTrackingSpreadsheet,
  syncAuthorizationsToSpreadsheet,
  buildAuthorizationsExcelBuffer,
  getDriveFolderUrl,
  TRACKING_SPREADSHEET_TITLE,
  GoogleWorkspaceError,
  type AuthorizationSheetRowInput
} from './googleWorkspace.ts';

import { dispatchTrackedEmail, type DeliverEmailFn } from './notificationService.ts';
import {
  buildDocumentUploadConfirmationEmailTemplate,
  buildReviewerDocumentUploadedEmailTemplate
} from './emailTemplates.ts';

export interface WorkspaceRouteContext {
  db: DbAdapter;
  jwtSecret: string;
  authenticateToken: (req: any, res: Response, next: NextFunction) => any;
  requireRole: (...roles: string[]) => (req: any, res: Response, next: NextFunction) => any;
  hydrateUser: (db: DbAdapter, row: Record<string, any>) => Promise<any>;
  writeAuditLog: (db: DbAdapter, params: any) => Promise<void>;
  getClientIp: (req: Request) => string;
  parseCookies: (cookieHeader?: string) => Record<string, string>;
  refreshCookieName: string;
  sha256Hex: (val: string) => string;
  deliverEmail: DeliverEmailFn;
  createNotificationRecord: (db: DbAdapter, params: any) => Promise<boolean>;
  getFrontendBaseUrl: (req: Request) => Promise<string>;
}

const ALLOWED_DOCUMENT_CATEGORIES = new Set([
  'PRESCRIPTION',
  'DIAGNOSIS_REPORT',
  'LAB_REPORT',
  'IMAGING_REPORT',
  'INSURANCE_CARD',
  'DOCTOR_REFERRAL',
  'CLINICAL_JUSTIFICATION',
  'OTHER_SUPPORTING_DOCUMENT'
]);

function getGoogleTokenFromRequest(req: Request): string {
  const header = req.headers['x-google-access-token'];
  if (typeof header === 'string') return header.trim();
  if (Array.isArray(header) && header[0]) return String(header[0]).trim();
  return '';
}

function cleanOptionalText(raw: unknown, maxLen = 255): string | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function extractAvatarStorageKey(avatarUrl?: string | null): string | null {
  if (!avatarUrl || typeof avatarUrl !== 'string') return null;
  if (!avatarUrl.startsWith('/api/profile/avatar/')) return null;
  return null;
}

async function writeDocumentAudit(
  db: DbAdapter,
  params: {
    documentId?: string | null;
    actorUserId: string;
    actorName?: string | null;
    actorRole?: string | null;
    action: string;
    storageProvider?: string | null;
    details?: string | null;
    ipAddress?: string | null;
  }
): Promise<void> {
  await db.execute(
    `INSERT INTO document_audit_logs (
      id, document_id, actor_user_id, actor_name, actor_role, action, storage_provider, details, ip_address, timestamp
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      params.documentId || null,
      params.actorUserId,
      params.actorName || null,
      params.actorRole || null,
      params.action,
      params.storageProvider || null,
      params.details || null,
      params.ipAddress || null,
      new Date().toISOString()
    ]
  );
}

async function buildFullProfile(db: DbAdapter, userRow: Record<string, any>) {
  const profileRow = await db.queryOne<Record<string, any>>(
    'SELECT * FROM user_profiles WHERE user_id = ?',
    [userRow.id]
  );

  return {
    id: userRow.id,
    username: userRow.username,
    email: userRow.email,
    firstName: userRow.first_name,
    lastName: userRow.last_name,
    fullName: `${userRow.first_name} ${userRow.last_name}`.trim(),
    role: userRow.role,
    status: userRow.status,
    phoneNumber: userRow.phone_number || '',
    dateOfBirth: userRow.date_of_birth || '',
    organization: userRow.organization || '',
    avatarUrl: userRow.avatar_url || null,
    insuranceProvider: userRow.insurance_provider || '',
    insurancePolicyNumber: userRow.insurance_policy_number || '',
    mrn: userRow.mrn || '',
    emailVerified: Boolean(userRow.email_verified),
    googleLinked: Boolean(userRow.google_subject_id),
    address: profileRow?.address || '',
    bio: profileRow?.bio || '',
    emergencyContact: profileRow?.emergency_contact || '',
    specialization: profileRow?.specialization || '',
    department: profileRow?.department || '',
    qualification: profileRow?.qualification || '',
    licenseNumber: profileRow?.license_number || '',
    hospitalContactName: profileRow?.hospital_contact_name || '',
    hospitalContactPhone: profileRow?.hospital_contact_phone || '',
    hospitalContactEmail: profileRow?.hospital_contact_email || '',
    adminTitle: profileRow?.admin_title || '',
    adminDepartment: profileRow?.admin_department || '',
    pendingEmailChange: profileRow?.pending_email_change || null,
    createdAt: userRow.created_at,
    updatedAt: profileRow?.updated_at || userRow.updated_at
  };
}

async function upsertProfileFields(
  db: DbAdapter,
  targetUser: Record<string, any>,
  body: Record<string, any>,
  options?: { allowEmailRequest?: boolean }
) {
  const now = new Date().toISOString();

  // Split fullName if supplied, else use firstName/lastName
  let firstName = String(targetUser.first_name || '').trim();
  let lastName = String(targetUser.last_name || '').trim();

  if (typeof body.fullName === 'string' && body.fullName.trim()) {
    const parts = body.fullName.trim().split(/\s+/);
    firstName = parts[0].slice(0, 80);
    lastName = parts.slice(1).join(' ').slice(0, 80) || lastName || '-';
  } else {
    if (typeof body.firstName === 'string' && body.firstName.trim()) {
      firstName = body.firstName.trim().slice(0, 80);
    }
    if (typeof body.lastName === 'string' && body.lastName.trim()) {
      lastName = body.lastName.trim().slice(0, 80);
    }
  }

  const phoneNumber =
    body.phoneNumber !== undefined ? cleanOptionalText(body.phoneNumber, 40) : targetUser.phone_number;
  const dateOfBirth =
    body.dateOfBirth !== undefined ? cleanOptionalText(body.dateOfBirth, 32) : targetUser.date_of_birth;
  const organization =
    body.organization !== undefined ? cleanOptionalText(body.organization, 160) : targetUser.organization;
  const insuranceProvider =
    body.insuranceProvider !== undefined
      ? cleanOptionalText(body.insuranceProvider, 160)
      : targetUser.insurance_provider;
  const insurancePolicyNumber =
    body.insurancePolicyNumber !== undefined
      ? cleanOptionalText(body.insurancePolicyNumber, 100)
      : targetUser.insurance_policy_number;

  // Strictly never update `role`, `status`, `email`, `is_active`, or `token_version` via profile update
  await db.execute(
    `UPDATE users
     SET first_name = ?, last_name = ?, phone_number = ?, date_of_birth = ?,
         organization = ?, insurance_provider = ?, insurance_policy_number = ?, updated_at = ?
     WHERE id = ?`,
    [
      firstName,
      lastName,
      phoneNumber,
      dateOfBirth,
      organization,
      insuranceProvider,
      insurancePolicyNumber,
      now,
      targetUser.id
    ]
  );

  const existingProfile = await db.queryOne<Record<string, any>>(
    'SELECT * FROM user_profiles WHERE user_id = ?',
    [targetUser.id]
  );

  let pendingEmailChange: string | null = existingProfile?.pending_email_change || null;
  let emailChangeRequiresVerification = false;

  if (options?.allowEmailRequest && typeof body.email === 'string' && body.email.trim()) {
    const requestedEmail = normalizeEmail(body.email);
    if (requestedEmail !== normalizeEmail(targetUser.email)) {
      if (!isValidEmailFormat(requestedEmail)) {
        throw new Error('INVALID_EMAIL');
      }
      pendingEmailChange = requestedEmail;
      emailChangeRequiresVerification = true;
    }
  }

  const nextProfile = {
    address: body.address !== undefined ? cleanOptionalText(body.address, 400) : existingProfile?.address || null,
    bio: body.bio !== undefined ? cleanOptionalText(body.bio, 800) : existingProfile?.bio || null,
    emergency_contact:
      body.emergencyContact !== undefined
        ? cleanOptionalText(body.emergencyContact, 200)
        : existingProfile?.emergency_contact || null,
    specialization:
      body.specialization !== undefined
        ? cleanOptionalText(body.specialization, 160)
        : existingProfile?.specialization || null,
    department:
      body.department !== undefined
        ? cleanOptionalText(body.department, 160)
        : existingProfile?.department || null,
    qualification:
      body.qualification !== undefined
        ? cleanOptionalText(body.qualification, 200)
        : existingProfile?.qualification || null,
    license_number:
      body.licenseNumber !== undefined
        ? cleanOptionalText(body.licenseNumber, 100)
        : existingProfile?.license_number || null,
    hospital_contact_name:
      body.hospitalContactName !== undefined
        ? cleanOptionalText(body.hospitalContactName, 160)
        : existingProfile?.hospital_contact_name || null,
    hospital_contact_phone:
      body.hospitalContactPhone !== undefined
        ? cleanOptionalText(body.hospitalContactPhone, 40)
        : existingProfile?.hospital_contact_phone || null,
    hospital_contact_email:
      body.hospitalContactEmail !== undefined
        ? cleanOptionalText(body.hospitalContactEmail, 160)
        : existingProfile?.hospital_contact_email || null,
    admin_title:
      body.adminTitle !== undefined
        ? cleanOptionalText(body.adminTitle, 160)
        : existingProfile?.admin_title || null,
    admin_department:
      body.adminDepartment !== undefined
        ? cleanOptionalText(body.adminDepartment, 160)
        : existingProfile?.admin_department || null,
    pending_email_change: pendingEmailChange
  };

  if (existingProfile) {
    await db.execute(
      `UPDATE user_profiles
       SET address = ?, bio = ?, emergency_contact = ?, specialization = ?, department = ?,
           qualification = ?, license_number = ?, hospital_contact_name = ?, hospital_contact_phone = ?,
           hospital_contact_email = ?, admin_title = ?, admin_department = ?, pending_email_change = ?, updated_at = ?
       WHERE user_id = ?`,
      [
        nextProfile.address,
        nextProfile.bio,
        nextProfile.emergency_contact,
        nextProfile.specialization,
        nextProfile.department,
        nextProfile.qualification,
        nextProfile.license_number,
        nextProfile.hospital_contact_name,
        nextProfile.hospital_contact_phone,
        nextProfile.hospital_contact_email,
        nextProfile.admin_title,
        nextProfile.admin_department,
        nextProfile.pending_email_change,
        now,
        targetUser.id
      ]
    );
  } else {
    await db.execute(
      `INSERT INTO user_profiles (
        user_id, address, bio, emergency_contact, specialization, department, qualification, license_number,
        hospital_contact_name, hospital_contact_phone, hospital_contact_email, admin_title, admin_department,
        pending_email_change, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        targetUser.id,
        nextProfile.address,
        nextProfile.bio,
        nextProfile.emergency_contact,
        nextProfile.specialization,
        nextProfile.department,
        nextProfile.qualification,
        nextProfile.license_number,
        nextProfile.hospital_contact_name,
        nextProfile.hospital_contact_phone,
        nextProfile.hospital_contact_email,
        nextProfile.admin_title,
        nextProfile.admin_department,
        nextProfile.pending_email_change,
        now
      ]
    );
  }

  const updatedUserRow = await db.queryOne<Record<string, any>>('SELECT * FROM users WHERE id = ?', [targetUser.id]);
  const profile = await buildFullProfile(db, updatedUserRow!);
  return { profile, emailChangeRequiresVerification };
}

function formatDocumentRow(row: Record<string, any>) {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    ownerName: row.owner_name || undefined,
    authorizationId: row.authorization_id || null,
    paNumber: row.pa_number || null,
    title: row.title,
    category: row.category,
    originalFileName: row.original_file_name,
    mimeType: row.mime_type,
    fileSizeBytes: Number(row.file_size_bytes || 0),
    sha256Hash: row.sha256_hash || null,
    storageProvider: row.storage_provider,
    driveFileId: row.drive_file_id || null,
    driveFolderId: row.drive_folder_id || null,
    scanStatus: row.scan_status || 'CLEAN_HEADER_VERIFIED',
    uploadedByUserId: row.uploaded_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function formatIntegrationRow(row: Record<string, any> | null) {
  if (!row) return null;
  const folderId = row.drive_folder_id || null;
  const sheetId = row.spreadsheet_id || null;
  return {
    provider: row.provider,
    connected: true,
    connectedEmail: row.connected_email || null,
    scopes: row.scopes ? String(row.scopes).split(' ').filter(Boolean) : [],
    driveFolderId: folderId,
    driveFolderName: row.drive_folder_name || null,
    driveFolderUrl: getDriveFolderUrl(folderId),
    spreadsheetId: sheetId,
    spreadsheetName: sheetId ? TRACKING_SPREADSHEET_TITLE : null,
    spreadsheetUrl: row.spreadsheet_url || (sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}/edit` : null),
    autoSyncEnabled: Boolean(row.auto_sync_enabled),
    filterDateFrom: row.filter_date_from || null,
    filterDateTo: row.filter_date_to || null,
    lastSyncAt: row.last_sync_at || null,
    lastSyncStatus: row.last_sync_status || null,
    lastSyncSummary: row.last_sync_summary || null,
    connectedAt: row.connected_at,
    updatedAt: row.updated_at
  };
}

async function canAccessDocument(db: DbAdapter, user: any, doc: Record<string, any>): Promise<boolean> {
  if (user.role === 'ADMIN') return true;
  if (doc.owner_user_id === user.id || doc.uploaded_by_user_id === user.id) return true;

  if (doc.authorization_id) {
    const authRow = await db.queryOne<{
      patient_user_id: string | null;
      patient_email: string | null;
      doctor_user_id: string | null;
      data_json: string;
    }>(
      'SELECT patient_user_id, patient_email, doctor_user_id, data_json FROM authorizations WHERE id = ?',
      [doc.authorization_id]
    );
    if (authRow) {
      if (user.role === 'INSURANCE_REVIEWER' || user.role === 'HOSPITAL_STAFF') return true;
      if (user.role === 'DOCTOR' && authRow.doctor_user_id === user.id) return true;
      if (user.role === 'PATIENT') {
        const parsed = JSON.parse(authRow.data_json || '{}');
        if (
          authRow.patient_user_id === user.id ||
          (authRow.patient_email && normalizeEmail(authRow.patient_email) === normalizeEmail(user.email)) ||
          (user.mrn && parsed.patientMrn === user.mrn)
        ) {
          return true;
        }
      }
    }
  }

  return false;
}

export async function loadFilteredAuthorizationsForSheets(
  db: DbAdapter,
  dateFrom?: string | null,
  dateTo?: string | null
): Promise<AuthorizationSheetRowInput[]> {
  const rows = await db.queryAll<{
    pa_number: string;
    status: string;
    data_json: string;
    created_at: string;
    updated_at: string;
  }>('SELECT pa_number, status, data_json, created_at, updated_at FROM authorizations ORDER BY pa_number ASC');

  const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00.000Z`).getTime() : null;
  const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999Z`).getTime() : null;

  const result: AuthorizationSheetRowInput[] = [];
  for (const r of rows) {
    let data: Record<string, any> = {};
    try {
      data = JSON.parse(r.data_json || '{}');
    } catch {
      data = {};
    }
    const reqDateRaw = data.requestedDate || r.created_at;
    const reqMs = reqDateRaw ? new Date(reqDateRaw).getTime() : NaN;
    if (fromMs !== null && !Number.isNaN(fromMs) && !Number.isNaN(reqMs) && reqMs < fromMs) {
      continue;
    }
    if (toMs !== null && !Number.isNaN(toMs) && !Number.isNaN(reqMs) && reqMs > toMs) {
      continue;
    }
    result.push({
      paNumber: data.paNumber || r.pa_number,
      patientMrn: data.patientMrn || null,
      patientName: data.patientName || null,
      hospitalName: data.hospitalName || null,
      doctorName: data.doctorName || null,
      requestedDate: reqDateRaw,
      status: data.status || r.status,
      updatedAt: r.updated_at || reqDateRaw
    });
  }
  return result;
}

export async function tryAutoSyncSheetsIfEnabled(
  db: DbAdapter,
  googleAccessToken?: string
): Promise<{ synced: boolean; status?: string }> {
  if (!googleAccessToken) return { synced: false };
  try {
    const sheetsRow = await db.queryOne<Record<string, any>>(
      "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
    );
    if (!sheetsRow || !sheetsRow.auto_sync_enabled || !sheetsRow.spreadsheet_id) {
      return { synced: false };
    }
    const records = await loadFilteredAuthorizationsForSheets(
      db,
      sheetsRow.filter_date_from,
      sheetsRow.filter_date_to
    );
    const result = await syncAuthorizationsToSpreadsheet({
      accessToken: googleAccessToken,
      spreadsheetId: sheetsRow.spreadsheet_id,
      records
    });
    const now = new Date().toISOString();
    await db.execute(
      `UPDATE google_integrations
       SET last_sync_at = ?, last_sync_status = 'SUCCESS', last_sync_summary = ?, updated_at = ?
       WHERE id = ?`,
      [
        now,
        `Auto-synced ${result.totalRowsExported} rows (${result.createdCount} added, ${result.updatedCount} updated)`,
        now,
        sheetsRow.id
      ]
    );
    return { synced: true, status: 'SUCCESS' };
  } catch (err: any) {
    const now = new Date().toISOString();
    try {
      await db.execute(
        `UPDATE google_integrations
         SET last_sync_status = 'PENDING_RECONNECT', last_sync_summary = ?, updated_at = ?
         WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'`,
        [err instanceof GoogleWorkspaceError ? err.message : 'Auto-sync deferred until Google Sheets is reconnected.', now]
      );
    } catch {
      // ignore metadata update error
    }
    return { synced: false, status: 'ERROR' };
  }
}

export function registerWorkspaceRoutes(app: Express, ctx: WorkspaceRouteContext): void {
  const {
    db,
    jwtSecret,
    authenticateToken,
    requireRole,
    writeAuditLog,
    getClientIp,
    parseCookies,
    refreshCookieName,
    sha256Hex,
    deliverEmail,
    createNotificationRecord,
    getFrontendBaseUrl
  } = ctx;
  const largeJson = express.json({ limit: '16mb' });

  // ============================================================
  // MODULE 1: USER PROFILE MANAGEMENT
  // ============================================================

  app.get('/api/profile', authenticateToken, async (req: any, res: Response) => {
    try {
      const userRow = await db.queryOne<Record<string, any>>(
        'SELECT * FROM users WHERE id = ? AND deleted_at IS NULL',
        [req.authUser.id]
      );
      if (!userRow) {
        return res.status(404).json({ error: 'Not Found', message: 'Account not found.' });
      }
      return res.json(await buildFullProfile(db, userRow));
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to load user profile.' });
    }
  });

  app.put('/api/profile', authenticateToken, async (req: any, res: Response) => {
    try {
      const actor = req.authUser;
      const body = req.body || {};

      // Explicitly detect and block self-role/privilege escalation attempts
      if (
        body.role !== undefined &&
        String(body.role).trim().toUpperCase() !== String(actor.role).trim().toUpperCase()
      ) {
        await writeAuditLog(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          targetUserId: actor.id,
          action: 'ROLE_ESCALATION_BLOCKED',
          entityType: 'USER',
          entityId: actor.id,
          details: `Blocked attempt to self-assign role '${String(body.role).slice(0, 40)}' via profile update`,
          ipAddress: getClientIp(req)
        });
        return res.status(403).json({
          error: 'Forbidden',
          message: 'You cannot change your own role or permissions.'
        });
      }

      const targetUser = await db.queryOne<Record<string, any>>(
        'SELECT * FROM users WHERE id = ? AND deleted_at IS NULL',
        [actor.id]
      );
      if (!targetUser) {
        return res.status(404).json({ error: 'Not Found', message: 'Account not found.' });
      }

      const { profile, emailChangeRequiresVerification } = await upsertProfileFields(db, targetUser, body, {
        allowEmailRequest: true
      });

      await writeAuditLog(db, {
        userId: actor.id,
        actorName: `${profile.firstName} ${profile.lastName}`,
        actorRole: actor.role,
        targetUserId: actor.id,
        action: 'PROFILE_UPDATED',
        entityType: 'USER',
        entityId: actor.id,
        details: emailChangeRequiresVerification
          ? 'Updated profile details and recorded email change request pending verification'
          : 'Updated personal and role-specific profile details',
        ipAddress: getClientIp(req)
      });

      return res.json({
        ...profile,
        emailChangeRequiresVerification,
        message: emailChangeRequiresVerification
          ? 'Profile updated. Your requested email address has been saved as pending verification and will not change until verified.'
          : 'Profile updated successfully.'
      });
    } catch (err: any) {
      if (err?.message === 'INVALID_EMAIL') {
        return res.status(400).json({ error: 'Bad Request', message: 'Please provide a valid email address.' });
      }
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to update profile.' });
    }
  });

  app.post('/api/profile/avatar', largeJson, authenticateToken, async (req: any, res: Response) => {
    try {
      const actor = req.authUser;
      const { fileName, mimeType, dataBase64 } = req.body || {};
      if (!dataBase64 || !fileName) {
        return res.status(400).json({ error: 'Bad Request', message: 'Image file data and name are required.' });
      }

      let buffer: Buffer;
      try {
        buffer = decodeBase64Payload(String(dataBase64));
      } catch {
        return res.status(400).json({ error: 'Bad Request', message: 'Invalid image encoding.' });
      }

      const validation = validateImageBuffer(buffer, String(fileName), mimeType ? String(mimeType) : undefined);
      if (!validation.ok) {
        return res.status(400).json({ error: 'Bad Request', message: validation.message });
      }

      const now = new Date().toISOString();
      const encodedImage = buffer.toString('base64');

      // Store image bytes persistently inside the database so avatars survive restarts and ephemeral container filesystems
      await db.execute(
        `INSERT INTO user_avatars (user_id, mime_type, file_size_bytes, sha256_hash, data_base64, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET
           mime_type = excluded.mime_type,
           file_size_bytes = excluded.file_size_bytes,
           sha256_hash = excluded.sha256_hash,
           data_base64 = excluded.data_base64,
           updated_at = excluded.updated_at`,
        [actor.id, validation.mimeType, buffer.length, validation.sha256, encodedImage, now]
      );

      // Clean up any legacy local disk avatar file & setting
      const prevRow = await db.queryOne<{ value_json: string }>(
        'SELECT value_json FROM system_settings WHERE setting_key = ?',
        [`avatar_key:${actor.id}`]
      );
      if (prevRow) {
        try {
          const parsed = JSON.parse(prevRow.value_json);
          if (parsed?.storageKey) deletePrivateFile('avatars', parsed.storageKey);
        } catch {
          // ignore
        }
        await db.execute('DELETE FROM system_settings WHERE setting_key = ?', [`avatar_key:${actor.id}`]);
      }

      const avatarUrl = `/api/profile/avatar/${actor.id}?v=${Date.now()}`;
      await db.execute('UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?', [avatarUrl, now, actor.id]);

      await writeAuditLog(db, {
        userId: actor.id,
        actorName: `${actor.firstName} ${actor.lastName}`,
        actorRole: actor.role,
        targetUserId: actor.id,
        action: 'PROFILE_AVATAR_UPDATED',
        entityType: 'USER',
        entityId: actor.id,
        details: `Uploaded profile picture (${validation.mimeType}, ${buffer.length} bytes, persistent DB store)`,
        ipAddress: getClientIp(req)
      });

      return res.json({ success: true, avatarUrl, mimeType: validation.mimeType, sizeBytes: buffer.length });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to upload profile picture.' });
    }
  });

  app.delete('/api/profile/avatar', authenticateToken, async (req: any, res: Response) => {
    try {
      const actor = req.authUser;
      await db.execute('DELETE FROM user_avatars WHERE user_id = ?', [actor.id]);

      const prevRow = await db.queryOne<{ value_json: string }>(
        'SELECT value_json FROM system_settings WHERE setting_key = ?',
        [`avatar_key:${actor.id}`]
      );
      if (prevRow) {
        try {
          const parsed = JSON.parse(prevRow.value_json);
          if (parsed?.storageKey) deletePrivateFile('avatars', parsed.storageKey);
        } catch {
          // ignore
        }
        await db.execute('DELETE FROM system_settings WHERE setting_key = ?', [`avatar_key:${actor.id}`]);
      }

      await db.execute('UPDATE users SET avatar_url = NULL, updated_at = ? WHERE id = ?', [
        new Date().toISOString(),
        actor.id
      ]);

      await writeAuditLog(db, {
        userId: actor.id,
        actorName: `${actor.firstName} ${actor.lastName}`,
        actorRole: actor.role,
        targetUserId: actor.id,
        action: 'PROFILE_AVATAR_REMOVED',
        entityType: 'USER',
        entityId: actor.id,
        details: 'Removed profile picture',
        ipAddress: getClientIp(req)
      });

      return res.json({ success: true, avatarUrl: null });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to remove profile picture.' });
    }
  });

  // Serves avatar image bytes safely to authenticated sessions with strict access control & ETag caching
  app.get('/api/profile/avatar/:userId', async (req: Request, res: Response) => {
    try {
      let viewerId: string | null = null;
      let viewerRole: string | null = null;

      const authHeader = req.headers.authorization;
      const bearer = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      if (bearer) {
        try {
          const decoded = jwt.verify(bearer, jwtSecret) as { sub?: string; role?: string };
          viewerId = decoded.sub || null;
          viewerRole = decoded.role || null;
        } catch {
          viewerId = null;
          viewerRole = null;
        }
      }
      if (!viewerId) {
        const cookies = parseCookies(req.headers.cookie);
        const rawRefresh = cookies[refreshCookieName];
        if (rawRefresh) {
          const tokenRow = await db.queryOne<{ user_id: string; revoked_at: string | null; expires_at: string }>(
            'SELECT user_id, revoked_at, expires_at FROM refresh_tokens WHERE token_hash = ?',
            [sha256Hex(rawRefresh)]
          );
          if (tokenRow && !tokenRow.revoked_at && new Date(tokenRow.expires_at).getTime() > Date.now()) {
            const u = await db.queryOne<{ id: string; role: string }>(
              'SELECT id, role FROM users WHERE id = ? AND deleted_at IS NULL',
              [tokenRow.user_id]
            );
            if (u) {
              viewerId = u.id;
              viewerRole = u.role;
            }
          }
        }
      }
      if (!viewerId) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Authentication required to view profile picture.' });
      }

      const targetUserId = String(req.params.userId || '').trim();
      const canView =
        viewerId === targetUserId ||
        ['ADMIN', 'DOCTOR', 'HOSPITAL_STAFF', 'INSURANCE_REVIEWER'].includes(String(viewerRole || '').toUpperCase());
      if (!canView) {
        return res.status(403).json({ error: 'Forbidden', message: 'You do not have permission to view this profile picture.' });
      }

      // Primary: persistent DB storage (user_avatars)
      const avatarRow = await db.queryOne<{
        mime_type: string;
        sha256_hash: string;
        data_base64: string;
      }>(
        'SELECT mime_type, sha256_hash, data_base64 FROM user_avatars WHERE user_id = ?',
        [targetUserId]
      );

      let imgBuffer: Buffer | null = null;
      let contentType = 'image/png';
      let etag: string | null = null;

      if (avatarRow?.data_base64) {
        imgBuffer = Buffer.from(avatarRow.data_base64, 'base64');
        contentType = avatarRow.mime_type || 'image/png';
        etag = `"${avatarRow.sha256_hash}"`;
      } else {
        // Legacy fallback: local disk file referenced in system_settings
        const metaRow = await db.queryOne<{ value_json: string }>(
          'SELECT value_json FROM system_settings WHERE setting_key = ?',
          [`avatar_key:${targetUserId}`]
        );
        if (metaRow) {
          const meta = JSON.parse(metaRow.value_json);
          const legacyData = readPrivateFile('avatars', meta.storageKey);
          if (legacyData) {
            imgBuffer = legacyData;
            contentType = meta.mimeType || 'image/png';
            etag = `"${sha256Hex(legacyData.toString('base64'))}"`;
          }
        }
      }

      if (!imgBuffer) {
        return res.status(404).json({ error: 'Not Found', message: 'Profile picture not found.' });
      }

      if (etag && req.headers['if-none-match'] === etag) {
        return res.status(304).end();
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(imgBuffer.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-cache, must-revalidate');
      if (etag) res.setHeader('ETag', etag);
      return res.send(imgBuffer);
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to retrieve profile picture.' });
    }
  });

  // Admin management of other users' extended profiles
  app.get('/api/admin/users/:id/profile', authenticateToken, requireRole('ADMIN'), async (req: Request, res: Response) => {
    const target = await db.queryOne<Record<string, any>>(
      'SELECT * FROM users WHERE id = ? AND deleted_at IS NULL',
      [req.params.id]
    );
    if (!target) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found.' });
    }
    return res.json(await buildFullProfile(db, target));
  });

  app.put('/api/admin/users/:id/profile', authenticateToken, requireRole('ADMIN'), async (req: any, res: Response) => {
    try {
      const actor = req.authUser;
      const target = await db.queryOne<Record<string, any>>(
        'SELECT * FROM users WHERE id = ? AND deleted_at IS NULL',
        [req.params.id]
      );
      if (!target) {
        return res.status(404).json({ error: 'Not Found', message: 'User not found.' });
      }

      if (isPrimaryAdminEmail(target.email) && req.body?.role && String(req.body.role).toUpperCase() !== 'ADMIN') {
        return res.status(409).json({
          error: 'Conflict',
          message: 'The primary administrator account role cannot be modified.'
        });
      }

      const { profile } = await upsertProfileFields(db, target, req.body || {}, { allowEmailRequest: false });

      await writeAuditLog(db, {
        userId: actor.id,
        actorName: `${actor.firstName} ${actor.lastName}`,
        actorRole: actor.role,
        targetUserId: target.id,
        action: 'ADMIN_USER_PROFILE_UPDATED',
        entityType: 'USER',
        entityId: target.id,
        details: `Administrator updated extended profile for ${target.email}`,
        ipAddress: getClientIp(req)
      });

      return res.json(profile);
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to update user profile.' });
    }
  });

  // ============================================================
  // MODULE 2 & 4: DOCUMENTS & GOOGLE DRIVE INTEGRATION
  // ============================================================

  app.get('/api/documents', authenticateToken, async (req: any, res: Response) => {
    try {
      const user = req.authUser;
      const rows = await db.queryAll<Record<string, any>>(
        `SELECT d.*, u.first_name || ' ' || u.last_name AS owner_name
         FROM user_documents d
         LEFT JOIN users u ON u.id = d.owner_user_id
         ORDER BY d.created_at DESC`
      );

      const visible: any[] = [];
      for (const row of rows) {
        if (await canAccessDocument(db, user, row)) {
          visible.push(formatDocumentRow(row));
        }
      }

      return res.json(visible);
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to load documents.' });
    }
  });

  app.post('/api/documents', largeJson, authenticateToken, async (req: any, res: Response) => {
    try {
      const user = req.authUser;
      const { title, category, authorizationId, documentRequestId, fileName, mimeType, dataBase64, useGoogleDrive } = req.body || {};

      const cleanTitle = cleanOptionalText(title, 200);
      if (!cleanTitle) {
        return res.status(400).json({ error: 'Bad Request', message: 'Document title is required.' });
      }
      const cleanCategory = String(category || 'OTHER_SUPPORTING_DOCUMENT').trim().toUpperCase();
      if (!ALLOWED_DOCUMENT_CATEGORIES.has(cleanCategory)) {
        return res.status(400).json({ error: 'Bad Request', message: 'Invalid document category.' });
      }
      if (!fileName || !dataBase64) {
        return res.status(400).json({ error: 'Bad Request', message: 'PDF file name and content are required.' });
      }

      let buffer: Buffer;
      try {
        buffer = decodeBase64Payload(String(dataBase64));
      } catch {
        return res.status(400).json({ error: 'Bad Request', message: 'Invalid base64 document payload.' });
      }

      const validation = validatePdfBuffer(buffer, String(fileName), mimeType ? String(mimeType) : undefined);
      if (!validation.ok) {
        return res.status(400).json({ error: 'Bad Request', message: validation.message });
      }

      const scanResult = await scanFileForMalware(buffer, validation.mimeType);
      if (!scanResult.clean) {
        await writeDocumentAudit(db, {
          actorUserId: user.id,
          actorName: `${user.firstName} ${user.lastName}`,
          actorRole: user.role,
          action: 'UPLOAD_BLOCKED_SECURITY',
          details: `Blocked PDF "${validation.safeFileName}" (${scanResult.engine})`,
          ipAddress: getClientIp(req)
        });
        return res.status(400).json({
          error: 'Bad Request',
          message: 'PDF document was blocked because it contains unsupported active scripting or launch actions.'
        });
      }

      let linkedAuthId: string | null = null;
      let linkedPaNumber: string | null = null;
      if (authorizationId && String(authorizationId).trim()) {
        const authRow = await db.queryOne<{
          id: string;
          pa_number: string;
          patient_user_id: string | null;
          patient_email: string | null;
          data_json: string;
        }>(
          'SELECT id, pa_number, patient_user_id, patient_email, data_json FROM authorizations WHERE id = ? OR pa_number = ?',
          [String(authorizationId).trim(), String(authorizationId).trim()]
        );
        if (!authRow) {
          return res.status(404).json({ error: 'Not Found', message: 'Selected authorization request was not found.' });
        }
        if (user.role === 'PATIENT') {
          const parsed = JSON.parse(authRow.data_json || '{}');
          const ownsAuth =
            authRow.patient_user_id === user.id ||
            (authRow.patient_email && normalizeEmail(authRow.patient_email) === normalizeEmail(user.email)) ||
            (user.mrn && parsed.patientMrn === user.mrn);
          if (!ownsAuth) {
            return res.status(403).json({
              error: 'Forbidden',
              message: 'You can only attach documents to your own authorization requests.'
            });
          }
        }
        linkedAuthId = authRow.id;
        linkedPaNumber = authRow.pa_number;
      }

      const googleToken = getGoogleTokenFromRequest(req);
      let storageProvider: 'GOOGLE_DRIVE' | 'LOCAL_PRIVATE' = 'LOCAL_PRIVATE';
      let driveFileId: string | null = null;
      let driveFolderId: string | null = null;
      let localStorageKey: string | null = null;

      if (useGoogleDrive !== false && googleToken) {
        const folder = await findOrCreateAuthFlowFolder(googleToken);
        const uploaded = await uploadPdfToDrive({
          accessToken: googleToken,
          folderId: folder.id,
          fileName: validation.safeFileName,
          buffer
        });
        storageProvider = 'GOOGLE_DRIVE';
        driveFileId = uploaded.id;
        driveFolderId = folder.id;

        // Keep Drive metadata fresh for this user
        const nowDrive = new Date().toISOString();
        await db.execute(
          `INSERT INTO google_integrations (
            id, provider, scope_key, owner_user_id, connected_email, scopes,
            drive_folder_id, drive_folder_name, last_sync_at, last_sync_status, connected_at, updated_at
          ) VALUES (?, 'GOOGLE_DRIVE', ?, ?, ?, 'https://www.googleapis.com/auth/drive.file', ?, ?, ?, 'CONNECTED', ?, ?)
          ON CONFLICT (provider, scope_key) DO UPDATE SET
            drive_folder_id = excluded.drive_folder_id,
            drive_folder_name = excluded.drive_folder_name,
            last_sync_at = excluded.last_sync_at,
            last_sync_status = excluded.last_sync_status,
            updated_at = excluded.updated_at`,
          [
            crypto.randomUUID(),
            user.id,
            user.id,
            user.email,
            folder.id,
            folder.name,
            nowDrive,
            nowDrive,
            nowDrive
          ]
        );
      } else if (useGoogleDrive === true && !googleToken) {
        return res.status(401).json({
          error: 'Unauthorized',
          code: 'GOOGLE_TOKEN_MISSING',
          message: 'Please connect Google Drive first to upload directly to your Drive folder.'
        });
      } else {
        localStorageKey = savePrivateFile('documents', 'pdf', buffer);
      }

      const docId = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO user_documents (
          id, owner_user_id, authorization_id, pa_number, title, category,
          original_file_name, mime_type, file_size_bytes, sha256_hash,
          storage_provider, drive_file_id, drive_folder_id, local_storage_key,
          scan_status, uploaded_by_user_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          docId,
          user.id,
          linkedAuthId,
          linkedPaNumber,
          cleanTitle,
          cleanCategory,
          validation.safeFileName,
          validation.mimeType,
          buffer.length,
          validation.sha256,
          storageProvider,
          driveFileId,
          driveFolderId,
          localStorageKey,
          scanResult.status,
          user.id,
          now,
          now
        ]
      );

      await writeDocumentAudit(db, {
        documentId: docId,
        actorUserId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        action: 'DOCUMENT_UPLOADED',
        storageProvider,
        details: `Uploaded "${cleanTitle}" (${validation.safeFileName}, ${buffer.length} bytes)${linkedPaNumber ? ` linked to ${linkedPaNumber}` : ''}`,
        ipAddress: getClientIp(req)
      });

      await writeAuditLog(db, {
        userId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        action: 'DOCUMENT_UPLOADED',
        entityType: 'DOCUMENT',
        entityId: docId,
        details: `Uploaded PDF document "${cleanTitle}" to ${storageProvider}`,
        ipAddress: getClientIp(req)
      });

      // Fulfill linked Additional Document Request if provided (and notify requester + confirm to uploader)
      let fulfilledReq: Record<string, any> | null = null;
      if (documentRequestId && String(documentRequestId).trim()) {
        const reqRow = await db.queryOne<Record<string, any>>(
          'SELECT * FROM document_requests WHERE id = ?',
          [String(documentRequestId).trim()]
        );
        if (reqRow) {
          const userEmail = normalizeEmail(user.email);
          const canFulfill =
            ['ADMIN', 'INSURANCE_REVIEWER', 'HOSPITAL_STAFF', 'DOCTOR'].includes(user.role) ||
            reqRow.assigned_user_id === user.id ||
            (reqRow.assigned_email && normalizeEmail(reqRow.assigned_email) === userEmail);
          if (canFulfill) {
            await db.execute(
              `UPDATE document_requests
               SET status = 'FULFILLED', fulfilled_document_id = ?, fulfilled_at = ?, updated_at = ?
               WHERE id = ?`,
              [docId, now, now, reqRow.id]
            );
            if (!linkedAuthId && reqRow.authorization_id) {
              linkedAuthId = reqRow.authorization_id;
              linkedPaNumber = reqRow.pa_number;
              await db.execute(
                'UPDATE user_documents SET authorization_id = ?, pa_number = ? WHERE id = ?',
                [linkedAuthId, linkedPaNumber, docId]
              );
            }
            fulfilledReq = reqRow;

            await writeAuditLog(db, {
              userId: user.id,
              actorName: `${user.firstName} ${user.lastName}`,
              actorRole: user.role,
              targetUserId: reqRow.requested_by_user_id,
              action: 'DOCUMENT_REQUEST_FULFILLED',
              entityType: 'DOCUMENT_REQUEST',
              entityId: reqRow.id,
              details: `Fulfilled "${reqRow.document_name}" for ${reqRow.pa_number} with document "${cleanTitle}"`,
              ipAddress: getClientIp(req)
            });
          }
        }
      }

      // Send uploader confirmation + requester notification emails safely (never block upload)
      const baseUrl = await getFrontendBaseUrl(req);
      const uploaderName = `${user.firstName} ${user.lastName}`.trim();
      const uploadConfirmTpl = buildDocumentUploadConfirmationEmailTemplate({
        recipientName: user.firstName,
        documentTitle: cleanTitle,
        paNumber: linkedPaNumber,
        appBaseUrl: baseUrl
      });
      await dispatchTrackedEmail(db, deliverEmail, {
        dedupeKey: `docupload:confirm:${docId}`,
        userId: user.id,
        recipientEmail: user.email,
        recipientName: uploaderName,
        eventType: 'DOCUMENT_UPLOAD_CONFIRMATION',
        subject: uploadConfirmTpl.subject,
        text: uploadConfirmTpl.text,
        html: uploadConfirmTpl.html,
        referenceEntityType: 'DOCUMENT',
        referenceEntityId: docId
      });

      if (fulfilledReq && fulfilledReq.requested_by_user_id && fulfilledReq.requested_by_user_id !== user.id) {
        const requester = await db.queryOne<{ id: string; email: string; first_name: string; last_name: string; role: string }>(
          'SELECT id, email, first_name, last_name, role FROM users WHERE id = ? AND deleted_at IS NULL',
          [fulfilledReq.requested_by_user_id]
        );
        if (requester) {
          await createNotificationRecord(db, {
            targetRole: requester.role,
            targetUserId: requester.id,
            title: `Document Uploaded: ${fulfilledReq.pa_number}`,
            message: `${uploaderName} uploaded "${cleanTitle}" for your request "${fulfilledReq.document_name}".`,
            type: 'STATUS_UPDATE',
            category: 'DOCUMENT_UPLOADED',
            referencePaNumber: fulfilledReq.pa_number,
            dedupeKey: `docupload:req:${fulfilledReq.id}:${docId}`
          });

          const revTpl = buildReviewerDocumentUploadedEmailTemplate({
            recipientName: requester.first_name,
            uploaderName,
            documentTitle: cleanTitle,
            requestedDocumentName: fulfilledReq.document_name,
            paNumber: fulfilledReq.pa_number,
            appBaseUrl: baseUrl
          });
          await dispatchTrackedEmail(db, deliverEmail, {
            dedupeKey: `docupload:reviewer:${fulfilledReq.id}:${docId}`,
            userId: requester.id,
            recipientEmail: requester.email,
            recipientName: `${requester.first_name} ${requester.last_name}`.trim(),
            eventType: 'REVIEWER_DOCUMENT_UPLOADED',
            subject: revTpl.subject,
            text: revTpl.text,
            html: revTpl.html,
            referenceEntityType: 'DOCUMENT_REQUEST',
            referenceEntityId: fulfilledReq.id
          });
        }
      }

      const created = await db.queryOne<Record<string, any>>(
        `SELECT d.*, u.first_name || ' ' || u.last_name AS owner_name
         FROM user_documents d LEFT JOIN users u ON u.id = d.owner_user_id WHERE d.id = ?`,
        [docId]
      );

      return res.status(201).json(formatDocumentRow(created!));
    } catch (err: any) {
      if (err instanceof GoogleWorkspaceError) {
        return res.status(err.status === 401 ? 401 : err.status >= 400 && err.status < 500 ? err.status : 502).json({
          error: 'Google Workspace Error',
          code: err.code,
          message: err.message
        });
      }
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to upload document.' });
    }
  });

  app.get('/api/documents/:id/content', authenticateToken, async (req: any, res: Response) => {
    try {
      const user = req.authUser;
      const doc = await db.queryOne<Record<string, any>>('SELECT * FROM user_documents WHERE id = ?', [req.params.id]);
      if (!doc) {
        return res.status(404).json({ error: 'Not Found', message: 'Document not found.' });
      }

      const allowed = await canAccessDocument(db, user, doc);
      if (!allowed) {
        await writeDocumentAudit(db, {
          documentId: doc.id,
          actorUserId: user.id,
          actorName: `${user.firstName} ${user.lastName}`,
          actorRole: user.role,
          action: 'ACCESS_DENIED',
          storageProvider: doc.storage_provider,
          details: 'Blocked unauthorized document access attempt',
          ipAddress: getClientIp(req)
        });
        return res.status(403).json({
          error: 'Forbidden',
          message: 'You do not have permission to access this document.'
        });
      }

      const isDownload = req.query.download === '1' || req.query.download === 'true';
      let fileBuffer: Buffer | null = null;

      if (doc.storage_provider === 'GOOGLE_DRIVE' && doc.drive_file_id) {
        const googleToken = getGoogleTokenFromRequest(req);
        if (!googleToken) {
          return res.status(401).json({
            error: 'Unauthorized',
            code: 'GOOGLE_TOKEN_MISSING',
            message: 'Please connect Google Drive to preview or download this Drive document.'
          });
        }
        fileBuffer = await downloadDriveFile(googleToken, doc.drive_file_id);
      } else if (doc.local_storage_key) {
        fileBuffer = readPrivateFile('documents', doc.local_storage_key);
      }

      if (!fileBuffer) {
        return res.status(404).json({ error: 'Not Found', message: 'Document file content is unavailable.' });
      }

      await writeDocumentAudit(db, {
        documentId: doc.id,
        actorUserId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        action: isDownload ? 'DOCUMENT_DOWNLOADED' : 'DOCUMENT_PREVIEWED',
        storageProvider: doc.storage_provider,
        details: `${isDownload ? 'Downloaded' : 'Previewed'} "${doc.title}"`,
        ipAddress: getClientIp(req)
      });

      const safeName = sanitizeFileName(doc.original_file_name, 'document.pdf');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${safeName.replace(/"/g, '')}"`
      );
      return res.send(fileBuffer);
    } catch (err: any) {
      if (err instanceof GoogleWorkspaceError) {
        return res.status(err.status === 401 ? 401 : 502).json({
          error: 'Google Workspace Error',
          code: err.code,
          message: err.message
        });
      }
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to retrieve document content.' });
    }
  });

  app.delete('/api/documents/:id', authenticateToken, async (req: any, res: Response) => {
    try {
      const user = req.authUser;
      const doc = await db.queryOne<Record<string, any>>('SELECT * FROM user_documents WHERE id = ?', [req.params.id]);
      if (!doc) {
        return res.status(404).json({ error: 'Not Found', message: 'Document not found.' });
      }

      if (user.role !== 'ADMIN' && doc.owner_user_id !== user.id) {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'Only the document owner or an administrator can delete this document.'
        });
      }

      let driveDeleted = false;
      let driveWarning: string | null = null;
      if (doc.storage_provider === 'GOOGLE_DRIVE' && doc.drive_file_id) {
        const googleToken = getGoogleTokenFromRequest(req);
        if (googleToken) {
          try {
            await deleteDriveFile(googleToken, doc.drive_file_id);
            driveDeleted = true;
          } catch (err: any) {
            driveWarning = err instanceof GoogleWorkspaceError ? err.message : 'Unable to delete copy from Google Drive.';
          }
        } else {
          driveWarning = 'Removed from AuthFlow AI. Reconnect Google Drive if you also want to delete the file in Drive.';
        }
      }

      if (doc.local_storage_key) {
        deletePrivateFile('documents', doc.local_storage_key);
      }

      await db.execute('DELETE FROM user_documents WHERE id = ?', [doc.id]);

      await writeDocumentAudit(db, {
        documentId: doc.id,
        actorUserId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        action: 'DOCUMENT_DELETED',
        storageProvider: doc.storage_provider,
        details: `Deleted "${doc.title}"${driveDeleted ? ' (Drive file deleted)' : ''}`,
        ipAddress: getClientIp(req)
      });

      return res.json({ success: true, driveDeleted, warning: driveWarning });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to delete document.' });
    }
  });

  // ============================================================
  // MODULE 3 & 6: GOOGLE DRIVE / SHEETS INTEGRATION ROUTES
  // ============================================================

  app.get('/api/integrations/google/status', authenticateToken, async (req: any, res: Response) => {
    try {
      const user = req.authUser;
      const driveRow = await db.queryOne<Record<string, any>>(
        "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_DRIVE' AND scope_key = ?",
        [user.id]
      );
      const sheetsRow =
        user.role === 'ADMIN'
          ? await db.queryOne<Record<string, any>>(
              "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
            )
          : null;

      return res.json({
        drive: formatIntegrationRow(driveRow),
        sheets: formatIntegrationRow(sheetsRow)
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to load Google integration status.' });
    }
  });

  app.post('/api/integrations/google/drive/connect', authenticateToken, async (req: any, res: Response) => {
    try {
      const user = req.authUser;
      const googleToken = getGoogleTokenFromRequest(req);
      if (!googleToken) {
        return res.status(401).json({
          error: 'Unauthorized',
          code: 'GOOGLE_TOKEN_MISSING',
          message: 'Google Drive authorization token is required.'
        });
      }

      const folder = await findOrCreateAuthFlowFolder(googleToken);
      const connectedEmail = cleanOptionalText(req.body?.connectedEmail, 255) || user.email;
      const now = new Date().toISOString();

      await db.execute(
        `INSERT INTO google_integrations (
          id, provider, scope_key, owner_user_id, connected_email, scopes,
          drive_folder_id, drive_folder_name, last_sync_at, last_sync_status, last_sync_summary, connected_at, updated_at
        ) VALUES (?, 'GOOGLE_DRIVE', ?, ?, ?, 'https://www.googleapis.com/auth/drive.file', ?, ?, ?, 'CONNECTED', ?, ?, ?)
        ON CONFLICT (provider, scope_key) DO UPDATE SET
          connected_email = excluded.connected_email,
          drive_folder_id = excluded.drive_folder_id,
          drive_folder_name = excluded.drive_folder_name,
          last_sync_at = excluded.last_sync_at,
          last_sync_status = excluded.last_sync_status,
          last_sync_summary = excluded.last_sync_summary,
          updated_at = excluded.updated_at`,
        [
          crypto.randomUUID(),
          user.id,
          user.id,
          connectedEmail,
          folder.id,
          folder.name,
          now,
          `Ready to upload PDFs to "${folder.name}"`,
          now,
          now
        ]
      );

      await writeAuditLog(db, {
        userId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        action: 'GOOGLE_DRIVE_CONNECTED',
        entityType: 'INTEGRATION',
        entityId: folder.id,
        details: `Connected private Google Drive folder "${folder.name}"`,
        ipAddress: getClientIp(req)
      });

      const saved = await db.queryOne<Record<string, any>>(
        "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_DRIVE' AND scope_key = ?",
        [user.id]
      );
      return res.json({ success: true, drive: formatIntegrationRow(saved) });
    } catch (err: any) {
      if (err instanceof GoogleWorkspaceError) {
        return res.status(err.status === 401 ? 401 : err.status >= 400 && err.status < 500 ? err.status : 502).json({
          error: 'Google Workspace Error',
          code: err.code,
          message: err.message
        });
      }
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to connect Google Drive.' });
    }
  });

  app.delete('/api/integrations/google/drive', authenticateToken, async (req: any, res: Response) => {
    try {
      const user = req.authUser;
      await db.execute(
        "DELETE FROM google_integrations WHERE provider = 'GOOGLE_DRIVE' AND scope_key = ?",
        [user.id]
      );
      await writeAuditLog(db, {
        userId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        action: 'GOOGLE_DRIVE_DISCONNECTED',
        entityType: 'INTEGRATION',
        details: 'Disconnected Google Drive integration metadata (existing Drive files remain private in user Drive)',
        ipAddress: getClientIp(req)
      });
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to disconnect Google Drive.' });
    }
  });

  app.post(
    '/api/integrations/google/sheets/export',
    authenticateToken,
    requireRole('ADMIN'),
    async (req: any, res: Response) => {
      try {
        const actor = req.authUser;
        const googleToken = getGoogleTokenFromRequest(req);
        if (!googleToken) {
          return res.status(401).json({
            error: 'Unauthorized',
            code: 'GOOGLE_TOKEN_MISSING',
            message: 'Please connect Google Sheets first to export authorization tracking data.'
          });
        }

        const dateFrom = cleanOptionalText(req.body?.dateFrom, 32);
        const dateTo = cleanOptionalText(req.body?.dateTo, 32);
        const createNew = Boolean(req.body?.createNew);
        const connectedEmail = cleanOptionalText(req.body?.connectedEmail, 255) || actor.email;

        const existingSheets = await db.queryOne<Record<string, any>>(
          "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );

        let spreadsheetId = !createNew && existingSheets?.spreadsheet_id ? String(existingSheets.spreadsheet_id) : '';
        let spreadsheetUrl = !createNew && existingSheets?.spreadsheet_url ? String(existingSheets.spreadsheet_url) : '';

        if (!spreadsheetId) {
          const created = await createTrackingSpreadsheet(googleToken);
          spreadsheetId = created.spreadsheetId;
          spreadsheetUrl = created.spreadsheetUrl;
        }

        const records = await loadFilteredAuthorizationsForSheets(db, dateFrom, dateTo);
        const syncResult = await syncAuthorizationsToSpreadsheet({
          accessToken: googleToken,
          spreadsheetId,
          records
        });

        const autoSyncEnabled =
          req.body?.autoSyncEnabled !== undefined
            ? Boolean(req.body.autoSyncEnabled)
            : Boolean(existingSheets?.auto_sync_enabled);
        const now = new Date().toISOString();
        const summary = `Exported ${syncResult.totalRowsExported} rows (${syncResult.createdCount} added, ${syncResult.updatedCount} updated; Pending: ${syncResult.pendingCount}, Approved: ${syncResult.approvedCount}, Rejected: ${syncResult.rejectedCount})`;

        await db.execute(
          `INSERT INTO google_integrations (
            id, provider, scope_key, owner_user_id, connected_email, scopes,
            spreadsheet_id, spreadsheet_url, auto_sync_enabled, filter_date_from, filter_date_to,
            last_sync_at, last_sync_status, last_sync_summary, connected_at, updated_at
          ) VALUES (?, 'GOOGLE_SHEETS', 'GLOBAL', ?, ?, 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file', ?, ?, ?, ?, ?, ?, 'SUCCESS', ?, ?, ?)
          ON CONFLICT (provider, scope_key) DO UPDATE SET
            owner_user_id = excluded.owner_user_id,
            connected_email = excluded.connected_email,
            spreadsheet_id = excluded.spreadsheet_id,
            spreadsheet_url = excluded.spreadsheet_url,
            auto_sync_enabled = excluded.auto_sync_enabled,
            filter_date_from = excluded.filter_date_from,
            filter_date_to = excluded.filter_date_to,
            last_sync_at = excluded.last_sync_at,
            last_sync_status = excluded.last_sync_status,
            last_sync_summary = excluded.last_sync_summary,
            updated_at = excluded.updated_at`,
          [
            crypto.randomUUID(),
            actor.id,
            connectedEmail,
            spreadsheetId,
            spreadsheetUrl || syncResult.spreadsheetUrl,
            toDbBool(db, autoSyncEnabled),
            dateFrom,
            dateTo,
            now,
            summary,
            now,
            now
          ]
        );

        await writeAuditLog(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          action: 'GOOGLE_SHEETS_EXPORTED',
          entityType: 'INTEGRATION',
          entityId: spreadsheetId,
          details: summary,
          ipAddress: getClientIp(req)
        });

        const saved = await db.queryOne<Record<string, any>>(
          "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );

        return res.json({
          success: true,
          syncResult,
          sheets: formatIntegrationRow(saved)
        });
      } catch (err: any) {
        if (err instanceof GoogleWorkspaceError) {
          return res.status(err.status === 401 ? 401 : err.status >= 400 && err.status < 500 ? err.status : 502).json({
            error: 'Google Workspace Error',
            code: err.code,
            message: err.message
          });
        }
        return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to export to Google Sheets.' });
      }
    }
  );

  app.patch(
    '/api/integrations/google/sheets/config',
    authenticateToken,
    requireRole('ADMIN'),
    async (req: any, res: Response) => {
      try {
        const actor = req.authUser;
        const existing = await db.queryOne<Record<string, any>>(
          "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );
        if (!existing) {
          return res.status(404).json({
            error: 'Not Found',
            message: 'Export to Google Sheets once to initialize tracker settings.'
          });
        }

        const autoSyncEnabled =
          req.body?.autoSyncEnabled !== undefined
            ? Boolean(req.body.autoSyncEnabled)
            : Boolean(existing.auto_sync_enabled);
        const filterDateFrom =
          req.body?.dateFrom !== undefined ? cleanOptionalText(req.body.dateFrom, 32) : existing.filter_date_from;
        const filterDateTo =
          req.body?.dateTo !== undefined ? cleanOptionalText(req.body.dateTo, 32) : existing.filter_date_to;
        const now = new Date().toISOString();

        await db.execute(
          `UPDATE google_integrations
           SET auto_sync_enabled = ?, filter_date_from = ?, filter_date_to = ?, updated_at = ?
           WHERE id = ?`,
          [toDbBool(db, autoSyncEnabled), filterDateFrom, filterDateTo, now, existing.id]
        );

        await writeAuditLog(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          action: 'GOOGLE_SHEETS_CONFIG_UPDATED',
          entityType: 'INTEGRATION',
          entityId: existing.spreadsheet_id,
          details: `Updated Sheets auto-sync=${autoSyncEnabled}`,
          ipAddress: getClientIp(req)
        });

        const updated = await db.queryOne<Record<string, any>>(
          'SELECT * FROM google_integrations WHERE id = ?',
          [existing.id]
        );
        return res.json({ success: true, sheets: formatIntegrationRow(updated) });
      } catch {
        return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to update Sheets settings.' });
      }
    }
  );

  app.delete(
    '/api/integrations/google/sheets',
    authenticateToken,
    requireRole('ADMIN'),
    async (req: any, res: Response) => {
      try {
        const actor = req.authUser;
        await db.execute(
          "DELETE FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );
        await writeAuditLog(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          action: 'GOOGLE_SHEETS_DISCONNECTED',
          entityType: 'INTEGRATION',
          details: 'Disconnected Google Sheets tracker metadata (existing sheet remains intact in Google Drive)',
          ipAddress: getClientIp(req)
        });
        return res.json({ success: true });
      } catch {
        return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to disconnect Google Sheets.' });
      }
    }
  );

  app.get(
    '/api/integrations/google/sheets',
    authenticateToken,
    requireRole('ADMIN'),
    async (_req: Request, res: Response) => {
      try {
        const sheetsRow = await db.queryOne<Record<string, any>>(
          "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );
        return res.json({ sheets: formatIntegrationRow(sheetsRow) });
      } catch {
        return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to load Google Sheets metadata.' });
      }
    }
  );

  app.post(
    '/api/integrations/google/sheets/create',
    authenticateToken,
    requireRole('ADMIN'),
    async (req: any, res: Response) => {
      try {
        const actor = req.authUser;
        const googleToken = getGoogleTokenFromRequest(req);
        if (!googleToken) {
          return res.status(401).json({
            error: 'Unauthorized',
            code: 'GOOGLE_TOKEN_MISSING',
            message: 'Please connect Google Sheets first to create the authorization tracking spreadsheet.'
          });
        }

        const existing = await db.queryOne<Record<string, any>>(
          "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );
        const replace = Boolean(req.body?.replace);
        if (existing?.spreadsheet_id && !replace) {
          return res.status(409).json({
            error: 'Conflict',
            code: 'SPREADSHEET_ALREADY_EXISTS',
            message: 'An authorization tracking spreadsheet is already registered. Use Sync Now to update it.',
            sheets: formatIntegrationRow(existing)
          });
        }

        const created = await createTrackingSpreadsheet(googleToken);
        const records = await loadFilteredAuthorizationsForSheets(
          db,
          cleanOptionalText(req.body?.dateFrom, 32),
          cleanOptionalText(req.body?.dateTo, 32)
        );
        const syncResult = await syncAuthorizationsToSpreadsheet({
          accessToken: googleToken,
          spreadsheetId: created.spreadsheetId,
          records
        });

        const connectedEmail = cleanOptionalText(req.body?.connectedEmail, 255) || actor.email;
        const now = new Date().toISOString();
        const summary = `Created "${created.spreadsheetTitle}" and synced ${syncResult.totalRowsExported} rows (Pending: ${syncResult.pendingCount}, Approved: ${syncResult.approvedCount}, Rejected: ${syncResult.rejectedCount})`;

        await db.execute(
          `INSERT INTO google_integrations (
            id, provider, scope_key, owner_user_id, connected_email, scopes,
            spreadsheet_id, spreadsheet_url, auto_sync_enabled, filter_date_from, filter_date_to,
            last_sync_at, last_sync_status, last_sync_summary, connected_at, updated_at
          ) VALUES (?, 'GOOGLE_SHEETS', 'GLOBAL', ?, ?, 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file', ?, ?, ?, ?, ?, ?, 'SUCCESS', ?, ?, ?)
          ON CONFLICT (provider, scope_key) DO UPDATE SET
            owner_user_id = excluded.owner_user_id,
            connected_email = excluded.connected_email,
            spreadsheet_id = excluded.spreadsheet_id,
            spreadsheet_url = excluded.spreadsheet_url,
            last_sync_at = excluded.last_sync_at,
            last_sync_status = excluded.last_sync_status,
            last_sync_summary = excluded.last_sync_summary,
            updated_at = excluded.updated_at`,
          [
            crypto.randomUUID(),
            actor.id,
            connectedEmail,
            created.spreadsheetId,
            created.spreadsheetUrl,
            toDbBool(db, Boolean(existing?.auto_sync_enabled)),
            cleanOptionalText(req.body?.dateFrom, 32),
            cleanOptionalText(req.body?.dateTo, 32),
            now,
            summary,
            now,
            now
          ]
        );

        await writeAuditLog(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          action: 'GOOGLE_SHEETS_CREATED',
          entityType: 'INTEGRATION',
          entityId: created.spreadsheetId,
          details: summary,
          ipAddress: getClientIp(req)
        });

        const saved = await db.queryOne<Record<string, any>>(
          "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );
        return res.status(201).json({
          success: true,
          spreadsheetTitle: created.spreadsheetTitle,
          syncResult,
          sheets: formatIntegrationRow(saved)
        });
      } catch (err: any) {
        if (err instanceof GoogleWorkspaceError) {
          return res.status(err.status === 401 ? 401 : err.status >= 400 && err.status < 500 ? err.status : 502).json({
            error: 'Google Workspace Error',
            code: err.code,
            message: err.message
          });
        }
        return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to create Google tracking spreadsheet.' });
      }
    }
  );

  app.get(
    '/api/integrations/excel/export',
    authenticateToken,
    requireRole('ADMIN'),
    async (req: any, res: Response) => {
      try {
        const actor = req.authUser;
        const dateFrom = cleanOptionalText(req.query?.dateFrom, 32);
        const dateTo = cleanOptionalText(req.query?.dateTo, 32);
        const records = await loadFilteredAuthorizationsForSheets(db, dateFrom, dateTo);
        const xlsxBuffer = await buildAuthorizationsExcelBuffer(records);

        const dateStamp = new Date().toISOString().slice(0, 10);
        const fileName = `authflow-prior-authorizations-${dateStamp}.xlsx`;

        await writeAuditLog(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          action: 'EXCEL_WORKBOOK_EXPORTED',
          entityType: 'REPORT',
          details: `Exported Excel workbook (${records.length} records)`,
          ipAddress: getClientIp(req)
        });

        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Length', String(xlsxBuffer.length));
        return res.send(xlsxBuffer);
      } catch {
        return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to generate Excel workbook.' });
      }
    }
  );

  app.get('/api/admin/documents/audit', authenticateToken, requireRole('ADMIN'), async (_req: Request, res: Response) => {
    try {
      const rows = await db.queryAll(
        'SELECT * FROM document_audit_logs ORDER BY timestamp DESC LIMIT 100'
      );
      return res.json(rows);
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to load document audit logs.' });
    }
  });
}
