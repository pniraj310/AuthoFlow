-- ============================================================
-- AUTHFLOW AI - DATABASE SCHEMA (PostgreSQL)
-- Intelligent Prior Authorization & Smart Queue Platform
-- ============================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- 1. ENUMS & DOMAINS
-- ============================================================

CREATE TYPE user_role AS ENUM (
    'PATIENT',
    'DOCTOR',
    'HOSPITAL_STAFF',
    'INSURANCE_REVIEWER',
    'ADMIN'
);

CREATE TYPE authorization_status AS ENUM (
    'DRAFT',
    'SUBMITTED',
    'AI_VALIDATION',
    'DOCUMENT_VERIFICATION',
    'READY_FOR_REVIEW',
    'UNDER_REVIEW',
    'ADDITIONAL_INFORMATION_REQUIRED',
    'RESUBMITTED',
    'APPROVED',
    'DENIED',
    'SCHEDULED',
    'COMPLETED',
    'APPEALED'
);

CREATE TYPE priority_level AS ENUM (
    'NORMAL',
    'MEDIUM',
    'HIGH'
);

CREATE TYPE urgency_tier AS ENUM (
    'ROUTINE',
    'URGENT',
    'EMERGENCY'
);

CREATE TYPE document_category AS ENUM (
    'PRESCRIPTION',
    'DIAGNOSIS_REPORT',
    'LAB_REPORT',
    'IMAGING_REPORT',
    'INSURANCE_CARD',
    'DOCTOR_REFERRAL',
    'CLINICAL_JUSTIFICATION',
    'OTHER_SUPPORTING_DOCUMENT'
);

CREATE TYPE verification_state AS ENUM (
    'PENDING',
    'VERIFIED',
    'FLAGGED',
    'REJECTED'
);

CREATE TYPE notification_type AS ENUM (
    'STATUS_UPDATE',
    'ACTION_REQUIRED',
    'SLA_WARNING',
    'SYSTEM_ALERT',
    'ASSIGNMENT'
);

-- ============================================================
-- 2. CORE USERS & ORGANIZATIONS
-- ============================================================

CREATE TABLE hospitals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    address TEXT,
    contact_phone VARCHAR(50),
    contact_email VARCHAR(100),
    accreditation_number VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE insurance_providers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    payer_id VARCHAR(50) UNIQUE NOT NULL,
    portal_url VARCHAR(255),
    support_phone VARCHAR(50),
    support_email VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE insurance_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id UUID NOT NULL REFERENCES insurance_providers(id) ON DELETE CASCADE,
    policy_number VARCHAR(100) UNIQUE NOT NULL,
    group_number VARCHAR(100),
    plan_name VARCHAR(150) NOT NULL,
    coverage_type VARCHAR(100) NOT NULL,
    copay_amount NUMERIC(10,2) DEFAULT 0.00,
    deductible NUMERIC(10,2) DEFAULT 0.00,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TYPE account_status AS ENUM (
    'ACTIVE',
    'INACTIVE',
    'SUSPENDED',
    'PENDING'
);

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(100) UNIQUE NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash VARCHAR(255),
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    role user_role NOT NULL,
    status account_status NOT NULL DEFAULT 'ACTIVE',
    organization VARCHAR(255),
    phone_number VARCHAR(50),
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    email_verified_at TIMESTAMP WITH TIME ZONE,
    phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
    phone_verified_at TIMESTAMP WITH TIME ZONE,
    google_subject_id VARCHAR(255) UNIQUE,
    must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    token_version INT NOT NULL DEFAULT 1,
    is_active BOOLEAN DEFAULT TRUE,
    terms_accepted_at TIMESTAMP WITH TIME ZONE,
    last_login_at TIMESTAMP WITH TIME ZONE,
    deleted_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_name VARCHAR(64) UNIQUE NOT NULL,
    description TEXT,
    is_system BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permission_name VARCHAR(100) UNIQUE NOT NULL,
    module VARCHAR(64) NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE user_roles (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    assigned_by UUID REFERENCES users(id),
    assigned_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, role_id)
);

CREATE TABLE role_permissions (
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) UNIQUE NOT NULL,
    token_type VARCHAR(32) NOT NULL DEFAULT 'PASSWORD_RESET',
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE email_verification_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) UNIQUE NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE otp_challenges (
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

CREATE TABLE refresh_tokens (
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

CREATE TABLE patients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mrn VARCHAR(50) UNIQUE NOT NULL, -- Medical Record Number (Synthetic)
    date_of_birth DATE NOT NULL,
    gender VARCHAR(20),
    blood_group VARCHAR(10),
    address TEXT,
    emergency_contact_name VARCHAR(100),
    emergency_contact_phone VARCHAR(50),
    policy_id UUID REFERENCES insurance_policies(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE doctors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    npi VARCHAR(50) UNIQUE NOT NULL, -- National Provider Identifier (Synthetic)
    specialty VARCHAR(100) NOT NULL,
    department VARCHAR(100) NOT NULL,
    hospital_id UUID REFERENCES hospitals(id),
    license_number VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 3. PRIOR AUTHORIZATION ENGINE
-- ============================================================

CREATE TABLE authorization_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pa_number VARCHAR(50) UNIQUE NOT NULL, -- e.g. PA-10001
    patient_id UUID NOT NULL REFERENCES patients(id),
    doctor_id UUID NOT NULL REFERENCES doctors(id),
    hospital_id UUID NOT NULL REFERENCES hospitals(id),
    insurance_provider_id UUID NOT NULL REFERENCES insurance_providers(id),
    policy_id UUID REFERENCES insurance_policies(id),
    
    -- Clinical Details
    diagnosis_code VARCHAR(50) NOT NULL, -- ICD-10
    diagnosis_description TEXT NOT NULL,
    procedure_code VARCHAR(50) NOT NULL, -- CPT / HCPCS
    procedure_name VARCHAR(255) NOT NULL,
    treatment_type VARCHAR(100) NOT NULL,
    clinical_justification TEXT NOT NULL,
    urgency urgency_tier NOT NULL DEFAULT 'ROUTINE',
    
    -- Status & Workflow
    status authorization_status NOT NULL DEFAULT 'DRAFT',
    priority priority_level NOT NULL DEFAULT 'NORMAL',
    priority_score NUMERIC(6,2) DEFAULT 0.00,
    
    -- Dates & SLA
    requested_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    appointment_date TIMESTAMP WITH TIME ZONE,
    sla_deadline TIMESTAMP WITH TIME ZONE,
    sla_breached BOOLEAN DEFAULT FALSE,
    sla_warning_sent BOOLEAN DEFAULT FALSE,
    
    -- Review Details
    assigned_reviewer_id UUID REFERENCES users(id),
    decision_reason TEXT,
    additional_info_requested TEXT,
    submitted_at TIMESTAMP WITH TIME ZONE,
    decided_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE authorization_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    authorization_id UUID NOT NULL REFERENCES authorization_requests(id) ON DELETE CASCADE,
    old_status authorization_status,
    new_status authorization_status NOT NULL,
    changed_by UUID REFERENCES users(id),
    reason TEXT,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 4. DOCUMENT MANAGEMENT & AI VERIFICATION
-- ============================================================

CREATE TABLE authorization_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    authorization_id UUID NOT NULL REFERENCES authorization_requests(id) ON DELETE CASCADE,
    uploaded_by UUID NOT NULL REFERENCES users(id),
    document_type document_category NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_path TEXT NOT NULL, -- S3 / Cloud storage key or local path
    mime_type VARCHAR(100) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    verification_status verification_state DEFAULT 'PENDING',
    verification_notes TEXT,
    upload_timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE document_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES authorization_documents(id) ON DELETE CASCADE,
    authorization_id UUID NOT NULL REFERENCES authorization_requests(id) ON DELETE CASCADE,
    ai_confidence NUMERIC(4,3), -- 0.000 to 1.000
    detected_type VARCHAR(100),
    extracted_text TEXT,
    extracted_patient_name VARCHAR(150),
    extracted_mrn VARCHAR(50),
    extracted_doctor_name VARCHAR(150),
    extracted_procedure_code VARCHAR(50),
    extracted_diagnosis_code VARCHAR(50),
    is_name_match BOOLEAN DEFAULT TRUE,
    is_mrn_match BOOLEAN DEFAULT TRUE,
    is_code_match BOOLEAN DEFAULT TRUE,
    inconsistencies JSONB DEFAULT '[]'::jsonb,
    missing_fields JSONB DEFAULT '[]'::jsonb,
    verified_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE ai_summaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    authorization_id UUID UNIQUE NOT NULL REFERENCES authorization_requests(id) ON DELETE CASCADE,
    completeness_status VARCHAR(50) NOT NULL, -- COMPLETE, INCOMPLETE, ACTION_REQUIRED
    completeness_score NUMERIC(4,3) NOT NULL,
    missing_documents JSONB DEFAULT '[]'::jsonb,
    detected_inconsistencies JSONB DEFAULT '[]'::jsonb,
    clinical_summary TEXT NOT NULL,
    recommended_checklist JSONB DEFAULT '[]'::jsonb,
    generated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 5. SMART QUEUE & SLA RULES
-- ============================================================

CREATE TABLE queue_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    authorization_id UUID UNIQUE NOT NULL REFERENCES authorization_requests(id) ON DELETE CASCADE,
    urgency_score NUMERIC(6,2) NOT NULL DEFAULT 0.00,
    waiting_time_score NUMERIC(6,2) NOT NULL DEFAULT 0.00,
    appointment_proximity_score NUMERIC(6,2) NOT NULL DEFAULT 0.00,
    sla_urgency_score NUMERIC(6,2) NOT NULL DEFAULT 0.00,
    total_priority_score NUMERIC(6,2) NOT NULL DEFAULT 0.00,
    calculated_priority priority_level NOT NULL DEFAULT 'NORMAL',
    queue_position INT,
    entered_queue_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_recalculated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE queue_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_name VARCHAR(100) UNIQUE NOT NULL,
    description TEXT,
    urgency_weight NUMERIC(4,2) NOT NULL DEFAULT 0.35,
    waiting_time_weight NUMERIC(4,2) NOT NULL DEFAULT 0.25,
    appointment_proximity_weight NUMERIC(4,2) NOT NULL DEFAULT 0.20,
    sla_urgency_weight NUMERIC(4,2) NOT NULL DEFAULT 0.20,
    high_priority_threshold NUMERIC(6,2) NOT NULL DEFAULT 70.00,
    medium_priority_threshold NUMERIC(6,2) NOT NULL DEFAULT 40.00,
    is_active BOOLEAN DEFAULT TRUE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE sla_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    urgency urgency_tier UNIQUE NOT NULL,
    resolution_target_hours INT NOT NULL,
    warning_threshold_hours INT NOT NULL,
    auto_escalate BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 6. APPOINTMENTS, NOTIFICATIONS & AUDIT LOGS
-- ============================================================

CREATE TABLE appointments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    authorization_id UUID REFERENCES authorization_requests(id),
    patient_id UUID NOT NULL REFERENCES patients(id),
    doctor_id UUID NOT NULL REFERENCES doctors(id),
    hospital_id UUID NOT NULL REFERENCES hospitals(id),
    appointment_time TIMESTAMP WITH TIME ZONE NOT NULL,
    department VARCHAR(100) NOT NULL,
    status VARCHAR(50) DEFAULT 'SCHEDULED', -- SCHEDULED, CONFIRMED, COMPLETED, CANCELLED
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    type notification_type NOT NULL DEFAULT 'STATUS_UPDATE',
    reference_id UUID,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    target_user_id UUID REFERENCES users(id),
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id UUID,
    old_value JSONB,
    new_value JSONB,
    details TEXT,
    reason TEXT,
    ip_address VARCHAR(50),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 7. PERFORMANCE INDEXES
-- ============================================================

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_password_reset_tokens_hash ON password_reset_tokens(token_hash);
CREATE INDEX idx_refresh_tokens_hash ON refresh_tokens(token_hash);
CREATE INDEX idx_auth_requests_status ON authorization_requests(status);
CREATE INDEX idx_auth_requests_priority ON authorization_requests(priority);
CREATE INDEX idx_auth_requests_sla_deadline ON authorization_requests(sla_deadline);
CREATE INDEX idx_auth_requests_patient_id ON authorization_requests(patient_id);
CREATE INDEX idx_auth_requests_doctor_id ON authorization_requests(doctor_id);
CREATE INDEX idx_auth_requests_hospital_id ON authorization_requests(hospital_id);
CREATE INDEX idx_auth_requests_insurance_id ON authorization_requests(insurance_provider_id);
CREATE INDEX idx_auth_requests_created_at ON authorization_requests(created_at DESC);
CREATE INDEX idx_queue_entries_total_score ON queue_entries(total_priority_score DESC);
CREATE INDEX idx_notifications_user_unread ON notifications(user_id, is_read);
CREATE INDEX idx_audit_logs_timestamp ON audit_logs(timestamp DESC);
CREATE INDEX idx_audit_logs_target_user ON audit_logs(target_user_id);
CREATE INDEX idx_docs_auth_id ON authorization_documents(authorization_id);
