-- 007_reshoes_bi_operational_ecosystem.sql
-- Additive, non-destructive migration for Owner Business Intelligence & Operational Ecosystem.
-- Rollback instructions: Drop the *_bi / ecosystem tables added below cleanly without modifying core orders/shoes/assignments tables.

CREATE TABLE IF NOT EXISTS cash_accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL,
  opening_balance_rp BIGINT NOT NULL DEFAULT 0,
  current_balance_rp BIGINT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS cash_transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('INFLOW', 'OUTFLOW')),
  category TEXT NOT NULL,
  amount_rp BIGINT NOT NULL CHECK (amount_rp >= 0),
  transaction_date_millis BIGINT NOT NULL,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cash_tx_date ON cash_transactions(transaction_date_millis DESC);

CREATE TABLE IF NOT EXISTS financial_budgets (
  id TEXT PRIMARY KEY,
  period_key TEXT NOT NULL,
  period_type TEXT NOT NULL,
  target_type TEXT NOT NULL,
  category_code TEXT NOT NULL,
  budget_amount_rp BIGINT NOT NULL CHECK (budget_amount_rp >= 0),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED', 'LOCKED')),
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_budgets_period ON financial_budgets(period_key, status);

CREATE TABLE IF NOT EXISTS budget_revisions (
  id TEXT PRIMARY KEY,
  budget_id TEXT NOT NULL REFERENCES financial_budgets(id) ON DELETE CASCADE,
  previous_amount_rp BIGINT NOT NULL,
  new_amount_rp BIGINT NOT NULL,
  reason TEXT NOT NULL,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS service_material_recipes (
  id TEXT PRIMARY KEY,
  service_catalog_code TEXT NOT NULL,
  inventory_item_id TEXT NOT NULL,
  standard_qty_per_pair DOUBLE PRECISION NOT NULL,
  consumption_policy TEXT NOT NULL DEFAULT 'ON_STAGE_COMPLETE',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  data_json JSONB NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS material_consumption_records (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  shoe_id TEXT NOT NULL,
  assignment_id TEXT,
  inventory_item_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'CONSUMED' CHECK (status IN ('CONSUMED', 'REVERSED')),
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS sop_templates (
  id TEXT PRIMARY KEY,
  service_code TEXT NOT NULL,
  stage_code TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS sop_execution_records (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  shoe_id TEXT NOT NULL,
  assignment_id TEXT NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  snapshot_locked BOOLEAN NOT NULL DEFAULT FALSE,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS delivery_jobs (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  status TEXT NOT NULL,
  courier_type TEXT NOT NULL,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS customer_memberships (
  customer_id TEXT PRIMARY KEY,
  tier TEXT NOT NULL DEFAULT 'REGULAR',
  points_balance INTEGER NOT NULL DEFAULT 0,
  data_json JSONB NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS loyalty_transactions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  order_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  points_delta INTEGER NOT NULL,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS customer_feedback (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  status TEXT NOT NULL DEFAULT 'NEW',
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS referral_records (
  id TEXT PRIMARY KEY,
  referral_code TEXT NOT NULL UNIQUE,
  referrer_customer_id TEXT NOT NULL,
  referred_customer_id TEXT,
  status TEXT NOT NULL DEFAULT 'CREATED',
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS anomaly_alerts (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  data_json JSONB NOT NULL,
  detected_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_assessments (
  id TEXT PRIMARY KEY,
  order_id TEXT,
  shoe_id TEXT,
  human_verified BOOLEAN NOT NULL DEFAULT FALSE,
  pricing_approved BOOLEAN NOT NULL DEFAULT FALSE,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS bi_outbox_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PROCESSED',
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL
);
