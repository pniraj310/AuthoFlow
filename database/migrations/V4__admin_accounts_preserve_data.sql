-- ============================================================
-- AUTHFLOW AI - MIGRATION V4 (ADDITIVE & IDEMPOTENT)
-- Dual Designated Administrators & Existing Data Preservation
-- Primary Admin:   authflowai.platform@gmail.com
-- Secondary Admin: pniraj310@gmail.com
-- NEVER drops tables, truncates data, deletes users, or resets passwords.
-- ============================================================

-- Enforce case-insensitive email uniqueness safely on PostgreSQL
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
    ON users (LOWER(TRIM(email)));

-- Promote existing designated administrator accounts without creating duplicates
-- or modifying password hashes, timestamps, IDs, or non-designated user records.
UPDATE users
SET role = 'ADMIN',
    token_version = token_version + 1,
    updated_at = CURRENT_TIMESTAMP
WHERE LOWER(TRIM(email)) IN ('authflowai.platform@gmail.com', 'pniraj310@gmail.com')
  AND deleted_at IS NULL
  AND role <> 'ADMIN';

-- Ensure user_roles join table reflects ADMIN role for existing designated admins
INSERT INTO user_roles (user_id, role_id, assigned_at)
SELECT u.id, r.id, CURRENT_TIMESTAMP
FROM users u
JOIN roles r ON r.role_name = 'ADMIN'
WHERE LOWER(TRIM(u.email)) IN ('authflowai.platform@gmail.com', 'pniraj310@gmail.com')
  AND u.deleted_at IS NULL
ON CONFLICT (user_id, role_id) DO NOTHING;

-- Record one-time seed completion marker so startup never reseeds deleted clinical records
INSERT INTO system_settings (setting_key, value_json, updated_at)
VALUES ('migration_v4_initial_seed_complete', '{"completed":true}', CURRENT_TIMESTAMP)
ON CONFLICT (setting_key) DO NOTHING;
