-- ============================================================
-- AUTHFLOW AI - MIGRATION V5 (ADDITIVE & IDEMPOTENT)
-- Persistent Recipient-Scoped Notifications, Read Tracking & One-Time Welcome Flag
-- NEVER drops tables, truncates data, deletes users, or resets passwords.
-- ============================================================

-- One-time welcome greeting tracking on users (nullable; existing users backfilled below)
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS welcome_shown_at TIMESTAMP WITH TIME ZONE;

-- Backfill existing users so they do not see the new-user welcome message on every login
UPDATE users
SET welcome_shown_at = COALESCE(last_login_at, created_at, CURRENT_TIMESTAMP)
WHERE welcome_shown_at IS NULL;

-- Additive notification metadata columns
ALTER TABLE notifications
    ADD COLUMN IF NOT EXISTS category VARCHAR(32) NOT NULL DEFAULT 'SYSTEM',
    ADD COLUMN IF NOT EXISTS dedupe_key VARCHAR(180),
    ADD COLUMN IF NOT EXISTS read_at TIMESTAMP WITH TIME ZONE;

-- Prevent duplicate notifications for the same event + recipient
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe_key
    ON notifications (dedupe_key)
    WHERE dedupe_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
    ON notifications (target_user_id, target_role, created_at DESC);

-- Per-user read state for role-targeted and broadcast admin announcements
CREATE TABLE IF NOT EXISTS notification_reads (
    notification_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    read_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (notification_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_notification_reads_user
    ON notification_reads (user_id);

-- Record one-time V5 welcome backfill marker
INSERT INTO system_settings (setting_key, value_json, updated_at)
VALUES ('migration_v5_welcome_backfill', '{"completed":true}', CURRENT_TIMESTAMP)
ON CONFLICT (setting_key) DO NOTHING;
