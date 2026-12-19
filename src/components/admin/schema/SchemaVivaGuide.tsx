import React, { useState } from 'react';
import { ChevronDown, Copy, Check } from 'lucide-react';

interface VivaQuestion {
  id: string;
  category: string;
  question: string;
  answer: string;
  codeReference: string;
  snippet?: string;
}

const VIVA_QUESTIONS: VivaQuestion[] = [
  {
    id: 'fk-enforcement',
    category: 'Integrity & Constraints',
    question: 'Are foreign keys enforced at the SQL level or application level in AuthFlow AI?',
    answer:
      'In server/db.ts, PRAGMA foreign_keys = ON is enabled for SQLite connections, but the CREATE TABLE DDL statements do not declare explicit REFERENCES clauses yet. Referential integrity is currently enforced in application logic (server.ts checks user/role existence before inserting into user_roles, role_permissions, or tokens). If asked to enforce SQL-level cascading deletes, declare explicit FOREIGN KEY (...) REFERENCES ... ON DELETE CASCADE clauses inside the table definitions.',
    codeReference: 'server/db.ts:70 & lines 174–316',
    snippet: `CREATE TABLE user_roles (
  user_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  assigned_by TEXT,
  assigned_at TEXT NOT NULL,
  PRIMARY KEY (user_id, role_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
);`
  },
  {
    id: 'composite-pk',
    category: 'Normalization & Keys',
    question: 'Why do role_permissions and user_roles use composite primary keys?',
    answer:
      'Both tables resolve many-to-many (M:N) relationships—a role has many permissions and a permission belongs to many roles; a user can hold roles and a role can be assigned to many users. Using PRIMARY KEY (role_id, permission_id) and PRIMARY KEY (user_id, role_id) prevents duplicate assignments at the database level without introducing an unnecessary surrogate ID column, keeping lookups indexed in 3NF.',
    codeReference: 'server/db.ts:214–225',
    snippet: `CREATE TABLE role_permissions (
  role_id TEXT NOT NULL,
  permission_id TEXT NOT NULL,
  PRIMARY KEY (role_id, permission_id)
);`
  },
  {
    id: 'hybrid-json',
    category: 'Schema Design',
    question: 'Why does the authorizations table store both relational columns and a data_json column?',
    answer:
      'This hybrid relational-document design puts high-frequency filter, sort, and RBAC ownership fields (pa_number, patient_email, patient_user_id, doctor_user_id, status, urgency, priority, priority_score) into indexed SQL columns for fast queue queries and access control, while storing nested clinical arrays (documents, OCR extractedData, aiSummary, statusHistory) inside data_json so schema evolution does not require heavy multi-table joins on every queue render.',
    codeReference: 'server/db.ts:267–280 & server.ts:2388'
  },
  {
    id: 'token-version',
    category: 'Security & Auth',
    question: 'How does users.token_version immediately revoke active JWTs without a token blacklist?',
    answer:
      'Every issued access JWT embeds the user’s current token_version as the "tv" claim. On every protected request, authenticateToken fetches the live user row and checks Number(row.token_version) !== Number(payload.tv). When an admin suspends a user, resets a password, or revokes sessions, incrementing token_version instantly invalidates all previously issued JWTs without storing every access token in the database.',
    codeReference: 'server.ts:290–300 & server.ts:407–420'
  },
  {
    id: 'token-hashing',
    category: 'Security & Auth',
    question: 'Why are refresh tokens, password reset tokens, and OTP codes hashed before storage?',
    answer:
      'Storing plaintext tokens means a database dump immediately compromises active user sessions. refresh_tokens, password_reset_tokens, and email_verification_tokens store SHA-256 digests via sha256Hex(). 6-digit OTP challenges in otp_challenges use HMAC-SHA256 bound to challengeId, channel, and target email so brute-force guesses and cross-user rainbow tables cannot be reused even if the table leaks.',
    codeReference: 'server.ts:106–108, 303–321 & 1112–1123'
  },
  {
    id: 'partial-index',
    category: 'Indexing',
    question: 'Why does idx_users_google_sub use a WHERE google_subject_id IS NOT NULL clause?',
    answer:
      'Multiple users can register with email/password or OTP and have google_subject_id = NULL. A partial unique index enforces uniqueness strictly for linked Google accounts while permitting any number of unlinked accounts. Similarly, idx_users_email_lower enforces case-insensitive email uniqueness so "Admin@Mail.com" and "admin@mail.com" cannot collide.',
    codeReference: 'server/db.ts:353–358',
    snippet: `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub
  ON users(google_subject_id) WHERE google_subject_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON users(LOWER(email));`
  },
  {
    id: 'soft-delete',
    category: 'Compliance & Audit',
    question: 'Why does users have a deleted_at column instead of deleting rows with SQL DELETE?',
    answer:
      'In healthcare compliance (HIPAA-style auditability), deleting a user row breaks historical attribution in audit_logs, authorizations, and notifications. AuthFlow AI performs soft deletes by setting deleted_at and status = INACTIVE / is_active = 0, filtering deleted_at IS NULL on login and active queries while keeping the historical record intact.',
    codeReference: 'server/db.ts:195 & server.ts:408'
  },
  {
    id: 'dual-adapter',
    category: 'Architecture',
    question: 'How does the backend switch cleanly between SQLite and PostgreSQL?',
    answer:
      'server/db.ts wraps both drivers behind a single DbAdapter interface (kind, queryAll, queryOne, execute). When PG_CONNECTION_STRING or a postgres:// DATABASE_URL is configured, it uses a pg.Pool and translates "?" positional placeholders to "$1, $2..." automatically. Otherwise it falls back to Node’s built-in node:sqlite DatabaseSync stored at .data/authflow.db with WAL journaling enabled.',
    codeReference: 'server/db.ts:11–90'
  }
];

export const SchemaVivaGuide: React.FC = () => {
  const [openId, setOpenId] = useState<string>(VIVA_QUESTIONS[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h2 className="text-sm font-semibold text-slate-900">
          Practical Viva Preparation Guide
        </h2>
        <p className="text-xs text-slate-600 mt-1 max-w-3xl leading-relaxed">
          Every answer below reflects the live database implementation in <span className="font-mono text-slate-800">server/db.ts</span> and <span className="font-mono text-slate-800">server.ts</span> so you can explain design trade-offs accurately when the examiner opens the source code.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-200 overflow-hidden">
        {VIVA_QUESTIONS.map((item, idx) => {
          const isOpen = openId === item.id;
          return (
            <div key={item.id}>
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? '' : item.id)}
                className="w-full px-5 py-4 flex items-start justify-between gap-4 text-left hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 mb-1">
                    <span className="font-mono tabular-nums font-medium text-teal-700">
                      Q{idx + 1}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-500">{item.codeReference}</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    {item.question}
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 mt-1 transition-transform duration-150 ${
                    isOpen ? 'rotate-180 text-teal-700' : ''
                  }`}
                />
              </button>

              {isOpen && (
                <div className="px-5 pb-5 pt-1 bg-slate-50/50 space-y-3">
                  <p className="text-xs text-slate-700 leading-relaxed max-w-4xl">
                    {item.answer}
                  </p>
                  {item.snippet && (
                    <div className="rounded-lg border border-slate-800 bg-slate-900 overflow-hidden">
                      <div className="px-3 py-1.5 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                        <span className="font-mono">SQL Example</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(item.id, item.snippet!)}
                          className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
                        >
                          {copiedId === item.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-teal-400" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="p-3 text-[11px] leading-relaxed font-mono text-slate-100 overflow-x-auto">
                        <code>{item.snippet}</code>
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
