import type { Express, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { normalizeEmail, type DbAdapter } from './db.ts';
import {
  getUserPreferences,
  saveUserPreferences,
  dispatchTrackedEmail,
  attemptSendLoggedEmail,
  processEligibleEmailRetries,
  type DeliverEmailFn
} from './notificationService.ts';
import { buildAdditionalDocumentRequestEmailTemplate } from './emailTemplates.ts';

export interface EnhancementRouteContext {
  db: DbAdapter;
  authenticateToken: (req: any, res: Response, next: NextFunction) => any;
  optionalAuthenticate?: (req: any, res: Response, next: NextFunction) => any;
  requireRole: (...roles: string[]) => (req: any, res: Response, next: NextFunction) => any;
  writeAuditLog: (db: DbAdapter, params: any) => Promise<void>;
  createNotificationRecord: (db: DbAdapter, params: any) => Promise<boolean>;
  getFrontendBaseUrl: (req: Request) => Promise<string>;
  getClientIp: (req: Request) => string;
  deliverEmail: DeliverEmailFn;
}

const supportRateLimitStore = new Map<string, number[]>();
const SUPPORT_RATE_WINDOW_MS = 15 * 60 * 1000;
const SUPPORT_RATE_MAX = 6;

const ALLOWED_SUPPORT_CATEGORIES = new Set([
  'ACCOUNT_LOGIN',
  'AUTHORIZATION_WORKFLOW',
  'DOCUMENT_UPLOAD',
  'GOOGLE_INTEGRATION',
  'NOTIFICATIONS_EMAIL',
  'TECHNICAL_ISSUE',
  'GENERAL_INQUIRY'
]);

function escapeHtmlSafe(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function checkSupportRateLimit(ip: string): boolean {
  const now = Date.now();
  const prev = (supportRateLimitStore.get(ip) || []).filter(ts => now - ts < SUPPORT_RATE_WINDOW_MS);
  if (prev.length >= SUPPORT_RATE_MAX) {
    supportRateLimitStore.set(ip, prev);
    return false;
  }
  prev.push(now);
  supportRateLimitStore.set(ip, prev);
  return true;
}

function generateTicketRef(): string {
  const d = new Date();
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `SUP-${ymd}-${suffix}`;
}

function formatSupportTicketRow(row: Record<string, any>) {
  return {
    id: row.id,
    ticketRef: row.ticket_ref,
    userId: row.user_id || null,
    fullName: row.full_name,
    email: row.email,
    userRole: row.user_role,
    subject: row.subject,
    category: row.category,
    message: row.message,
    authorizationRef: row.authorization_ref || null,
    status: row.status,
    emailStatus: row.email_status || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

const ALLOWED_DOC_CATEGORIES = new Set([
  'PRESCRIPTION',
  'DIAGNOSIS_REPORT',
  'LAB_REPORT',
  'IMAGING_REPORT',
  'INSURANCE_CARD',
  'DOCTOR_REFERRAL',
  'CLINICAL_JUSTIFICATION',
  'OTHER_SUPPORTING_DOCUMENT'
]);

function formatDocumentRequestRow(row: Record<string, any>) {
  return {
    id: row.id,
    authorizationId: row.authorization_id,
    paNumber: row.pa_number,
    requestedByUserId: row.requested_by_user_id,
    requestedByName: row.requested_by_name || 'Care Team',
    requestedByRole: row.requested_by_role || '',
    assignedUserId: row.assigned_user_id || null,
    assignedEmail: row.assigned_email || null,
    documentName: row.document_name,
    category: row.category,
    reason: row.reason,
    instructions: row.instructions || '',
    dueDate: row.due_date || null,
    status: row.status,
    fulfilledDocumentId: row.fulfilled_document_id || null,
    fulfilledAt: row.fulfilled_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function formatEmailLogRow(row: Record<string, any>) {
  return {
    id: row.id,
    dedupeKey: row.dedupe_key || null,
    userId: row.user_id || null,
    recipientEmail: row.recipient_email,
    recipientName: row.recipient_name || null,
    eventType: row.event_type,
    subject: row.subject,
    referenceEntityType: row.reference_entity_type || null,
    referenceEntityId: row.reference_entity_id || null,
    status: row.status,
    attempts: Number(row.attempts || 0),
    maxAttempts: Number(row.max_attempts || 3),
    messageId: row.message_id || null,
    lastError: row.last_error || null,
    sentAt: row.sent_at || null,
    nextRetryAt: row.next_retry_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function registerEnhancementRoutes(app: Express, ctx: EnhancementRouteContext): void {
  const {
    db,
    authenticateToken,
    optionalAuthenticate,
    requireRole,
    writeAuditLog,
    createNotificationRecord,
    getFrontendBaseUrl,
    getClientIp,
    deliverEmail
  } = ctx;
  const optAuth = optionalAuthenticate || ((_req: any, _res: Response, next: NextFunction) => next());

  // ============================================================
  // MODULE 10 & 13: USER THEME & EMAIL NOTIFICATION PREFERENCES
  // ============================================================

  app.get('/api/preferences', authenticateToken, async (req: any, res: Response) => {
    try {
      const prefs = await getUserPreferences(db, req.authUser.id);
      return res.json(prefs);
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to load preferences.' });
    }
  });

  app.put('/api/preferences', authenticateToken, async (req: any, res: Response) => {
    try {
      const body = req.body || {};
      if (body.theme !== undefined && !['light', 'dark', 'system'].includes(String(body.theme).toLowerCase())) {
        return res.status(400).json({ error: 'Bad Request', message: 'Theme must be light, dark, or system.' });
      }
      const updated = await saveUserPreferences(db, req.authUser.id, {
        theme: body.theme,
        emailWelcome: body.emailWelcome,
        emailDocRequests: body.emailDocRequests,
        emailDocUploads: body.emailDocUploads,
        emailStatusUpdates: body.emailStatusUpdates,
        emailAnnouncements: body.emailAnnouncements
      });
      return res.json(updated);
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to save preferences.' });
    }
  });

  // ============================================================
  // MODULE 12: ADDITIONAL DOCUMENT REQUESTS
  // ============================================================

  app.post(
    '/api/authorizations/:id/document-requests',
    authenticateToken,
    requireRole('DOCTOR', 'INSURANCE_REVIEWER', 'HOSPITAL_STAFF', 'ADMIN'),
    async (req: any, res: Response) => {
      try {
        const actor = req.authUser;
        const authRow = await db.queryOne<{
          id: string;
          pa_number: string;
          patient_user_id: string | null;
          patient_email: string | null;
          doctor_user_id: string | null;
          data_json: string;
        }>(
          'SELECT id, pa_number, patient_user_id, patient_email, doctor_user_id, data_json FROM authorizations WHERE id = ? OR pa_number = ?',
          [String(req.params.id).trim(), String(req.params.id).trim()]
        );

        if (!authRow) {
          return res.status(404).json({ error: 'Not Found', message: 'Authorization request not found.' });
        }

        const documentName = String(req.body?.documentName || '').trim().slice(0, 180);
        const reason = String(req.body?.reason || '').trim().slice(0, 800);
        const instructions = req.body?.instructions ? String(req.body.instructions).trim().slice(0, 1000) : null;
        const dueDate = req.body?.dueDate ? String(req.body.dueDate).trim().slice(0, 32) : null;
        const rawCategory = String(req.body?.category || 'OTHER_SUPPORTING_DOCUMENT').trim().toUpperCase();
        const category = ALLOWED_DOC_CATEGORIES.has(rawCategory) ? rawCategory : 'OTHER_SUPPORTING_DOCUMENT';

        if (!documentName) {
          return res.status(400).json({ error: 'Bad Request', message: 'Requested document name is required.' });
        }
        if (!reason) {
          return res.status(400).json({ error: 'Bad Request', message: 'Please provide a reason for requesting this document.' });
        }

        let authData: Record<string, any> = {};
        try {
          authData = JSON.parse(authRow.data_json || '{}');
        } catch {
          authData = {};
        }

        // Resolve target recipient (explicitly supplied, else authorization patient, else doctor if reviewer asks)
        let assignedUserId: string | null = req.body?.assignedUserId ? String(req.body.assignedUserId).trim() : null;
        let assignedEmail: string | null = req.body?.assignedEmail ? normalizeEmail(String(req.body.assignedEmail)) : null;
        let recipientName = 'User';

        if (assignedUserId) {
          const target = await db.queryOne<{ id: string; email: string; first_name: string; last_name: string }>(
            'SELECT id, email, first_name, last_name FROM users WHERE id = ? AND deleted_at IS NULL',
            [assignedUserId]
          );
          if (target) {
            assignedUserId = target.id;
            assignedEmail = target.email;
            recipientName = `${target.first_name} ${target.last_name}`.trim();
          } else {
            assignedUserId = null;
          }
        }

        if (!assignedUserId && !assignedEmail) {
          const candidateId = authRow.patient_user_id || authData.patientUserId || null;
          const candidateEmail = authRow.patient_email || authData.patientEmail || null;
          if (candidateId) {
            const p = await db.queryOne<{ id: string; email: string; first_name: string; last_name: string }>(
              'SELECT id, email, first_name, last_name FROM users WHERE id = ? AND deleted_at IS NULL',
              [String(candidateId).trim()]
            );
            if (p) {
              assignedUserId = p.id;
              assignedEmail = p.email;
              recipientName = `${p.first_name} ${p.last_name}`.trim();
            }
          } else if (candidateEmail) {
            const p = await db.queryOne<{ id: string; email: string; first_name: string; last_name: string }>(
              'SELECT id, email, first_name, last_name FROM users WHERE LOWER(TRIM(email)) = ? AND deleted_at IS NULL',
              [normalizeEmail(String(candidateEmail))]
            );
            if (p) {
              assignedUserId = p.id;
              assignedEmail = p.email;
              recipientName = `${p.first_name} ${p.last_name}`.trim();
            } else {
              assignedEmail = normalizeEmail(String(candidateEmail));
              recipientName = String(authData.patientName || 'Patient');
            }
          } else if (authRow.doctor_user_id && authRow.doctor_user_id !== actor.id) {
            const d = await db.queryOne<{ id: string; email: string; first_name: string; last_name: string }>(
              'SELECT id, email, first_name, last_name FROM users WHERE id = ? AND deleted_at IS NULL',
              [authRow.doctor_user_id]
            );
            if (d) {
              assignedUserId = d.id;
              assignedEmail = d.email;
              recipientName = `${d.first_name} ${d.last_name}`.trim();
            }
          }
        }

        const requestId = crypto.randomUUID();
        const now = new Date().toISOString();
        const requesterName = `${actor.firstName} ${actor.lastName}`.trim();

        await db.execute(
          `INSERT INTO document_requests (
            id, authorization_id, pa_number, requested_by_user_id, requested_by_name, requested_by_role,
            assigned_user_id, assigned_email, document_name, category, reason, instructions, due_date,
            status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
          [
            requestId,
            authRow.id,
            authRow.pa_number,
            actor.id,
            requesterName,
            actor.role,
            assignedUserId,
            assignedEmail,
            documentName,
            category,
            reason,
            instructions,
            dueDate,
            now,
            now
          ]
        );

        // In-app notification
        if (assignedUserId) {
          await createNotificationRecord(db, {
            targetRole: 'PATIENT',
            targetUserId: assignedUserId,
            title: `Document Requested: ${documentName}`,
            message: `${requesterName} requested "${documentName}" for authorization ${authRow.pa_number}.${dueDate ? ` Due: ${dueDate}.` : ''}`,
            type: 'ACTION_REQUIRED',
            category: 'DOCUMENT_REQUEST',
            referencePaNumber: authRow.pa_number,
            dedupeKey: `docreq:${requestId}:created`
          });
        }

        // Email notification (never attaches medical files or private PHI)
        let emailStatus: string | null = null;
        if (assignedEmail) {
          const baseUrl = await getFrontendBaseUrl(req);
          const tpl = buildAdditionalDocumentRequestEmailTemplate({
            recipientName,
            paNumber: authRow.pa_number,
            documentName,
            reason,
            instructions,
            dueDate,
            requestedByName: requesterName,
            appBaseUrl: baseUrl
          });
          const mailRes = await dispatchTrackedEmail(db, deliverEmail, {
            dedupeKey: `docreq:${requestId}:email`,
            userId: assignedUserId,
            recipientEmail: assignedEmail,
            recipientName,
            eventType: 'ADDITIONAL_DOCUMENT_REQUEST',
            subject: tpl.subject,
            text: tpl.text,
            html: tpl.html,
            referenceEntityType: 'DOCUMENT_REQUEST',
            referenceEntityId: requestId
          });
          emailStatus = mailRes.status;
        }

        await writeAuditLog(db, {
          userId: actor.id,
          actorName: requesterName,
          actorRole: actor.role,
          targetUserId: assignedUserId,
          action: 'DOCUMENT_REQUEST_CREATED',
          entityType: 'DOCUMENT_REQUEST',
          entityId: requestId,
          details: `Requested "${documentName}" for ${authRow.pa_number}${emailStatus ? ` (email: ${emailStatus})` : ''}`,
          ipAddress: getClientIp(req)
        });

        const created = await db.queryOne<Record<string, any>>(
          'SELECT * FROM document_requests WHERE id = ?',
          [requestId]
        );
        return res.status(201).json({ ...formatDocumentRequestRow(created!), emailStatus });
      } catch {
        return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to create document request.' });
      }
    }
  );

  app.get('/api/document-requests', authenticateToken, async (req: any, res: Response) => {
    try {
      const user = req.authUser;
      const authorizationId = req.query.authorizationId ? String(req.query.authorizationId).trim() : null;
      const statusFilter = req.query.status ? String(req.query.status).trim().toUpperCase() : null;

      const clauses: string[] = [];
      const params: any[] = [];
      if (authorizationId) {
        clauses.push('(authorization_id = ? OR pa_number = ?)');
        params.push(authorizationId, authorizationId);
      }
      if (statusFilter && ['PENDING', 'FULFILLED', 'CANCELLED'].includes(statusFilter)) {
        clauses.push('status = ?');
        params.push(statusFilter);
      }

      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = await db.queryAll<Record<string, any>>(
        `SELECT * FROM document_requests ${whereSql} ORDER BY created_at DESC`,
        params
      );

      const userEmail = normalizeEmail(user.email);
      const visible = rows.filter(r => {
        if (['ADMIN', 'INSURANCE_REVIEWER', 'HOSPITAL_STAFF'].includes(user.role)) return true;
        if (r.requested_by_user_id === user.id) return true;
        if (r.assigned_user_id === user.id) return true;
        if (r.assigned_email && normalizeEmail(r.assigned_email) === userEmail) return true;
        return false;
      });

      return res.json(visible.map(formatDocumentRequestRow));
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to load document requests.' });
    }
  });

  app.patch(
    '/api/document-requests/:id/cancel',
    authenticateToken,
    requireRole('DOCTOR', 'INSURANCE_REVIEWER', 'HOSPITAL_STAFF', 'ADMIN'),
    async (req: any, res: Response) => {
      try {
        const actor = req.authUser;
        const row = await db.queryOne<Record<string, any>>(
          'SELECT * FROM document_requests WHERE id = ?',
          [req.params.id]
        );
        if (!row) {
          return res.status(404).json({ error: 'Not Found', message: 'Document request not found.' });
        }
        if (actor.role !== 'ADMIN' && row.requested_by_user_id !== actor.id) {
          return res.status(403).json({
            error: 'Forbidden',
            message: 'Only the requesting clinician/reviewer or an administrator can cancel this request.'
          });
        }
        const now = new Date().toISOString();
        await db.execute(
          "UPDATE document_requests SET status = 'CANCELLED', updated_at = ? WHERE id = ?",
          [now, row.id]
        );
        await writeAuditLog(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          action: 'DOCUMENT_REQUEST_CANCELLED',
          entityType: 'DOCUMENT_REQUEST',
          entityId: row.id,
          details: `Cancelled document request "${row.document_name}" for ${row.pa_number}`,
          ipAddress: getClientIp(req)
        });
        const updated = await db.queryOne<Record<string, any>>(
          'SELECT * FROM document_requests WHERE id = ?',
          [row.id]
        );
        return res.json(formatDocumentRequestRow(updated!));
      } catch {
        return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to cancel document request.' });
      }
    }
  );

  // ============================================================
  // MODULE 13: ADMIN EMAIL NOTIFICATION MANAGEMENT & SAFE RETRY
  // ============================================================

  app.get('/api/admin/email-notifications', authenticateToken, requireRole('ADMIN'), async (req: Request, res: Response) => {
    try {
      const status = req.query.status ? String(req.query.status).trim().toUpperCase() : '';
      const eventType = req.query.eventType ? String(req.query.eventType).trim().toUpperCase() : '';
      const clauses: string[] = [];
      const params: any[] = [];
      if (status && ['PENDING', 'SENT', 'FAILED', 'SKIPPED'].includes(status)) {
        clauses.push('status = ?');
        params.push(status);
      }
      if (eventType) {
        clauses.push('event_type = ?');
        params.push(eventType);
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = await db.queryAll<Record<string, any>>(
        `SELECT id, dedupe_key, user_id, recipient_email, recipient_name, event_type, subject,
                reference_entity_type, reference_entity_id, status, attempts, max_attempts,
                message_id, last_error, sent_at, next_retry_at, created_at, updated_at
         FROM email_notification_logs ${whereSql}
         ORDER BY created_at DESC LIMIT 150`,
        params
      );
      const summaryRows = await db.queryAll<{ status: string; cnt: number }>(
        'SELECT status, COUNT(*) AS cnt FROM email_notification_logs GROUP BY status'
      );
      const counts = { SENT: 0, FAILED: 0, PENDING: 0, SKIPPED: 0 };
      for (const s of summaryRows) {
        if (s.status in counts) (counts as any)[s.status] = Number(s.cnt);
      }
      return res.json({ items: rows.map(formatEmailLogRow), counts });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to load email notification logs.' });
    }
  });

  app.post(
    '/api/admin/email-notifications/:id/retry',
    authenticateToken,
    requireRole('ADMIN'),
    async (req: any, res: Response) => {
      try {
        const result = await attemptSendLoggedEmail(db, deliverEmail, String(req.params.id));
        if (result.error === 'Email log record not found.') {
          return res.status(404).json({ error: 'Not Found', message: 'Email notification record not found.' });
        }
        await writeAuditLog(db, {
          userId: req.authUser.id,
          actorName: `${req.authUser.firstName} ${req.authUser.lastName}`,
          actorRole: req.authUser.role,
          action: 'EMAIL_NOTIFICATION_RETRY',
          entityType: 'EMAIL_LOG',
          entityId: result.logId,
          details: `Manual retry result: ${result.status}`,
          ipAddress: getClientIp(req)
        });
        return res.json(result);
      } catch {
        return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to retry email delivery.' });
      }
    }
  );

  app.post(
    '/api/admin/email-notifications/process-retries',
    authenticateToken,
    requireRole('ADMIN'),
    async (_req: Request, res: Response) => {
      try {
        const result = await processEligibleEmailRetries(db, deliverEmail, 25);
        return res.json(result);
      } catch {
        return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to process email retries.' });
      }
    }
  );

  // ============================================================
  // MODULE 16: CONTACT SUPPORT TICKETS
  // ============================================================

  app.post('/api/support-tickets', optAuth, async (req: any, res: Response) => {
    try {
      const clientIp = getClientIp(req);
      const body = req.body || {};

      // Honeypot field to silently reject automated spam bots
      if (body.website && String(body.website).trim() !== '') {
        return res.status(400).json({ error: 'Bad Request', message: 'Invalid form submission.' });
      }

      if (!checkSupportRateLimit(clientIp)) {
        return res.status(429).json({
          error: 'Too Many Requests',
          message: 'You have reached the support submission limit. Please wait a few minutes and try again.'
        });
      }

      const authUser = req.authUser || null;
      const fullName = String(authUser ? `${authUser.firstName} ${authUser.lastName}`.trim() : body.fullName || '')
        .trim()
        .slice(0, 140);
      const email = normalizeEmail(authUser ? authUser.email : String(body.email || ''));
      const userRole = authUser ? String(authUser.role) : 'VISITOR';
      const subject = String(body.subject || '').trim().slice(0, 180);
      const rawCategory = String(body.category || 'GENERAL_INQUIRY').trim().toUpperCase();
      const category = ALLOWED_SUPPORT_CATEGORIES.has(rawCategory) ? rawCategory : 'GENERAL_INQUIRY';
      const message = String(body.message || '').trim().slice(0, 3000);
      const authorizationRef = body.authorizationRef
        ? String(body.authorizationRef).trim().slice(0, 64)
        : null;

      if (!fullName || fullName.length < 2) {
        return res.status(400).json({ error: 'Bad Request', message: 'Please enter your full name.' });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Bad Request', message: 'Please provide a valid email address.' });
      }
      if (!subject || subject.length < 4) {
        return res.status(400).json({ error: 'Bad Request', message: 'Please provide a clear subject (at least 4 characters).' });
      }
      if (!message || message.length < 15) {
        return res.status(400).json({ error: 'Bad Request', message: 'Please describe your issue in at least 15 characters.' });
      }

      const id = crypto.randomUUID();
      const ticketRef = generateTicketRef();
      const now = new Date().toISOString();

      await db.execute(
        `INSERT INTO support_tickets (
          id, ticket_ref, user_id, full_name, email, user_role, subject, category, message,
          authorization_ref, status, ip_address, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)`,
        [
          id,
          ticketRef,
          authUser ? authUser.id : null,
          fullName,
          email,
          userRole,
          subject,
          category,
          message,
          authorizationRef,
          clientIp,
          now,
          now
        ]
      );

      // Notify configured support email via existing SMTP service (no secrets exposed)
      const supportInbox = normalizeEmail(process.env.SMTP_USER || 'authflowai.platform@gmail.com');
      const safeName = escapeHtmlSafe(fullName);
      const safeEmail = escapeHtmlSafe(email);
      const safeRole = escapeHtmlSafe(userRole);
      const safeCategory = escapeHtmlSafe(category.replace(/_/g, ' '));
      const safeSubject = escapeHtmlSafe(subject);
      const safeMessage = escapeHtmlSafe(message).replace(/\n/g, '<br/>');
      const safeAuthRef = authorizationRef ? escapeHtmlSafe(authorizationRef) : 'None';

      const mailRes = await dispatchTrackedEmail(db, deliverEmail, {
        dedupeKey: `support:${ticketRef}`,
        userId: authUser ? authUser.id : null,
        recipientEmail: supportInbox,
        recipientName: 'AuthFlow AI Support',
        eventType: 'SECURITY_ALERT',
        subject: `[Support ${ticketRef}] ${subject}`,
        text:
          `New AuthFlow AI support ticket submitted.\n\n` +
          `Ticket Reference: ${ticketRef}\n` +
          `From: ${fullName} <${email}>\n` +
          `Role: ${userRole}\n` +
          `Category: ${category.replace(/_/g, ' ')}\n` +
          `Authorization Ref: ${authorizationRef || 'None'}\n\n` +
          `Message:\n${message}\n`,
        html:
          `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;">` +
          `<h2 style="color:#0f766e;margin-bottom:8px;">New Support Ticket: ${ticketRef}</h2>` +
          `<table style="border-collapse:collapse;width:100%;font-size:14px;margin-bottom:16px;">` +
          `<tr><td style="padding:6px 0;color:#475569;width:150px;"><strong>From:</strong></td><td>${safeName} (${safeEmail})</td></tr>` +
          `<tr><td style="padding:6px 0;color:#475569;"><strong>Role:</strong></td><td>${safeRole}</td></tr>` +
          `<tr><td style="padding:6px 0;color:#475569;"><strong>Category:</strong></td><td>${safeCategory}</td></tr>` +
          `<tr><td style="padding:6px 0;color:#475569;"><strong>Authorization Ref:</strong></td><td>${safeAuthRef}</td></tr>` +
          `<tr><td style="padding:6px 0;color:#475569;"><strong>Subject:</strong></td><td>${safeSubject}</td></tr>` +
          `</table>` +
          `<div style="padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;line-height:1.5;">${safeMessage}</div>` +
          `</div>`,
        referenceEntityType: 'SUPPORT_TICKET',
        referenceEntityId: id,
        respectPreferences: false
      });

      await db.execute(
        'UPDATE support_tickets SET email_status = ?, updated_at = ? WHERE id = ?',
        [mailRes.status, new Date().toISOString(), id]
      );

      if (authUser) {
        await writeAuditLog(db, {
          userId: authUser.id,
          actorName: fullName,
          actorRole: authUser.role,
          action: 'SUPPORT_TICKET_CREATED',
          entityType: 'SUPPORT_TICKET',
          entityId: id,
          details: `Created support ticket ${ticketRef} (${category})`,
          ipAddress: clientIp
        });
      }

      return res.status(201).json({
        id,
        ticketRef,
        status: 'OPEN',
        emailStatus: mailRes.status,
        createdAt: now,
        message: 'Your support request has been received. Please save your ticket reference for follow-up.'
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to submit support request.' });
    }
  });

  app.get('/api/support-tickets', authenticateToken, async (req: any, res: Response) => {
    try {
      const user = req.authUser;
      const rows =
        user.role === 'ADMIN'
          ? await db.queryAll<Record<string, any>>(
              'SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 100'
            )
          : await db.queryAll<Record<string, any>>(
              'SELECT * FROM support_tickets WHERE user_id = ? OR LOWER(TRIM(email)) = ? ORDER BY created_at DESC LIMIT 50',
              [user.id, normalizeEmail(user.email)]
            );
      return res.json(rows.map(formatSupportTicketRow));
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to load support requests.' });
    }
  });

  app.patch(
    '/api/support-tickets/:id/status',
    authenticateToken,
    requireRole('ADMIN'),
    async (req: any, res: Response) => {
      try {
        const nextStatus = String(req.body?.status || '').trim().toUpperCase();
        if (!['OPEN', 'IN_REVIEW', 'RESOLVED'].includes(nextStatus)) {
          return res.status(400).json({ error: 'Bad Request', message: 'Status must be OPEN, IN_REVIEW, or RESOLVED.' });
        }
        const row = await db.queryOne<Record<string, any>>(
          'SELECT * FROM support_tickets WHERE id = ?',
          [String(req.params.id)]
        );
        if (!row) {
          return res.status(404).json({ error: 'Not Found', message: 'Support ticket not found.' });
        }
        const now = new Date().toISOString();
        await db.execute(
          'UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?',
          [nextStatus, now, row.id]
        );
        const updated = await db.queryOne<Record<string, any>>(
          'SELECT * FROM support_tickets WHERE id = ?',
          [row.id]
        );
        return res.json(formatSupportTicketRow(updated!));
      } catch {
        return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to update ticket status.' });
      }
    }
  );
}
