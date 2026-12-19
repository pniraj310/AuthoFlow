-- ============================================================
-- AUTHFLOW AI - FLYWAY MIGRATION V3
-- Google OAuth, Email Verification, Phone Verification & OTP Login
-- ============================================================

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS google_subject_id VARCHAR(255);

-- Preserve pre-existing active accounts during upgrade
UPDATE users
SET email_verified = TRUE,
    email_verified_at = COALESCE(email_verified_at, created_at, CURRENT_TIMESTAMP)
WHERE status = 'ACTIVE'
  AND deleted_at IS NULL
  AND email_verified = FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub
    ON users(google_subject_id)
    WHERE google_subject_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) UNIQUE NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS otp_challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel VARCHAR(16) NOT NULL,
    purpose VARCHAR(32) NOT NULL,
    target VARCHAR(180) NOT NULL,
    code_hash VARCHAR(128) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 5,
    resend_available_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    invalidated_at TIMESTAMP WITH TIME ZONE,
    ip_address VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_hash
    ON email_verification_tokens(token_hash);

CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_user
    ON email_verification_tokens(user_id);

CREATE INDEX IF NOT EXISTS idx_otp_challenges_lookup
    ON otp_challenges(channel, purpose, target, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_otp_challenges_user
    ON otp_challenges(user_id, channel, purpose);
