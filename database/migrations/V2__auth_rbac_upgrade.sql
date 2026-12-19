-- ============================================================
-- AUTHFLOW AI - FLYWAY MIGRATION V2
-- Non-destructive upgrade for RBAC, Account Statuses,
-- Password Reset Tokens, Refresh Token Rotation, & Audit Logs
-- ============================================================

-- 1. Account Status Enum / Constraint
DO $$ BEGIN
    CREATE TYPE account_status AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 2. Alter existing users table safely without losing existing rows
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS status account_status NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN IF NOT EXISTS organization VARCHAR(255),
    ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;

ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

UPDATE users
SET status = CASE WHEN is_active = FALSE THEN 'INACTIVE'::account_status ELSE 'ACTIVE'::account_status END
WHERE status IS NULL;

-- 3. Roles & Permissions Tables
CREATE TABLE IF NOT EXISTS roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_name VARCHAR(64) UNIQUE NOT NULL,
    description TEXT,
    is_system BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permission_name VARCHAR(100) UNIQUE NOT NULL,
    module VARCHAR(64) NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_roles (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    assigned_by UUID REFERENCES users(id),
    assigned_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

-- 4. Password Reset & Invitation Tokens (SHA-256 hashed tokens only)
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) UNIQUE NOT NULL,
    token_type VARCHAR(32) NOT NULL DEFAULT 'PASSWORD_RESET',
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. Refresh Tokens for Session Revocation & Rotation
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) UNIQUE NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    revoked_at TIMESTAMP WITH TIME ZONE,
    replaced_by_token_hash VARCHAR(128),
    ip_address VARCHAR(64),
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 6. Extend audit_logs for User Management & Security Auditing
ALTER TABLE audit_logs
    ADD COLUMN IF NOT EXISTS target_user_id UUID REFERENCES users(id),
    ADD COLUMN IF NOT EXISTS details TEXT;

-- 7. Seed Core System Roles & Permissions idempotently
INSERT INTO roles (role_name, description, is_system) VALUES
    ('PATIENT', 'Patient portal access to own authorizations, documents, and notifications', TRUE),
    ('DOCTOR', 'Attending physician access to assigned patient authorizations and clinical uploads', TRUE),
    ('HOSPITAL_STAFF', 'Hospital operations access for surgical scheduling and clinical coordination', TRUE),
    ('INSURANCE_REVIEWER', 'Payer clinical adjudication queue and authorization determinations', TRUE),
    ('ADMIN', 'System administrator with full user, role, permission, and telemetry governance', TRUE)
ON CONFLICT (role_name) DO NOTHING;

INSERT INTO permissions (permission_name, module, description) VALUES
    ('AUTH_REQUEST_READ_OWN', 'Authorizations', 'View own prior authorization requests'),
    ('AUTH_REQUEST_READ_ASSIGNED', 'Authorizations', 'View assigned patient/facility prior authorization requests'),
    ('AUTH_REQUEST_READ_ALL', 'Authorizations', 'View all prior authorization requests across queue'),
    ('AUTH_REQUEST_CREATE', 'Authorizations', 'Create and submit new prior authorization requests'),
    ('AUTH_REQUEST_RESUBMIT', 'Authorizations', 'Resubmit authorizations with supplemental documentation'),
    ('AUTH_REQUEST_ADJUDICATE', 'Adjudication', 'Approve, deny, or request additional information on authorizations'),
    ('DOCUMENT_UPLOAD', 'Documents', 'Upload clinical records and supporting documentation'),
    ('AI_VERIFY_RUN', 'AI Engine', 'Trigger AI clinical verification and OCR completeness analysis'),
    ('QUEUE_VIEW', 'Smart Queue', 'View prioritized clinical review queue'),
    ('QUEUE_CONFIGURE', 'Smart Queue', 'Modify smart queue weights and SLA thresholds'),
    ('APPOINTMENT_SCHEDULE', 'Scheduling', 'Schedule approved treatments and surgical procedures'),
    ('USER_READ', 'Admin Users', 'View registered user accounts and status details'),
    ('USER_CREATE', 'Admin Users', 'Create and invite clinical, staff, and reviewer accounts'),
    ('USER_UPDATE', 'Admin Users', 'Update user profile details and assignments'),
    ('USER_ROLE_ASSIGN', 'Admin Users', 'Assign or change user roles'),
    ('USER_STATUS_MANAGE', 'Admin Users', 'Activate, suspend, deactivate, or revoke user sessions'),
    ('USER_PASSWORD_RESET', 'Admin Users', 'Initiate secure password resets and force password changes'),
    ('ROLE_MANAGE', 'RBAC', 'Create and update platform roles'),
    ('PERMISSION_MANAGE', 'RBAC', 'Assign and revoke module permissions per role'),
    ('AUDIT_READ', 'Compliance', 'View immutable security and clinical audit logs'),
    ('SYSTEM_SETTINGS_MANAGE', 'Settings', 'Configure security, SLA, and platform policies')
ON CONFLICT (permission_name) DO NOTHING;

-- Assign default role permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.role_name = 'PATIENT' AND p.permission_name IN ('AUTH_REQUEST_READ_OWN', 'DOCUMENT_UPLOAD')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.role_name = 'DOCTOR' AND p.permission_name IN (
    'AUTH_REQUEST_READ_ASSIGNED', 'AUTH_REQUEST_CREATE', 'AUTH_REQUEST_RESUBMIT',
    'DOCUMENT_UPLOAD', 'AI_VERIFY_RUN', 'APPOINTMENT_SCHEDULE'
)
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.role_name = 'HOSPITAL_STAFF' AND p.permission_name IN (
    'AUTH_REQUEST_READ_ASSIGNED', 'AUTH_REQUEST_CREATE', 'AUTH_REQUEST_RESUBMIT',
    'DOCUMENT_UPLOAD', 'AI_VERIFY_RUN', 'QUEUE_VIEW', 'APPOINTMENT_SCHEDULE'
)
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.role_name = 'INSURANCE_REVIEWER' AND p.permission_name IN (
    'AUTH_REQUEST_READ_ALL', 'AUTH_REQUEST_ADJUDICATE', 'AI_VERIFY_RUN', 'QUEUE_VIEW'
)
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.role_name = 'ADMIN'
ON CONFLICT DO NOTHING;

-- Backfill user_roles for existing users
INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id
FROM users u
JOIN roles r ON r.role_name = u.role::text
ON CONFLICT DO NOTHING;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_hash ON password_reset_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_hash ON refresh_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_user ON audit_logs(target_user_id);
