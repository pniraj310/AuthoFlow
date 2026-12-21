// server.ts
import express2 from "express";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt2 from "jsonwebtoken";
import crypto8 from "crypto";
import fs3 from "fs";
import path3 from "path";
import { fileURLToPath } from "url";

// server/db.ts
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { createRequire } from "module";
import pg from "pg";
var require2 = createRequire(import.meta.url);
var PRIMARY_ADMIN_EMAIL = "authflowai.platform@gmail.com";
var SECONDARY_ADMIN_EMAIL = "pniraj310@gmail.com";
function normalizeEmail(raw) {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}
function isPrimaryAdminEmail(raw) {
  return normalizeEmail(raw) === PRIMARY_ADMIN_EMAIL;
}
function isDesignatedAdminEmail(raw) {
  const email = normalizeEmail(raw);
  return email === PRIMARY_ADMIN_EMAIL || email === SECONDARY_ADMIN_EMAIL;
}
function toDbBool(db, value) {
  return db.kind === "postgres" ? Boolean(value) : value ? 1 : 0;
}
function toPgPlaceholders(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}
async function createDatabase() {
  const pgConn = process.env.PG_CONNECTION_STRING || (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("postgres") ? process.env.DATABASE_URL : "");
  let adapter;
  if (pgConn) {
    const pool = new pg.Pool({ connectionString: pgConn });
    await pool.query("SELECT 1");
    adapter = {
      kind: "postgres",
      async queryAll(sql, params = []) {
        const res = await pool.query(toPgPlaceholders(sql), params);
        return res.rows;
      },
      async queryOne(sql, params = []) {
        const res = await pool.query(toPgPlaceholders(sql), params);
        return res.rows[0] || null;
      },
      async execute(sql, params = []) {
        await pool.query(toPgPlaceholders(sql), params);
      }
    };
  } else {
    const dataDir = path.resolve(process.cwd(), ".data");
    fs.mkdirSync(dataDir, { recursive: true, mode: 448 });
    if (process.env.NODE_ENV === "production") {
      console.warn(
        "[AuthFlow DB] WARNING: Using local SQLite file persistence in production (.data/authflow.db). Configure DATABASE_URL or PG_CONNECTION_STRING with a persistent PostgreSQL database so accounts and data survive redeploys."
      );
    }
    const dbPath = path.join(dataDir, "authflow.db");
    const sqliteMod = require2("node:sqlite");
    const sqlite = new sqliteMod.DatabaseSync(dbPath);
    sqlite.exec("PRAGMA foreign_keys = ON;");
    sqlite.exec("PRAGMA journal_mode = WAL;");
    adapter = {
      kind: "sqlite",
      async queryAll(sql, params = []) {
        return sqlite.prepare(sql).all(...params);
      },
      async queryOne(sql, params = []) {
        const row = sqlite.prepare(sql).get(...params);
        return row || null;
      },
      async execute(sql, params = []) {
        sqlite.prepare(sql).run(...params);
      }
    };
  }
  await initializeSchemaAndSeedMetadata(adapter);
  return adapter;
}
var CORE_ROLES = [
  {
    roleName: "PATIENT",
    description: "Patient portal access to own authorizations, documents, and notifications",
    isSystem: 1
  },
  {
    roleName: "DOCTOR",
    description: "Attending physician access to assigned patient authorizations and clinical uploads",
    isSystem: 1
  },
  {
    roleName: "HOSPITAL_STAFF",
    description: "Hospital operations access for surgical scheduling and clinical coordination",
    isSystem: 1
  },
  {
    roleName: "INSURANCE_REVIEWER",
    description: "Payer clinical adjudication queue and authorization determinations",
    isSystem: 1
  },
  {
    roleName: "ADMIN",
    description: "System administrator with full user, role, permission, and telemetry governance",
    isSystem: 1
  }
];
var CORE_PERMISSIONS = [
  ["AUTH_REQUEST_READ_OWN", "Authorizations", "View own prior authorization requests"],
  ["AUTH_REQUEST_READ_ASSIGNED", "Authorizations", "View assigned patient/facility prior authorization requests"],
  ["AUTH_REQUEST_READ_ALL", "Authorizations", "View all prior authorization requests across queue"],
  ["AUTH_REQUEST_CREATE", "Authorizations", "Create and submit new prior authorization requests"],
  ["AUTH_REQUEST_RESUBMIT", "Authorizations", "Resubmit authorizations with supplemental documentation"],
  ["AUTH_REQUEST_ADJUDICATE", "Adjudication", "Approve, deny, or request additional information on authorizations"],
  ["DOCUMENT_UPLOAD", "Documents", "Upload clinical records and supporting documentation"],
  ["AI_VERIFY_RUN", "AI Engine", "Trigger AI clinical verification and OCR completeness analysis"],
  ["QUEUE_VIEW", "Smart Queue", "View prioritized clinical review queue"],
  ["QUEUE_CONFIGURE", "Smart Queue", "Modify smart queue weights and SLA thresholds"],
  ["APPOINTMENT_SCHEDULE", "Scheduling", "Schedule approved treatments and surgical procedures"],
  ["USER_READ", "Admin Users", "View registered user accounts and status details"],
  ["USER_CREATE", "Admin Users", "Create and invite clinical, staff, and reviewer accounts"],
  ["USER_UPDATE", "Admin Users", "Update user profile details and assignments"],
  ["USER_ROLE_ASSIGN", "Admin Users", "Assign or change user roles"],
  ["USER_STATUS_MANAGE", "Admin Users", "Activate, suspend, deactivate, or revoke user sessions"],
  ["USER_PASSWORD_RESET", "Admin Users", "Initiate secure password resets and force password changes"],
  ["ROLE_MANAGE", "RBAC", "Create and update platform roles"],
  ["PERMISSION_MANAGE", "RBAC", "Assign and revoke module permissions per role"],
  ["AUDIT_READ", "Compliance", "View immutable security and clinical audit logs"],
  ["SYSTEM_SETTINGS_MANAGE", "Settings", "Configure security, SLA, and platform policies"]
];
var DEFAULT_ROLE_PERMISSIONS = {
  PATIENT: ["AUTH_REQUEST_READ_OWN", "DOCUMENT_UPLOAD"],
  DOCTOR: [
    "AUTH_REQUEST_READ_ASSIGNED",
    "AUTH_REQUEST_CREATE",
    "AUTH_REQUEST_RESUBMIT",
    "DOCUMENT_UPLOAD",
    "AI_VERIFY_RUN",
    "APPOINTMENT_SCHEDULE"
  ],
  HOSPITAL_STAFF: [
    "AUTH_REQUEST_READ_ASSIGNED",
    "AUTH_REQUEST_CREATE",
    "AUTH_REQUEST_RESUBMIT",
    "DOCUMENT_UPLOAD",
    "AI_VERIFY_RUN",
    "QUEUE_VIEW",
    "APPOINTMENT_SCHEDULE"
  ],
  INSURANCE_REVIEWER: [
    "AUTH_REQUEST_READ_ALL",
    "AUTH_REQUEST_ADJUDICATE",
    "AI_VERIFY_RUN",
    "QUEUE_VIEW"
  ],
  ADMIN: CORE_PERMISSIONS.map((p) => p[0])
};
async function initializeSchemaAndSeedMetadata(db) {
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
  if (db.kind === "sqlite") {
    const cols = await db.queryAll("PRAGMA table_info(users)");
    const colNames = new Set(cols.map((c) => c.name));
    if (!colNames.has("email_verified")) {
      await db.execute("ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0");
    }
    if (!colNames.has("email_verified_at")) {
      await db.execute("ALTER TABLE users ADD COLUMN email_verified_at TEXT");
    }
    if (!colNames.has("phone_verified")) {
      await db.execute("ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0");
    }
    if (!colNames.has("phone_verified_at")) {
      await db.execute("ALTER TABLE users ADD COLUMN phone_verified_at TEXT");
    }
    if (!colNames.has("google_subject_id")) {
      await db.execute("ALTER TABLE users ADD COLUMN google_subject_id TEXT");
    }
    if (!colNames.has("avatar_url")) {
      await db.execute("ALTER TABLE users ADD COLUMN avatar_url TEXT");
    }
    if (!colNames.has("welcome_shown_at")) {
      await db.execute("ALTER TABLE users ADD COLUMN welcome_shown_at TEXT");
    }
    const notifCols = await db.queryAll("PRAGMA table_info(notifications)");
    const notifColNames = new Set(notifCols.map((c) => c.name));
    if (!notifColNames.has("category")) {
      await db.execute("ALTER TABLE notifications ADD COLUMN category TEXT NOT NULL DEFAULT 'SYSTEM'");
    }
    if (!notifColNames.has("dedupe_key")) {
      await db.execute("ALTER TABLE notifications ADD COLUMN dedupe_key TEXT");
    }
    if (!notifColNames.has("read_at")) {
      await db.execute("ALTER TABLE notifications ADD COLUMN read_at TEXT");
    }
  } else {
    await db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE");
    await db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMP WITH TIME ZONE");
    await db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE");
    await db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMP WITH TIME ZONE");
    await db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS google_subject_id VARCHAR(255)");
    await db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(512)");
    await db.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS welcome_shown_at TIMESTAMP WITH TIME ZONE");
    await db.execute("ALTER TABLE notifications ADD COLUMN IF NOT EXISTS category VARCHAR(32) NOT NULL DEFAULT 'SYSTEM'");
    await db.execute("ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dedupe_key VARCHAR(180)");
    await db.execute("ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read_at TIMESTAMP WITH TIME ZONE");
  }
  await db.execute(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_subject_id) WHERE google_subject_id IS NOT NULL"
  );
  await db.execute(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email))"
  );
  await db.execute("CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_hash ON email_verification_tokens(token_hash)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_user ON email_verification_tokens(user_id)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_otp_challenges_lookup ON otp_challenges(channel, purpose, target, created_at)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_otp_challenges_user ON otp_challenges(user_id, channel, purpose)");
  await db.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe_key ON notifications(dedupe_key) WHERE dedupe_key IS NOT NULL");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(target_user_id, target_role, created_at)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_notification_reads_user ON notification_reads(user_id)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_user_documents_owner ON user_documents(owner_user_id, created_at)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_user_documents_auth ON user_documents(authorization_id)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_user_documents_drive ON user_documents(drive_file_id)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_google_integrations_owner ON google_integrations(owner_user_id, provider)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_document_audit_doc ON document_audit_logs(document_id, timestamp)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_document_audit_actor ON document_audit_logs(actor_user_id, timestamp)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_doc_requests_auth ON document_requests(authorization_id, created_at)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_doc_requests_assigned ON document_requests(assigned_user_id, status)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_doc_requests_email ON document_requests(assigned_email, status)");
  await db.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_email_logs_dedupe ON email_notification_logs(dedupe_key) WHERE dedupe_key IS NOT NULL");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_email_logs_status ON email_notification_logs(status, created_at)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_email_logs_user ON email_notification_logs(user_id, created_at)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets(user_id, created_at)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_support_tickets_email ON support_tickets(LOWER(email), created_at)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status, created_at)");
  const now = (/* @__PURE__ */ new Date()).toISOString();
  for (const r of CORE_ROLES) {
    const existing = await db.queryOne("SELECT id FROM roles WHERE role_name = ?", [r.roleName]);
    if (!existing) {
      await db.execute(
        "INSERT INTO roles (id, role_name, description, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        [crypto.randomUUID(), r.roleName, r.description, r.isSystem, now, now]
      );
    }
  }
  for (const [permName, mod, desc] of CORE_PERMISSIONS) {
    const existing = await db.queryOne("SELECT id FROM permissions WHERE permission_name = ?", [permName]);
    if (!existing) {
      await db.execute(
        "INSERT INTO permissions (id, permission_name, module, description, created_at) VALUES (?, ?, ?, ?, ?)",
        [crypto.randomUUID(), permName, mod, desc, now]
      );
    }
  }
  const allRoles = await db.queryAll("SELECT id, role_name FROM roles");
  const allPerms = await db.queryAll("SELECT id, permission_name FROM permissions");
  const permByName = new Map(allPerms.map((p) => [p.permission_name, p.id]));
  for (const role of allRoles) {
    const existingLinks = await db.queryOne(
      "SELECT COUNT(*) AS cnt FROM role_permissions WHERE role_id = ?",
      [role.id]
    );
    if (!existingLinks || Number(existingLinks.cnt) === 0) {
      const defaults = DEFAULT_ROLE_PERMISSIONS[role.role_name] || [];
      for (const permName of defaults) {
        const permId = permByName.get(permName);
        if (permId) {
          await db.execute(
            "INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
            [role.id, permId]
          );
        }
      }
    }
  }
  const defaultSettings = {
    queueRules: {
      urgencyWeight: 0.35,
      waitingTimeWeight: 0.25,
      appointmentProximityWeight: 0.2,
      slaUrgencyWeight: 0.2,
      highPriorityThreshold: 70,
      mediumPriorityThreshold: 40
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
    const existing = await db.queryOne("SELECT setting_key FROM system_settings WHERE setting_key = ?", [key]);
    if (!existing) {
      await db.execute(
        "INSERT INTO system_settings (setting_key, value_json, updated_at) VALUES (?, ?, ?)",
        [key, JSON.stringify(val), now]
      );
    }
  }
  const v3Backfill = await db.queryOne("SELECT setting_key FROM system_settings WHERE setting_key = ?", [
    "migration_v3_email_verified_backfill"
  ]);
  if (!v3Backfill) {
    await db.execute(
      `UPDATE users
       SET email_verified = ?, email_verified_at = COALESCE(email_verified_at, created_at, ?)
       WHERE status = 'ACTIVE' AND deleted_at IS NULL AND email_verified = ?`,
      [toDbBool(db, true), now, toDbBool(db, false)]
    );
    await db.execute(
      "INSERT INTO system_settings (setting_key, value_json, updated_at) VALUES (?, ?, ?)",
      ["migration_v3_email_verified_backfill", JSON.stringify({ completedAt: now }), now]
    );
  }
  const v5WelcomeBackfill = await db.queryOne("SELECT setting_key FROM system_settings WHERE setting_key = ?", [
    "migration_v5_welcome_backfill"
  ]);
  if (!v5WelcomeBackfill) {
    await db.execute(
      `UPDATE users
       SET welcome_shown_at = COALESCE(last_login_at, created_at, ?)
       WHERE welcome_shown_at IS NULL`,
      [now]
    );
    await db.execute(
      "INSERT INTO system_settings (setting_key, value_json, updated_at) VALUES (?, ?, ?)",
      ["migration_v5_welcome_backfill", JSON.stringify({ completedAt: now }), now]
    );
  }
  const adminRole = allRoles.find((r) => r.role_name === "ADMIN");
  const designatedAdmins = Array.from(
    new Set(
      [
        normalizeEmail(process.env.ADMIN_INITIAL_EMAIL) || PRIMARY_ADMIN_EMAIL,
        PRIMARY_ADMIN_EMAIL,
        SECONDARY_ADMIN_EMAIL
      ].filter((email) => isDesignatedAdminEmail(email))
    )
  );
  for (const adminEmail of designatedAdmins) {
    const existing = await db.queryOne(
      "SELECT id, role, status, deleted_at FROM users WHERE LOWER(TRIM(email)) = ? ORDER BY deleted_at IS NULL DESC LIMIT 1",
      [adminEmail]
    );
    if (existing && !existing.deleted_at) {
      if (existing.role !== "ADMIN") {
        await db.execute(
          "UPDATE users SET role = 'ADMIN', token_version = token_version + 1, updated_at = ? WHERE id = ?",
          [now, existing.id]
        );
      }
      if (adminRole) {
        await db.execute(
          "INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
          [existing.id, adminRole.id, now]
        );
      }
    }
  }
  const activeAdmin = await db.queryOne(
    "SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND deleted_at IS NULL"
  );
  if (!activeAdmin || Number(activeAdmin.cnt) === 0) {
    const existingByEmail = await db.queryOne("SELECT id FROM users WHERE LOWER(TRIM(email)) = ?", [PRIMARY_ADMIN_EMAIL]);
    if (!existingByEmail) {
      const adminId = crypto.randomUUID();
      const firstName = process.env.ADMIN_INITIAL_FIRST_NAME?.trim() || "Autho";
      const lastName = process.env.ADMIN_INITIAL_LAST_NAME?.trim() || "Flow";
      await db.execute(
        `INSERT INTO users (
          id, username, email, password_hash, first_name, last_name, role, status,
          organization, email_verified, email_verified_at, must_change_password, token_version, is_active, terms_accepted_at, created_at, updated_at
        ) VALUES (?, ?, ?, NULL, ?, ?, 'ADMIN', 'ACTIVE', 'AuthFlow Governance', ?, ?, 0, 1, 1, ?, ?, ?)`,
        [adminId, `admin_${adminId.slice(0, 6)}`, PRIMARY_ADMIN_EMAIL, firstName, lastName, toDbBool(db, true), now, now, now, now]
      );
      if (adminRole) {
        await db.execute(
          "INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
          [adminId, adminRole.id, now]
        );
      }
    }
  }
  const v4SeedGuard = await db.queryOne("SELECT setting_key FROM system_settings WHERE setting_key = ?", [
    "migration_v4_initial_seed_complete"
  ]);
  if (!v4SeedGuard) {
    const authCount = await db.queryOne("SELECT COUNT(*) AS cnt FROM authorizations");
    if (!authCount || Number(authCount.cnt) === 0) {
      await seedClinicalAuthorizations(db, now);
    }
    await db.execute(
      "INSERT INTO system_settings (setting_key, value_json, updated_at) VALUES (?, ?, ?)",
      ["migration_v4_initial_seed_complete", JSON.stringify({ completedAt: now }), now]
    );
  }
}
async function seedClinicalAuthorizations(db, nowIso) {
  const hoursAgo = (h) => new Date(Date.now() - h * 36e5).toISOString();
  const hoursAhead = (h) => new Date(Date.now() + h * 36e5).toISOString();
  const daysAhead = (d) => new Date(Date.now() + d * 864e5).toISOString();
  const cases = [
    {
      id: "pa-10001",
      paNumber: "PA-10001",
      patientId: "pt-1",
      patientName: "Eleanor Brooks",
      patientMrn: "MRN-88401",
      patientDob: "1978-04-12",
      doctorId: "doc-1",
      doctorName: "Marcus Chen, MD",
      hospitalId: "h-1",
      hospitalName: "MetroHealth Academic Medical Center",
      insuranceProviderId: "p-1",
      insuranceProviderName: "Apex Care National Health Plan",
      policyNumber: "POL-APX-839210",
      diagnosisCode: "I25.10",
      diagnosisDescription: "Atherosclerotic heart disease of native coronary artery",
      procedureCode: "92928",
      procedureName: "Percutaneous Transcatheter Coronary Stent Placement",
      treatmentType: "Cardiovascular Surgery",
      clinicalJustification: "Patient exhibits recurrent angina (CCS Class III) refractory to dual antianginal therapy. Coronary angiography demonstrates critical 85% stenosis of mid-LAD.",
      urgency: "URGENT",
      status: "UNDER_REVIEW",
      priority: "HIGH",
      priorityScore: 88.5,
      urgencyScore: 28,
      waitingTimeScore: 23.5,
      appointmentProximityScore: 19,
      slaUrgencyScore: 18,
      requestedDate: hoursAgo(18),
      appointmentDate: daysAhead(1),
      slaDeadline: hoursAhead(6),
      slaBreached: false,
      assignedReviewerName: "Rebecca Miller, RN",
      documents: [
        {
          id: "doc-101",
          authorizationId: "pa-10001",
          uploadedBy: "Marcus Chen, MD",
          documentType: "PRESCRIPTION",
          fileName: "Rx_CoronaryAngio_Intervention_Signed.pdf",
          fileSizeBytes: 420100,
          uploadTimestamp: hoursAgo(18),
          verificationStatus: "VERIFIED",
          extractedData: { patientName: "Eleanor Brooks", mrn: "MRN-88401", procedureCode: "92928", isMatch: true, confidence: 0.98 }
        },
        {
          id: "doc-102",
          authorizationId: "pa-10001",
          uploadedBy: "Marcus Chen, MD",
          documentType: "IMAGING_REPORT",
          fileName: "LAD_Angiography_Catheterization_Report.pdf",
          fileSizeBytes: 189e4,
          uploadTimestamp: hoursAgo(18),
          verificationStatus: "VERIFIED",
          extractedData: { patientName: "Eleanor Brooks", mrn: "MRN-88401", diagnosisCode: "I25.10", isMatch: true, confidence: 0.94 }
        }
      ],
      aiSummary: {
        completenessStatus: "COMPLETE",
        completenessScore: 0.95,
        missingDocuments: [],
        inconsistencies: [],
        summary: "Clinical documentation satisfies Level 1 Interventional Cardiology guidelines. Angiography confirms >70% LAD occlusion meeting payer criteria CP-CARD-02.",
        recommendedChecklist: ["Confirm antiplatelet regimen pre-op prescription", "Verify hospital inpatient admission pre-authorization"]
      },
      statusHistory: [
        { id: "sh-1", newStatus: "SUBMITTED", changedBy: "Marcus Chen, MD", timestamp: hoursAgo(18) },
        { id: "sh-2", oldStatus: "SUBMITTED", newStatus: "UNDER_REVIEW", changedBy: "Rebecca Miller, RN", timestamp: hoursAgo(12) }
      ]
    },
    {
      id: "pa-10002",
      paNumber: "PA-10002",
      patientId: "pt-2",
      patientName: "David Kim",
      patientMrn: "MRN-90218",
      patientDob: "1985-09-23",
      doctorId: "doc-2",
      doctorName: "Sofia Alvarez, MD",
      hospitalId: "h-2",
      hospitalName: "Summit Regional Healthcare Institute",
      insuranceProviderId: "p-2",
      insuranceProviderName: "Horizon Blue Shield Alliance",
      policyNumber: "POL-HBS-991823",
      diagnosisCode: "M23.22",
      diagnosisDescription: "Derangement of meniscus due to old tear or injury, right knee",
      procedureCode: "29881",
      procedureName: "Arthroscopy, knee, surgical; with meniscectomy",
      treatmentType: "Outpatient Orthopedic Procedure",
      clinicalJustification: "Persistent knee locking and pain despite 8-week conservative physical therapy. MRI exhibits medial meniscus radial tear.",
      urgency: "ROUTINE",
      status: "ADDITIONAL_INFORMATION_REQUIRED",
      priority: "MEDIUM",
      priorityScore: 54,
      urgencyScore: 15,
      waitingTimeScore: 18,
      appointmentProximityScore: 11,
      slaUrgencyScore: 10,
      requestedDate: hoursAgo(30),
      appointmentDate: daysAhead(5),
      slaDeadline: hoursAhead(18),
      slaBreached: false,
      assignedReviewerName: "Gregory Hastings, MD",
      additionalInfoRequested: "Please provide physical therapy attendance log and dated treatment notes showing completion of minimum 6 weeks supervised therapy.",
      documents: [
        {
          id: "doc-201",
          authorizationId: "pa-10002",
          uploadedBy: "Sofia Alvarez, MD",
          documentType: "PRESCRIPTION",
          fileName: "Surgical_Recommendation_Meniscectomy.pdf",
          fileSizeBytes: 31e4,
          uploadTimestamp: hoursAgo(30),
          verificationStatus: "VERIFIED",
          extractedData: { patientName: "David Kim", mrn: "MRN-90218", procedureCode: "29881", isMatch: true, confidence: 0.95 }
        }
      ],
      aiSummary: {
        completenessStatus: "ACTION_REQUIRED",
        completenessScore: 0.72,
        missingDocuments: ["Physical Therapy Progress Log & Discharge Summary"],
        inconsistencies: [],
        summary: "MRI confirms tear, but Horizon policy POL-ORTHO-09 mandates documented failure of conservative physical therapy before surgical arthroscopy approval.",
        recommendedChecklist: ["Request certified physical therapy clinic attendance log", "Verify patient pain score progression (VAS > 6)"]
      },
      statusHistory: [
        { id: "sh-20", newStatus: "SUBMITTED", changedBy: "Sofia Alvarez, MD", timestamp: hoursAgo(30) },
        { id: "sh-22", oldStatus: "UNDER_REVIEW", newStatus: "ADDITIONAL_INFORMATION_REQUIRED", changedBy: "Gregory Hastings, MD", reason: "Missing PT session attendance proof", timestamp: hoursAgo(10) }
      ]
    },
    {
      id: "pa-10003",
      paNumber: "PA-10003",
      patientId: "pt-3",
      patientName: "Sarah Jenkins",
      patientMrn: "MRN-77312",
      patientDob: "1962-11-05",
      doctorId: "doc-1",
      doctorName: "Marcus Chen, MD",
      hospitalId: "h-1",
      hospitalName: "MetroHealth Academic Medical Center",
      insuranceProviderId: "p-1",
      insuranceProviderName: "Apex Care National Health Plan",
      policyNumber: "POL-APX-839210",
      diagnosisCode: "C50.912",
      diagnosisDescription: "Malignant neoplasm of unspecified site of left female breast",
      procedureCode: "77301",
      procedureName: "Intensity Modulated Radiotherapy Plan (IMRT)",
      treatmentType: "Oncology Radiation",
      clinicalJustification: "Stage IIA invasive ductal carcinoma post-lumpectomy. IMRT required to spare left anterior descending coronary artery from excess cardiac radiation.",
      urgency: "URGENT",
      status: "APPROVED",
      priority: "HIGH",
      priorityScore: 78,
      urgencyScore: 28,
      waitingTimeScore: 20,
      appointmentProximityScore: 16,
      slaUrgencyScore: 14,
      requestedDate: hoursAgo(40),
      appointmentDate: daysAhead(3),
      slaDeadline: hoursAgo(16),
      slaBreached: false,
      assignedReviewerName: "Rebecca Miller, RN",
      decisionReason: "Clinical justification and cardiac risk dosimetry rationale satisfy NCCN radiation oncology clinical criteria CP-RAD-12.",
      documents: [],
      statusHistory: [
        { id: "sh-30", newStatus: "SUBMITTED", changedBy: "Marcus Chen, MD", timestamp: hoursAgo(40) },
        { id: "sh-32", oldStatus: "UNDER_REVIEW", newStatus: "APPROVED", changedBy: "Rebecca Miller, RN", reason: "Meets medical necessity criteria", timestamp: hoursAgo(20) }
      ]
    },
    {
      id: "pa-10010",
      paNumber: "PA-10010",
      patientId: "pt-5",
      patientName: "Aisha Khan",
      patientMrn: "MRN-55909",
      patientDob: "1970-08-30",
      doctorId: "doc-1",
      doctorName: "Marcus Chen, MD",
      hospitalId: "h-1",
      hospitalName: "MetroHealth Academic Medical Center",
      insuranceProviderId: "p-1",
      insuranceProviderName: "Apex Care National Health Plan",
      policyNumber: "POL-APX-839210",
      diagnosisCode: "I71.01",
      diagnosisDescription: "Dissection of thoracic aorta",
      procedureCode: "33880",
      procedureName: "Endovascular Repair of Descending Thoracic Aorta (TEVAR)",
      treatmentType: "Emergency Vascular Intervention",
      clinicalJustification: "Acute complicated Type B aortic dissection with renal malperfusion. Immediate TEVAR required.",
      urgency: "EMERGENCY",
      status: "UNDER_REVIEW",
      priority: "HIGH",
      priorityScore: 98.5,
      urgencyScore: 35,
      waitingTimeScore: 24.5,
      appointmentProximityScore: 19.5,
      slaUrgencyScore: 19.5,
      requestedDate: hoursAgo(9),
      appointmentDate: hoursAhead(4),
      slaDeadline: hoursAgo(3),
      slaBreached: true,
      assignedReviewerName: "Rebecca Miller, RN",
      documents: [
        {
          id: "doc-1001",
          authorizationId: "pa-10010",
          uploadedBy: "Marcus Chen, MD",
          documentType: "IMAGING_REPORT",
          fileName: "CTA_Aorta_Dissection_Stat.pdf",
          fileSizeBytes: 34e5,
          uploadTimestamp: hoursAgo(9),
          verificationStatus: "VERIFIED",
          extractedData: { patientName: "Aisha Khan", mrn: "MRN-55909", diagnosisCode: "I71.01", isMatch: true, confidence: 0.97 }
        }
      ],
      aiSummary: {
        completenessStatus: "COMPLETE",
        completenessScore: 0.97,
        missingDocuments: [],
        inconsistencies: [],
        summary: "Emergency CTA confirms complicated Type B thoracic aortic dissection requiring emergent TEVAR.",
        recommendedChecklist: ["Expedite vascular OR slot clearance"]
      },
      statusHistory: [
        { id: "sh-100", newStatus: "SUBMITTED", changedBy: "Marcus Chen, MD", timestamp: hoursAgo(9) },
        { id: "sh-101", oldStatus: "SUBMITTED", newStatus: "UNDER_REVIEW", changedBy: "Rebecca Miller, RN", timestamp: hoursAgo(7) }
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

// server/messaging.ts
import crypto2 from "crypto";
import nodemailer from "nodemailer";
import { OAuth2Client } from "google-auth-library";
function getGoogleClientId() {
  const id = process.env.GOOGLE_CLIENT_ID?.trim() || process.env.VITE_GOOGLE_CLIENT_ID?.trim();
  return id || null;
}
function isSmtpConfigured() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  return Boolean(host && user && pass);
}
function generateSixDigitOtp() {
  return crypto2.randomInt(0, 1e6).toString().padStart(6, "0");
}
function hashOtpCode(secret, challengeId, channel, identifier, code) {
  return crypto2.createHmac("sha256", secret).update(`${challengeId}:${channel}:${identifier}:${code}`).digest("hex");
}
function verifyOtpHash(expectedHash, candidateHash) {
  const a = Buffer.from(expectedHash, "hex");
  const b = Buffer.from(candidateHash, "hex");
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }
  return crypto2.timingSafeEqual(a, b);
}
var cachedTransporter = null;
var cachedTransporterKey = null;
var verifiedTransporterKey = null;
var DEFAULT_PLATFORM_EMAIL = "authflowai.platform@gmail.com";
var DEFAULT_EMAIL_SENDER = `AuthFlow AI <${DEFAULT_PLATFORM_EMAIL}>`;
function maskEmail(raw) {
  const value = String(raw || "").trim().toLowerCase();
  const atIdx = value.indexOf("@");
  if (atIdx <= 0) return "[invalid-email]";
  const local = value.slice(0, atIdx);
  const domain = value.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local.slice(0, 2)}***@${domain}`;
}
function resolveSmtpConfig() {
  const host = process.env.SMTP_HOST.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === "true" || port === 465;
  const user = process.env.SMTP_USER.trim();
  const rawPass = process.env.SMTP_PASS.trim();
  const pass = host.toLowerCase() === "smtp.gmail.com" ? rawPass.replace(/\s+/g, "") : rawPass;
  const rawFrom = process.env.SMTP_FROM?.trim();
  const from = rawFrom ? rawFrom.includes("<") ? rawFrom : `AuthFlow AI <${rawFrom}>` : `AuthFlow AI <${user || DEFAULT_PLATFORM_EMAIL}>`;
  return { host, port, secure, user, pass, from };
}
function extractSafeSmtpError(err) {
  const e = err;
  return {
    code: typeof e?.code === "string" ? e.code : void 0,
    responseCode: typeof e?.responseCode === "number" ? e.responseCode : void 0,
    command: typeof e?.command === "string" ? e.command : void 0,
    message: typeof e?.message === "string" ? e.message : "SMTP_SEND_FAILED"
  };
}
function getSmtpTransporter(config) {
  const key = `${config.host}:${config.port}:${config.secure}:${config.user}:${config.pass}`;
  if (!cachedTransporter || cachedTransporterKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      connectionTimeout: 1e4,
      greetingTimeout: 1e4,
      socketTimeout: 15e3,
      auth: { user: config.user, pass: config.pass }
    });
    cachedTransporterKey = key;
    verifiedTransporterKey = null;
  }
  return { transporter: cachedTransporter, key };
}
async function verifySmtpConnection() {
  if (!isSmtpConfigured()) {
    console.warn("[AuthFlow SMTP] Connection status: NOT_CONFIGURED (missing SMTP_HOST/SMTP_USER/SMTP_PASS)");
    return { connected: false, code: "SMTP_NOT_CONFIGURED", error: "SMTP_NOT_CONFIGURED" };
  }
  const config = resolveSmtpConfig();
  const { transporter, key } = getSmtpTransporter(config);
  if (verifiedTransporterKey === key) {
    return { connected: true };
  }
  try {
    await transporter.verify();
    verifiedTransporterKey = key;
    console.info("[AuthFlow SMTP] Connection status: VERIFIED", {
      host: config.host,
      port: config.port,
      secure: config.secure,
      user: config.user,
      from: config.from
    });
    return { connected: true };
  } catch (err) {
    verifiedTransporterKey = null;
    cachedTransporter = null;
    cachedTransporterKey = null;
    const safeErr = extractSafeSmtpError(err);
    console.error("[AuthFlow SMTP] Connection status: FAILED", {
      host: config.host,
      port: config.port,
      secure: config.secure,
      user: config.user,
      code: safeErr.code,
      responseCode: safeErr.responseCode,
      command: safeErr.command,
      message: safeErr.message
    });
    return {
      connected: false,
      code: safeErr.code,
      responseCode: safeErr.responseCode,
      command: safeErr.command,
      error: safeErr.message
    };
  }
}
async function sendEmailMessage(params) {
  if (!isSmtpConfigured()) {
    throw Object.assign(new Error("SMTP_NOT_CONFIGURED"), { code: "SMTP_NOT_CONFIGURED" });
  }
  const config = resolveSmtpConfig();
  const verification = await verifySmtpConnection();
  if (!verification.connected) {
    throw Object.assign(new Error(verification.error || "SMTP_CONNECTION_FAILED"), {
      code: verification.code || "SMTP_CONNECTION_FAILED",
      responseCode: verification.responseCode,
      command: verification.command
    });
  }
  const { transporter } = getSmtpTransporter(config);
  try {
    const info = await transporter.sendMail({
      from: config.from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html
    });
    const accepted = Array.isArray(info.accepted) ? info.accepted.map(String) : [];
    const rejected = Array.isArray(info.rejected) ? info.rejected.map(String) : [];
    if (accepted.length === 0 || rejected.length > 0) {
      const rejectErr = Object.assign(
        new Error(`SMTP server rejected recipient (${rejected.length} rejected, ${accepted.length} accepted)`),
        { code: "SMTP_RECIPIENT_REJECTED", rejected }
      );
      throw rejectErr;
    }
    console.info("[AuthFlow SMTP] Email accepted by SMTP server", {
      to: maskEmail(params.to),
      from: config.from,
      messageId: info.messageId,
      acceptedCount: accepted.length
    });
    return {
      messageId: info.messageId || "",
      accepted,
      rejected,
      response: typeof info.response === "string" ? info.response : void 0
    };
  } catch (err) {
    const safeErr = extractSafeSmtpError(err);
    if (safeErr.code && ["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EAUTH", "EPIPE"].includes(safeErr.code)) {
      verifiedTransporterKey = null;
      cachedTransporter = null;
      cachedTransporterKey = null;
    }
    console.error("[AuthFlow SMTP] Email delivery failed", {
      to: maskEmail(params.to),
      host: config.host,
      port: config.port,
      code: safeErr.code,
      responseCode: safeErr.responseCode,
      command: safeErr.command,
      message: safeErr.message
    });
    throw err;
  }
}
function normalizePhoneE164(rawPhone, countryCode = "+91") {
  if (!rawPhone || typeof rawPhone !== "string") return null;
  const trimmed = rawPhone.trim();
  if (!trimmed) return null;
  const compact = trimmed.replace(/[\s().-]/g, "");
  let normalized = "";
  if (compact.startsWith("+")) {
    normalized = compact;
  } else if (compact.startsWith("00")) {
    normalized = `+${compact.slice(2)}`;
  } else {
    const cleanCc = (countryCode || "+91").trim().replace(/[^\d+]/g, "");
    const prefix = cleanCc.startsWith("+") ? cleanCc : `+${cleanCc}`;
    const national = compact.replace(/^0+/, "");
    normalized = `${prefix}${national}`;
  }
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    return null;
  }
  return normalized;
}
var cachedOAuthClient = null;
var cachedOAuthClientId = null;
function getGoogleOAuthClient(clientId) {
  if (!cachedOAuthClient || cachedOAuthClientId !== clientId) {
    cachedOAuthClient = new OAuth2Client(clientId);
    cachedOAuthClientId = clientId;
  }
  return cachedOAuthClient;
}
async function verifyGoogleIdToken(idToken) {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error("GOOGLE_OAUTH_NOT_CONFIGURED");
  }
  const client = getGoogleOAuthClient(clientId);
  const ticket = await client.verifyIdToken({
    idToken,
    audience: clientId
  });
  const payload = ticket.getPayload();
  if (!payload) {
    throw new Error("INVALID_GOOGLE_TOKEN");
  }
  const validIssuers = /* @__PURE__ */ new Set(["https://accounts.google.com", "accounts.google.com"]);
  if (!payload.iss || !validIssuers.has(payload.iss)) {
    throw new Error("INVALID_GOOGLE_ISSUER");
  }
  if (payload.aud !== clientId) {
    throw new Error("INVALID_GOOGLE_AUDIENCE");
  }
  if (!payload.exp || payload.exp * 1e3 <= Date.now()) {
    throw new Error("EXPIRED_GOOGLE_TOKEN");
  }
  if (!payload.email || payload.email_verified !== true) {
    throw new Error("GOOGLE_EMAIL_NOT_VERIFIED");
  }
  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    emailVerified: true,
    givenName: payload.given_name?.trim() || payload.name?.split(/\s+/)[0] || "Patient",
    familyName: payload.family_name?.trim() || payload.name?.split(/\s+/).slice(1).join(" ") || "User",
    name: payload.name?.trim() || payload.email,
    picture: payload.picture?.trim() || null
  };
}

// server/emailTemplates.ts
function escapeHtml(raw) {
  return String(raw ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function wrapEmailLayout(params) {
  const safePreheader = escapeHtml(params.preheader);
  const safeHeading = escapeHtml(params.heading);
  const ctaBlock = params.ctaLabel && params.ctaUrl ? `<p style="margin:24px 0 8px 0;">
           <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;padding:11px 20px;background-color:#0f766e;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;border-radius:8px;">
             ${escapeHtml(params.ctaLabel)}
           </a>
         </p>` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="background-color:#0f766e;padding:20px 28px;">
              <span style="font-size:16px;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">AuthFlow AI</span>
              <span style="font-size:11px;color:#ccfbf1;margin-left:8px;font-weight:500;">Prior Authorization Platform</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 14px 0;font-size:20px;line-height:1.3;font-weight:700;color:#0f172a;">
                ${safeHeading}
              </h1>
              <div style="font-size:14px;line-height:1.6;color:#334155;">
                ${params.bodyHtml}
              </div>
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;line-height:1.5;color:#64748b;">
              Sent by AuthFlow AI (authflowai.platform@gmail.com). This is an automated transactional message &mdash; please do not reply directly with sensitive medical details.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
function buildOtpEmailTemplate(params) {
  const name = params.recipientName?.trim() || "there";
  const safeCode = escapeHtml(params.code);
  const safeName = escapeHtml(name);
  return {
    subject: "Your AuthFlow AI sign-in verification code",
    text: `Hello ${name},

Your AuthFlow AI 6-digit verification code is: ${params.code}

This code expires in 5 minutes and can only be used once. Never share this code with anyone.

If you did not request this code, you can safely ignore this email.`,
    html: wrapEmailLayout({
      preheader: "Your single-use 6-digit AuthFlow AI sign-in code expires in 5 minutes.",
      heading: "Your Sign-In Verification Code",
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 18px 0;">Use the single-use code below to finish signing in to your AuthFlow AI account:</p>
        <div style="margin:0 0 18px 0;padding:16px 20px;background-color:#f0fdfa;border:1px solid #99f6e4;border-radius:10px;text-align:center;">
          <span style="font-size:28px;font-weight:700;letter-spacing:0.28em;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#0f766e;">${safeCode}</span>
        </div>
        <p style="margin:0;font-size:13px;color:#475569;">This code expires in <strong>5 minutes</strong> and allows up to 5 attempts. Never share it with anyone.</p>
      `
    })
  };
}
function buildWelcomeEmailTemplate(params) {
  const safeName = escapeHtml(params.name);
  const roleLabel = params.role.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const safeRole = escapeHtml(roleLabel);
  const supportEmail = (params.supportEmail || process.env.SMTP_USER || "authflowai.platform@gmail.com").trim();
  const safeSupport = escapeHtml(supportEmail);
  const baseUrl = params.appBaseUrl.replace(/\/$/, "");
  return {
    subject: `Welcome to AuthFlow AI, ${params.name}!`,
    text: `Welcome to AuthFlow AI, ${params.name}!

Your AuthFlow AI account has been successfully created.
Assigned role: ${roleLabel}

AuthFlow AI helps care teams, hospitals, reviewers, and patients manage prior authorization requests, track approvals, upload secure documents, and receive timely updates.

Next steps:
1. Sign in at ${baseUrl}/login (using your password, Google Sign-In, or Email OTP).
2. Complete your profile at ${baseUrl}/profile.

Need help? Contact support at ${supportEmail}.`,
    html: wrapEmailLayout({
      preheader: "Welcome to AuthFlow AI \u2014 your account has been created.",
      heading: `Welcome to AuthFlow AI, ${params.name}!`,
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 14px 0;">Your <strong>AuthFlow AI</strong> account has been successfully created and is ready to use.</p>
        <div style="margin:0 0 16px 0;padding:12px 16px;background-color:#f0fdfa;border-left:4px solid #0f766e;border-radius:6px;font-size:13px;color:#0f172a;">
          <strong>Assigned Role:</strong> ${safeRole}
        </div>
        <p style="margin:0 0 12px 0;">AuthFlow AI streamlines healthcare prior authorizations by connecting patients, clinicians, hospitals, and reviewers in one secure platform for requests, documents, and real-time updates.</p>
        <p style="margin:0 0 8px 0;font-weight:600;color:#0f172a;">Getting started:</p>
        <ol style="margin:0 0 16px 18px;padding:0;font-size:13px;color:#334155;">
          <li style="margin-bottom:4px;">Sign in using your password, Google Sign-In, or single-use Email OTP.</li>
          <li>Complete your personal and role-specific details in your <strong>Profile</strong> page.</li>
        </ol>
        <p style="margin:0;font-size:12px;color:#64748b;">Need support? Reach our team at <a href="mailto:${safeSupport}" style="color:#0f766e;text-decoration:none;font-weight:600;">${safeSupport}</a>.</p>
      `,
      ctaLabel: "Sign In & Complete Profile",
      ctaUrl: `${baseUrl}/profile`
    })
  };
}
function buildAdditionalDocumentRequestEmailTemplate(params) {
  const name = params.recipientName.trim() || "User";
  const safeName = escapeHtml(name);
  const safePa = escapeHtml(params.paNumber);
  const safeDoc = escapeHtml(params.documentName);
  const safeReason = escapeHtml(params.reason);
  const safeInstructions = params.instructions ? escapeHtml(params.instructions) : "";
  const safeDue = params.dueDate ? escapeHtml(params.dueDate) : "";
  const safeRequester = params.requestedByName ? escapeHtml(params.requestedByName) : "Care Team / Reviewer";
  const uploadUrl = `${params.appBaseUrl.replace(/\/$/, "")}/documents`;
  const textLines = [
    `Hello ${name},`,
    "",
    `Additional documentation has been requested for prior authorization ${params.paNumber}.`,
    `Requested by: ${params.requestedByName || "Care Team / Reviewer"}`,
    `Document needed: ${params.documentName}`,
    `Reason: ${params.reason}`,
    params.instructions ? `Instructions: ${params.instructions}` : "",
    params.dueDate ? `Due date: ${params.dueDate}` : "",
    "",
    `Please sign in securely to upload the requested PDF document (do not reply with medical attachments):`,
    uploadUrl
  ].filter(Boolean);
  return {
    subject: `Additional Document Requested for ${params.paNumber}: ${params.documentName}`,
    text: textLines.join("\n"),
    html: wrapEmailLayout({
      preheader: `Please sign in to upload "${params.documentName}" for authorization ${params.paNumber}.`,
      heading: "Additional Document Requested",
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 16px 0;"><strong>${safeRequester}</strong> requested an additional document for your prior authorization request. For your privacy, please upload the file inside AuthFlow AI rather than emailing it.</p>
        <div style="padding:14px 16px;background-color:#fffbeb;border-left:4px solid #d97706;border-radius:6px;font-size:13px;color:#334155;">
          <div style="margin-bottom:6px;"><strong>Authorization Reference:</strong> <span style="font-family:ui-monospace,monospace;">${safePa}</span></div>
          <div style="margin-bottom:6px;"><strong>Requested Document:</strong> ${safeDoc}</div>
          <div style="margin-bottom:6px;"><strong>Reason:</strong> ${safeReason}</div>
          ${safeInstructions ? `<div style="margin-bottom:6px;"><strong>Instructions:</strong> ${safeInstructions}</div>` : ""}
          ${safeDue ? `<div><strong>Due Date:</strong> ${safeDue}</div>` : ""}
        </div>
        <p style="margin:14px 0 0 0;font-size:12px;color:#64748b;">Authentication is required before viewing or uploading any document.</p>
      `,
      ctaLabel: "Sign In & Upload Document",
      ctaUrl: uploadUrl
    })
  };
}
function buildDocumentUploadConfirmationEmailTemplate(params) {
  const name = params.recipientName.trim() || "User";
  const safeName = escapeHtml(name);
  const safeTitle = escapeHtml(params.documentTitle);
  const safePa = params.paNumber ? escapeHtml(params.paNumber) : "";
  const docsUrl = `${params.appBaseUrl.replace(/\/$/, "")}/documents`;
  return {
    subject: `Document Upload Confirmed${params.paNumber ? ` (${params.paNumber})` : ""}`,
    text: `Hello ${name},

Your document "${params.documentTitle}" has been uploaded securely to AuthFlow AI${params.paNumber ? ` for authorization ${params.paNumber}` : ""}.

View your documents after signing in: ${docsUrl}`,
    html: wrapEmailLayout({
      preheader: `Your document "${params.documentTitle}" is securely stored in AuthFlow AI.`,
      heading: "Document Upload Confirmed",
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 14px 0;">Your document <strong>${safeTitle}</strong> has been securely uploaded to AuthFlow AI${safePa ? ` and associated with authorization <strong style="font-family:ui-monospace,monospace;">${safePa}</strong>` : ""}.</p>
        <p style="margin:0;font-size:12px;color:#64748b;">No document files are attached to this email. Sign in to review or download your records anytime.</p>
      `,
      ctaLabel: "Open Documents",
      ctaUrl: docsUrl
    })
  };
}
function buildReviewerDocumentUploadedEmailTemplate(params) {
  const name = params.recipientName.trim() || "Reviewer";
  const safeName = escapeHtml(name);
  const safeUploader = escapeHtml(params.uploaderName || "A user");
  const safeTitle = escapeHtml(params.documentTitle);
  const safeReq = params.requestedDocumentName ? escapeHtml(params.requestedDocumentName) : "";
  const safePa = params.paNumber ? escapeHtml(params.paNumber) : "";
  const targetUrl = `${params.appBaseUrl.replace(/\/$/, "")}/documents`;
  return {
    subject: `Requested Document Uploaded${params.paNumber ? `: ${params.paNumber}` : ""}`,
    text: `Hello ${name},

${params.uploaderName || "A user"} uploaded "${params.documentTitle}"${params.requestedDocumentName ? ` in response to your request for "${params.requestedDocumentName}"` : ""}${params.paNumber ? ` (Reference: ${params.paNumber})` : ""}.

Sign in to AuthFlow AI to review it: ${targetUrl}`,
    html: wrapEmailLayout({
      preheader: `New document uploaded${params.paNumber ? ` for ${params.paNumber}` : ""}.`,
      heading: "Requested Document Uploaded",
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 14px 0;"><strong>${safeUploader}</strong> uploaded a new document inside AuthFlow AI.</p>
        <div style="padding:14px 16px;background-color:#f0fdfa;border-left:4px solid #0f766e;border-radius:6px;font-size:13px;color:#334155;">
          ${safePa ? `<div style="margin-bottom:6px;"><strong>Authorization Reference:</strong> <span style="font-family:ui-monospace,monospace;">${safePa}</span></div>` : ""}
          ${safeReq ? `<div style="margin-bottom:6px;"><strong>Fulfilled Request:</strong> ${safeReq}</div>` : ""}
          <div><strong>Uploaded File Title:</strong> ${safeTitle}</div>
        </div>
        <p style="margin:14px 0 0 0;font-size:12px;color:#64748b;">Sign in to preview this file securely. Documents are never attached to notification emails.</p>
      `,
      ctaLabel: "Review in AuthFlow AI",
      ctaUrl: targetUrl
    })
  };
}
function buildAuthorizationEventEmailTemplate(params) {
  const name = params.recipientName.trim() || "Team Member";
  const safeName = escapeHtml(name);
  const safePa = escapeHtml(params.paNumber);
  const safeProc = escapeHtml(params.procedureName || "Clinical procedure");
  const safePatient = params.patientName ? escapeHtml(params.patientName) : "";
  const safeReason = params.reason ? escapeHtml(params.reason) : "";
  const copy = {
    SUBMITTED: {
      subject: `Prior Authorization Submitted: ${params.paNumber}`,
      heading: `Authorization Request Submitted`,
      lead: `Prior authorization request ${params.paNumber} has been submitted and entered the review queue.`,
      accent: "#0f766e"
    },
    APPROVED: {
      subject: `Prior Authorization Approved: ${params.paNumber}`,
      heading: `Authorization Request Approved`,
      lead: `Good news \u2014 prior authorization request ${params.paNumber} has been approved.`,
      accent: "#047857"
    },
    DENIED: {
      subject: `Prior Authorization Update (Denied): ${params.paNumber}`,
      heading: `Authorization Request Denied`,
      lead: `Prior authorization request ${params.paNumber} was denied following clinical review.`,
      accent: "#be123c"
    },
    ADDITIONAL_INFORMATION_REQUIRED: {
      subject: `Action Required for Prior Authorization: ${params.paNumber}`,
      heading: `Additional Information Required`,
      lead: `A reviewer requested supplemental documentation before completing authorization ${params.paNumber}.`,
      accent: "#b45309"
    }
  };
  const meta = copy[params.eventType];
  const detailRows = [
    `<div style="margin-bottom:6px;"><strong>Reference:</strong> <span style="font-family:ui-monospace,monospace;">${safePa}</span></div>`,
    safePatient ? `<div style="margin-bottom:6px;"><strong>Patient:</strong> ${safePatient}</div>` : "",
    `<div style="margin-bottom:6px;"><strong>Procedure:</strong> ${safeProc}</div>`,
    safeReason ? `<div><strong>Notes:</strong> ${safeReason}</div>` : ""
  ].filter(Boolean).join("");
  return {
    subject: meta.subject,
    text: `Hello ${name},

${meta.lead}
Reference: ${params.paNumber}
Procedure: ${params.procedureName || "Clinical procedure"}${params.reason ? `
Notes: ${params.reason}` : ""}

Review details in AuthFlow AI: ${params.appBaseUrl}/authorizations`,
    html: wrapEmailLayout({
      preheader: meta.lead,
      heading: meta.heading,
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 16px 0;">${escapeHtml(meta.lead)}</p>
        <div style="padding:14px 16px;background-color:#f8fafc;border-left:4px solid ${meta.accent};border-radius:6px;font-size:13px;color:#334155;">
          ${detailRows}
        </div>
      `,
      ctaLabel: "View Request Details",
      ctaUrl: `${params.appBaseUrl.replace(/\/$/, "")}/authorizations`
    })
  };
}
function buildSecurityEventEmailTemplate(params) {
  const safeName = escapeHtml(params.recipientName || "User");
  return {
    subject: `AuthFlow AI Security Notice: ${params.eventTitle}`,
    text: `Hello ${params.recipientName || "User"},

${params.eventTitle}
${params.summary}

If you did not authorize this change, please contact an administrator immediately.
${params.appBaseUrl}`,
    html: wrapEmailLayout({
      preheader: params.summary,
      heading: params.eventTitle,
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0 0 14px 0;">${escapeHtml(params.summary)}</p>
        <p style="margin:0;font-size:12px;color:#64748b;">If you did not expect this account change, please contact your AuthFlow AI administrator immediately.</p>
      `,
      ctaLabel: "Open AuthFlow AI",
      ctaUrl: params.appBaseUrl
    })
  };
}
function buildAnnouncementEmailTemplate(params) {
  const safeName = escapeHtml(params.recipientName || "Team Member");
  return {
    subject: `AuthFlow AI Announcement: ${params.title}`,
    text: `Hello ${params.recipientName || "Team Member"},

${params.title}

${params.message}

${params.appBaseUrl}`,
    html: wrapEmailLayout({
      preheader: params.title,
      heading: params.title,
      bodyHtml: `
        <p style="margin:0 0 12px 0;">Hello ${safeName},</p>
        <p style="margin:0;white-space:pre-line;">${escapeHtml(params.message)}</p>
      `,
      ctaLabel: "Open Dashboard",
      ctaUrl: params.appBaseUrl
    })
  };
}
async function trySendEmail(params) {
  if (!isSmtpConfigured()) {
    console.warn("[AuthFlow Email] SMTP_NOT_CONFIGURED \u2014 skipping email delivery");
    return { sent: false, code: "SMTP_NOT_CONFIGURED", error: "SMTP_NOT_CONFIGURED" };
  }
  try {
    const info = await sendEmailMessage(params);
    return {
      sent: true,
      messageId: info.messageId,
      accepted: info.accepted,
      rejected: info.rejected
    };
  } catch (err) {
    const e = err;
    const code = typeof e?.code === "string" ? e.code : "SMTP_SEND_FAILED";
    const responseCode = typeof e?.responseCode === "number" ? e.responseCode : void 0;
    const command = typeof e?.command === "string" ? e.command : void 0;
    const message = typeof e?.message === "string" ? e.message : "SMTP_SEND_FAILED";
    console.warn("[AuthFlow Email] Delivery failed", { code, responseCode, command, message });
    return { sent: false, code, responseCode, command, error: message };
  }
}

// server/schemaInspector.ts
var SAFE_IDENT_RE = /^[a-z_][a-z0-9_]*$/i;
var TABLE_METADATA = {
  users: {
    domain: "Identity & RBAC",
    summary: "Core user accounts across Patient, Doctor, Hospital Staff, Insurance Reviewer, and Admin roles with status, verification, and Google OAuth identity."
  },
  roles: {
    domain: "Identity & RBAC",
    summary: "Role definitions (5 seeded system roles plus optional admin-created custom roles)."
  },
  permissions: {
    domain: "Identity & RBAC",
    summary: "Granular RBAC capability catalog grouped by functional module (21 seeded permissions)."
  },
  role_permissions: {
    domain: "Identity & RBAC",
    summary: "Join table implementing the M:N mapping between roles and permissions via a composite primary key."
  },
  user_roles: {
    domain: "Identity & RBAC",
    summary: "Join table linking users to assigned roles with audit metadata (assigned_by, assigned_at)."
  },
  refresh_tokens: {
    domain: "Auth & Security",
    summary: "Rotating HttpOnly refresh-token sessions stored strictly as SHA-256 hashes with revocation and rotation tracking."
  },
  password_reset_tokens: {
    domain: "Auth & Security",
    summary: "Single-use password reset and admin-invite tokens stored as SHA-256 hashes with expiration timestamps."
  },
  email_verification_tokens: {
    domain: "Auth & Security",
    summary: "Single-use email verification links (30-min TTL) stored as SHA-256 hashes for newly registered patients."
  },
  otp_challenges: {
    domain: "Auth & Security",
    summary: "6-digit Email OTP login challenges hashed with HMAC-SHA256, enforcing max attempts, expiry, and resend cooldown."
  },
  authorizations: {
    domain: "Clinical Core",
    summary: "Prior authorization requests combining indexed relational filter columns with full clinical document/AI JSON payloads."
  },
  notifications: {
    domain: "Clinical Core",
    summary: "Role-targeted and user-targeted workflow notifications referencing prior authorization numbers."
  },
  audit_logs: {
    domain: "Governance",
    summary: "Append-only security and clinical compliance audit trail recording actor, target, action, entity, reason, and IP."
  },
  system_settings: {
    domain: "Governance",
    summary: "Key-value JSON configuration store for smart queue weights, SLA thresholds, security policies, and migration markers."
  },
  user_profiles: {
    domain: "Identity & RBAC",
    summary: "Extended personal and role-specific profile details (patient emergency contact, doctor credentials, hospital contact, admin profile)."
  },
  user_documents: {
    domain: "Clinical Core",
    summary: "Metadata for uploaded medical PDFs linked to users and prior authorizations (Drive file ID or private local key, hash, scan status)."
  },
  google_integrations: {
    domain: "Governance",
    summary: "Non-secret Google Drive folder and Google Sheets tracker metadata, auto-sync toggle, and last sync status."
  },
  document_audit_logs: {
    domain: "Governance",
    summary: "Immutable audit trail for document upload, preview, download, and deletion events."
  },
  user_preferences: {
    domain: "Identity & RBAC",
    summary: "Per-user UI theme preference (light/dark/system) and email notification toggles."
  },
  document_requests: {
    domain: "Clinical Core",
    summary: "Additional document requests issued by doctors, reviewers, staff, or admins linked to prior authorizations."
  },
  email_notification_logs: {
    domain: "Governance",
    summary: "Persistent transactional email queue & delivery audit log with idempotency keys and retry tracking."
  },
  support_tickets: {
    domain: "Governance",
    summary: "User-submitted Contact Support inquiries with unique ticket references, statuses, and rate-limited intake."
  },
  user_avatars: {
    domain: "Identity & RBAC",
    summary: "Persistent base64-encoded user profile picture storage (PNG/JPEG/WebP, max 2 MB, SHA-256 verified)."
  }
};
var COLUMN_NOTES = {
  users: {
    id: "UUID primary key generated via crypto.randomUUID()",
    username: "Unique handle generated on signup or admin invite",
    email: "Unique email (also indexed case-insensitively via idx_users_email_lower)",
    password_hash: "bcrypt hash (cost 12); NULL for Google-only accounts",
    role: "Primary active role (PATIENT, DOCTOR, HOSPITAL_STAFF, INSURANCE_REVIEWER, ADMIN)",
    status: "ACTIVE | INACTIVE | SUSPENDED | PENDING",
    mrn: "Medical Record Number generated for patients (e.g. MRN-88401)",
    must_change_password: "Forces redirect to /change-password on next login (1/0)",
    token_version: "Incremented on logout-all/suspension to invalidate active JWTs immediately",
    is_active: "Boolean active flag synced with status (1/0)",
    deleted_at: "Soft-delete timestamp; preserves audit and clinical history",
    email_verified: "Migrated column: 1 once email link or Google OAuth verified",
    phone_verified: "Migrated column: tracks phone verification state",
    google_subject_id: "Google OAuth sub claim; partial unique index excludes NULLs",
    avatar_url: "Optional profile picture URL from OAuth or profile update"
  },
  roles: {
    id: "UUID primary key",
    role_name: "Unique uppercase role identifier (e.g. ADMIN)",
    is_system: "1 for seeded core roles that cannot be deleted"
  },
  permissions: {
    id: "UUID primary key",
    permission_name: "Unique capability key (e.g. AUTH_REQUEST_ADJUDICATE)",
    module: "Functional grouping shown in the Admin Permissions Matrix"
  },
  role_permissions: {
    role_id: "Part 1 of composite PK; points to roles.id",
    permission_id: "Part 2 of composite PK; points to permissions.id"
  },
  user_roles: {
    user_id: "Part 1 of composite PK; points to users.id",
    role_id: "Part 2 of composite PK; points to roles.id",
    assigned_by: "Admin users.id who granted the role (nullable for self-signup)"
  },
  refresh_tokens: {
    user_id: "Owner account (users.id)",
    token_hash: "SHA-256 hex digest of raw HttpOnly refresh cookie token",
    revoked_at: "Timestamp when rotated out or explicitly logged out",
    replaced_by_token_hash: "Chain pointer to successor token hash on rotation"
  },
  password_reset_tokens: {
    user_id: "Target account (users.id)",
    token_hash: "SHA-256 hex digest of single-use reset/invite token",
    token_type: "PASSWORD_RESET or ACCOUNT_INVITE",
    used_at: "Prevents replay once consumed",
    created_by: "Admin users.id if issued via admin reset/invite"
  },
  email_verification_tokens: {
    user_id: "Target account (users.id)",
    token_hash: "SHA-256 hex digest of 30-min verification token",
    used_at: "Marks token consumed after verification"
  },
  otp_challenges: {
    user_id: "Target account (users.id)",
    channel: "EMAIL (only email OTP active)",
    purpose: "LOGIN challenge purpose",
    target: "Normalized lowercase email recipient",
    code_hash: "HMAC-SHA256 digest binding challengeId, channel, target, and OTP code",
    attempts: "Failed verification counter",
    max_attempts: "Lockout limit (5 attempts)",
    resend_available_at: "60s cooldown timestamp",
    invalidated_at: "Set when superseded by a newer code or locked out"
  },
  authorizations: {
    id: "Case identifier (e.g. pa-10001)",
    pa_number: "Unique human-readable prior authorization code (e.g. PA-10001)",
    patient_email: "Optional email link for patient portal scoping",
    patient_user_id: "Patient identifier linked to portal user",
    doctor_user_id: "Submitting physician users.id",
    priority_score: "Computed smart queue score (0\u2013100)",
    data_json: "Full serialized PriorAuthorization payload (documents, AI summary, statusHistory)"
  },
  notifications: {
    target_role: "Role audience (e.g. INSURANCE_REVIEWER)",
    target_user_id: "Optional direct recipient users.id",
    reference_pa_number: "Logical link to authorizations.pa_number",
    is_read: "Read acknowledgement flag (0/1)"
  },
  audit_logs: {
    user_id: "Actor users.id (nullable for blocked anonymous attempts)",
    target_user_id: "Affected users.id for account governance actions",
    action: "Event code (e.g. LOGIN_SUCCESS, CREATE_AUTHORIZATION)",
    entity_type: "Resource category (USER, AUTHORIZATION, ROLE, SETTING)",
    entity_id: "ID or PA number of the affected record"
  },
  system_settings: {
    setting_key: "Unique config key (queueRules, slaRules, securityPolicy, migration markers)",
    value_json: "Serialized configuration JSON object",
    updated_by: "Admin users.id who last saved the setting"
  },
  user_profiles: {
    user_id: "1:1 link to users.id",
    license_number: "Clinician license/NPI metadata (Doctors only)",
    pending_email_change: "Stores requested email pending verification; never auto-switches email"
  },
  user_documents: {
    owner_user_id: "Document owner users.id",
    authorization_id: "Optional link to authorizations.id",
    storage_provider: "GOOGLE_DRIVE or LOCAL_PRIVATE",
    drive_file_id: "Private Google Drive file ID (no public links created)",
    local_storage_key: "Random UUID filename inside private .data/uploads/documents/"
  },
  google_integrations: {
    provider: "GOOGLE_DRIVE or GOOGLE_SHEETS",
    scope_key: "User ID for Drive or GLOBAL for Admin Sheets tracker",
    spreadsheet_id: "ID of AuthFlow AI Prior Authorization Tracker spreadsheet"
  },
  document_audit_logs: {
    document_id: "Affected user_documents.id",
    actor_user_id: "Authenticated user performing UPLOAD/VIEW/DOWNLOAD/DELETE"
  }
};
var LOGICAL_RELATIONSHIPS = [
  {
    id: "rel-user-roles-user",
    fromTable: "user_roles",
    fromColumn: "user_id",
    toTable: "users",
    toColumn: "id",
    cardinality: "N:1",
    label: "has role assignment",
    usage: "resolveUserPermissions() joins user_roles to compute effective RBAC capabilities."
  },
  {
    id: "rel-user-roles-role",
    fromTable: "user_roles",
    fromColumn: "role_id",
    toTable: "roles",
    toColumn: "id",
    cardinality: "N:1",
    label: "references role",
    usage: "Assigns users to core or custom roles (M:N between users and roles)."
  },
  {
    id: "rel-role-perms-role",
    fromTable: "role_permissions",
    fromColumn: "role_id",
    toTable: "roles",
    toColumn: "id",
    cardinality: "N:1",
    label: "grants to role",
    usage: "Links each role to its authorized module permissions."
  },
  {
    id: "rel-role-perms-perm",
    fromTable: "role_permissions",
    fromColumn: "permission_id",
    toTable: "permissions",
    toColumn: "id",
    cardinality: "N:1",
    label: "grants permission",
    usage: "Completes the M:N RBAC matrix queried by /api/admin/roles and middleware."
  },
  {
    id: "rel-refresh-user",
    fromTable: "refresh_tokens",
    fromColumn: "user_id",
    toTable: "users",
    toColumn: "id",
    cardinality: "N:1",
    label: "session token for",
    usage: "Tracks rotatable HttpOnly sessions and revokes all sessions on logout/suspend."
  },
  {
    id: "rel-pw-reset-user",
    fromTable: "password_reset_tokens",
    fromColumn: "user_id",
    toTable: "users",
    toColumn: "id",
    cardinality: "N:1",
    label: "reset token for",
    usage: "Single-use password reset and staff account invitation links."
  },
  {
    id: "rel-email-verify-user",
    fromTable: "email_verification_tokens",
    fromColumn: "user_id",
    toTable: "users",
    toColumn: "id",
    cardinality: "N:1",
    label: "verifies email of",
    usage: "Marks users.email_verified = 1 upon clicking the emailed link."
  },
  {
    id: "rel-otp-user",
    fromTable: "otp_challenges",
    fromColumn: "user_id",
    toTable: "users",
    toColumn: "id",
    cardinality: "N:1",
    label: "OTP challenge for",
    usage: "Stores active HMAC-hashed 6-digit Email OTP login codes."
  },
  {
    id: "rel-auth-patient",
    fromTable: "authorizations",
    fromColumn: "patient_user_id",
    toTable: "users",
    toColumn: "id",
    cardinality: "N:1",
    label: "requested for patient",
    usage: "Enforces patient-only ownership checks on GET/PUT /api/authorizations."
  },
  {
    id: "rel-auth-doctor",
    fromTable: "authorizations",
    fromColumn: "doctor_user_id",
    toTable: "users",
    toColumn: "id",
    cardinality: "N:1",
    label: "submitted by doctor",
    usage: "Recorded as req.authUser.id when creating a new prior authorization."
  },
  {
    id: "rel-notif-user",
    fromTable: "notifications",
    fromColumn: "target_user_id",
    toTable: "users",
    toColumn: "id",
    cardinality: "N:1",
    label: "notifies user",
    usage: "Optional user-scoped delivery alongside role-level notifications."
  },
  {
    id: "rel-notif-pa",
    fromTable: "notifications",
    fromColumn: "reference_pa_number",
    toTable: "authorizations",
    toColumn: "pa_number",
    cardinality: "N:1",
    label: "references PA",
    usage: "Deep-links workflow notifications to the corresponding prior authorization."
  },
  {
    id: "rel-audit-actor",
    fromTable: "audit_logs",
    fromColumn: "user_id",
    toTable: "users",
    toColumn: "id",
    cardinality: "N:1",
    label: "performed by",
    usage: "Attributes every security or clinical mutation to the authenticated actor."
  },
  {
    id: "rel-audit-target",
    fromTable: "audit_logs",
    fromColumn: "target_user_id",
    toTable: "users",
    toColumn: "id",
    cardinality: "N:1",
    label: "targets user",
    usage: "Tracks role changes, suspensions, and password resets against the target account."
  },
  {
    id: "rel-settings-user",
    fromTable: "system_settings",
    fromColumn: "updated_by",
    toTable: "users",
    toColumn: "id",
    cardinality: "N:1",
    label: "updated by admin",
    usage: "Stores which administrator last saved queue, SLA, or security policies."
  },
  {
    id: "rel-profile-user",
    fromTable: "user_profiles",
    fromColumn: "user_id",
    toTable: "users",
    toColumn: "id",
    cardinality: "1:1",
    label: "extends profile of",
    usage: "Stores role-specific personal, clinical, hospital, and admin details."
  },
  {
    id: "rel-docs-owner",
    fromTable: "user_documents",
    fromColumn: "owner_user_id",
    toTable: "users",
    toColumn: "id",
    cardinality: "N:1",
    label: "owned by user",
    usage: "Enforces strict ownership/RBAC checks on preview, download, and deletion."
  },
  {
    id: "rel-docs-auth",
    fromTable: "user_documents",
    fromColumn: "authorization_id",
    toTable: "authorizations",
    toColumn: "id",
    cardinality: "N:1",
    label: "supports authorization",
    usage: "Associates medical PDF reports with a specific prior authorization request."
  }
];
function buildFallbackPgDdl(tableName, columns) {
  const lines = columns.map((col) => {
    const parts = [`  ${col.name} ${col.type || "TEXT"}`];
    if (col.isPrimaryKey && columns.filter((c) => c.isPrimaryKey).length === 1) {
      parts.push("PRIMARY KEY");
    }
    if (col.notNull) parts.push("NOT NULL");
    if (col.defaultValue !== null) parts.push(`DEFAULT ${col.defaultValue}`);
    return parts.join(" ");
  });
  const pks = columns.filter((c) => c.isPrimaryKey).sort((a, b) => a.primaryKeyOrder - b.primaryKeyOrder);
  if (pks.length > 1) {
    lines.push(`  PRIMARY KEY (${pks.map((c) => c.name).join(", ")})`);
  }
  return `CREATE TABLE ${tableName} (
${lines.join(",\n")}
);`;
}
async function inspectDatabaseSchema(db) {
  const generatedAt = (/* @__PURE__ */ new Date()).toISOString();
  const tables = [];
  const declaredFkKeySet = /* @__PURE__ */ new Set();
  let foreignKeysPragmaEnabled = null;
  let journalMode = null;
  let declaredSqlForeignKeyCount = 0;
  if (db.kind === "sqlite") {
    const fkPragma = await db.queryOne("PRAGMA foreign_keys");
    if (fkPragma && typeof fkPragma.foreign_keys === "number") {
      foreignKeysPragmaEnabled = fkPragma.foreign_keys === 1;
    }
    const jmPragma = await db.queryOne("PRAGMA journal_mode");
    journalMode = jmPragma?.journal_mode ? String(jmPragma.journal_mode).toUpperCase() : null;
    const rawTables = await db.queryAll(
      `SELECT name, sql FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
       ORDER BY name ASC`
    );
    for (const rawTable of rawTables) {
      const tableName = rawTable.name;
      if (!SAFE_IDENT_RE.test(tableName)) continue;
      const colRows = await db.queryAll(`PRAGMA table_info("${tableName}")`);
      const fkRows = await db.queryAll(`PRAGMA foreign_key_list("${tableName}")`);
      const idxRows = await db.queryAll(`PRAGMA index_list("${tableName}")`);
      const idxSqlRows = await db.queryAll(
        `SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ?`,
        [tableName]
      );
      const idxSqlMap = new Map(idxSqlRows.map((r) => [r.name, r.sql]));
      const uniqueSingleCols = /* @__PURE__ */ new Set();
      const indexes = [];
      for (const idx of idxRows) {
        if (!SAFE_IDENT_RE.test(idx.name)) continue;
        const idxCols = await db.queryAll(`PRAGMA index_info("${idx.name}")`);
        const cols = idxCols.map((c) => c.name).filter(Boolean);
        if (idx.unique === 1 && cols.length === 1 && idx.partial === 0) {
          uniqueSingleCols.add(cols[0]);
        }
        indexes.push({
          name: idx.name,
          unique: idx.unique === 1,
          columns: cols,
          partial: idx.partial === 1,
          sql: idxSqlMap.get(idx.name) || null
        });
      }
      const declaredForeignKeys = fkRows.map((fk) => {
        declaredFkKeySet.add(`${tableName}.${fk.from}->${fk.table}.${fk.to}`);
        return {
          fromColumn: fk.from,
          toTable: fk.table,
          toColumn: fk.to,
          onUpdate: fk.on_update,
          onDelete: fk.on_delete
        };
      });
      declaredSqlForeignKeyCount += declaredForeignKeys.length;
      const countRow = await db.queryOne(`SELECT COUNT(*) AS cnt FROM "${tableName}"`);
      const rowCount = Number(countRow?.cnt || 0);
      const relByCol = /* @__PURE__ */ new Map();
      for (const rel of LOGICAL_RELATIONSHIPS) {
        if (rel.fromTable === tableName) {
          relByCol.set(rel.fromColumn, { table: rel.toTable, column: rel.toColumn });
        }
      }
      for (const fk of declaredForeignKeys) {
        relByCol.set(fk.fromColumn, { table: fk.toTable, column: fk.toColumn });
      }
      const columns = colRows.map((col) => {
        const ref = relByCol.get(col.name);
        return {
          name: col.name,
          type: col.type || "TEXT",
          notNull: col.notnull === 1,
          defaultValue: col.dflt_value ?? null,
          primaryKeyOrder: col.pk,
          isPrimaryKey: col.pk > 0,
          isUnique: uniqueSingleCols.has(col.name) || col.pk > 0,
          isForeignKey: Boolean(ref),
          references: ref,
          note: COLUMN_NOTES[tableName]?.[col.name] || ""
        };
      });
      const primaryKeys = columns.filter((c) => c.isPrimaryKey).sort((a, b) => a.primaryKeyOrder - b.primaryKeyOrder).map((c) => c.name);
      const meta = TABLE_METADATA[tableName] || {
        domain: "Governance",
        summary: "Application database table."
      };
      tables.push({
        name: tableName,
        domain: meta.domain,
        summary: meta.summary,
        rowCount,
        ddl: rawTable.sql ? `${rawTable.sql};` : buildFallbackPgDdl(tableName, columns),
        primaryKeys,
        columns,
        indexes,
        declaredForeignKeys
      });
    }
  } else {
    const rawTables = await db.queryAll(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name ASC`
    );
    const pkRows = await db.queryAll(
      `SELECT tc.table_name, kcu.column_name, kcu.ordinal_position
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
       WHERE tc.table_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY'`
    );
    const pkMap = /* @__PURE__ */ new Map();
    for (const r of pkRows) {
      if (!pkMap.has(r.table_name)) pkMap.set(r.table_name, /* @__PURE__ */ new Map());
      pkMap.get(r.table_name).set(r.column_name, Number(r.ordinal_position));
    }
    const fkRows = await db.queryAll(
      `SELECT tc.table_name, kcu.column_name,
              ccu.table_name AS foreign_table_name,
              ccu.column_name AS foreign_column_name
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
       JOIN information_schema.constraint_column_usage ccu
         ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
       WHERE tc.table_schema = 'public' AND tc.constraint_type = 'FOREIGN KEY'`
    );
    const pgIdxRows = await db.queryAll(
      `SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'`
    );
    for (const rawTable of rawTables) {
      const tableName = rawTable.table_name;
      if (!SAFE_IDENT_RE.test(tableName)) continue;
      const colRows = await db.queryAll(
        `SELECT column_name, data_type, is_nullable, column_default
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = ?
         ORDER BY ordinal_position ASC`,
        [tableName]
      );
      const tFks = fkRows.filter((f) => f.table_name === tableName).map((f) => {
        declaredFkKeySet.add(`${tableName}.${f.column_name}->${f.foreign_table_name}.${f.foreign_column_name}`);
        return {
          fromColumn: f.column_name,
          toTable: f.foreign_table_name,
          toColumn: f.foreign_column_name,
          onUpdate: "NO ACTION",
          onDelete: "NO ACTION"
        };
      });
      declaredSqlForeignKeyCount += tFks.length;
      const indexes = pgIdxRows.filter((i) => i.tablename === tableName).map((i) => ({
        name: i.indexname,
        unique: i.indexdef.toUpperCase().includes("CREATE UNIQUE INDEX"),
        columns: [],
        partial: i.indexdef.toUpperCase().includes(" WHERE "),
        sql: i.indexdef
      }));
      const countRow = await db.queryOne(`SELECT COUNT(*) AS cnt FROM "${tableName}"`);
      const rowCount = Number(countRow?.cnt || 0);
      const tPkMap = pkMap.get(tableName) || /* @__PURE__ */ new Map();
      const relByCol = /* @__PURE__ */ new Map();
      for (const rel of LOGICAL_RELATIONSHIPS) {
        if (rel.fromTable === tableName) relByCol.set(rel.fromColumn, { table: rel.toTable, column: rel.toColumn });
      }
      for (const fk of tFks) {
        relByCol.set(fk.fromColumn, { table: fk.toTable, column: fk.toColumn });
      }
      const columns = colRows.map((col) => {
        const pkOrder = tPkMap.get(col.column_name) || 0;
        const ref = relByCol.get(col.column_name);
        return {
          name: col.column_name,
          type: col.data_type.toUpperCase(),
          notNull: col.is_nullable === "NO",
          defaultValue: col.column_default ?? null,
          primaryKeyOrder: pkOrder,
          isPrimaryKey: pkOrder > 0,
          isUnique: pkOrder > 0,
          isForeignKey: Boolean(ref),
          references: ref,
          note: COLUMN_NOTES[tableName]?.[col.column_name] || ""
        };
      });
      const primaryKeys = columns.filter((c) => c.isPrimaryKey).sort((a, b) => a.primaryKeyOrder - b.primaryKeyOrder).map((c) => c.name);
      const meta = TABLE_METADATA[tableName] || {
        domain: "Governance",
        summary: "Application database table."
      };
      tables.push({
        name: tableName,
        domain: meta.domain,
        summary: meta.summary,
        rowCount,
        ddl: buildFallbackPgDdl(tableName, columns),
        primaryKeys,
        columns,
        indexes,
        declaredForeignKeys: tFks
      });
    }
  }
  const domainOrder = {
    "Identity & RBAC": 1,
    "Auth & Security": 2,
    "Clinical Core": 3,
    "Governance": 4
  };
  tables.sort((a, b) => {
    const d = domainOrder[a.domain] - domainOrder[b.domain];
    return d !== 0 ? d : a.name.localeCompare(b.name);
  });
  const existingTableNames = new Set(tables.map((t) => t.name));
  const relationships = LOGICAL_RELATIONSHIPS.filter(
    (r) => existingTableNames.has(r.fromTable) && existingTableNames.has(r.toTable)
  ).map((r) => ({
    ...r,
    enforcement: declaredFkKeySet.has(`${r.fromTable}.${r.fromColumn}->${r.toTable}.${r.toColumn}`) ? "SQL_FK" : "APP_ENFORCED"
  }));
  return {
    engine: db.kind,
    databaseLabel: db.kind === "sqlite" ? ".data/authflow.db" : "PostgreSQL",
    foreignKeysPragmaEnabled,
    journalMode,
    declaredSqlForeignKeyCount,
    generatedAt,
    tables,
    relationships
  };
}

// server/workspaceRoutes.ts
import express from "express";
import crypto6 from "crypto";
import jwt from "jsonwebtoken";

// server/fileSecurity.ts
import crypto3 from "crypto";
import fs2 from "fs";
import path2 from "path";
var MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024;
var MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024;
var UPLOADS_ROOT = path2.resolve(process.cwd(), ".data", "uploads");
var AVATARS_DIR = path2.resolve(UPLOADS_ROOT, "avatars");
var DOCUMENTS_DIR = path2.resolve(UPLOADS_ROOT, "documents");
function ensureUploadDirs() {
  fs2.mkdirSync(AVATARS_DIR, { recursive: true, mode: 448 });
  fs2.mkdirSync(DOCUMENTS_DIR, { recursive: true, mode: 448 });
}
function sanitizeFileName(raw, fallback = "document.pdf") {
  const base = path2.basename(String(raw || "").trim()).replace(/[^a-zA-Z0-9._ -]/g, "_");
  const collapsed = base.replace(/\s+/g, " ").replace(/\.{2,}/g, ".").trim();
  if (!collapsed) return fallback;
  return collapsed.slice(0, 140);
}
function decodeBase64Payload(raw) {
  const cleaned = String(raw || "").trim().replace(/^data:[^;]+;base64,/i, "");
  if (!cleaned) {
    throw new Error("File payload is empty.");
  }
  return Buffer.from(cleaned, "base64");
}
function validatePdfBuffer(buffer, fileName, declaredMime) {
  if (!buffer || buffer.length === 0) {
    return { ok: false, message: "The uploaded PDF file is empty." };
  }
  if (buffer.length > MAX_PDF_SIZE_BYTES) {
    return { ok: false, message: "PDF file exceeds the maximum allowed size of 10 MB." };
  }
  const lowerName = String(fileName || "").toLowerCase();
  if (!lowerName.endsWith(".pdf")) {
    return { ok: false, message: "Only .pdf documents are allowed." };
  }
  if (declaredMime && declaredMime.toLowerCase() !== "application/pdf") {
    return { ok: false, message: "Only application/pdf MIME type is allowed for medical documents." };
  }
  const header = buffer.subarray(0, 5).toString("ascii");
  if (header !== "%PDF-") {
    return { ok: false, message: "File content does not match a valid PDF document signature." };
  }
  const safeBase = sanitizeFileName(fileName, "document.pdf");
  const safeFileName = safeBase.toLowerCase().endsWith(".pdf") ? safeBase : `${safeBase}.pdf`;
  const sha256 = crypto3.createHash("sha256").update(buffer).digest("hex");
  return { ok: true, mimeType: "application/pdf", safeFileName, sha256 };
}
function validateImageBuffer(buffer, fileName, declaredMime) {
  if (!buffer || buffer.length === 0) {
    return { ok: false, message: "The uploaded image file is empty." };
  }
  if (buffer.length > MAX_AVATAR_SIZE_BYTES) {
    return { ok: false, message: "Profile image exceeds the maximum allowed size of 2 MB." };
  }
  const isPng = buffer.length >= 8 && buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71 && buffer[4] === 13 && buffer[5] === 10 && buffer[6] === 26 && buffer[7] === 10;
  const isJpeg = buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  const isWebp = buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  if (isPng) {
    if (declaredMime && !["image/png"].includes(declaredMime.toLowerCase())) {
      return { ok: false, message: "Image content does not match the declared file type." };
    }
    return {
      ok: true,
      mimeType: "image/png",
      ext: "png",
      sha256: crypto3.createHash("sha256").update(buffer).digest("hex")
    };
  }
  if (isJpeg) {
    if (declaredMime && !["image/jpeg", "image/jpg"].includes(declaredMime.toLowerCase())) {
      return { ok: false, message: "Image content does not match the declared file type." };
    }
    return {
      ok: true,
      mimeType: "image/jpeg",
      ext: "jpg",
      sha256: crypto3.createHash("sha256").update(buffer).digest("hex")
    };
  }
  if (isWebp) {
    if (declaredMime && !["image/webp"].includes(declaredMime.toLowerCase())) {
      return { ok: false, message: "Image content does not match the declared file type." };
    }
    return {
      ok: true,
      mimeType: "image/webp",
      ext: "webp",
      sha256: crypto3.createHash("sha256").update(buffer).digest("hex")
    };
  }
  const lower = String(fileName || "").toLowerCase();
  if (lower.endsWith(".svg")) {
    return { ok: false, message: "SVG images are not permitted for security reasons. Please upload PNG, JPEG, or WebP." };
  }
  return { ok: false, message: "Unsupported image format. Please upload a valid PNG, JPEG, or WebP image." };
}
function resolvePrivateStoragePath(bucket, storageKey) {
  const baseDir = bucket === "avatars" ? AVATARS_DIR : DOCUMENTS_DIR;
  const cleanKey = path2.basename(String(storageKey || "").trim());
  if (!cleanKey || !/^[a-zA-Z0-9._-]+$/.test(cleanKey)) {
    throw new Error("Invalid storage key.");
  }
  const resolved = path2.resolve(baseDir, cleanKey);
  if (!resolved.startsWith(baseDir + path2.sep)) {
    throw new Error("Path traversal attempt blocked.");
  }
  return resolved;
}
function savePrivateFile(bucket, ext, buffer) {
  ensureUploadDirs();
  const safeExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "bin";
  const storageKey = `${crypto3.randomUUID()}.${safeExt}`;
  const targetPath = resolvePrivateStoragePath(bucket, storageKey);
  fs2.writeFileSync(targetPath, buffer, { mode: 384 });
  return storageKey;
}
function readPrivateFile(bucket, storageKey) {
  try {
    const targetPath = resolvePrivateStoragePath(bucket, storageKey);
    if (!fs2.existsSync(targetPath)) return null;
    return fs2.readFileSync(targetPath);
  } catch {
    return null;
  }
}
function deletePrivateFile(bucket, storageKey) {
  if (!storageKey) return false;
  try {
    const targetPath = resolvePrivateStoragePath(bucket, storageKey);
    if (fs2.existsSync(targetPath)) {
      fs2.unlinkSync(targetPath);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
async function scanFileForMalware(buffer, mimeType) {
  if (mimeType === "application/pdf") {
    const asText = buffer.subarray(0, Math.min(buffer.length, 65536)).toString("latin1");
    if (/\/JavaScript\b|\/JS\b|\/Launch\b/i.test(asText)) {
      return { clean: false, status: "BLOCKED", engine: "builtin-pdf-active-content-guard" };
    }
  }
  return {
    clean: true,
    status: "CLEAN_HEADER_VERIFIED",
    engine: "builtin-header-validation"
  };
}

// server/googleWorkspace.ts
import crypto4 from "crypto";
import ExcelJS from "exceljs";
var DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
var DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";
var SHEETS_API_BASE = "https://sheets.googleapis.com/v4/spreadsheets";
var AUTHFLOW_DRIVE_FOLDER_NAME = "AuthFlow AI";
var TRACKING_SPREADSHEET_TITLE = "AuthFlow AI Prior Authorization Tracker";
function getDriveFolderUrl(folderId) {
  if (!folderId) return null;
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}
var SHEET_TABS = ["All Requests", "Pending", "Approved", "Rejected"];
var SHEET_HEADERS = [
  "Request ID",
  "Patient Reference",
  "Hospital",
  "Doctor",
  "Submission Date",
  "Status",
  "Last Updated"
];
var GoogleWorkspaceError = class extends Error {
  constructor(message, status = 502, code = "GOOGLE_API_ERROR") {
    super(message);
    this.name = "GoogleWorkspaceError";
    this.status = status;
    this.code = code;
  }
};
function buildAuthHeaders(accessToken, extra) {
  const token = String(accessToken || "").trim();
  if (!token) {
    throw new GoogleWorkspaceError(
      "Google Workspace connection is required. Please connect your Google account to continue.",
      401,
      "GOOGLE_TOKEN_MISSING"
    );
  }
  return {
    Authorization: `Bearer ${token}`,
    ...extra
  };
}
async function parseGoogleFailure(response, fallback) {
  let msg = fallback;
  let code = "GOOGLE_API_ERROR";
  try {
    const body = await response.json();
    const rawMsg = body?.error?.message || body?.message;
    if (rawMsg && typeof rawMsg === "string") {
      msg = rawMsg;
    }
  } catch {
  }
  if (response.status === 401) {
    code = "GOOGLE_TOKEN_EXPIRED";
    msg = "Your Google Workspace session has expired. Please reconnect your Google account.";
  } else if (response.status === 403) {
    code = "GOOGLE_SCOPE_OR_PERMISSION_DENIED";
    if (!/insufficient|permission|scope|disabled|enabled/i.test(msg)) {
      msg = "Google denied access. Ensure Google Drive and Sheets APIs are enabled and permissions were granted.";
    }
  } else if (response.status === 404) {
    code = "GOOGLE_RESOURCE_NOT_FOUND";
  } else if (response.status === 429) {
    code = "GOOGLE_QUOTA_EXCEEDED";
    msg = "Google API rate limit reached. Please wait a moment and try again.";
  }
  return new GoogleWorkspaceError(msg, response.status, code);
}
async function findOrCreateAuthFlowFolder(accessToken) {
  const query = encodeURIComponent(
    `name = '${AUTHFLOW_DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await fetch(
    `${DRIVE_API_BASE}/files?q=${query}&fields=files(id,name)&pageSize=5&spaces=drive`,
    { headers: buildAuthHeaders(accessToken) }
  );
  if (!searchRes.ok) {
    throw await parseGoogleFailure(searchRes, "Unable to access Google Drive folder.");
  }
  const searchData = await searchRes.json();
  if (searchData.files && searchData.files.length > 0) {
    return { id: searchData.files[0].id, name: searchData.files[0].name };
  }
  const createRes = await fetch(`${DRIVE_API_BASE}/files?fields=id,name`, {
    method: "POST",
    headers: buildAuthHeaders(accessToken, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      name: AUTHFLOW_DRIVE_FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder"
    })
  });
  if (!createRes.ok) {
    throw await parseGoogleFailure(createRes, "Unable to create AuthFlow AI folder in Google Drive.");
  }
  const created = await createRes.json();
  return { id: created.id, name: created.name };
}
async function uploadPdfToDrive(params) {
  const boundary = `authflow_${crypto4.randomBytes(12).toString("hex")}`;
  const metadata = JSON.stringify({
    name: params.fileName,
    mimeType: "application/pdf",
    parents: [params.folderId]
  });
  const head = Buffer.from(
    `--${boundary}\r
Content-Type: application/json; charset=UTF-8\r
\r
${metadata}\r
--${boundary}\r
Content-Type: application/pdf\r
\r
`,
    "utf8"
  );
  const tail = Buffer.from(`\r
--${boundary}--`, "utf8");
  const body = Buffer.concat([head, params.buffer, tail]);
  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size`,
    {
      method: "POST",
      headers: buildAuthHeaders(params.accessToken, {
        "Content-Type": `multipart/related; boundary=${boundary}`
      }),
      body
    }
  );
  if (!res.ok) {
    throw await parseGoogleFailure(res, "Failed to upload PDF document to Google Drive.");
  }
  const uploaded = await res.json();
  return {
    id: uploaded.id,
    name: uploaded.name || params.fileName,
    mimeType: uploaded.mimeType || "application/pdf",
    size: Number(uploaded.size || params.buffer.length),
    folderId: params.folderId
  };
}
async function downloadDriveFile(accessToken, fileId) {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: buildAuthHeaders(accessToken)
  });
  if (!res.ok) {
    throw await parseGoogleFailure(res, "Unable to download document from Google Drive.");
  }
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}
async function deleteDriveFile(accessToken, fileId) {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
    headers: buildAuthHeaders(accessToken)
  });
  if (res.status === 404) {
    return;
  }
  if (!res.ok) {
    throw await parseGoogleFailure(res, "Unable to remove document from Google Drive.");
  }
}
async function createTrackingSpreadsheet(accessToken) {
  const createRes = await fetch(SHEETS_API_BASE, {
    method: "POST",
    headers: buildAuthHeaders(accessToken, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      properties: { title: TRACKING_SPREADSHEET_TITLE },
      sheets: SHEET_TABS.map((title, idx) => ({
        properties: {
          sheetId: idx + 1,
          title,
          gridProperties: { frozenRowCount: 1, columnCount: SHEET_HEADERS.length }
        }
      }))
    })
  });
  if (!createRes.ok) {
    throw await parseGoogleFailure(createRes, "Unable to create AuthFlow AI tracking spreadsheet.");
  }
  const created = await createRes.json();
  try {
    const sheetIds = (created.sheets || []).map((s) => s.properties?.sheetId).filter((id) => typeof id === "number");
    const colWidths = [140, 150, 260, 190, 130, 210, 130];
    const formatRequests = [];
    for (const sheetId of sheetIds) {
      formatRequests.push({
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: SHEET_HEADERS.length
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 0.04, green: 0.09, blue: 0.16 },
              textFormat: {
                foregroundColor: { red: 1, green: 1, blue: 1 },
                bold: true,
                fontSize: 10
              },
              verticalAlignment: "MIDDLE"
            }
          },
          fields: "userEnteredFormat(backgroundColor,textFormat,verticalAlignment)"
        }
      });
      colWidths.forEach((pixelSize, colIdx) => {
        formatRequests.push({
          updateDimensionProperties: {
            range: {
              sheetId,
              dimension: "COLUMNS",
              startIndex: colIdx,
              endIndex: colIdx + 1
            },
            properties: { pixelSize },
            fields: "pixelSize"
          }
        });
      });
    }
    if (formatRequests.length > 0) {
      await fetch(`${SHEETS_API_BASE}/${encodeURIComponent(created.spreadsheetId)}:batchUpdate`, {
        method: "POST",
        headers: buildAuthHeaders(accessToken, { "Content-Type": "application/json" }),
        body: JSON.stringify({ requests: formatRequests })
      });
    }
  } catch {
  }
  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    spreadsheetTitle: created.properties?.title || TRACKING_SPREADSHEET_TITLE
  };
}
function maskPatientReference(row) {
  const mrn = String(row.patientMrn || "").trim();
  if (mrn) return mrn;
  const name = String(row.patientName || "").trim();
  if (!name) return "N/A";
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return `${parts[0][0]}***`;
  return `${parts[0][0]}. ${parts[parts.length - 1][0]}***`;
}
function formatDateIso(raw) {
  if (!raw) return "";
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return String(raw);
  return dt.toISOString().slice(0, 10);
}
function toSheetRow(row) {
  return [
    row.paNumber,
    maskPatientReference(row),
    String(row.hospitalName || "\u2014"),
    String(row.doctorName || "\u2014"),
    formatDateIso(row.requestedDate),
    String(row.status || "SUBMITTED"),
    formatDateIso(row.updatedAt || row.requestedDate)
  ];
}
function isPendingStatus(status) {
  return ![
    "APPROVED",
    "DENIED",
    "COMPLETED",
    "SCHEDULED"
  ].includes(String(status || "").toUpperCase());
}
function isApprovedStatus(status) {
  return ["APPROVED", "SCHEDULED", "COMPLETED"].includes(String(status || "").toUpperCase());
}
function isRejectedStatus(status) {
  return String(status || "").toUpperCase() === "DENIED";
}
function buildRowMap(records) {
  const map = /* @__PURE__ */ new Map();
  for (const r of records) {
    if (!r.paNumber) continue;
    map.set(String(r.paNumber).trim().toUpperCase(), toSheetRow(r));
  }
  return map;
}
async function syncAuthorizationsToSpreadsheet(params) {
  const { accessToken, spreadsheetId, records } = params;
  const existingRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent("'All Requests'!A1:G5000")}`,
    { headers: buildAuthHeaders(accessToken) }
  );
  let existingRowsByPa = /* @__PURE__ */ new Map();
  if (existingRes.ok) {
    const existingData = await existingRes.json();
    const values = existingData.values || [];
    for (let i = 1; i < values.length; i++) {
      const row = values[i];
      const pa = String(row?.[0] || "").trim().toUpperCase();
      if (pa) existingRowsByPa.set(pa, row);
    }
  } else if (existingRes.status === 401 || existingRes.status === 403) {
    throw await parseGoogleFailure(existingRes, "Unable to read existing Google Sheet rows.");
  } else if (existingRes.status === 404) {
    throw await parseGoogleFailure(existingRes, "Tracking spreadsheet was not found in Google Drive.");
  }
  let createdCount = 0;
  let updatedCount = 0;
  const incomingMap = buildRowMap(records);
  for (const [paKey, incomingRow] of incomingMap.entries()) {
    if (existingRowsByPa.has(paKey)) {
      updatedCount++;
    } else {
      createdCount++;
    }
    existingRowsByPa.set(paKey, incomingRow);
  }
  const allValues = Array.from(existingRowsByPa.values()).sort(
    (a, b) => String(a[0]).localeCompare(String(b[0]))
  );
  const pendingValues = allValues.filter((r) => isPendingStatus(r[5]));
  const approvedValues = allValues.filter((r) => isApprovedStatus(r[5]));
  const rejectedValues = allValues.filter((r) => isRejectedStatus(r[5]));
  const clearRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    {
      method: "POST",
      headers: buildAuthHeaders(accessToken, { "Content-Type": "application/json" }),
      body: JSON.stringify({
        ranges: SHEET_TABS.map((tab) => `'${tab}'!A1:G5000`)
      })
    }
  );
  if (!clearRes.ok) {
    throw await parseGoogleFailure(clearRes, "Unable to prepare spreadsheet tabs for sync.");
  }
  const updateRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: "POST",
      headers: buildAuthHeaders(accessToken, { "Content-Type": "application/json" }),
      body: JSON.stringify({
        valueInputOption: "RAW",
        data: [
          { range: "'All Requests'!A1", values: [[...SHEET_HEADERS], ...allValues] },
          { range: "'Pending'!A1", values: [[...SHEET_HEADERS], ...pendingValues] },
          { range: "'Approved'!A1", values: [[...SHEET_HEADERS], ...approvedValues] },
          { range: "'Rejected'!A1", values: [[...SHEET_HEADERS], ...rejectedValues] }
        ]
      })
    }
  );
  if (!updateRes.ok) {
    throw await parseGoogleFailure(updateRes, "Unable to write authorization rows to Google Sheets.");
  }
  return {
    spreadsheetId,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    createdCount,
    updatedCount,
    totalRowsExported: allValues.length,
    pendingCount: pendingValues.length,
    approvedCount: approvedValues.length,
    rejectedCount: rejectedValues.length,
    syncedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function buildAuthorizationsExcelBuffer(records) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "AuthFlow AI";
  workbook.created = /* @__PURE__ */ new Date();
  workbook.title = TRACKING_SPREADSHEET_TITLE;
  const deduped = Array.from(buildRowMap(records).values()).sort(
    (a, b) => String(a[0]).localeCompare(String(b[0]))
  );
  const tabData = [
    { name: "All Requests", rows: deduped },
    { name: "Pending", rows: deduped.filter((r) => isPendingStatus(r[5])) },
    { name: "Approved", rows: deduped.filter((r) => isApprovedStatus(r[5])) },
    { name: "Rejected", rows: deduped.filter((r) => isRejectedStatus(r[5])) }
  ];
  const colWidths = [18, 18, 34, 24, 16, 26, 16];
  for (const tab of tabData) {
    const sheet = workbook.addWorksheet(tab.name, {
      views: [{ state: "frozen", ySplit: 1 }]
    });
    const headerRow = sheet.addRow([...SHEET_HEADERS]);
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF0B1628" }
      };
      cell.alignment = { vertical: "middle", horizontal: "left" };
      cell.border = {
        bottom: { style: "thin", color: { argb: "FF0D9488" } }
      };
    });
    for (const r of tab.rows) {
      const dataRow = sheet.addRow(r);
      dataRow.eachCell((cell) => {
        cell.alignment = { vertical: "middle", horizontal: "left" };
      });
    }
    colWidths.forEach((width, idx) => {
      sheet.getColumn(idx + 1).width = width;
    });
    if (tab.rows.length > 0) {
      sheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: SHEET_HEADERS.length }
      };
    }
  }
  const out = await workbook.xlsx.writeBuffer();
  return Buffer.from(out);
}

// server/notificationService.ts
import crypto5 from "crypto";
var PREF_COLUMN_BY_EVENT = {
  WELCOME: "emailWelcome",
  ADDITIONAL_DOCUMENT_REQUEST: "emailDocRequests",
  DOCUMENT_UPLOAD_CONFIRMATION: "emailDocUploads",
  REVIEWER_DOCUMENT_UPLOADED: "emailDocUploads",
  AUTHORIZATION_STATUS_UPDATE: "emailStatusUpdates",
  ANNOUNCEMENT: "emailAnnouncements"
};
function sanitizeTheme(raw) {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "light" || val === "dark" || val === "system") return val;
  return "light";
}
async function getUserPreferences(db, userId) {
  const row = await db.queryOne(
    "SELECT * FROM user_preferences WHERE user_id = ?",
    [userId]
  );
  if (!row) {
    return {
      userId,
      theme: "light",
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
async function saveUserPreferences(db, userId, patch) {
  const current = await getUserPreferences(db, userId);
  const next = {
    userId,
    theme: patch.theme !== void 0 ? sanitizeTheme(patch.theme) : current.theme,
    emailWelcome: patch.emailWelcome !== void 0 ? Boolean(patch.emailWelcome) : current.emailWelcome,
    emailDocRequests: patch.emailDocRequests !== void 0 ? Boolean(patch.emailDocRequests) : current.emailDocRequests,
    emailDocUploads: patch.emailDocUploads !== void 0 ? Boolean(patch.emailDocUploads) : current.emailDocUploads,
    emailStatusUpdates: patch.emailStatusUpdates !== void 0 ? Boolean(patch.emailStatusUpdates) : current.emailStatusUpdates,
    emailAnnouncements: patch.emailAnnouncements !== void 0 ? Boolean(patch.emailAnnouncements) : current.emailAnnouncements,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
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
function sanitizeErrorSummary(raw) {
  if (!raw) return null;
  return String(raw).replace(/password|secret|token|bearer\s+\S+/gi, "[redacted]").slice(0, 300);
}
async function dispatchTrackedEmail(db, deliverEmail, params) {
  const email = normalizeEmail(params.recipientEmail);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (params.dedupeKey) {
    const existing = await db.queryOne(
      "SELECT id, status FROM email_notification_logs WHERE dedupe_key = ?",
      [params.dedupeKey]
    );
    if (existing) {
      return {
        logId: existing.id,
        status: existing.status,
        sent: existing.status === "SENT",
        duplicate: true
      };
    }
  }
  const logId = crypto5.randomUUID();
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
        skippedByPref ? "SKIPPED" : "PENDING",
        now,
        now
      ]
    );
  } catch {
    if (params.dedupeKey) {
      const existing = await db.queryOne(
        "SELECT id, status FROM email_notification_logs WHERE dedupe_key = ?",
        [params.dedupeKey]
      );
      if (existing) {
        return {
          logId: existing.id,
          status: existing.status,
          sent: existing.status === "SENT",
          duplicate: true
        };
      }
    }
    return { logId, status: "FAILED", sent: false };
  }
  if (skippedByPref) {
    await db.execute(
      "UPDATE email_notification_logs SET last_error = ?, updated_at = ? WHERE id = ?",
      ["Skipped per user email notification preference", now, logId]
    );
    return { logId, status: "SKIPPED", sent: false };
  }
  return attemptSendLoggedEmail(db, deliverEmail, logId);
}
async function attemptSendLoggedEmail(db, deliverEmail, logId) {
  const row = await db.queryOne(
    "SELECT * FROM email_notification_logs WHERE id = ?",
    [logId]
  );
  if (!row) {
    return { logId, status: "FAILED", sent: false, error: "Email log record not found." };
  }
  if (row.status === "SENT") {
    return { logId, status: "SENT", sent: true };
  }
  const nextAttempts = Number(row.attempts || 0) + 1;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  try {
    const result = await deliverEmail({
      to: row.recipient_email,
      subject: row.subject,
      text: row.body_text || "",
      html: row.body_html || ""
    });
    if (result.sent) {
      await db.execute(
        `UPDATE email_notification_logs
         SET status = 'SENT', attempts = ?, message_id = ?, last_error = NULL,
             sent_at = ?, next_retry_at = NULL, updated_at = ?
         WHERE id = ?`,
        [nextAttempts, result.messageId || null, now, now, logId]
      );
      return { logId, status: "SENT", sent: true };
    }
    const safeErr = sanitizeErrorSummary(result.error || result.code || "SMTP_SEND_FAILED");
    const maxAttempts = Number(row.max_attempts || 3);
    const retryMs = nextAttempts < maxAttempts ? nextAttempts * 5 * 60 * 1e3 : null;
    const nextRetryAt = retryMs ? new Date(Date.now() + retryMs).toISOString() : null;
    await db.execute(
      `UPDATE email_notification_logs
       SET status = 'FAILED', attempts = ?, last_error = ?, next_retry_at = ?, updated_at = ?
       WHERE id = ?`,
      [nextAttempts, safeErr, nextRetryAt, now, logId]
    );
    return { logId, status: "FAILED", sent: false, error: safeErr || "Delivery failed" };
  } catch (err) {
    const safeErr = sanitizeErrorSummary(err?.message || "SMTP_SEND_FAILED");
    await db.execute(
      `UPDATE email_notification_logs
       SET status = 'FAILED', attempts = ?, last_error = ?, updated_at = ?
       WHERE id = ?`,
      [nextAttempts, safeErr, now, logId]
    );
    return { logId, status: "FAILED", sent: false, error: safeErr || "Delivery failed" };
  }
}
async function processEligibleEmailRetries(db, deliverEmail, limit = 20) {
  const rows = await db.queryAll(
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

// server/workspaceRoutes.ts
var ALLOWED_DOCUMENT_CATEGORIES = /* @__PURE__ */ new Set([
  "PRESCRIPTION",
  "DIAGNOSIS_REPORT",
  "LAB_REPORT",
  "IMAGING_REPORT",
  "INSURANCE_CARD",
  "DOCTOR_REFERRAL",
  "CLINICAL_JUSTIFICATION",
  "OTHER_SUPPORTING_DOCUMENT"
]);
function getGoogleTokenFromRequest(req) {
  const header = req.headers["x-google-access-token"];
  if (typeof header === "string") return header.trim();
  if (Array.isArray(header) && header[0]) return String(header[0]).trim();
  return "";
}
function cleanOptionalText(raw, maxLen = 255) {
  if (raw === void 0 || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}
function isValidEmailFormat(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
async function writeDocumentAudit(db, params) {
  await db.execute(
    `INSERT INTO document_audit_logs (
      id, document_id, actor_user_id, actor_name, actor_role, action, storage_provider, details, ip_address, timestamp
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto6.randomUUID(),
      params.documentId || null,
      params.actorUserId,
      params.actorName || null,
      params.actorRole || null,
      params.action,
      params.storageProvider || null,
      params.details || null,
      params.ipAddress || null,
      (/* @__PURE__ */ new Date()).toISOString()
    ]
  );
}
async function buildFullProfile(db, userRow) {
  const profileRow = await db.queryOne(
    "SELECT * FROM user_profiles WHERE user_id = ?",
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
    phoneNumber: userRow.phone_number || "",
    dateOfBirth: userRow.date_of_birth || "",
    organization: userRow.organization || "",
    avatarUrl: userRow.avatar_url || null,
    insuranceProvider: userRow.insurance_provider || "",
    insurancePolicyNumber: userRow.insurance_policy_number || "",
    mrn: userRow.mrn || "",
    emailVerified: Boolean(userRow.email_verified),
    googleLinked: Boolean(userRow.google_subject_id),
    address: profileRow?.address || "",
    bio: profileRow?.bio || "",
    emergencyContact: profileRow?.emergency_contact || "",
    specialization: profileRow?.specialization || "",
    department: profileRow?.department || "",
    qualification: profileRow?.qualification || "",
    licenseNumber: profileRow?.license_number || "",
    hospitalContactName: profileRow?.hospital_contact_name || "",
    hospitalContactPhone: profileRow?.hospital_contact_phone || "",
    hospitalContactEmail: profileRow?.hospital_contact_email || "",
    adminTitle: profileRow?.admin_title || "",
    adminDepartment: profileRow?.admin_department || "",
    pendingEmailChange: profileRow?.pending_email_change || null,
    createdAt: userRow.created_at,
    updatedAt: profileRow?.updated_at || userRow.updated_at
  };
}
async function upsertProfileFields(db, targetUser, body, options) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let firstName = String(targetUser.first_name || "").trim();
  let lastName = String(targetUser.last_name || "").trim();
  if (typeof body.fullName === "string" && body.fullName.trim()) {
    const parts = body.fullName.trim().split(/\s+/);
    firstName = parts[0].slice(0, 80);
    lastName = parts.slice(1).join(" ").slice(0, 80) || lastName || "-";
  } else {
    if (typeof body.firstName === "string" && body.firstName.trim()) {
      firstName = body.firstName.trim().slice(0, 80);
    }
    if (typeof body.lastName === "string" && body.lastName.trim()) {
      lastName = body.lastName.trim().slice(0, 80);
    }
  }
  const phoneNumber = body.phoneNumber !== void 0 ? cleanOptionalText(body.phoneNumber, 40) : targetUser.phone_number;
  const dateOfBirth = body.dateOfBirth !== void 0 ? cleanOptionalText(body.dateOfBirth, 32) : targetUser.date_of_birth;
  const organization = body.organization !== void 0 ? cleanOptionalText(body.organization, 160) : targetUser.organization;
  const insuranceProvider = body.insuranceProvider !== void 0 ? cleanOptionalText(body.insuranceProvider, 160) : targetUser.insurance_provider;
  const insurancePolicyNumber = body.insurancePolicyNumber !== void 0 ? cleanOptionalText(body.insurancePolicyNumber, 100) : targetUser.insurance_policy_number;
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
  const existingProfile = await db.queryOne(
    "SELECT * FROM user_profiles WHERE user_id = ?",
    [targetUser.id]
  );
  let pendingEmailChange = existingProfile?.pending_email_change || null;
  let emailChangeRequiresVerification = false;
  if (options?.allowEmailRequest && typeof body.email === "string" && body.email.trim()) {
    const requestedEmail = normalizeEmail(body.email);
    if (requestedEmail !== normalizeEmail(targetUser.email)) {
      if (!isValidEmailFormat(requestedEmail)) {
        throw new Error("INVALID_EMAIL");
      }
      pendingEmailChange = requestedEmail;
      emailChangeRequiresVerification = true;
    }
  }
  const nextProfile = {
    address: body.address !== void 0 ? cleanOptionalText(body.address, 400) : existingProfile?.address || null,
    bio: body.bio !== void 0 ? cleanOptionalText(body.bio, 800) : existingProfile?.bio || null,
    emergency_contact: body.emergencyContact !== void 0 ? cleanOptionalText(body.emergencyContact, 200) : existingProfile?.emergency_contact || null,
    specialization: body.specialization !== void 0 ? cleanOptionalText(body.specialization, 160) : existingProfile?.specialization || null,
    department: body.department !== void 0 ? cleanOptionalText(body.department, 160) : existingProfile?.department || null,
    qualification: body.qualification !== void 0 ? cleanOptionalText(body.qualification, 200) : existingProfile?.qualification || null,
    license_number: body.licenseNumber !== void 0 ? cleanOptionalText(body.licenseNumber, 100) : existingProfile?.license_number || null,
    hospital_contact_name: body.hospitalContactName !== void 0 ? cleanOptionalText(body.hospitalContactName, 160) : existingProfile?.hospital_contact_name || null,
    hospital_contact_phone: body.hospitalContactPhone !== void 0 ? cleanOptionalText(body.hospitalContactPhone, 40) : existingProfile?.hospital_contact_phone || null,
    hospital_contact_email: body.hospitalContactEmail !== void 0 ? cleanOptionalText(body.hospitalContactEmail, 160) : existingProfile?.hospital_contact_email || null,
    admin_title: body.adminTitle !== void 0 ? cleanOptionalText(body.adminTitle, 160) : existingProfile?.admin_title || null,
    admin_department: body.adminDepartment !== void 0 ? cleanOptionalText(body.adminDepartment, 160) : existingProfile?.admin_department || null,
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
  const updatedUserRow = await db.queryOne("SELECT * FROM users WHERE id = ?", [targetUser.id]);
  const profile = await buildFullProfile(db, updatedUserRow);
  return { profile, emailChangeRequiresVerification };
}
function formatDocumentRow(row) {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    ownerName: row.owner_name || void 0,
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
    scanStatus: row.scan_status || "CLEAN_HEADER_VERIFIED",
    uploadedByUserId: row.uploaded_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function formatIntegrationRow(row) {
  if (!row) return null;
  const folderId = row.drive_folder_id || null;
  const sheetId = row.spreadsheet_id || null;
  return {
    provider: row.provider,
    connected: true,
    connectedEmail: row.connected_email || null,
    scopes: row.scopes ? String(row.scopes).split(" ").filter(Boolean) : [],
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
async function canAccessDocument(db, user, doc) {
  if (user.role === "ADMIN") return true;
  if (doc.owner_user_id === user.id || doc.uploaded_by_user_id === user.id) return true;
  if (doc.authorization_id) {
    const authRow = await db.queryOne(
      "SELECT patient_user_id, patient_email, doctor_user_id, data_json FROM authorizations WHERE id = ?",
      [doc.authorization_id]
    );
    if (authRow) {
      if (user.role === "INSURANCE_REVIEWER" || user.role === "HOSPITAL_STAFF") return true;
      if (user.role === "DOCTOR" && authRow.doctor_user_id === user.id) return true;
      if (user.role === "PATIENT") {
        const parsed = JSON.parse(authRow.data_json || "{}");
        if (authRow.patient_user_id === user.id || authRow.patient_email && normalizeEmail(authRow.patient_email) === normalizeEmail(user.email) || user.mrn && parsed.patientMrn === user.mrn) {
          return true;
        }
      }
    }
  }
  return false;
}
async function loadFilteredAuthorizationsForSheets(db, dateFrom, dateTo) {
  const rows = await db.queryAll("SELECT pa_number, status, data_json, created_at, updated_at FROM authorizations ORDER BY pa_number ASC");
  const fromMs = dateFrom ? (/* @__PURE__ */ new Date(`${dateFrom}T00:00:00.000Z`)).getTime() : null;
  const toMs = dateTo ? (/* @__PURE__ */ new Date(`${dateTo}T23:59:59.999Z`)).getTime() : null;
  const result = [];
  for (const r of rows) {
    let data = {};
    try {
      data = JSON.parse(r.data_json || "{}");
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
async function tryAutoSyncSheetsIfEnabled(db, googleAccessToken) {
  if (!googleAccessToken) return { synced: false };
  try {
    const sheetsRow = await db.queryOne(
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
    const now = (/* @__PURE__ */ new Date()).toISOString();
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
    return { synced: true, status: "SUCCESS" };
  } catch (err) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    try {
      await db.execute(
        `UPDATE google_integrations
         SET last_sync_status = 'PENDING_RECONNECT', last_sync_summary = ?, updated_at = ?
         WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'`,
        [err instanceof GoogleWorkspaceError ? err.message : "Auto-sync deferred until Google Sheets is reconnected.", now]
      );
    } catch {
    }
    return { synced: false, status: "ERROR" };
  }
}
function registerWorkspaceRoutes(app, ctx) {
  const {
    db,
    jwtSecret,
    authenticateToken,
    requireRole,
    writeAuditLog: writeAuditLog2,
    getClientIp: getClientIp2,
    parseCookies: parseCookies2,
    refreshCookieName,
    sha256Hex: sha256Hex2,
    deliverEmail,
    createNotificationRecord: createNotificationRecord2,
    getFrontendBaseUrl: getFrontendBaseUrl2
  } = ctx;
  const largeJson = express.json({ limit: "16mb" });
  app.get("/api/profile", authenticateToken, async (req, res) => {
    try {
      const userRow = await db.queryOne(
        "SELECT * FROM users WHERE id = ? AND deleted_at IS NULL",
        [req.authUser.id]
      );
      if (!userRow) {
        return res.status(404).json({ error: "Not Found", message: "Account not found." });
      }
      return res.json(await buildFullProfile(db, userRow));
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to load user profile." });
    }
  });
  app.put("/api/profile", authenticateToken, async (req, res) => {
    try {
      const actor = req.authUser;
      const body = req.body || {};
      if (body.role !== void 0 && String(body.role).trim().toUpperCase() !== String(actor.role).trim().toUpperCase()) {
        await writeAuditLog2(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          targetUserId: actor.id,
          action: "ROLE_ESCALATION_BLOCKED",
          entityType: "USER",
          entityId: actor.id,
          details: `Blocked attempt to self-assign role '${String(body.role).slice(0, 40)}' via profile update`,
          ipAddress: getClientIp2(req)
        });
        return res.status(403).json({
          error: "Forbidden",
          message: "You cannot change your own role or permissions."
        });
      }
      const targetUser = await db.queryOne(
        "SELECT * FROM users WHERE id = ? AND deleted_at IS NULL",
        [actor.id]
      );
      if (!targetUser) {
        return res.status(404).json({ error: "Not Found", message: "Account not found." });
      }
      const { profile, emailChangeRequiresVerification } = await upsertProfileFields(db, targetUser, body, {
        allowEmailRequest: true
      });
      await writeAuditLog2(db, {
        userId: actor.id,
        actorName: `${profile.firstName} ${profile.lastName}`,
        actorRole: actor.role,
        targetUserId: actor.id,
        action: "PROFILE_UPDATED",
        entityType: "USER",
        entityId: actor.id,
        details: emailChangeRequiresVerification ? "Updated profile details and recorded email change request pending verification" : "Updated personal and role-specific profile details",
        ipAddress: getClientIp2(req)
      });
      return res.json({
        ...profile,
        emailChangeRequiresVerification,
        message: emailChangeRequiresVerification ? "Profile updated. Your requested email address has been saved as pending verification and will not change until verified." : "Profile updated successfully."
      });
    } catch (err) {
      if (err?.message === "INVALID_EMAIL") {
        return res.status(400).json({ error: "Bad Request", message: "Please provide a valid email address." });
      }
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to update profile." });
    }
  });
  app.post("/api/profile/avatar", largeJson, authenticateToken, async (req, res) => {
    try {
      const actor = req.authUser;
      const { fileName, mimeType, dataBase64 } = req.body || {};
      if (!dataBase64 || !fileName) {
        return res.status(400).json({ error: "Bad Request", message: "Image file data and name are required." });
      }
      let buffer;
      try {
        buffer = decodeBase64Payload(String(dataBase64));
      } catch {
        return res.status(400).json({ error: "Bad Request", message: "Invalid image encoding." });
      }
      const validation = validateImageBuffer(buffer, String(fileName), mimeType ? String(mimeType) : void 0);
      if (!validation.ok) {
        return res.status(400).json({ error: "Bad Request", message: validation.message });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const encodedImage = buffer.toString("base64");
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
      const prevRow = await db.queryOne(
        "SELECT value_json FROM system_settings WHERE setting_key = ?",
        [`avatar_key:${actor.id}`]
      );
      if (prevRow) {
        try {
          const parsed = JSON.parse(prevRow.value_json);
          if (parsed?.storageKey) deletePrivateFile("avatars", parsed.storageKey);
        } catch {
        }
        await db.execute("DELETE FROM system_settings WHERE setting_key = ?", [`avatar_key:${actor.id}`]);
      }
      const avatarUrl = `/api/profile/avatar/${actor.id}?v=${Date.now()}`;
      await db.execute("UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?", [avatarUrl, now, actor.id]);
      await writeAuditLog2(db, {
        userId: actor.id,
        actorName: `${actor.firstName} ${actor.lastName}`,
        actorRole: actor.role,
        targetUserId: actor.id,
        action: "PROFILE_AVATAR_UPDATED",
        entityType: "USER",
        entityId: actor.id,
        details: `Uploaded profile picture (${validation.mimeType}, ${buffer.length} bytes, persistent DB store)`,
        ipAddress: getClientIp2(req)
      });
      return res.json({ success: true, avatarUrl, mimeType: validation.mimeType, sizeBytes: buffer.length });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to upload profile picture." });
    }
  });
  app.delete("/api/profile/avatar", authenticateToken, async (req, res) => {
    try {
      const actor = req.authUser;
      await db.execute("DELETE FROM user_avatars WHERE user_id = ?", [actor.id]);
      const prevRow = await db.queryOne(
        "SELECT value_json FROM system_settings WHERE setting_key = ?",
        [`avatar_key:${actor.id}`]
      );
      if (prevRow) {
        try {
          const parsed = JSON.parse(prevRow.value_json);
          if (parsed?.storageKey) deletePrivateFile("avatars", parsed.storageKey);
        } catch {
        }
        await db.execute("DELETE FROM system_settings WHERE setting_key = ?", [`avatar_key:${actor.id}`]);
      }
      await db.execute("UPDATE users SET avatar_url = NULL, updated_at = ? WHERE id = ?", [
        (/* @__PURE__ */ new Date()).toISOString(),
        actor.id
      ]);
      await writeAuditLog2(db, {
        userId: actor.id,
        actorName: `${actor.firstName} ${actor.lastName}`,
        actorRole: actor.role,
        targetUserId: actor.id,
        action: "PROFILE_AVATAR_REMOVED",
        entityType: "USER",
        entityId: actor.id,
        details: "Removed profile picture",
        ipAddress: getClientIp2(req)
      });
      return res.json({ success: true, avatarUrl: null });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to remove profile picture." });
    }
  });
  app.get("/api/profile/avatar/:userId", async (req, res) => {
    try {
      let viewerId = null;
      let viewerRole = null;
      const authHeader = req.headers.authorization;
      const bearer = authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
      if (bearer) {
        try {
          const decoded = jwt.verify(bearer, jwtSecret);
          viewerId = decoded.sub || null;
          viewerRole = decoded.role || null;
        } catch {
          viewerId = null;
          viewerRole = null;
        }
      }
      if (!viewerId) {
        const cookies = parseCookies2(req.headers.cookie);
        const rawRefresh = cookies[refreshCookieName];
        if (rawRefresh) {
          const tokenRow = await db.queryOne(
            "SELECT user_id, revoked_at, expires_at FROM refresh_tokens WHERE token_hash = ?",
            [sha256Hex2(rawRefresh)]
          );
          if (tokenRow && !tokenRow.revoked_at && new Date(tokenRow.expires_at).getTime() > Date.now()) {
            const u = await db.queryOne(
              "SELECT id, role FROM users WHERE id = ? AND deleted_at IS NULL",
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
        return res.status(401).json({ error: "Unauthorized", message: "Authentication required to view profile picture." });
      }
      const targetUserId = String(req.params.userId || "").trim();
      const canView = viewerId === targetUserId || ["ADMIN", "DOCTOR", "HOSPITAL_STAFF", "INSURANCE_REVIEWER"].includes(String(viewerRole || "").toUpperCase());
      if (!canView) {
        return res.status(403).json({ error: "Forbidden", message: "You do not have permission to view this profile picture." });
      }
      const avatarRow = await db.queryOne(
        "SELECT mime_type, sha256_hash, data_base64 FROM user_avatars WHERE user_id = ?",
        [targetUserId]
      );
      let imgBuffer = null;
      let contentType = "image/png";
      let etag = null;
      if (avatarRow?.data_base64) {
        imgBuffer = Buffer.from(avatarRow.data_base64, "base64");
        contentType = avatarRow.mime_type || "image/png";
        etag = `"${avatarRow.sha256_hash}"`;
      } else {
        const metaRow = await db.queryOne(
          "SELECT value_json FROM system_settings WHERE setting_key = ?",
          [`avatar_key:${targetUserId}`]
        );
        if (metaRow) {
          const meta = JSON.parse(metaRow.value_json);
          const legacyData = readPrivateFile("avatars", meta.storageKey);
          if (legacyData) {
            imgBuffer = legacyData;
            contentType = meta.mimeType || "image/png";
            etag = `"${sha256Hex2(legacyData.toString("base64"))}"`;
          }
        }
      }
      if (!imgBuffer) {
        return res.status(404).json({ error: "Not Found", message: "Profile picture not found." });
      }
      if (etag && req.headers["if-none-match"] === etag) {
        return res.status(304).end();
      }
      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Length", String(imgBuffer.length));
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-cache, must-revalidate");
      if (etag) res.setHeader("ETag", etag);
      return res.send(imgBuffer);
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to retrieve profile picture." });
    }
  });
  app.get("/api/admin/users/:id/profile", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    const target = await db.queryOne(
      "SELECT * FROM users WHERE id = ? AND deleted_at IS NULL",
      [req.params.id]
    );
    if (!target) {
      return res.status(404).json({ error: "Not Found", message: "User not found." });
    }
    return res.json(await buildFullProfile(db, target));
  });
  app.put("/api/admin/users/:id/profile", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    try {
      const actor = req.authUser;
      const target = await db.queryOne(
        "SELECT * FROM users WHERE id = ? AND deleted_at IS NULL",
        [req.params.id]
      );
      if (!target) {
        return res.status(404).json({ error: "Not Found", message: "User not found." });
      }
      if (isPrimaryAdminEmail(target.email) && req.body?.role && String(req.body.role).toUpperCase() !== "ADMIN") {
        return res.status(409).json({
          error: "Conflict",
          message: "The primary administrator account role cannot be modified."
        });
      }
      const { profile } = await upsertProfileFields(db, target, req.body || {}, { allowEmailRequest: false });
      await writeAuditLog2(db, {
        userId: actor.id,
        actorName: `${actor.firstName} ${actor.lastName}`,
        actorRole: actor.role,
        targetUserId: target.id,
        action: "ADMIN_USER_PROFILE_UPDATED",
        entityType: "USER",
        entityId: target.id,
        details: `Administrator updated extended profile for ${target.email}`,
        ipAddress: getClientIp2(req)
      });
      return res.json(profile);
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to update user profile." });
    }
  });
  app.get("/api/documents", authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      const rows = await db.queryAll(
        `SELECT d.*, u.first_name || ' ' || u.last_name AS owner_name
         FROM user_documents d
         LEFT JOIN users u ON u.id = d.owner_user_id
         ORDER BY d.created_at DESC`
      );
      const visible = [];
      for (const row of rows) {
        if (await canAccessDocument(db, user, row)) {
          visible.push(formatDocumentRow(row));
        }
      }
      return res.json(visible);
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to load documents." });
    }
  });
  app.post("/api/documents", largeJson, authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      const { title, category, authorizationId, documentRequestId, fileName, mimeType, dataBase64, useGoogleDrive } = req.body || {};
      const cleanTitle = cleanOptionalText(title, 200);
      if (!cleanTitle) {
        return res.status(400).json({ error: "Bad Request", message: "Document title is required." });
      }
      const cleanCategory = String(category || "OTHER_SUPPORTING_DOCUMENT").trim().toUpperCase();
      if (!ALLOWED_DOCUMENT_CATEGORIES.has(cleanCategory)) {
        return res.status(400).json({ error: "Bad Request", message: "Invalid document category." });
      }
      if (!fileName || !dataBase64) {
        return res.status(400).json({ error: "Bad Request", message: "PDF file name and content are required." });
      }
      let buffer;
      try {
        buffer = decodeBase64Payload(String(dataBase64));
      } catch {
        return res.status(400).json({ error: "Bad Request", message: "Invalid base64 document payload." });
      }
      const validation = validatePdfBuffer(buffer, String(fileName), mimeType ? String(mimeType) : void 0);
      if (!validation.ok) {
        return res.status(400).json({ error: "Bad Request", message: validation.message });
      }
      const scanResult = await scanFileForMalware(buffer, validation.mimeType);
      if (!scanResult.clean) {
        await writeDocumentAudit(db, {
          actorUserId: user.id,
          actorName: `${user.firstName} ${user.lastName}`,
          actorRole: user.role,
          action: "UPLOAD_BLOCKED_SECURITY",
          details: `Blocked PDF "${validation.safeFileName}" (${scanResult.engine})`,
          ipAddress: getClientIp2(req)
        });
        return res.status(400).json({
          error: "Bad Request",
          message: "PDF document was blocked because it contains unsupported active scripting or launch actions."
        });
      }
      let linkedAuthId = null;
      let linkedPaNumber = null;
      if (authorizationId && String(authorizationId).trim()) {
        const authRow = await db.queryOne(
          "SELECT id, pa_number, patient_user_id, patient_email, data_json FROM authorizations WHERE id = ? OR pa_number = ?",
          [String(authorizationId).trim(), String(authorizationId).trim()]
        );
        if (!authRow) {
          return res.status(404).json({ error: "Not Found", message: "Selected authorization request was not found." });
        }
        if (user.role === "PATIENT") {
          const parsed = JSON.parse(authRow.data_json || "{}");
          const ownsAuth = authRow.patient_user_id === user.id || authRow.patient_email && normalizeEmail(authRow.patient_email) === normalizeEmail(user.email) || user.mrn && parsed.patientMrn === user.mrn;
          if (!ownsAuth) {
            return res.status(403).json({
              error: "Forbidden",
              message: "You can only attach documents to your own authorization requests."
            });
          }
        }
        linkedAuthId = authRow.id;
        linkedPaNumber = authRow.pa_number;
      }
      const googleToken = getGoogleTokenFromRequest(req);
      let storageProvider = "LOCAL_PRIVATE";
      let driveFileId = null;
      let driveFolderId = null;
      let localStorageKey = null;
      if (useGoogleDrive !== false && googleToken) {
        const folder = await findOrCreateAuthFlowFolder(googleToken);
        const uploaded = await uploadPdfToDrive({
          accessToken: googleToken,
          folderId: folder.id,
          fileName: validation.safeFileName,
          buffer
        });
        storageProvider = "GOOGLE_DRIVE";
        driveFileId = uploaded.id;
        driveFolderId = folder.id;
        const nowDrive = (/* @__PURE__ */ new Date()).toISOString();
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
            crypto6.randomUUID(),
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
          error: "Unauthorized",
          code: "GOOGLE_TOKEN_MISSING",
          message: "Please connect Google Drive first to upload directly to your Drive folder."
        });
      } else {
        localStorageKey = savePrivateFile("documents", "pdf", buffer);
      }
      const docId = crypto6.randomUUID();
      const now = (/* @__PURE__ */ new Date()).toISOString();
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
        action: "DOCUMENT_UPLOADED",
        storageProvider,
        details: `Uploaded "${cleanTitle}" (${validation.safeFileName}, ${buffer.length} bytes)${linkedPaNumber ? ` linked to ${linkedPaNumber}` : ""}`,
        ipAddress: getClientIp2(req)
      });
      await writeAuditLog2(db, {
        userId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        action: "DOCUMENT_UPLOADED",
        entityType: "DOCUMENT",
        entityId: docId,
        details: `Uploaded PDF document "${cleanTitle}" to ${storageProvider}`,
        ipAddress: getClientIp2(req)
      });
      let fulfilledReq = null;
      if (documentRequestId && String(documentRequestId).trim()) {
        const reqRow = await db.queryOne(
          "SELECT * FROM document_requests WHERE id = ?",
          [String(documentRequestId).trim()]
        );
        if (reqRow) {
          const userEmail = normalizeEmail(user.email);
          const canFulfill = ["ADMIN", "INSURANCE_REVIEWER", "HOSPITAL_STAFF", "DOCTOR"].includes(user.role) || reqRow.assigned_user_id === user.id || reqRow.assigned_email && normalizeEmail(reqRow.assigned_email) === userEmail;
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
                "UPDATE user_documents SET authorization_id = ?, pa_number = ? WHERE id = ?",
                [linkedAuthId, linkedPaNumber, docId]
              );
            }
            fulfilledReq = reqRow;
            await writeAuditLog2(db, {
              userId: user.id,
              actorName: `${user.firstName} ${user.lastName}`,
              actorRole: user.role,
              targetUserId: reqRow.requested_by_user_id,
              action: "DOCUMENT_REQUEST_FULFILLED",
              entityType: "DOCUMENT_REQUEST",
              entityId: reqRow.id,
              details: `Fulfilled "${reqRow.document_name}" for ${reqRow.pa_number} with document "${cleanTitle}"`,
              ipAddress: getClientIp2(req)
            });
          }
        }
      }
      const baseUrl = await getFrontendBaseUrl2(req);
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
        eventType: "DOCUMENT_UPLOAD_CONFIRMATION",
        subject: uploadConfirmTpl.subject,
        text: uploadConfirmTpl.text,
        html: uploadConfirmTpl.html,
        referenceEntityType: "DOCUMENT",
        referenceEntityId: docId
      });
      if (fulfilledReq && fulfilledReq.requested_by_user_id && fulfilledReq.requested_by_user_id !== user.id) {
        const requester = await db.queryOne(
          "SELECT id, email, first_name, last_name, role FROM users WHERE id = ? AND deleted_at IS NULL",
          [fulfilledReq.requested_by_user_id]
        );
        if (requester) {
          await createNotificationRecord2(db, {
            targetRole: requester.role,
            targetUserId: requester.id,
            title: `Document Uploaded: ${fulfilledReq.pa_number}`,
            message: `${uploaderName} uploaded "${cleanTitle}" for your request "${fulfilledReq.document_name}".`,
            type: "STATUS_UPDATE",
            category: "DOCUMENT_UPLOADED",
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
            eventType: "REVIEWER_DOCUMENT_UPLOADED",
            subject: revTpl.subject,
            text: revTpl.text,
            html: revTpl.html,
            referenceEntityType: "DOCUMENT_REQUEST",
            referenceEntityId: fulfilledReq.id
          });
        }
      }
      const created = await db.queryOne(
        `SELECT d.*, u.first_name || ' ' || u.last_name AS owner_name
         FROM user_documents d LEFT JOIN users u ON u.id = d.owner_user_id WHERE d.id = ?`,
        [docId]
      );
      return res.status(201).json(formatDocumentRow(created));
    } catch (err) {
      if (err instanceof GoogleWorkspaceError) {
        return res.status(err.status === 401 ? 401 : err.status >= 400 && err.status < 500 ? err.status : 502).json({
          error: "Google Workspace Error",
          code: err.code,
          message: err.message
        });
      }
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to upload document." });
    }
  });
  app.get("/api/documents/:id/content", authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      const doc = await db.queryOne("SELECT * FROM user_documents WHERE id = ?", [req.params.id]);
      if (!doc) {
        return res.status(404).json({ error: "Not Found", message: "Document not found." });
      }
      const allowed = await canAccessDocument(db, user, doc);
      if (!allowed) {
        await writeDocumentAudit(db, {
          documentId: doc.id,
          actorUserId: user.id,
          actorName: `${user.firstName} ${user.lastName}`,
          actorRole: user.role,
          action: "ACCESS_DENIED",
          storageProvider: doc.storage_provider,
          details: "Blocked unauthorized document access attempt",
          ipAddress: getClientIp2(req)
        });
        return res.status(403).json({
          error: "Forbidden",
          message: "You do not have permission to access this document."
        });
      }
      const isDownload = req.query.download === "1" || req.query.download === "true";
      let fileBuffer = null;
      if (doc.storage_provider === "GOOGLE_DRIVE" && doc.drive_file_id) {
        const googleToken = getGoogleTokenFromRequest(req);
        if (!googleToken) {
          return res.status(401).json({
            error: "Unauthorized",
            code: "GOOGLE_TOKEN_MISSING",
            message: "Please connect Google Drive to preview or download this Drive document."
          });
        }
        fileBuffer = await downloadDriveFile(googleToken, doc.drive_file_id);
      } else if (doc.local_storage_key) {
        fileBuffer = readPrivateFile("documents", doc.local_storage_key);
      }
      if (!fileBuffer) {
        return res.status(404).json({ error: "Not Found", message: "Document file content is unavailable." });
      }
      await writeDocumentAudit(db, {
        documentId: doc.id,
        actorUserId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        action: isDownload ? "DOCUMENT_DOWNLOADED" : "DOCUMENT_PREVIEWED",
        storageProvider: doc.storage_provider,
        details: `${isDownload ? "Downloaded" : "Previewed"} "${doc.title}"`,
        ipAddress: getClientIp2(req)
      });
      const safeName = sanitizeFileName(doc.original_file_name, "document.pdf");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader(
        "Content-Disposition",
        `${isDownload ? "attachment" : "inline"}; filename="${safeName.replace(/"/g, "")}"`
      );
      return res.send(fileBuffer);
    } catch (err) {
      if (err instanceof GoogleWorkspaceError) {
        return res.status(err.status === 401 ? 401 : 502).json({
          error: "Google Workspace Error",
          code: err.code,
          message: err.message
        });
      }
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to retrieve document content." });
    }
  });
  app.delete("/api/documents/:id", authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      const doc = await db.queryOne("SELECT * FROM user_documents WHERE id = ?", [req.params.id]);
      if (!doc) {
        return res.status(404).json({ error: "Not Found", message: "Document not found." });
      }
      if (user.role !== "ADMIN" && doc.owner_user_id !== user.id) {
        return res.status(403).json({
          error: "Forbidden",
          message: "Only the document owner or an administrator can delete this document."
        });
      }
      let driveDeleted = false;
      let driveWarning = null;
      if (doc.storage_provider === "GOOGLE_DRIVE" && doc.drive_file_id) {
        const googleToken = getGoogleTokenFromRequest(req);
        if (googleToken) {
          try {
            await deleteDriveFile(googleToken, doc.drive_file_id);
            driveDeleted = true;
          } catch (err) {
            driveWarning = err instanceof GoogleWorkspaceError ? err.message : "Unable to delete copy from Google Drive.";
          }
        } else {
          driveWarning = "Removed from AuthFlow AI. Reconnect Google Drive if you also want to delete the file in Drive.";
        }
      }
      if (doc.local_storage_key) {
        deletePrivateFile("documents", doc.local_storage_key);
      }
      await db.execute("DELETE FROM user_documents WHERE id = ?", [doc.id]);
      await writeDocumentAudit(db, {
        documentId: doc.id,
        actorUserId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        action: "DOCUMENT_DELETED",
        storageProvider: doc.storage_provider,
        details: `Deleted "${doc.title}"${driveDeleted ? " (Drive file deleted)" : ""}`,
        ipAddress: getClientIp2(req)
      });
      return res.json({ success: true, driveDeleted, warning: driveWarning });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to delete document." });
    }
  });
  app.get("/api/integrations/google/status", authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      const driveRow = await db.queryOne(
        "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_DRIVE' AND scope_key = ?",
        [user.id]
      );
      const sheetsRow = user.role === "ADMIN" ? await db.queryOne(
        "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
      ) : null;
      return res.json({
        drive: formatIntegrationRow(driveRow),
        sheets: formatIntegrationRow(sheetsRow)
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to load Google integration status." });
    }
  });
  app.post("/api/integrations/google/drive/connect", authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      const googleToken = getGoogleTokenFromRequest(req);
      if (!googleToken) {
        return res.status(401).json({
          error: "Unauthorized",
          code: "GOOGLE_TOKEN_MISSING",
          message: "Google Drive authorization token is required."
        });
      }
      const folder = await findOrCreateAuthFlowFolder(googleToken);
      const connectedEmail = cleanOptionalText(req.body?.connectedEmail, 255) || user.email;
      const now = (/* @__PURE__ */ new Date()).toISOString();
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
          crypto6.randomUUID(),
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
      await writeAuditLog2(db, {
        userId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        action: "GOOGLE_DRIVE_CONNECTED",
        entityType: "INTEGRATION",
        entityId: folder.id,
        details: `Connected private Google Drive folder "${folder.name}"`,
        ipAddress: getClientIp2(req)
      });
      const saved = await db.queryOne(
        "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_DRIVE' AND scope_key = ?",
        [user.id]
      );
      return res.json({ success: true, drive: formatIntegrationRow(saved) });
    } catch (err) {
      if (err instanceof GoogleWorkspaceError) {
        return res.status(err.status === 401 ? 401 : err.status >= 400 && err.status < 500 ? err.status : 502).json({
          error: "Google Workspace Error",
          code: err.code,
          message: err.message
        });
      }
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to connect Google Drive." });
    }
  });
  app.delete("/api/integrations/google/drive", authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      await db.execute(
        "DELETE FROM google_integrations WHERE provider = 'GOOGLE_DRIVE' AND scope_key = ?",
        [user.id]
      );
      await writeAuditLog2(db, {
        userId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: user.role,
        action: "GOOGLE_DRIVE_DISCONNECTED",
        entityType: "INTEGRATION",
        details: "Disconnected Google Drive integration metadata (existing Drive files remain private in user Drive)",
        ipAddress: getClientIp2(req)
      });
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to disconnect Google Drive." });
    }
  });
  app.post(
    "/api/integrations/google/sheets/export",
    authenticateToken,
    requireRole("ADMIN"),
    async (req, res) => {
      try {
        const actor = req.authUser;
        const googleToken = getGoogleTokenFromRequest(req);
        if (!googleToken) {
          return res.status(401).json({
            error: "Unauthorized",
            code: "GOOGLE_TOKEN_MISSING",
            message: "Please connect Google Sheets first to export authorization tracking data."
          });
        }
        const dateFrom = cleanOptionalText(req.body?.dateFrom, 32);
        const dateTo = cleanOptionalText(req.body?.dateTo, 32);
        const createNew = Boolean(req.body?.createNew);
        const connectedEmail = cleanOptionalText(req.body?.connectedEmail, 255) || actor.email;
        const existingSheets = await db.queryOne(
          "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );
        let spreadsheetId = !createNew && existingSheets?.spreadsheet_id ? String(existingSheets.spreadsheet_id) : "";
        let spreadsheetUrl = !createNew && existingSheets?.spreadsheet_url ? String(existingSheets.spreadsheet_url) : "";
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
        const autoSyncEnabled = req.body?.autoSyncEnabled !== void 0 ? Boolean(req.body.autoSyncEnabled) : Boolean(existingSheets?.auto_sync_enabled);
        const now = (/* @__PURE__ */ new Date()).toISOString();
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
            crypto6.randomUUID(),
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
        await writeAuditLog2(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          action: "GOOGLE_SHEETS_EXPORTED",
          entityType: "INTEGRATION",
          entityId: spreadsheetId,
          details: summary,
          ipAddress: getClientIp2(req)
        });
        const saved = await db.queryOne(
          "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );
        return res.json({
          success: true,
          syncResult,
          sheets: formatIntegrationRow(saved)
        });
      } catch (err) {
        if (err instanceof GoogleWorkspaceError) {
          return res.status(err.status === 401 ? 401 : err.status >= 400 && err.status < 500 ? err.status : 502).json({
            error: "Google Workspace Error",
            code: err.code,
            message: err.message
          });
        }
        return res.status(500).json({ error: "Internal Server Error", message: "Unable to export to Google Sheets." });
      }
    }
  );
  app.patch(
    "/api/integrations/google/sheets/config",
    authenticateToken,
    requireRole("ADMIN"),
    async (req, res) => {
      try {
        const actor = req.authUser;
        const existing = await db.queryOne(
          "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );
        if (!existing) {
          return res.status(404).json({
            error: "Not Found",
            message: "Export to Google Sheets once to initialize tracker settings."
          });
        }
        const autoSyncEnabled = req.body?.autoSyncEnabled !== void 0 ? Boolean(req.body.autoSyncEnabled) : Boolean(existing.auto_sync_enabled);
        const filterDateFrom = req.body?.dateFrom !== void 0 ? cleanOptionalText(req.body.dateFrom, 32) : existing.filter_date_from;
        const filterDateTo = req.body?.dateTo !== void 0 ? cleanOptionalText(req.body.dateTo, 32) : existing.filter_date_to;
        const now = (/* @__PURE__ */ new Date()).toISOString();
        await db.execute(
          `UPDATE google_integrations
           SET auto_sync_enabled = ?, filter_date_from = ?, filter_date_to = ?, updated_at = ?
           WHERE id = ?`,
          [toDbBool(db, autoSyncEnabled), filterDateFrom, filterDateTo, now, existing.id]
        );
        await writeAuditLog2(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          action: "GOOGLE_SHEETS_CONFIG_UPDATED",
          entityType: "INTEGRATION",
          entityId: existing.spreadsheet_id,
          details: `Updated Sheets auto-sync=${autoSyncEnabled}`,
          ipAddress: getClientIp2(req)
        });
        const updated = await db.queryOne(
          "SELECT * FROM google_integrations WHERE id = ?",
          [existing.id]
        );
        return res.json({ success: true, sheets: formatIntegrationRow(updated) });
      } catch {
        return res.status(500).json({ error: "Internal Server Error", message: "Unable to update Sheets settings." });
      }
    }
  );
  app.delete(
    "/api/integrations/google/sheets",
    authenticateToken,
    requireRole("ADMIN"),
    async (req, res) => {
      try {
        const actor = req.authUser;
        await db.execute(
          "DELETE FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );
        await writeAuditLog2(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          action: "GOOGLE_SHEETS_DISCONNECTED",
          entityType: "INTEGRATION",
          details: "Disconnected Google Sheets tracker metadata (existing sheet remains intact in Google Drive)",
          ipAddress: getClientIp2(req)
        });
        return res.json({ success: true });
      } catch {
        return res.status(500).json({ error: "Internal Server Error", message: "Unable to disconnect Google Sheets." });
      }
    }
  );
  app.get(
    "/api/integrations/google/sheets",
    authenticateToken,
    requireRole("ADMIN"),
    async (_req, res) => {
      try {
        const sheetsRow = await db.queryOne(
          "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );
        return res.json({ sheets: formatIntegrationRow(sheetsRow) });
      } catch {
        return res.status(500).json({ error: "Internal Server Error", message: "Unable to load Google Sheets metadata." });
      }
    }
  );
  app.post(
    "/api/integrations/google/sheets/create",
    authenticateToken,
    requireRole("ADMIN"),
    async (req, res) => {
      try {
        const actor = req.authUser;
        const googleToken = getGoogleTokenFromRequest(req);
        if (!googleToken) {
          return res.status(401).json({
            error: "Unauthorized",
            code: "GOOGLE_TOKEN_MISSING",
            message: "Please connect Google Sheets first to create the authorization tracking spreadsheet."
          });
        }
        const existing = await db.queryOne(
          "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );
        const replace = Boolean(req.body?.replace);
        if (existing?.spreadsheet_id && !replace) {
          return res.status(409).json({
            error: "Conflict",
            code: "SPREADSHEET_ALREADY_EXISTS",
            message: "An authorization tracking spreadsheet is already registered. Use Sync Now to update it.",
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
        const now = (/* @__PURE__ */ new Date()).toISOString();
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
            crypto6.randomUUID(),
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
        await writeAuditLog2(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          action: "GOOGLE_SHEETS_CREATED",
          entityType: "INTEGRATION",
          entityId: created.spreadsheetId,
          details: summary,
          ipAddress: getClientIp2(req)
        });
        const saved = await db.queryOne(
          "SELECT * FROM google_integrations WHERE provider = 'GOOGLE_SHEETS' AND scope_key = 'GLOBAL'"
        );
        return res.status(201).json({
          success: true,
          spreadsheetTitle: created.spreadsheetTitle,
          syncResult,
          sheets: formatIntegrationRow(saved)
        });
      } catch (err) {
        if (err instanceof GoogleWorkspaceError) {
          return res.status(err.status === 401 ? 401 : err.status >= 400 && err.status < 500 ? err.status : 502).json({
            error: "Google Workspace Error",
            code: err.code,
            message: err.message
          });
        }
        return res.status(500).json({ error: "Internal Server Error", message: "Unable to create Google tracking spreadsheet." });
      }
    }
  );
  app.get(
    "/api/integrations/excel/export",
    authenticateToken,
    requireRole("ADMIN"),
    async (req, res) => {
      try {
        const actor = req.authUser;
        const dateFrom = cleanOptionalText(req.query?.dateFrom, 32);
        const dateTo = cleanOptionalText(req.query?.dateTo, 32);
        const records = await loadFilteredAuthorizationsForSheets(db, dateFrom, dateTo);
        const xlsxBuffer = await buildAuthorizationsExcelBuffer(records);
        const dateStamp = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
        const fileName = `authflow-prior-authorizations-${dateStamp}.xlsx`;
        await writeAuditLog2(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          action: "EXCEL_WORKBOOK_EXPORTED",
          entityType: "REPORT",
          details: `Exported Excel workbook (${records.length} records)`,
          ipAddress: getClientIp2(req)
        });
        res.setHeader(
          "Content-Type",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Content-Length", String(xlsxBuffer.length));
        return res.send(xlsxBuffer);
      } catch {
        return res.status(500).json({ error: "Internal Server Error", message: "Unable to generate Excel workbook." });
      }
    }
  );
  app.get("/api/admin/documents/audit", authenticateToken, requireRole("ADMIN"), async (_req, res) => {
    try {
      const rows = await db.queryAll(
        "SELECT * FROM document_audit_logs ORDER BY timestamp DESC LIMIT 100"
      );
      return res.json(rows);
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to load document audit logs." });
    }
  });
}

// server/enhancementRoutes.ts
import crypto7 from "crypto";
var supportRateLimitStore = /* @__PURE__ */ new Map();
var SUPPORT_RATE_WINDOW_MS = 15 * 60 * 1e3;
var SUPPORT_RATE_MAX = 6;
var ALLOWED_SUPPORT_CATEGORIES = /* @__PURE__ */ new Set([
  "ACCOUNT_LOGIN",
  "AUTHORIZATION_WORKFLOW",
  "DOCUMENT_UPLOAD",
  "GOOGLE_INTEGRATION",
  "NOTIFICATIONS_EMAIL",
  "TECHNICAL_ISSUE",
  "GENERAL_INQUIRY"
]);
function escapeHtmlSafe(raw) {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function checkSupportRateLimit(ip) {
  const now = Date.now();
  const prev = (supportRateLimitStore.get(ip) || []).filter((ts) => now - ts < SUPPORT_RATE_WINDOW_MS);
  if (prev.length >= SUPPORT_RATE_MAX) {
    supportRateLimitStore.set(ip, prev);
    return false;
  }
  prev.push(now);
  supportRateLimitStore.set(ip, prev);
  return true;
}
function generateTicketRef() {
  const d = /* @__PURE__ */ new Date();
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  const suffix = crypto7.randomBytes(3).toString("hex").toUpperCase();
  return `SUP-${ymd}-${suffix}`;
}
function formatSupportTicketRow(row) {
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
var ALLOWED_DOC_CATEGORIES = /* @__PURE__ */ new Set([
  "PRESCRIPTION",
  "DIAGNOSIS_REPORT",
  "LAB_REPORT",
  "IMAGING_REPORT",
  "INSURANCE_CARD",
  "DOCTOR_REFERRAL",
  "CLINICAL_JUSTIFICATION",
  "OTHER_SUPPORTING_DOCUMENT"
]);
function formatDocumentRequestRow(row) {
  return {
    id: row.id,
    authorizationId: row.authorization_id,
    paNumber: row.pa_number,
    requestedByUserId: row.requested_by_user_id,
    requestedByName: row.requested_by_name || "Care Team",
    requestedByRole: row.requested_by_role || "",
    assignedUserId: row.assigned_user_id || null,
    assignedEmail: row.assigned_email || null,
    documentName: row.document_name,
    category: row.category,
    reason: row.reason,
    instructions: row.instructions || "",
    dueDate: row.due_date || null,
    status: row.status,
    fulfilledDocumentId: row.fulfilled_document_id || null,
    fulfilledAt: row.fulfilled_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function formatEmailLogRow(row) {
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
function registerEnhancementRoutes(app, ctx) {
  const {
    db,
    authenticateToken,
    optionalAuthenticate,
    requireRole,
    writeAuditLog: writeAuditLog2,
    createNotificationRecord: createNotificationRecord2,
    getFrontendBaseUrl: getFrontendBaseUrl2,
    getClientIp: getClientIp2,
    deliverEmail
  } = ctx;
  const optAuth = optionalAuthenticate || ((_req, _res, next) => next());
  app.get("/api/preferences", authenticateToken, async (req, res) => {
    try {
      const prefs = await getUserPreferences(db, req.authUser.id);
      return res.json(prefs);
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to load preferences." });
    }
  });
  app.put("/api/preferences", authenticateToken, async (req, res) => {
    try {
      const body = req.body || {};
      if (body.theme !== void 0 && !["light", "dark", "system"].includes(String(body.theme).toLowerCase())) {
        return res.status(400).json({ error: "Bad Request", message: "Theme must be light, dark, or system." });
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
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to save preferences." });
    }
  });
  app.post(
    "/api/authorizations/:id/document-requests",
    authenticateToken,
    requireRole("DOCTOR", "INSURANCE_REVIEWER", "HOSPITAL_STAFF", "ADMIN"),
    async (req, res) => {
      try {
        const actor = req.authUser;
        const authRow = await db.queryOne(
          "SELECT id, pa_number, patient_user_id, patient_email, doctor_user_id, data_json FROM authorizations WHERE id = ? OR pa_number = ?",
          [String(req.params.id).trim(), String(req.params.id).trim()]
        );
        if (!authRow) {
          return res.status(404).json({ error: "Not Found", message: "Authorization request not found." });
        }
        const documentName = String(req.body?.documentName || "").trim().slice(0, 180);
        const reason = String(req.body?.reason || "").trim().slice(0, 800);
        const instructions = req.body?.instructions ? String(req.body.instructions).trim().slice(0, 1e3) : null;
        const dueDate = req.body?.dueDate ? String(req.body.dueDate).trim().slice(0, 32) : null;
        const rawCategory = String(req.body?.category || "OTHER_SUPPORTING_DOCUMENT").trim().toUpperCase();
        const category = ALLOWED_DOC_CATEGORIES.has(rawCategory) ? rawCategory : "OTHER_SUPPORTING_DOCUMENT";
        if (!documentName) {
          return res.status(400).json({ error: "Bad Request", message: "Requested document name is required." });
        }
        if (!reason) {
          return res.status(400).json({ error: "Bad Request", message: "Please provide a reason for requesting this document." });
        }
        let authData = {};
        try {
          authData = JSON.parse(authRow.data_json || "{}");
        } catch {
          authData = {};
        }
        let assignedUserId = req.body?.assignedUserId ? String(req.body.assignedUserId).trim() : null;
        let assignedEmail = req.body?.assignedEmail ? normalizeEmail(String(req.body.assignedEmail)) : null;
        let recipientName = "User";
        if (assignedUserId) {
          const target = await db.queryOne(
            "SELECT id, email, first_name, last_name FROM users WHERE id = ? AND deleted_at IS NULL",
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
            const p = await db.queryOne(
              "SELECT id, email, first_name, last_name FROM users WHERE id = ? AND deleted_at IS NULL",
              [String(candidateId).trim()]
            );
            if (p) {
              assignedUserId = p.id;
              assignedEmail = p.email;
              recipientName = `${p.first_name} ${p.last_name}`.trim();
            }
          } else if (candidateEmail) {
            const p = await db.queryOne(
              "SELECT id, email, first_name, last_name FROM users WHERE LOWER(TRIM(email)) = ? AND deleted_at IS NULL",
              [normalizeEmail(String(candidateEmail))]
            );
            if (p) {
              assignedUserId = p.id;
              assignedEmail = p.email;
              recipientName = `${p.first_name} ${p.last_name}`.trim();
            } else {
              assignedEmail = normalizeEmail(String(candidateEmail));
              recipientName = String(authData.patientName || "Patient");
            }
          } else if (authRow.doctor_user_id && authRow.doctor_user_id !== actor.id) {
            const d = await db.queryOne(
              "SELECT id, email, first_name, last_name FROM users WHERE id = ? AND deleted_at IS NULL",
              [authRow.doctor_user_id]
            );
            if (d) {
              assignedUserId = d.id;
              assignedEmail = d.email;
              recipientName = `${d.first_name} ${d.last_name}`.trim();
            }
          }
        }
        const requestId = crypto7.randomUUID();
        const now = (/* @__PURE__ */ new Date()).toISOString();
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
        if (assignedUserId) {
          await createNotificationRecord2(db, {
            targetRole: "PATIENT",
            targetUserId: assignedUserId,
            title: `Document Requested: ${documentName}`,
            message: `${requesterName} requested "${documentName}" for authorization ${authRow.pa_number}.${dueDate ? ` Due: ${dueDate}.` : ""}`,
            type: "ACTION_REQUIRED",
            category: "DOCUMENT_REQUEST",
            referencePaNumber: authRow.pa_number,
            dedupeKey: `docreq:${requestId}:created`
          });
        }
        let emailStatus = null;
        if (assignedEmail) {
          const baseUrl = await getFrontendBaseUrl2(req);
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
            eventType: "ADDITIONAL_DOCUMENT_REQUEST",
            subject: tpl.subject,
            text: tpl.text,
            html: tpl.html,
            referenceEntityType: "DOCUMENT_REQUEST",
            referenceEntityId: requestId
          });
          emailStatus = mailRes.status;
        }
        await writeAuditLog2(db, {
          userId: actor.id,
          actorName: requesterName,
          actorRole: actor.role,
          targetUserId: assignedUserId,
          action: "DOCUMENT_REQUEST_CREATED",
          entityType: "DOCUMENT_REQUEST",
          entityId: requestId,
          details: `Requested "${documentName}" for ${authRow.pa_number}${emailStatus ? ` (email: ${emailStatus})` : ""}`,
          ipAddress: getClientIp2(req)
        });
        const created = await db.queryOne(
          "SELECT * FROM document_requests WHERE id = ?",
          [requestId]
        );
        return res.status(201).json({ ...formatDocumentRequestRow(created), emailStatus });
      } catch {
        return res.status(500).json({ error: "Internal Server Error", message: "Unable to create document request." });
      }
    }
  );
  app.get("/api/document-requests", authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      const authorizationId = req.query.authorizationId ? String(req.query.authorizationId).trim() : null;
      const statusFilter = req.query.status ? String(req.query.status).trim().toUpperCase() : null;
      const clauses = [];
      const params = [];
      if (authorizationId) {
        clauses.push("(authorization_id = ? OR pa_number = ?)");
        params.push(authorizationId, authorizationId);
      }
      if (statusFilter && ["PENDING", "FULFILLED", "CANCELLED"].includes(statusFilter)) {
        clauses.push("status = ?");
        params.push(statusFilter);
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
      const rows = await db.queryAll(
        `SELECT * FROM document_requests ${whereSql} ORDER BY created_at DESC`,
        params
      );
      const userEmail = normalizeEmail(user.email);
      const visible = rows.filter((r) => {
        if (["ADMIN", "INSURANCE_REVIEWER", "HOSPITAL_STAFF"].includes(user.role)) return true;
        if (r.requested_by_user_id === user.id) return true;
        if (r.assigned_user_id === user.id) return true;
        if (r.assigned_email && normalizeEmail(r.assigned_email) === userEmail) return true;
        return false;
      });
      return res.json(visible.map(formatDocumentRequestRow));
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to load document requests." });
    }
  });
  app.patch(
    "/api/document-requests/:id/cancel",
    authenticateToken,
    requireRole("DOCTOR", "INSURANCE_REVIEWER", "HOSPITAL_STAFF", "ADMIN"),
    async (req, res) => {
      try {
        const actor = req.authUser;
        const row = await db.queryOne(
          "SELECT * FROM document_requests WHERE id = ?",
          [req.params.id]
        );
        if (!row) {
          return res.status(404).json({ error: "Not Found", message: "Document request not found." });
        }
        if (actor.role !== "ADMIN" && row.requested_by_user_id !== actor.id) {
          return res.status(403).json({
            error: "Forbidden",
            message: "Only the requesting clinician/reviewer or an administrator can cancel this request."
          });
        }
        const now = (/* @__PURE__ */ new Date()).toISOString();
        await db.execute(
          "UPDATE document_requests SET status = 'CANCELLED', updated_at = ? WHERE id = ?",
          [now, row.id]
        );
        await writeAuditLog2(db, {
          userId: actor.id,
          actorName: `${actor.firstName} ${actor.lastName}`,
          actorRole: actor.role,
          action: "DOCUMENT_REQUEST_CANCELLED",
          entityType: "DOCUMENT_REQUEST",
          entityId: row.id,
          details: `Cancelled document request "${row.document_name}" for ${row.pa_number}`,
          ipAddress: getClientIp2(req)
        });
        const updated = await db.queryOne(
          "SELECT * FROM document_requests WHERE id = ?",
          [row.id]
        );
        return res.json(formatDocumentRequestRow(updated));
      } catch {
        return res.status(500).json({ error: "Internal Server Error", message: "Unable to cancel document request." });
      }
    }
  );
  app.get("/api/admin/email-notifications", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    try {
      const status = req.query.status ? String(req.query.status).trim().toUpperCase() : "";
      const eventType = req.query.eventType ? String(req.query.eventType).trim().toUpperCase() : "";
      const clauses = [];
      const params = [];
      if (status && ["PENDING", "SENT", "FAILED", "SKIPPED"].includes(status)) {
        clauses.push("status = ?");
        params.push(status);
      }
      if (eventType) {
        clauses.push("event_type = ?");
        params.push(eventType);
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
      const rows = await db.queryAll(
        `SELECT id, dedupe_key, user_id, recipient_email, recipient_name, event_type, subject,
                reference_entity_type, reference_entity_id, status, attempts, max_attempts,
                message_id, last_error, sent_at, next_retry_at, created_at, updated_at
         FROM email_notification_logs ${whereSql}
         ORDER BY created_at DESC LIMIT 150`,
        params
      );
      const summaryRows = await db.queryAll(
        "SELECT status, COUNT(*) AS cnt FROM email_notification_logs GROUP BY status"
      );
      const counts = { SENT: 0, FAILED: 0, PENDING: 0, SKIPPED: 0 };
      for (const s of summaryRows) {
        if (s.status in counts) counts[s.status] = Number(s.cnt);
      }
      return res.json({ items: rows.map(formatEmailLogRow), counts });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to load email notification logs." });
    }
  });
  app.post(
    "/api/admin/email-notifications/:id/retry",
    authenticateToken,
    requireRole("ADMIN"),
    async (req, res) => {
      try {
        const result = await attemptSendLoggedEmail(db, deliverEmail, String(req.params.id));
        if (result.error === "Email log record not found.") {
          return res.status(404).json({ error: "Not Found", message: "Email notification record not found." });
        }
        await writeAuditLog2(db, {
          userId: req.authUser.id,
          actorName: `${req.authUser.firstName} ${req.authUser.lastName}`,
          actorRole: req.authUser.role,
          action: "EMAIL_NOTIFICATION_RETRY",
          entityType: "EMAIL_LOG",
          entityId: result.logId,
          details: `Manual retry result: ${result.status}`,
          ipAddress: getClientIp2(req)
        });
        return res.json(result);
      } catch {
        return res.status(500).json({ error: "Internal Server Error", message: "Unable to retry email delivery." });
      }
    }
  );
  app.post(
    "/api/admin/email-notifications/process-retries",
    authenticateToken,
    requireRole("ADMIN"),
    async (_req, res) => {
      try {
        const result = await processEligibleEmailRetries(db, deliverEmail, 25);
        return res.json(result);
      } catch {
        return res.status(500).json({ error: "Internal Server Error", message: "Unable to process email retries." });
      }
    }
  );
  app.post("/api/support-tickets", optAuth, async (req, res) => {
    try {
      const clientIp = getClientIp2(req);
      const body = req.body || {};
      if (body.website && String(body.website).trim() !== "") {
        return res.status(400).json({ error: "Bad Request", message: "Invalid form submission." });
      }
      if (!checkSupportRateLimit(clientIp)) {
        return res.status(429).json({
          error: "Too Many Requests",
          message: "You have reached the support submission limit. Please wait a few minutes and try again."
        });
      }
      const authUser = req.authUser || null;
      const fullName = String(authUser ? `${authUser.firstName} ${authUser.lastName}`.trim() : body.fullName || "").trim().slice(0, 140);
      const email = normalizeEmail(authUser ? authUser.email : String(body.email || ""));
      const userRole = authUser ? String(authUser.role) : "VISITOR";
      const subject = String(body.subject || "").trim().slice(0, 180);
      const rawCategory = String(body.category || "GENERAL_INQUIRY").trim().toUpperCase();
      const category = ALLOWED_SUPPORT_CATEGORIES.has(rawCategory) ? rawCategory : "GENERAL_INQUIRY";
      const message = String(body.message || "").trim().slice(0, 3e3);
      const authorizationRef = body.authorizationRef ? String(body.authorizationRef).trim().slice(0, 64) : null;
      if (!fullName || fullName.length < 2) {
        return res.status(400).json({ error: "Bad Request", message: "Please enter your full name." });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Bad Request", message: "Please provide a valid email address." });
      }
      if (!subject || subject.length < 4) {
        return res.status(400).json({ error: "Bad Request", message: "Please provide a clear subject (at least 4 characters)." });
      }
      if (!message || message.length < 15) {
        return res.status(400).json({ error: "Bad Request", message: "Please describe your issue in at least 15 characters." });
      }
      const id = crypto7.randomUUID();
      const ticketRef = generateTicketRef();
      const now = (/* @__PURE__ */ new Date()).toISOString();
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
      const supportInbox = normalizeEmail(process.env.SMTP_USER || "authflowai.platform@gmail.com");
      const safeName = escapeHtmlSafe(fullName);
      const safeEmail = escapeHtmlSafe(email);
      const safeRole = escapeHtmlSafe(userRole);
      const safeCategory = escapeHtmlSafe(category.replace(/_/g, " "));
      const safeSubject = escapeHtmlSafe(subject);
      const safeMessage = escapeHtmlSafe(message).replace(/\n/g, "<br/>");
      const safeAuthRef = authorizationRef ? escapeHtmlSafe(authorizationRef) : "None";
      const mailRes = await dispatchTrackedEmail(db, deliverEmail, {
        dedupeKey: `support:${ticketRef}`,
        userId: authUser ? authUser.id : null,
        recipientEmail: supportInbox,
        recipientName: "AuthFlow AI Support",
        eventType: "SECURITY_ALERT",
        subject: `[Support ${ticketRef}] ${subject}`,
        text: `New AuthFlow AI support ticket submitted.

Ticket Reference: ${ticketRef}
From: ${fullName} <${email}>
Role: ${userRole}
Category: ${category.replace(/_/g, " ")}
Authorization Ref: ${authorizationRef || "None"}

Message:
${message}
`,
        html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;"><h2 style="color:#0f766e;margin-bottom:8px;">New Support Ticket: ${ticketRef}</h2><table style="border-collapse:collapse;width:100%;font-size:14px;margin-bottom:16px;"><tr><td style="padding:6px 0;color:#475569;width:150px;"><strong>From:</strong></td><td>${safeName} (${safeEmail})</td></tr><tr><td style="padding:6px 0;color:#475569;"><strong>Role:</strong></td><td>${safeRole}</td></tr><tr><td style="padding:6px 0;color:#475569;"><strong>Category:</strong></td><td>${safeCategory}</td></tr><tr><td style="padding:6px 0;color:#475569;"><strong>Authorization Ref:</strong></td><td>${safeAuthRef}</td></tr><tr><td style="padding:6px 0;color:#475569;"><strong>Subject:</strong></td><td>${safeSubject}</td></tr></table><div style="padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:14px;line-height:1.5;">${safeMessage}</div></div>`,
        referenceEntityType: "SUPPORT_TICKET",
        referenceEntityId: id,
        respectPreferences: false
      });
      await db.execute(
        "UPDATE support_tickets SET email_status = ?, updated_at = ? WHERE id = ?",
        [mailRes.status, (/* @__PURE__ */ new Date()).toISOString(), id]
      );
      if (authUser) {
        await writeAuditLog2(db, {
          userId: authUser.id,
          actorName: fullName,
          actorRole: authUser.role,
          action: "SUPPORT_TICKET_CREATED",
          entityType: "SUPPORT_TICKET",
          entityId: id,
          details: `Created support ticket ${ticketRef} (${category})`,
          ipAddress: clientIp
        });
      }
      return res.status(201).json({
        id,
        ticketRef,
        status: "OPEN",
        emailStatus: mailRes.status,
        createdAt: now,
        message: "Your support request has been received. Please save your ticket reference for follow-up."
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to submit support request." });
    }
  });
  app.get("/api/support-tickets", authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      const rows = user.role === "ADMIN" ? await db.queryAll(
        "SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 100"
      ) : await db.queryAll(
        "SELECT * FROM support_tickets WHERE user_id = ? OR LOWER(TRIM(email)) = ? ORDER BY created_at DESC LIMIT 50",
        [user.id, normalizeEmail(user.email)]
      );
      return res.json(rows.map(formatSupportTicketRow));
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to load support requests." });
    }
  });
  app.patch(
    "/api/support-tickets/:id/status",
    authenticateToken,
    requireRole("ADMIN"),
    async (req, res) => {
      try {
        const nextStatus = String(req.body?.status || "").trim().toUpperCase();
        if (!["OPEN", "IN_REVIEW", "RESOLVED"].includes(nextStatus)) {
          return res.status(400).json({ error: "Bad Request", message: "Status must be OPEN, IN_REVIEW, or RESOLVED." });
        }
        const row = await db.queryOne(
          "SELECT * FROM support_tickets WHERE id = ?",
          [String(req.params.id)]
        );
        if (!row) {
          return res.status(404).json({ error: "Not Found", message: "Support ticket not found." });
        }
        const now = (/* @__PURE__ */ new Date()).toISOString();
        await db.execute(
          "UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?",
          [nextStatus, now, row.id]
        );
        const updated = await db.queryOne(
          "SELECT * FROM support_tickets WHERE id = ?",
          [row.id]
        );
        return res.json(formatSupportTicketRow(updated));
      } catch {
        return res.status(500).json({ error: "Internal Server Error", message: "Unable to update ticket status." });
      }
    }
  );
}

// server.ts
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path3.dirname(__filename);
var PORT = Number(process.env.PORT || 3e3);
var ACCESS_TOKEN_TTL_SEC = 15 * 60;
var REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
var EMAIL_VERIFY_TTL_MS = 30 * 60 * 1e3;
var OTP_TTL_MS = 5 * 60 * 1e3;
var RESEND_COOLDOWN_MS = 60 * 1e3;
var OTP_MAX_ATTEMPTS = 5;
var REFRESH_COOKIE_NAME = "authflow_refresh";
var CORE_ADMIN_PERMISSIONS = [
  "USER_READ",
  "USER_CREATE",
  "USER_UPDATE",
  "USER_ROLE_ASSIGN",
  "USER_STATUS_MANAGE",
  "USER_PASSWORD_RESET",
  "ROLE_MANAGE",
  "PERMISSION_MANAGE"
];
var ROLE_ROUTES = {
  PATIENT: "/patient/dashboard",
  DOCTOR: "/doctor/dashboard",
  HOSPITAL_STAFF: "/hospital/dashboard",
  INSURANCE_REVIEWER: "/reviewer/dashboard",
  ADMIN: "/admin/dashboard"
};
function resolveJwtSecret() {
  const fromEnv = process.env.JWT_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 32) {
    return fromEnv;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET environment variable (>= 32 characters) must be configured in production.");
  }
  const dataDir = path3.resolve(process.cwd(), ".data");
  fs3.mkdirSync(dataDir, { recursive: true, mode: 448 });
  const secretFile = path3.join(dataDir, ".jwt-secret");
  if (fs3.existsSync(secretFile)) {
    const stored = fs3.readFileSync(secretFile, "utf8").trim();
    if (stored.length >= 32) return stored;
  }
  const generated = crypto8.randomBytes(48).toString("hex");
  fs3.writeFileSync(secretFile, generated, { mode: 384 });
  return generated;
}
var JWT_SECRET = resolveJwtSecret();
var OTP_HMAC_SECRET = process.env.OTP_HMAC_SECRET?.trim() || JWT_SECRET;
function sha256Hex(value) {
  return crypto8.createHash("sha256").update(value, "utf8").digest("hex");
}
function generateSecureToken() {
  return crypto8.randomBytes(32).toString("base64url");
}
function isStrongPassword(password) {
  return typeof password === "string" && password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /\d/.test(password) && /[^A-Za-z0-9]/.test(password);
}
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
function isValidPhone(phone) {
  return /^[+]?[0-9\s().-]{7,20}$/.test(phone);
}
function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      result[k] = v;
    }
  }
  return result;
}
function isHttpsRequest(req) {
  return req.secure || req.headers["x-forwarded-proto"] === "https";
}
function setRefreshCookie(req, res, rawToken) {
  const https = isHttpsRequest(req);
  const parts = [
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    "HttpOnly",
    "Path=/api/auth",
    `Max-Age=${Math.floor(REFRESH_TOKEN_TTL_MS / 1e3)}`
  ];
  if (https) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}
function clearRefreshCookie(req, res) {
  const https = isHttpsRequest(req);
  const parts = [
    `${REFRESH_COOKIE_NAME}=`,
    "HttpOnly",
    "Path=/api/auth",
    "Max-Age=0"
  ];
  if (https) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}
function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || "unknown";
}
function getAllowedOrigins() {
  const raw = process.env.ALLOWED_ORIGINS || "";
  return raw.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
}
function verifySameOriginOrAllowlisted(req) {
  const origin = req.headers.origin;
  const host = (req.headers["x-forwarded-host"] || req.headers.host || "").toString().split(",")[0].trim();
  const allowed = getAllowedOrigins();
  if (!origin) return true;
  const normalizedOrigin = origin.trim().replace(/\/+$/, "");
  if (allowed.includes(normalizedOrigin)) return true;
  try {
    const parsed = new URL(origin);
    if (host && parsed.host === host) return true;
  } catch {
    return false;
  }
  return false;
}
var rateWindows = /* @__PURE__ */ new Map();
function rateLimit(maxRequests, windowMs) {
  return (req, res, next) => {
    const key = `${req.path}:${getClientIp(req)}`;
    const now = Date.now();
    const entries = (rateWindows.get(key) || []).filter((ts) => now - ts < windowMs);
    if (entries.length >= maxRequests) {
      return res.status(429).json({
        error: "Too Many Requests",
        message: "Too many authentication attempts. Please wait a minute and try again."
      });
    }
    entries.push(now);
    rateWindows.set(key, entries);
    next();
  };
}
async function resolveUserPermissions(db, userId, primaryRole) {
  const rows = await db.queryAll(
    `SELECT DISTINCT p.permission_name
     FROM permissions p
     JOIN role_permissions rp ON rp.permission_id = p.id
     JOIN roles r ON r.id = rp.role_id
     LEFT JOIN user_roles ur ON ur.role_id = r.id AND ur.user_id = ?
     WHERE ur.user_id IS NOT NULL OR UPPER(r.role_name) = UPPER(?)`,
    [userId, primaryRole]
  );
  return rows.map((r) => r.permission_name).sort();
}
var cooldownWindows = /* @__PURE__ */ new Map();
function checkCooldownRemainingSec(key) {
  const until = cooldownWindows.get(key);
  if (!until) return 0;
  const remaining = Math.ceil((until - Date.now()) / 1e3);
  if (remaining <= 0) {
    cooldownWindows.delete(key);
    return 0;
  }
  return remaining;
}
function setCooldown(key, durationMs = RESEND_COOLDOWN_MS) {
  cooldownWindows.set(key, Date.now() + durationMs);
}
function clearCooldown(key) {
  cooldownWindows.delete(key);
}
async function hydrateUser(db, row) {
  const permissions = await resolveUserPermissions(db, row.id, row.role);
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    role: row.role,
    status: row.status,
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
    showWelcome: !row.welcome_shown_at,
    welcomeShownAt: row.welcome_shown_at || null,
    tokenVersion: Number(row.token_version || 1),
    permissions,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    avatarUrl: row.avatar_url || void 0
  };
}
function issueAccessToken(user) {
  return jwt2.sign(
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
async function createRefreshToken(db, userId, req) {
  const raw = generateSecureToken();
  const now = /* @__PURE__ */ new Date();
  const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS).toISOString();
  await db.execute(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, ip_address, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto8.randomUUID(),
      userId,
      sha256Hex(raw),
      expiresAt,
      getClientIp(req),
      String(req.headers["user-agent"] || "").slice(0, 300),
      now.toISOString()
    ]
  );
  return raw;
}
async function revokeAllUserRefreshTokens(db, userId) {
  await db.execute(
    "UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL",
    [(/* @__PURE__ */ new Date()).toISOString(), userId]
  );
}
async function writeAuditLog(db, params) {
  await db.execute(
    `INSERT INTO audit_logs (id, user_id, actor_name, actor_role, target_user_id, action, entity_type, entity_id, details, reason, ip_address, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto8.randomUUID(),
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
      (/* @__PURE__ */ new Date()).toISOString()
    ]
  );
}
async function getFrontendBaseUrl(req) {
  if (process.env.APP_BASE_URL) return process.env.APP_BASE_URL.replace(/\/$/, "");
  const proto = isHttpsRequest(req) ? "https" : "http";
  const host = (req.headers["x-forwarded-host"] || req.headers.host || `localhost:${PORT}`).toString().split(",")[0].trim();
  return `${proto}://${host}`;
}
async function createNotificationRecord(db, params) {
  const id = crypto8.randomUUID();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (params.dedupeKey) {
    const existing = await db.queryOne(
      "SELECT id FROM notifications WHERE dedupe_key = ?",
      [params.dedupeKey]
    );
    if (existing) return false;
  }
  try {
    await db.execute(
      `INSERT INTO notifications (
        id, target_role, target_user_id, title, message, type, category, reference_pa_number, dedupe_key, is_read, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.targetRole,
        params.targetUserId || null,
        params.title.slice(0, 160),
        params.message.slice(0, 1e3),
        params.type,
        params.category,
        params.referencePaNumber || null,
        params.dedupeKey || null,
        toDbBool(db, false),
        now
      ]
    );
    return true;
  } catch {
    return false;
  }
}
async function createApp(options) {
  const db = options?.db ?? await createDatabase();
  const verifyIdTokenFn = options?.verifyGoogleToken ?? verifyGoogleIdToken;
  const deliverEmail = options?.sendEmail ?? trySendEmail;
  const app = express2();
  app.set("trust proxy", 1);
  const defaultJsonParser = express2.json({ limit: "1mb" });
  app.use((req, res, next) => {
    if (req.path === "/api/documents" || req.path === "/api/profile/avatar") {
      return next();
    }
    return defaultJsonParser(req, res, next);
  });
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && verifySameOriginOrAllowlisted(req)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Requested-With, X-Google-Access-Token");
    }
    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }
    next();
  });
  const authenticateToken = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    if (!token) {
      return res.status(401).json({ error: "Unauthorized", message: "Authentication required" });
    }
    try {
      const payload = jwt2.verify(token, JWT_SECRET);
      const row = await db.queryOne("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL", [payload.sub]);
      if (!row) {
        return res.status(401).json({ error: "Unauthorized", message: "Session is no longer valid" });
      }
      if (row.status !== "ACTIVE" || !row.is_active) {
        return res.status(403).json({
          error: "Forbidden",
          message: row.status === "SUSPENDED" ? "Your account is suspended" : "Your account is inactive"
        });
      }
      if (Number(row.token_version) !== Number(payload.tv)) {
        return res.status(401).json({ error: "Unauthorized", message: "Session revoked. Please sign in again." });
      }
      req.authUser = await hydrateUser(db, row);
      next();
    } catch {
      return res.status(401).json({ error: "Unauthorized", message: "Invalid or expired authentication token" });
    }
  };
  const optionalAuthenticate = async (req, _res, next) => {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    if (!token) return next();
    try {
      const payload = jwt2.verify(token, JWT_SECRET);
      const row = await db.queryOne("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL", [payload.sub]);
      if (row && row.status === "ACTIVE" && row.is_active && Number(row.token_version) === Number(payload.tv)) {
        req.authUser = await hydrateUser(db, row);
      }
    } catch {
    }
    return next();
  };
  const requireRole = (...roles) => {
    return (req, res, next) => {
      if (!req.authUser) {
        return res.status(401).json({ error: "Unauthorized", message: "Authentication required" });
      }
      if (!roles.includes(req.authUser.role)) {
        return res.status(403).json({
          error: "Forbidden",
          message: `Access Denied: ${req.authUser.role} role is not permitted to perform this action.`
        });
      }
      next();
    };
  };
  app.get("/api/auth/config", (_req, res) => {
    return res.json({
      googleClientId: getGoogleClientId(),
      smtpConfigured: isSmtpConfigured(),
      oauthCodeFlowEnabled: false
    });
  });
  app.get("/api/auth/bootstrap-status", async (_req, res) => {
    try {
      const row = await db.queryOne(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND deleted_at IS NULL"
      );
      return res.json({ needsAdminSetup: !row || Number(row.cnt) === 0 });
    } catch (error) {
      console.error("Bootstrap status check failed:", error);
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to verify administrator setup status." });
    }
  });
  app.post("/api/auth/bootstrap-admin", rateLimit(10, 6e4), async (req, res) => {
    try {
      const activeAdmins = await db.queryOne(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND deleted_at IS NULL"
      );
      if (activeAdmins && Number(activeAdmins.cnt) > 0) {
        return res.status(409).json({
          error: "Conflict",
          message: "Initial administrator setup is already completed and locked. Please sign in."
        });
      }
      const { firstName, lastName, email, password, confirmPassword } = req.body || {};
      if (!firstName?.trim() || !lastName?.trim() || !email?.trim() || !password) {
        return res.status(400).json({ error: "Bad Request", message: "All administrator setup fields are required." });
      }
      const normalizedEmail = email.trim().toLowerCase();
      if (!isValidEmail(normalizedEmail)) {
        return res.status(400).json({ error: "Bad Request", message: "Please enter a valid email address." });
      }
      if (confirmPassword !== void 0 && password !== confirmPassword) {
        return res.status(400).json({ error: "Bad Request", message: "Passwords do not match." });
      }
      if (!isStrongPassword(password)) {
        return res.status(400).json({
          error: "Bad Request",
          message: "Password must be at least 8 characters and include uppercase, lowercase, number, and special character."
        });
      }
      const existing = await db.queryOne("SELECT id FROM users WHERE LOWER(email) = ?", [normalizedEmail]);
      if (existing) {
        return res.status(409).json({ error: "Conflict", message: "An account with this email already exists." });
      }
      const adminRole = await db.queryOne("SELECT id FROM roles WHERE role_name = 'ADMIN'");
      if (!adminRole) {
        return res.status(500).json({ error: "Internal Server Error", message: "ADMIN role is not initialized in the database." });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const adminId = crypto8.randomUUID();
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
        "INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING",
        [adminId, adminRole.id, adminId, now]
      );
      await writeAuditLog(db, {
        userId: adminId,
        actorName: `${firstName.trim()} ${lastName.trim()}`,
        actorRole: "ADMIN",
        targetUserId: adminId,
        action: "ADMIN_BOOTSTRAPPED",
        entityType: "USER",
        entityId: adminId,
        details: "Initial system administrator configured",
        ipAddress: getClientIp(req)
      });
      return res.status(201).json({
        success: true,
        message: "Initial administrator account created. Please sign in."
      });
    } catch (error) {
      console.error("Initial administrator bootstrap failed:", error);
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to initialize administrator account." });
    }
  });
  async function issueEmailVerificationForUser(req, userId, email, firstName) {
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    await db.execute("UPDATE email_verification_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL", [nowIso, userId]);
    const rawToken = generateSecureToken();
    const expiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS).toISOString();
    await db.execute(
      `INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [crypto8.randomUUID(), userId, sha256Hex(rawToken), expiresAt, nowIso]
    );
    if (!isSmtpConfigured()) {
      return false;
    }
    const baseUrl = await getFrontendBaseUrl(req);
    const verifyUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
    await sendEmailMessage({
      to: email,
      subject: "Verify your AuthFlow AI email address",
      text: `Hello ${firstName},

Please verify your email address for AuthFlow AI by opening this single-use link (valid for 30 minutes):
${verifyUrl}

If you did not register for AuthFlow AI, you can safely ignore this message.`,
      html: `<p>Hello ${firstName},</p><p>Please verify your email address for <strong>AuthFlow AI</strong> by clicking the button below (valid for 30 minutes):</p><p><a href="${verifyUrl}" style="display:inline-block;padding:10px 18px;background:#0d9488;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Verify Email Address</a></p><p>Or open: <a href="${verifyUrl}">${verifyUrl}</a></p>`
    });
    return true;
  }
  app.post("/api/auth/register", rateLimit(15, 6e4), async (req, res) => {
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
      let resolvedFirst = (firstName || "").trim();
      let resolvedLast = (lastName || "").trim();
      if ((!resolvedFirst || !resolvedLast) && typeof fullName === "string" && fullName.trim()) {
        const parts = fullName.trim().split(/\s+/);
        resolvedFirst = resolvedFirst || parts[0];
        resolvedLast = resolvedLast || parts.slice(1).join(" ") || "Patient";
      }
      if (!resolvedFirst || !resolvedLast || !email || !phoneNumber || !password || !confirmPassword) {
        return res.status(400).json({
          error: "Bad Request",
          message: "Full name, email, mobile number, password, and confirmation are required."
        });
      }
      if (termsAccepted !== true) {
        return res.status(400).json({
          error: "Bad Request",
          message: "You must accept the Terms & Conditions and HIPAA Privacy Notice to register."
        });
      }
      const normalizedEmail = String(email).trim().toLowerCase();
      if (!isValidEmail(normalizedEmail)) {
        return res.status(400).json({ error: "Bad Request", message: "Please provide a valid email address." });
      }
      const normalizedPhone = normalizePhoneE164(String(phoneNumber), countryCode ? String(countryCode) : "+91");
      if (!normalizedPhone) {
        return res.status(400).json({ error: "Bad Request", message: "Please provide a valid mobile number with country code." });
      }
      if (password !== confirmPassword) {
        return res.status(400).json({ error: "Bad Request", message: "Passwords do not match." });
      }
      if (!isStrongPassword(password)) {
        return res.status(400).json({
          error: "Bad Request",
          message: "Password must be at least 8 characters and include uppercase, lowercase, number, and special character."
        });
      }
      const existingEmail = await db.queryOne("SELECT id FROM users WHERE LOWER(email) = ?", [normalizedEmail]);
      if (existingEmail) {
        return res.status(409).json({
          error: "Conflict",
          message: "An account with this email address already exists."
        });
      }
      const existingPhone = await db.queryOne("SELECT id FROM users WHERE phone_number = ? AND deleted_at IS NULL", [normalizedPhone]);
      if (existingPhone) {
        return res.status(409).json({
          error: "Conflict",
          message: "An account with this mobile number is already registered."
        });
      }
      if (insurancePolicyNumber && String(insurancePolicyNumber).trim()) {
        const existingPolicy = await db.queryOne(
          "SELECT id FROM users WHERE UPPER(insurance_policy_number) = ? AND deleted_at IS NULL",
          [String(insurancePolicyNumber).trim().toUpperCase()]
        );
        if (existingPolicy) {
          return res.status(409).json({
            error: "Conflict",
            message: "An account with this insurance policy number is already registered."
          });
        }
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const userId = crypto8.randomUUID();
      const passwordHash = await bcrypt.hash(password, 12);
      const mrn = `MRN-${crypto8.randomInt(1e4, 99999)}`;
      const username = `pat_${resolvedFirst.toLowerCase().replace(/[^a-z0-9]/g, "")}_${userId.slice(0, 6)}`;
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
      const patientRole = await db.queryOne("SELECT id FROM roles WHERE role_name = 'PATIENT'");
      if (patientRole) {
        await db.execute(
          "INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
          [userId, patientRole.id, now]
        );
      }
      await createNotificationRecord(db, {
        targetRole: "PATIENT",
        targetUserId: userId,
        title: `Welcome to AuthFlow AI, ${resolvedFirst}!`,
        message: "Your Patient account is ready. Verify your email address to unlock Email OTP sign-in and real-time prior authorization updates.",
        type: "SYSTEM_ALERT",
        category: "WELCOME",
        dedupeKey: `welcome:${userId}`
      });
      let emailDispatched = false;
      try {
        emailDispatched = await issueEmailVerificationForUser(req, userId, normalizedEmail, resolvedFirst);
      } catch (mailErr) {
        const e = mailErr;
        console.warn("[AuthFlow Registration] Verification email dispatch failed", {
          to: maskEmail(normalizedEmail),
          code: typeof e?.code === "string" ? e.code : "SMTP_SEND_FAILED",
          message: typeof e?.message === "string" ? e.message : "Unknown email error"
        });
      }
      await writeAuditLog(db, {
        userId,
        actorName: `${resolvedFirst} ${resolvedLast}`,
        actorRole: "PATIENT",
        targetUserId: userId,
        action: "PATIENT_REGISTERED",
        entityType: "USER",
        entityId: userId,
        details: "Patient self-registered; email verification token issued",
        ipAddress: getClientIp(req)
      });
      return res.status(201).json({
        success: true,
        requiresEmailVerification: true,
        emailDispatched,
        message: emailDispatched ? "Account created successfully. Please check your email and click the verification link before signing in." : "Account created successfully. Email verification is required before signing in (SMTP delivery is not yet configured on this server)."
      });
    } catch (error) {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to complete registration." });
    }
  });
  app.post("/api/auth/email/verify", rateLimit(20, 6e4), async (req, res) => {
    try {
      const token = String(req.body?.token || "").trim();
      if (!token) {
        return res.status(400).json({ error: "Bad Request", message: "Verification token is required." });
      }
      const tokenHash = sha256Hex(token);
      const tokenRow = await db.queryOne("SELECT * FROM email_verification_tokens WHERE token_hash = ?", [tokenHash]);
      if (!tokenRow || tokenRow.used_at || new Date(tokenRow.expires_at).getTime() < Date.now()) {
        return res.status(400).json({ error: "Bad Request", message: "Invalid or expired email verification link." });
      }
      const user = await db.queryOne("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL", [tokenRow.user_id]);
      if (!user || user.status === "SUSPENDED" || user.status === "INACTIVE") {
        return res.status(403).json({ error: "Forbidden", message: "This account is not eligible for email verification." });
      }
      const wasUnverified = !user.email_verified;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      await db.execute("UPDATE email_verification_tokens SET used_at = ? WHERE id = ?", [now, tokenRow.id]);
      await db.execute(
        "UPDATE users SET email_verified = ?, email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?",
        [toDbBool(db, true), now, now, user.id]
      );
      let welcomeEmailSent = false;
      if (wasUnverified) {
        await createNotificationRecord(db, {
          targetRole: user.role,
          targetUserId: user.id,
          title: `Welcome to AuthFlow AI, ${user.first_name}!`,
          message: "Your email is verified and your account is ready. Track prior authorizations and sign in anytime with password, Google, or Email OTP.",
          type: "SYSTEM_ALERT",
          category: "WELCOME",
          dedupeKey: `welcome:${user.id}`
        });
        const baseUrl = await getFrontendBaseUrl(req);
        const tpl = buildWelcomeEmailTemplate({
          name: `${user.first_name} ${user.last_name}`.trim(),
          role: user.role,
          appBaseUrl: baseUrl
        });
        const mailResult = await dispatchTrackedEmail(db, deliverEmail, {
          dedupeKey: `welcome:${user.id}`,
          userId: user.id,
          recipientEmail: user.email,
          recipientName: `${user.first_name} ${user.last_name}`.trim(),
          eventType: "WELCOME",
          subject: tpl.subject,
          text: tpl.text,
          html: tpl.html,
          referenceEntityType: "USER",
          referenceEntityId: user.id
        });
        welcomeEmailSent = mailResult.sent;
      }
      await writeAuditLog(db, {
        userId: user.id,
        actorName: `${user.first_name} ${user.last_name}`,
        actorRole: user.role,
        targetUserId: user.id,
        action: "EMAIL_VERIFIED",
        entityType: "USER",
        entityId: user.id,
        details: "Email address verified via single-use verification link",
        ipAddress: getClientIp(req)
      });
      return res.status(200).json({
        success: true,
        welcomeEmailSent,
        message: "Email address verified successfully. You can now sign in."
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to verify email address." });
    }
  });
  app.post("/api/auth/email/resend", rateLimit(10, 6e4), async (req, res) => {
    try {
      const emailRaw = String(req.body?.email || "").trim().toLowerCase();
      if (!emailRaw || !isValidEmail(emailRaw)) {
        return res.status(400).json({ error: "Bad Request", message: "Please provide a valid email address." });
      }
      const cooldownKey = `email-resend:${emailRaw}`;
      const remaining = checkCooldownRemainingSec(cooldownKey);
      if (remaining > 0) {
        return res.status(429).json({
          error: "Too Many Requests",
          retryAfterSeconds: remaining,
          message: `Please wait ${remaining} seconds before requesting another verification email.`
        });
      }
      setCooldown(cooldownKey, RESEND_COOLDOWN_MS);
      const user = await db.queryOne("SELECT * FROM users WHERE LOWER(email) = ? AND deleted_at IS NULL", [emailRaw]);
      let dispatched = false;
      if (user && user.status === "ACTIVE" && user.is_active && !user.email_verified) {
        try {
          dispatched = await issueEmailVerificationForUser(req, user.id, user.email, user.first_name);
        } catch {
          return res.status(502).json({ error: "Bad Gateway", message: "Unable to deliver verification email right now." });
        }
        await writeAuditLog(db, {
          userId: user.id,
          actorName: `${user.first_name} ${user.last_name}`,
          actorRole: user.role,
          targetUserId: user.id,
          action: "EMAIL_VERIFICATION_RESENT",
          entityType: "USER",
          entityId: user.id,
          details: "Issued replacement email verification link",
          ipAddress: getClientIp(req)
        });
      }
      return res.status(200).json({
        success: true,
        emailDispatched: dispatched,
        retryAfterSeconds: 60,
        message: "If an active unverified account exists for that email address, a verification link has been sent."
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to resend verification email." });
    }
  });
  app.post("/api/auth/google", rateLimit(20, 6e4), async (req, res) => {
    try {
      const { credential, mode, termsAccepted, phoneNumber, countryCode } = req.body || {};
      if (!credential || typeof credential !== "string") {
        return res.status(400).json({ error: "Bad Request", message: "Google ID token credential is required." });
      }
      let identity;
      try {
        identity = await verifyIdTokenFn(credential);
      } catch (err) {
        if (err?.message === "GOOGLE_OAUTH_NOT_CONFIGURED") {
          return res.status(503).json({
            error: "Service Unavailable",
            message: "Google Sign-In is not configured on the server."
          });
        }
        return res.status(401).json({
          error: "Unauthorized",
          message: "Google sign-in verification failed. Please try again."
        });
      }
      const verifiedEmail = normalizeEmail(identity.email);
      if (!verifiedEmail || !identity.emailVerified) {
        return res.status(401).json({
          error: "Unauthorized",
          message: "A verified Google email address is required to sign in."
        });
      }
      const isDesignatedAdmin = isDesignatedAdminEmail(verifiedEmail);
      const existing = await db.queryOne(
        "SELECT * FROM users WHERE google_subject_id = ? OR LOWER(TRIM(email)) = ? ORDER BY deleted_at IS NULL DESC LIMIT 1",
        [identity.sub, verifiedEmail]
      );
      if (existing) {
        if (existing.deleted_at) {
          return res.status(403).json({
            error: "Forbidden",
            message: "Your account has been deactivated. Please contact your system administrator."
          });
        }
        if (existing.google_subject_id && existing.google_subject_id !== identity.sub) {
          return res.status(401).json({
            error: "Unauthorized",
            message: "This Google account does not match the account linked to this email address."
          });
        }
        if (mode === "register") {
          return res.status(409).json({
            error: "Conflict",
            message: "An account with this email already exists. Please use Sign In instead."
          });
        }
        if (existing.status === "SUSPENDED") {
          return res.status(403).json({
            error: "Forbidden",
            message: "Your account has been suspended. Please contact your system administrator."
          });
        }
        if (existing.status === "INACTIVE" || !existing.is_active) {
          return res.status(403).json({
            error: "Forbidden",
            message: "Your account has been deactivated. Please contact your system administrator."
          });
        }
        if (existing.status === "PENDING") {
          return res.status(403).json({
            error: "Forbidden",
            message: "Account setup is incomplete. Please complete your invitation setup link first."
          });
        }
        const now2 = (/* @__PURE__ */ new Date()).toISOString();
        const shouldPromoteToAdmin = isDesignatedAdmin && existing.role !== "ADMIN";
        if (shouldPromoteToAdmin) {
          await db.execute(
            `UPDATE users
             SET role = 'ADMIN',
                 token_version = token_version + 1,
                 google_subject_id = COALESCE(google_subject_id, ?),
                 email_verified = ?,
                 email_verified_at = COALESCE(email_verified_at, ?),
                 last_login_at = ?,
                 updated_at = ?
             WHERE id = ?`,
            [identity.sub, toDbBool(db, true), now2, now2, now2, existing.id]
          );
          const adminRoleRow = await db.queryOne("SELECT id FROM roles WHERE role_name = 'ADMIN'");
          if (adminRoleRow) {
            await db.execute(
              "INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
              [existing.id, adminRoleRow.id, now2]
            );
          }
          await writeAuditLog(db, {
            userId: existing.id,
            actorName: `${existing.first_name} ${existing.last_name}`,
            actorRole: "ADMIN",
            targetUserId: existing.id,
            action: "DESIGNATED_ADMIN_PROMOTED",
            entityType: "USER",
            entityId: existing.id,
            details: `Designated administrator role enforced after verified Google OAuth sign-in (previous role: ${existing.role})`,
            ipAddress: getClientIp(req)
          });
        } else {
          await db.execute(
            `UPDATE users
             SET google_subject_id = COALESCE(google_subject_id, ?),
                 email_verified = ?,
                 email_verified_at = COALESCE(email_verified_at, ?),
                 last_login_at = ?,
                 updated_at = ?
             WHERE id = ?`,
            [identity.sub, toDbBool(db, true), now2, now2, now2, existing.id]
          );
        }
        const updatedRow = await db.queryOne("SELECT * FROM users WHERE id = ?", [existing.id]);
        const user2 = await hydrateUser(db, updatedRow);
        const accessToken2 = issueAccessToken(user2);
        const rawRefresh2 = await createRefreshToken(db, user2.id, req);
        setRefreshCookie(req, res, rawRefresh2);
        await writeAuditLog(db, {
          userId: user2.id,
          actorName: `${user2.firstName} ${user2.lastName}`,
          actorRole: user2.role,
          targetUserId: user2.id,
          action: "LOGIN_SUCCESS",
          entityType: "USER",
          entityId: user2.id,
          details: "User authenticated via Google OAuth 2.0",
          ipAddress: getClientIp(req)
        });
        const forcePwChange = Boolean(updatedRow.password_hash) && user2.mustChangePassword;
        const redirectUrl = forcePwChange ? "/change-password" : ROLE_ROUTES[user2.role] || "/access-denied";
        return res.status(200).json({
          success: true,
          token: accessToken2,
          user: { ...user2, mustChangePassword: forcePwChange },
          role: user2.role,
          mustChangePassword: forcePwChange,
          redirectUrl,
          message: "Signed in with Google"
        });
      }
      if (mode === "register" && termsAccepted !== true) {
        return res.status(400).json({
          error: "Bad Request",
          message: "You must accept the Terms & Conditions and HIPAA Privacy Notice to register."
        });
      }
      let normalizedPhone = null;
      if (phoneNumber && String(phoneNumber).trim()) {
        normalizedPhone = normalizePhoneE164(String(phoneNumber), countryCode ? String(countryCode) : "+91");
        if (!normalizedPhone) {
          return res.status(400).json({
            error: "Bad Request",
            message: "Please provide a valid mobile number with country code."
          });
        }
        const existingPhone = await db.queryOne("SELECT id FROM users WHERE phone_number = ? AND deleted_at IS NULL", [normalizedPhone]);
        if (existingPhone) {
          return res.status(409).json({
            error: "Conflict",
            message: "An account with this mobile number is already registered."
          });
        }
      }
      const assignedRole = isDesignatedAdmin ? "ADMIN" : "PATIENT";
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const userId = crypto8.randomUUID();
      const mrn = isDesignatedAdmin ? null : `MRN-${crypto8.randomInt(1e4, 99999)}`;
      const usernamePrefix = isDesignatedAdmin ? "admin" : "pat";
      const username = `${usernamePrefix}_${identity.givenName.toLowerCase().replace(/[^a-z0-9]/g, "") || "user"}_${userId.slice(0, 6)}`;
      await db.execute(
        `INSERT INTO users (
          id, username, email, password_hash, first_name, last_name, role, status,
          organization, phone_number, mrn, email_verified, email_verified_at, phone_verified, phone_verified_at,
          google_subject_id, must_change_password, token_version, is_active, terms_accepted_at, last_login_at, created_at, updated_at
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, NULL, ?, 0, 1, 1, ?, ?, ?, ?)`,
        [
          userId,
          username,
          verifiedEmail,
          identity.givenName,
          identity.familyName,
          assignedRole,
          isDesignatedAdmin ? "AuthFlow Governance" : null,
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
      const roleRow = await db.queryOne("SELECT id FROM roles WHERE role_name = ?", [assignedRole]);
      if (roleRow) {
        await db.execute(
          "INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
          [userId, roleRow.id, now]
        );
      }
      const createdRow = await db.queryOne("SELECT * FROM users WHERE id = ?", [userId]);
      const user = await hydrateUser(db, createdRow);
      const accessToken = issueAccessToken(user);
      const rawRefresh = await createRefreshToken(db, user.id, req);
      setRefreshCookie(req, res, rawRefresh);
      await createNotificationRecord(db, {
        targetRole: assignedRole,
        targetUserId: user.id,
        title: `Welcome to AuthFlow AI, ${user.firstName}!`,
        message: "Your account is verified and active. Track prior authorizations, receive real-time workflow updates, and sign in with Google or Email OTP.",
        type: "SYSTEM_ALERT",
        category: "WELCOME",
        dedupeKey: `welcome:${user.id}`
      });
      const baseUrl = await getFrontendBaseUrl(req);
      const welcomeTpl = buildWelcomeEmailTemplate({
        name: `${user.firstName} ${user.lastName}`.trim(),
        role: assignedRole,
        appBaseUrl: baseUrl
      });
      const welcomeMail = await dispatchTrackedEmail(db, deliverEmail, {
        dedupeKey: `welcome:${user.id}`,
        userId: user.id,
        recipientEmail: verifiedEmail,
        recipientName: `${user.firstName} ${user.lastName}`.trim(),
        eventType: "WELCOME",
        subject: welcomeTpl.subject,
        text: welcomeTpl.text,
        html: welcomeTpl.html,
        referenceEntityType: "USER",
        referenceEntityId: user.id
      });
      await writeAuditLog(db, {
        userId: user.id,
        actorName: `${user.firstName} ${user.lastName}`,
        actorRole: assignedRole,
        targetUserId: user.id,
        action: isDesignatedAdmin ? "DESIGNATED_ADMIN_GOOGLE_REGISTERED" : "PATIENT_GOOGLE_REGISTERED",
        entityType: "USER",
        entityId: user.id,
        details: isDesignatedAdmin ? "Designated administrator account created via verified Google OAuth 2.0" : "Patient self-registered via Google OAuth 2.0",
        ipAddress: getClientIp(req)
      });
      return res.status(201).json({
        success: true,
        token: accessToken,
        user,
        role: user.role,
        isNewUser: true,
        welcomeEmailSent: welcomeMail.sent,
        mustChangePassword: false,
        redirectUrl: ROLE_ROUTES[user.role] || "/access-denied",
        message: isDesignatedAdmin ? "Administrator account verified with Google Sign-In." : "Patient account created with Google Sign-In."
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Google authentication failed. Please try again." });
    }
  });
  app.post("/api/auth/otp/send", rateLimit(12, 6e4), async (req, res) => {
    try {
      const channel = String(req.body?.channel || "EMAIL").trim().toUpperCase();
      const identifier = normalizeEmail(String(req.body?.identifier || ""));
      const maskedRecipient = identifier ? maskEmail(identifier) : "[empty]";
      console.info("[AuthFlow OTP] Request received", {
        channel,
        recipient: maskedRecipient,
        ip: getClientIp(req)
      });
      if (channel !== "EMAIL") {
        return res.status(400).json({ error: "Bad Request", message: "Only Email OTP authentication is supported." });
      }
      if (!isSmtpConfigured() && !options?.sendEmail) {
        console.warn("[AuthFlow OTP] SMTP not configured; rejecting OTP send", { recipient: maskedRecipient });
        return res.status(503).json({
          error: "Service Unavailable",
          code: "SMTP_NOT_CONFIGURED",
          message: "Email OTP delivery (SMTP) is not configured on the server."
        });
      }
      if (!identifier || !isValidEmail(identifier)) {
        return res.status(400).json({
          error: "Bad Request",
          code: "INVALID_EMAIL",
          message: "Please enter a valid email address."
        });
      }
      const cooldownKey = `otp-send:EMAIL:${identifier}`;
      const remaining = checkCooldownRemainingSec(cooldownKey);
      if (remaining > 0) {
        console.info("[AuthFlow OTP] Rate limited by resend cooldown", {
          recipient: maskedRecipient,
          retryAfterSeconds: remaining
        });
        return res.status(429).json({
          error: "Too Many Requests",
          code: "OTP_COOLDOWN_ACTIVE",
          retryAfterSeconds: remaining,
          message: `Please wait ${remaining} seconds before requesting a new verification code.`
        });
      }
      const user = await db.queryOne("SELECT * FROM users WHERE LOWER(TRIM(email)) = ? AND deleted_at IS NULL", [identifier]);
      if (!user) {
        console.info("[AuthFlow OTP] User lookup result: NOT_FOUND", { recipient: maskedRecipient });
        return res.status(404).json({
          success: false,
          error: "Not Found",
          code: "USER_NOT_FOUND",
          message: "No registered account was found for this email address. Please create an account first."
        });
      }
      console.info("[AuthFlow OTP] User lookup result: FOUND", {
        recipient: maskedRecipient,
        userId: user.id,
        role: user.role,
        status: user.status,
        isActive: Boolean(user.is_active),
        emailVerified: Boolean(user.email_verified)
      });
      if (user.status === "SUSPENDED") {
        await writeAuditLog(db, {
          targetUserId: user.id,
          action: "OTP_LOGIN_BLOCKED",
          entityType: "USER",
          entityId: user.id,
          details: "Blocked EMAIL OTP send (account suspended)",
          ipAddress: getClientIp(req)
        });
        return res.status(403).json({
          success: false,
          error: "Forbidden",
          code: "ACCOUNT_SUSPENDED",
          message: "This account is suspended and not eligible for OTP login. Please contact an administrator."
        });
      }
      if (user.status === "PENDING") {
        await writeAuditLog(db, {
          targetUserId: user.id,
          action: "OTP_LOGIN_BLOCKED",
          entityType: "USER",
          entityId: user.id,
          details: "Blocked EMAIL OTP send (account setup pending)",
          ipAddress: getClientIp(req)
        });
        return res.status(403).json({
          success: false,
          error: "Forbidden",
          code: "ACCOUNT_PENDING",
          message: "This account setup is not complete yet. Please accept your invitation link before using OTP login."
        });
      }
      if (user.status !== "ACTIVE" || !Boolean(user.is_active)) {
        await writeAuditLog(db, {
          targetUserId: user.id,
          action: "OTP_LOGIN_BLOCKED",
          entityType: "USER",
          entityId: user.id,
          details: `Blocked EMAIL OTP send (status=${user.status}, is_active=${Boolean(user.is_active)})`,
          ipAddress: getClientIp(req)
        });
        return res.status(403).json({
          success: false,
          error: "Forbidden",
          code: "ACCOUNT_INACTIVE",
          message: "This account is inactive and not eligible for OTP login. Please contact an administrator."
        });
      }
      if (!Boolean(user.email_verified)) {
        await writeAuditLog(db, {
          targetUserId: user.id,
          action: "OTP_LOGIN_BLOCKED",
          entityType: "USER",
          entityId: user.id,
          details: "Blocked EMAIL OTP send (email_verified=false)",
          ipAddress: getClientIp(req)
        });
        return res.status(403).json({
          success: false,
          error: "Forbidden",
          code: "EMAIL_NOT_VERIFIED",
          message: "Your email address is not verified yet. Please verify your email using the verification link before requesting an OTP."
        });
      }
      setCooldown(cooldownKey, RESEND_COOLDOWN_MS);
      const recipientEmail = normalizeEmail(user.email);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      await db.execute(
        `UPDATE otp_challenges
         SET invalidated_at = ?
         WHERE user_id = ? AND channel = 'EMAIL' AND purpose = 'LOGIN' AND used_at IS NULL AND invalidated_at IS NULL`,
        [nowIso, user.id]
      );
      const challengeId = crypto8.randomUUID();
      const otpCode = generateSixDigitOtp();
      const codeHash = hashOtpCode(OTP_HMAC_SECRET, challengeId, "EMAIL", recipientEmail, otpCode);
      const expiresAt = new Date(nowMs + OTP_TTL_MS).toISOString();
      const resendAt = new Date(nowMs + RESEND_COOLDOWN_MS).toISOString();
      await db.execute(
        `INSERT INTO otp_challenges (
          id, user_id, channel, purpose, target, code_hash, expires_at, attempts, max_attempts, resend_available_at, ip_address, created_at
        ) VALUES (?, ?, 'EMAIL', 'LOGIN', ?, ?, ?, 0, ?, ?, ?, ?)`,
        [challengeId, user.id, recipientEmail, codeHash, expiresAt, OTP_MAX_ATTEMPTS, resendAt, getClientIp(req), nowIso]
      );
      console.info("[AuthFlow OTP] OTP generated and stored", {
        challengeId,
        userId: user.id,
        role: user.role,
        recipient: maskedRecipient,
        expiresAt
      });
      const otpTpl = buildOtpEmailTemplate({
        code: otpCode,
        recipientName: user.first_name
      });
      const mailResult = await deliverEmail({
        to: recipientEmail,
        subject: otpTpl.subject,
        text: otpTpl.text,
        html: otpTpl.html
      });
      if (!mailResult.sent) {
        await db.execute("UPDATE otp_challenges SET invalidated_at = ? WHERE id = ?", [(/* @__PURE__ */ new Date()).toISOString(), challengeId]);
        clearCooldown(cooldownKey);
        console.error("[AuthFlow OTP] Email delivery failed", {
          challengeId,
          userId: user.id,
          role: user.role,
          recipient: maskedRecipient,
          smtpCode: mailResult.code || "SMTP_SEND_FAILED",
          responseCode: mailResult.responseCode,
          command: mailResult.command,
          message: mailResult.error || "SMTP delivery failed"
        });
        await writeAuditLog(db, {
          userId: user.id,
          actorName: `${user.first_name} ${user.last_name}`,
          actorRole: user.role,
          targetUserId: user.id,
          action: "OTP_LOGIN_DELIVERY_FAILED",
          entityType: "USER",
          entityId: user.id,
          details: `EMAIL OTP delivery failed (code=${mailResult.code || "SMTP_SEND_FAILED"})`,
          ipAddress: getClientIp(req)
        });
        return res.status(502).json({
          success: false,
          error: "Bad Gateway",
          code: "SMTP_DELIVERY_FAILED",
          message: "Unable to deliver your verification code via email right now. Please try again in a moment."
        });
      }
      console.info("[AuthFlow OTP] Email delivery succeeded", {
        challengeId,
        userId: user.id,
        role: user.role,
        recipient: maskedRecipient,
        messageId: mailResult.messageId || void 0
      });
      await writeAuditLog(db, {
        userId: user.id,
        actorName: `${user.first_name} ${user.last_name}`,
        actorRole: user.role,
        targetUserId: user.id,
        action: "OTP_LOGIN_SENT",
        entityType: "USER",
        entityId: user.id,
        details: "Issued 6-digit EMAIL OTP challenge",
        ipAddress: getClientIp(req)
      });
      return res.status(200).json({
        success: true,
        resendCooldownSeconds: 60,
        message: "A 6-digit verification code has been sent to your email address."
      });
    } catch (err) {
      const e = err;
      console.error("[AuthFlow OTP] Unexpected error during OTP send", {
        code: typeof e?.code === "string" ? e.code : "INTERNAL_ERROR",
        message: typeof e?.message === "string" ? e.message : "Unexpected failure"
      });
      return res.status(500).json({
        success: false,
        error: "Internal Server Error",
        message: "Unable to send OTP verification code."
      });
    }
  });
  app.post("/api/auth/otp/verify", rateLimit(20, 6e4), async (req, res) => {
    try {
      const channel = String(req.body?.channel || "EMAIL").trim().toUpperCase();
      const identifier = String(req.body?.identifier || "").trim().toLowerCase();
      const code = String(req.body?.code || "").trim();
      if (channel !== "EMAIL") {
        return res.status(400).json({ error: "Bad Request", message: "Only Email OTP authentication is supported." });
      }
      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: "Bad Request", message: "Please enter a valid 6-digit numeric OTP code." });
      }
      if (!identifier || !isValidEmail(identifier)) {
        return res.status(400).json({ error: "Bad Request", message: "Invalid email address." });
      }
      const challenge = await db.queryOne(
        `SELECT * FROM otp_challenges
         WHERE channel = 'EMAIL' AND purpose = 'LOGIN' AND LOWER(TRIM(target)) = ?
           AND used_at IS NULL AND invalidated_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
        [identifier]
      );
      if (!challenge) {
        return res.status(401).json({ error: "Unauthorized", message: "Invalid or expired verification code." });
      }
      if (new Date(challenge.expires_at).getTime() < Date.now()) {
        return res.status(401).json({ error: "Unauthorized", message: "Verification code has expired. Please request a new code." });
      }
      if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
        return res.status(429).json({
          error: "Too Many Requests",
          message: "Maximum verification attempts exceeded. Please request a new code."
        });
      }
      const candidateHash = hashOtpCode(OTP_HMAC_SECRET, challenge.id, "EMAIL", identifier, code);
      if (!verifyOtpHash(challenge.code_hash, candidateHash)) {
        const nextAttempts = Number(challenge.attempts) + 1;
        const locked = nextAttempts >= Number(challenge.max_attempts);
        await db.execute(
          "UPDATE otp_challenges SET attempts = ?, invalidated_at = ? WHERE id = ?",
          [nextAttempts, locked ? (/* @__PURE__ */ new Date()).toISOString() : null, challenge.id]
        );
        await writeAuditLog(db, {
          targetUserId: challenge.user_id,
          action: "OTP_LOGIN_FAILED",
          entityType: "USER",
          entityId: challenge.user_id,
          details: `Invalid EMAIL OTP attempt (${nextAttempts}/${challenge.max_attempts})`,
          ipAddress: getClientIp(req)
        });
        if (locked) {
          return res.status(429).json({
            error: "Too Many Requests",
            message: "Maximum verification attempts exceeded. Please request a new code."
          });
        }
        return res.status(401).json({ error: "Unauthorized", message: "Invalid verification code." });
      }
      const userRow = await db.queryOne("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL", [challenge.user_id]);
      if (!userRow) {
        return res.status(401).json({ error: "Unauthorized", message: "Account is no longer active." });
      }
      if (userRow.status === "SUSPENDED") {
        return res.status(403).json({ error: "Forbidden", message: "Your account has been suspended." });
      }
      if (userRow.status !== "ACTIVE" || !userRow.is_active) {
        return res.status(403).json({ error: "Forbidden", message: "Your account is not active." });
      }
      if (!userRow.email_verified) {
        return res.status(401).json({ error: "Unauthorized", message: "Email verification is incomplete." });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      await db.execute("UPDATE otp_challenges SET used_at = ? WHERE id = ?", [now, challenge.id]);
      await db.execute("UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?", [now, now, userRow.id]);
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
        action: "LOGIN_SUCCESS",
        entityType: "USER",
        entityId: user.id,
        details: "User authenticated via EMAIL OTP",
        ipAddress: getClientIp(req)
      });
      const redirectUrl = user.mustChangePassword ? "/change-password" : ROLE_ROUTES[user.role] || "/access-denied";
      return res.status(200).json({
        success: true,
        token: accessToken,
        user,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        redirectUrl,
        message: "OTP verified. Login successful."
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to verify OTP code." });
    }
  });
  app.post("/api/auth/login", rateLimit(20, 6e4), async (req, res) => {
    try {
      const { email, password } = req.body || {};
      if (!email || !password) {
        return res.status(400).json({ error: "Bad Request", message: "Email and password are required." });
      }
      const normalizedEmail = String(email).trim().toLowerCase();
      const row = await db.queryOne("SELECT * FROM users WHERE LOWER(email) = ?", [normalizedEmail]);
      if (!row || row.deleted_at) {
        return res.status(401).json({ error: "Unauthorized", message: "Invalid email or password." });
      }
      if (row.status === "SUSPENDED") {
        return res.status(403).json({
          error: "Forbidden",
          message: "Your account has been suspended. Please contact your system administrator."
        });
      }
      if (row.status === "INACTIVE" || !row.is_active) {
        return res.status(403).json({
          error: "Forbidden",
          message: "Your account has been deactivated. Please contact your system administrator."
        });
      }
      if (row.status === "PENDING" || !row.password_hash) {
        return res.status(403).json({
          error: "Forbidden",
          message: "Account setup is incomplete. Please use your password setup link to activate your account."
        });
      }
      const passwordMatches = await bcrypt.compare(String(password), row.password_hash);
      if (!passwordMatches) {
        await writeAuditLog(db, {
          targetUserId: row.id,
          action: "LOGIN_FAILED",
          entityType: "USER",
          entityId: row.id,
          details: "Invalid password attempt",
          ipAddress: getClientIp(req)
        });
        return res.status(401).json({ error: "Unauthorized", message: "Invalid email or password." });
      }
      if (!row.email_verified) {
        await writeAuditLog(db, {
          targetUserId: row.id,
          action: "LOGIN_BLOCKED_UNVERIFIED_EMAIL",
          entityType: "USER",
          entityId: row.id,
          details: "Login blocked until email verification is completed",
          ipAddress: getClientIp(req)
        });
        return res.status(401).json({
          error: "Unauthorized",
          code: "EMAIL_NOT_VERIFIED",
          message: "Please verify your email address before signing in."
        });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      await db.execute("UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?", [now, now, row.id]);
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
        action: "LOGIN_SUCCESS",
        entityType: "USER",
        entityId: user.id,
        details: "User authenticated via credentials",
        ipAddress: getClientIp(req)
      });
      const redirectUrl = user.mustChangePassword ? "/change-password" : ROLE_ROUTES[user.role] || "/access-denied";
      return res.status(200).json({
        success: true,
        token: accessToken,
        user,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        redirectUrl,
        message: "Login successful"
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Authentication service failed." });
    }
  });
  app.post("/api/auth/refresh", async (req, res) => {
    try {
      if (!verifySameOriginOrAllowlisted(req) || req.headers["x-requested-with"] !== "XMLHttpRequest") {
        return res.status(403).json({ error: "Forbidden", message: "Invalid refresh request origin." });
      }
      const cookies = parseCookies(req.headers.cookie);
      const rawRefresh = cookies[REFRESH_COOKIE_NAME];
      if (!rawRefresh) {
        return res.status(401).json({ error: "Unauthorized", message: "No active session." });
      }
      const tokenHash = sha256Hex(rawRefresh);
      const tokenRow = await db.queryOne("SELECT * FROM refresh_tokens WHERE token_hash = ?", [tokenHash]);
      if (!tokenRow || tokenRow.revoked_at || new Date(tokenRow.expires_at).getTime() < Date.now()) {
        clearRefreshCookie(req, res);
        return res.status(401).json({ error: "Unauthorized", message: "Session expired or revoked." });
      }
      const userRow = await db.queryOne("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL", [tokenRow.user_id]);
      if (!userRow || userRow.status !== "ACTIVE" || !userRow.is_active) {
        clearRefreshCookie(req, res);
        return res.status(403).json({ error: "Forbidden", message: "Account is not active." });
      }
      const nextRaw = await createRefreshToken(db, userRow.id, req);
      await db.execute(
        "UPDATE refresh_tokens SET revoked_at = ?, replaced_by_token_hash = ? WHERE id = ?",
        [(/* @__PURE__ */ new Date()).toISOString(), sha256Hex(nextRaw), tokenRow.id]
      );
      setRefreshCookie(req, res, nextRaw);
      const user = await hydrateUser(db, userRow);
      const accessToken = issueAccessToken(user);
      const redirectUrl = user.mustChangePassword ? "/change-password" : ROLE_ROUTES[user.role] || "/access-denied";
      return res.status(200).json({
        success: true,
        token: accessToken,
        user,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        redirectUrl
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to refresh session." });
    }
  });
  app.post("/api/auth/logout", async (req, res) => {
    try {
      if (!verifySameOriginOrAllowlisted(req)) {
        return res.status(403).json({ error: "Forbidden", message: "Invalid origin" });
      }
      const cookies = parseCookies(req.headers.cookie);
      const rawRefresh = cookies[REFRESH_COOKIE_NAME];
      let actorId = null;
      if (rawRefresh) {
        const tokenHash = sha256Hex(rawRefresh);
        const tokenRow = await db.queryOne("SELECT user_id FROM refresh_tokens WHERE token_hash = ?", [tokenHash]);
        if (tokenRow) {
          actorId = tokenRow.user_id;
          await db.execute("UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ?", [(/* @__PURE__ */ new Date()).toISOString(), tokenHash]);
        }
      }
      const authHeader = req.headers.authorization;
      const bearer = authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
      if (bearer) {
        try {
          const payload = jwt2.verify(bearer, JWT_SECRET);
          actorId = payload.sub;
        } catch {
        }
      }
      if (actorId) {
        const userRow = await db.queryOne("SELECT id, first_name, last_name, role, token_version FROM users WHERE id = ?", [actorId]);
        if (userRow) {
          await db.execute("UPDATE users SET token_version = token_version + 1 WHERE id = ?", [actorId]);
          await revokeAllUserRefreshTokens(db, actorId);
          await writeAuditLog(db, {
            userId: actorId,
            actorName: `${userRow.first_name} ${userRow.last_name}`,
            actorRole: userRow.role,
            targetUserId: actorId,
            action: "LOGOUT",
            entityType: "USER",
            entityId: actorId,
            details: "User logged out and all active sessions revoked",
            ipAddress: getClientIp(req)
          });
        }
      }
      clearRefreshCookie(req, res);
      return res.status(200).json({ success: true, message: "Logged out successfully" });
    } catch {
      clearRefreshCookie(req, res);
      return res.status(200).json({ success: true, message: "Logged out successfully" });
    }
  });
  app.post("/api/auth/forgot-password", rateLimit(10, 6e4), async (req, res) => {
    try {
      const { email } = req.body || {};
      if (!email || !isValidEmail(String(email).trim())) {
        return res.status(400).json({ error: "Bad Request", message: "Please provide a valid email address." });
      }
      const normalizedEmail = String(email).trim().toLowerCase();
      const user = await db.queryOne("SELECT * FROM users WHERE LOWER(email) = ? AND deleted_at IS NULL", [normalizedEmail]);
      if (user && user.status !== "SUSPENDED" && user.status !== "INACTIVE") {
        const rawToken = generateSecureToken();
        const now = /* @__PURE__ */ new Date();
        const expiresAt = new Date(now.getTime() + 15 * 60 * 1e3).toISOString();
        await db.execute(
          `INSERT INTO password_reset_tokens (id, user_id, token_hash, token_type, expires_at, created_at)
           VALUES (?, ?, ?, 'PASSWORD_RESET', ?, ?)`,
          [crypto8.randomUUID(), user.id, sha256Hex(rawToken), expiresAt, now.toISOString()]
        );
        if (isSmtpConfigured()) {
          const baseUrl = await getFrontendBaseUrl(req);
          const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
          try {
            await sendEmailMessage({
              to: user.email,
              subject: "AuthFlow AI Password Reset Request",
              text: `Hello ${user.first_name},

Use this single-use link to reset your AuthFlow AI password (valid for 15 minutes):
${resetUrl}

If you did not request a password reset, please ignore this email.`,
              html: `<p>Hello ${user.first_name},</p><p>Click the link below to reset your <strong>AuthFlow AI</strong> password (valid for 15 minutes):</p><p><a href="${resetUrl}" style="display:inline-block;padding:10px 18px;background:#0d9488;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Reset Password</a></p>`
            });
          } catch {
          }
        }
        await writeAuditLog(db, {
          userId: user.id,
          actorName: `${user.first_name} ${user.last_name}`,
          actorRole: user.role,
          targetUserId: user.id,
          action: "PASSWORD_RESET_REQUESTED",
          entityType: "USER",
          entityId: user.id,
          details: "Self-service password reset token issued (15 min expiry)",
          ipAddress: getClientIp(req)
        });
      }
      return res.status(200).json({
        success: true,
        message: "If an active account exists for that email address, password reset instructions have been issued."
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to process password reset request." });
    }
  });
  app.post("/api/auth/reset-password", rateLimit(10, 6e4), async (req, res) => {
    try {
      const { token, newPassword } = req.body || {};
      if (!token || !newPassword) {
        return res.status(400).json({ error: "Bad Request", message: "Reset token and new password are required." });
      }
      if (!isStrongPassword(String(newPassword))) {
        return res.status(400).json({
          error: "Bad Request",
          message: "Password must be at least 8 characters and include uppercase, lowercase, number, and special character."
        });
      }
      const tokenHash = sha256Hex(String(token).trim());
      const tokenRow = await db.queryOne("SELECT * FROM password_reset_tokens WHERE token_hash = ?", [tokenHash]);
      if (!tokenRow || tokenRow.used_at || new Date(tokenRow.expires_at).getTime() < Date.now()) {
        return res.status(400).json({ error: "Bad Request", message: "Invalid or expired password reset link." });
      }
      const user = await db.queryOne("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL", [tokenRow.user_id]);
      if (!user || user.status === "SUSPENDED" || user.status === "INACTIVE") {
        return res.status(403).json({ error: "Forbidden", message: "This account is not eligible for password reset." });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const nextHash = await bcrypt.hash(String(newPassword), 12);
      const nextStatus = user.status === "PENDING" ? "ACTIVE" : user.status;
      await db.execute(
        `UPDATE users
         SET password_hash = ?, must_change_password = 0, status = ?, is_active = 1,
             email_verified = ?, email_verified_at = COALESCE(email_verified_at, ?),
             token_version = token_version + 1, terms_accepted_at = COALESCE(terms_accepted_at, ?), updated_at = ?
         WHERE id = ?`,
        [nextHash, nextStatus, toDbBool(db, true), now, now, now, user.id]
      );
      await db.execute("UPDATE password_reset_tokens SET used_at = ? WHERE id = ?", [now, tokenRow.id]);
      await revokeAllUserRefreshTokens(db, user.id);
      await writeAuditLog(db, {
        userId: user.id,
        actorName: `${user.first_name} ${user.last_name}`,
        actorRole: user.role,
        targetUserId: user.id,
        action: "PASSWORD_RESET_COMPLETED",
        entityType: "USER",
        entityId: user.id,
        details: "Password updated via one-time token and all prior sessions revoked",
        ipAddress: getClientIp(req)
      });
      return res.status(200).json({
        success: true,
        message: "Password has been set successfully. Please login with your credentials."
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to reset password." });
    }
  });
  app.post("/api/auth/change-password", authenticateToken, async (req, res) => {
    try {
      const authUser = req.authUser;
      const { currentPassword, newPassword } = req.body || {};
      if (!isStrongPassword(String(newPassword || ""))) {
        return res.status(400).json({
          error: "Bad Request",
          message: "Password must be at least 8 characters and include uppercase, lowercase, number, and special character."
        });
      }
      const row = await db.queryOne("SELECT * FROM users WHERE id = ?", [authUser.id]);
      if (!row) {
        return res.status(404).json({ error: "Not Found", message: "User not found." });
      }
      if (!authUser.mustChangePassword) {
        const valid = currentPassword && row.password_hash ? await bcrypt.compare(String(currentPassword), row.password_hash) : false;
        if (!valid) {
          return res.status(400).json({ error: "Bad Request", message: "Current password is incorrect." });
        }
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const nextHash = await bcrypt.hash(String(newPassword), 12);
      await db.execute(
        "UPDATE users SET password_hash = ?, must_change_password = 0, token_version = token_version + 1, updated_at = ? WHERE id = ?",
        [nextHash, now, authUser.id]
      );
      await revokeAllUserRefreshTokens(db, authUser.id);
      const updatedRow = await db.queryOne("SELECT * FROM users WHERE id = ?", [authUser.id]);
      const updatedUser = await hydrateUser(db, updatedRow);
      const accessToken = issueAccessToken(updatedUser);
      const rawRefresh = await createRefreshToken(db, updatedUser.id, req);
      setRefreshCookie(req, res, rawRefresh);
      await createNotificationRecord(db, {
        targetRole: updatedUser.role,
        targetUserId: updatedUser.id,
        title: "Password Updated",
        message: "Your AuthFlow AI password was changed and prior active sessions were signed out.",
        type: "SYSTEM_ALERT",
        category: "SECURITY"
      });
      const baseUrl = await getFrontendBaseUrl(req);
      const secTpl = buildSecurityEventEmailTemplate({
        recipientName: updatedUser.firstName,
        eventTitle: "Your Password Was Changed",
        summary: "Your AuthFlow AI account password was updated and all previous sessions were signed out for security.",
        appBaseUrl: baseUrl
      });
      await deliverEmail({ to: updatedUser.email, ...secTpl });
      await writeAuditLog(db, {
        userId: updatedUser.id,
        actorName: `${updatedUser.firstName} ${updatedUser.lastName}`,
        actorRole: updatedUser.role,
        targetUserId: updatedUser.id,
        action: "PASSWORD_CHANGED",
        entityType: "USER",
        entityId: updatedUser.id,
        details: "User changed account password and rotated session",
        ipAddress: getClientIp(req)
      });
      return res.status(200).json({
        success: true,
        token: accessToken,
        user: updatedUser,
        role: updatedUser.role,
        mustChangePassword: false,
        redirectUrl: ROLE_ROUTES[updatedUser.role] || "/access-denied",
        message: "Password updated successfully."
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to update password." });
    }
  });
  app.get("/api/auth/me", authenticateToken, (req, res) => {
    return res.status(200).json(req.authUser);
  });
  app.get("/api/auth/verify-role/:requiredRole", authenticateToken, (req, res) => {
    const requiredRole = String(req.params.requiredRole || "").toUpperCase();
    const userRole = req.authUser.role;
    if (userRole === requiredRole || userRole === "ADMIN") {
      return res.status(200).json({ authorized: true, userRole, requiredRole });
    }
    return res.status(403).json({
      error: "Forbidden",
      message: `Access Denied: ${userRole} cannot access ${requiredRole} resources.`
    });
  });
  app.get("/api/admin/stats", authenticateToken, requireRole("ADMIN"), async (_req, res) => {
    const users = await db.queryAll(
      "SELECT role, status FROM users WHERE deleted_at IS NULL"
    );
    const roleCounts = {};
    let activeUsers = 0;
    let suspendedUsers = 0;
    let inactiveUsers = 0;
    let pendingUsers = 0;
    for (const u of users) {
      roleCounts[u.role] = (roleCounts[u.role] || 0) + 1;
      if (u.status === "ACTIVE") activeUsers++;
      else if (u.status === "SUSPENDED") suspendedUsers++;
      else if (u.status === "INACTIVE") inactiveUsers++;
      else if (u.status === "PENDING") pendingUsers++;
    }
    const recentActivity = await db.queryAll(
      "SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 10"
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
  app.get("/api/admin/users", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    const search = String(req.query.search || "").trim().toLowerCase();
    const roleFilter = String(req.query.role || "").trim().toUpperCase();
    const statusFilter = String(req.query.status || "").trim().toUpperCase();
    const sortByParam = String(req.query.sortBy || "createdAt");
    const sortDirParam = String(req.query.sortDir || "desc").toLowerCase() === "asc" ? "ASC" : "DESC";
    const page = Math.max(0, Number(req.query.page || 0));
    const size = Math.min(100, Math.max(1, Number(req.query.size || 20)));
    const sortColumnMap = {
      createdAt: "created_at",
      lastLoginAt: "last_login_at",
      firstName: "first_name",
      email: "email",
      role: "role",
      status: "status"
    };
    const sortCol = sortColumnMap[sortByParam] || "created_at";
    const whereClauses = ["deleted_at IS NULL"];
    const params = [];
    if (roleFilter && roleFilter !== "ALL") {
      whereClauses.push("UPPER(role) = ?");
      params.push(roleFilter);
    }
    if (statusFilter && statusFilter !== "ALL") {
      whereClauses.push("UPPER(status) = ?");
      params.push(statusFilter);
    }
    if (search) {
      whereClauses.push("(LOWER(email) LIKE ? OR LOWER(first_name) LIKE ? OR LOWER(last_name) LIKE ? OR LOWER(COALESCE(organization, '')) LIKE ?)");
      const pat = `%${search}%`;
      params.push(pat, pat, pat, pat);
    }
    const whereSql = whereClauses.join(" AND ");
    const countRow = await db.queryOne(`SELECT COUNT(*) AS cnt FROM users WHERE ${whereSql}`, params);
    const totalElements = countRow ? Number(countRow.cnt) : 0;
    const rows = await db.queryAll(
      `SELECT * FROM users WHERE ${whereSql} ORDER BY ${sortCol} ${sortDirParam} LIMIT ? OFFSET ?`,
      [...params, size, page * size]
    );
    const content = await Promise.all(rows.map((r) => hydrateUser(db, r)));
    return res.json({
      content,
      totalElements,
      totalPages: Math.max(1, Math.ceil(totalElements / size)),
      page,
      size
    });
  });
  app.get("/api/admin/users/:id", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    const row = await db.queryOne("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL", [req.params.id]);
    if (!row) {
      return res.status(404).json({ error: "Not Found", message: "User not found." });
    }
    return res.json(await hydrateUser(db, row));
  });
  app.post("/api/admin/users", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    try {
      const actor = req.authUser;
      const { firstName, lastName, email, phoneNumber, role, organization } = req.body || {};
      if (!firstName?.trim() || !lastName?.trim() || !email?.trim() || !phoneNumber?.trim() || !role?.trim()) {
        return res.status(400).json({ error: "Bad Request", message: "First name, last name, email, phone number, and role are required." });
      }
      const normalizedEmail = String(email).trim().toLowerCase();
      if (!isValidEmail(normalizedEmail)) {
        return res.status(400).json({ error: "Bad Request", message: "Please provide a valid email address." });
      }
      if (!isValidPhone(String(phoneNumber).trim())) {
        return res.status(400).json({ error: "Bad Request", message: "Please provide a valid phone number." });
      }
      const existing = await db.queryOne("SELECT id FROM users WHERE LOWER(email) = ?", [normalizedEmail]);
      if (existing) {
        return res.status(409).json({ error: "Conflict", message: "An account with this email already exists." });
      }
      const normalizedRole = String(role).trim().toUpperCase();
      const roleRow = await db.queryOne(
        "SELECT id, role_name FROM roles WHERE UPPER(role_name) = ?",
        [normalizedRole]
      );
      if (!roleRow) {
        return res.status(400).json({ error: "Bad Request", message: `Unknown role: ${normalizedRole}` });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const newUserId = crypto8.randomUUID();
      const username = `${normalizedEmail.split("@")[0].replace(/[^a-z0-9]/gi, "_")}_${newUserId.slice(0, 5)}`;
      const normalizedPhone = normalizePhoneE164(String(phoneNumber), "+91") || String(phoneNumber).trim();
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
        "INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING",
        [newUserId, roleRow.id, actor.id, now]
      );
      const rawSetupToken = generateSecureToken();
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1e3).toISOString();
      await db.execute(
        `INSERT INTO password_reset_tokens (id, user_id, token_hash, token_type, expires_at, created_by, created_at)
         VALUES (?, ?, ?, 'INVITE_SETUP', ?, ?, ?)`,
        [crypto8.randomUUID(), newUserId, sha256Hex(rawSetupToken), expiresAt, actor.id, now]
      );
      await writeAuditLog(db, {
        userId: actor.id,
        actorName: `${actor.firstName} ${actor.lastName}`,
        actorRole: actor.role,
        targetUserId: newUserId,
        action: "ADMIN_USER_CREATED",
        entityType: "USER",
        entityId: newUserId,
        details: `Provisioned ${roleRow.role_name} invitation for ${normalizedEmail}`,
        ipAddress: getClientIp(req)
      });
      const createdRow = await db.queryOne("SELECT * FROM users WHERE id = ?", [newUserId]);
      const baseUrl = await getFrontendBaseUrl(req);
      return res.status(201).json({
        user: await hydrateUser(db, createdRow),
        setupLink: `${baseUrl}/reset-password?token=${rawSetupToken}`
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to provision user account." });
    }
  });
  app.put("/api/admin/users/:id", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    const actor = req.authUser;
    const target = await db.queryOne("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL", [req.params.id]);
    if (!target) {
      return res.status(404).json({ error: "Not Found", message: "User not found." });
    }
    const { firstName, lastName, phoneNumber, organization } = req.body || {};
    if (!firstName?.trim() || !lastName?.trim() || !phoneNumber?.trim()) {
      return res.status(400).json({ error: "Bad Request", message: "First name, last name, and phone number are required." });
    }
    const normalizedPhone = normalizePhoneE164(String(phoneNumber), "+91") || String(phoneNumber).trim();
    const now = (/* @__PURE__ */ new Date()).toISOString();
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
      action: "ADMIN_USER_UPDATED",
      entityType: "USER",
      entityId: target.id,
      details: "Updated user profile details",
      ipAddress: getClientIp(req)
    });
    const updated = await db.queryOne("SELECT * FROM users WHERE id = ?", [target.id]);
    return res.json(await hydrateUser(db, updated));
  });
  app.patch("/api/admin/users/:id/role", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    const actor = req.authUser;
    const targetId = req.params.id;
    if (targetId === actor.id) {
      return res.status(403).json({ error: "Forbidden", message: "Administrators cannot modify their own role." });
    }
    const target = await db.queryOne("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL", [targetId]);
    if (!target) {
      return res.status(404).json({ error: "Not Found", message: "User not found." });
    }
    const nextRole = String(req.body?.role || "").trim().toUpperCase();
    const roleRow = await db.queryOne("SELECT id, role_name FROM roles WHERE UPPER(role_name) = ?", [nextRole]);
    if (!roleRow) {
      return res.status(400).json({ error: "Bad Request", message: `Invalid role: ${nextRole}` });
    }
    if (isPrimaryAdminEmail(target.email) && roleRow.role_name !== "ADMIN") {
      return res.status(409).json({
        error: "Conflict",
        message: "The primary administrator account cannot be demoted."
      });
    }
    if (target.role === "ADMIN" && roleRow.role_name !== "ADMIN" && target.status === "ACTIVE") {
      const activeAdmins = await db.queryOne(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND deleted_at IS NULL"
      );
      if (!activeAdmins || Number(activeAdmins.cnt) <= 1) {
        return res.status(409).json({ error: "Conflict", message: "Cannot demote the last active administrator." });
      }
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await db.execute("UPDATE users SET role = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?", [roleRow.role_name, now, target.id]);
    await db.execute("DELETE FROM user_roles WHERE user_id = ?", [target.id]);
    await db.execute("INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)", [target.id, roleRow.id, actor.id, now]);
    await revokeAllUserRefreshTokens(db, target.id);
    await createNotificationRecord(db, {
      targetRole: roleRow.role_name,
      targetUserId: target.id,
      title: "Account Role Updated",
      message: `Your account role was updated from ${target.role} to ${roleRow.role_name} by an administrator.`,
      type: "SYSTEM_ALERT",
      category: "SECURITY"
    });
    const baseUrlRole = await getFrontendBaseUrl(req);
    const roleEmailTpl = buildSecurityEventEmailTemplate({
      recipientName: target.first_name,
      eventTitle: "Your Account Role Was Updated",
      summary: `An administrator updated your AuthFlow AI role from ${target.role} to ${roleRow.role_name}. Please sign in again to refresh your permissions.`,
      appBaseUrl: baseUrlRole
    });
    await deliverEmail({ to: target.email, ...roleEmailTpl });
    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      targetUserId: target.id,
      action: "USER_ROLE_CHANGED",
      entityType: "USER",
      entityId: target.id,
      details: `Role changed from ${target.role} to ${roleRow.role_name}`,
      ipAddress: getClientIp(req)
    });
    const updated = await db.queryOne("SELECT * FROM users WHERE id = ?", [target.id]);
    return res.json(await hydrateUser(db, updated));
  });
  app.patch("/api/admin/users/:id/status", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    const actor = req.authUser;
    const targetId = req.params.id;
    const nextStatus = String(req.body?.status || "").trim().toUpperCase();
    const reason = req.body?.reason ? String(req.body.reason).trim() : null;
    if (!["ACTIVE", "INACTIVE", "SUSPENDED", "PENDING"].includes(nextStatus)) {
      return res.status(400).json({ error: "Bad Request", message: "Invalid account status." });
    }
    if (targetId === actor.id && nextStatus !== "ACTIVE") {
      return res.status(403).json({ error: "Forbidden", message: "Administrators cannot suspend or deactivate their own account." });
    }
    const target = await db.queryOne("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL", [targetId]);
    if (!target) {
      return res.status(404).json({ error: "Not Found", message: "User not found." });
    }
    if (isPrimaryAdminEmail(target.email) && nextStatus !== "ACTIVE") {
      return res.status(409).json({
        error: "Conflict",
        message: "The primary administrator account cannot be suspended or deactivated."
      });
    }
    if (target.role === "ADMIN" && target.status === "ACTIVE" && nextStatus !== "ACTIVE") {
      const activeAdmins = await db.queryOne(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND deleted_at IS NULL"
      );
      if (!activeAdmins || Number(activeAdmins.cnt) <= 1) {
        return res.status(409).json({ error: "Conflict", message: "Cannot disable the last active administrator." });
      }
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const isActiveInt = nextStatus === "ACTIVE" ? 1 : 0;
    const bumpVersion = nextStatus === "SUSPENDED" || nextStatus === "INACTIVE" ? 1 : 0;
    await db.execute(
      `UPDATE users SET status = ?, is_active = ?, token_version = token_version + ?, updated_at = ? WHERE id = ?`,
      [nextStatus, isActiveInt, bumpVersion, now, target.id]
    );
    if (bumpVersion) {
      await revokeAllUserRefreshTokens(db, target.id);
    }
    await createNotificationRecord(db, {
      targetRole: target.role,
      targetUserId: target.id,
      title: "Account Status Updated",
      message: `Your account status changed from ${target.status} to ${nextStatus}.${reason ? ` Reason: ${reason}` : ""}`,
      type: "SYSTEM_ALERT",
      category: "SECURITY"
    });
    const baseUrlStatus = await getFrontendBaseUrl(req);
    const statusEmailTpl = buildSecurityEventEmailTemplate({
      recipientName: target.first_name,
      eventTitle: "Your Account Status Was Updated",
      summary: `Your AuthFlow AI account status changed from ${target.status} to ${nextStatus}.${reason ? ` Reason: ${reason}` : ""}`,
      appBaseUrl: baseUrlStatus
    });
    await deliverEmail({ to: target.email, ...statusEmailTpl });
    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      targetUserId: target.id,
      action: "USER_STATUS_CHANGED",
      entityType: "USER",
      entityId: target.id,
      details: `Account status changed from ${target.status} to ${nextStatus}`,
      reason,
      ipAddress: getClientIp(req)
    });
    const updated = await db.queryOne("SELECT * FROM users WHERE id = ?", [target.id]);
    return res.json(await hydrateUser(db, updated));
  });
  app.post("/api/admin/users/:id/reset-password", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    const actor = req.authUser;
    const target = await db.queryOne("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL", [req.params.id]);
    if (!target) {
      return res.status(404).json({ error: "Not Found", message: "User not found." });
    }
    const forceChange = req.body?.forceChangeOnLogin !== false;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await db.execute(
      "UPDATE users SET must_change_password = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?",
      [forceChange ? 1 : 0, now, target.id]
    );
    await revokeAllUserRefreshTokens(db, target.id);
    const rawToken = generateSecureToken();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1e3).toISOString();
    await db.execute(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, token_type, expires_at, created_by, created_at)
       VALUES (?, ?, ?, 'ADMIN_RESET', ?, ?, ?)`,
      [crypto8.randomUUID(), target.id, sha256Hex(rawToken), expiresAt, actor.id, now]
    );
    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      targetUserId: target.id,
      action: "ADMIN_PASSWORD_RESET_INITIATED",
      entityType: "USER",
      entityId: target.id,
      details: `Admin initiated password reset (forceChangeOnLogin=${forceChange}) and revoked active sessions`,
      ipAddress: getClientIp(req)
    });
    const baseUrl = await getFrontendBaseUrl(req);
    return res.json({
      success: true,
      resetLink: `${baseUrl}/reset-password?token=${rawToken}`,
      message: "One-time password reset link generated and all active sessions revoked."
    });
  });
  app.delete("/api/admin/users/:id", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    const actor = req.authUser;
    const targetId = req.params.id;
    if (targetId === actor.id) {
      return res.status(403).json({ error: "Forbidden", message: "Administrators cannot deactivate their own account." });
    }
    const target = await db.queryOne("SELECT * FROM users WHERE id = ? AND deleted_at IS NULL", [targetId]);
    if (!target) {
      return res.status(404).json({ error: "Not Found", message: "User not found." });
    }
    if (isPrimaryAdminEmail(target.email)) {
      return res.status(409).json({
        error: "Conflict",
        message: "The primary administrator account cannot be deactivated or deleted."
      });
    }
    if (target.role === "ADMIN" && target.status === "ACTIVE") {
      const activeAdmins = await db.queryOne(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND deleted_at IS NULL"
      );
      if (!activeAdmins || Number(activeAdmins.cnt) <= 1) {
        return res.status(409).json({ error: "Conflict", message: "Cannot deactivate the last active administrator." });
      }
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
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
      action: "USER_SOFT_DELETED",
      entityType: "USER",
      entityId: target.id,
      details: "User account soft-deleted and sessions revoked",
      ipAddress: getClientIp(req)
    });
    return res.json({ success: true, message: "User deactivated safely." });
  });
  app.get("/api/admin/roles", authenticateToken, requireRole("ADMIN"), async (_req, res) => {
    const roles = await db.queryAll("SELECT * FROM roles ORDER BY is_system DESC, role_name ASC");
    const result = [];
    for (const r of roles) {
      const perms = await db.queryAll(
        `SELECT p.permission_name FROM permissions p
         JOIN role_permissions rp ON rp.permission_id = p.id
         WHERE rp.role_id = ? ORDER BY p.permission_name ASC`,
        [r.id]
      );
      const countRow = await db.queryOne(
        "SELECT COUNT(*) AS cnt FROM users WHERE UPPER(role) = UPPER(?) AND deleted_at IS NULL",
        [r.role_name]
      );
      result.push({
        id: r.id,
        roleName: r.role_name,
        description: r.description,
        isSystem: Boolean(r.is_system),
        permissions: perms.map((p) => p.permission_name),
        userCount: countRow ? Number(countRow.cnt) : 0
      });
    }
    return res.json(result);
  });
  app.post("/api/admin/roles", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    const actor = req.authUser;
    const { roleName, description, permissions } = req.body || {};
    if (!roleName?.trim()) {
      return res.status(400).json({ error: "Bad Request", message: "Role name is required." });
    }
    const normalized = String(roleName).trim().toUpperCase().replace(/\s+/g, "_");
    const existing = await db.queryOne("SELECT id FROM roles WHERE UPPER(role_name) = ?", [normalized]);
    if (existing) {
      return res.status(409).json({ error: "Conflict", message: "Role already exists." });
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const roleId = crypto8.randomUUID();
    await db.execute(
      "INSERT INTO roles (id, role_name, description, is_system, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)",
      [roleId, normalized, description || "", now, now]
    );
    if (Array.isArray(permissions)) {
      for (const permName of permissions) {
        const perm = await db.queryOne("SELECT id FROM permissions WHERE permission_name = ?", [permName]);
        if (perm) {
          await db.execute("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?) ON CONFLICT DO NOTHING", [roleId, perm.id]);
        }
      }
    }
    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      action: "ROLE_CREATED",
      entityType: "ROLE",
      entityId: roleId,
      details: `Created custom role ${normalized}`,
      ipAddress: getClientIp(req)
    });
    return res.status(201).json({
      id: roleId,
      roleName: normalized,
      description: description || "",
      isSystem: false,
      permissions: Array.isArray(permissions) ? permissions : [],
      userCount: 0
    });
  });
  app.put("/api/admin/roles/:id/permissions", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    const actor = req.authUser;
    const role = await db.queryOne("SELECT * FROM roles WHERE id = ?", [req.params.id]);
    if (!role) {
      return res.status(404).json({ error: "Not Found", message: "Role not found." });
    }
    const permissions = Array.isArray(req.body?.permissions) ? req.body.permissions : [];
    if (role.role_name === "ADMIN") {
      for (const corePerm of CORE_ADMIN_PERMISSIONS) {
        if (!permissions.includes(corePerm)) {
          return res.status(409).json({
            error: "Conflict",
            message: `Core administrative permission '${corePerm}' cannot be removed from ADMIN.`
          });
        }
      }
    }
    await db.execute("DELETE FROM role_permissions WHERE role_id = ?", [role.id]);
    for (const permName of permissions) {
      const perm = await db.queryOne("SELECT id FROM permissions WHERE permission_name = ?", [permName]);
      if (perm) {
        await db.execute("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?) ON CONFLICT DO NOTHING", [role.id, perm.id]);
      }
    }
    await db.execute("UPDATE roles SET updated_at = ? WHERE id = ?", [(/* @__PURE__ */ new Date()).toISOString(), role.id]);
    await writeAuditLog(db, {
      userId: actor.id,
      actorName: `${actor.firstName} ${actor.lastName}`,
      actorRole: actor.role,
      action: "ROLE_PERMISSIONS_UPDATED",
      entityType: "ROLE",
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
  app.get("/api/admin/permissions", authenticateToken, requireRole("ADMIN"), async (_req, res) => {
    const rows = await db.queryAll("SELECT * FROM permissions ORDER BY module ASC, permission_name ASC");
    return res.json(
      rows.map((r) => ({
        id: r.id,
        permissionName: r.permission_name,
        module: r.module,
        description: r.description
      }))
    );
  });
  app.get("/api/admin/audit-logs", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    const search = String(req.query.search || "").trim().toLowerCase();
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));
    const rows = search ? await db.queryAll(
      `SELECT * FROM audit_logs
           WHERE LOWER(action) LIKE ? OR LOWER(COALESCE(details, '')) LIKE ? OR LOWER(COALESCE(actor_name, '')) LIKE ?
           ORDER BY timestamp DESC LIMIT ?`,
      [`%${search}%`, `%${search}%`, `%${search}%`, limit]
    ) : await db.queryAll("SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT ?", [limit]);
    return res.json(
      rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        userName: r.actor_name || "System",
        role: r.actor_role || "SYSTEM",
        targetUserId: r.target_user_id,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id || "SYS",
        summary: r.details || r.reason || r.action,
        reason: r.reason,
        ipAddress: r.ip_address || "127.0.0.1",
        timestamp: r.timestamp
      }))
    );
  });
  app.get("/api/admin/settings", authenticateToken, requireRole("ADMIN"), async (_req, res) => {
    const rows = await db.queryAll("SELECT setting_key, value_json FROM system_settings");
    const map = {};
    for (const r of rows) {
      map[r.setting_key] = JSON.parse(r.value_json);
    }
    return res.json(map);
  });
  app.put("/api/admin/settings", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    const actor = req.authUser;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const allowedKeys = ["queueRules", "slaRules", "securityPolicy"];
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
      action: "SYSTEM_SETTINGS_UPDATED",
      entityType: "SETTINGS",
      details: "Updated platform queue, SLA, or security configuration",
      ipAddress: getClientIp(req)
    });
    return res.json({ success: true, message: "Settings updated." });
  });
  app.get("/api/notifications", authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      const rows = await db.queryAll(
        `SELECT * FROM notifications
         WHERE target_user_id = ?
            OR (target_user_id IS NULL AND (target_role = ? OR target_role = 'ALL'))
         ORDER BY created_at DESC
         LIMIT 100`,
        [user.id, user.role]
      );
      const readRows = await db.queryAll(
        "SELECT notification_id, read_at FROM notification_reads WHERE user_id = ?",
        [user.id]
      );
      const broadcastReadMap = new Map(readRows.map((r) => [r.notification_id, r.read_at]));
      const items = rows.map((r) => {
        const isPersonal = Boolean(r.target_user_id);
        const isRead = isPersonal ? Boolean(r.is_read) : broadcastReadMap.has(r.id);
        const readAt = isPersonal ? r.read_at : broadcastReadMap.get(r.id) || null;
        return {
          id: r.id,
          userId: r.target_user_id || void 0,
          targetRole: r.target_role,
          title: r.title,
          message: r.message,
          type: r.type,
          category: r.category || "SYSTEM",
          referencePaNumber: r.reference_pa_number || void 0,
          isRead,
          readAt,
          createdAt: r.created_at
        };
      });
      const unreadCount = items.filter((i) => !i.isRead).length;
      return res.json({ items, unreadCount });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to load notifications." });
    }
  });
  app.patch("/api/notifications/:id/read", authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      const notifId = String(req.params.id || "").trim();
      const notif = await db.queryOne("SELECT id, target_role, target_user_id FROM notifications WHERE id = ?", [notifId]);
      if (!notif) {
        return res.status(404).json({ error: "Not Found", message: "Notification not found." });
      }
      const isRecipient = notif.target_user_id === user.id || !notif.target_user_id && (notif.target_role === user.role || notif.target_role === "ALL");
      if (!isRecipient) {
        return res.status(403).json({ error: "Forbidden", message: "You cannot access another user\u2019s notification." });
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      if (notif.target_user_id) {
        await db.execute(
          "UPDATE notifications SET is_read = ?, read_at = COALESCE(read_at, ?) WHERE id = ? AND target_user_id = ?",
          [toDbBool(db, true), now, notif.id, user.id]
        );
      } else {
        await db.execute(
          "INSERT INTO notification_reads (notification_id, user_id, read_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
          [notif.id, user.id, now]
        );
      }
      return res.json({ success: true, id: notif.id, isRead: true, readAt: now });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to update notification." });
    }
  });
  app.post("/api/notifications/read-all", authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      await db.execute(
        "UPDATE notifications SET is_read = ?, read_at = COALESCE(read_at, ?) WHERE target_user_id = ? AND is_read = ?",
        [toDbBool(db, true), now, user.id, toDbBool(db, false)]
      );
      const broadcasts = await db.queryAll(
        "SELECT id FROM notifications WHERE target_user_id IS NULL AND (target_role = ? OR target_role = 'ALL')",
        [user.role]
      );
      for (const b of broadcasts) {
        await db.execute(
          "INSERT INTO notification_reads (notification_id, user_id, read_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
          [b.id, user.id, now]
        );
      }
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to mark notifications as read." });
    }
  });
  app.post("/api/notifications/welcome-seen", authenticateToken, async (req, res) => {
    try {
      const user = req.authUser;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      await db.execute(
        "UPDATE users SET welcome_shown_at = COALESCE(welcome_shown_at, ?), updated_at = ? WHERE id = ?",
        [now, now, user.id]
      );
      return res.json({ success: true, welcomeShownAt: now });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to update welcome preference." });
    }
  });
  app.post("/api/admin/announcements", authenticateToken, requireRole("ADMIN"), async (req, res) => {
    try {
      const actor = req.authUser;
      const title = String(req.body?.title || "").trim();
      const message = String(req.body?.message || "").trim();
      const targetRole = String(req.body?.targetRole || "ALL").trim().toUpperCase();
      const sendEmail = Boolean(req.body?.sendEmail);
      const allowedRoles = /* @__PURE__ */ new Set(["ALL", "PATIENT", "DOCTOR", "HOSPITAL_STAFF", "INSURANCE_REVIEWER", "ADMIN"]);
      if (!title || title.length > 140) {
        return res.status(400).json({ error: "Bad Request", message: "Announcement title is required (max 140 characters)." });
      }
      if (!message || message.length > 1e3) {
        return res.status(400).json({ error: "Bad Request", message: "Announcement message is required (max 1000 characters)." });
      }
      if (!allowedRoles.has(targetRole)) {
        return res.status(400).json({ error: "Bad Request", message: "Invalid announcement audience." });
      }
      const notifId = crypto8.randomUUID();
      const now = (/* @__PURE__ */ new Date()).toISOString();
      await db.execute(
        `INSERT INTO notifications (
          id, target_role, target_user_id, title, message, type, category, reference_pa_number, dedupe_key, is_read, created_at
        ) VALUES (?, ?, NULL, ?, ?, 'SYSTEM_ALERT', 'ANNOUNCEMENT', NULL, NULL, ?, ?)`,
        [notifId, targetRole, title, message, toDbBool(db, false), now]
      );
      let emailSentCount = 0;
      let emailFailedCount = 0;
      if (sendEmail) {
        const recipients = targetRole === "ALL" ? await db.queryAll(
          "SELECT email, first_name FROM users WHERE status = 'ACTIVE' AND is_active = ? AND email_verified = ? AND deleted_at IS NULL",
          [toDbBool(db, true), toDbBool(db, true)]
        ) : await db.queryAll(
          "SELECT email, first_name FROM users WHERE role = ? AND status = 'ACTIVE' AND is_active = ? AND email_verified = ? AND deleted_at IS NULL",
          [targetRole, toDbBool(db, true), toDbBool(db, true)]
        );
        const baseUrl = await getFrontendBaseUrl(req);
        for (const recipient of recipients) {
          const tpl = buildAnnouncementEmailTemplate({
            recipientName: recipient.first_name,
            title,
            message,
            appBaseUrl: baseUrl
          });
          const result = await deliverEmail({ to: recipient.email, ...tpl });
          if (result.sent) emailSentCount++;
          else emailFailedCount++;
        }
      }
      await writeAuditLog(db, {
        userId: actor.id,
        actorName: `${actor.firstName} ${actor.lastName}`,
        actorRole: actor.role,
        action: "ADMIN_ANNOUNCEMENT_PUBLISHED",
        entityType: "NOTIFICATION",
        entityId: notifId,
        details: `Published announcement "${title}" to ${targetRole}`,
        ipAddress: getClientIp(req)
      });
      return res.status(201).json({
        success: true,
        id: notifId,
        targetRole,
        emailSentCount,
        emailFailedCount
      });
    } catch {
      return res.status(500).json({ error: "Internal Server Error", message: "Unable to publish announcement." });
    }
  });
  app.get("/api/settings/queue-sla", authenticateToken, async (_req, res) => {
    const rows = await db.queryAll(
      "SELECT setting_key, value_json FROM system_settings WHERE setting_key IN ('queueRules', 'slaRules')"
    );
    const result = {};
    for (const r of rows) {
      result[r.setting_key] = JSON.parse(r.value_json);
    }
    return res.json(result);
  });
  app.get("/api/authorizations", authenticateToken, async (req, res) => {
    const user = req.authUser;
    const rows = await db.queryAll("SELECT id, patient_email, patient_user_id, data_json FROM authorizations ORDER BY priority_score DESC, updated_at DESC");
    const parsed = rows.filter((r) => {
      if (user.role === "PATIENT") {
        const d = JSON.parse(r.data_json);
        return r.patient_user_id === user.id || r.patient_email && r.patient_email.toLowerCase() === user.email.toLowerCase() || user.mrn && d.patientMrn === user.mrn || d.patientName?.toLowerCase() === `${user.firstName} ${user.lastName}`.toLowerCase();
      }
      return true;
    }).map((r) => JSON.parse(r.data_json));
    return res.json(parsed);
  });
  app.get("/api/authorizations/:id", authenticateToken, async (req, res) => {
    const user = req.authUser;
    const row = await db.queryOne(
      "SELECT patient_email, patient_user_id, data_json FROM authorizations WHERE id = ?",
      [req.params.id]
    );
    if (!row) {
      return res.status(404).json({ error: "Not Found", message: "Authorization request not found." });
    }
    const data = JSON.parse(row.data_json);
    if (user.role === "PATIENT") {
      const owns = row.patient_user_id === user.id || row.patient_email && row.patient_email.toLowerCase() === user.email.toLowerCase() || user.mrn && data.patientMrn === user.mrn;
      if (!owns) {
        return res.status(403).json({ error: "Forbidden", message: "Patients can only view their own authorization requests." });
      }
    }
    return res.json(data);
  });
  app.post("/api/authorizations", authenticateToken, requireRole("DOCTOR", "HOSPITAL_STAFF", "ADMIN"), async (req, res) => {
    const user = req.authUser;
    const payload = req.body || {};
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const id = payload.id || `pa-${Date.now()}`;
    const paNumber = payload.paNumber || `PA-${Math.floor(10011 + Math.random() * 89900)}`;
    const record = {
      ...payload,
      id,
      paNumber,
      doctorId: user.id,
      doctorName: payload.doctorName || `${user.firstName} ${user.lastName}`,
      requestedDate: payload.requestedDate || now,
      status: payload.status || "SUBMITTED"
    };
    let patientEmail = payload.patientEmail ? normalizeEmail(String(payload.patientEmail)) : null;
    let patientUserId = payload.patientUserId ? String(payload.patientUserId).trim() : payload.patientId ? String(payload.patientId).trim() : null;
    if (patientUserId) {
      const matchedPatient = await db.queryOne(
        "SELECT id, email FROM users WHERE id = ? AND deleted_at IS NULL",
        [patientUserId]
      );
      if (matchedPatient) {
        patientUserId = matchedPatient.id;
        if (!patientEmail) patientEmail = matchedPatient.email;
      } else {
        patientUserId = null;
      }
    } else if (patientEmail) {
      const matchedPatient = await db.queryOne(
        "SELECT id, email FROM users WHERE LOWER(TRIM(email)) = ? AND deleted_at IS NULL",
        [patientEmail]
      );
      if (matchedPatient) {
        patientUserId = matchedPatient.id;
      }
    }
    await db.execute(
      `INSERT INTO authorizations (
        id, pa_number, patient_email, patient_user_id, doctor_user_id, status, urgency, priority, priority_score, data_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        paNumber,
        patientEmail,
        patientUserId,
        user.id,
        record.status,
        record.urgency || "ROUTINE",
        record.priority || "MEDIUM",
        Number(record.priorityScore || 50),
        JSON.stringify(record),
        now,
        now
      ]
    );
    await createNotificationRecord(db, {
      targetRole: "HOSPITAL_STAFF",
      targetUserId: null,
      title: "Authorization Request Submitted",
      message: `New request ${paNumber} submitted for ${record.patientName || "Patient"} (${record.procedureName || "procedure"}).`,
      type: "STATUS_UPDATE",
      category: "AUTH_SUBMITTED",
      referencePaNumber: paNumber,
      dedupeKey: `auth:${id}:SUBMITTED:HOSPITAL_STAFF`
    });
    await createNotificationRecord(db, {
      targetRole: "INSURANCE_REVIEWER",
      targetUserId: null,
      title: "New Authorization in Queue",
      message: `Prior authorization ${paNumber} is ready for intake and clinical review.`,
      type: "STATUS_UPDATE",
      category: "AUTH_SUBMITTED",
      referencePaNumber: paNumber,
      dedupeKey: `auth:${id}:SUBMITTED:INSURANCE_REVIEWER`
    });
    if (patientUserId) {
      await createNotificationRecord(db, {
        targetRole: "PATIENT",
        targetUserId: patientUserId,
        title: "Authorization Request Submitted",
        message: `Your prior authorization request ${paNumber} has been submitted for review.`,
        type: "STATUS_UPDATE",
        category: "AUTH_SUBMITTED",
        referencePaNumber: paNumber,
        dedupeKey: `auth:${id}:SUBMITTED:PATIENT:${patientUserId}`
      });
    }
    const baseUrl = await getFrontendBaseUrl(req);
    const submitEmailTarget = patientEmail || user.email;
    const submitRecipientName = patientEmail ? record.patientName || "Patient" : user.firstName;
    if (submitEmailTarget) {
      const tpl = buildAuthorizationEventEmailTemplate({
        eventType: "SUBMITTED",
        recipientName: submitRecipientName,
        paNumber,
        procedureName: record.procedureName,
        patientName: record.patientName,
        appBaseUrl: baseUrl
      });
      await deliverEmail({ to: submitEmailTarget, ...tpl });
    }
    await writeAuditLog(db, {
      userId: user.id,
      actorName: `${user.firstName} ${user.lastName}`,
      actorRole: user.role,
      action: "CREATE_AUTHORIZATION",
      entityType: "AUTHORIZATION",
      entityId: paNumber,
      details: `Created prior authorization ${paNumber} for ${record.patientName || "Patient"}`,
      ipAddress: getClientIp(req)
    });
    return res.status(201).json(record);
  });
  app.put("/api/authorizations/:id", authenticateToken, async (req, res) => {
    const user = req.authUser;
    const existing = await db.queryOne(
      "SELECT patient_email, patient_user_id, doctor_user_id, data_json FROM authorizations WHERE id = ?",
      [req.params.id]
    );
    if (!existing) {
      return res.status(404).json({ error: "Not Found", message: "Authorization not found." });
    }
    const prev = JSON.parse(existing.data_json);
    if (user.role === "PATIENT") {
      const owns = existing.patient_user_id === user.id || existing.patient_email && existing.patient_email.toLowerCase() === user.email.toLowerCase() || user.mrn && prev.patientMrn === user.mrn;
      if (!owns) {
        return res.status(403).json({ error: "Forbidden", message: "Access denied." });
      }
    }
    const updated = { ...prev, ...req.body, id: prev.id, paNumber: prev.paNumber };
    if ((updated.status === "APPROVED" || updated.status === "DENIED") && prev.status !== updated.status && !["INSURANCE_REVIEWER", "ADMIN"].includes(user.role)) {
      return res.status(403).json({ error: "Forbidden", message: "Only Insurance Reviewers or Administrators can adjudicate requests." });
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await db.execute(
      `UPDATE authorizations SET status = ?, urgency = ?, priority = ?, priority_score = ?, data_json = ?, updated_at = ? WHERE id = ?`,
      [
        updated.status,
        updated.urgency || "ROUTINE",
        updated.priority || "NORMAL",
        Number(updated.priorityScore || 0),
        JSON.stringify(updated),
        now,
        req.params.id
      ]
    );
    if (prev.status !== updated.status) {
      const paNumber = updated.paNumber;
      const reason = updated.decisionReason || updated.additionalInfoRequested || void 0;
      const baseUrl = await getFrontendBaseUrl(req);
      const resolvePatientRecipient = async () => {
        const candidateId = existing.patient_user_id || updated.patientUserId || updated.patientId;
        if (candidateId) {
          const pRow = await db.queryOne(
            "SELECT id, email, first_name FROM users WHERE id = ? AND deleted_at IS NULL",
            [String(candidateId).trim()]
          );
          if (pRow) return pRow;
        }
        const candidateEmail = existing.patient_email || updated.patientEmail;
        if (candidateEmail) {
          const pRow = await db.queryOne(
            "SELECT id, email, first_name FROM users WHERE LOWER(TRIM(email)) = ? AND deleted_at IS NULL",
            [normalizeEmail(String(candidateEmail))]
          );
          if (pRow) return pRow;
        }
        return null;
      };
      const resolveDoctorRecipient = async () => {
        const docId = existing.doctor_user_id || updated.doctorId;
        if (!docId) return null;
        return db.queryOne(
          "SELECT id, email, first_name FROM users WHERE id = ? AND deleted_at IS NULL",
          [docId]
        );
      };
      const eventMeta = {
        SUBMITTED: {
          title: "Authorization Request Submitted",
          message: `Request ${paNumber} has been submitted for clinical review.`,
          type: "STATUS_UPDATE",
          category: "AUTH_SUBMITTED",
          emailEvent: "SUBMITTED",
          notifyRoles: ["HOSPITAL_STAFF", "INSURANCE_REVIEWER"]
        },
        APPROVED: {
          title: "Authorization Approved",
          message: `Prior authorization ${paNumber} has been approved.${reason ? ` Note: ${reason}` : ""}`,
          type: "STATUS_UPDATE",
          category: "AUTH_APPROVED",
          emailEvent: "APPROVED"
        },
        DENIED: {
          title: "Authorization Request Denied",
          message: `Prior authorization ${paNumber} was denied.${reason ? ` Reason: ${reason}` : ""}`,
          type: "ACTION_REQUIRED",
          category: "AUTH_DENIED",
          emailEvent: "DENIED"
        },
        ADDITIONAL_INFORMATION_REQUIRED: {
          title: "Additional Information Required",
          message: `Reviewer requested supplemental documentation for ${paNumber}.${reason ? ` Details: ${reason}` : ""}`,
          type: "ACTION_REQUIRED",
          category: "INFO_REQUIRED",
          emailEvent: "ADDITIONAL_INFORMATION_REQUIRED"
        },
        READY_FOR_REVIEW: {
          title: "Ready for Clinical Review",
          message: `Case ${paNumber} completed intake verification and is ready for reviewer adjudication.`,
          type: "STATUS_UPDATE",
          category: "WORKFLOW",
          notifyRoles: ["INSURANCE_REVIEWER"]
        },
        RESUBMITTED: {
          title: "Authorization Resubmitted",
          message: `Case ${paNumber} was resubmitted with supplemental documentation.`,
          type: "ACTION_REQUIRED",
          category: "WORKFLOW",
          notifyRoles: ["INSURANCE_REVIEWER"]
        },
        SCHEDULED: {
          title: "Procedure Scheduled",
          message: `Procedure for authorization ${paNumber} has been scheduled${updated.appointmentDate ? ` for ${new Date(updated.appointmentDate).toLocaleDateString()}` : ""}.`,
          type: "STATUS_UPDATE",
          category: "WORKFLOW"
        },
        APPEALED: {
          title: "Denial Appealed",
          message: `A formal appeal was submitted for prior authorization ${paNumber}.`,
          type: "ACTION_REQUIRED",
          category: "WORKFLOW",
          notifyRoles: ["INSURANCE_REVIEWER"]
        }
      };
      const meta = eventMeta[updated.status];
      if (meta) {
        const patient = await resolvePatientRecipient();
        const doctor = await resolveDoctorRecipient();
        const emailed = /* @__PURE__ */ new Set();
        if (patient) {
          await createNotificationRecord(db, {
            targetRole: "PATIENT",
            targetUserId: patient.id,
            title: meta.title,
            message: meta.message,
            type: meta.type,
            category: meta.category,
            referencePaNumber: paNumber,
            dedupeKey: `auth:${prev.id}:${updated.status}:u:${patient.id}`
          });
          if (meta.emailEvent && patient.email) {
            emailed.add(patient.email.toLowerCase());
            const tpl = buildAuthorizationEventEmailTemplate({
              eventType: meta.emailEvent,
              recipientName: patient.first_name,
              paNumber,
              procedureName: updated.procedureName,
              patientName: updated.patientName,
              reason,
              appBaseUrl: baseUrl
            });
            await dispatchTrackedEmail(db, deliverEmail, {
              dedupeKey: `auth:${prev.id}:${updated.status}:email:p:${patient.id}`,
              userId: patient.id,
              recipientEmail: patient.email,
              recipientName: patient.first_name,
              eventType: "AUTHORIZATION_STATUS_UPDATE",
              subject: tpl.subject,
              text: tpl.text,
              html: tpl.html,
              referenceEntityType: "AUTHORIZATION",
              referenceEntityId: paNumber
            });
          }
        } else if (existing.patient_email && meta.emailEvent) {
          emailed.add(existing.patient_email.toLowerCase());
          const tpl = buildAuthorizationEventEmailTemplate({
            eventType: meta.emailEvent,
            recipientName: updated.patientName || "Patient",
            paNumber,
            procedureName: updated.procedureName,
            patientName: updated.patientName,
            reason,
            appBaseUrl: baseUrl
          });
          await dispatchTrackedEmail(db, deliverEmail, {
            dedupeKey: `auth:${prev.id}:${updated.status}:email:pe:${existing.patient_email.toLowerCase()}`,
            recipientEmail: existing.patient_email,
            recipientName: updated.patientName || "Patient",
            eventType: "AUTHORIZATION_STATUS_UPDATE",
            subject: tpl.subject,
            text: tpl.text,
            html: tpl.html,
            referenceEntityType: "AUTHORIZATION",
            referenceEntityId: paNumber
          });
        }
        if (doctor) {
          await createNotificationRecord(db, {
            targetRole: "DOCTOR",
            targetUserId: doctor.id,
            title: meta.title,
            message: meta.message,
            type: meta.type,
            category: meta.category,
            referencePaNumber: paNumber,
            dedupeKey: `auth:${prev.id}:${updated.status}:u:${doctor.id}`
          });
          if (meta.emailEvent && doctor.email && !emailed.has(doctor.email.toLowerCase())) {
            const tpl = buildAuthorizationEventEmailTemplate({
              eventType: meta.emailEvent,
              recipientName: doctor.first_name,
              paNumber,
              procedureName: updated.procedureName,
              patientName: updated.patientName,
              reason,
              appBaseUrl: baseUrl
            });
            await dispatchTrackedEmail(db, deliverEmail, {
              dedupeKey: `auth:${prev.id}:${updated.status}:email:d:${doctor.id}`,
              userId: doctor.id,
              recipientEmail: doctor.email,
              recipientName: doctor.first_name,
              eventType: "AUTHORIZATION_STATUS_UPDATE",
              subject: tpl.subject,
              text: tpl.text,
              html: tpl.html,
              referenceEntityType: "AUTHORIZATION",
              referenceEntityId: paNumber
            });
          }
        }
        if (meta.notifyRoles) {
          for (const targetRole of meta.notifyRoles) {
            await createNotificationRecord(db, {
              targetRole,
              targetUserId: null,
              title: meta.title,
              message: meta.message,
              type: meta.type,
              category: meta.category,
              referencePaNumber: paNumber,
              dedupeKey: `auth:${prev.id}:${updated.status}:r:${targetRole}`
            });
          }
        }
      }
      const googleToken = typeof req.headers["x-google-access-token"] === "string" ? req.headers["x-google-access-token"].trim() : "";
      if (googleToken) {
        void tryAutoSyncSheetsIfEnabled(db, googleToken);
      }
    }
    return res.json(updated);
  });
  registerWorkspaceRoutes(app, {
    db,
    jwtSecret: JWT_SECRET,
    authenticateToken,
    requireRole,
    hydrateUser,
    writeAuditLog,
    getClientIp,
    parseCookies,
    refreshCookieName: REFRESH_COOKIE_NAME,
    sha256Hex,
    deliverEmail,
    createNotificationRecord,
    getFrontendBaseUrl
  });
  registerEnhancementRoutes(app, {
    db,
    authenticateToken,
    optionalAuthenticate,
    requireRole,
    writeAuditLog,
    createNotificationRecord,
    getFrontendBaseUrl,
    getClientIp,
    deliverEmail
  });
  app.get("/api/admin/schema", authenticateToken, requireRole("ADMIN"), async (_req, res) => {
    try {
      const snapshot = await inspectDatabaseSchema(db);
      return res.json(snapshot);
    } catch (error) {
      console.error("Database schema inspection failed:", error);
      return res.status(500).json({
        error: "Internal Server Error",
        message: "Unable to inspect live database schema."
      });
    }
  });
  app.get("/api/health", (_req, res) => {
    return res.status(200).json({ status: "ok" });
  });
  if (!options?.skipVite) {
    const isDev = process.env.NODE_ENV !== "production";
    if (isDev) {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa"
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path3.join(__dirname, "dist");
      const indexHtml = path3.join(distDir, "index.html");
      if (fs3.existsSync(indexHtml)) {
        app.use(express2.static(distDir));
        app.get("*", (req, res) => {
          if (req.path.startsWith("/api/")) {
            return res.status(404).json({ error: "Not Found", message: "API route not found." });
          }
          return res.sendFile(indexHtml);
        });
      } else {
        app.get("/", (_req, res) => {
          return res.status(200).json({ status: "ok", service: "AuthFlow AI API" });
        });
        app.all("/api/*", (_req, res) => {
          return res.status(404).json({ error: "Not Found", message: "API route not found." });
        });
      }
    }
  }
  return { app, db };
}
async function startServer() {
  const { app, db } = await createApp();
  const host = "0.0.0.0";
  app.listen(PORT, host, () => {
    console.log(`AuthFlow AI server running on http://${host}:${PORT} (${db.kind} persistence)`);
    if (isSmtpConfigured()) {
      void verifySmtpConnection();
    } else {
      console.warn("[AuthFlow SMTP] Startup status: NOT_CONFIGURED (SMTP_HOST, SMTP_USER, or SMTP_PASS missing)");
    }
  });
}
if (process.env.AUTHFLOW_DISABLE_AUTOSTART !== "1") {
  startServer().catch((err) => {
    console.error("Failed to start AuthFlow AI server:", err);
    process.exit(1);
  });
}
export {
  createApp
};
