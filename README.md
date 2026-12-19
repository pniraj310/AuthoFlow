# AUTHFLOW AI
### *Intelligent Prior Authorization & Smart Queue Platform*

![AuthFlow AI Platform](https://img.shields.io/badge/AuthFlow-Healthcare%20Automation-0D9488?style=for-the-badge)
![Status](https://img.shields.io/badge/Phase-1%20Ready-10B981?style=for-the-badge)
![Database](https://img.shields.io/badge/Database-PostgreSQL%2015-336791?style=for-the-badge)
![Backend](https://img.shields.io/badge/Backend-Java%20Spring%20Boot%203.2-6DB33F?style=for-the-badge)
![AI Service](https://img.shields.io/badge/AI%20Microservice-Python%20FastAPI-009688?style=for-the-badge)

---

## 1. Executive Summary & Product Vision

AuthFlow AI is an enterprise healthcare technology platform designed to transform prior authorization (PA) from a fragmented, paperwork-heavy bottleneck into an automated, transparent, intelligent workflow. 

### Traditional Prior Authorization vs. AuthFlow AI

```
TRADITIONAL PROCESS:
Patient ──> Doctor ──> Manual PA Form ──> Fax/Mail ──> Missing Docs ──> 
Repeated Follow-ups ──> Delayed Approval/Denial (14-30 Days) ──> Treatment Delayed

AUTHFLOW AI PIPELINE:
Doctor (EMR) ──> Prior Authorization Request (ICD-10 / CPT)
                      │
                      ▼
AI Document Verification (FastAPI + OCR/NLP)
  · Entity Extraction (Patient Name, MRN, Code alignment)
  · Completeness Checklist Audit against Payer Policies
                      │
                      ▼
Deterministic Smart Queue (Spring Boot Engine)
  · Priority Score = (Urgency × 0.35) + (Wait × 0.25) + (Proximity × 0.20) + (SLA × 0.20)
                      │
                      ▼
Human Clinical Adjudication (Insurance Reviewer)
  · Assistive AI Synthesis & Checklist Guidance
  · Approve / Deny (with Reason) / Request Additional Information
                      │
                      ▼
Real-Time WebSocket Notifications
  · Doctor / Hospital: Treatment Scheduling Ready
  · Patient: Instant Transparent Status & Coverage Tracking
```

> **IMPORTANT PRIVACY & REGULATORY NOTICE**:
> This is a hackathon/college prototype. All records, patient names, medical record numbers (MRN), diagnoses, and insurance policies are **100% synthetic**. The platform makes **no claim** of automatic HIPAA/GDPR regulatory compliance; enterprise compliance controls must be configured before real-world deployment.

---

## 2. System Architecture

```
                    ┌─────────────────────────┐
                    │      AUTHFLOW AI        │
                    │   React + TypeScript    │
                    │   Tailwind + Recharts   │
                    └───────────┬─────────────┘
                                │ REST + WebSocket
                    ┌───────────▼─────────────┐
                    │    Spring Boot 3.2      │
                    │  Java 17 / Spring Sec   │
                    │  JPA / Smart Queue / SLA│
                    └───────┬─────────────┬───┘
                            │             │
               ┌────────────▼──┐   ┌──────▼──────────────┐
               │  PostgreSQL   │   │  Python FastAPI     │
               │  15 Relational│   │  Microservice       │
               │  Database     │   │  (OCR/NLP/Audit)    │
               └───────────────┘   └─────────────────────┘
```

---

## 3. Database ER Design & Schema

PostgreSQL tables created in `database/schema.sql`:

1. **`users`**: Platform credentials, role designation, and authentication timestamps.
2. **`patients`**: Synthetic patient registry, MRN, emergency contact, DOB.
3. **`doctors`**: Provider credentials, NPI, medical specialty, license numbers.
4. **`hospitals`**: Healthcare facility profiles and accreditation records.
5. **`insurance_providers`**: Payer identifiers, clearinghouse codes, and support lines.
6. **`insurance_policies`**: Group numbers, plan tiers, copay, and deductible terms.
7. **`authorization_requests`**: Core clinical PA dossiers (`PA-10001`), ICD-10, CPT, urgency, and decisions.
8. **`authorization_status_history`**: Audit trail of every lifecycle transition.
9. **`authorization_documents`**: Uploaded prescriptions, imaging, and lab reports.
10. **`document_verifications`**: AI OCR extracted entities and cross-match confidence scores.
11. **`ai_summaries`**: Completeness status, missing documents list, and reviewer assistance notes.
12. **`queue_entries`**: Dynamic multi-factor priority scores (`HIGH`, `MEDIUM`, `NORMAL`).
13. **`queue_rules`**: Configurable weights for urgency, wait time, schedule proximity, and SLA risk.
14. **`sla_rules`**: Target resolution windows (Emergency: 6h, Urgent: 24h, Routine: 48h).
15. **`notifications`**: Targeted real-time role notifications.
16. **`audit_logs`**: Immutable security and administrative activity log.

---

## 4. Role-Based Access Control (RBAC) Matrix

| Capability | Patient | Doctor | Hospital Staff | Insurance Reviewer | Admin |
|:---|:---:|:---:|:---:|:---:|:---:|
| View Personal Health Profile | ✓ | ✗ | ✗ | ✗ | ✓ |
| Create Authorization Request | ✗ | ✓ | ✓ | ✗ | ✓ |
| Upload Supporting Clinical Files | ✓ | ✓ | ✓ | ✗ | ✓ |
| Run AI Intake Verification | ✗ | ✓ | ✓ | ✓ | ✓ |
| View Smart Queue Priority | ✗ | ✗ | ✓ | ✓ | ✓ |
| Request Additional Information | ✗ | ✗ | ✗ | ✓ | ✓ |
| Approve / Deny Authorization | ✗ | ✗ | ✗ | ✓ | ✓ |
| Resubmit with Supplemental Files | ✗ | ✓ | ✓ | ✗ | ✓ |
| Schedule Hospital Procedure | ✗ | ✓ | ✓ | ✗ | ✓ |
| Configure SLA / Queue Weights | ✗ | ✗ | ✗ | ✗ | ✓ |
| View Global Analytics & Audit Logs | ✗ | ✗ | ✗ | ✗ | ✓ |

---

## 5. Smart Queue Mathematical Algorithm

AuthFlow AI prevents clinical bias by utilizing a transparent, deterministic algorithm:

$$\text{Priority Score} = (w_u \cdot S_{\text{urgency}}) + (w_w \cdot S_{\text{wait}}) + (w_p \cdot S_{\text{proximity}}) + (w_s \cdot S_{\text{sla}})$$

- **$S_{\text{urgency}}$**: Emergency (35 pts), Urgent (25 pts), Routine (12 pts)
- **$S_{\text{wait}}$**: Logarithmic scaling of elapsed hours in queue
- **$S_{\text{proximity}}$**: Proximity to scheduled surgery date
- **$S_{\text{sla}}$**: Risk factor as SLA deadline nears or expires
- **Thresholds**: $\text{Score} \ge 70 \implies \text{HIGH}$, $\ge 40 \implies \text{MEDIUM}$, $< 40 \implies \text{NORMAL}$.

---

## 6. Interactive 21-Step Demo Flow

Access the **"Demo Flow Guide"** button in the top navigation bar to execute the complete Section 35 script:
1. Patient logs in & checks policy
2. Doctor logs in to hospital portal
3. Doctor initiates authorization (PA-10002)
4. Doctor uploads medical files
5. AI service executes OCR extraction
6. AI validates completeness checklist
7. AI flags missing conservative physical therapy records
8. Request enters Smart Queue
9. Priority score calculated
10. Reviewer opens clinical file
11. Reviewer reads AI summary
12. Reviewer requests additional info
13. Doctor receives instant alert
14. Doctor uploads missing PT log
15. Doctor resubmits request
16. Reviewer re-evaluates updated file
17. Reviewer grants approval
18. Patient receives approval notification
19. Hospital schedules treatment date
20. Admin monitors analytics & SLA
21. Audit log records full immutable trail

---

## 7. Local Deployment & Docker Compose

```bash
# Clone the repository
git clone https://github.com/authflow-ai/authflow-ai.git
cd authflow-ai

# Start all microservices via Docker Compose
docker-compose up -d

# Verify services
# Frontend: http://localhost:3000
# Spring Boot API: http://localhost:8080/swagger-ui.html
# FastAPI Microservice: http://localhost:8000/docs
# PostgreSQL Database: localhost:5432 (authflow)
```
