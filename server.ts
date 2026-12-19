import express, { type Request, type Response, type NextFunction } from 'express';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createDatabase, toDbBool, type DbAdapter, type AccountStatus } from './server/db.ts';
import {
  getGoogleClientId,
  isSmtpConfigured,
  normalizePhoneE164,
  generateSixDigitOtp,
  hashOtpCode,
  verifyOtpHash,
  verifyGoogleIdToken,
  sendEmailMessage,
  type VerifiedGoogleIdentity
} from './server/messaging.ts';
import { inspectDatabaseSchema } from './server/schemaInspector.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ACCESS_TOKEN_TTL_SEC = 15 * 60; // 15 minutes
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const EMAIL_VERIFY_TTL_MS = 30 * 60 * 1000; // 30 minutes
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
const REFRESH_COOKIE_NAME = 'authflow_refresh';

const CORE_ADMIN_PERMISSIONS = [
  'USER_READ',
  'USER_CREATE',
  'USER_UPDATE',
  'USER_ROLE_ASSIGN',
  'USER_STATUS_MANAGE',
  'USER_PASSWORD_RESET',
  'ROLE_MANAGE',
  'PERMISSION_MANAGE'
];

const ROLE_ROUTES: Record<string, string> = {
  PATIENT: '/patient/dashboard',
  DOCTOR: '/doctor/dashboard',
  HOSPITAL_STAFF: '/hospital/dashboard',
  INSURANCE_REVIEWER: '/reviewer/dashboard',
  ADMIN: '/admin/dashboard'
};

interface AuthenticatedUser {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  status: AccountStatus;
  phoneNumber?: string | null;
  organization?: string | null;
  dateOfBirth?: string | null;
  insuranceProvider?: string | null;
  insurancePolicyNumber?: string | null;
  mrn?: string | null;
  emailVerified: boolean;
  emailVerifiedAt?: string | null;
  googleLinked: boolean;
  mustChangePassword: boolean;
  tokenVersion: number;
  permissions: string[];
  createdAt: string;
  lastLoginAt?: string | null;
}

interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
}

function resolveJwtSecret(): string {
  const fromEnv = process.env.JWT_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 32) {
    return fromEnv;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable (>= 32 characters) must be configured in production.');
  }
  const dataDir = path.resolve(process.cwd(), '.data');
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const secretFile = path.join(dataDir, '.jwt-secret');
  if (fs.existsSync(secretFile)) {
    const stored = fs.readFileSync(secretFile, 'utf8').trim();
    if (stored.length >= 32) return stored;
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

const JWT_SECRET = resolveJwtSecret();
const OTP_HMAC_SECRET = process.env.OTP_HMAC_SECRET?.trim() || JWT_SECRET;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function generateSecureToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function isStrongPassword(password: string): boolean {
  return (
    typeof password === 'string' &&
    password.length >= 8 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidPhone(phone: string): boolean {
  return /^[+]?[0-9\s().-]{7,20}$/.test(phone);
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      result[k] = v;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function setRefreshCookie(req: Request, res: Response, rawToken: string): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'HttpOnly',
    'Path=/api/auth',
    `Max-Age=${Math.floor(REFRESH_TOKEN_TTL_MS / 1000)}`
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearRefreshCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${REFRESH_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/api/auth',
    'Max-Age=0'
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function getAllowedOrigins(): string[] {
  const raw = process.env.ALLOWED_ORIGINS || '';
  return raw
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function verifySameOriginOrAllowlisted(req: Request): boolean {
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  const allowed = getAllowedOrigins();
  if (!origin) return true;
  if (allowed.includes(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (host && parsed.host === host) return true;
  } catch {
    return false;
  }
  return false;
}

// Simple in-memory sliding window rate limiter for auth endpoints
const rateWindows = new Map<string, number[]>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.path}:${getClientIp(req)}`;
    const now = Date.now();
    const entries = (rateWindows.get(key) || []).filter(ts => now - ts < windowMs);
    if (entries.length >= maxRequests) {
      return res.status(429).json({
        error: 'Too Many Requests',
        message: 'Too many authentication attempts. Please wait a minute and try again.'
      });
    }
    entries.push(now);
    rateWindows.set(key, entries);
    next();
  };
}

async function resolveUserPermissions(db: DbAdapter, userId: string, primaryRole: string): Promise<string[]> {
  const rows = await db.queryAll<{ permission_name: string }>(
    `SELECT DISTINCT p.permission_name
     FROM permissions p
     JOIN role_permissions rp ON rp.permission_id = p.id
     JOIN roles r ON r.id = rp.role_id
     LEFT JOIN user_roles ur ON ur.role_id = r.id AND ur.user_id = ?
     WHERE ur.user_id IS NOT NULL OR UPPER(r.role_name) = UPPER(?)`,
    [userId, primaryRole]
  );
  return rows.map(r => r.permission_name).sort();
}

const cooldownWindows = new Map<string, number>();

function checkCooldownRemainingSec(key: string): number {
  const until = cooldownWindows.get(key);
  if (!until) return 0;
  const remaining = Math.ceil((until - Date.now()) / 1000);
  if (remaining <= 0) {
    cooldownWindows.delete(key);
    return 0;
  }
  return remaining;
}

function setCooldown(key: string, durationMs = RESEND_COOLDOWN_MS): void {
  cooldownWindows.set(key, Date.now() + durationMs);
}

async function hydrateUser(db: DbAdapter, row: Record<string, any>): Promise<AuthenticatedUser> {
  const permissions = await resolveUserPermissions(db, row.id, row.role);
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    role: row.role,
    status: row.status as AccountStatus,
    phoneNumber: row.phone_number,
    organization: row.organization,
    dateOfBirth: row.date_of_birth,
    insuranceProvider: row.insurance_provider,
    insurancePolicyNumber: row.insurance_policy_number,
    mrn: row.mrn,
    emailVerified: Boolean(row.email_verified),
    emailVerifiedAt: row.email_verified_at || null,
    googleLinked: Boolean(row.google_subject_id),
    mustChangePassword: Boolean(row.must_change_password),
    tokenVersion: Number(row.token_version || 1),
    permissions,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at
  };
}

function issueAccessToken(user: AuthenticatedUser): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      tv: user.tokenVersion
    },
    JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_TTL_SEC }
  );
}

async function createRefreshToken(db: DbAdapter, userId: string, req: Request): Promise<string> {
  const raw = generateSecureToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS).toISOString();
  await db.execute(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, ip_address, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      userId,
      sha256Hex(raw),
      expiresAt,
      getClientIp(req),
      String(req.headers['user-agent'] || '').slice(0, 300),
      now.toISOString()
    ]
  );
  return raw;
}

async function revokeAllUserRefreshTokens(db: DbAdapter, userId: string): Promise<void> {
  await db.execute(
    'UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
    [new Date().toISOString(), userId]
  );
}

async function writeAuditLog(
  db: DbAdapter,
  params: {
    userId?: string | null;
    actorName?: string | null;
    actorRole?: string | null;
    targetUserId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    details?: string | null;
    reason?: string | null;
    ipAddress?: string | null;
  }
): Promise<void> {
  await db.execute(
    `INSERT INTO audit_logs (id, user_id, actor_name, actor_role, target_user_id, action, entity_type, entity_id, details, reason, ip_address, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      params.userId || null,
      params.actorName || null,
      params.actorRole || null,
      params.targetUserId || null,
      params.action,
      params.entityType,
      params.entityId || null,
      params.details || null,
      params.reason || null,
      params.ipAddress || null,
      new Date().toISOString()
    ]
  );
}

async function getFrontendBaseUrl(req: Request): Promise<string> {
  if (process.env.APP_BASE_URL) return process.env.APP_BASE_URL.replace(/\/$/, '');
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  const host = (req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).toString().split(',')[0].trim();
  return `${proto}://${host}`;
}

export async function createApp(options?: {
  db?: DbAdapter;
  skipVite?: boolean;
  verifyGoogleToken?: (idToken: string) => Promise<VerifiedGoogleIdentity>;
}) {
  const db = options?.db ?? (await createDatabase());
  const verifyIdTokenFn = options?.verifyGoogleToken ?? verifyGoogleIdToken;
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // CORS handling
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && verifySameOriginOrAllowlisted(req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Requested-With');
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // Authentication middleware: validates JWT signature, live DB status, and token_version
  const authenticateToken = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Authentication required' });
    }
    try {
      const payload = jwt.verify(token, JWT_SECRET) as { sub: string; tv: number };
      const row = await db.queryOne('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [payload.sub]);
      if (!row) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Session is no longer valid' });
      }
      if (row.status !== 'ACTIVE' || !row.is_active) {
        return res.status(403).json({
          error: 'Forbidden',
          message: row.status === 'SUSPENDED' ? 'Your account is suspended' : 'Your account is inactive'
        });
      }
      if (Number(row.token_version) !== Number(payload.tv)) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Session revoked. Please sign in again.' });
      }
      req.authUser = await hydrateUser(db, row);
      next();
    } catch {
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid or expired authentication token' });
    }
  };

  const requireRole = (...roles: string[]) => {
    return (req: AuthedRequest, res: Response, next: NextFunction) => {
      if (!req.authUser) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Authentication required' });
      }
      if (!roles.includes(req.authUser.role)) {
        return res.status(403).json({
          error: 'Forbidden',
          message: `Access Denied: ${req.authUser.role} role is not permitted to perform this action.`
        });
      }
      next();
    };
  };

  // ============================================================
  // AUTH & BOOTSTRAP ENDPOINTS
  // ============================================================

  app.get('/api/auth/config', (_req, res) => {
    return res.json({
      googleClientId: getGoogleClientId(),
      smtpConfigured: isSmtpConfigured()
    });
  });

  app.get('/api/auth/bootstrap-status', async (_req, res) => {
    try {
      const row = await db.queryOne<{ cnt: number }>(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND deleted_at IS NULL"
      );
      return res.json({ needsAdminSetup: !row || Number(row.cnt) === 0 });
    } catch (error: any) {
      console.error('Bootstrap status check failed:', error);
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to verify administrator setup status.' });
    }
  });

  app.post('/api/auth/bootstrap-admin', rateLimit(10, 60_000), async (req, res) => {
    try {
      const activeAdmins = await db.queryOne<{ cnt: number }>(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND deleted_at IS NULL"
      );
      if (activeAdmins && Number(activeAdmins.cnt) > 0) {
        return res.status(409).json({
          error: 'Conflict',
          message: 'Initial administrator setup is already completed and locked. Please sign in.'
        });
      }

      const { firstName, lastName, email, password, confirmPassword } = req.body || {};
      if (!firstName?.trim() || !lastName?.trim() || !email?.trim() || !password) {
        return res.status(400).json({ error: 'Bad Request', message: 'All administrator setup fields are required.' });
      }
      const normalizedEmail = email.trim().toLowerCase();
      if (!isValidEmail(normalizedEmail)) {
        return res.status(400).json({ error: 'Bad Request', message: 'Please enter a valid email address.' });
      }
      if (confirmPassword !== undefined && password !== confirmPassword) {
        return res.status(400).json({ error: 'Bad Request', message: 'Passwords do not match.' });
      }
      if (!isStrongPassword(password)) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.'
        });
      }

      const existing = await db.queryOne('SELECT id FROM users WHERE LOWER(email) = ?', [normalizedEmail]);
      if (existing) {
        return res.status(409).json({ error: 'Conflict', message: 'An account with this email already exists.' });
      }

      const adminRole = await db.queryOne<{ id: string }>("SELECT id FROM roles WHERE role_name = 'ADMIN'");
      if (!adminRole) {
        return res.status(500).json({ error: 'Internal Server Error', message: 'ADMIN role is not initialized in the database.' });
      }

      const now = new Date().toISOString();
      const adminId = crypto.randomUUID();
      const passwordHash = await bcrypt.hash(password, 12);
      const username = `admin_${adminId.slice(0, 6)}`;

      await db.execute(
        `INSERT INTO users (
          id, username, email, password_hash, first_name, last_name, role, status,
          organization, email_verified, email_verified_at, must_change_password, token_version, is_active, terms_accepted_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'ADMIN', 'ACTIVE', 'AuthFlow Governance', ?, ?, 0, 1, 1, ?, ?, ?)`,
        [adminId, username, normalizedEmail, passwordHash, firstName.trim(), lastName.trim(), toDbBool(db, true), now, now, now, now]
      );

      await db.execute(
        'INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
        [adminId, adminRole.id, adminId, now]
      );

      await writeAuditLog(db, {
        userId: adminId,
        actorName: `${firstName.trim()} ${lastName.trim()}`,
        actorRole: 'ADMIN',
        targetUserId: adminId,
        action: 'ADMIN_BOOTSTRAPPED',
        entityType: 'USER',
        entityId: adminId,
        details: 'Initial system administrator configured',
        ipAddress: getClientIp(req)
      });

      return res.status(201).json({
        success: true,
        message: 'Initial administrator account created. Please sign in.'
      });
    } catch (error: any) {
      console.error('Initial administrator bootstrap failed:', error);
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to initialize administrator account.' });
    }
  });

  async function issueEmailVerificationForUser(req: Request, userId: string, email: string, firstName: string): Promise<boolean> {
    const nowIso = new Date().toISOString();
    await db.execute('UPDATE email_verification_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL', [nowIso, userId]);

    const rawToken = generateSecureToken();
    const expiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS).toISOString();
    await db.execute(
      `INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), userId, sha256Hex(rawToken), expiresAt, nowIso]
    );

    if (!isSmtpConfigured()) {
      return false;
    }

    const baseUrl = await getFrontendBaseUrl(req);
    const verifyUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
    await sendEmailMessage({
      to: email,
      subject: 'Verify your AuthFlow AI email address',
      text: `Hello ${firstName},\n\nPlease verify your email address for AuthFlow AI by opening this single-use link (valid for 30 minutes):\n${verifyUrl}\n\nIf you did not register for AuthFlow AI, you can safely ignore this message.`,
      html: `<p>Hello ${firstName},</p><p>Please verify your email address for <strong>AuthFlow AI</strong> by clicking the button below (valid for 30 minutes):</p><p><a href="${verifyUrl}" style="display:inline-block;padding:10px 18px;background:#0d9488;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Verify Email Address</a></p><p>Or open: <a href="${verifyUrl}">${verifyUrl}</a></p>`
    });
    return true;
  }

  // Patient self-registration ONLY (never assigns ADMIN/DOCTOR/STAFF/REVIEWER; never auto-logs in)
  app.post('/api/auth/register', rateLimit(15, 60_000), async (req, res) => {
    try {
      const {
        firstName,
        lastName,
        fullName,
        email,
        phoneNumber,
        countryCode,
        password,
        confirmPassword,
        termsAccepted,
        dateOfBirth,
        insuranceProvider,
        insurancePolicyNumber
      } = req.body || {};

      let resolvedFirst = (firstName || '').trim();
      let resolvedLast = (lastName || '').trim();
      if ((!resolvedFirst || !resolvedLast) && typeof fullName === 'string' && fullName.trim()) {
        const parts = fullName.trim().split(/\s+/);
        resolvedFirst = resolvedFirst || parts[0];
        resolvedLast = resolvedLast || parts.slice(1).join(' ') || 'Patient';
      }

      if (!resolvedFirst || !resolvedLast || !email || !phoneNumber || !password || !confirmPassword) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'Full name, email, mobile number, password, and confirmation are required.'
        });
      }

      if (termsAccepted !== true) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'You must accept the Terms & Conditions and HIPAA Privacy Notice to register.'
        });
      }

      const normalizedEmail = String(email).trim().toLowerCase();
      if (!isValidEmail(normalizedEmail)) {
        return res.status(400).json({ error: 'Bad Request', message: 'Please provide a valid email address.' });
      }

      const normalizedPhone = normalizePhoneE164(String(phoneNumber), countryCode ? String(countryCode) : '+91');
      if (!normalizedPhone) {
        return res.status(400).json({ error: 'Bad Request', message: 'Please provide a valid mobile number with country code.' });
      }

      if (password !== confirmPassword) {
        return res.status(400).json({ error: 'Bad Request', message: 'Passwords do not match.' });
      }

      if (!isStrongPassword(password)) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.'
        });
      }

      const existingEmail = await db.queryOne('SELECT id FROM users WHERE LOWER(email) = ?', [normalizedEmail]);
      if (existingEmail) {
        return res.status(409).json({
          error: 'Conflict',
          message: 'An account with this email address already exists.'
        });
      }

      const existingPhone = await db.queryOne('SELECT id FROM users WHERE phone_number = ? AND deleted_at IS NULL', [normalizedPhone]);
      if (existingPhone) {
        return res.status(409).json({
          error: 'Conflict',
          message: 'An account with this mobile number is already registered.'
        });
      }

      if (insurancePolicyNumber && String(insurancePolicyNumber).trim()) {
        const existingPolicy = await db.queryOne(
          'SELECT id FROM users WHERE UPPER(insurance_policy_number) = ? AND deleted_at IS NULL',
          [String(insurancePolicyNumber).trim().toUpperCase()]
        );
        if (existingPolicy) {
          return res.status(409).json({
            error: 'Conflict',
            message: 'An account with this insurance policy number is already registered.'
          });
        }
      }

      const now = new Date().toISOString();
      const userId = crypto.randomUUID();
      const passwordHash = await bcrypt.hash(password, 12);
      const mrn = `MRN-${crypto.randomInt(10000, 99999)}`;
      const username = `pat_${resolvedFirst.toLowerCase().replace(/[^a-z0-9]/g, '')}_${userId.slice(0, 6)}`;

      await db.execute(
        `INSERT INTO users (
          id, username, email, password_hash, first_name, last_name, role, status,
          phone_number, date_of_birth, insurance_provider, insurance_policy_number, mrn,
          email_verified, email_verified_at, phone_verified, phone_verified_at,
          must_change_password, token_version, is_active, terms_accepted_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'PATIENT', 'ACTIVE', ?, ?, ?, ?, ?, ?, NULL, ?, NULL, 0, 1, 1, ?, ?, ?)`,
        [
          userId,
          username,
          normalizedEmail,
          passwordHash,
          resolvedFirst,
          resolvedLast,
          normalizedPhone,
          dateOfBirth || null,
          insuranceProvider ? String(insuranceProvider).trim() : null,
          insurancePolicyNumber ? String(insurancePolicyNumber).trim() : null,
          mrn,
          toDbBool(db, false),
          toDbBool(db, false),
          now,
          now,
          now
        ]
      );

      const patientRole = await db.queryOne<{ id: string }>("SELECT id FROM roles WHERE role_name = 'PATIENT'");
      if (patientRole) {
        await db.execute(
          'INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
          [userId, patientRole.id, now]
        );
      }

      let emailDispatched = false;
      try {
        emailDispatched = await issueEmailVerificationForUser(req, userId, normalizedEmail, resolvedFirst);
      } catch (mailErr) {
        console.warn('Email verification dispatch failed during registration');
      }

      await writeAuditLog(db, {
        userId,
        actorName: `${resolvedFirst} ${resolvedLast}`,
        actorRole: 'PATIENT',
        targetUserId: userId,
        action: 'PATIENT_REGISTERED',
        entityType: 'USER',
        entityId: userId,
        details: 'Patient self-registered; email verification token issued',
        ipAddress: getClientIp(req)
      });

      return res.status(201).json({
        success: true,
        requiresEmailVerification: true,
        emailDispatched,
        message: emailDispatched
          ? 'Account created successfully. Please check your email and click the verification link before signing in.'
          : 'Account created successfully. Email verification is required before signing in (SMTP delivery is not yet configured on this server).'
      });
    } catch (error: any) {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to complete registration.' });
    }
  });

  app.post('/api/auth/email/verify', rateLimit(20, 60_000), async (req, res) => {
    try {
      const token = String(req.body?.token || '').trim();
      if (!token) {
        return res.status(400).json({ error: 'Bad Request', message: 'Verification token is required.' });
      }

      const tokenHash = sha256Hex(token);
      const tokenRow = await db.queryOne('SELECT * FROM email_verification_tokens WHERE token_hash = ?', [tokenHash]);
      if (!tokenRow || tokenRow.used_at || new Date(tokenRow.expires_at).getTime() < Date.now()) {
        return res.status(400).json({ error: 'Bad Request', message: 'Invalid or expired email verification link.' });
      }

      const user = await db.queryOne('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [tokenRow.user_id]);
      if (!user || user.status === 'SUSPENDED' || user.status === 'INACTIVE') {
        return res.status(403).json({ error: 'Forbidden', message: 'This account is not eligible for email verification.' });
      }

      const now = new Date().toISOString();
      await db.execute('UPDATE email_verification_tokens SET used_at = ? WHERE id = ?', [now, tokenRow.id]);
      await db.execute(
        'UPDATE users SET email_verified = ?, email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?',
        [toDbBool(db, true), now, now, user.id]
      );

      await writeAuditLog(db, {
        userId: user.id,
        actorName: `${user.first_name} ${user.last_name}`,
        actorRole: user.role,
        targetUserId: user.id,
        action: 'EMAIL_VERIFIED',
        entityType: 'USER',
        entityId: user.id,
        details: 'Email address verified via single-use verification link',
        ipAddress: getClientIp(req)
      });

      return res.status(200).json({
        success: true,
        message: 'Email address verified successfully. You can now sign in.'
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to verify email address.' });
    }
  });

  app.post('/api/auth/email/resend', rateLimit(10, 60_000), async (req, res) => {
    try {
      const emailRaw = String(req.body?.email || '').trim().toLowerCase();
      if (!emailRaw || !isValidEmail(emailRaw)) {
        return res.status(400).json({ error: 'Bad Request', message: 'Please provide a valid email address.' });
      }

      const cooldownKey = `email-resend:${emailRaw}`;
      const remaining = checkCooldownRemainingSec(cooldownKey);
      if (remaining > 0) {
        return res.status(429).json({
          error: 'Too Many Requests',
          retryAfterSeconds: remaining,
          message: `Please wait ${remaining} seconds before requesting another verification email.`
        });
      }
      setCooldown(cooldownKey, RESEND_COOLDOWN_MS);

      const user = await db.queryOne('SELECT * FROM users WHERE LOWER(email) = ? AND deleted_at IS NULL', [emailRaw]);
      let dispatched = false;
      if (user && user.status === 'ACTIVE' && user.is_active && !user.email_verified) {
        try {
          dispatched = await issueEmailVerificationForUser(req, user.id, user.email, user.first_name);
        } catch {
          return res.status(502).json({ error: 'Bad Gateway', message: 'Unable to deliver verification email right now.' });
        }
        await writeAuditLog(db, {
          userId: user.id,
          actorName: `${user.first_name} ${user.last_name}`,
          actorRole: user.role,
          targetUserId: user.id,
          action: 'EMAIL_VERIFICATION_RESENT',
          entityType: 'USER',
          entityId: user.id,
          details: 'Issued replacement email verification link',
          ipAddress: getClientIp(req)
        });
      }

      return res.status(200).json({
        success: true,
        emailDispatched: dispatched,
        retryAfterSeconds: 60,
        message: 'If an active unverified account exists for that email address, a verification link has been sent.'
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to resend verification email.' });
    }
  });

  app.post('/api/auth/google', rateLimit(20, 60_000), async (req, res) => {
    try {
      const { credential, mode, termsAccepted, phoneNumber, countryCode } = req.body || {};
      if (!credential || typeof credential !== 'string') {
        return res.status(400).json({ error: 'Bad Request', message: 'Google ID token credential is required.' });
      }

      let identity: VerifiedGoogleIdentity;
      try {
        identity = await verifyIdTokenFn(credential);
      } catch (err: any) {
        if (err?.message === 'GOOGLE_OAUTH_NOT_CONFIGURED') {
          return res.status(503).json({
            error: 'Service Unavailable',
            message: 'Google Sign-In is not configured on the server.'
          });
        }
        return res.status(401).json({
          error: 'Unauthorized',
          message: 'Google sign-in verification failed. Please try again.'
        });
      }

      const existing = await db.queryOne(
        'SELECT * FROM users WHERE google_subject_id = ? OR LOWER(email) = ? ORDER BY deleted_at IS NULL DESC LIMIT 1',
        [identity.sub, identity.email]
      );

      if (existing) {
        if (existing.deleted_at) {
          return res.status(403).json({
            error: 'Forbidden',
            message: 'Your account has been deactivated. Please contact your system administrator.'
          });
        }

        if (existing.google_subject_id && existing.google_subject_id !== identity.sub) {
          return res.status(401).json({
            error: 'Unauthorized',
            message: 'Google account identity does not match the linked account.'
          });
        }

        if (mode === 'register') {
          return res.status(409).json({
            error: 'Conflict',
            message: 'An account with this email already exists. Please use Sign In instead.'
          });
        }

        if (existing.status === 'SUSPENDED') {
          return res.status(403).json({
            error: 'Forbidden',
            message: 'Your account has been suspended. Please contact your system administrator.'
          });
        }
        if (existing.status === 'INACTIVE' || !existing.is_active) {
          return res.status(403).json({
            error: 'Forbidden',
            message: 'Your account has been deactivated. Please contact your system administrator.'
          });
        }
        if (existing.status === 'PENDING') {
          return res.status(403).json({
            error: 'Forbidden',
            message: 'Account setup is incomplete. Please complete your invitation setup link first.'
          });
        }

        const now = new Date().toISOString();
        await db.execute(
          `UPDATE users
           SET google_subject_id = COALESCE(google_subject_id, ?),
               email_verified = ?,
               email_verified_at = COALESCE(email_verified_at, ?),
               last_login_at = ?,
               updated_at = ?
           WHERE id = ?`,
          [identity.sub, toDbBool(db, true), now, now, now, existing.id]
        );

        const updatedRow = await db.queryOne('SELECT * FROM users WHERE id = ?', [existing.id]);
        const user = await hydrateUser(db, updatedRow!);
        const accessToken = issueAccessToken(user);
        const rawRefresh = await createRefreshToken(db, user.id, req);
        setRefreshCookie(req, res, rawRefresh);

        await writeAuditLog(db, {
          userId: user.id,
          actorName: `${user.firstName} ${user.lastName}`,
          actorRole: user.role,
          targetUserId: user.id,
          action: 'LOGIN_SUCCESS',
          entityType: 'USER',
          entityId: user.id,
          details: 'User authenticated via Google OAuth 2.0',
          ipAddress: getClientIp(req)
        });

        const forcePwChange = Boolean(updatedRow!.password_hash) && user.mustChangePassword;
        const redirectUrl = forcePwChange
          ? '/change-password'
          : ROLE_ROUTES[user.role] || '/access-denied';

        return res.status(200).json({
          success: true,
          token: accessToken,
          user: { ...user, mustChangePassword: forcePwChange },
          role: user.role,
          mustChangePassword: forcePwChange,
          redirectUrl,
          message: 'Signed in with Google'
        });
      }

      // New Google user: strictly assign default PATIENT role (never trust frontend-supplied role)
      if (mode === 'register' && termsAccepted !== true) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'You must accept the Terms & Conditions and HIPAA Privacy Notice to register.'
        });
      }

      let normalizedPhone: string | null = null;
      if (phoneNumber && String(phoneNumber).trim()) {
        normalizedPhone = normalizePhoneE164(String(phoneNumber), countryCode ? String(countryCode) : '+91');
        if (!normalizedPhone) {
          return res.status(400).json({
            error: 'Bad Request',
            message: 'Please provide a valid mobile number with country code.'
          });
        }
        const existingPhone = await db.queryOne('SELECT id FROM users WHERE phone_number = ? AND deleted_at IS NULL', [normalizedPhone]);
        if (existingPhone) {
          return res.status(409).json({
            error: 'Conflict',
            message: 'An account with this mobile number is already registered.'
          });
        }
      }

      const now = new Date().toISOString();
      const userId = crypto.randomUUID();
      const mrn = `MRN-${crypto.randomInt(10000, 99999)}`;
      const username = `pat_${identity.givenName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'user'}_${userId.slice(0, 6)}`;

      await db.execute(
        `INSERT INTO users (
          id, username, email, password_hash, first_name, last_name, role, status,
          phone_number, mrn, email_verified, email_verified_at, phone_verified, phone_verified_at,
          google_subject_id, must_change_password, token_version, is_active, terms_accepted_at, last_login_at, created_at, updated_at
        ) VALUES (?, ?, ?, NULL, ?, ?, 'PATIENT', 'ACTIVE', ?, ?, ?, ?, ?, NULL, ?, 0, 1, 1, ?, ?, ?, ?)`,
        [
          userId,
          username,
          identity.email,
          identity.givenName,
          identity.familyName,
          normalizedPhone,
          mrn,
          toDbBool(db, true),
          now,
          toDbBool(db, false),
          identity.sub,
          now,
          now,
          now,
          now
        ]
      );

      const patientRole = await db.queryOne<{ id: string }>("SELECT id FROM roles WHERE role_name = 'PATIENT'");
      if (patientRole) {
        await db.execute(
          'INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
          [userId, patientRole.id, now]
        );
      }

      const createdRow = await db.queryOne('SELECT * FROM users WHERE id = ?', [userId]);
      const user = await hydrateUser(db, createdRow!);
      const accessToken = issueAccessToken(user);
      const rawRefresh = await createRefreshToken(db, user.id, req);
      setRefreshCookie(req, res, rawRefresh);

      await writeAuditLog(db, {
        userId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: 'PATIENT',
        targetUserId: user.id,
        action: 'PATIENT_GOOGLE_REGISTERED',
        entityType: 'USER',
        entityId: user.id,
        details: 'Patient self-registered via Google OAuth 2.0',
        ipAddress: getClientIp(req)
      });

      return res.status(201).json({
        success: true,
        token: accessToken,
        user,
        role: user.role,
        mustChangePassword: false,
        redirectUrl: ROLE_ROUTES.PATIENT,
        message: 'Patient account created with Google Sign-In.'
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Google authentication failed.' });
    }
  });

  app.post('/api/auth/otp/send', rateLimit(12, 60_000), async (req, res) => {
    try {
      const channel = String(req.body?.channel || 'EMAIL').trim().toUpperCase();
      const identifier = String(req.body?.identifier || '').trim().toLowerCase();

      if (channel !== 'EMAIL') {
        return res.status(400).json({ error: 'Bad Request', message: 'Only Email OTP authentication is supported.' });
      }

      if (!isSmtpConfigured()) {
        return res.status(503).json({
          error: 'Service Unavailable',
          message: 'Email OTP delivery (SMTP) is not configured on the server.'
        });
      }

      if (!identifier || !isValidEmail(identifier)) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'Please enter a valid email address.'
        });
      }

      const cooldownKey = `otp-send:EMAIL:${identifier}`;
      const remaining = checkCooldownRemainingSec(cooldownKey);
      if (remaining > 0) {
        return res.status(429).json({
          error: 'Too Many Requests',
          retryAfterSeconds: remaining,
          message: `Please wait ${remaining} seconds before requesting a new verification code.`
        });
      }
      setCooldown(cooldownKey, RESEND_COOLDOWN_MS);

      const user = await db.queryOne('SELECT * FROM users WHERE LOWER(email) = ? AND deleted_at IS NULL', [identifier]);

      const eligible =
        Boolean(user) &&
        user!.status === 'ACTIVE' &&
        Boolean(user!.is_active) &&
        Boolean(user!.email_verified);

      if (!eligible) {
        if (user) {
          await writeAuditLog(db, {
            targetUserId: user.id,
            action: 'OTP_LOGIN_BLOCKED',
            entityType: 'USER',
            entityId: user.id,
            details: 'Blocked EMAIL OTP send due to account status or unverified email',
            ipAddress: getClientIp(req)
          });
        }
        return res.status(200).json({
          success: true,
          resendCooldownSeconds: 60,
          message: 'If an eligible verified account matches this email, a 6-digit verification code has been sent.'
        });
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      await db.execute(
        `UPDATE otp_challenges
         SET invalidated_at = ?
         WHERE user_id = ? AND channel = 'EMAIL' AND purpose = 'LOGIN' AND used_at IS NULL AND invalidated_at IS NULL`,
        [nowIso, user!.id]
      );

      const challengeId = crypto.randomUUID();
      const otpCode = generateSixDigitOtp();
      const codeHash = hashOtpCode(OTP_HMAC_SECRET, challengeId, 'EMAIL', identifier, otpCode);
      const expiresAt = new Date(nowMs + OTP_TTL_MS).toISOString();
      const resendAt = new Date(nowMs + RESEND_COOLDOWN_MS).toISOString();

      await db.execute(
        `INSERT INTO otp_challenges (
          id, user_id, channel, purpose, target, code_hash, expires_at, attempts, max_attempts, resend_available_at, ip_address, created_at
        ) VALUES (?, ?, 'EMAIL', 'LOGIN', ?, ?, ?, 0, ?, ?, ?, ?)`,
        [challengeId, user!.id, identifier, codeHash, expiresAt, OTP_MAX_ATTEMPTS, resendAt, getClientIp(req), nowIso]
      );

      try {
        await sendEmailMessage({
          to: identifier,
          subject: 'Your AuthFlow AI sign-in code',
          text: `Your AuthFlow AI 6-digit verification code is: ${otpCode}\n\nThis code expires in 5 minutes and is single-use. Never share this code with anyone.`,
          html: `<p>Your <strong>AuthFlow AI</strong> sign-in verification code is:</p><p style="font-size:24px;font-weight:700;letter-spacing:4px;font-family:monospace;">${otpCode}</p><p>This code expires in 5 minutes and can only be used once.</p>`
        });
      } catch {
        await db.execute('UPDATE otp_challenges SET invalidated_at = ? WHERE id = ?', [new Date().toISOString(), challengeId]);
        return res.status(502).json({
          error: 'Bad Gateway',
          message: 'Unable to deliver verification code via email.'
        });
      }

      await writeAuditLog(db, {
        userId: user!.id,
        actorName: `${user!.first_name} ${user!.last_name}`,
        actorRole: user!.role,
        targetUserId: user!.id,
        action: 'OTP_LOGIN_SENT',
        entityType: 'USER',
        entityId: user!.id,
        details: 'Issued 6-digit EMAIL OTP challenge',
        ipAddress: getClientIp(req)
      });

      return res.status(200).json({
        success: true,
        resendCooldownSeconds: 60,
        message: 'If an eligible verified account matches this email, a 6-digit verification code has been sent.'
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to send OTP verification code.' });
    }
  });

  app.post('/api/auth/otp/verify', rateLimit(20, 60_000), async (req, res) => {
    try {
      const channel = String(req.body?.channel || 'EMAIL').trim().toUpperCase();
      const identifier = String(req.body?.identifier || '').trim().toLowerCase();
      const code = String(req.body?.code || '').trim();

      if (channel !== 'EMAIL') {
        return res.status(400).json({ error: 'Bad Request', message: 'Only Email OTP authentication is supported.' });
      }
      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: 'Bad Request', message: 'Please enter a valid 6-digit numeric OTP code.' });
      }
      if (!identifier || !isValidEmail(identifier)) {
        return res.status(400).json({ error: 'Bad Request', message: 'Invalid email address.' });
      }

      const challenge = await db.queryOne(
        `SELECT * FROM otp_challenges
         WHERE channel = 'EMAIL' AND purpose = 'LOGIN' AND target = ?
           AND used_at IS NULL AND invalidated_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
        [identifier]
      );

      if (!challenge) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Invalid or expired verification code.' });
      }

      if (new Date(challenge.expires_at).getTime() < Date.now()) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Verification code has expired. Please request a new code.' });
      }

      if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
        return res.status(429).json({
          error: 'Too Many Requests',
          message: 'Maximum verification attempts exceeded. Please request a new code.'
        });
      }

      const candidateHash = hashOtpCode(OTP_HMAC_SECRET, challenge.id, 'EMAIL', identifier, code);
      if (!verifyOtpHash(challenge.code_hash, candidateHash)) {
        const nextAttempts = Number(challenge.attempts) + 1;
        const locked = nextAttempts >= Number(challenge.max_attempts);
        await db.execute(
          'UPDATE otp_challenges SET attempts = ?, invalidated_at = ? WHERE id = ?',
          [nextAttempts, locked ? new Date().toISOString() : null, challenge.id]
        );
        await writeAuditLog(db, {
          targetUserId: challenge.user_id,
          action: 'OTP_LOGIN_FAILED',
          entityType: 'USER',
          entityId: challenge.user_id,
          details: `Invalid EMAIL OTP attempt (${nextAttempts}/${challenge.max_attempts})`,
          ipAddress: getClientIp(req)
        });
        if (locked) {
          return res.status(429).json({
            error: 'Too Many Requests',
            message: 'Maximum verification attempts exceeded. Please request a new code.'
          });
        }
        return res.status(401).json({ error: 'Unauthorized', message: 'Invalid verification code.' });
      }

      const userRow = await db.queryOne('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [challenge.user_id]);
      if (!userRow) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Account is no longer active.' });
      }
      if (userRow.status === 'SUSPENDED') {
        return res.status(403).json({ error: 'Forbidden', message: 'Your account has been suspended.' });
      }
      if (userRow.status !== 'ACTIVE' || !userRow.is_active) {
        return res.status(403).json({ error: 'Forbidden', message: 'Your account is not active.' });
      }
      if (!userRow.email_verified) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Email verification is incomplete.' });
      }

      const now = new Date().toISOString();
      await db.execute('UPDATE otp_challenges SET used_at = ? WHERE id = ?', [now, challenge.id]);
      await db.execute('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', [now, now, userRow.id]);
      userRow.last_login_at = now;

      const user = await hydrateUser(db, userRow);
      const accessToken = issueAccessToken(user);
      const rawRefresh = await createRefreshToken(db, user.id, req);
      setRefreshCookie(req, res, rawRefresh);

      await writeAuditLog(db, {
        userId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        targetUserId: user.id,
        action: 'LOGIN_SUCCESS',
        entityType: 'USER',
        entityId: user.id,
        details: 'User authenticated via EMAIL OTP',
        ipAddress: getClientIp(req)
      });

      const redirectUrl = user.mustChangePassword
        ? '/change-password'
        : ROLE_ROUTES[user.role] || '/access-denied';

      return res.status(200).json({
        success: true,
        token: accessToken,
        user,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        redirectUrl,
        message: 'OTP verified. Login successful.'
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to verify OTP code.' });
    }
  });

  app.post('/api/auth/login', rateLimit(20, 60_000), async (req, res) => {
    try {
      const { email, password } = req.body || {};
      if (!email || !password) {
        return res.status(400).json({ error: 'Bad Request', message: 'Email and password are required.' });
      }

      const normalizedEmail = String(email).trim().toLowerCase();
      const row = await db.queryOne('SELECT * FROM users WHERE LOWER(email) = ?', [normalizedEmail]);

      if (!row || row.deleted_at) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Invalid email or password.' });
      }

      if (row.status === 'SUSPENDED') {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'Your account has been suspended. Please contact your system administrator.'
        });
      }

      if (row.status === 'INACTIVE' || !row.is_active) {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'Your account has been deactivated. Please contact your system administrator.'
        });
      }

      if (row.status === 'PENDING' || !row.password_hash) {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'Account setup is incomplete. Please use your password setup link to activate your account.'
        });
      }

      const passwordMatches = await bcrypt.compare(String(password), row.password_hash);
      if (!passwordMatches) {
        await writeAuditLog(db, {
          targetUserId: row.id,
          action: 'LOGIN_FAILED',
          entityType: 'USER',
          entityId: row.id,
          details: 'Invalid password attempt',
          ipAddress: getClientIp(req)
        });
        return res.status(401).json({ error: 'Unauthorized', message: 'Invalid email or password.' });
      }

      if (!row.email_verified) {
        await writeAuditLog(db, {
          targetUserId: row.id,
          action: 'LOGIN_BLOCKED_UNVERIFIED_EMAIL',
          entityType: 'USER',
          entityId: row.id,
          details: 'Login blocked until email verification is completed',
          ipAddress: getClientIp(req)
        });
        return res.status(401).json({
          error: 'Unauthorized',
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Please verify your email address before signing in.'
        });
      }

      const now = new Date().toISOString();
      await db.execute('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', [now, now, row.id]);
      row.last_login_at = now;

      const user = await hydrateUser(db, row);
      const accessToken = issueAccessToken(user);
      const rawRefresh = await createRefreshToken(db, user.id, req);
      setRefreshCookie(req, res, rawRefresh);

      await writeAuditLog(db, {
        userId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        targetUserId: user.id,
        action: 'LOGIN_SUCCESS',
        entityType: 'USER',
        entityId: user.id,
        details: 'User authenticated via credentials',
        ipAddress: getClientIp(req)
      });

      const redirectUrl = user.mustChangePassword
        ? '/change-password'
        : ROLE_ROUTES[user.role] || '/access-denied';

      return res.status(200).json({
        success: true,
        token: accessToken,
        user,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        redirectUrl,
        message: 'Login successful'
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Authentication service failed.' });
    }
  });

  app.post('/api/auth/refresh', async (req, res) => {
    try {
      if (!verifySameOriginOrAllowlisted(req) || req.headers['x-requested-with'] !== 'XMLHttpRequest') {
        return res.status(403).json({ error: 'Forbidden', message: 'Invalid refresh request origin.' });
      }

      const cookies = parseCookies(req.headers.cookie);
      const rawRefresh = cookies[REFRESH_COOKIE_NAME];
      if (!rawRefresh) {
        return res.status(401).json({ error: 'Unauthorized', message: 'No active session.' });
      }

      const tokenHash = sha256Hex(rawRefresh);
      const tokenRow = await db.queryOne('SELECT * FROM refresh_tokens WHERE token_hash = ?', [tokenHash]);
      if (!tokenRow || tokenRow.revoked_at || new Date(tokenRow.expires_at).getTime() < Date.now()) {
        clearRefreshCookie(req, res);
        return res.status(401).json({ error: 'Unauthorized', message: 'Session expired or revoked.' });
      }

      const userRow = await db.queryOne('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [tokenRow.user_id]);
      if (!userRow || userRow.status !== 'ACTIVE' || !userRow.is_active) {
        clearRefreshCookie(req, res);
        return res.status(403).json({ error: 'Forbidden', message: 'Account is not active.' });
      }

      const nextRaw = await createRefreshToken(db, userRow.id, req);
      await db.execute(
        'UPDATE refresh_tokens SET revoked_at = ?, replaced_by_token_hash = ? WHERE id = ?',
        [new Date().toISOString(), sha256Hex(nextRaw), tokenRow.id]
      );
      setRefreshCookie(req, res, nextRaw);

      const user = await hydrateUser(db, userRow);
      const accessToken = issueAccessToken(user);
      const redirectUrl = user.mustChangePassword
        ? '/change-password'
        : ROLE_ROUTES[user.role] || '/access-denied';

      return res.status(200).json({
        success: true,
        token: accessToken,
        user,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        redirectUrl
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to refresh session.' });
    }
  });

  app.post('/api/auth/logout', async (req: AuthedRequest, res) => {
    try {
      if (!verifySameOriginOrAllowlisted(req)) {
        return res.status(403).json({ error: 'Forbidden', message: 'Invalid origin' });
      }
      const cookies = parseCookies(req.headers.cookie);
      const rawRefresh = cookies[REFRESH_COOKIE_NAME];
      let actorId: string | null = null;

      if (rawRefresh) {
        const tokenHash = sha256Hex(rawRefresh);
        const tokenRow = await db.queryOne<{ user_id: string }>('SELECT user_id FROM refresh_tokens WHERE token_hash = ?', [tokenHash]);
        if (tokenRow) {
          actorId = tokenRow.user_id;
          await db.execute('UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ?', [new Date().toISOString(), tokenHash]);
        }
      }

      const authHeader = req.headers.authorization;
      const bearer = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      if (bearer) {
        try {
          const payload = jwt.verify(bearer, JWT_SECRET) as { sub: string };
          actorId = payload.sub;
        } catch {
          // ignore expired bearer on logout
        }
      }

      if (actorId) {
        const userRow = await db.queryOne('SELECT id, first_name, last_name, role, token_version FROM users WHERE id = ?', [actorId]);
        if (userRow) {
          await db.execute('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [actorId]);
          await revokeAllUserRefreshTokens(db, actorId);
          await writeAuditLog(db, {
            userId: actorId,
            actorName: `${userRow.first_name} ${userRow.last_name}`,
            actorRole: userRow.role,
            targetUserId: actorId,
            action: 'LOGOUT',
            entityType: 'USER',
            entityId: actorId,
            details: 'User logged out and all active sessions revoked',
            ipAddress: getClientIp(req)
          });
        }
      }

      clearRefreshCookie(req, res);
      return res.status(200).json({ success: true, message: 'Logged out successfully' });
    } catch {
      clearRefreshCookie(req, res);
      return res.status(200).json({ success: true, message: 'Logged out successfully' });
    }
  });

  app.post('/api/auth/forgot-password', rateLimit(10, 60_000), async (req, res) => {
    try {
      const { email } = req.body || {};
      if (!email || !isValidEmail(String(email).trim())) {
        return res.status(400).json({ error: 'Bad Request', message: 'Please provide a valid email address.' });
      }
      const normalizedEmail = String(email).trim().toLowerCase();
      const user = await db.queryOne('SELECT * FROM users WHERE LOWER(email) = ? AND deleted_at IS NULL', [normalizedEmail]);

      if (user && user.status !== 'SUSPENDED' && user.status !== 'INACTIVE') {
        const rawToken = generateSecureToken();
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
        await db.execute(
          `INSERT INTO password_reset_tokens (id, user_id, token_hash, token_type, expires_at, created_at)
           VALUES (?, ?, ?, 'PASSWORD_RESET', ?, ?)`,
          [crypto.randomUUID(), user.id, sha256Hex(rawToken), expiresAt, now.toISOString()]
        );

        if (isSmtpConfigured()) {
          const baseUrl = await getFrontendBaseUrl(req);
          const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
          try {
            await sendEmailMessage({
              to: user.email,
              subject: 'AuthFlow AI Password Reset Request',
              text: `Hello ${user.first_name},\n\nUse this single-use link to reset your AuthFlow AI password (valid for 15 minutes):\n${resetUrl}\n\nIf you did not request a password reset, please ignore this email.`,
              html: `<p>Hello ${user.first_name},</p><p>Click the link below to reset your <strong>AuthFlow AI</strong> password (valid for 15 minutes):</p><p><a href="${resetUrl}" style="display:inline-block;padding:10px 18px;background:#0d9488;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Reset Password</a></p>`
            });
          } catch {
            // Do not expose SMTP state in forgot-password response
          }
        }

        await writeAuditLog(db, {
          userId: user.id,
          actorName: `${user.first_name} ${user.last_name}`,
          actorRole: user.role,
          targetUserId: user.id,
          action: 'PASSWORD_RESET_REQUESTED',
          entityType: 'USER',
          entityId: user.id,
          details: 'Self-service password reset token issued (15 min expiry)',
          ipAddress: getClientIp(req)
        });
      }

      // Generic message prevents account enumeration; never returns token in HTTP response
      return res.status(200).json({
        success: true,
        message: 'If an active account exists for that email address, password reset instructions have been issued.'
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to process password reset request.' });
    }
  });

  app.post('/api/auth/reset-password', rateLimit(10, 60_000), async (req, res) => {
    try {
      const { token, newPassword } = req.body || {};
      if (!token || !newPassword) {
        return res.status(400).json({ error: 'Bad Request', message: 'Reset token and new password are required.' });
      }
      if (!isStrongPassword(String(newPassword))) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.'
        });
      }

      const tokenHash = sha256Hex(String(token).trim());
      const tokenRow = await db.queryOne('SELECT * FROM password_reset_tokens WHERE token_hash = ?', [tokenHash]);
      if (!tokenRow || tokenRow.used_at || new Date(tokenRow.expires_at).getTime() < Date.now()) {
        return res.status(400).json({ error: 'Bad Request', message: 'Invalid or expired password reset link.' });
      }

      const user = await db.queryOne('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [tokenRow.user_id]);
      if (!user || user.status === 'SUSPENDED' || user.status === 'INACTIVE') {
        return res.status(403).json({ error: 'Forbidden', message: 'This account is not eligible for password reset.' });
      }

      const now = new Date().toISOString();
      const nextHash = await bcrypt.hash(String(newPassword), 12);
      const nextStatus = user.status === 'PENDING' ? 'ACTIVE' : user.status;

      await db.execute(
        `UPDATE users
         SET password_hash = ?, must_change_password = 0, status = ?, is_active = 1,
             email_verified = ?, email_verified_at = COALESCE(email_verified_at, ?),
             token_version = token_version + 1, terms_accepted_at = COALESCE(terms_accepted_at, ?), updated_at = ?
         WHERE id = ?`,
        [nextHash, nextStatus, toDbBool(db, true), now, now, now, user.id]
      );
      await db.execute('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?', [now, tokenRow.id]);
      await revokeAllUserRefreshTokens(db, user.id);

      await writeAuditLog(db, {
        userId: user.id,
        actorName: `${user.first_name} ${user.last_name}`,
        actorRole: user.role,
        targetUserId: user.id,
        action: 'PASSWORD_RESET_COMPLETED',
        entityType: 'USER',
        entityId: user.id,
        details: 'Password updated via one-time token and all prior sessions revoked',
        ipAddress: getClientIp(req)
      });

      return res.status(200).json({
        success: true,
        message: 'Password has been set successfully. Please login with your credentials.'
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to reset password.' });
    }
  });

  app.post('/api/auth/change-password', authenticateToken, async (req: AuthedRequest, res) => {
    try {
      const authUser = req.authUser!;
      const { currentPassword, newPassword } = req.body || {};

      if (!isStrongPassword(String(newPassword || ''))) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.'
        });
      }

      const row = await db.queryOne('SELECT * FROM users WHERE id = ?', [authUser.id]);
      if (!row) {
        return res.status(404).json({ error: 'Not Found', message: 'User not found.' });
      }

      if (!authUser.mustChangePassword) {
        const valid = currentPassword && row.password_hash ? await bcrypt.compare(String(currentPassword), row.password_hash) : false;
        if (!valid) {
          return res.status(400).json({ error: 'Bad Request', message: 'Current password is incorrect.' });
        }
      }

      const now = new Date().toISOString();
      const nextHash = await bcrypt.hash(String(newPassword), 12);
      await db.execute(
        'UPDATE users SET password_hash = ?, must_change_password = 0, token_version = token_version + 1, updated_at = ? WHERE id = ?',
        [nextHash, now, authUser.id]
      );
      await revokeAllUserRefreshTokens(db, authUser.id);

      const updatedRow = await db.queryOne('SELECT * FROM users WHERE id = ?', [authUser.id]);
      const updatedUser = await hydrateUser(db, updatedRow!);
      const accessToken = issueAccessToken(updatedUser);
      const rawRefresh = await createRefreshToken(db, updatedUser.id, req);
      setRefreshCookie(req, res, rawRefresh);

      await writeAuditLog(db, {
        userId: updatedUser.id,
        actorName: `${updatedUser.firstName} ${updatedUser.lastName}`,
        actorRole: updatedUser.role,
        targetUserId: updatedUser.id,
        action: 'PASSWORD_CHANGED',
        entityType: 'USER',
        entityId: updatedUser.id,
        details: 'User changed account password and rotated session',
        ipAddress: getClientIp(req)
      });

      return res.status(200).json({
        success: true,
        token: accessToken,
        user: updatedUser,
        role: updatedUser.role,
        mustChangePassword: false,
        redirectUrl: ROLE_ROUTES[updatedUser.role] || '/access-denied',
        message: 'Password updated successfully.'
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to update password.' });
    }
  });

  app.get('/api/auth/me', authenticateToken, (req: AuthedRequest, res) => {
    return res.status(200).json(req.authUser);
  });

  app.get('/api/auth/verify-role/:requiredRole', authenticateToken, (req: AuthedRequest, res) => {
    const requiredRole = String(req.params.requiredRole || '').toUpperCase();
    const userRole = req.authUser!.role;
    if (userRole === requiredRole || userRole === 'ADMIN') {
      return res.status(200).json({ authorized: true, userRole, requiredRole });
    }
    return res.status(403).json({
      error: 'Forbidden',
      message: `Access Denied: ${userRole} cannot access ${requiredRole} resources.`
    });
  });

  // ============================================================
  // ADMIN GOVERNANCE ENDPOINTS (/api/admin/**)
  // ============================================================

  app.get('/api/admin/stats', authenticateToken, requireRole('ADMIN'), async (_req, res) => {
    const users = await db.queryAll<{ role: string; status: string }>(
      'SELECT role, status FROM users WHERE deleted_at IS NULL'
    );
    const roleCounts: Record<string, number> = {};
    let activeUsers = 0;
    let suspendedUsers = 0;
    let inactiveUsers = 0;
    let pendingUsers = 0;

    for (const u of users) {
      roleCounts[u.role] = (roleCounts[u.role] || 0) + 1;
      if (u.status === 'ACTIVE') activeUsers++;
      else if (u.status === 'SUSPENDED') suspendedUsers++;
      else if (u.status === 'INACTIVE') inactiveUsers++;
      else if (u.status === 'PENDING') pendingUsers++;
    }

    const recentActivity = await db.queryAll(
      'SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 10'
    );

    return res.json({
      totalUsers: users.length,
      activeUsers,
      suspendedUsers,
      inactiveUsers,
      pendingUsers,
      roleDistribution: Object.entries(roleCounts).map(([role, count]) => ({ role, count })),
      recentActivity
    });
  });

  app.get('/api/admin/users', authenticateToken, requireRole('ADMIN'), async (req, res) => {
    const search = String(req.query.search || '').trim().toLowerCase();
    const roleFilter = String(req.query.role || '').trim().toUpperCase();
    const statusFilter = String(req.query.status || '').trim().toUpperCase();
    const sortByParam = String(req.query.sortBy || 'createdAt');
    const sortDirParam = String(req.query.sortDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const page = Math.max(0, Number(req.query.page || 0));
    const size = Math.min(100, Math.max(1, Number(req.query.size || 20)));

    const sortColumnMap: Record<string, string> = {
      createdAt: 'created_at',
      lastLoginAt: 'last_login_at',
      firstName: 'first_name',
      email: 'email',
      role: 'role',
      status: 'status'
    };
    const sortCol = sortColumnMap[sortByParam] || 'created_at';

    const whereClauses = ['deleted_at IS NULL'];
    const params: any[] = [];

    if (roleFilter && roleFilter !== 'ALL') {
      whereClauses.push('UPPER(role) = ?');
      params.push(roleFilter);
    }
    if (statusFilter && statusFilter !== 'ALL') {
      whereClauses.push('UPPER(status) = ?');
      params.push(statusFilter);
    }
    if (search) {
      whereClauses.push('(LOWER(email) LIKE ? OR LOWER(first_name) LIKE ? OR LOWER(last_name) LIKE ? OR LOWER(COALESCE(organization, \'\')) LIKE ?)');
      const pat = `%${search}%`;
      params.push(pat, pat, pat, pat);
    }

    const whereSql = whereClauses.join(' AND ');
    const countRow = await db.queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM users WHERE ${whereSql}`, params);
    const totalElements = countRow ? Number(countRow.cnt) : 0;

    const rows = await db.queryAll(
      `SELECT * FROM users WHERE ${whereSql} ORDER BY ${sortCol} ${sortDirParam} LIMIT ? OFFSET ?`,
      [...params, size, page * size]
    );

    const content = await Promise.all(rows.map(r => hydrateUser(db, r)));
    return res.json({
      content,
      totalElements,
      totalPages: Math.max(1, Math.ceil(totalElements / size)),
      page,
      size
    });
  });

  app.get('/api/admin/users/:id', authenticateToken, requireRole('ADMIN'), async (req, res) => {
    const row = await db.queryOne('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
    if (!row) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found.' });
    }
    return res.json(await hydrateUser(db, row));
  });

  app.post('/api/admin/users', authenticateToken, requireRole('ADMIN'), async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const { firstName, lastName, email, phoneNumber, role, organization } = req.body || {};
      if (!firstName?.trim() || !lastName?.trim() || !email?.trim() || !phoneNumber?.trim() || !role?.trim()) {
        return res.status(400).json({ error: 'Bad Request', message: 'First name, last name, email, phone number, and role are required.' });
      }
      const normalizedEmail = String(email).trim().toLowerCase();
      if (!isValidEmail(normalizedEmail)) {
        return res.status(400).json({ error: 'Bad Request', message: 'Please provide a valid email address.' });
      }
      if (!isValidPhone(String(phoneNumber).trim())) {
        return res.status(400).json({ error: 'Bad Request', message: 'Please provide a valid phone number.' });
      }

      const existing = await db.queryOne('SELECT id FROM users WHERE LOWER(email) = ?', [normalizedEmail]);
      if (existing) {
        return res.status(409).json({ error: 'Conflict', message: 'An account with this email already exists.' });
      }

      const normalizedRole = String(role).trim().toUpperCase();
      const roleRow = await db.queryOne<{ id: string; role_name: string }>(
        'SELECT id, role_name FROM roles WHERE UPPER(role_name) = ?',
        [normalizedRole]
      );
      if (!roleRow) {
        return res.status(400).json({ error: 'Bad Request', message: `Unknown role: ${normalizedRole}` });
      }

      const now = new Date().toISOString();
      const newUserId = crypto.randomUUID();
      const username = `${normalizedEmail.split('@')[0].replace(/[^a-z0-9]/gi, '_')}_${newUserId.slice(0, 5)}`;

      const normalizedPhone = normalizePhoneE164(String(phoneNumber), '+91') || String(phoneNumber).trim();

      await db.execute(
        `INSERT INTO users (
          id, username, email, password_hash, first_name, last_name, role, status,
          organization, phone_number, must_change_password, token_version, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, 'PENDING', ?, ?, 1, 1, 0, ?, ?)`,
        [
          newUserId,
          username,
          normalizedEmail,
          firstName.trim(),
          lastName.trim(),
          roleRow.role_name,
          organization ? String(organization).trim() : null,
          normalizedPhone,
          now,
          now
        ]
      );

      await db.execute(
        'INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
        [newUserId, roleRow.id, actor.id, now]
      );

      const rawSetupToken = generateSecureToken();
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      await db.execute(
        `INSERT INTO password_reset_tokens (id, user_id, token_hash, token_type, expires_at, created_by, created_at)
         VALUES (?, ?, ?, 'INVITE_SETUP', ?, ?, ?)`,
        [crypto.randomUUID(), newUserId, sha256Hex(rawSetupToken), expiresAt, actor.id, now]
      );

      await writeAuditLog(db, {
        userId: actor.id,
        actorName: `${actor.firstName} ${actor.lastName}`,
        actorRole: actor.role,
        targetUserId: newUserId,
        action: 'ADMIN_USER_CREATED',
        entityType: 'USER',
        entityId: newUserId,
        details: `Provisioned ${roleRow.role_name} invitation for ${normalizedEmail}`,
        ipAddress: getClientIp(req)
      });

      const createdRow = await db.queryOne('SELECT * FROM users WHERE id = ?', [newUserId]);
      const baseUrl = await getFrontendBaseUrl(req);
      return res.status(201).json({
        user: await hydrateUser(db, createdRow!),
        setupLink: `${baseUrl}/reset-password?token=${rawSetupToken}`
      });
    } catch {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Unable to provision user account.' });
    }
  });

  app.put('/api/admin/users/:id', authenticateToken, requireRole('ADMIN'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const target = await db.queryOne('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
    if (!target) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found.' });
    }
    const { firstName, lastName, phoneNumber, organization } = req.body || {};
    if (!firstName?.trim() || !lastName?.trim() || !phoneNumber?.trim()) {
      return res.status(400).json({ error: 'Bad Request', message: 'First name, last name, and phone number are required.' });
    }
    const normalizedPhone = normalizePhoneE164(String(phoneNumber), '+91') || String(phoneNumber).trim();
    const now = new Date().toISOString();
    await db.execute(
      `UPDATE users
       SET first_name = ?, last_name = ?, phone_number = ?, organization = ?, updated_at = ?
       WHERE id = ?`,
      [
        firstName.trim(),
        lastName.trim(),
        normalizedPhone,
        organization ? String(organization).trim() : null,
        now,
        target.id
      ]
    );
    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      targetUserId: target.id,
      action: 'ADMIN_USER_UPDATED',
      entityType: 'USER',
      entityId: target.id,
      details: 'Updated user profile details',
      ipAddress: getClientIp(req)
    });
    const updated = await db.queryOne('SELECT * FROM users WHERE id = ?', [target.id]);
    return res.json(await hydrateUser(db, updated!));
  });

  app.patch('/api/admin/users/:id/role', authenticateToken, requireRole('ADMIN'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const targetId = req.params.id;
    if (targetId === actor.id) {
      return res.status(403).json({ error: 'Forbidden', message: 'Administrators cannot modify their own role.' });
    }

    const target = await db.queryOne('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [targetId]);
    if (!target) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found.' });
    }

    const nextRole = String(req.body?.role || '').trim().toUpperCase();
    const roleRow = await db.queryOne<{ id: string; role_name: string }>('SELECT id, role_name FROM roles WHERE UPPER(role_name) = ?', [nextRole]);
    if (!roleRow) {
      return res.status(400).json({ error: 'Bad Request', message: `Invalid role: ${nextRole}` });
    }

    if (target.role === 'ADMIN' && roleRow.role_name !== 'ADMIN' && target.status === 'ACTIVE') {
      const activeAdmins = await db.queryOne<{ cnt: number }>(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND deleted_at IS NULL"
      );
      if (!activeAdmins || Number(activeAdmins.cnt) <= 1) {
        return res.status(409).json({ error: 'Conflict', message: 'Cannot demote the last active administrator.' });
      }
    }

    const now = new Date().toISOString();
    await db.execute('UPDATE users SET role = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?', [roleRow.role_name, now, target.id]);
    await db.execute('DELETE FROM user_roles WHERE user_id = ?', [target.id]);
    await db.execute('INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)', [target.id, roleRow.id, actor.id, now]);
    await revokeAllUserRefreshTokens(db, target.id);

    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      targetUserId: target.id,
      action: 'USER_ROLE_CHANGED',
      entityType: 'USER',
      entityId: target.id,
      details: `Role changed from ${target.role} to ${roleRow.role_name}`,
      ipAddress: getClientIp(req)
    });

    const updated = await db.queryOne('SELECT * FROM users WHERE id = ?', [target.id]);
    return res.json(await hydrateUser(db, updated!));
  });

  app.patch('/api/admin/users/:id/status', authenticateToken, requireRole('ADMIN'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const targetId = req.params.id;
    const nextStatus = String(req.body?.status || '').trim().toUpperCase() as AccountStatus;
    const reason = req.body?.reason ? String(req.body.reason).trim() : null;

    if (!['ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Bad Request', message: 'Invalid account status.' });
    }
    if (targetId === actor.id && nextStatus !== 'ACTIVE') {
      return res.status(403).json({ error: 'Forbidden', message: 'Administrators cannot suspend or deactivate their own account.' });
    }

    const target = await db.queryOne('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [targetId]);
    if (!target) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found.' });
    }

    if (target.role === 'ADMIN' && target.status === 'ACTIVE' && nextStatus !== 'ACTIVE') {
      const activeAdmins = await db.queryOne<{ cnt: number }>(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND deleted_at IS NULL"
      );
      if (!activeAdmins || Number(activeAdmins.cnt) <= 1) {
        return res.status(409).json({ error: 'Conflict', message: 'Cannot disable the last active administrator.' });
      }
    }

    const now = new Date().toISOString();
    const isActiveInt = nextStatus === 'ACTIVE' ? 1 : 0;
    const bumpVersion = nextStatus === 'SUSPENDED' || nextStatus === 'INACTIVE' ? 1 : 0;
    await db.execute(
      `UPDATE users SET status = ?, is_active = ?, token_version = token_version + ?, updated_at = ? WHERE id = ?`,
      [nextStatus, isActiveInt, bumpVersion, now, target.id]
    );
    if (bumpVersion) {
      await revokeAllUserRefreshTokens(db, target.id);
    }

    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      targetUserId: target.id,
      action: 'USER_STATUS_CHANGED',
      entityType: 'USER',
      entityId: target.id,
      details: `Account status changed from ${target.status} to ${nextStatus}`,
      reason,
      ipAddress: getClientIp(req)
    });

    const updated = await db.queryOne('SELECT * FROM users WHERE id = ?', [target.id]);
    return res.json(await hydrateUser(db, updated!));
  });

  app.post('/api/admin/users/:id/reset-password', authenticateToken, requireRole('ADMIN'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const target = await db.queryOne('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
    if (!target) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found.' });
    }

    const forceChange = req.body?.forceChangeOnLogin !== false;
    const now = new Date().toISOString();
    await db.execute(
      'UPDATE users SET must_change_password = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?',
      [forceChange ? 1 : 0, now, target.id]
    );
    await revokeAllUserRefreshTokens(db, target.id);

    const rawToken = generateSecureToken();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await db.execute(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, token_type, expires_at, created_by, created_at)
       VALUES (?, ?, ?, 'ADMIN_RESET', ?, ?, ?)`,
      [crypto.randomUUID(), target.id, sha256Hex(rawToken), expiresAt, actor.id, now]
    );

    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      targetUserId: target.id,
      action: 'ADMIN_PASSWORD_RESET_INITIATED',
      entityType: 'USER',
      entityId: target.id,
      details: `Admin initiated password reset (forceChangeOnLogin=${forceChange}) and revoked active sessions`,
      ipAddress: getClientIp(req)
    });

    const baseUrl = await getFrontendBaseUrl(req);
    return res.json({
      success: true,
      resetLink: `${baseUrl}/reset-password?token=${rawToken}`,
      message: 'One-time password reset link generated and all active sessions revoked.'
    });
  });

  app.delete('/api/admin/users/:id', authenticateToken, requireRole('ADMIN'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const targetId = req.params.id;
    if (targetId === actor.id) {
      return res.status(403).json({ error: 'Forbidden', message: 'Administrators cannot deactivate their own account.' });
    }

    const target = await db.queryOne('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [targetId]);
    if (!target) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found.' });
    }

    if (target.role === 'ADMIN' && target.status === 'ACTIVE') {
      const activeAdmins = await db.queryOne<{ cnt: number }>(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND deleted_at IS NULL"
      );
      if (!activeAdmins || Number(activeAdmins.cnt) <= 1) {
        return res.status(409).json({ error: 'Conflict', message: 'Cannot deactivate the last active administrator.' });
      }
    }

    const now = new Date().toISOString();
    await db.execute(
      "UPDATE users SET status = 'INACTIVE', is_active = 0, deleted_at = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?",
      [now, now, target.id]
    );
    await revokeAllUserRefreshTokens(db, target.id);

    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      targetUserId: target.id,
      action: 'USER_SOFT_DELETED',
      entityType: 'USER',
      entityId: target.id,
      details: 'User account soft-deleted and sessions revoked',
      ipAddress: getClientIp(req)
    });

    return res.json({ success: true, message: 'User deactivated safely.' });
  });

  app.get('/api/admin/roles', authenticateToken, requireRole('ADMIN'), async (_req, res) => {
    const roles = await db.queryAll('SELECT * FROM roles ORDER BY is_system DESC, role_name ASC');
    const result = [];
    for (const r of roles) {
      const perms = await db.queryAll<{ permission_name: string }>(
        `SELECT p.permission_name FROM permissions p
         JOIN role_permissions rp ON rp.permission_id = p.id
         WHERE rp.role_id = ? ORDER BY p.permission_name ASC`,
        [r.id]
      );
      const countRow = await db.queryOne<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM users WHERE UPPER(role) = UPPER(?) AND deleted_at IS NULL',
        [r.role_name]
      );
      result.push({
        id: r.id,
        roleName: r.role_name,
        description: r.description,
        isSystem: Boolean(r.is_system),
        permissions: perms.map(p => p.permission_name),
        userCount: countRow ? Number(countRow.cnt) : 0
      });
    }
    return res.json(result);
  });

  app.post('/api/admin/roles', authenticateToken, requireRole('ADMIN'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const { roleName, description, permissions } = req.body || {};
    if (!roleName?.trim()) {
      return res.status(400).json({ error: 'Bad Request', message: 'Role name is required.' });
    }
    const normalized = String(roleName).trim().toUpperCase().replace(/\s+/g, '_');
    const existing = await db.queryOne('SELECT id FROM roles WHERE UPPER(role_name) = ?', [normalized]);
    if (existing) {
      return res.status(409).json({ error: 'Conflict', message: 'Role already exists.' });
    }

    const now = new Date().toISOString();
    const roleId = crypto.randomUUID();
    await db.execute(
      'INSERT INTO roles (id, role_name, description, is_system, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)',
      [roleId, normalized, description || '', now, now]
    );

    if (Array.isArray(permissions)) {
      for (const permName of permissions) {
        const perm = await db.queryOne<{ id: string }>('SELECT id FROM permissions WHERE permission_name = ?', [permName]);
        if (perm) {
          await db.execute('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?) ON CONFLICT DO NOTHING', [roleId, perm.id]);
        }
      }
    }

    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      action: 'ROLE_CREATED',
      entityType: 'ROLE',
      entityId: roleId,
      details: `Created custom role ${normalized}`,
      ipAddress: getClientIp(req)
    });

    return res.status(201).json({
      id: roleId,
      roleName: normalized,
      description: description || '',
      isSystem: false,
      permissions: Array.isArray(permissions) ? permissions : [],
      userCount: 0
    });
  });

  app.put('/api/admin/roles/:id/permissions', authenticateToken, requireRole('ADMIN'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const role = await db.queryOne('SELECT * FROM roles WHERE id = ?', [req.params.id]);
    if (!role) {
      return res.status(404).json({ error: 'Not Found', message: 'Role not found.' });
    }
    const permissions: string[] = Array.isArray(req.body?.permissions) ? req.body.permissions : [];
    if (role.role_name === 'ADMIN') {
      for (const corePerm of CORE_ADMIN_PERMISSIONS) {
        if (!permissions.includes(corePerm)) {
          return res.status(409).json({
            error: 'Conflict',
            message: `Core administrative permission '${corePerm}' cannot be removed from ADMIN.`
          });
        }
      }
    }

    await db.execute('DELETE FROM role_permissions WHERE role_id = ?', [role.id]);
    for (const permName of permissions) {
      const perm = await db.queryOne<{ id: string }>('SELECT id FROM permissions WHERE permission_name = ?', [permName]);
      if (perm) {
        await db.execute('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?) ON CONFLICT DO NOTHING', [role.id, perm.id]);
      }
    }
    await db.execute('UPDATE roles SET updated_at = ? WHERE id = ?', [new Date().toISOString(), role.id]);

    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      action: 'ROLE_PERMISSIONS_UPDATED',
      entityType: 'ROLE',
      entityId: role.id,
      details: `Updated permissions for ${role.role_name} (${permissions.length} permissions assigned)`,
      ipAddress: getClientIp(req)
    });

    return res.json({
      id: role.id,
      roleName: role.role_name,
      description: role.description,
      isSystem: Boolean(role.is_system),
      permissions
    });
  });

  app.get('/api/admin/permissions', authenticateToken, requireRole('ADMIN'), async (_req, res) => {
    const rows = await db.queryAll('SELECT * FROM permissions ORDER BY module ASC, permission_name ASC');
    return res.json(
      rows.map(r => ({
        id: r.id,
        permissionName: r.permission_name,
        module: r.module,
        description: r.description
      }))
    );
  });

  app.get('/api/admin/audit-logs', authenticateToken, requireRole('ADMIN'), async (req, res) => {
    const search = String(req.query.search || '').trim().toLowerCase();
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));
    const rows = search
      ? await db.queryAll(
          `SELECT * FROM audit_logs
           WHERE LOWER(action) LIKE ? OR LOWER(COALESCE(details, '')) LIKE ? OR LOWER(COALESCE(actor_name, '')) LIKE ?
           ORDER BY timestamp DESC LIMIT ?`,
          [`%${search}%`, `%${search}%`, `%${search}%`, limit]
        )
      : await db.queryAll('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT ?', [limit]);

    return res.json(
      rows.map(r => ({
        id: r.id,
        userId: r.user_id,
        userName: r.actor_name || 'System',
        role: r.actor_role || 'SYSTEM',
        targetUserId: r.target_user_id,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id || 'SYS',
        summary: r.details || r.reason || r.action,
        reason: r.reason,
        ipAddress: r.ip_address || '127.0.0.1',
        timestamp: r.timestamp
      }))
    );
  });

  app.get('/api/admin/settings', authenticateToken, requireRole('ADMIN'), async (_req, res) => {
    const rows = await db.queryAll<{ setting_key: string; value_json: string }>('SELECT setting_key, value_json FROM system_settings');
    const map: Record<string, any> = {};
    for (const r of rows) {
      map[r.setting_key] = JSON.parse(r.value_json);
    }
    return res.json(map);
  });

  app.put('/api/admin/settings', authenticateToken, requireRole('ADMIN'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const now = new Date().toISOString();
    const allowedKeys = ['queueRules', 'slaRules', 'securityPolicy'];
    for (const key of allowedKeys) {
      if (req.body?.[key]) {
        await db.execute(
          `INSERT INTO system_settings (setting_key, value_json, updated_by, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT (setting_key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
          [key, JSON.stringify(req.body[key]), actor.id, now]
        );
      }
    }
    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      action: 'SYSTEM_SETTINGS_UPDATED',
      entityType: 'SETTINGS',
      details: 'Updated platform queue, SLA, or security configuration',
      ipAddress: getClientIp(req)
    });
    return res.json({ success: true, message: 'Settings updated.' });
  });

  // ============================================================
  // PROTECTED CLINICAL AUTHORIZATIONS & WORKFLOW ENDPOINTS
  // ============================================================

  app.get('/api/settings/queue-sla', authenticateToken, async (_req, res) => {
    const rows = await db.queryAll<{ setting_key: string; value_json: string }>(
      "SELECT setting_key, value_json FROM system_settings WHERE setting_key IN ('queueRules', 'slaRules')"
    );
    const result: Record<string, any> = {};
    for (const r of rows) {
      result[r.setting_key] = JSON.parse(r.value_json);
    }
    return res.json(result);
  });

  app.get('/api/authorizations', authenticateToken, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const rows = await db.queryAll<{
      id: string;
      patient_email: string | null;
      patient_user_id: string | null;
      data_json: string;
    }>('SELECT id, patient_email, patient_user_id, data_json FROM authorizations ORDER BY priority_score DESC, updated_at DESC');

    const parsed = rows
      .filter(r => {
        if (user.role === 'PATIENT') {
          const d = JSON.parse(r.data_json);
          return (
            r.patient_user_id === user.id ||
            (r.patient_email && r.patient_email.toLowerCase() === user.email.toLowerCase()) ||
            (user.mrn && d.patientMrn === user.mrn) ||
            d.patientName?.toLowerCase() === `${user.firstName} ${user.lastName}`.toLowerCase()
          );
        }
        return true;
      })
      .map(r => JSON.parse(r.data_json));

    return res.json(parsed);
  });

  app.get('/api/authorizations/:id', authenticateToken, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const row = await db.queryOne<{ patient_email: string | null; patient_user_id: string | null; data_json: string }>(
      'SELECT patient_email, patient_user_id, data_json FROM authorizations WHERE id = ?',
      [req.params.id]
    );
    if (!row) {
      return res.status(404).json({ error: 'Not Found', message: 'Authorization request not found.' });
    }
    const data = JSON.parse(row.data_json);
    if (user.role === 'PATIENT') {
      const owns =
        row.patient_user_id === user.id ||
        (row.patient_email && row.patient_email.toLowerCase() === user.email.toLowerCase()) ||
        (user.mrn && data.patientMrn === user.mrn);
      if (!owns) {
        return res.status(403).json({ error: 'Forbidden', message: 'Patients can only view their own authorization requests.' });
      }
    }
    return res.json(data);
  });

  app.post('/api/authorizations', authenticateToken, requireRole('DOCTOR', 'HOSPITAL_STAFF', 'ADMIN'), async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const payload = req.body || {};
    const now = new Date().toISOString();
    const id = payload.id || `pa-${Date.now()}`;
    const paNumber = payload.paNumber || `PA-${Math.floor(10011 + Math.random() * 89900)}`;

    const record = {
      ...payload,
      id,
      paNumber,
      doctorId: user.id,
      doctorName: payload.doctorName || `${user.firstName} ${user.lastName}`,
      requestedDate: payload.requestedDate || now,
      status: payload.status || 'SUBMITTED'
    };

    await db.execute(
      `INSERT INTO authorizations (
        id, pa_number, patient_email, patient_user_id, doctor_user_id, status, urgency, priority, priority_score, data_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        paNumber,
        payload.patientEmail || null,
        payload.patientUserId || null,
        user.id,
        record.status,
        record.urgency || 'ROUTINE',
        record.priority || 'MEDIUM',
        Number(record.priorityScore || 50),
        JSON.stringify(record),
        now,
        now
      ]
    );

    await writeAuditLog(db, {
      userId: user.id,
      actorName: `${user.firstName} ${user.lastName}`,
      actorRole: user.role,
      action: 'CREATE_AUTHORIZATION',
      entityType: 'AUTHORIZATION',
      entityId: paNumber,
      details: `Created prior authorization ${paNumber} for ${record.patientName || 'Patient'}`,
      ipAddress: getClientIp(req)
    });

    return res.status(201).json(record);
  });

  app.put('/api/authorizations/:id', authenticateToken, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const existing = await db.queryOne<{ patient_email: string | null; patient_user_id: string | null; data_json: string }>(
      'SELECT patient_email, patient_user_id, data_json FROM authorizations WHERE id = ?',
      [req.params.id]
    );
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Authorization not found.' });
    }
    const prev = JSON.parse(existing.data_json);
    if (user.role === 'PATIENT') {
      const owns =
        existing.patient_user_id === user.id ||
        (existing.patient_email && existing.patient_email.toLowerCase() === user.email.toLowerCase()) ||
        (user.mrn && prev.patientMrn === user.mrn);
      if (!owns) {
        return res.status(403).json({ error: 'Forbidden', message: 'Access denied.' });
      }
    }

    const updated = { ...prev, ...req.body, id: prev.id, paNumber: prev.paNumber };
    if (
      (updated.status === 'APPROVED' || updated.status === 'DENIED') &&
      prev.status !== updated.status &&
      !['INSURANCE_REVIEWER', 'ADMIN'].includes(user.role)
    ) {
      return res.status(403).json({ error: 'Forbidden', message: 'Only Insurance Reviewers or Administrators can adjudicate requests.' });
    }

    const now = new Date().toISOString();
    await db.execute(
      `UPDATE authorizations SET status = ?, urgency = ?, priority = ?, priority_score = ?, data_json = ?, updated_at = ? WHERE id = ?`,
      [
        updated.status,
        updated.urgency || 'ROUTINE',
        updated.priority || 'NORMAL',
        Number(updated.priorityScore || 0),
        JSON.stringify(updated),
        now,
        req.params.id
      ]
    );

    return res.json(updated);
  });

  // Admin-only live database schema & ERD introspection endpoint (viva inspection)
  app.get('/api/admin/schema', authenticateToken, requireRole('ADMIN'), async (_req: AuthedRequest, res) => {
    try {
      const snapshot = await inspectDatabaseSchema(db);
      return res.json(snapshot);
    } catch (error) {
      console.error('Database schema inspection failed:', error);
      return res.status(500).json({
        error: 'Internal Server Error',
        message: 'Unable to inspect live database schema.'
      });
    }
  });

  // Health check endpoint for Render / load balancers
  app.get('/api/health', (_req, res) => {
    return res.status(200).json({ status: 'ok' });
  });

  // ============================================================
  // VITE MIDDLEWARE / STATIC SERVING
  // ============================================================
  if (!options?.skipVite) {
    const isDev = process.env.NODE_ENV !== 'production';
    if (isDev) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa'
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.join(__dirname, 'dist');
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        app.use(express.static(distDir));
        app.get('*', (req, res) => {
          if (req.path.startsWith('/api/')) {
            return res.status(404).json({ error: 'Not Found', message: 'API route not found.' });
          }
          return res.sendFile(indexHtml);
        });
      } else {
        app.get('/', (_req, res) => {
          return res.status(200).json({ status: 'ok', service: 'AuthFlow AI API' });
        });
        app.all('/api/*', (_req, res) => {
          return res.status(404).json({ error: 'Not Found', message: 'API route not found.' });
        });
      }
    }
  }

  return { app, db };
}

async function startServer() {
  const { app, db } = await createApp();
  const host = '0.0.0.0';
  app.listen(PORT, host, () => {
    console.log(`AuthFlow AI server running on http://${host}:${PORT} (${db.kind} persistence)`);
  });
}

if (process.env.AUTHFLOW_DISABLE_AUTOSTART !== '1') {
  startServer().catch(err => {
    console.error('Failed to start AuthFlow AI server:', err);
    process.exit(1);
  });
}
