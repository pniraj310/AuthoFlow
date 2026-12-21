import crypto from 'crypto';
import { toDbBool, normalizeEmail, type DbAdapter } from './db.ts';
import type { EmailSendResult } from './emailTemplates.ts';

export type EmailEventType =
  | 'WELCOME'
  | 'ADDITIONAL_DOCUMENT_REQUEST'
  | 'DOCUMENT_UPLOAD_CONFIRMATION'
  | 'REVIEWER_DOCUMENT_UPLOADED'
  | 'AUTHORIZATION_STATUS_UPDATE'
  | 'SECURITY_ALERT'
  | 'ANNOUNCEMENT';

export type EmailDeliveryStatus = 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface UserPreferencesRecord {
  userId: string;
  theme: ThemePreference;
  emailWelcome: boolean;
  emailDocRequests: boolean;
  emailDocUploads: boolean;
  emailStatusUpdates: boolean;
  emailAnnouncements: boolean;
  updatedAt: string | null;
}

const PREF_COLUMN_BY_EVENT: Partial<Record<EmailEventType, keyof UserPreferencesRecord>> = {
  WELCOME: 'emailWelcome',
  ADDITIONAL_DOCUMENT_REQUEST: 'emailDocRequests',
  DOCUMENT_UPLOAD_CONFIRMATION: 'emailDocUploads',
  REVIEWER_DOCUMENT_UPLOADED: 'emailDocUploads',
  AUTHORIZATION_STATUS_UPDATE: 'emailStatusUpdates',
  ANNOUNCEMENT: 'emailAnnouncements'
};

export function sanitizeTheme(raw: unknown): ThemePreference {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'light' || val === 'dark' || val === 'system') return val;
  return 'light';
}

export async function getUserPreferences(db: DbAdapter, userId: string): Promise<UserPreferencesRecord> {
  const row = await db.queryOne<Record<string, any>>(
    'SELECT * FROM user_preferences WHERE user_id = ?',
    [userId]
  );
  if (!row) {
    return {
      userId,
      theme: 'light',
      emailWelcome: true,
      emailDocRequests: true,
      emailDocUploads: true,
      emailStatusUpdates: true,
      emailAnnouncements: true,
      updatedAt: null
    };
  }
  return {
    userId,
    theme: sanitizeTheme(row.theme),
    emailWelcome: Boolean(row.email_welcome),
    emailDocRequests: Boolean(row.email_doc_requests),
    emailDocUploads: Boolean(row.email_doc_uploads),
    emailStatusUpdates: Boolean(row.email_status_updates),
    emailAnnouncements: Boolean(row.email_announcements),
    updatedAt: row.updated_at || null
  };
}

export async function saveUserPreferences(
  db: DbAdapter,
  userId: string,
  patch: Partial<Omit<UserPreferencesRecord, 'userId' | 'updatedAt'>>
): Promise<UserPreferencesRecord> {
  const current = await getUserPreferences(db, userId);
  const next: UserPreferencesRecord = {
    userId,
    theme: patch.theme !== undefined ? sanitizeTheme(patch.theme) : current.theme,
    emailWelcome: patch.emailWelcome !== undefined ? Boolean(patch.emailWelcome) : current.emailWelcome,
    emailDocRequests: patch.emailDocRequests !== undefined ? Boolean(patch.emailDocRequests) : current.emailDocRequests,
    emailDocUploads: patch.emailDocUploads !== undefined ? Boolean(patch.emailDocUploads) : current.emailDocUploads,
    emailStatusUpdates: patch.emailStatusUpdates !== undefined ? Boolean(patch.emailStatusUpdates) : current.emailStatusUpdates,
    emailAnnouncements: patch.emailAnnouncements !== undefined ? Boolean(patch.emailAnnouncements) : current.emailAnnouncements,
    updatedAt: new Date().toISOString()
  };

  await db.execute(
    `INSERT INTO user_preferences (
      user_id, theme, email_welcome, email_doc_requests, email_doc_uploads, email_status_updates, email_announcements, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id) DO UPDATE SET
      theme = excluded.theme,
      email_welcome = excluded.email_welcome,
      email_doc_requests = excluded.email_doc_requests,
      email_doc_uploads = excluded.email_doc_uploads,
      email_status_updates = excluded.email_status_updates,
      email_announcements = excluded.email_announcements,
      updated_at = excluded.updated_at`,
    [
      userId,
      next.theme,
      toDbBool(db, next.emailWelcome),
      toDbBool(db, next.emailDocRequests),
      toDbBool(db, next.emailDocUploads),
      toDbBool(db, next.emailStatusUpdates),
      toDbBool(db, next.emailAnnouncements),
      next.updatedAt
    ]
  );

  return next;
}

export type DeliverEmailFn = (params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}) => Promise<EmailSendResult>;

function sanitizeErrorSummary(raw?: string | null): string | null {
  if (!raw) return null;
  return String(raw).replace(/password|secret|token|bearer\s+\S+/gi, '[redacted]').slice(0, 300);
}

/**
 * Persists an email delivery record with optional idempotency dedupeKey,
 * respects user notification preferences, sends via existing SMTP service,
 * and never throws so upstream registration/clinical workflows never roll back.
 */
export async function dispatchTrackedEmail(
  db: DbAdapter,
  deliverEmail: DeliverEmailFn,
  params: {
    dedupeKey?: string | null;
    userId?: string | null;
    recipientEmail: string;
    recipientName?: string | null;
    eventType: EmailEventType;
    subject: string;
    text: string;
    html: string;
    referenceEntityType?: string | null;
    referenceEntityId?: string | null;
    respectPreferences?: boolean;
  }
): Promise<{ logId: string; status: EmailDeliveryStatus; sent: boolean; duplicate?: boolean }> {
  const email = normalizeEmail(params.recipientEmail);
  const now = new Date().toISOString();

  // Enforce idempotency when dedupeKey is provided (prevents duplicate welcome/event emails on refresh or replay)
  if (params.dedupeKey) {
    const existing = await db.queryOne<{ id: string; status: EmailDeliveryStatus }>(
      'SELECT id, status FROM email_notification_logs WHERE dedupe_key = ?',
      [params.dedupeKey]
    );
    if (existing) {
      return {
        logId: existing.id,
        status: existing.status,
        sent: existing.status === 'SENT',
        duplicate: true
      };
    }
  }

  const logId = crypto.randomUUID();
  let skippedByPref = false;
  if (params.respectPreferences !== false && params.userId) {
    const prefKey = PREF_COLUMN_BY_EVENT[params.eventType];
    if (prefKey) {
      const prefs = await getUserPreferences(db, params.userId);
      if (prefs[prefKey] === false) {
        skippedByPref = true;
      }
    }
  }

  try {
    await db.execute(
      `INSERT INTO email_notification_logs (
        id, dedupe_key, user_id, recipient_email, recipient_name, event_type, subject,
        body_text, body_html, reference_entity_type, reference_entity_id,
        status, attempts, max_attempts, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 3, ?, ?)`,
      [
        logId,
        params.dedupeKey || null,
        params.userId || null,
        email,
        params.recipientName || null,
        params.eventType,
        params.subject.slice(0, 250),
        params.text,
        params.html,
        params.referenceEntityType || null,
        params.referenceEntityId || null,
        skippedByPref ? 'SKIPPED' : 'PENDING',
        now,
        now
      ]
    );
  } catch {
    // Handle concurrent duplicate insert on unique dedupe_key
    if (params.dedupeKey) {
      const existing = await db.queryOne<{ id: string; status: EmailDeliveryStatus }>(
        'SELECT id, status FROM email_notification_logs WHERE dedupe_key = ?',
        [params.dedupeKey]
      );
      if (existing) {
        return {
          logId: existing.id,
          status: existing.status,
          sent: existing.status === 'SENT',
          duplicate: true
        };
      }
    }
    return { logId, status: 'FAILED', sent: false };
  }

  if (skippedByPref) {
    await db.execute(
      'UPDATE email_notification_logs SET last_error = ?, updated_at = ? WHERE id = ?',
      ['Skipped per user email notification preference', now, logId]
    );
    return { logId, status: 'SKIPPED', sent: false };
  }

  return attemptSendLoggedEmail(db, deliverEmail, logId);
}

export async function attemptSendLoggedEmail(
  db: DbAdapter,
  deliverEmail: DeliverEmailFn,
  logId: string
): Promise<{ logId: string; status: EmailDeliveryStatus; sent: boolean; error?: string }> {
  const row = await db.queryOne<Record<string, any>>(
    'SELECT * FROM email_notification_logs WHERE id = ?',
    [logId]
  );
  if (!row) {
    return { logId, status: 'FAILED', sent: false, error: 'Email log record not found.' };
  }
  if (row.status === 'SENT') {
    // Never resend an already-delivered email
    return { logId, status: 'SENT', sent: true };
  }

  const nextAttempts = Number(row.attempts || 0) + 1;
  const now = new Date().toISOString();

  try {
    const result = await deliverEmail({
      to: row.recipient_email,
      subject: row.subject,
      text: row.body_text || '',
      html: row.body_html || ''
    });

    if (result.sent) {
      await db.execute(
        `UPDATE email_notification_logs
         SET status = 'SENT', attempts = ?, message_id = ?, last_error = NULL,
             sent_at = ?, next_retry_at = NULL, updated_at = ?
         WHERE id = ?`,
        [nextAttempts, result.messageId || null, now, now, logId]
      );
      return { logId, status: 'SENT', sent: true };
    }

    const safeErr = sanitizeErrorSummary(result.error || result.code || 'SMTP_SEND_FAILED');
    const maxAttempts = Number(row.max_attempts || 3);
    const retryMs = nextAttempts < maxAttempts ? nextAttempts * 5 * 60 * 1000 : null;
    const nextRetryAt = retryMs ? new Date(Date.now() + retryMs).toISOString() : null;

    await db.execute(
      `UPDATE email_notification_logs
       SET status = 'FAILED', attempts = ?, last_error = ?, next_retry_at = ?, updated_at = ?
       WHERE id = ?`,
      [nextAttempts, safeErr, nextRetryAt, now, logId]
    );
    return { logId, status: 'FAILED', sent: false, error: safeErr || 'Delivery failed' };
  } catch (err: any) {
    const safeErr = sanitizeErrorSummary(err?.message || 'SMTP_SEND_FAILED');
    await db.execute(
      `UPDATE email_notification_logs
       SET status = 'FAILED', attempts = ?, last_error = ?, updated_at = ?
       WHERE id = ?`,
      [nextAttempts, safeErr, now, logId]
    );
    return { logId, status: 'FAILED', sent: false, error: safeErr || 'Delivery failed' };
  }
}

export async function processEligibleEmailRetries(
  db: DbAdapter,
  deliverEmail: DeliverEmailFn,
  limit = 20
): Promise<{ checked: number; sent: number; failed: number }> {
  const rows = await db.queryAll<{ id: string }>(
    `SELECT id FROM email_notification_logs
     WHERE status IN ('FAILED', 'PENDING') AND attempts < max_attempts
     ORDER BY created_at ASC
     LIMIT ?`,
    [limit]
  );
  let sent = 0;
  let failed = 0;
  for (const r of rows) {
    const res = await attemptSendLoggedEmail(db, deliverEmail, r.id);
    if (res.sent) sent++;
    else failed++;
  }
  return { checked: rows.length, sent, failed };
}
