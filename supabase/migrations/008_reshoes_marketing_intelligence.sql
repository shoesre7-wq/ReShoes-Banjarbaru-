-- 008_reshoes_marketing_intelligence.sql
-- Additive, non-destructive PostgreSQL/SQL migration for OWNER > MARKETING AI Intelligence Agent.
-- Rollback instructions: Drop marketing_* tables in reverse order without affecting POS, FIFO queue, finance, or CRM tables.

CREATE TABLE IF NOT EXISTS marketing_research_jobs (
  id TEXT PRIMARY KEY,
  job_type TEXT NOT NULL CHECK (job_type IN ('SCHEDULED_DAILY', 'SCHEDULED_WEEKLY', 'SCHEDULED_MONTHLY', 'TRIGGER_ALERT', 'MANUAL_QUERY')),
  focus_topic TEXT NOT NULL,
  query_text TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'RUNNING', 'COMPLETED', 'PARTIAL_DATA', 'FAILED')),
  web_research_requested BOOLEAN NOT NULL DEFAULT TRUE,
  web_research_used BOOLEAN NOT NULL DEFAULT FALSE,
  internal_connector_status TEXT NOT NULL,
  web_connector_status TEXT NOT NULL,
  summary TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  triggered_by_id TEXT NOT NULL,
  triggered_by_name TEXT NOT NULL,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  completed_at BIGINT,
  error_message TEXT
);
CREATE INDEX IF NOT EXISTS idx_mkt_jobs_created ON marketing_research_jobs(created_at DESC);

CREATE TABLE IF NOT EXISTS marketing_research_sources (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES marketing_research_jobs(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (source_type IN ('INTERNAL_DB', 'WEB_SEARCH', 'WEB_URL')),
  title TEXT NOT NULL,
  url TEXT,
  domain TEXT,
  snippet TEXT NOT NULL,
  accessed_at BIGINT NOT NULL,
  verification_status TEXT NOT NULL CHECK (verification_status IN ('VERIFIED', 'REACHABLE', 'UNVERIFIED', 'BLOCKED_OR_FAILED')),
  trust_tier TEXT NOT NULL CHECK (trust_tier IN ('PRIMARY_DATA', 'OFFICIAL_MARKET', 'GENERAL_WEB')),
  data_json JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mkt_sources_job ON marketing_research_sources(job_id, accessed_at DESC);

CREATE TABLE IF NOT EXISTS marketing_reports (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES marketing_research_jobs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  period_label TEXT NOT NULL,
  report_type TEXT NOT NULL CHECK (report_type IN ('DAILY', 'WEEKLY', 'MONTHLY', 'ON_DEMAND', 'TRIGGERED')),
  confidence_level TEXT NOT NULL CHECK (confidence_level IN ('HIGH', 'MEDIUM', 'LOW')),
  data_coverage_score INTEGER NOT NULL DEFAULT 0,
  predictive_status TEXT NOT NULL CHECK (predictive_status IN ('READY', 'INSUFFICIENT_HISTORY')),
  narrative_markdown TEXT NOT NULL,
  data_json JSONB NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mkt_reports_created ON marketing_reports(created_at DESC);

CREATE TABLE IF NOT EXISTS marketing_insights (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES marketing_reports(id) ON DELETE CASCADE,
  job_id TEXT NOT NULL REFERENCES marketing_research_jobs(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  claim_label TEXT NOT NULL CHECK (claim_label IN ('FACT', 'INFERENCE', 'ASSUMPTION', 'HYPOTHESIS', 'DATA_NEEDED', 'NEED_OWNER_APPROVAL')),
  analysis_layer TEXT NOT NULL CHECK (analysis_layer IN ('DESCRIPTIVE', 'DIAGNOSTIC', 'PREDICTIVE', 'PRESCRIPTIVE')),
  title TEXT NOT NULL,
  priority_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mkt_insights_report ON marketing_insights(report_id, priority_score DESC);

CREATE TABLE IF NOT EXISTS marketing_recommendations (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES marketing_reports(id) ON DELETE CASCADE,
  insight_id TEXT,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  ice_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  estimated_cost_level TEXT NOT NULL CHECK (estimated_cost_level IN ('ZERO_COST', 'LOW', 'MEDIUM', 'HIGH')),
  estimated_cost_rp BIGINT NOT NULL DEFAULT 0,
  urgency TEXT NOT NULL CHECK (urgency IN ('IMMEDIATE', 'THIS_WEEK', 'THIS_MONTH')),
  operational_feasibility TEXT NOT NULL CHECK (operational_feasibility IN ('SAFE', 'MONITOR_CAPACITY', 'HOLD_UNTIL_CAPACITY_FREE')),
  requires_owner_approval BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL CHECK (status IN ('PROPOSED', 'NEED_OWNER_APPROVAL', 'APPROVED', 'REJECTED', 'IN_PROGRESS', 'IMPLEMENTED')),
  decided_by_id TEXT,
  decided_at BIGINT,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mkt_recs_status ON marketing_recommendations(status, ice_score DESC);

CREATE TABLE IF NOT EXISTS marketing_campaigns (
  id TEXT PRIMARY KEY,
  recommendation_id TEXT REFERENCES marketing_recommendations(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  channel TEXT NOT NULL,
  target_segment TEXT NOT NULL,
  budget_rp BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'PENDING_OWNER_APPROVAL', 'APPROVED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'REJECTED')),
  owner_approved_by TEXT,
  owner_approved_at BIGINT,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mkt_campaigns_status ON marketing_campaigns(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS marketing_experiments (
  id TEXT PRIMARY KEY,
  campaign_id TEXT REFERENCES marketing_campaigns(id) ON DELETE SET NULL,
  recommendation_id TEXT REFERENCES marketing_recommendations(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PLANNED', 'RUNNING', 'WON', 'LOST', 'INCONCLUSIVE')),
  sample_size INTEGER NOT NULL DEFAULT 0,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS marketing_agent_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  web_research_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  search_provider TEXT NOT NULL DEFAULT 'GEMINI_GOOGLE_SEARCH',
  market_region TEXT NOT NULL DEFAULT 'Banjarbaru & Kalimantan Selatan',
  pii_masking_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  data_retention_days INTEGER NOT NULL DEFAULT 180,
  data_json JSONB NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS marketing_agent_logs (
  id TEXT PRIMARY KEY,
  job_id TEXT,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'PARTIAL', 'FAILED', 'BLOCKED')),
  message TEXT NOT NULL,
  data_json JSONB NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mkt_logs_created ON marketing_agent_logs(created_at DESC);
