-- Module 16: Support Tickets (PostgreSQL additive migration)
CREATE TABLE IF NOT EXISTS support_tickets (
  id VARCHAR(64) PRIMARY KEY,
  ticket_ref VARCHAR(64) NOT NULL UNIQUE,
  user_id VARCHAR(64),
  full_name VARCHAR(160) NOT NULL,
  email VARCHAR(255) NOT NULL,
  user_role VARCHAR(64) NOT NULL DEFAULT 'VISITOR',
  subject VARCHAR(200) NOT NULL,
  category VARCHAR(80) NOT NULL,
  message TEXT NOT NULL,
  authorization_ref VARCHAR(80),
  status VARCHAR(32) NOT NULL DEFAULT 'OPEN',
  ip_address VARCHAR(120),
  email_status VARCHAR(32),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_email ON support_tickets(LOWER(email), created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status, created_at DESC);
