import type { DbAdapter } from './db.ts';

export type SchemaDomain =
  | 'Identity & RBAC'
  | 'Auth & Security'
  | 'Clinical Core'
  | 'Governance';

export interface SchemaColumnInfo {
  name: string;
  type: string;
  notNull: boolean;
  defaultValue: string | null;
  primaryKeyOrder: number;
  isPrimaryKey: boolean;
  isUnique: boolean;
  isForeignKey: boolean;
  references?: { table: string; column: string };
  note: string;
}

export interface SchemaIndexInfo {
  name: string;
  unique: boolean;
  columns: string[];
  partial: boolean;
  sql: string | null;
}

export interface SchemaForeignKeyDeclared {
  fromColumn: string;
  toTable: string;
  toColumn: string;
  onUpdate: string;
  onDelete: string;
}

export interface SchemaTableInfo {
  name: string;
  domain: SchemaDomain;
  summary: string;
  rowCount: number;
  ddl: string;
  primaryKeys: string[];
  columns: SchemaColumnInfo[];
  indexes: SchemaIndexInfo[];
  declaredForeignKeys: SchemaForeignKeyDeclared[];
}

export interface SchemaRelationshipInfo {
  id: string;
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  cardinality: '1:N' | 'N:1' | 'M:N' | '1:1';
  label: string;
  enforcement: 'SQL_FK' | 'APP_ENFORCED';
  usage: string;
}

export interface DatabaseSchemaSnapshot {
  engine: 'sqlite' | 'postgres';
  databaseLabel: string;
  foreignKeysPragmaEnabled: boolean | null;
  journalMode: string | null;
  declaredSqlForeignKeyCount: number;
  generatedAt: string;
  tables: SchemaTableInfo[];
  relationships: SchemaRelationshipInfo[];
}

const SAFE_IDENT_RE = /^[a-z_][a-z0-9_]*$/i;

const TABLE_METADATA: Record<string, { domain: SchemaDomain; summary: string }> = {
  users: {
    domain: 'Identity & RBAC',
    summary: 'Core user accounts across Patient, Doctor, Hospital Staff, Insurance Reviewer, and Admin roles with status, verification, and Google OAuth identity.'
  },
  roles: {
    domain: 'Identity & RBAC',
    summary: 'Role definitions (5 seeded system roles plus optional admin-created custom roles).'
  },
  permissions: {
    domain: 'Identity & RBAC',
    summary: 'Granular RBAC capability catalog grouped by functional module (21 seeded permissions).'
  },
  role_permissions: {
    domain: 'Identity & RBAC',
    summary: 'Join table implementing the M:N mapping between roles and permissions via a composite primary key.'
  },
  user_roles: {
    domain: 'Identity & RBAC',
    summary: 'Join table linking users to assigned roles with audit metadata (assigned_by, assigned_at).'
  },
  refresh_tokens: {
    domain: 'Auth & Security',
    summary: 'Rotating HttpOnly refresh-token sessions stored strictly as SHA-256 hashes with revocation and rotation tracking.'
  },
  password_reset_tokens: {
    domain: 'Auth & Security',
    summary: 'Single-use password reset and admin-invite tokens stored as SHA-256 hashes with expiration timestamps.'
  },
  email_verification_tokens: {
    domain: 'Auth & Security',
    summary: 'Single-use email verification links (30-min TTL) stored as SHA-256 hashes for newly registered patients.'
  },
  otp_challenges: {
    domain: 'Auth & Security',
    summary: '6-digit Email OTP login challenges hashed with HMAC-SHA256, enforcing max attempts, expiry, and resend cooldown.'
  },
  authorizations: {
    domain: 'Clinical Core',
    summary: 'Prior authorization requests combining indexed relational filter columns with full clinical document/AI JSON payloads.'
  },
  notifications: {
    domain: 'Clinical Core',
    summary: 'Role-targeted and user-targeted workflow notifications referencing prior authorization numbers.'
  },
  audit_logs: {
    domain: 'Governance',
    summary: 'Append-only security and clinical compliance audit trail recording actor, target, action, entity, reason, and IP.'
  },
  system_settings: {
    domain: 'Governance',
    summary: 'Key-value JSON configuration store for smart queue weights, SLA thresholds, security policies, and migration markers.'
  },
  user_profiles: {
    domain: 'Identity & RBAC',
    summary: 'Extended personal and role-specific profile details (patient emergency contact, doctor credentials, hospital contact, admin profile).'
  },
  user_documents: {
    domain: 'Clinical Core',
    summary: 'Metadata for uploaded medical PDFs linked to users and prior authorizations (Drive file ID or private local key, hash, scan status).'
  },
  google_integrations: {
    domain: 'Governance',
    summary: 'Non-secret Google Drive folder and Google Sheets tracker metadata, auto-sync toggle, and last sync status.'
  },
  document_audit_logs: {
    domain: 'Governance',
    summary: 'Immutable audit trail for document upload, preview, download, and deletion events.'
  },
  user_preferences: {
    domain: 'Identity & RBAC',
    summary: 'Per-user UI theme preference (light/dark/system) and email notification toggles.'
  },
  document_requests: {
    domain: 'Clinical Core',
    summary: 'Additional document requests issued by doctors, reviewers, staff, or admins linked to prior authorizations.'
  },
  email_notification_logs: {
    domain: 'Governance',
    summary: 'Persistent transactional email queue & delivery audit log with idempotency keys and retry tracking.'
  },
  support_tickets: {
    domain: 'Governance',
    summary: 'User-submitted Contact Support inquiries with unique ticket references, statuses, and rate-limited intake.'
  },
  user_avatars: {
    domain: 'Identity & RBAC',
    summary: 'Persistent base64-encoded user profile picture storage (PNG/JPEG/WebP, max 2 MB, SHA-256 verified).'
  }
};

const COLUMN_NOTES: Record<string, Record<string, string>> = {
  users: {
    id: 'UUID primary key generated via crypto.randomUUID()',
    username: 'Unique handle generated on signup or admin invite',
    email: 'Unique email (also indexed case-insensitively via idx_users_email_lower)',
    password_hash: 'bcrypt hash (cost 12); NULL for Google-only accounts',
    role: 'Primary active role (PATIENT, DOCTOR, HOSPITAL_STAFF, INSURANCE_REVIEWER, ADMIN)',
    status: 'ACTIVE | INACTIVE | SUSPENDED | PENDING',
    mrn: 'Medical Record Number generated for patients (e.g. MRN-88401)',
    must_change_password: 'Forces redirect to /change-password on next login (1/0)',
    token_version: 'Incremented on logout-all/suspension to invalidate active JWTs immediately',
    is_active: 'Boolean active flag synced with status (1/0)',
    deleted_at: 'Soft-delete timestamp; preserves audit and clinical history',
    email_verified: 'Migrated column: 1 once email link or Google OAuth verified',
    phone_verified: 'Migrated column: tracks phone verification state',
    google_subject_id: 'Google OAuth sub claim; partial unique index excludes NULLs',
    avatar_url: 'Optional profile picture URL from OAuth or profile update'
  },
  roles: {
    id: 'UUID primary key',
    role_name: 'Unique uppercase role identifier (e.g. ADMIN)',
    is_system: '1 for seeded core roles that cannot be deleted'
  },
  permissions: {
    id: 'UUID primary key',
    permission_name: 'Unique capability key (e.g. AUTH_REQUEST_ADJUDICATE)',
    module: 'Functional grouping shown in the Admin Permissions Matrix'
  },
  role_permissions: {
    role_id: 'Part 1 of composite PK; points to roles.id',
    permission_id: 'Part 2 of composite PK; points to permissions.id'
  },
  user_roles: {
    user_id: 'Part 1 of composite PK; points to users.id',
    role_id: 'Part 2 of composite PK; points to roles.id',
    assigned_by: 'Admin users.id who granted the role (nullable for self-signup)'
  },
  refresh_tokens: {
    user_id: 'Owner account (users.id)',
    token_hash: 'SHA-256 hex digest of raw HttpOnly refresh cookie token',
    revoked_at: 'Timestamp when rotated out or explicitly logged out',
    replaced_by_token_hash: 'Chain pointer to successor token hash on rotation'
  },
  password_reset_tokens: {
    user_id: 'Target account (users.id)',
    token_hash: 'SHA-256 hex digest of single-use reset/invite token',
    token_type: 'PASSWORD_RESET or ACCOUNT_INVITE',
    used_at: 'Prevents replay once consumed',
    created_by: 'Admin users.id if issued via admin reset/invite'
  },
  email_verification_tokens: {
    user_id: 'Target account (users.id)',
    token_hash: 'SHA-256 hex digest of 30-min verification token',
    used_at: 'Marks token consumed after verification'
  },
  otp_challenges: {
    user_id: 'Target account (users.id)',
    channel: 'EMAIL (only email OTP active)',
    purpose: 'LOGIN challenge purpose',
    target: 'Normalized lowercase email recipient',
    code_hash: 'HMAC-SHA256 digest binding challengeId, channel, target, and OTP code',
    attempts: 'Failed verification counter',
    max_attempts: 'Lockout limit (5 attempts)',
    resend_available_at: '60s cooldown timestamp',
    invalidated_at: 'Set when superseded by a newer code or locked out'
  },
  authorizations: {
    id: 'Case identifier (e.g. pa-10001)',
    pa_number: 'Unique human-readable prior authorization code (e.g. PA-10001)',
    patient_email: 'Optional email link for patient portal scoping',
    patient_user_id: 'Patient identifier linked to portal user',
    doctor_user_id: 'Submitting physician users.id',
    priority_score: 'Computed smart queue score (0–100)',
    data_json: 'Full serialized PriorAuthorization payload (documents, AI summary, statusHistory)'
  },
  notifications: {
    target_role: 'Role audience (e.g. INSURANCE_REVIEWER)',
    target_user_id: 'Optional direct recipient users.id',
    reference_pa_number: 'Logical link to authorizations.pa_number',
    is_read: 'Read acknowledgement flag (0/1)'
  },
  audit_logs: {
    user_id: 'Actor users.id (nullable for blocked anonymous attempts)',
    target_user_id: 'Affected users.id for account governance actions',
    action: 'Event code (e.g. LOGIN_SUCCESS, CREATE_AUTHORIZATION)',
    entity_type: 'Resource category (USER, AUTHORIZATION, ROLE, SETTING)',
    entity_id: 'ID or PA number of the affected record'
  },
  system_settings: {
    setting_key: 'Unique config key (queueRules, slaRules, securityPolicy, migration markers)',
    value_json: 'Serialized configuration JSON object',
    updated_by: 'Admin users.id who last saved the setting'
  },
  user_profiles: {
    user_id: '1:1 link to users.id',
    license_number: 'Clinician license/NPI metadata (Doctors only)',
    pending_email_change: 'Stores requested email pending verification; never auto-switches email'
  },
  user_documents: {
    owner_user_id: 'Document owner users.id',
    authorization_id: 'Optional link to authorizations.id',
    storage_provider: 'GOOGLE_DRIVE or LOCAL_PRIVATE',
    drive_file_id: 'Private Google Drive file ID (no public links created)',
    local_storage_key: 'Random UUID filename inside private .data/uploads/documents/'
  },
  google_integrations: {
    provider: 'GOOGLE_DRIVE or GOOGLE_SHEETS',
    scope_key: 'User ID for Drive or GLOBAL for Admin Sheets tracker',
    spreadsheet_id: 'ID of AuthFlow AI Prior Authorization Tracker spreadsheet'
  },
  document_audit_logs: {
    document_id: 'Affected user_documents.id',
    actor_user_id: 'Authenticated user performing UPLOAD/VIEW/DOWNLOAD/DELETE'
  }
};

const LOGICAL_RELATIONSHIPS: Array<Omit<SchemaRelationshipInfo, 'enforcement'>> = [
  {
    id: 'rel-user-roles-user',
    fromTable: 'user_roles',
    fromColumn: 'user_id',
    toTable: 'users',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'has role assignment',
    usage: 'resolveUserPermissions() joins user_roles to compute effective RBAC capabilities.'
  },
  {
    id: 'rel-user-roles-role',
    fromTable: 'user_roles',
    fromColumn: 'role_id',
    toTable: 'roles',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'references role',
    usage: 'Assigns users to core or custom roles (M:N between users and roles).'
  },
  {
    id: 'rel-role-perms-role',
    fromTable: 'role_permissions',
    fromColumn: 'role_id',
    toTable: 'roles',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'grants to role',
    usage: 'Links each role to its authorized module permissions.'
  },
  {
    id: 'rel-role-perms-perm',
    fromTable: 'role_permissions',
    fromColumn: 'permission_id',
    toTable: 'permissions',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'grants permission',
    usage: 'Completes the M:N RBAC matrix queried by /api/admin/roles and middleware.'
  },
  {
    id: 'rel-refresh-user',
    fromTable: 'refresh_tokens',
    fromColumn: 'user_id',
    toTable: 'users',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'session token for',
    usage: 'Tracks rotatable HttpOnly sessions and revokes all sessions on logout/suspend.'
  },
  {
    id: 'rel-pw-reset-user',
    fromTable: 'password_reset_tokens',
    fromColumn: 'user_id',
    toTable: 'users',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'reset token for',
    usage: 'Single-use password reset and staff account invitation links.'
  },
  {
    id: 'rel-email-verify-user',
    fromTable: 'email_verification_tokens',
    fromColumn: 'user_id',
    toTable: 'users',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'verifies email of',
    usage: 'Marks users.email_verified = 1 upon clicking the emailed link.'
  },
  {
    id: 'rel-otp-user',
    fromTable: 'otp_challenges',
    fromColumn: 'user_id',
    toTable: 'users',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'OTP challenge for',
    usage: 'Stores active HMAC-hashed 6-digit Email OTP login codes.'
  },
  {
    id: 'rel-auth-patient',
    fromTable: 'authorizations',
    fromColumn: 'patient_user_id',
    toTable: 'users',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'requested for patient',
    usage: 'Enforces patient-only ownership checks on GET/PUT /api/authorizations.'
  },
  {
    id: 'rel-auth-doctor',
    fromTable: 'authorizations',
    fromColumn: 'doctor_user_id',
    toTable: 'users',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'submitted by doctor',
    usage: 'Recorded as req.authUser.id when creating a new prior authorization.'
  },
  {
    id: 'rel-notif-user',
    fromTable: 'notifications',
    fromColumn: 'target_user_id',
    toTable: 'users',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'notifies user',
    usage: 'Optional user-scoped delivery alongside role-level notifications.'
  },
  {
    id: 'rel-notif-pa',
    fromTable: 'notifications',
    fromColumn: 'reference_pa_number',
    toTable: 'authorizations',
    toColumn: 'pa_number',
    cardinality: 'N:1',
    label: 'references PA',
    usage: 'Deep-links workflow notifications to the corresponding prior authorization.'
  },
  {
    id: 'rel-audit-actor',
    fromTable: 'audit_logs',
    fromColumn: 'user_id',
    toTable: 'users',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'performed by',
    usage: 'Attributes every security or clinical mutation to the authenticated actor.'
  },
  {
    id: 'rel-audit-target',
    fromTable: 'audit_logs',
    fromColumn: 'target_user_id',
    toTable: 'users',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'targets user',
    usage: 'Tracks role changes, suspensions, and password resets against the target account.'
  },
  {
    id: 'rel-settings-user',
    fromTable: 'system_settings',
    fromColumn: 'updated_by',
    toTable: 'users',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'updated by admin',
    usage: 'Stores which administrator last saved queue, SLA, or security policies.'
  },
  {
    id: 'rel-profile-user',
    fromTable: 'user_profiles',
    fromColumn: 'user_id',
    toTable: 'users',
    toColumn: 'id',
    cardinality: '1:1',
    label: 'extends profile of',
    usage: 'Stores role-specific personal, clinical, hospital, and admin details.'
  },
  {
    id: 'rel-docs-owner',
    fromTable: 'user_documents',
    fromColumn: 'owner_user_id',
    toTable: 'users',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'owned by user',
    usage: 'Enforces strict ownership/RBAC checks on preview, download, and deletion.'
  },
  {
    id: 'rel-docs-auth',
    fromTable: 'user_documents',
    fromColumn: 'authorization_id',
    toTable: 'authorizations',
    toColumn: 'id',
    cardinality: 'N:1',
    label: 'supports authorization',
    usage: 'Associates medical PDF reports with a specific prior authorization request.'
  }
];

function buildFallbackPgDdl(tableName: string, columns: SchemaColumnInfo[]): string {
  const lines = columns.map(col => {
    const parts = [`  ${col.name} ${col.type || 'TEXT'}`];
    if (col.isPrimaryKey && columns.filter(c => c.isPrimaryKey).length === 1) {
      parts.push('PRIMARY KEY');
    }
    if (col.notNull) parts.push('NOT NULL');
    if (col.defaultValue !== null) parts.push(`DEFAULT ${col.defaultValue}`);
    return parts.join(' ');
  });
  const pks = columns.filter(c => c.isPrimaryKey).sort((a, b) => a.primaryKeyOrder - b.primaryKeyOrder);
  if (pks.length > 1) {
    lines.push(`  PRIMARY KEY (${pks.map(c => c.name).join(', ')})`);
  }
  return `CREATE TABLE ${tableName} (\n${lines.join(',\n')}\n);`;
}

export async function inspectDatabaseSchema(db: DbAdapter): Promise<DatabaseSchemaSnapshot> {
  const generatedAt = new Date().toISOString();
  const tables: SchemaTableInfo[] = [];
  const declaredFkKeySet = new Set<string>();
  let foreignKeysPragmaEnabled: boolean | null = null;
  let journalMode: string | null = null;
  let declaredSqlForeignKeyCount = 0;

  if (db.kind === 'sqlite') {
    const fkPragma = await db.queryOne<{ foreign_keys?: number }>('PRAGMA foreign_keys');
    if (fkPragma && typeof fkPragma.foreign_keys === 'number') {
      foreignKeysPragmaEnabled = fkPragma.foreign_keys === 1;
    }
    const jmPragma = await db.queryOne<{ journal_mode?: string }>('PRAGMA journal_mode');
    journalMode = jmPragma?.journal_mode ? String(jmPragma.journal_mode).toUpperCase() : null;

    const rawTables = await db.queryAll<{ name: string; sql: string }>(
      `SELECT name, sql FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
       ORDER BY name ASC`
    );

    for (const rawTable of rawTables) {
      const tableName = rawTable.name;
      if (!SAFE_IDENT_RE.test(tableName)) continue;

      const colRows = await db.queryAll<{
        cid: number;
        name: string;
        type: string;
        notnull: number;
        dflt_value: string | null;
        pk: number;
      }>(`PRAGMA table_info("${tableName}")`);

      const fkRows = await db.queryAll<{
        id: number;
        seq: number;
        table: string;
        from: string;
        to: string;
        on_update: string;
        on_delete: string;
      }>(`PRAGMA foreign_key_list("${tableName}")`);

      const idxRows = await db.queryAll<{
        seq: number;
        name: string;
        unique: number;
        origin: string;
        partial: number;
      }>(`PRAGMA index_list("${tableName}")`);

      const idxSqlRows = await db.queryAll<{ name: string; sql: string | null }>(
        `SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ?`,
        [tableName]
      );
      const idxSqlMap = new Map(idxSqlRows.map(r => [r.name, r.sql]));

      const uniqueSingleCols = new Set<string>();
      const indexes: SchemaIndexInfo[] = [];

      for (const idx of idxRows) {
        if (!SAFE_IDENT_RE.test(idx.name)) continue;
        const idxCols = await db.queryAll<{ name: string }>(`PRAGMA index_info("${idx.name}")`);
        const cols = idxCols.map(c => c.name).filter(Boolean);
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

      const declaredForeignKeys: SchemaForeignKeyDeclared[] = fkRows.map(fk => {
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

      const countRow = await db.queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM "${tableName}"`);
      const rowCount = Number(countRow?.cnt || 0);

      const relByCol = new Map<string, { table: string; column: string }>();
      for (const rel of LOGICAL_RELATIONSHIPS) {
        if (rel.fromTable === tableName) {
          relByCol.set(rel.fromColumn, { table: rel.toTable, column: rel.toColumn });
        }
      }
      for (const fk of declaredForeignKeys) {
        relByCol.set(fk.fromColumn, { table: fk.toTable, column: fk.toColumn });
      }

      const columns: SchemaColumnInfo[] = colRows.map(col => {
        const ref = relByCol.get(col.name);
        return {
          name: col.name,
          type: col.type || 'TEXT',
          notNull: col.notnull === 1,
          defaultValue: col.dflt_value ?? null,
          primaryKeyOrder: col.pk,
          isPrimaryKey: col.pk > 0,
          isUnique: uniqueSingleCols.has(col.name) || col.pk > 0,
          isForeignKey: Boolean(ref),
          references: ref,
          note: COLUMN_NOTES[tableName]?.[col.name] || ''
        };
      });

      const primaryKeys = columns
        .filter(c => c.isPrimaryKey)
        .sort((a, b) => a.primaryKeyOrder - b.primaryKeyOrder)
        .map(c => c.name);

      const meta = TABLE_METADATA[tableName] || {
        domain: 'Governance' as SchemaDomain,
        summary: 'Application database table.'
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
    // PostgreSQL live introspection
    const rawTables = await db.queryAll<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name ASC`
    );

    const pkRows = await db.queryAll<{ table_name: string; column_name: string; ordinal_position: number }>(
      `SELECT tc.table_name, kcu.column_name, kcu.ordinal_position
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
       WHERE tc.table_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY'`
    );
    const pkMap = new Map<string, Map<string, number>>();
    for (const r of pkRows) {
      if (!pkMap.has(r.table_name)) pkMap.set(r.table_name, new Map());
      pkMap.get(r.table_name)!.set(r.column_name, Number(r.ordinal_position));
    }

    const fkRows = await db.queryAll<{
      table_name: string;
      column_name: string;
      foreign_table_name: string;
      foreign_column_name: string;
    }>(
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

    const pgIdxRows = await db.queryAll<{ tablename: string; indexname: string; indexdef: string }>(
      `SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'`
    );

    for (const rawTable of rawTables) {
      const tableName = rawTable.table_name;
      if (!SAFE_IDENT_RE.test(tableName)) continue;

      const colRows = await db.queryAll<{
        column_name: string;
        data_type: string;
        is_nullable: string;
        column_default: string | null;
      }>(
        `SELECT column_name, data_type, is_nullable, column_default
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = ?
         ORDER BY ordinal_position ASC`,
        [tableName]
      );

      const tFks: SchemaForeignKeyDeclared[] = fkRows
        .filter(f => f.table_name === tableName)
        .map(f => {
          declaredFkKeySet.add(`${tableName}.${f.column_name}->${f.foreign_table_name}.${f.foreign_column_name}`);
          return {
            fromColumn: f.column_name,
            toTable: f.foreign_table_name,
            toColumn: f.foreign_column_name,
            onUpdate: 'NO ACTION',
            onDelete: 'NO ACTION'
          };
        });
      declaredSqlForeignKeyCount += tFks.length;

      const indexes: SchemaIndexInfo[] = pgIdxRows
        .filter(i => i.tablename === tableName)
        .map(i => ({
          name: i.indexname,
          unique: i.indexdef.toUpperCase().includes('CREATE UNIQUE INDEX'),
          columns: [],
          partial: i.indexdef.toUpperCase().includes(' WHERE '),
          sql: i.indexdef
        }));

      const countRow = await db.queryOne<{ cnt: string | number }>(`SELECT COUNT(*) AS cnt FROM "${tableName}"`);
      const rowCount = Number(countRow?.cnt || 0);

      const tPkMap = pkMap.get(tableName) || new Map<string, number>();
      const relByCol = new Map<string, { table: string; column: string }>();
      for (const rel of LOGICAL_RELATIONSHIPS) {
        if (rel.fromTable === tableName) relByCol.set(rel.fromColumn, { table: rel.toTable, column: rel.toColumn });
      }
      for (const fk of tFks) {
        relByCol.set(fk.fromColumn, { table: fk.toTable, column: fk.toColumn });
      }

      const columns: SchemaColumnInfo[] = colRows.map(col => {
        const pkOrder = tPkMap.get(col.column_name) || 0;
        const ref = relByCol.get(col.column_name);
        return {
          name: col.column_name,
          type: col.data_type.toUpperCase(),
          notNull: col.is_nullable === 'NO',
          defaultValue: col.column_default ?? null,
          primaryKeyOrder: pkOrder,
          isPrimaryKey: pkOrder > 0,
          isUnique: pkOrder > 0,
          isForeignKey: Boolean(ref),
          references: ref,
          note: COLUMN_NOTES[tableName]?.[col.column_name] || ''
        };
      });

      const primaryKeys = columns
        .filter(c => c.isPrimaryKey)
        .sort((a, b) => a.primaryKeyOrder - b.primaryKeyOrder)
        .map(c => c.name);

      const meta = TABLE_METADATA[tableName] || {
        domain: 'Governance' as SchemaDomain,
        summary: 'Application database table.'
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

  // Sort tables logically by domain order
  const domainOrder: Record<SchemaDomain, number> = {
    'Identity & RBAC': 1,
    'Auth & Security': 2,
    'Clinical Core': 3,
    'Governance': 4
  };
  tables.sort((a, b) => {
    const d = domainOrder[a.domain] - domainOrder[b.domain];
    return d !== 0 ? d : a.name.localeCompare(b.name);
  });

  const existingTableNames = new Set(tables.map(t => t.name));
  const relationships: SchemaRelationshipInfo[] = LOGICAL_RELATIONSHIPS.filter(
    r => existingTableNames.has(r.fromTable) && existingTableNames.has(r.toTable)
  ).map(r => ({
    ...r,
    enforcement: declaredFkKeySet.has(`${r.fromTable}.${r.fromColumn}->${r.toTable}.${r.toColumn}`)
      ? 'SQL_FK'
      : 'APP_ENFORCED'
  }));

  return {
    engine: db.kind,
    databaseLabel: db.kind === 'sqlite' ? '.data/authflow.db' : 'PostgreSQL',
    foreignKeysPragmaEnabled,
    journalMode,
    declaredSqlForeignKeyCount,
    generatedAt,
    tables,
    relationships
  };
}
