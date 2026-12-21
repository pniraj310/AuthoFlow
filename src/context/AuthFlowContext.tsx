import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  PriorAuthorization,
  UserRole,
  User,
  AppNotification,
  AuditLogEntry,
  QueueRuleConfig,
  SlaRuleConfig,
  AuthorizationStatus,
  AuthDocument
} from '../types';
import { AuthService } from '../services/authService';
import {
  INITIAL_QUEUE_RULES,
  INITIAL_SLA_RULES
} from '../data/mockData';

interface AuthFlowContextType {
  currentUser: User | null;
  currentRole: UserRole;
  isAuthenticated: boolean;
  authInitializing: boolean;
  authToken: string | null;

  authenticateSession: (token: string, user: User, role: UserRole) => void;
  refreshUserSession: () => Promise<void>;
  dismissWelcomeBanner: () => Promise<void>;
  logout: () => Promise<void>;

  authorizations: PriorAuthorization[];
  selectedAuth: PriorAuthorization | null;
  setSelectedAuthId: (id: string | null) => void;

  notifications: AppNotification[];
  unreadNotificationCount: number;
  loadNotifications: () => Promise<void>;
  markNotificationAsRead: (id: string) => Promise<void>;
  markAllNotificationsAsRead: () => Promise<void>;

  auditLogs: AuditLogEntry[];
  refreshAuditLogs: () => Promise<void>;

  queueRules: QueueRuleConfig;
  updateQueueRules: (newRules: QueueRuleConfig) => void;
  slaRules: SlaRuleConfig;
  updateSlaRules: (newRules: SlaRuleConfig) => void;

  createAuthorization: (data: Partial<PriorAuthorization>) => string;
  submitAuthorization: (id: string) => void;
  triggerAiVerification: (id: string) => Promise<void>;
  approveAuthorization: (id: string, reason?: string) => void;
  denyAuthorization: (id: string, reason: string) => void;
  requestAdditionalInfo: (id: string, message: string) => void;
  resubmitAuthorization: (id: string, newDocument?: AuthDocument) => void;
  scheduleTreatment: (id: string, date: string) => void;
  appealDenial: (id: string, justification: string) => void;
  uploadDocumentToAuth: (id: string, doc: Omit<AuthDocument, 'id' | 'authorizationId' | 'uploadTimestamp' | 'verificationStatus'>) => void;
  recalculateQueue: () => void;
}

const AuthFlowContext = createContext<AuthFlowContextType | undefined>(undefined);

export const AuthFlowProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authInitializing, setAuthInitializing] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentRole, setCurrentRole] = useState<UserRole>('PATIENT');

  const [authorizations, setAuthorizations] = useState<PriorAuthorization[]>([]);
  const [selectedAuthId, setSelectedAuthId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [queueRules, setQueueRules] = useState<QueueRuleConfig>(INITIAL_QUEUE_RULES);
  const [slaRules, setSlaRules] = useState<SlaRuleConfig>(INITIAL_SLA_RULES);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await AuthService.fetchNotifications();
      setNotifications(data.items);
      setUnreadNotificationCount(data.unreadCount);
    } catch {
      // Errors handled silently if session expires
    }
  }, []);

  const loadProtectedData = useCallback(async (role: UserRole) => {
    try {
      const [authList] = await Promise.all([
        AuthService.fetchAuthorizations(),
        loadNotifications()
      ]);
      setAuthorizations(authList);
      if (authList.length > 0) {
        setSelectedAuthId(prev => prev || authList[0].id);
      }
      if (role === 'ADMIN') {
        const logs = await AuthService.fetchAuditLogs();
        setAuditLogs(logs);
      }
    } catch {
      // Errors handled silently if session expires
    }
  }, [loadNotifications]);

  // Attempt silent cookie-based session hydration on app load
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const refreshed = await AuthService.refreshSession();
        if (!active) return;
        if (refreshed?.token && refreshed.user) {
          setAuthToken(refreshed.token);
          setCurrentUser(refreshed.user);
          setCurrentRole(refreshed.user.role);
          setIsAuthenticated(true);
          await loadProtectedData(refreshed.user.role);
        } else {
          setIsAuthenticated(false);
          setCurrentUser(null);
          setNotifications([]);
          setUnreadNotificationCount(0);
        }
      } finally {
        if (active) setAuthInitializing(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadProtectedData]);

  // Poll persisted notifications every 45 seconds while authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    const timer = window.setInterval(() => {
      void loadNotifications();
    }, 45000);
    return () => window.clearInterval(timer);
  }, [isAuthenticated, loadNotifications]);

  const authenticateSession = useCallback((token: string, user: User, role: UserRole) => {
    AuthService.setSession(token, user);
    setAuthToken(token);
    setCurrentUser(user);
    setCurrentRole(role);
    setIsAuthenticated(true);
    void loadProtectedData(role);
  }, [loadProtectedData]);

  const refreshUserSession = useCallback(async () => {
    const me = await AuthService.getMe();
    setCurrentUser(me);
    setCurrentRole(me.role);
  }, []);

  const dismissWelcomeBanner = useCallback(async () => {
    try {
      const res = await AuthService.dismissWelcomeBanner();
      setCurrentUser(prev =>
        prev
          ? { ...prev, showWelcome: false, welcomeShownAt: res.welcomeShownAt }
          : prev
      );
    } catch {
      // Keep banner visible if persisting dismissal failed
    }
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    await AuthService.logout();
    setAuthToken(null);
    setCurrentUser(null);
    setIsAuthenticated(false);
    setAuthorizations([]);
    setAuditLogs([]);
    setNotifications([]);
    setUnreadNotificationCount(0);
    setSelectedAuthId(null);
  }, []);

  const refreshAuditLogs = useCallback(async () => {
    if (currentRole !== 'ADMIN') return;
    const logs = await AuthService.fetchAuditLogs();
    setAuditLogs(logs);
  }, [currentRole]);

  const actorDisplayName = currentUser ? `${currentUser.firstName} ${currentUser.lastName}` : 'System';

  const persistAuthorizationUpdate = useCallback((updated: PriorAuthorization) => {
    void AuthService.updateAuthorizationApi(updated.id, updated)
      .then(() => loadNotifications())
      .catch(() => {});
  }, [loadNotifications]);

  const recalculateQueue = useCallback(() => {
    setAuthorizations(prev =>
      prev.map(pa => {
        const totalScore = Math.min(
          100,
          Number((
            pa.urgencyScore * queueRules.urgencyWeight * 2.5 +
            pa.waitingTimeScore * queueRules.waitingTimeWeight * 2.5 +
            pa.appointmentProximityScore * queueRules.appointmentProximityWeight * 2.5 +
            pa.slaUrgencyScore * queueRules.slaUrgencyWeight * 2.5
          ).toFixed(1))
        );
        let priorityLevel: 'HIGH' | 'MEDIUM' | 'NORMAL' = 'NORMAL';
        if (totalScore >= queueRules.highPriorityThreshold) priorityLevel = 'HIGH';
        else if (totalScore >= queueRules.mediumPriorityThreshold) priorityLevel = 'MEDIUM';
        return { ...pa, priorityScore: totalScore, priority: priorityLevel };
      })
    );
  }, [queueRules]);

  const updateQueueRules = useCallback((newRules: QueueRuleConfig) => {
    setQueueRules(newRules);
    if (currentRole === 'ADMIN') {
      void AuthService.updateAdminSettings({ queueRules: newRules });
    }
  }, [currentRole]);

  const updateSlaRules = useCallback((newRules: SlaRuleConfig) => {
    setSlaRules(newRules);
    if (currentRole === 'ADMIN') {
      void AuthService.updateAdminSettings({ slaRules: newRules });
    }
  }, [currentRole]);

  const createAuthorization = useCallback((data: Partial<PriorAuthorization>): string => {
    const nextIndex = authorizations.length + 10011;
    const paNum = `PA-${nextIndex}`;
    const id = `pa-${Date.now()}`;

    const newAuth: PriorAuthorization = {
      id,
      paNumber: paNum,
      patientId: data.patientId || 'pt-1',
      patientName: data.patientName || 'Patient Record',
      patientMrn: data.patientMrn || 'MRN-88401',
      patientDob: data.patientDob || '1980-01-01',
      doctorId: currentUser?.id || 'doc-1',
      doctorName: actorDisplayName,
      hospitalId: data.hospitalId || 'h-1',
      hospitalName: data.hospitalName || 'MetroHealth Academic Medical Center',
      insuranceProviderId: data.insuranceProviderId || 'p-1',
      insuranceProviderName: data.insuranceProviderName || 'Apex Care National Health Plan',
      policyNumber: data.policyNumber || 'POL-APX-839210',
      diagnosisCode: data.diagnosisCode || 'M23.22',
      diagnosisDescription: data.diagnosisDescription || 'Clinical indication',
      procedureCode: data.procedureCode || '29881',
      procedureName: data.procedureName || 'Clinical procedure',
      treatmentType: data.treatmentType || 'Outpatient Procedure',
      clinicalJustification: data.clinicalJustification || 'Clinical justification documented by provider.',
      urgency: data.urgency || 'ROUTINE',
      status: 'DRAFT',
      priority: 'NORMAL',
      priorityScore: 30.0,
      urgencyScore: data.urgency === 'EMERGENCY' ? 35 : data.urgency === 'URGENT' ? 25 : 12,
      waitingTimeScore: 5.0,
      appointmentProximityScore: 10.0,
      slaUrgencyScore: 8.0,
      requestedDate: new Date().toISOString(),
      appointmentDate: data.appointmentDate,
      slaDeadline: new Date(Date.now() + (data.urgency === 'EMERGENCY' ? 6 : data.urgency === 'URGENT' ? 24 : 48) * 3600000).toISOString(),
      slaBreached: false,
      documents: data.documents || [],
      statusHistory: [
        {
          id: `sh-${Date.now()}`,
          newStatus: 'DRAFT',
          changedBy: actorDisplayName,
          timestamp: new Date().toISOString()
        }
      ]
    };

    setAuthorizations(prev => [newAuth, ...prev]);
    setSelectedAuthId(id);
    void AuthService.createAuthorizationApi(newAuth)
      .then(() => loadNotifications())
      .catch(() => {});
    return id;
  }, [authorizations.length, currentUser, actorDisplayName, loadNotifications]);

  const submitAuthorization = useCallback((id: string) => {
    setAuthorizations(prev =>
      prev.map(a => {
        if (a.id !== id) return a;
        const updated: PriorAuthorization = {
          ...a,
          status: 'SUBMITTED',
          statusHistory: [
            ...a.statusHistory,
            {
              id: `sh-${Date.now()}`,
              oldStatus: a.status,
              newStatus: 'SUBMITTED',
              changedBy: actorDisplayName,
              timestamp: new Date().toISOString()
            }
          ]
        };
        persistAuthorizationUpdate(updated);
        return updated;
      })
    );
  }, [actorDisplayName, persistAuthorizationUpdate]);

  const triggerAiVerification = useCallback(async (id: string) => {
    setAuthorizations(prev =>
      prev.map(a =>
        a.id === id
          ? {
              ...a,
              status: 'AI_VALIDATION',
              statusHistory: [
                ...a.statusHistory,
                {
                  id: `sh-${Date.now()}`,
                  oldStatus: a.status,
                  newStatus: 'AI_VALIDATION',
                  changedBy: 'AuthFlow AI Verification Service',
                  timestamp: new Date().toISOString()
                }
              ]
            }
          : a
      )
    );

    await new Promise(r => setTimeout(r, 900));

    setAuthorizations(prev =>
      prev.map(a => {
        if (a.id !== id) return a;
        const hasPrescription = a.documents.some(d => d.documentType === 'PRESCRIPTION');
        const hasClinicalNotes = a.documents.some(d => d.documentType === 'CLINICAL_JUSTIFICATION' || d.documentType === 'DIAGNOSIS_REPORT');
        const hasImaging = a.documents.some(d => d.documentType === 'IMAGING_REPORT');

        const missingDocs: string[] = [];
        if (!hasPrescription) missingDocs.push('Physician Prescription & Order Form');
        if (!hasClinicalNotes) missingDocs.push('Comprehensive Clinical Progress Note');
        if (['92928', '29881', '72148'].includes(a.procedureCode) && !hasImaging) {
          missingDocs.push('Diagnostic Imaging Report (MRI or Angiography)');
        }

        const isComplete = missingDocs.length === 0;
        const compScore = isComplete ? 0.96 : Number((0.5 + a.documents.length * 0.15).toFixed(2));
        const nextStatus: AuthorizationStatus = isComplete ? 'READY_FOR_REVIEW' : 'ADDITIONAL_INFORMATION_REQUIRED';

        const updated: PriorAuthorization = {
          ...a,
          status: nextStatus,
          documents: a.documents.map(d => ({
            ...d,
            verificationStatus: 'VERIFIED',
            extractedData: {
              patientName: a.patientName,
              mrn: a.patientMrn,
              procedureCode: a.procedureCode,
              isMatch: true,
              confidence: 0.95
            }
          })),
          aiSummary: {
            completenessStatus: isComplete ? 'COMPLETE' : 'ACTION_REQUIRED',
            completenessScore: compScore,
            missingDocuments: missingDocs,
            inconsistencies: [],
            summary: isComplete
              ? `Intake verification passed. All clinical criteria, ICD-10 (${a.diagnosisCode}) and CPT (${a.procedureCode}) documentation match claim metadata.`
              : `AI completeness audit flagged missing clinical records: ${missingDocs.join(', ')}.`,
            recommendedChecklist: [
              `Verify ${a.procedureName} diagnosis alignment`,
              'Confirm policy coverage active for date of service'
            ]
          },
          statusHistory: [
            ...a.statusHistory,
            {
              id: `sh-${Date.now()}`,
              oldStatus: 'AI_VALIDATION',
              newStatus: nextStatus,
              changedBy: 'AuthFlow AI Verification Service',
              reason: isComplete ? 'AI intake validation completed successfully' : 'Missing clinical documentation flagged',
              timestamp: new Date().toISOString()
            }
          ]
        };
        persistAuthorizationUpdate(updated);
        return updated;
      })
    );
  }, [persistAuthorizationUpdate]);

  const approveAuthorization = useCallback((id: string, reason?: string) => {
    const decisionReason = reason || 'Meets evidence-based medical necessity clinical guidelines';
    setAuthorizations(prev =>
      prev.map(a => {
        if (a.id !== id) return a;
        const updated: PriorAuthorization = {
          ...a,
          status: 'APPROVED',
          decisionReason,
          assignedReviewerName: actorDisplayName,
          statusHistory: [
            ...a.statusHistory,
            {
              id: `sh-${Date.now()}`,
              oldStatus: a.status,
              newStatus: 'APPROVED',
              changedBy: actorDisplayName,
              reason: decisionReason,
              timestamp: new Date().toISOString()
            }
          ]
        };
        persistAuthorizationUpdate(updated);
        return updated;
      })
    );
  }, [actorDisplayName, persistAuthorizationUpdate]);

  const denyAuthorization = useCallback((id: string, reason: string) => {
    setAuthorizations(prev =>
      prev.map(a => {
        if (a.id !== id) return a;
        const updated: PriorAuthorization = {
          ...a,
          status: 'DENIED',
          decisionReason: reason,
          assignedReviewerName: actorDisplayName,
          statusHistory: [
            ...a.statusHistory,
            {
              id: `sh-${Date.now()}`,
              oldStatus: a.status,
              newStatus: 'DENIED',
              changedBy: actorDisplayName,
              reason,
              timestamp: new Date().toISOString()
            }
          ]
        };
        persistAuthorizationUpdate(updated);
        return updated;
      })
    );
  }, [actorDisplayName, persistAuthorizationUpdate]);

  const requestAdditionalInfo = useCallback((id: string, message: string) => {
    setAuthorizations(prev =>
      prev.map(a => {
        if (a.id !== id) return a;
        const updated: PriorAuthorization = {
          ...a,
          status: 'ADDITIONAL_INFORMATION_REQUIRED',
          additionalInfoRequested: message,
          assignedReviewerName: actorDisplayName,
          statusHistory: [
            ...a.statusHistory,
            {
              id: `sh-${Date.now()}`,
              oldStatus: a.status,
              newStatus: 'ADDITIONAL_INFORMATION_REQUIRED',
              changedBy: actorDisplayName,
              reason: message,
              timestamp: new Date().toISOString()
            }
          ]
        };
        persistAuthorizationUpdate(updated);
        return updated;
      })
    );
  }, [actorDisplayName, persistAuthorizationUpdate]);

  const resubmitAuthorization = useCallback((id: string, newDocument?: AuthDocument) => {
    setAuthorizations(prev =>
      prev.map(a => {
        if (a.id !== id) return a;
        const updated: PriorAuthorization = {
          ...a,
          status: 'RESUBMITTED',
          documents: newDocument ? [...a.documents, newDocument] : a.documents,
          statusHistory: [
            ...a.statusHistory,
            {
              id: `sh-${Date.now()}`,
              oldStatus: a.status,
              newStatus: 'RESUBMITTED',
              changedBy: actorDisplayName,
              reason: 'Supplemental documentation and clinical response attached',
              timestamp: new Date().toISOString()
            }
          ]
        };
        persistAuthorizationUpdate(updated);
        return updated;
      })
    );
  }, [actorDisplayName, persistAuthorizationUpdate]);

  const scheduleTreatment = useCallback((id: string, date: string) => {
    setAuthorizations(prev =>
      prev.map(a => {
        if (a.id !== id) return a;
        const updated: PriorAuthorization = {
          ...a,
          status: 'SCHEDULED',
          appointmentDate: date,
          statusHistory: [
            ...a.statusHistory,
            {
              id: `sh-${Date.now()}`,
              oldStatus: a.status,
              newStatus: 'SCHEDULED',
              changedBy: actorDisplayName,
              reason: `Appointment confirmed for ${date}`,
              timestamp: new Date().toISOString()
            }
          ]
        };
        persistAuthorizationUpdate(updated);
        return updated;
      })
    );
  }, [actorDisplayName, persistAuthorizationUpdate]);

  const appealDenial = useCallback((id: string, justification: string) => {
    setAuthorizations(prev =>
      prev.map(a => {
        if (a.id !== id) return a;
        const updated: PriorAuthorization = {
          ...a,
          status: 'APPEALED',
          clinicalJustification: `${a.clinicalJustification}\n\n[APPEAL ADDENDUM]: ${justification}`,
          statusHistory: [
            ...a.statusHistory,
            {
              id: `sh-${Date.now()}`,
              oldStatus: a.status,
              newStatus: 'APPEALED',
              changedBy: actorDisplayName,
              reason: justification,
              timestamp: new Date().toISOString()
            }
          ]
        };
        persistAuthorizationUpdate(updated);
        return updated;
      })
    );
  }, [actorDisplayName, persistAuthorizationUpdate]);

  const uploadDocumentToAuth = useCallback((
    id: string,
    doc: Omit<AuthDocument, 'id' | 'authorizationId' | 'uploadTimestamp' | 'verificationStatus'>
  ) => {
    const newDoc: AuthDocument = {
      ...doc,
      id: `doc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      authorizationId: id,
      uploadTimestamp: new Date().toISOString(),
      verificationStatus: 'PENDING',
      extractedData: { isMatch: true, confidence: 0.94 }
    };

    setAuthorizations(prev =>
      prev.map(a => {
        if (a.id !== id) return a;
        const updated = { ...a, documents: [...a.documents, newDoc] };
        persistAuthorizationUpdate(updated);
        return updated;
      })
    );
  }, [persistAuthorizationUpdate]);

  const markNotificationAsRead = useCallback(async (id: string) => {
    try {
      const res = await AuthService.markNotificationRead(id);
      setNotifications(prev => {
        const next = prev.map(n =>
          n.id === id ? { ...n, isRead: true, readAt: res.readAt } : n
        );
        setUnreadNotificationCount(next.filter(n => !n.isRead).length);
        return next;
      });
    } catch {
      // Leave state unchanged if backend rejects or fails
    }
  }, []);

  const markAllNotificationsAsRead = useCallback(async () => {
    try {
      await AuthService.markAllNotificationsRead();
      const now = new Date().toISOString();
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true, readAt: n.readAt || now })));
      setUnreadNotificationCount(0);
    } catch {
      // Leave state unchanged if backend rejects or fails
    }
  }, []);

  const selectedAuth = authorizations.find(a => a.id === selectedAuthId) || authorizations[0] || null;

  return (
    <AuthFlowContext.Provider
      value={{
        currentUser,
        currentRole,
        isAuthenticated,
        authInitializing,
        authToken,
        authenticateSession,
        refreshUserSession,
        dismissWelcomeBanner,
        logout,
        authorizations,
        selectedAuth,
        setSelectedAuthId,
        notifications,
        unreadNotificationCount,
        loadNotifications,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        auditLogs,
        refreshAuditLogs,
        queueRules,
        updateQueueRules,
        slaRules,
        updateSlaRules,
        createAuthorization,
        submitAuthorization,
        triggerAiVerification,
        approveAuthorization,
        denyAuthorization,
        requestAdditionalInfo,
        resubmitAuthorization,
        scheduleTreatment,
        appealDenial,
        uploadDocumentToAuth,
        recalculateQueue
      }}
    >
      {children}
    </AuthFlowContext.Provider>
  );
};

export const useAuthFlow = () => {
  const context = useContext(AuthFlowContext);
  if (!context) {
    throw new Error('useAuthFlow must be used within an AuthFlowProvider');
  }
  return context;
};
