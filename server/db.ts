import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import pg from 'pg';

const require = createRequire(import.meta.url);

export type AccountStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'PENDING';

export interface DbAdapter {
  kind: 'postgres' | 'sqlite';
  queryAll<T = Record<string, any>>(sql: string, params?: any[]): Promise<T[]>;
  queryOne<T = Record<string, any>>(sql: string, params?: any[]): Promise<T | null>;
  execute(sql: string, params?: any[]): Promise<void>;
}

export const PRIMARY_ADMIN_EMAIL = 'authflowai.platform@gmail.com';
export const SECONDARY_ADMIN_EMAIL = 'pniraj310@gmail.com';
export const DESIGNATED_ADMIN_EMAILS = [PRIMARY_ADMIN_EMAIL, SECONDARY_ADMIN_EMAIL] as const;

export function normalizeEmail(raw?: string | null): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function isPrimaryAdminEmail(raw?: string | null): boolean {
  return normalizeEmail(raw) === PRIMARY_ADMIN_EMAIL;
}

export function isDesignatedAdminEmail(raw?: string | null): boolean {
  const email = normalizeEmail(raw);
  return email === PRIMARY_ADMIN_EMAIL || email === SECONDARY_ADMIN_EMAIL;
}

export function toDbBool(db: DbAdapter, value: boolean): boolean | number {
  return db.kind === 'postgres' ? Boolean(value) : value ? 1 : 0;
}

interface SqliteStatement {
  all(...params: any[]): any[];
  get(...params: any[]): any;
  run(...params: any[]): { changes: number };
}

interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
}

function toPgPlaceholders(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

export async function createDatabase(): Promise<DbAdapter> {
  const pgConn =
    process.env.PG_CONNECTION_STRING ||
    (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('postgres')
      ? process.env.DATABASE_URL
      : '');

  let adapter: DbAdapter;

  if (pgConn) {
    const pool = new pg.Pool({ connectionString: pgConn });
    await pool.query('SELECT 1');
    adapter = {
      kind: 'postgres',
      async queryAll<T = Record<string, any>>(sql: string, params: any[] = []): Promise<T[]> {
        const res = await pool.query(toPgPlaceholders(sql), params);
        return res.rows as T[];
      },
      async queryOne<T = Record<string, any>>(sql: string, params: any[] = []): Promise<T | null> {
        const res = await pool.query(toPgPlaceholders(sql), params);
        return (res.rows[0] as T) || null;
      },
      async execute(sql: string, params: any[] = []): Promise<void> {
        await pool.query(toPgPlaceholders(sql), params);
      }
    };
  } else {
    const dataDir = path.resolve(process.cwd(), '.data');
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    if (process.env.NODE_ENV === 'production') {
      console.warn(
        '[AuthFlow DB] WARNING: Using local SQLite file persistence in production (.data/authflow.db). ' +
        'Configure DATABASE_URL or PG_CONNECTION_STRING with a persistent PostgreSQL database so accounts and data survive redeploys.'
      );
    }
    const dbPath = path.join(dataDir, 'authflow.db');
    const sqliteMod = require('node:sqlite') as { DatabaseSync: new (file: string) => SqliteDatabase };
    const sqlite = new sqliteMod.DatabaseSync(dbPath);
    sqlite.exec('PRAGMA foreign_keys = ON;');
    sqlite.exec('PRAGMA journal_mode = WAL;');

    adapter = {
      kind: 'sqlite',
      async queryAll<T = Record<string, any>>(sql: string, params: any[] = []): Promise<T[]> {
        return sqlite.prepare(sql).all(...params) as T[];
      },
      async queryOne<T = Record<string, any>>(sql: string, params: any[] = []): Promise<T | null> {
        const row = sqlite.prepare(sql).get(...params);
        return (row as T) || null;
      },
      async execute(sql: string, params: any[] = []): Promise<void> {
        sqlite.prepare(sql).run(...params);
      }
    };
  }

  await initializeSchemaAndSeedMetadata(adapter);
  return adapter;
}

const CORE_ROLES = [
  {
    roleName: 'PATIENT',
    description: 'Patient portal access to own authorizations, documents, and notifications',
    isSystem: 1
  },
  {
    roleName: 'DOCTOR',
    description: 'Attending physician access to assigned patient authorizations and clinical uploads',
    isSystem: 1
  },
  {
    roleName: 'HOSPITAL_STAFF',
    description: 'Hospital operations access for surgical scheduling and clinical coordination',
    isSystem: 1
  },
  {
    roleName: 'INSURANCE_REVIEWER',
    description: 'Payer clinical adjudication queue and authorization determinations',
    isSystem: 1
  },
  {
    roleName: 'ADMIN',
    description: 'System administrator with full user, role, permission, and telemetry governance',
    isSystem: 1
  }
];

const CORE_PERMISSIONS = [
  ['AUTH_REQUEST_READ_OWN', 'Authorizations', 'View own prior authorization requests'],
  ['AUTH_REQUEST_READ_ASSIGNED', 'Authorizations', 'View assigned patient/facility prior authorization requests'],
  ['AUTH_REQUEST_READ_ALL', 'Authorizations', 'View all prior authorization requests across queue'],
  ['AUTH_REQUEST_CREATE', 'Authorizations', 'Create and submit new prior authorization requests'],
  ['AUTH_REQUEST_RESUBMIT', 'Authorizations', 'Resubmit authorizations with supplemental documentation'],
  ['AUTH_REQUEST_ADJUDICATE', 'Adjudication', 'Approve, deny, or request additional information on authorizations'],
  ['DOCUMENT_UPLOAD', 'Documents', 'Upload clinical records and supporting documentation'],
  ['AI_VERIFY_RUN', 'AI Engine', 'Trigger AI clinical verification and OCR completeness analysis'],
  ['QUEUE_VIEW', 'Smart Queue', 'View prioritized clinical review queue'],
  ['QUEUE_CONFIGURE', 'Smart Queue', 'Modify smart queue weights and SLA thresholds'],
  ['APPOINTMENT_SCHEDULE', 'Scheduling', 'Schedule approved treatments and surgical procedures'],
  ['USER_READ', 'Admin Users', 'View registered user accounts and status details'],
  ['USER_CREATE', 'Admin Users', 'Create and invite clinical, staff, and reviewer accounts'],
  ['USER_UPDATE', 'Admin Users', 'Update user profile details and assignments'],
  ['USER_ROLE_ASSIGN', 'Admin Users', 'Assign or change user roles'],
  ['USER_STATUS_MANAGE', 'Admin Users', 'Activate, suspend, deactivate, or revoke user sessions'],
  ['USER_PASSWORD_RESET', 'Admin Users', 'Initiate secure password resets and force password changes'],
  ['ROLE_MANAGE', 'RBAC', 'Create and update platform roles'],
  ['PERMISSION_MANAGE', 'RBAC', 'Assign and revoke module permissions per role'],
  ['AUDIT_READ', 'Compliance', 'View immutable security and clinical audit logs'],
  ['SYSTEM_SETTINGS_MANAGE', 'Settings', 'Configure security, SLA, and platform policies']
] as const;

const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  PATIENT: ['AUTH_REQUEST_READ_OWN', 'DOCUMENT_UPLOAD'],
  DOCTOR: [
    'AUTH_REQUEST_READ_ASSIGNED',
    'AUTH_REQUEST_CREATE',
    'AUTH_REQUEST_RESUBMIT',
    'DOCUMENT_UPLOAD',
    'AI_VERIFY_RUN',
    'APPOINTMENT_SCHEDULE'
  ],
  HOSPITAL_STAFF: [
    'AUTH_REQUEST_READ_ASSIGNED',
    'AUTH_REQUEST_CREATE',
    'AUTH_REQUEST_RESUBMIT',
    'DOCUMENT_UPLOAD',
    'AI_VERIFY_RUN',
    'QUEUE_VIEW',
    'APPOINTMENT_SCHEDULE'
  ],
  INSURANCE_REVIEWER: [
    'AUTH_REQUEST_READ_ALL',
    'AUTH_REQUEST_ADJUDICATE',
    'AI_VERIFY_RUN',
    'QUEUE_VIEW'
  ],
  ADMIN: CORE_PERMISSIONS.map(p => p[0])
};

async function initializeSchemaAndSeedMetadata(db: DbAdapter): Promise<void> {
  const ddlStatements = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      organization TEXT,
      phone_number TEXT,
      avatar_url TEXT,
      date_of_birth TEXT,
      insurance_provider TEXT,
      insurance_policy_number TEXT,
      mrn TEXT,
      must_change_password INTEGER NOT NULL DEFAULT 0,
      token_version INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      terms_accepted_at TEXT,
      last_login_at TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      role_name TEXT UNIQUE NOT NULL,
      description TEXT,
      is_system INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS permissions (
      id TEXT PRIMARY KEY,
      permission_name TEXT UNIQUE NOT NULL,
      module TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS role_permissions (
      role_id TEXT NOT NULL,
      permission_id TEXT NOT NULL,
      PRIMARY KEY (role_id, permission_id)
    )`,
    `CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT NOT NULL,
      role_id TEXT NOT NULL,
      assigned_by TEXT,
      assigned_at TEXT NOT NULL,
      PRIMARY KEY (user_id, role_id)
    )`,
    `CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      token_type TEXT NOT NULL DEFAULT 'PASSWORD_RESET',
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      replaced_by_token_hash TEXT,
      ip_address TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      actor_name TEXT,
      actor_role TEXT,
      target_user_id TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT,
      reason TEXT,
      ip_address TEXT,
      timestamp TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS system_settings (
      setting_key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS authorizations (
      id TEXT PRIMARY KEY,
      pa_number TEXT UNIQUE NOT NULL,
      patient_email TEXT,
      patient_user_id TEXT,
      doctor_user_id TEXT,
      status TEXT NOT NULL,
      urgency TEXT NOT NULL,
      priority TEXT NOT NULL,
      priority_score REAL NOT NULL DEFAULT 0,
      data_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      target_role TEXT NOT NULL,
      target_user_id TEXT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL,
      reference_pa_number TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS email_verification_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS otp_challenges (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      channel TEXT NOT NULL,
      purpose TEXT NOT NULL,
      target TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      resend_available_at TEXT NOT NULL,
      used_at TEXT,
      invalidated_at TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS notification_reads (
      notification_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      read_at TEXT NOT NULL,
      PRIMARY KEY (notification_id, user_id)
    )`,
    `CREATE TABLE IF NOT EXISTS user_profiles (
      user_id TEXT PRIMARY KEY,
      address TEXT,
      bio TEXT,
      emergency_contact TEXT,
      specialization TEXT,
      department TEXT,
      qualification TEXT,
      license_number TEXT,
      hospital_contact_name TEXT,
      hospital_contact_phone TEXT,
      hospital_contact_email TEXT,
      admin_title TEXT,
      admin_department TEXT,
      pending_email_change TEXT,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS user_documents (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL,
      authorization_id TEXT,
      pa_number TEXT,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      original_file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      sha256_hash TEXT,
      storage_provider TEXT NOT NULL DEFAULT 'LOCAL_PRIVATE',
      drive_file_id TEXT,
      drive_folder_id TEXT,
      local_storage_key TEXT,
      scan_status TEXT NOT NULL DEFAULT 'CLEAN_HEADER_VERIFIED',
      uploaded_by_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS google_integrations (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      scope_key TEXT NOT NULL,
      owner_user_id TEXT,
      connected_email TEXT,
      scopes TEXT,
      drive_folder_id TEXT,
      drive_folder_name TEXT,
      spreadsheet_id TEXT,
      spreadsheet_url TEXT,
      auto_sync_enabled INTEGER NOT NULL DEFAULT 0,
      filter_date_from TEXT,
      filter_date_to TEXT,
      last_sync_at TEXT,
      last_sync_status TEXT,
      last_sync_summary TEXT,
      encrypted_metadata TEXT,
      connected_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (provider, scope_key)
    )`,
    `CREATE TABLE IF NOT EXISTS document_audit_logs (
      id TEXT PRIMARY KEY,
      document_id TEXT,
      actor_user_id TEXT NOT NULL,
      actor_name TEXT,
      actor_role TEXT,
      action TEXT NOT NULL,
      storage_provider TEXT,
      details TEXT,
      ip_address TEXT,
      timestamp TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY,
      theme TEXT NOT NULL DEFAULT 'light',
      email_welcome INTEGER NOT NULL DEFAULT 1,
      email_doc_requests INTEGER NOT NULL DEFAULT 1,
      email_doc_uploads INTEGER NOT NULL DEFAULT 1,
      email_status_updates INTEGER NOT NULL DEFAULT 1,
      email_announcements INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS document_requests (
      id TEXT PRIMARY KEY,
      authorization_id TEXT NOT NULL,
      pa_number TEXT NOT NULL,
      requested_by_user_id TEXT NOT NULL,
      requested_by_name TEXT,
      requested_by_role TEXT,
      assigned_user_id TEXT,
      assigned_email TEXT,
      document_name TEXT NOT NULL,
      category TEXT NOT NULL,
      reason TEXT NOT NULL,
      instructions TEXT,
      due_date TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      fulfilled_document_id TEXT,
      fulfilled_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS email_notification_logs (
      id TEXT PRIMARY KEY,
      dedupe_key TEXT,
      user_id TEXT,
      recipient_email TEXT NOT NULL,
      recipient_name TEXT,
      event_type TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_text TEXT,
      body_html TEXT,
      reference_entity_type TEXT,
      reference_entity_id TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      message_id TEXT,
      last_error TEXT,
      sent_at TEXT,
      next_retry_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      ticket_ref TEXT NOT NULL UNIQUE,
      user_id TEXT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      user_role TEXT NOT NULL DEFAULT 'VISITOR',
      subject TEXT NOT NULL,
      category TEXT NOT NULL,
      message TEXT NOT NULL,
      authorization_ref TEXT,
      status TEXT NOT NULL DEFAULT 'OPEN',
      ip_address TEXT,
      email_status TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS user_avatars (
      user_id TEXT PRIMARY KEY,
      mime_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      sha256_hash TEXT NOT NULL,
      data_base64 TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  ];

  for (const stmt of ddlStatements) {
    await db.execute(stmt);
  }

  // Safe non-destructive schema upgrades for existing databases
  if (db.kind === 'sqlite') {
    const cols = await db.queryAll<{ name: string }>('PRAGMA table_info(users)');
    const colNames = new Set(cols.map(c => c.name));
    if (!colNames.has('email_verified')) {
      await db.execute('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
    }
    if (!colNames.has('email_verified_at')) {
      await db.execute('ALTER TABLE users ADD COLUMN email_verified_at TEXT');
    }
    if (!colNames.has('phone_verified')) {
      await db.execute('ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0');
    }
    if (!colNames.has('phone_verified_at')) {
      await db.execute('ALTER TABLE users ADD COLUMN phone_verified_at TEXT');
    }
    if (!colNames.has('google_subject_id')) {
      await db.execute('ALTER TABLE users ADD COLUMN google_subject_id TEXT');
    }
    if (!colNames.has('avatar_url')) {
      await db.execute('ALTER TABLE users ADD COLUMN avatar_url TEXT');
    }
    if (!colNames.has('welcome_shown_at')) {
      await db.execute('ALTER TABLE users ADD COLUMN welcome_shown_at TEXT');
    }

    const notifCols = await db.queryAll<{ name: string }>('PRAGMA table_info(notifications)');
    const notifColNames = new Set(notifCols.map(c => c.name));
    if (!notifColNames.has('category')) {
      await db.execute("ALTER TABLE notifications ADD COLUMN category TEXT NOT NULL DEFAULT 'SYSTEM'");
    }
    if (!notifColNames.has('dedupe_key')) {
      await db.execute('ALTER TABLE notifications ADD COLUMN dedupe_key TEXT');
    }
    if (!notifColNames.has('read_at')) {
      await db.execute('ALTER TABLE notifications ADD COLUMN read_at TEXT');
    }
  } else {
    await db.execute('ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE');
    await db.execute('ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMP WITH TIME ZONE');
    await db.execute('ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE');
    await db.execute('ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMP WITH TIME ZONE');
    await db.execute('ALTER TABLE users ADD COLUMN IF NOT EXISTS google_subject_id VARCHAR(255)');
    await db.execute('ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(512)');
    await db.execute('ALTER TABLE users ADD COLUMN IF NOT EXISTS welcome_shown_at TIMESTAMP WITH TIME ZONE');

    await db.execute("ALTER TABLE notifications ADD COLUMN IF NOT EXISTS category VARCHAR(32) NOT NULL DEFAULT 'SYSTEM'");
    await db.execute('ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dedupe_key VARCHAR(180)');
    await db.execute('ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read_at TIMESTAMP WITH TIME ZONE');
  }

  await db.execute(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_subject_id) WHERE google_subject_id IS NOT NULL'
  );
  await db.execute(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email))'
  );
  await db.execute('CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_hash ON email_verification_tokens(token_hash)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_user ON email_verification_tokens(user_id)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_otp_challenges_lookup ON otp_challenges(channel, purpose, target, created_at)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_otp_challenges_user ON otp_challenges(user_id, channel, purpose)');
  await db.execute('CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe_key ON notifications(dedupe_key) WHERE dedupe_key IS NOT NULL');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(target_user_id, target_role, created_at)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_notification_reads_user ON notification_reads(user_id)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_user_documents_owner ON user_documents(owner_user_id, created_at)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_user_documents_auth ON user_documents(authorization_id)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_user_documents_drive ON user_documents(drive_file_id)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_google_integrations_owner ON google_integrations(owner_user_id, provider)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_document_audit_doc ON document_audit_logs(document_id, timestamp)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_document_audit_actor ON document_audit_logs(actor_user_id, timestamp)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_doc_requests_auth ON document_requests(authorization_id, created_at)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_doc_requests_assigned ON document_requests(assigned_user_id, status)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_doc_requests_email ON document_requests(assigned_email, status)');
  await db.execute('CREATE UNIQUE INDEX IF NOT EXISTS idx_email_logs_dedupe ON email_notification_logs(dedupe_key) WHERE dedupe_key IS NOT NULL');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_email_logs_status ON email_notification_logs(status, created_at)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_email_logs_user ON email_notification_logs(user_id, created_at)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets(user_id, created_at)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_support_tickets_email ON support_tickets(LOWER(email), created_at)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status, created_at)');

  const now = new Date().toISOString();

  for (const r of CORE_ROLES) {
    const existing = await db.queryOne<{ id: string }>('SELECT id FROM roles WHERE role_name = ?', [r.roleName]);
    if (!existing) {
      await db.execute(
        'INSERT INTO roles (id, role_name, description, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [crypto.randomUUID(), r.roleName, r.description, r.isSystem, now, now]
      );
    }
  }

  for (const [permName, mod, desc] of CORE_PERMISSIONS) {
    const existing = await db.queryOne<{ id: string }>('SELECT id FROM permissions WHERE permission_name = ?', [permName]);
    if (!existing) {
      await db.execute(
        'INSERT INTO permissions (id, permission_name, module, description, created_at) VALUES (?, ?, ?, ?, ?)',
        [crypto.randomUUID(), permName, mod, desc, now]
      );
    }
  }

  const allRoles = await db.queryAll<{ id: string; role_name: string }>('SELECT id, role_name FROM roles');
  const allPerms = await db.queryAll<{ id: string; permission_name: string }>('SELECT id, permission_name FROM permissions');
  const permByName = new Map(allPerms.map(p => [p.permission_name, p.id]));

  for (const role of allRoles) {
    const existingLinks = await db.queryOne<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM role_permissions WHERE role_id = ?',
      [role.id]
    );
    if (!existingLinks || Number(existingLinks.cnt) === 0) {
      const defaults = DEFAULT_ROLE_PERMISSIONS[role.role_name] || [];
      for (const permName of defaults) {
        const permId = permByName.get(permName);
        if (permId) {
          await db.execute(
            'INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?) ON CONFLICT DO NOTHING',
            [role.id, permId]
          );
        }
      }
    }
  }

  // Seed default queue, SLA, and security policy settings if absent
  const defaultSettings: Record<string, any> = {
    queueRules: {
      urgencyWeight: 0.35,
      waitingTimeWeight: 0.25,
      appointmentProximityWeight: 0.20,
      slaUrgencyWeight: 0.20,
      highPriorityThreshold: 70.0,
      mediumPriorityThreshold: 40.0
    },
    slaRules: {
      emergencyHours: 6,
      urgentHours: 24,
      routineHours: 48
    },
    securityPolicy: {
      accessTokenTtlMinutes: 15,
      refreshTokenTtlDays: 7,
      minPasswordLength: 8,
      requireComplexPasswords: true,
      sessionIdleWarningMinutes: 15
    }
  };

  for (const [key, val] of Object.entries(defaultSettings)) {
    const existing = await db.queryOne('SELECT setting_key FROM system_settings WHERE setting_key = ?', [key]);
    if (!existing) {
      await db.execute(
        'INSERT INTO system_settings (setting_key, value_json, updated_at) VALUES (?, ?, ?)',
        [key, JSON.stringify(val), now]
      );
    }
  }

  // One-time V3 backfill so pre-existing active accounts remain verified without affecting new self-registrations
  const v3Backfill = await db.queryOne('SELECT setting_key FROM system_settings WHERE setting_key = ?', [
    'migration_v3_email_verified_backfill'
  ]);
  if (!v3Backfill) {
    await db.execute(
      `UPDATE users
       SET email_verified = ?, email_verified_at = COALESCE(email_verified_at, created_at, ?)
       WHERE status = 'ACTIVE' AND deleted_at IS NULL AND email_verified = ?`,
      [toDbBool(db, true), now, toDbBool(db, false)]
    );
    await db.execute(
      'INSERT INTO system_settings (setting_key, value_json, updated_at) VALUES (?, ?, ?)',
      ['migration_v3_email_verified_backfill', JSON.stringify({ completedAt: now }), now]
    );
  }

  // One-time V5 backfill so existing users do not see the new-user welcome banner on every login
  const v5WelcomeBackfill = await db.queryOne('SELECT setting_key FROM system_settings WHERE setting_key = ?', [
    'migration_v5_welcome_backfill'
  ]);
  if (!v5WelcomeBackfill) {
    await db.execute(
      `UPDATE users
       SET welcome_shown_at = COALESCE(last_login_at, created_at, ?)
       WHERE welcome_shown_at IS NULL`,
      [now]
    );
    await db.execute(
      'INSERT INTO system_settings (setting_key, value_json, updated_at) VALUES (?, ?, ?)',
      ['migration_v5_welcome_backfill', JSON.stringify({ completedAt: now }), now]
    );
  }

  // Additive, idempotent designated administrator sync.
  // Primary admin: authflowai.platform@gmail.com | Secondary admin: pniraj310@gmail.com
  // Never deletes users, resets passwords, creates duplicates, or alters non-designated users.
  const adminRole = allRoles.find(r => r.role_name === 'ADMIN');
  const designatedAdmins = Array.from(
    new Set(
      [
        normalizeEmail(process.env.ADMIN_INITIAL_EMAIL) || PRIMARY_ADMIN_EMAIL,
        PRIMARY_ADMIN_EMAIL,
        SECONDARY_ADMIN_EMAIL
      ].filter(email => isDesignatedAdminEmail(email))
    )
  );

  for (const adminEmail of designatedAdmins) {
    const existing = await db.queryOne<{ id: string; role: string; status: string; deleted_at: string | null }>(
      'SELECT id, role, status, deleted_at FROM users WHERE LOWER(TRIM(email)) = ? ORDER BY deleted_at IS NULL DESC LIMIT 1',
      [adminEmail]
    );
    if (existing && !existing.deleted_at) {
      if (existing.role !== 'ADMIN') {
        await db.execute(
          "UPDATE users SET role = 'ADMIN', token_version = token_version + 1, updated_at = ? WHERE id = ?",
          [now, existing.id]
        );
      }
      if (adminRole) {
        await db.execute(
          'INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
          [existing.id, adminRole.id, now]
        );
      }
    }
  }

  // Bootstrap primary administrator only when zero active ADMIN accounts exist and no matching row exists
  const activeAdmin = await db.queryOne<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND deleted_at IS NULL"
  );
  if (!activeAdmin || Number(activeAdmin.cnt) === 0) {
    const existingByEmail = await db.queryOne('SELECT id FROM users WHERE LOWER(TRIM(email)) = ?', [PRIMARY_ADMIN_EMAIL]);
    if (!existingByEmail) {
      const adminId = crypto.randomUUID();
      const firstName = process.env.ADMIN_INITIAL_FIRST_NAME?.trim() || 'Autho';
      const lastName = process.env.ADMIN_INITIAL_LAST_NAME?.trim() || 'Flow';
      await db.execute(
        `INSERT INTO users (
          id, username, email, password_hash, first_name, last_name, role, status,
          organization, email_verified, email_verified_at, must_change_password, token_version, is_active, terms_accepted_at, created_at, updated_at
        ) VALUES (?, ?, ?, NULL, ?, ?, 'ADMIN', 'ACTIVE', 'AuthFlow Governance', ?, ?, 0, 1, 1, ?, ?, ?)`,
        [adminId, `admin_${adminId.slice(0, 6)}`, PRIMARY_ADMIN_EMAIL, firstName, lastName, toDbBool(db, true), now, now, now, now]
      );
      if (adminRole) {
        await db.execute(
          'INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
          [adminId, adminRole.id, now]
        );
      }
    }
  }

  // One-time clinical authorization seed guard (never re-seeds on every startup)
  const v4SeedGuard = await db.queryOne('SELECT setting_key FROM system_settings WHERE setting_key = ?', [
    'migration_v4_initial_seed_complete'
  ]);
  if (!v4SeedGuard) {
    const authCount = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM authorizations');
    if (!authCount || Number(authCount.cnt) === 0) {
      await seedClinicalAuthorizations(db, now);
    }
    await db.execute(
      'INSERT INTO system_settings (setting_key, value_json, updated_at) VALUES (?, ?, ?)',
      ['migration_v4_initial_seed_complete', JSON.stringify({ completedAt: now }), now]
    );
  }
}

async function seedClinicalAuthorizations(db: DbAdapter, nowIso: string): Promise<void> {
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600000).toISOString();
  const hoursAhead = (h: number) => new Date(Date.now() + h * 3600000).toISOString();
  const daysAhead = (d: number) => new Date(Date.now() + d * 86400000).toISOString();

  const cases = [
    {
      id: 'pa-10001',
      paNumber: 'PA-10001',
      patientId: 'pt-1',
      patientName: 'Eleanor Brooks',
      patientMrn: 'MRN-88401',
      patientDob: '1978-04-12',
      doctorId: 'doc-1',
      doctorName: 'Marcus Chen, MD',
      hospitalId: 'h-1',
      hospitalName: 'MetroHealth Academic Medical Center',
      insuranceProviderId: 'p-1',
      insuranceProviderName: 'Apex Care National Health Plan',
      policyNumber: 'POL-APX-839210',
      diagnosisCode: 'I25.10',
      diagnosisDescription: 'Atherosclerotic heart disease of native coronary artery',
      procedureCode: '92928',
      procedureName: 'Percutaneous Transcatheter Coronary Stent Placement',
      treatmentType: 'Cardiovascular Surgery',
      clinicalJustification: 'Patient exhibits recurrent angina (CCS Class III) refractory to dual antianginal therapy. Coronary angiography demonstrates critical 85% stenosis of mid-LAD.',
      urgency: 'URGENT',
      status: 'UNDER_REVIEW',
      priority: 'HIGH',
      priorityScore: 88.5,
      urgencyScore: 28.0,
      waitingTimeScore: 23.5,
      appointmentProximityScore: 19.0,
      slaUrgencyScore: 18.0,
      requestedDate: hoursAgo(18),
      appointmentDate: daysAhead(1),
      slaDeadline: hoursAhead(6),
      slaBreached: false,
      assignedReviewerName: 'Rebecca Miller, RN',
      documents: [
        {
          id: 'doc-101',
          authorizationId: 'pa-10001',
          uploadedBy: 'Marcus Chen, MD',
          documentType: 'PRESCRIPTION',
          fileName: 'Rx_CoronaryAngio_Intervention_Signed.pdf',
          fileSizeBytes: 420100,
          uploadTimestamp: hoursAgo(18),
          verificationStatus: 'VERIFIED',
          extractedData: { patientName: 'Eleanor Brooks', mrn: 'MRN-88401', procedureCode: '92928', isMatch: true, confidence: 0.98 }
        },
        {
          id: 'doc-102',
          authorizationId: 'pa-10001',
          uploadedBy: 'Marcus Chen, MD',
          documentType: 'IMAGING_REPORT',
          fileName: 'LAD_Angiography_Catheterization_Report.pdf',
          fileSizeBytes: 1890000,
          uploadTimestamp: hoursAgo(18),
          verificationStatus: 'VERIFIED',
          extractedData: { patientName: 'Eleanor Brooks', mrn: 'MRN-88401', diagnosisCode: 'I25.10', isMatch: true, confidence: 0.94 }
        }
      ],
      aiSummary: {
        completenessStatus: 'COMPLETE',
        completenessScore: 0.95,
        missingDocuments: [],
        inconsistencies: [],
        summary: 'Clinical documentation satisfies Level 1 Interventional Cardiology guidelines. Angiography confirms >70% LAD occlusion meeting payer criteria CP-CARD-02.',
        recommendedChecklist: ['Confirm antiplatelet regimen pre-op prescription', 'Verify hospital inpatient admission pre-authorization']
      },
      statusHistory: [
        { id: 'sh-1', newStatus: 'SUBMITTED', changedBy: 'Marcus Chen, MD', timestamp: hoursAgo(18) },
        { id: 'sh-2', oldStatus: 'SUBMITTED', newStatus: 'UNDER_REVIEW', changedBy: 'Rebecca Miller, RN', timestamp: hoursAgo(12) }
      ]
    },
    {
      id: 'pa-10002',
      paNumber: 'PA-10002',
      patientId: 'pt-2',
      patientName: 'David Kim',
      patientMrn: 'MRN-90218',
      patientDob: '1985-09-23',
      doctorId: 'doc-2',
      doctorName: 'Sofia Alvarez, MD',
      hospitalId: 'h-2',
      hospitalName: 'Summit Regional Healthcare Institute',
      insuranceProviderId: 'p-2',
      insuranceProviderName: 'Horizon Blue Shield Alliance',
      policyNumber: 'POL-HBS-991823',
      diagnosisCode: 'M23.22',
      diagnosisDescription: 'Derangement of meniscus due to old tear or injury, right knee',
      procedureCode: '29881',
      procedureName: 'Arthroscopy, knee, surgical; with meniscectomy',
      treatmentType: 'Outpatient Orthopedic Procedure',
      clinicalJustification: 'Persistent knee locking and pain despite 8-week conservative physical therapy. MRI exhibits medial meniscus radial tear.',
      urgency: 'ROUTINE',
      status: 'ADDITIONAL_INFORMATION_REQUIRED',
      priority: 'MEDIUM',
      priorityScore: 54.0,
      urgencyScore: 15.0,
      waitingTimeScore: 18.0,
      appointmentProximityScore: 11.0,
      slaUrgencyScore: 10.0,
      requestedDate: hoursAgo(30),
      appointmentDate: daysAhead(5),
      slaDeadline: hoursAhead(18),
      slaBreached: false,
      assignedReviewerName: 'Gregory Hastings, MD',
      additionalInfoRequested: 'Please provide physical therapy attendance log and dated treatment notes showing completion of minimum 6 weeks supervised therapy.',
      documents: [
        {
          id: 'doc-201',
          authorizationId: 'pa-10002',
          uploadedBy: 'Sofia Alvarez, MD',
          documentType: 'PRESCRIPTION',
          fileName: 'Surgical_Recommendation_Meniscectomy.pdf',
          fileSizeBytes: 310000,
          uploadTimestamp: hoursAgo(30),
          verificationStatus: 'VERIFIED',
          extractedData: { patientName: 'David Kim', mrn: 'MRN-90218', procedureCode: '29881', isMatch: true, confidence: 0.95 }
        }
      ],
      aiSummary: {
        completenessStatus: 'ACTION_REQUIRED',
        completenessScore: 0.72,
        missingDocuments: ['Physical Therapy Progress Log & Discharge Summary'],
        inconsistencies: [],
        summary: 'MRI confirms tear, but Horizon policy POL-ORTHO-09 mandates documented failure of conservative physical therapy before surgical arthroscopy approval.',
        recommendedChecklist: ['Request certified physical therapy clinic attendance log', 'Verify patient pain score progression (VAS > 6)']
      },
      statusHistory: [
        { id: 'sh-20', newStatus: 'SUBMITTED', changedBy: 'Sofia Alvarez, MD', timestamp: hoursAgo(30) },
        { id: 'sh-22', oldStatus: 'UNDER_REVIEW', newStatus: 'ADDITIONAL_INFORMATION_REQUIRED', changedBy: 'Gregory Hastings, MD', reason: 'Missing PT session attendance proof', timestamp: hoursAgo(10) }
      ]
    },
    {
      id: 'pa-10003',
      paNumber: 'PA-10003',
      patientId: 'pt-3',
      patientName: 'Sarah Jenkins',
      patientMrn: 'MRN-77312',
      patientDob: '1962-11-05',
      doctorId: 'doc-1',
      doctorName: 'Marcus Chen, MD',
      hospitalId: 'h-1',
      hospitalName: 'MetroHealth Academic Medical Center',
      insuranceProviderId: 'p-1',
      insuranceProviderName: 'Apex Care National Health Plan',
      policyNumber: 'POL-APX-839210',
      diagnosisCode: 'C50.912',
      diagnosisDescription: 'Malignant neoplasm of unspecified site of left female breast',
      procedureCode: '77301',
      procedureName: 'Intensity Modulated Radiotherapy Plan (IMRT)',
      treatmentType: 'Oncology Radiation',
      clinicalJustification: 'Stage IIA invasive ductal carcinoma post-lumpectomy. IMRT required to spare left anterior descending coronary artery from excess cardiac radiation.',
      urgency: 'URGENT',
      status: 'APPROVED',
      priority: 'HIGH',
      priorityScore: 78.0,
      urgencyScore: 28.0,
      waitingTimeScore: 20.0,
      appointmentProximityScore: 16.0,
      slaUrgencyScore: 14.0,
      requestedDate: hoursAgo(40),
      appointmentDate: daysAhead(3),
      slaDeadline: hoursAgo(16),
      slaBreached: false,
      assignedReviewerName: 'Rebecca Miller, RN',
      decisionReason: 'Clinical justification and cardiac risk dosimetry rationale satisfy NCCN radiation oncology clinical criteria CP-RAD-12.',
      documents: [],
      statusHistory: [
        { id: 'sh-30', newStatus: 'SUBMITTED', changedBy: 'Marcus Chen, MD', timestamp: hoursAgo(40) },
        { id: 'sh-32', oldStatus: 'UNDER_REVIEW', newStatus: 'APPROVED', changedBy: 'Rebecca Miller, RN', reason: 'Meets medical necessity criteria', timestamp: hoursAgo(20) }
      ]
    },
    {
      id: 'pa-10010',
      paNumber: 'PA-10010',
      patientId: 'pt-5',
      patientName: 'Aisha Khan',
      patientMrn: 'MRN-55909',
      patientDob: '1970-08-30',
      doctorId: 'doc-1',
      doctorName: 'Marcus Chen, MD',
      hospitalId: 'h-1',
      hospitalName: 'MetroHealth Academic Medical Center',
      insuranceProviderId: 'p-1',
      insuranceProviderName: 'Apex Care National Health Plan',
      policyNumber: 'POL-APX-839210',
      diagnosisCode: 'I71.01',
      diagnosisDescription: 'Dissection of thoracic aorta',
      procedureCode: '33880',
      procedureName: 'Endovascular Repair of Descending Thoracic Aorta (TEVAR)',
      treatmentType: 'Emergency Vascular Intervention',
      clinicalJustification: 'Acute complicated Type B aortic dissection with renal malperfusion. Immediate TEVAR required.',
      urgency: 'EMERGENCY',
      status: 'UNDER_REVIEW',
      priority: 'HIGH',
      priorityScore: 98.5,
      urgencyScore: 35.0,
      waitingTimeScore: 24.5,
      appointmentProximityScore: 19.5,
      slaUrgencyScore: 19.5,
      requestedDate: hoursAgo(9),
      appointmentDate: hoursAhead(4),
      slaDeadline: hoursAgo(3),
      slaBreached: true,
      assignedReviewerName: 'Rebecca Miller, RN',
      documents: [
        {
          id: 'doc-1001',
          authorizationId: 'pa-10010',
          uploadedBy: 'Marcus Chen, MD',
          documentType: 'IMAGING_REPORT',
          fileName: 'CTA_Aorta_Dissection_Stat.pdf',
          fileSizeBytes: 3400000,
          uploadTimestamp: hoursAgo(9),
          verificationStatus: 'VERIFIED',
          extractedData: { patientName: 'Aisha Khan', mrn: 'MRN-55909', diagnosisCode: 'I71.01', isMatch: true, confidence: 0.97 }
        }
      ],
      aiSummary: {
        completenessStatus: 'COMPLETE',
        completenessScore: 0.97,
        missingDocuments: [],
        inconsistencies: [],
        summary: 'Emergency CTA confirms complicated Type B thoracic aortic dissection requiring emergent TEVAR.',
        recommendedChecklist: ['Expedite vascular OR slot clearance']
      },
      statusHistory: [
        { id: 'sh-100', newStatus: 'SUBMITTED', changedBy: 'Marcus Chen, MD', timestamp: hoursAgo(9) },
        { id: 'sh-101', oldStatus: 'SUBMITTED', newStatus: 'UNDER_REVIEW', changedBy: 'Rebecca Miller, RN', timestamp: hoursAgo(7) }
      ]
    }
  ];

  for (const item of cases) {
    await db.execute(
      `INSERT INTO authorizations (
        id, pa_number, patient_email, patient_user_id, doctor_user_id, status, urgency, priority, priority_score, data_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        item.paNumber,
        null,
        item.patientId,
        item.doctorId,
        item.status,
        item.urgency,
        item.priority,
        item.priorityScore,
        JSON.stringify(item),
        item.requestedDate,
        nowIso
      ]
    );
  }
}
