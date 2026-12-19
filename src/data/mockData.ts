import { PriorAuthorization, Patient, Hospital, InsuranceProvider, QueueRuleConfig, SlaRuleConfig, AuditLogEntry, AppNotification } from '../types';

export const INITIAL_PATIENTS: Patient[] = [
  {
    id: 'pt-1',
    userId: 'u-pat-1',
    name: 'Eleanor Brooks',
    mrn: 'MRN-88401',
    dateOfBirth: '1978-04-12',
    gender: 'Female',
    bloodGroup: 'O+',
    address: '42 Elm St, Springfield',
    policyNumber: 'POL-APX-839210',
    payerName: 'Apex Care National Health Plan',
    emergencyContact: 'Thomas Brooks (Spouse) +1 555-301-9988'
  },
  {
    id: 'pt-2',
    userId: 'u-pat-2',
    name: 'David Kim',
    mrn: 'MRN-90218',
    dateOfBirth: '1985-09-23',
    gender: 'Male',
    bloodGroup: 'A+',
    address: '15 Maple Ave, Springfield',
    policyNumber: 'POL-HBS-991823',
    payerName: 'Horizon Blue Shield Alliance',
    emergencyContact: 'Grace Kim (Sister) +1 555-301-9977'
  },
  {
    id: 'pt-3',
    userId: 'u-pat-3',
    name: 'Sarah Jenkins',
    mrn: 'MRN-77312',
    dateOfBirth: '1962-11-05',
    gender: 'Female',
    bloodGroup: 'B-',
    address: '89 Oak Ridge Rd, Springfield',
    policyNumber: 'POL-APX-839210',
    payerName: 'Apex Care National Health Plan',
    emergencyContact: 'Paul Jenkins (Son) +1 555-301-9966'
  },
  {
    id: 'pt-4',
    userId: 'u-pat-4',
    name: 'Miguel Santos',
    mrn: 'MRN-66104',
    dateOfBirth: '1992-02-18',
    gender: 'Male',
    bloodGroup: 'AB+',
    address: '304 Cedar Lane, Springfield',
    policyNumber: 'POL-HBS-991823',
    payerName: 'Horizon Blue Shield Alliance',
    emergencyContact: 'Lucia Santos (Mother) +1 555-301-9955'
  },
  {
    id: 'pt-5',
    userId: 'u-pat-5',
    name: 'Aisha Khan',
    mrn: 'MRN-55909',
    dateOfBirth: '1970-08-30',
    gender: 'Female',
    bloodGroup: 'O-',
    address: '512 Pinecrest Way, Springfield',
    policyNumber: 'POL-APX-839210',
    payerName: 'Apex Care National Health Plan',
    emergencyContact: 'Tariq Khan (Brother) +1 555-301-9944'
  }
];

export const INITIAL_HOSPITALS: Hospital[] = [
  {
    id: 'h-1',
    code: 'HOSP-METRO',
    name: 'MetroHealth Academic Medical Center',
    address: '742 Evergreen Terrace, Springfield',
    phone: '+1 (555) 234-5678'
  },
  {
    id: 'h-2',
    code: 'HOSP-SUMMIT',
    name: 'Summit Regional Healthcare Institute',
    address: '1088 Highland Blvd, Springfield',
    phone: '+1 (555) 876-5432'
  }
];

export const INITIAL_INSURANCE: InsuranceProvider[] = [
  {
    id: 'p-1',
    code: 'PAY-APEX',
    name: 'Apex Care National Health Plan',
    payerId: 'PAY-APEX-9921',
    supportPhone: '+1 (800) 555-0199'
  },
  {
    id: 'p-2',
    code: 'PAY-HORIZON',
    name: 'Horizon Blue Shield Alliance',
    payerId: 'PAY-HBS-4412',
    supportPhone: '+1 (800) 555-0288'
  }
];

export const INITIAL_QUEUE_RULES: QueueRuleConfig = {
  urgencyWeight: 0.35,
  waitingTimeWeight: 0.25,
  appointmentProximityWeight: 0.20,
  slaUrgencyWeight: 0.20,
  highPriorityThreshold: 70.0,
  mediumPriorityThreshold: 40.0
};

export const INITIAL_SLA_RULES: SlaRuleConfig = {
  emergencyHours: 6,
  urgentHours: 24,
  routineHours: 48
};

// Realistic time offsets
const now = new Date();
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600000).toISOString();
const hoursAhead = (h: number) => new Date(now.getTime() + h * 3600000).toISOString();
const daysAhead = (d: number) => new Date(now.getTime() + d * 86400000).toISOString();

export const INITIAL_AUTHORIZATIONS: PriorAuthorization[] = [
  {
    id: 'pa-10001',
    paNumber: 'PA-10001',
    patientId: 'pt-1',
    patientName: 'Eleanor Brooks',
    patientMrn: 'MRN-88401',
    patientDob: '1978-04-12',
    doctorId: 'u-doc-1',
    doctorName: 'Marcus Chen, MD',
    hospitalId: 'h-1',
    hospitalName: 'MetroHealth Academic Medical Center',
    insuranceProviderId: 'p-1',
    insuranceProviderName: 'Apex Care National Health Plan',
    policyNumber: 'POL-APX-839210',
    diagnosisCode: 'I25.10',
    diagnosisDescription: 'Atherosclerotic heart disease of native coronary artery',
    procedureCode: '92928',
    procedureName: 'Percutaneous Transcatheter Coronary Stent Placement',
    treatmentType: 'Cardiovascular Surgery',
    clinicalJustification: 'Patient exhibits recurrent angina (CCS Class III) refractory to dual antianginal therapy. Coronary angiography demonstrates critical 85% stenosis of mid-LAD.',
    urgency: 'URGENT',
    status: 'UNDER_REVIEW',
    priority: 'HIGH',
    priorityScore: 88.5,
    urgencyScore: 28.0,
    waitingTimeScore: 23.5,
    appointmentProximityScore: 19.0,
    slaUrgencyScore: 18.0,
    requestedDate: hoursAgo(18),
    appointmentDate: daysAhead(1),
    slaDeadline: hoursAhead(6),
    slaBreached: false,
    assignedReviewerName: 'Rebecca Miller, RN',
    documents: [
      {
        id: 'doc-101',
        authorizationId: 'pa-10001',
        uploadedBy: 'Marcus Chen, MD',
        documentType: 'PRESCRIPTION',
        fileName: 'Rx_CoronaryAngio_Intervention_Signed.pdf',
        fileSizeBytes: 420100,
        uploadTimestamp: hoursAgo(18),
        verificationStatus: 'VERIFIED',
        extractedData: {
          patientName: 'Eleanor Brooks',
          mrn: 'MRN-88401',
          procedureCode: '92928',
          isMatch: true,
          confidence: 0.98
        }
      },
      {
        id: 'doc-102',
        authorizationId: 'pa-10001',
        uploadedBy: 'Marcus Chen, MD',
        documentType: 'IMAGING_REPORT',
        fileName: 'LAD_Angiography_Catheterization_Report.pdf',
        fileSizeBytes: 1890000,
        uploadTimestamp: hoursAgo(18),
        verificationStatus: 'VERIFIED',
        extractedData: {
          patientName: 'Eleanor Brooks',
          mrn: 'MRN-88401',
          diagnosisCode: 'I25.10',
          isMatch: true,
          confidence: 0.94
        }
      },
      {
        id: 'doc-103',
        authorizationId: 'pa-10001',
        uploadedBy: 'Marcus Chen, MD',
        documentType: 'CLINICAL_JUSTIFICATION',
        fileName: 'Cardiology_Consult_ProgressNotes.pdf',
        fileSizeBytes: 650000,
        uploadTimestamp: hoursAgo(17),
        verificationStatus: 'VERIFIED',
        extractedData: {
          patientName: 'Eleanor Brooks',
          mrn: 'MRN-88401',
          isMatch: true,
          confidence: 0.96
        }
      }
    ],
    aiSummary: {
      completenessStatus: 'COMPLETE',
      completenessScore: 0.95,
      missingDocuments: [],
      inconsistencies: [],
      summary: 'Clinical documentation satisfies Level 1 Interventional Cardiology guidelines. Angiography confirms >70% LAD occlusion meeting payer criteria CP-CARD-02. Urgency: Urgent (SLA deadline within 6 hours).',
      recommendedChecklist: [
        'Confirm antiplatelet regimen pre-op prescription',
        'Verify hospital inpatient admission pre-authorization'
      ]
    },
    statusHistory: [
      { id: 'sh-1', newStatus: 'SUBMITTED', changedBy: 'Dr. Marcus Chen', timestamp: hoursAgo(18) },
      { id: 'sh-2', oldStatus: 'SUBMITTED', newStatus: 'AI_VALIDATION', changedBy: 'AuthFlow AI Engine', timestamp: hoursAgo(18) },
      { id: 'sh-3', oldStatus: 'AI_VALIDATION', newStatus: 'READY_FOR_REVIEW', changedBy: 'AuthFlow AI Engine', timestamp: hoursAgo(17) },
      { id: 'sh-4', oldStatus: 'READY_FOR_REVIEW', newStatus: 'UNDER_REVIEW', changedBy: 'Rebecca Miller, RN', timestamp: hoursAgo(12) }
    ]
  },
  {
    id: 'pa-10002',
    paNumber: 'PA-10002',
    patientId: 'pt-2',
    patientName: 'David Kim',
    patientMrn: 'MRN-90218',
    patientDob: '1985-09-23',
    doctorId: 'u-doc-2',
    doctorName: 'Sofia Alvarez, MD',
    hospitalId: 'h-2',
    hospitalName: 'Summit Regional Healthcare Institute',
    insuranceProviderId: 'p-2',
    insuranceProviderName: 'Horizon Blue Shield Alliance',
    policyNumber: 'POL-HBS-991823',
    diagnosisCode: 'M23.22',
    diagnosisDescription: 'Derangement of meniscus due to old tear or injury, right knee',
    procedureCode: '29881',
    procedureName: 'Arthroscopy, knee, surgical; with meniscectomy',
    treatmentType: 'Outpatient Orthopedic Procedure',
    clinicalJustification: 'Persistent knee locking and pain despite 8-week conservative physical therapy. MRI exhibits medial meniscus radial tear.',
    urgency: 'ROUTINE',
    status: 'ADDITIONAL_INFORMATION_REQUIRED',
    priority: 'MEDIUM',
    priorityScore: 54.0,
    urgencyScore: 15.0,
    waitingTimeScore: 18.0,
    appointmentProximityScore: 11.0,
    slaUrgencyScore: 10.0,
    requestedDate: hoursAgo(30),
    appointmentDate: daysAhead(5),
    slaDeadline: hoursAhead(18),
    slaBreached: false,
    assignedReviewerName: 'Gregory Hastings, MD',
    additionalInfoRequested: 'Please provide physical therapy attendance log and dated treatment notes showing completion of minimum 6 weeks supervised therapy.',
    documents: [
      {
        id: 'doc-201',
        authorizationId: 'pa-10002',
        uploadedBy: 'Sofia Alvarez, MD',
        documentType: 'PRESCRIPTION',
        fileName: 'Surgical_Recommendation_Meniscectomy.pdf',
        fileSizeBytes: 310000,
        uploadTimestamp: hoursAgo(30),
        verificationStatus: 'VERIFIED',
        extractedData: {
          patientName: 'David Kim',
          mrn: 'MRN-90218',
          procedureCode: '29881',
          isMatch: true,
          confidence: 0.95
        }
      },
      {
        id: 'doc-202',
        authorizationId: 'pa-10002',
        uploadedBy: 'Sofia Alvarez, MD',
        documentType: 'IMAGING_REPORT',
        fileName: 'Right_Knee_MRI_Study.pdf',
        fileSizeBytes: 2400000,
        uploadTimestamp: hoursAgo(30),
        verificationStatus: 'VERIFIED',
        extractedData: {
          patientName: 'David Kim',
          mrn: 'MRN-90218',
          isMatch: true,
          confidence: 0.92
        }
      }
    ],
    aiSummary: {
      completenessStatus: 'ACTION_REQUIRED',
      completenessScore: 0.72,
      missingDocuments: ['Physical Therapy Progress Log & Discharge Summary'],
      inconsistencies: [],
      summary: 'MRI confirms tear, but Horizon policy POL-ORTHO-09 mandates documented failure of conservative physical therapy before surgical arthroscopy approval.',
      recommendedChecklist: [
        'Request certified physical therapy clinic attendance log',
        'Verify patient pain score progression (VAS > 6)'
      ]
    },
    statusHistory: [
      { id: 'sh-20', newStatus: 'SUBMITTED', changedBy: 'Dr. Sofia Alvarez', timestamp: hoursAgo(30) },
      { id: 'sh-21', oldStatus: 'SUBMITTED', newStatus: 'UNDER_REVIEW', changedBy: 'Gregory Hastings, MD', timestamp: hoursAgo(24) },
      { id: 'sh-22', oldStatus: 'UNDER_REVIEW', newStatus: 'ADDITIONAL_INFORMATION_REQUIRED', changedBy: 'Gregory Hastings, MD', reason: 'Missing PT session attendance proof', timestamp: hoursAgo(10) }
    ]
  },
  {
    id: 'pa-10003',
    paNumber: 'PA-10003',
    patientId: 'pt-3',
    patientName: 'Sarah Jenkins',
    patientMrn: 'MRN-77312',
    patientDob: '1962-11-05',
    doctorId: 'u-doc-1',
    doctorName: 'Marcus Chen, MD',
    hospitalId: 'h-1',
    hospitalName: 'MetroHealth Academic Medical Center',
    insuranceProviderId: 'p-1',
    insuranceProviderName: 'Apex Care National Health Plan',
    policyNumber: 'POL-APX-839210',
    diagnosisCode: 'C50.912',
    diagnosisDescription: 'Malignant neoplasm of unspecified site of left female breast',
    procedureCode: '77301',
    procedureName: 'Intensity Modulated Radiotherapy Plan (IMRT)',
    treatmentType: 'Oncology Radiation',
    clinicalJustification: 'Stage IIA invasive ductal carcinoma post-lumpectomy. IMRT required to spare left anterior descending coronary artery from excess cardiac radiation.',
    urgency: 'URGENT',
    status: 'APPROVED',
    priority: 'HIGH',
    priorityScore: 78.0,
    urgencyScore: 28.0,
    waitingTimeScore: 20.0,
    appointmentProximityScore: 16.0,
    slaUrgencyScore: 14.0,
    requestedDate: hoursAgo(40),
    appointmentDate: daysAhead(3),
    slaDeadline: hoursAgo(16),
    slaBreached: false,
    assignedReviewerName: 'Rebecca Miller, RN',
    decisionReason: 'Clinical justification and cardiac risk dosimetry rationale satisfy NCCN radiation oncology clinical criteria CP-RAD-12.',
    documents: [
      {
        id: 'doc-301',
        authorizationId: 'pa-10003',
        uploadedBy: 'Marcus Chen, MD',
        documentType: 'DIAGNOSIS_REPORT',
        fileName: 'Histopathology_Lumpectomy_Margins.pdf',
        fileSizeBytes: 520000,
        uploadTimestamp: hoursAgo(40),
        verificationStatus: 'VERIFIED'
      },
      {
        id: 'doc-302',
        authorizationId: 'pa-10003',
        uploadedBy: 'Marcus Chen, MD',
        documentType: 'CLINICAL_JUSTIFICATION',
        fileName: 'IMRT_Dosimetry_Heart_Sparing_Analysis.pdf',
        fileSizeBytes: 980000,
        uploadTimestamp: hoursAgo(40),
        verificationStatus: 'VERIFIED'
      }
    ],
    statusHistory: [
      { id: 'sh-30', newStatus: 'SUBMITTED', changedBy: 'Dr. Marcus Chen', timestamp: hoursAgo(40) },
      { id: 'sh-31', oldStatus: 'SUBMITTED', newStatus: 'UNDER_REVIEW', changedBy: 'Rebecca Miller, RN', timestamp: hoursAgo(30) },
      { id: 'sh-32', oldStatus: 'UNDER_REVIEW', newStatus: 'APPROVED', changedBy: 'Rebecca Miller, RN', reason: 'Meets medical necessity criteria', timestamp: hoursAgo(20) }
    ]
  },
  {
    id: 'pa-10004',
    paNumber: 'PA-10004',
    patientId: 'pt-4',
    patientName: 'Miguel Santos',
    patientMrn: 'MRN-66104',
    patientDob: '1992-02-18',
    doctorId: 'u-doc-2',
    doctorName: 'Sofia Alvarez, MD',
    hospitalId: 'h-2',
    hospitalName: 'Summit Regional Healthcare Institute',
    insuranceProviderId: 'p-2',
    insuranceProviderName: 'Horizon Blue Shield Alliance',
    policyNumber: 'POL-HBS-991823',
    diagnosisCode: 'M54.5',
    diagnosisDescription: 'Low back pain with lumbar radiculopathy L4-L5',
    procedureCode: '72148',
    procedureName: 'Magnetic Resonance Imaging (MRI) Lumbar Spine without Contrast',
    treatmentType: 'Diagnostic Imaging',
    clinicalJustification: 'Progressive right lower extremity numbness and positive straight leg raise test. 6-week conservative NSAID trial without relief.',
    urgency: 'ROUTINE',
    status: 'READY_FOR_REVIEW',
    priority: 'NORMAL',
    priorityScore: 32.5,
    urgencyScore: 12.0,
    waitingTimeScore: 10.0,
    appointmentProximityScore: 5.5,
    slaUrgencyScore: 5.0,
    requestedDate: hoursAgo(10),
    appointmentDate: daysAhead(7),
    slaDeadline: hoursAhead(38),
    slaBreached: false,
    documents: [
      {
        id: 'doc-401',
        authorizationId: 'pa-10004',
        uploadedBy: 'Sofia Alvarez, MD',
        documentType: 'PRESCRIPTION',
        fileName: 'MRI_Lumbar_Spine_Requisition.pdf',
        fileSizeBytes: 280000,
        uploadTimestamp: hoursAgo(10),
        verificationStatus: 'VERIFIED'
      }
    ],
    aiSummary: {
      completenessStatus: 'COMPLETE',
      completenessScore: 0.91,
      missingDocuments: [],
      inconsistencies: [],
      summary: 'Intake criteria satisfied. Radiculopathy documented with positive physical signs. Ready for reviewer queue assignment.',
      recommendedChecklist: ['Verify no pacemaker or ferromagnetic contraindications']
    },
    statusHistory: [
      { id: 'sh-40', newStatus: 'SUBMITTED', changedBy: 'Dr. Sofia Alvarez', timestamp: hoursAgo(10) },
      { id: 'sh-41', oldStatus: 'SUBMITTED', newStatus: 'READY_FOR_REVIEW', changedBy: 'AuthFlow AI Engine', timestamp: hoursAgo(9) }
    ]
  },
  {
    id: 'pa-10005',
    paNumber: 'PA-10005',
    patientId: 'pt-5',
    patientName: 'Aisha Khan',
    patientMrn: 'MRN-55909',
    patientDob: '1970-08-30',
    doctorId: 'u-doc-1',
    doctorName: 'Marcus Chen, MD',
    hospitalId: 'h-1',
    hospitalName: 'MetroHealth Academic Medical Center',
    insuranceProviderId: 'p-1',
    insuranceProviderName: 'Apex Care National Health Plan',
    policyNumber: 'POL-APX-839210',
    diagnosisCode: 'R07.89',
    diagnosisDescription: 'Other chest pain, non-cardiac etiology suspected',
    procedureCode: '93306',
    procedureName: 'Echocardiography, transthoracic, real-time with image documentation',
    treatmentType: 'Diagnostic Cardiology',
    clinicalJustification: 'Atypical chest discomfort upon heavy exertion in patient with normal baseline ECG.',
    urgency: 'ROUTINE',
    status: 'DENIED',
    priority: 'NORMAL',
    priorityScore: 25.0,
    urgencyScore: 10.0,
    waitingTimeScore: 8.0,
    appointmentProximityScore: 4.0,
    slaUrgencyScore: 3.0,
    requestedDate: hoursAgo(48),
    slaDeadline: hoursAgo(24),
    slaBreached: false,
    assignedReviewerName: 'Rebecca Miller, RN',
    decisionReason: 'Does not satisfy clinical policy CP-ECHO-04. Atypical symptoms without pathological ECG, enzyme abnormalities, or murmur do not meet coverage guidelines for routine resting echocardiogram.',
    documents: [],
    statusHistory: [
      { id: 'sh-50', newStatus: 'SUBMITTED', changedBy: 'Dr. Marcus Chen', timestamp: hoursAgo(48) },
      { id: 'sh-51', oldStatus: 'SUBMITTED', newStatus: 'DENIED', changedBy: 'Rebecca Miller, RN', reason: 'Insufficient clinical indications', timestamp: hoursAgo(24) }
    ]
  },
  {
    id: 'pa-10010',
    paNumber: 'PA-10010',
    patientId: 'pt-5',
    patientName: 'Aisha Khan',
    patientMrn: 'MRN-55909',
    patientDob: '1970-08-30',
    doctorId: 'u-doc-1',
    doctorName: 'Marcus Chen, MD',
    hospitalId: 'h-1',
    hospitalName: 'MetroHealth Academic Medical Center',
    insuranceProviderId: 'p-1',
    insuranceProviderName: 'Apex Care National Health Plan',
    policyNumber: 'POL-APX-839210',
    diagnosisCode: 'I71.01',
    diagnosisDescription: 'Dissection of thoracic aorta',
    procedureCode: '33880',
    procedureName: 'Endovascular Repair of Descending Thoracic Aorta (TEVAR)',
    treatmentType: 'Emergency Vascular Intervention',
    clinicalJustification: 'Acute complicated Type B aortic dissection with renal malperfusion. Immediate TEVAR required.',
    urgency: 'EMERGENCY',
    status: 'UNDER_REVIEW',
    priority: 'HIGH',
    priorityScore: 98.5,
    urgencyScore: 35.0,
    waitingTimeScore: 24.5,
    appointmentProximityScore: 19.5,
    slaUrgencyScore: 19.5,
    requestedDate: hoursAgo(9),
    appointmentDate: hoursAhead(4),
    slaDeadline: hoursAgo(3),
    slaBreached: true,
    assignedReviewerName: 'Rebecca Miller, RN',
    documents: [
      {
        id: 'doc-1001',
        authorizationId: 'pa-10010',
        uploadedBy: 'Marcus Chen, MD',
        documentType: 'IMAGING_REPORT',
        fileName: 'CTA_Aorta_Dissection_Stat.pdf',
        fileSizeBytes: 3400000,
        uploadTimestamp: hoursAgo(9),
        verificationStatus: 'VERIFIED'
      }
    ],
    statusHistory: [
      { id: 'sh-100', newStatus: 'SUBMITTED', changedBy: 'Dr. Marcus Chen', timestamp: hoursAgo(9) },
      { id: 'sh-101', oldStatus: 'SUBMITTED', newStatus: 'UNDER_REVIEW', changedBy: 'Rebecca Miller, RN', timestamp: hoursAgo(7) }
    ]
  }
];

export const INITIAL_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'notif-1',
    targetRole: 'DOCTOR',
    title: 'Additional Information Requested',
    message: 'Horizon Blue Shield requested physical therapy notes for PA-10002 (David Kim).',
    type: 'ACTION_REQUIRED',
    referencePaNumber: 'PA-10002',
    isRead: false,
    createdAt: hoursAgo(1)
  },
  {
    id: 'notif-2',
    targetRole: 'PATIENT',
    title: 'Prior Authorization Approved!',
    message: 'Your authorization PA-10003 for IMRT Radiation Therapy has been approved.',
    type: 'STATUS_UPDATE',
    referencePaNumber: 'PA-10003',
    isRead: false,
    createdAt: hoursAgo(4)
  },
  {
    id: 'notif-3',
    targetRole: 'INSURANCE_REVIEWER',
    title: 'Approaching SLA Alert',
    message: 'Case PA-10001 (Eleanor Brooks - Coronary Stent) deadline expires in 6 hours.',
    type: 'SLA_WARNING',
    referencePaNumber: 'PA-10001',
    isRead: false,
    createdAt: hoursAgo(2)
  },
  {
    id: 'notif-4',
    targetRole: 'ADMIN',
    title: 'Emergency Case SLA Breach',
    message: 'Emergency request PA-10010 has breached the 6-hour response guarantee.',
    type: 'SYSTEM_ALERT',
    referencePaNumber: 'PA-10010',
    isRead: false,
    createdAt: hoursAgo(3)
  }
];

export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'aud-1',
    userName: 'Marcus Chen, MD',
    role: 'DOCTOR',
    action: 'CREATE_AUTHORIZATION',
    entityType: 'AUTHORIZATION',
    entityId: 'PA-10001',
    summary: 'Created new prior authorization request for Eleanor Brooks (Coronary Stent Placement)',
    ipAddress: '192.168.1.45',
    timestamp: hoursAgo(18)
  },
  {
    id: 'aud-2',
    userName: 'AuthFlow AI Engine',
    role: 'ADMIN',
    action: 'AI_VERIFICATION_COMPLETE',
    entityType: 'DOCUMENT',
    entityId: 'PA-10001',
    summary: 'Completed OCR entity cross-reference. Patient MRN and procedure code matched with 98% confidence.',
    ipAddress: '10.0.4.1',
    timestamp: hoursAgo(17)
  },
  {
    id: 'aud-3',
    userName: 'Rebecca Miller, RN',
    role: 'INSURANCE_REVIEWER',
    action: 'APPROVE_AUTHORIZATION',
    entityType: 'AUTHORIZATION',
    entityId: 'PA-10003',
    summary: 'Approved radiation therapy request based on cardiac-sparing dosimetry clinical necessity.',
    ipAddress: '10.200.4.12',
    timestamp: hoursAgo(20)
  },
  {
    id: 'aud-4',
    userName: 'Gregory Hastings, MD',
    role: 'INSURANCE_REVIEWER',
    action: 'REQUEST_ADDITIONAL_INFO',
    entityType: 'AUTHORIZATION',
    entityId: 'PA-10002',
    summary: 'Requested documented conservative physical therapy records per guideline POL-ORTHO-09.',
    ipAddress: '10.200.4.19',
    timestamp: hoursAgo(10)
  }
];
