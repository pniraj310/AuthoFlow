// ============================================================
// AUTHFLOW AI - SYSTEM TYPES & INTERFACES
// ============================================================

export type UserRole =
  | 'PATIENT'
  | 'DOCTOR'
  | 'HOSPITAL_STAFF'
  | 'INSURANCE_REVIEWER'
  | 'ADMIN';

export type AccountStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'PENDING';

export type AuthorizationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'AI_VALIDATION'
  | 'DOCUMENT_VERIFICATION'
  | 'READY_FOR_REVIEW'
  | 'UNDER_REVIEW'
  | 'ADDITIONAL_INFORMATION_REQUIRED'
  | 'RESUBMITTED'
  | 'APPROVED'
  | 'DENIED'
  | 'SCHEDULED'
  | 'COMPLETED'
  | 'APPEALED';

export type PriorityLevel = 'NORMAL' | 'MEDIUM' | 'HIGH';

export type UrgencyTier = 'ROUTINE' | 'URGENT' | 'EMERGENCY';

export type DocumentCategory =
  | 'PRESCRIPTION'
  | 'DIAGNOSIS_REPORT'
  | 'LAB_REPORT'
  | 'IMAGING_REPORT'
  | 'INSURANCE_CARD'
  | 'DOCTOR_REFERRAL'
  | 'CLINICAL_JUSTIFICATION'
  | 'OTHER_SUPPORTING_DOCUMENT';

export type VerificationState = 'PENDING' | 'VERIFIED' | 'FLAGGED' | 'REJECTED';

export interface User {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  status: AccountStatus;
  phoneNumber?: string | null;
  organization?: string | null;
  mrn?: string | null;
  emailVerified?: boolean;
  emailVerifiedAt?: string | null;
  googleLinked?: boolean;
  mustChangePassword?: boolean;
  showWelcome?: boolean;
  welcomeShownAt?: string | null;
  permissions?: string[];
  createdAt?: string;
  lastLoginAt?: string | null;
  avatarUrl?: string;
}

export interface Patient {
  id: string;
  userId: string;
  name: string;
  mrn: string;
  dateOfBirth: string;
  gender: string;
  bloodGroup: string;
  address: string;
  policyNumber: string;
  payerName: string;
  emergencyContact: string;
}

export interface Doctor {
  id: string;
  userId: string;
  name: string;
  npi: string;
  specialty: string;
  department: string;
  hospitalName: string;
}

export interface Hospital {
  id: string;
  code: string;
  name: string;
  address: string;
  phone: string;
}

export interface InsuranceProvider {
  id: string;
  code: string;
  name: string;
  payerId: string;
  supportPhone: string;
}

export interface AuthDocument {
  id: string;
  authorizationId: string;
  uploadedBy: string;
  documentType: DocumentCategory;
  fileName: string;
  fileSizeBytes: number;
  uploadTimestamp: string;
  verificationStatus: VerificationState;
  verificationNotes?: string;
  extractedData?: {
    patientName?: string;
    mrn?: string;
    doctorName?: string;
    procedureCode?: string;
    diagnosisCode?: string;
    isMatch?: boolean;
    confidence?: number;
    inconsistencies?: string[];
    missingFields?: string[];
  };
}

export interface AiSummary {
  completenessStatus: 'COMPLETE' | 'INCOMPLETE' | 'ACTION_REQUIRED';
  completenessScore: number;
  missingDocuments: string[];
  inconsistencies: string[];
  summary: string;
  recommendedChecklist: string[];
}

export interface StatusHistoryEntry {
  id: string;
  oldStatus?: AuthorizationStatus;
  newStatus: AuthorizationStatus;
  changedBy: string;
  reason?: string;
  timestamp: string;
}

export interface PriorAuthorization {
  id: string;
  paNumber: string;
  patientId: string;
  patientName: string;
  patientMrn: string;
  patientDob: string;
  doctorId: string;
  doctorName: string;
  hospitalId: string;
  hospitalName: string;
  insuranceProviderId: string;
  insuranceProviderName: string;
  policyNumber: string;

  diagnosisCode: string;
  diagnosisDescription: string;
  procedureCode: string;
  procedureName: string;
  treatmentType: string;
  clinicalJustification: string;
  urgency: UrgencyTier;

  status: AuthorizationStatus;
  priority: PriorityLevel;
  priorityScore: number;

  urgencyScore: number;
  waitingTimeScore: number;
  appointmentProximityScore: number;
  slaUrgencyScore: number;

  requestedDate: string;
  appointmentDate?: string;
  slaDeadline: string;
  slaBreached: boolean;

  assignedReviewerName?: string;
  decisionReason?: string;
  additionalInfoRequested?: string;

  documents: AuthDocument[];
  aiSummary?: AiSummary;
  statusHistory: StatusHistoryEntry[];
}

export interface QueueRuleConfig {
  urgencyWeight: number;
  waitingTimeWeight: number;
  appointmentProximityWeight: number;
  slaUrgencyWeight: number;
  highPriorityThreshold: number;
  mediumPriorityThreshold: number;
}

export interface SlaRuleConfig {
  emergencyHours: number;
  urgentHours: number;
  routineHours: number;
}

export interface SecurityPolicyConfig {
  accessTokenTtlMinutes: number;
  refreshTokenTtlDays: number;
  minPasswordLength: number;
  requireComplexPasswords: boolean;
  sessionIdleWarningMinutes: number;
}

export interface AppNotification {
  id: string;
  userId?: string;
  targetRole?: UserRole | 'ALL' | string;
  title: string;
  message: string;
  type: 'STATUS_UPDATE' | 'ACTION_REQUIRED' | 'SLA_WARNING' | 'SYSTEM_ALERT';
  category?: string;
  referencePaNumber?: string;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface NotificationListResponse {
  items: AppNotification[];
  unreadCount: number;
}

export interface AuditLogEntry {
  id: string;
  userId?: string | null;
  userName: string;
  role: string;
  targetUserId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  reason?: string | null;
  ipAddress: string;
  timestamp: string;
}

export interface PatientRegistrationData {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  password: string;
  confirmPassword: string;
  termsAccepted: boolean;
  dateOfBirth?: string;
  insuranceProvider?: string;
  insurancePolicyNumber?: string;
}

export interface AuthConfigResponse {
  googleClientId: string | null;
  smtpConfigured?: boolean;
  oauthCodeFlowEnabled?: boolean;
}

export interface AuthResponse {
  success: boolean;
  token: string;
  user: User;
  role: UserRole;
  mustChangePassword?: boolean;
  redirectUrl: string;
  message?: string;
}

export interface AdminUsersPageResponse {
  content: User[];
  totalElements: number;
  totalPages: number;
  page: number;
  size: number;
}

export interface RoleDefinition {
  id: string;
  roleName: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
}

export interface PermissionDefinition {
  id: string;
  permissionName: string;
  module: string;
  description: string;
}

export interface AdminDashboardStats {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  inactiveUsers: number;
  pendingUsers: number;
  roleDistribution: { role: string; count: number }[];
  recentActivity: Array<{
    id: string;
    actor_name?: string;
    actor_role?: string;
    action: string;
    details?: string;
    timestamp: string;
  }>;
}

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

export interface UserProfileData {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  role: UserRole;
  status: AccountStatus;
  phoneNumber: string;
  dateOfBirth: string;
  organization: string;
  avatarUrl: string | null;
  insuranceProvider: string;
  insurancePolicyNumber: string;
  mrn: string;
  emailVerified: boolean;
  googleLinked: boolean;
  address: string;
  bio: string;
  emergencyContact: string;
  specialization: string;
  department: string;
  qualification: string;
  licenseNumber: string;
  hospitalContactName: string;
  hospitalContactPhone: string;
  hospitalContactEmail: string;
  adminTitle: string;
  adminDepartment: string;
  pendingEmailChange: string | null;
  emailChangeRequiresVerification?: boolean;
  message?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface StoredDocumentRecord {
  id: string;
  ownerUserId: string;
  ownerName?: string;
  authorizationId: string | null;
  paNumber: string | null;
  title: string;
  category: DocumentCategory;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Hash: string | null;
  storageProvider: 'GOOGLE_DRIVE' | 'LOCAL_PRIVATE';
  driveFileId: string | null;
  driveFolderId: string | null;
  scanStatus: string;
  uploadedByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoogleIntegrationStatus {
  provider: 'GOOGLE_DRIVE' | 'GOOGLE_SHEETS';
  connected: boolean;
  connectedEmail: string | null;
  scopes: string[];
  driveFolderId: string | null;
  driveFolderName: string | null;
  driveFolderUrl?: string | null;
  spreadsheetId: string | null;
  spreadsheetName?: string | null;
  spreadsheetUrl: string | null;
  autoSyncEnabled: boolean;
  filterDateFrom: string | null;
  filterDateTo: string | null;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  lastSyncSummary: string | null;
  connectedAt: string;
  updatedAt: string;
}

export interface GoogleWorkspaceStatusResponse {
  drive: GoogleIntegrationStatus | null;
  sheets: GoogleIntegrationStatus | null;
}

export interface SheetsSyncResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  createdCount: number;
  updatedCount: number;
  totalRowsExported: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  syncedAt: string;
}

export interface DocumentAuditLogEntry {
  id: string;
  document_id: string | null;
  actor_user_id: string;
  actor_name: string | null;
  actor_role: string | null;
  action: string;
  storage_provider: string | null;
  details: string | null;
  ip_address: string | null;
  timestamp: string;
}

export type ThemePreference = 'light' | 'dark' | 'system';

export interface UserPreferences {
  userId: string;
  theme: ThemePreference;
  emailWelcome: boolean;
  emailDocRequests: boolean;
  emailDocUploads: boolean;
  emailStatusUpdates: boolean;
  emailAnnouncements: boolean;
  updatedAt: string | null;
}

export interface DocumentRequestRecord {
  id: string;
  authorizationId: string;
  paNumber: string;
  requestedByUserId: string;
  requestedByName: string;
  requestedByRole: string;
  assignedUserId: string | null;
  assignedEmail: string | null;
  documentName: string;
  category: DocumentCategory;
  reason: string;
  instructions: string;
  dueDate: string | null;
  status: 'PENDING' | 'FULFILLED' | 'CANCELLED';
  fulfilledDocumentId: string | null;
  fulfilledAt: string | null;
  createdAt: string;
  updatedAt: string;
  emailStatus?: string | null;
}

export interface EmailNotificationLogEntry {
  id: string;
  dedupeKey: string | null;
  userId: string | null;
  recipientEmail: string;
  recipientName: string | null;
  eventType: string;
  subject: string;
  referenceEntityType: string | null;
  referenceEntityId: string | null;
  status: 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';
  attempts: number;
  maxAttempts: number;
  messageId: string | null;
  lastError: string | null;
  sentAt: string | null;
  nextRetryAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmailNotificationListResponse {
  items: EmailNotificationLogEntry[];
  counts: {
    SENT: number;
    FAILED: number;
    PENDING: number;
    SKIPPED: number;
  };
}

export type SupportTicketCategory =
  | 'ACCOUNT_LOGIN'
  | 'AUTHORIZATION_WORKFLOW'
  | 'DOCUMENT_UPLOAD'
  | 'GOOGLE_INTEGRATION'
  | 'NOTIFICATIONS_EMAIL'
  | 'TECHNICAL_ISSUE'
  | 'GENERAL_INQUIRY';

export interface SupportTicketRecord {
  id: string;
  ticketRef: string;
  userId: string | null;
  fullName: string;
  email: string;
  userRole: string;
  subject: string;
  category: SupportTicketCategory;
  message: string;
  authorizationRef: string | null;
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED';
  emailStatus: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicketCreateResponse {
  id: string;
  ticketRef: string;
  status: string;
  emailStatus: string | null;
  createdAt: string;
  message: string;
}


