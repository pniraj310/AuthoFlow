-- ============================================================
-- AUTHFLOW AI - FLYWAY MIGRATION V4
-- Google Profile Picture URL & Case-Insensitive Email Uniqueness
-- ============================================================

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(512);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
    ON users (LOWER(email));
