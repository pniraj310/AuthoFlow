-- V9: Persistent database-backed storage for user profile pictures
-- Ensures uploaded avatars (JPEG/PNG/WebP, max 2 MB, magic-byte validated)
-- survive logout, login, server restarts, and ephemeral container filesystems.
-- Purely additive migration; preserves all existing user and application records.

CREATE TABLE IF NOT EXISTS user_avatars (
  user_id VARCHAR(64) PRIMARY KEY,
  mime_type VARCHAR(64) NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  sha256_hash VARCHAR(64) NOT NULL,
  data_base64 TEXT NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_avatars_updated ON user_avatars(updated_at);
