-- ============================================================
-- AuthFlow AI — Migration V7: Theme/Notification Preferences,
-- Additional Document Requests, and Email Notification Delivery Log
-- Additive & idempotent. Preserves all existing users and records.
-- ============================================================

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id VARCHAR(64) PRIMARY KEY,
  theme VARCHAR(16) NOT NULL DEFAULT 'light',
  email_welcome BOOLEAN NOT NULL DEFAULT TRUE,
  email_doc_requests BOOLEAN NOT NULL DEFAULT TRUE,
  email_doc_uploads BOOLEAN NOT NULL DEFAULT TRUE,
  email_status_updates BOOLEAN NOT NULL DEFAULT TRUE,
  email_announcements BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE IF NOT EXISTS document_requests (
  id VARCHAR(64) PRIMARY KEY,
  authorization_id VARCHAR(64) NOT NULL,
  pa_number VARCHAR(64) NOT NULL,
  requested_by_user_id VARCHAR(64) NOT NULL,
  requested_by_name VARCHAR(255),
  requested_by_role VARCHAR(64),
  assigned_user_id VARCHAR(64),
  assigned_email VARCHAR(255),
  document_name VARCHAR(255) NOT NULL,
  category VARCHAR(64) NOT NULL,
  reason TEXT NOT NULL,
  instructions TEXT,
  due_date VARCHAR(32),
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  fulfilled_document_id VARCHAR(64),
  fulfilled_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_doc_requests_auth ON document_requests(authorization_id, created_at);
CREATE INDEX IF NOT EXISTS idx_doc_requests_assigned ON document_requests(assigned_user_id, status);
CREATE INDEX IF NOT EXISTS idx_doc_requests_email ON document_requests(assigned_email, status);

CREATE TABLE IF NOT EXISTS email_notification_logs (
  id VARCHAR(64) PRIMARY KEY,
  dedupe_key VARCHAR(180),
  user_id VARCHAR(64),
  recipient_email VARCHAR(255) NOT NULL,
  recipient_name VARCHAR(255),
  event_type VARCHAR(64) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  body_text TEXT,
  body_html TEXT,
  reference_entity_type VARCHAR(64),
  reference_entity_id VARCHAR(128),
  status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  message_id VARCHAR(255),
  last_error TEXT,
  sent_at TIMESTAMP WITH TIME ZONE,
  next_retry_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_logs_dedupe ON email_notification_logs(dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_email_logs_status ON email_notification_logs(status, created_at);
CREATE INDEX IF NOT EXISTS idx_email_logs_user ON email_notification_logs(user_id, created_at);

-- Rollback instructions (manual reference only; do not run automatically):
-- DROP TABLE IF EXISTS email_notification_logs;
-- DROP TABLE IF EXISTS document_requests;
-- DROP TABLE IF EXISTS user_preferences;
