-- ============================================================
-- AuthFlow AI — Migration V6: User Profiles, Documents & Google Workspace Metadata
-- Additive & idempotent. Never drops, truncates, or modifies existing user/auth rows.
-- ============================================================

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id VARCHAR(64) PRIMARY KEY,
  address TEXT,
  bio TEXT,
  emergency_contact VARCHAR(255),
  specialization VARCHAR(255),
  department VARCHAR(255),
  qualification VARCHAR(255),
  license_number VARCHAR(128),
  hospital_contact_name VARCHAR(255),
  hospital_contact_phone VARCHAR(64),
  hospital_contact_email VARCHAR(255),
  admin_title VARCHAR(255),
  admin_department VARCHAR(255),
  pending_email_change VARCHAR(255),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE IF NOT EXISTS user_documents (
  id VARCHAR(64) PRIMARY KEY,
  owner_user_id VARCHAR(64) NOT NULL,
  authorization_id VARCHAR(64),
  pa_number VARCHAR(64),
  title VARCHAR(255) NOT NULL,
  category VARCHAR(64) NOT NULL,
  original_file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(128) NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  sha256_hash VARCHAR(64),
  storage_provider VARCHAR(32) NOT NULL DEFAULT 'LOCAL_PRIVATE',
  drive_file_id VARCHAR(255),
  drive_folder_id VARCHAR(255),
  local_storage_key VARCHAR(255),
  scan_status VARCHAR(64) NOT NULL DEFAULT 'CLEAN_HEADER_VERIFIED',
  uploaded_by_user_id VARCHAR(64) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_documents_owner ON user_documents(owner_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_user_documents_auth ON user_documents(authorization_id);
CREATE INDEX IF NOT EXISTS idx_user_documents_drive ON user_documents(drive_file_id);

CREATE TABLE IF NOT EXISTS google_integrations (
  id VARCHAR(64) PRIMARY KEY,
  provider VARCHAR(32) NOT NULL,
  scope_key VARCHAR(128) NOT NULL,
  owner_user_id VARCHAR(64),
  connected_email VARCHAR(255),
  scopes TEXT,
  drive_folder_id VARCHAR(255),
  drive_folder_name VARCHAR(255),
  spreadsheet_id VARCHAR(255),
  spreadsheet_url TEXT,
  auto_sync_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  filter_date_from VARCHAR(32),
  filter_date_to VARCHAR(32),
  last_sync_at TIMESTAMP WITH TIME ZONE,
  last_sync_status VARCHAR(64),
  last_sync_summary TEXT,
  encrypted_metadata TEXT,
  connected_at TIMESTAMP WITH TIME ZONE NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
  UNIQUE (provider, scope_key)
);

CREATE INDEX IF NOT EXISTS idx_google_integrations_owner ON google_integrations(owner_user_id, provider);

CREATE TABLE IF NOT EXISTS document_audit_logs (
  id VARCHAR(64) PRIMARY KEY,
  document_id VARCHAR(64),
  actor_user_id VARCHAR(64) NOT NULL,
  actor_name VARCHAR(255),
  actor_role VARCHAR(64),
  action VARCHAR(64) NOT NULL,
  storage_provider VARCHAR(32),
  details TEXT,
  ip_address VARCHAR(64),
  timestamp TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_document_audit_doc ON document_audit_logs(document_id, timestamp);
CREATE INDEX IF NOT EXISTS idx_document_audit_actor ON document_audit_logs(actor_user_id, timestamp);

-- Rollback instructions (manual reference only; do not run automatically):
-- DROP TABLE IF EXISTS document_audit_logs;
-- DROP TABLE IF EXISTS google_integrations;
-- DROP TABLE IF EXISTS user_documents;
-- DROP TABLE IF EXISTS user_profiles;
