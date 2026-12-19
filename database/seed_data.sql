-- ============================================================
-- AUTHFLOW AI - SYNTHETIC DEMO SEED DATA
-- Strictly synthetic demo healthcare records for Hackathon/Prototype
-- ============================================================

-- 1. HOSPITALS
INSERT INTO hospitals (id, code, name, address, contact_phone, contact_email, accreditation_number) VALUES
('h0000000-0000-0000-0000-000000000001', 'HOSP-METRO', 'MetroHealth Academic Medical Center', '742 Evergreen Terrace, Sector 4, Springfield', '+1 (555) 234-5678', 'prior-auth@metrohealth.org', 'JCAHO-884920'),
('h0000000-0000-0000-0000-000000000002', 'HOSP-SUMMIT', 'Summit Regional Healthcare Institute', '1088 Highland Blvd, North Pavilion, Springfield', '+1 (555) 876-5432', 'pa-desk@summithealth.org', 'JCAHO-991204');

-- 2. INSURANCE PROVIDERS
INSERT INTO insurance_providers (id, code, name, payer_id, portal_url, support_phone, support_email) VALUES
('p0000000-0000-0000-0000-000000000001', 'PAY-APEX', 'Apex Care National Health Plan', 'PAY-APEX-9921', 'https://authflow-provider.apexcare.mock', '+1 (800) 555-0199', 'clinical-review@apexcare.mock'),
('p0000000-0000-0000-0000-000000000002', 'PAY-HORIZON', 'Horizon Blue Shield Alliance', 'PAY-HBS-4412', 'https://authflow-portal.horizonbs.mock', '+1 (800) 555-0288', 'pa-inquiry@horizonbs.mock');

-- 3. INSURANCE POLICIES
INSERT INTO insurance_policies (id, provider_id, policy_number, group_number, plan_name, coverage_type, copay_amount, deductible) VALUES
('pol00000-0000-0000-0000-000000000001', 'p0000000-0000-0000-0000-000000000001', 'POL-APX-839210', 'GRP-TECH-101', 'Apex Premier Gold PPO', 'COMPREHENSIVE_MEDICAL', 30.00, 750.00),
('pol00000-0000-0000-0000-000000000002', 'p0000000-0000-0000-0000-000000000002', 'POL-HBS-991823', 'GRP-UNIV-404', 'Horizon Advantage Choice HMO', 'MANAGED_CARE', 20.00, 1200.00);

-- 4. USERS & ADMINISTRATIVE PROVISIONING
-- Note: Production and preview deployments do NOT seed hardcoded demo passwords.
-- Initial Super Admin accounts are provisioned via environment variables or the
-- one-time secure bootstrap endpoint (POST /api/auth/bootstrap-admin).
-- Patient accounts self-register via POST /api/auth/register.
-- Clinical staff, doctors, and reviewers are invited by an Admin via POST /api/admin/users.

-- 5. DOCTOR PROFILES
INSERT INTO doctors (id, user_id, npi, specialty, department, hospital_id, license_number) VALUES
('d0000000-0000-0000-0000-000000000001', 'u0000000-0000-0000-0000-000000000002', 'NPI-1948201844', 'Cardiothoracic Surgery', 'Cardiology', 'h0000000-0000-0000-0000-000000000001', 'MD-LIC-44910'),
('d0000000-0000-0000-0000-000000000002', 'u0000000-0000-0000-0000-000000000003', 'NPI-1882039102', 'Orthopedic Surgery', 'Orthopedics', 'h0000000-0000-0000-0000-000000000002', 'MD-LIC-55102'),
('d0000000-0000-0000-0000-000000000003', 'u0000000-0000-0000-0000-000000000004', 'NPI-1729402911', 'Interventional Oncology', 'Oncology', 'h0000000-0000-0000-0000-000000000001', 'MD-LIC-66299');

-- 6. PATIENT PROFILES
INSERT INTO patients (id, user_id, mrn, date_of_birth, gender, blood_group, address, emergency_contact_name, emergency_contact_phone, policy_id) VALUES
('pt000000-0000-0000-0000-000000000001', 'u0000000-0000-0000-0000-000000000008', 'MRN-88401', '1978-04-12', 'Female', 'O+', '42 Elm St, Springfield', 'Thomas Brooks (Spouse)', '+1 (555) 301-9988', 'pol00000-0000-0000-0000-000000000001'),
('pt000000-0000-0000-0000-000000000002', 'u0000000-0000-0000-0000-000000000009', 'MRN-90218', '1985-09-23', 'Male', 'A+', '15 Maple Ave, Springfield', 'Grace Kim (Sister)', '+1 (555) 301-9977', 'pol00000-0000-0000-0000-000000000002'),
('pt000000-0000-0000-0000-000000000003', 'u0000000-0000-0000-0000-000000000010', 'MRN-77312', '1962-11-05', 'Female', 'B-', '89 Oak Ridge Rd, Springfield', 'Paul Jenkins (Son)', '+1 (555) 301-9966', 'pol00000-0000-0000-0000-000000000001'),
('pt000000-0000-0000-0000-000000000004', 'u0000000-0000-0000-0000-000000000011', 'MRN-66104', '1992-02-18', 'Male', 'AB+', '304 Cedar Lane, Springfield', 'Lucia Santos (Mother)', '+1 (555) 301-9955', 'pol00000-0000-0000-0000-000000000002'),
('pt000000-0000-0000-0000-000000000005', 'u0000000-0000-0000-0000-000000000012', 'MRN-55909', '1970-08-30', 'Female', 'O-', '512 Pinecrest Way, Springfield', 'Tariq Khan (Brother)', '+1 (555) 301-9944', 'pol00000-0000-0000-0000-000000000001');

-- 7. SLA RULES
INSERT INTO sla_rules (id, urgency, resolution_target_hours, warning_threshold_hours, auto_escalate) VALUES
('sla00000-0000-0000-0000-000000000001', 'EMERGENCY', 6, 2, TRUE),
('sla00000-0000-0000-0000-000000000002', 'URGENT', 24, 6, TRUE),
('sla00000-0000-0000-0000-000000000003', 'ROUTINE', 48, 12, FALSE);

-- 8. QUEUE RULES
INSERT INTO queue_rules (id, rule_name, description, urgency_weight, waiting_time_weight, appointment_proximity_weight, sla_urgency_weight, high_priority_threshold, medium_priority_threshold) VALUES
('qr000000-0000-0000-0000-000000000001', 'Standard Clinical Intake Model', 'Balanced weight distribution factoring clinical severity, elapsed wait, procedure schedule, and insurance contract deadlines.', 0.35, 0.25, 0.20, 0.20, 70.00, 40.00);

-- 9. PRIOR AUTHORIZATION REQUESTS (15 synthetic records across lifecycle)
INSERT INTO authorization_requests 
(id, pa_number, patient_id, doctor_id, hospital_id, insurance_provider_id, policy_id, diagnosis_code, diagnosis_description, procedure_code, procedure_name, treatment_type, clinical_justification, urgency, status, priority, priority_score, requested_date, appointment_date, sla_deadline, sla_breached, sla_warning_sent, assigned_reviewer_id)
VALUES
-- 1. PA-10001: Under Review (High Priority, Approaching SLA)
('a0000000-0000-0000-0000-000000000001', 'PA-10001', 'pt000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'h0000000-0000-0000-0000-000000000001', 'p0000000-0000-0000-0000-000000000001', 'pol00000-0000-0000-0000-000000000001',
'I25.10', 'Atherosclerotic heart disease of native coronary artery', '92928', 'Percutaneous Transcatheter Coronary Stent Placement', 'Surgical Intervention',
'Patient exhibits recurrent angina (CCS Class III) refractory to maximal dual antianginal therapy. Coronary angiography demonstrates critical 85% stenosis of mid-LAD.',
'URGENT', 'UNDER_REVIEW', 'HIGH', 88.50,
CURRENT_TIMESTAMP - INTERVAL '18 hours', CURRENT_TIMESTAMP + INTERVAL '1 day', CURRENT_TIMESTAMP + INTERVAL '6 hours', FALSE, TRUE, 'u0000000-0000-0000-0000-000000000006'),

-- 2. PA-10002: Additional Information Required
('a0000000-0000-0000-0000-000000000002', 'PA-10002', 'pt000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000002', 'h0000000-0000-0000-0000-000000000002', 'p0000000-0000-0000-0000-000000000002', 'pol00000-0000-0000-0000-000000000002',
'M23.22', 'Derangement of meniscus due to old tear or injury, right knee', '29881', 'Arthroscopy, knee, surgical; with meniscectomy', 'Outpatient Orthopedic Procedure',
'Persistent joint locking and failed 8-week conservative physical therapy regimen with persistent effusion and localized joint line tenderness.',
'ROUTINE', 'ADDITIONAL_INFORMATION_REQUIRED', 'MEDIUM', 54.00,
CURRENT_TIMESTAMP - INTERVAL '30 hours', CURRENT_TIMESTAMP + INTERVAL '5 days', CURRENT_TIMESTAMP + INTERVAL '18 hours', FALSE, FALSE, 'u0000000-0000-0000-0000-000000000007'),

-- 3. PA-10003: Approved
('a0000000-0000-0000-0000-000000000003', 'PA-10003', 'pt000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000003', 'h0000000-0000-0000-0000-000000000001', 'p0000000-0000-0000-0000-000000000001', 'pol00000-0000-0000-0000-000000000001',
'C50.912', 'Malignant neoplasm of unspecified site of left female breast', '77301', 'Intensity Modulated Radiotherapy Plan (IMRT)', 'Oncology Radiation',
'Stage IIA invasive ductal carcinoma status post lumpectomy. Comprehensive adjuvant IMRT indicated to reduce cardiac exposure dose while achieving therapeutic margins.',
'URGENT', 'APPROVED', 'HIGH', 78.00,
CURRENT_TIMESTAMP - INTERVAL '40 hours', CURRENT_TIMESTAMP + INTERVAL '3 days', CURRENT_TIMESTAMP - INTERVAL '16 hours', FALSE, FALSE, 'u0000000-0000-0000-0000-000000000006'),

-- 4. PA-10004: Ready for Review (AI Validated)
('a0000000-0000-0000-0000-000000000004', 'PA-10004', 'pt000000-0000-0000-0000-000000000004', 'd0000000-0000-0000-0000-000000000002', 'h0000000-0000-0000-0000-000000000002', 'p0000000-0000-0000-0000-000000000002', 'pol00000-0000-0000-0000-000000000002',
'M54.5', 'Low back pain with lumbar radiculopathy L4-L5', '72148', 'Magnetic Resonance Imaging (MRI) Lumbar Spine without Contrast', 'Diagnostic Imaging',
'Subacute progressive right leg numbness and positive straight leg raise at 35 degrees. Inadequate response to NSAIDs and supervised physical therapy.',
'ROUTINE', 'READY_FOR_REVIEW', 'NORMAL', 32.50,
CURRENT_TIMESTAMP - INTERVAL '10 hours', CURRENT_TIMESTAMP + INTERVAL '7 days', CURRENT_TIMESTAMP + INTERVAL '38 hours', FALSE, FALSE, 'u0000000-0000-0000-0000-000000000007'),

-- 5. PA-10005: Denied (with clinical rationale)
('a0000000-0000-0000-0000-000000000005', 'PA-10005', 'pt000000-0000-0000-0000-000000000005', 'd0000000-0000-0000-0000-000000000001', 'h0000000-0000-0000-0000-000000000001', 'p0000000-0000-0000-0000-000000000001', 'pol00000-0000-0000-0000-000000000001',
'R07.89', 'Other chest pain, non-cardiac etiology suspected', '93306', 'Echocardiography, transthoracic, real-time with image documentation', 'Diagnostic Cardiology',
'Routine screening in asymptomatic individual without prior cardiac history or physical findings warranting echocardiographic imaging per clinical policy CP-CARD-04.',
'ROUTINE', 'DENIED', 'NORMAL', 25.00,
CURRENT_TIMESTAMP - INTERVAL '48 hours', NULL, CURRENT_TIMESTAMP - INTERVAL '24 hours', FALSE, FALSE, 'u0000000-0000-0000-0000-000000000006'),

-- 6. PA-10006: AI Validation in progress
('a0000000-0000-0000-0000-000000000006', 'PA-10006', 'pt000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000003', 'h0000000-0000-0000-0000-000000000001', 'p0000000-0000-0000-0000-000000000001', 'pol00000-0000-0000-0000-000000000001',
'C18.7', 'Malignant neoplasm of sigmoid colon', '44204', 'Laparoscopic Colectomy with Anastomosis', 'Surgical Oncology',
'Newly diagnosed adenocarcinoma confirmed by colonoscopic biopsy. Preoperative CT staging complete; surgical resection recommended for cure.',
'EMERGENCY', 'AI_VALIDATION', 'HIGH', 94.00,
CURRENT_TIMESTAMP - INTERVAL '1 hour', CURRENT_TIMESTAMP + INTERVAL '12 hours', CURRENT_TIMESTAMP + INTERVAL '5 hours', FALSE, FALSE, NULL),

-- 7. PA-10007: Resubmitted (Doctor responded to request)
('a0000000-0000-0000-0000-000000000007', 'PA-10007', 'pt000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000002', 'h0000000-0000-0000-0000-000000000002', 'p0000000-0000-0000-0000-000000000002', 'pol00000-0000-0000-0000-000000000002',
'M17.11', 'Unilateral primary osteoarthritis, right knee', '27447', 'Total Knee Arthroplasty (TKA)', 'Inpatient Orthopedic Surgery',
'Grade IV Kellgren-Lawrence tri-compartmental osteoarthritis. Supplemental clinical progress notes and recent weight-bearing radiographs attached per insurer request.',
'ROUTINE', 'RESUBMITTED', 'MEDIUM', 62.00,
CURRENT_TIMESTAMP - INTERVAL '22 hours', CURRENT_TIMESTAMP + INTERVAL '4 days', CURRENT_TIMESTAMP + INTERVAL '26 hours', FALSE, FALSE, 'u0000000-0000-0000-0000-000000000007'),

-- 8. PA-10008: Scheduled Treatment
('a0000000-0000-0000-0000-000000000008', 'PA-10008', 'pt000000-0000-0000-0000-000000000004', 'd0000000-0000-0000-0000-000000000001', 'h0000000-0000-0000-0000-000000000001', 'p0000000-0000-0000-0000-000000000001', 'pol00000-0000-0000-0000-000000000001',
'I35.0', 'Nonrheumatic aortic valve stenosis, severe', '33361', 'Transcatheter Aortic Valve Replacement (TAVR)', 'Cardiovascular Surgery',
'Severe symptomatic aortic stenosis (AVA 0.7 cm2, mean gradient 46 mmHg) in patient deemed intermediate surgical risk by Heart Team consensus.',
'URGENT', 'SCHEDULED', 'HIGH', 82.00,
CURRENT_TIMESTAMP - INTERVAL '72 hours', CURRENT_TIMESTAMP + INTERVAL '2 days', CURRENT_TIMESTAMP - INTERVAL '48 hours', FALSE, FALSE, 'u0000000-0000-0000-0000-000000000006'),

-- 9. PA-10009: Submitted (Awaiting Intake Verification)
('a0000000-0000-0000-0000-000000000009', 'PA-10009', 'pt000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000003', 'h0000000-0000-0000-0000-000000000001', 'p0000000-0000-0000-0000-000000000002', 'pol00000-0000-0000-0000-000000000002',
'C34.11', 'Malignant neoplasm of upper lobe, right bronchus or lung', '78815', 'Tumor imaging, positron emission tomography (PET) with CT', 'Diagnostic Nuclear Medicine',
'Solitary pulmonary nodule (2.2 cm) suspicious for primary lung carcinoma; whole-body PET-CT required for initial TNM staging and distant metastases evaluation.',
'URGENT', 'SUBMITTED', 'HIGH', 76.50,
CURRENT_TIMESTAMP - INTERVAL '3 hours', CURRENT_TIMESTAMP + INTERVAL '3 days', CURRENT_TIMESTAMP + INTERVAL '21 hours', FALSE, FALSE, NULL),

-- 10. PA-10010: SLA Breached (Emergency past 6 hours overdue)
('a0000000-0000-0000-0000-000000000010', 'PA-10010', 'pt000000-0000-0000-0000-000000000005', 'd0000000-0000-0000-0000-000000000001', 'h0000000-0000-0000-0000-000000000001', 'p0000000-0000-0000-0000-000000000001', 'pol00000-0000-0000-0000-000000000001',
'I71.01', 'Dissection of thoracic aorta', '33880', 'Endovascular Repair of Descending Thoracic Aorta (TEVAR)', 'Emergency Vascular Intervention',
'Acute complicated Type B aortic dissection with end-organ malperfusion. Urgent TEVAR indicated.',
'EMERGENCY', 'UNDER_REVIEW', 'HIGH', 98.50,
CURRENT_TIMESTAMP - INTERVAL '9 hours', CURRENT_TIMESTAMP + INTERVAL '4 hours', CURRENT_TIMESTAMP - INTERVAL '3 hours', TRUE, TRUE, 'u0000000-0000-0000-0000-000000000006'),

-- 11. PA-10011: Document Verification State
('a0000000-0000-0000-0000-000000000011', 'PA-10011', 'pt000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000002', 'h0000000-0000-0000-0000-000000000002', 'p0000000-0000-0000-0000-000000000002', 'pol00000-0000-0000-0000-000000000002',
'M47.817', 'Other spondylosis without myelopathy or radiculopathy, lumbosacral region', '64483', 'Injection, anesthetic agent and/or steroid, transforaminal epidural', 'Interventional Pain Management',
'Chronic intractable radicular pain unresponsive to multimodal oral analgesia. Diagnostic/therapeutic transforaminal epidural steroid injection requested.',
'ROUTINE', 'DOCUMENT_VERIFICATION', 'NORMAL', 38.00,
CURRENT_TIMESTAMP - INTERVAL '6 hours', CURRENT_TIMESTAMP + INTERVAL '8 days', CURRENT_TIMESTAMP + INTERVAL '42 hours', FALSE, FALSE, NULL),

-- 12. PA-10012: Appealed (Post-Denial Review)
('a0000000-0000-0000-0000-000000000012', 'PA-10012', 'pt000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'h0000000-0000-0000-0000-000000000001', 'p0000000-0000-0000-0000-000000000001', 'pol00000-0000-0000-0000-000000000001',
'E11.65', 'Type 2 diabetes mellitus with hyperglycemia and gastroparesis', '91110', 'Gastrointestinal tract intraluminal transit measurement (SmartPill capsule)', 'Diagnostic Gastroenterology',
'Formal medical necessity peer-to-peer appeal. Prior denial noted lack of gastric emptying scintigraphy; doc demonstrates patient allergy to technetium tracer.',
'URGENT', 'APPEALED', 'HIGH', 81.00,
CURRENT_TIMESTAMP - INTERVAL '14 hours', CURRENT_TIMESTAMP + INTERVAL '2 days', CURRENT_TIMESTAMP + INTERVAL '10 hours', FALSE, FALSE, 'u0000000-0000-0000-0000-000000000006'),

-- 13. PA-10013: Completed Treatment
('a0000000-0000-0000-0000-000000000013', 'PA-10013', 'pt000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000002', 'h0000000-0000-0000-0000-000000000002', 'p0000000-0000-0000-0000-000000000002', 'pol00000-0000-0000-0000-000000000002',
'K80.00', 'Calculus of gallbladder with acute cholecystitis without obstruction', '47562', 'Laparoscopic Cholecystectomy', 'General Surgery',
'Acute calculus cholecystitis with repeated biliary colic episodes. Procedure successfully performed and discharged home.',
'URGENT', 'COMPLETED', 'MEDIUM', 45.00,
CURRENT_TIMESTAMP - INTERVAL '120 hours', CURRENT_TIMESTAMP - INTERVAL '48 hours', CURRENT_TIMESTAMP - INTERVAL '96 hours', FALSE, FALSE, 'u0000000-0000-0000-0000-000000000007'),

-- 14. PA-10014: Draft
('a0000000-0000-0000-0000-000000000014', 'PA-10014', 'pt000000-0000-0000-0000-000000000004', 'd0000000-0000-0000-0000-000000000003', 'h0000000-0000-0000-0000-000000000001', 'p0000000-0000-0000-0000-000000000001', 'pol00000-0000-0000-0000-000000000001',
'Z96.651', 'Presence of right artificial hip joint complication check', '27130', 'Arthroplasty, acetabular and proximal femoral prosthetic replacement', 'Orthopedics',
'Clinical notes pending final radiologist addendum before formal insurer submission.',
'ROUTINE', 'DRAFT', 'NORMAL', 10.00,
CURRENT_TIMESTAMP - INTERVAL '1 hour', NULL, NULL, FALSE, FALSE, NULL),

-- 15. PA-10015: Under Review (Normal Priority)
('a0000000-0000-0000-0000-000000000015', 'PA-10015', 'pt000000-0000-0000-0000-000000000005', 'd0000000-0000-0000-0000-000000000001', 'h0000000-0000-0000-0000-000000000001', 'p0000000-0000-0000-0000-000000000002', 'pol00000-0000-0000-0000-000000000002',
'G47.33', 'Obstructive sleep apnea (adult)', 'E0601', 'Continuous positive airway pressure (CPAP) device with accessories', 'Durable Medical Equipment (DME)',
'Diagnostic polysomnography demonstrates apnea-hypopnea index (AHI) of 34 events/hr with desaturations down to 81%. CPAP titration verified therapeutic.',
'ROUTINE', 'UNDER_REVIEW', 'NORMAL', 34.00,
CURRENT_TIMESTAMP - INTERVAL '12 hours', CURRENT_TIMESTAMP + INTERVAL '10 days', CURRENT_TIMESTAMP + INTERVAL '36 hours', FALSE, FALSE, 'u0000000-0000-0000-0000-000000000007');

-- 10. QUEUE ENTRIES
INSERT INTO queue_entries (id, authorization_id, urgency_score, waiting_time_score, appointment_proximity_score, sla_urgency_score, total_priority_score, calculated_priority, queue_position) VALUES
('qe000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000010', 35.00, 24.50, 19.50, 19.50, 98.50, 'HIGH', 1),
('qe000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000006', 35.00, 22.00, 19.00, 18.00, 94.00, 'HIGH', 2),
('qe000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 28.00, 23.50, 19.00, 18.00, 88.50, 'HIGH', 3),
('qe000000-0000-0000-0000-000000000012', 'a0000000-0000-0000-0000-000000000012', 28.00, 21.00, 17.00, 15.00, 81.00, 'HIGH', 4),
('qe000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000009', 28.00, 19.50, 15.00, 14.00, 76.50, 'HIGH', 5),
('qe000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000007', 15.00, 20.00, 14.00, 13.00, 62.00, 'MEDIUM', 6),
('qe000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002', 15.00, 18.00, 11.00, 10.00, 54.00, 'MEDIUM', 7),
('qe000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000011', 12.00, 12.00, 8.00, 6.00, 38.00, 'NORMAL', 8),
('qe000000-0000-0000-0000-000000000015', 'a0000000-0000-0000-0000-000000000015', 12.00, 11.00, 6.00, 5.00, 34.00, 'NORMAL', 9),
('qe000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000004', 12.00, 10.00, 5.50, 5.00, 32.50, 'NORMAL', 10);

-- 11. NOTIFICATIONS
INSERT INTO notifications (id, user_id, title, message, type, reference_id, is_read) VALUES
('not00000-0000-0000-0000-000000000001', 'u0000000-0000-0000-0000-000000000002', 'Additional Information Required', 'Reviewer requested supplemental clinical progress notes for PA-10002 (David Kim - Right Knee Arthroscopy).', 'ACTION_REQUIRED', 'a0000000-0000-0000-0000-000000000002', FALSE),
('not00000-0000-0000-0000-000000000002', 'u0000000-0000-0000-0000-000000000008', 'Prior Authorization Approved', 'Your prior authorization PA-10003 for IMRT Radiation Therapy has been approved by Apex Care.', 'STATUS_UPDATE', 'a0000000-0000-0000-0000-000000000003', FALSE),
('not00000-0000-0000-0000-000000000003', 'u0000000-0000-0000-0000-000000000006', 'High Priority Case Assigned', 'Case PA-10001 (Eleanor Brooks - Coronary Stent) approaching SLA within 6 hours.', 'SLA_WARNING', 'a0000000-0000-0000-0000-000000000001', FALSE),
('not00000-0000-0000-0000-000000000004', 'u0000000-0000-0000-0000-000000000001', 'SLA Breach Escalation', 'Emergency PA-10010 breached target response threshold (6 hours) at MetroHealth Academic Medical Center.', 'SYSTEM_ALERT', 'a0000000-0000-0000-0000-000000000010', FALSE);

-- 12. AUDIT LOGS
INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, old_value, new_value, reason, ip_address) VALUES
('aud00000-0000-0000-0000-000000000001', 'u0000000-0000-0000-0000-000000000002', 'CREATE_AUTHORIZATION', 'AUTHORIZATION_REQUEST', 'a0000000-0000-0000-0000-000000000001', NULL, '{"paNumber":"PA-10001","status":"DRAFT"}'::jsonb, 'Initial clinical entry by physician', '192.168.1.45'),
('aud00000-0000-0000-0000-000000000002', 'u0000000-0000-0000-0000-000000000002', 'SUBMIT_AUTHORIZATION', 'AUTHORIZATION_REQUEST', 'a0000000-0000-0000-0000-000000000001', '{"status":"DRAFT"}'::jsonb, '{"status":"SUBMITTED"}'::jsonb, 'Clinical justification and angiogram uploaded', '192.168.1.45'),
('aud00000-0000-0000-0000-000000000003', 'u0000000-0000-0000-0000-000000000006', 'APPROVE_AUTHORIZATION', 'AUTHORIZATION_REQUEST', 'a0000000-0000-0000-0000-000000000003', '{"status":"UNDER_REVIEW"}'::jsonb, '{"status":"APPROVED"}'::jsonb, 'Meets NCCN guidelines for adjuvant breast radiotherapy', '10.200.4.12'),
('aud00000-0000-0000-0000-000000000004', 'u0000000-0000-0000-0000-000000000007', 'REQUEST_INFO', 'AUTHORIZATION_REQUEST', 'a0000000-0000-0000-0000-000000000002', '{"status":"UNDER_REVIEW"}'::jsonb, '{"status":"ADDITIONAL_INFORMATION_REQUIRED"}'::jsonb, 'Need documentation of completed physical therapy sessions', '10.200.4.19');
