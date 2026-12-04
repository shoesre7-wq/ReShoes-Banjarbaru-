-- Migration 005: ReShoes Banjarbaru Addendum
-- Additive, idempotent migration extending Migration 004 without dropping or breaking any existing table/column.
-- Covers: Customer DB, Mitra B2B/Reseller & Partner Pricing, Pair Queue Codes (RSQ-*),
-- Stage Transition Flag, Pair Inventory Consumption Ledger, Immutable Payment Transactions,
-- Technician Levels & Wage Snapshots, Hold Request/Approval Workflow, Rework Analysis, & Google Sync Logs.

BEGIN;

-- 1. Additive columns on existing tables
ALTER TABLE public.technicians
  ADD COLUMN IF NOT EXISTS level TEXT NOT NULL DEFAULT 'INTERMEDIATE',
  ADD COLUMN IF NOT EXISTS base_wage_rate_rp BIGINT NOT NULL DEFAULT 18000;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS entity_type TEXT NOT NULL DEFAULT 'CUSTOMER',
  ADD COLUMN IF NOT EXISTS customer_id TEXT,
  ADD COLUMN IF NOT EXISTS partner_id TEXT,
  ADD COLUMN IF NOT EXISTS partner_order_number TEXT,
  ADD COLUMN IF NOT EXISTS other_direct_cost_rp BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_bill_rp BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS down_payment_rp BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS amount_paid_rp BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'UNPAID',
  ADD COLUMN IF NOT EXISTS deadline_millis BIGINT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_orders_entity_type'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT chk_orders_entity_type CHECK (entity_type IN ('CUSTOMER', 'PARTNER'));
  END IF;
END $$;

ALTER TABLE public.shoes
  ADD COLUMN IF NOT EXISTS queue_code TEXT,
  ADD COLUMN IF NOT EXISTS entity_type TEXT NOT NULL DEFAULT 'CUSTOMER',
  ADD COLUMN IF NOT EXISTS customer_id TEXT,
  ADD COLUMN IF NOT EXISTS partner_id TEXT,
  ADD COLUMN IF NOT EXISTS stage_transition_flag BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS last_stage_transition_at_millis BIGINT,
  ADD COLUMN IF NOT EXISTS is_express_priority BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS priority_reason TEXT,
  ADD COLUMN IF NOT EXISTS direct_material_cost_rp BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS other_direct_cost_rp BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deadline_millis BIGINT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_shoes_workshop_queue_code
  ON public.shoes (workshop_id, queue_code)
  WHERE queue_code IS NOT NULL;

ALTER TABLE public.technician_earnings
  ADD COLUMN IF NOT EXISTS technician_level TEXT NOT NULL DEFAULT 'INTERMEDIATE',
  ADD COLUMN IF NOT EXISTS wage_method TEXT NOT NULL DEFAULT 'STAGE_BASED',
  ADD COLUMN IF NOT EXISTS wage_rate_snapshot_rp BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'APPROVED';

-- Expand notifications CHECK constraint safely for HOLD_APPROVED / HOLD_REJECTED
DO $$
DECLARE
  v_con TEXT;
BEGIN
  SELECT c.conname INTO v_con
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname = 'notifications'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) LIKE '%notification_type%';

  IF v_con IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT %I', v_con);
  END IF;

  ALTER TABLE public.notifications
    ADD CONSTRAINT chk_notifications_type
    CHECK (notification_type IN (
      'NEW_ORDER', 'TECHNICIAN_TURN', 'STAGE_COMPLETED', 'REMINDER',
      'OVERDUE', 'REWORK', 'HOLD', 'HOLD_APPROVED', 'HOLD_REJECTED', 'QC_APPROVED'
    ));
END $$;

-- 2. Customer Database (phone is indexed but NEVER primary key)
CREATE TABLE IF NOT EXISTS public.customers (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  customer_code TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  address TEXT,
  first_tx_at BIGINT,
  last_tx_at BIGINT,
  total_orders INTEGER NOT NULL DEFAULT 0,
  total_pairs INTEGER NOT NULL DEFAULT 0,
  total_spent_rp BIGINT NOT NULL DEFAULT 0,
  segment TEXT NOT NULL DEFAULT 'NEW' CHECK (segment IN ('NEW', 'REPEAT', 'VIP', 'B2B_PARTNER')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workshop_id, customer_code)
);

CREATE INDEX IF NOT EXISTS idx_customers_workshop_phone
  ON public.customers (workshop_id, phone);

-- 3. Partners (Mitra B2B / Reseller) & Custom Pricing Agreements
CREATE TABLE IF NOT EXISTS public.partners (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  partner_code TEXT NOT NULL,
  partner_name TEXT NOT NULL,
  contact_person TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT,
  partner_type TEXT NOT NULL DEFAULT 'RESELLER' CHECK (partner_type IN ('RESELLER', 'CORPORATE', 'COMMUNITY', 'LAUNDRY_PARTNER')),
  payment_terms TEXT NOT NULL DEFAULT 'Tempo 7 Hari',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workshop_id, partner_code)
);

CREATE TABLE IF NOT EXISTS public.partner_pricing_rules (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  partner_id TEXT NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  catalog_code TEXT NOT NULL,
  service_name TEXT NOT NULL,
  partner_price_rp BIGINT NOT NULL CHECK (partner_price_rp >= 0),
  notes TEXT,
  UNIQUE (partner_id, catalog_code)
);

-- 4. Pair-Level Inventory Consumption Ledger
CREATE TABLE IF NOT EXISTS public.pair_inventory_usage (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  shoe_id TEXT NOT NULL REFERENCES public.shoes(id) ON DELETE CASCADE,
  inventory_item_id TEXT NOT NULL,
  inventory_item_name TEXT NOT NULL,
  unit TEXT NOT NULL,
  quantity_used NUMERIC(12, 3) NOT NULL CHECK (quantity_used > 0),
  unit_cost_rp BIGINT NOT NULL CHECK (unit_cost_rp >= 0),
  total_cost_rp BIGINT NOT NULL CHECK (total_cost_rp >= 0),
  stock_before NUMERIC(12, 3) NOT NULL DEFAULT 0,
  stock_after NUMERIC(12, 3) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'CONSUMED'
    CHECK (status IN ('RESERVED', 'ISSUED', 'CONSUMED', 'RETURNED', 'REVERSED')),
  notes TEXT,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pair_inv_usage_shoe
  ON public.pair_inventory_usage (workshop_id, shoe_id, status);

-- 5. Immutable Payment Transactions Ledger (DP, gradual payments, refunds, reversals)
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL DEFAULT 'CUSTOMER' CHECK (entity_type IN ('CUSTOMER', 'PARTNER')),
  customer_id TEXT,
  partner_id TEXT,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('DP', 'PAYMENT', 'REFUND', 'REVERSAL')),
  amount_rp BIGINT NOT NULL,
  method TEXT NOT NULL,
  payment_date_millis BIGINT NOT NULL,
  notes TEXT,
  reversed_transaction_id TEXT,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_order
  ON public.payment_transactions (workshop_id, order_id, payment_date_millis DESC);

-- 6. Technician Hold Requests & Owner/Admin Approval Workflow
CREATE TABLE IF NOT EXISTS public.hold_requests (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  shoe_id TEXT NOT NULL REFERENCES public.shoes(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  technician_id TEXT NOT NULL,
  technician_name TEXT NOT NULL,
  requested_by_account_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (LENGTH(TRIM(reason)) > 0),
  requested_duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (requested_duration_minutes > 0),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'RELEASED')),
  reviewed_by_id TEXT,
  reviewed_by_name TEXT,
  review_notes TEXT,
  reviewed_at BIGINT,
  released_at BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hold_requests_status
  ON public.hold_requests (workshop_id, status, created_at DESC);

-- 7. Rework Analysis Records
CREATE TABLE IF NOT EXISTS public.rework_records (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  shoe_id TEXT NOT NULL REFERENCES public.shoes(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  original_service_name TEXT NOT NULL,
  original_technician_id TEXT,
  original_technician_name TEXT,
  rework_reason TEXT NOT NULL,
  defect_category TEXT NOT NULL DEFAULT 'WORKMANSHIP'
    CHECK (defect_category IN ('WORKMANSHIP', 'MATERIAL_QUALITY', 'PRIOR_DAMAGE', 'DIAGNOSIS_ERROR', 'EXTERNAL_FACTOR', 'CUSTOMER_REQUEST')),
  responsible_technician_id TEXT,
  responsible_technician_name TEXT,
  additional_material_cost_rp BIGINT NOT NULL DEFAULT 0,
  additional_labor_cost_rp BIGINT NOT NULL DEFAULT 0,
  rework_date_millis BIGINT NOT NULL,
  inspector_id TEXT NOT NULL,
  inspector_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rework_records_workshop
  ON public.rework_records (workshop_id, rework_date_millis DESC);

-- 8. Google Workspace Sync Audit Log (Docs & Sheets)
CREATE TABLE IF NOT EXISTS public.google_sync_logs (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  sync_type TEXT NOT NULL CHECK (sync_type IN ('DOCS_CUSTOMER', 'DOCS_DOCUMENT', 'SHEETS_CUSTOMERS')),
  target_label TEXT NOT NULL,
  resource_url TEXT,
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'ERROR')),
  rows_synced INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Strict Owner/Admin Helper + Atomic Hold Approval RPC (blocks self-approval & technician approval)
CREATE OR REPLACE FUNCTION public.is_workshop_admin_or_owner(p_workshop_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workshop_members m
    WHERE m.workshop_id = p_workshop_id
      AND m.active = TRUE
      AND m.role IN ('OWNER', 'ADMIN')
      AND (m.uid = public.current_actor_uid() OR m.id = public.current_actor_uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.rpc_review_hold_request(
  p_request_id TEXT,
  p_decision TEXT,
  p_review_notes TEXT DEFAULT NULL
)
RETURNS public.hold_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid TEXT;
  v_reviewer public.workshop_members;
  v_req public.hold_requests;
  v_shoe public.shoes;
  v_now BIGINT;
BEGIN
  v_uid := public.current_actor_uid();
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF p_decision NOT IN ('APPROVED', 'REJECTED') THEN RAISE EXCEPTION 'INVALID_DECISION'; END IF;

  SELECT * INTO v_req FROM public.hold_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'HOLD_REQUEST_NOT_FOUND'; END IF;

  SELECT * INTO v_reviewer
  FROM public.workshop_members m
  WHERE m.workshop_id = v_req.workshop_id
    AND m.active = TRUE
    AND m.role IN ('OWNER', 'ADMIN')
    AND (m.uid = v_uid OR m.id = v_uid)
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN_OWNER_ADMIN_ONLY';
  END IF;

  IF v_req.requested_by_account_id = v_reviewer.id THEN
    RAISE EXCEPTION 'FORBIDDEN_SELF_APPROVAL';
  END IF;

  IF v_req.status <> 'PENDING' THEN
    RAISE EXCEPTION 'HOLD_REQUEST_ALREADY_REVIEWED';
  END IF;

  v_now := (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT;

  UPDATE public.hold_requests
  SET status = p_decision,
      reviewed_by_id = v_reviewer.id,
      reviewed_by_name = v_reviewer.display_name,
      review_notes = COALESCE(NULLIF(TRIM(p_review_notes), ''), v_req.reason),
      reviewed_at = v_now,
      updated_at = NOW()
  WHERE id = p_request_id
  RETURNING * INTO v_req;

  SELECT * INTO v_shoe FROM public.shoes WHERE id = v_req.shoe_id FOR UPDATE;

  IF p_decision = 'APPROVED' THEN
    UPDATE public.shoes
    SET queue_status = 'HOLD',
        hold_reason = v_req.reason,
        held_by_id = v_reviewer.id,
        held_at_millis = v_now,
        updated_at = NOW()
    WHERE id = v_req.shoe_id;
  END IF;

  INSERT INTO public.notifications(
    id, workshop_id, user_id, work_order_id, shoe_code, notification_type, title, message, idempotency_key
  )
  VALUES (
    'notif_' || gen_random_uuid(),
    v_req.workshop_id,
    v_req.requested_by_account_id,
    v_req.shoe_id,
    COALESCE(v_shoe.shoe_code, v_req.shoe_id),
    CASE WHEN p_decision = 'APPROVED' THEN 'HOLD_APPROVED' ELSE 'HOLD_REJECTED' END,
    CASE WHEN p_decision = 'APPROVED' THEN 'Pengajuan Hold Disetujui' ELSE 'Pengajuan Hold Ditolak' END,
    'Pair ' || COALESCE(v_shoe.shoe_code, v_req.shoe_id) || ' (' || v_req.reason || ')',
    'hold_review:' || v_req.id || ':' || p_decision
  )
  ON CONFLICT (user_id, idempotency_key) DO NOTHING;

  RETURN v_req;
END;
$$;

-- 10. Enable RLS & Enforce Multi-Workshop + Role Policies on New Tables
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pair_inventory_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hold_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rework_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_sync_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_customers_member_read ON public.customers;
CREATE POLICY p_customers_member_read ON public.customers
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_customers_admin_write ON public.customers;
CREATE POLICY p_customers_admin_write ON public.customers
  FOR ALL TO authenticated
  USING (public.is_workshop_admin_or_owner(workshop_id))
  WITH CHECK (public.is_workshop_admin_or_owner(workshop_id));

DROP POLICY IF EXISTS p_partners_member_read ON public.partners;
CREATE POLICY p_partners_member_read ON public.partners
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_partners_admin_write ON public.partners;
CREATE POLICY p_partners_admin_write ON public.partners
  FOR ALL TO authenticated
  USING (public.is_workshop_admin_or_owner(workshop_id))
  WITH CHECK (public.is_workshop_admin_or_owner(workshop_id));

DROP POLICY IF EXISTS p_partner_rules_member_read ON public.partner_pricing_rules;
CREATE POLICY p_partner_rules_member_read ON public.partner_pricing_rules
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_partner_rules_admin_write ON public.partner_pricing_rules;
CREATE POLICY p_partner_rules_admin_write ON public.partner_pricing_rules
  FOR ALL TO authenticated
  USING (public.is_workshop_admin_or_owner(workshop_id))
  WITH CHECK (public.is_workshop_admin_or_owner(workshop_id));

DROP POLICY IF EXISTS p_pair_inv_member_read ON public.pair_inventory_usage;
CREATE POLICY p_pair_inv_member_read ON public.pair_inventory_usage
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_pair_inv_member_insert ON public.pair_inventory_usage;
CREATE POLICY p_pair_inv_member_insert ON public.pair_inventory_usage
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_payment_tx_admin_read ON public.payment_transactions;
CREATE POLICY p_payment_tx_admin_read ON public.payment_transactions
  FOR SELECT TO authenticated
  USING (public.is_workshop_admin_or_owner(workshop_id));

DROP POLICY IF EXISTS p_hold_requests_member_read ON public.hold_requests;
CREATE POLICY p_hold_requests_member_read ON public.hold_requests
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_hold_requests_member_insert ON public.hold_requests;
CREATE POLICY p_hold_requests_member_insert ON public.hold_requests
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workshop_member(workshop_id) AND status = 'PENDING');

DROP POLICY IF EXISTS p_rework_records_supervisor_read ON public.rework_records;
CREATE POLICY p_rework_records_supervisor_read ON public.rework_records
  FOR SELECT TO authenticated
  USING (public.is_workshop_supervisor(workshop_id));

DROP POLICY IF EXISTS p_google_sync_admin_all ON public.google_sync_logs;
CREATE POLICY p_google_sync_admin_all ON public.google_sync_logs
  FOR ALL TO authenticated
  USING (public.is_workshop_admin_or_owner(workshop_id))
  WITH CHECK (public.is_workshop_admin_or_owner(workshop_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.customers,
  public.partners,
  public.partner_pricing_rules,
  public.google_sync_logs
TO authenticated;

GRANT SELECT, INSERT ON public.pair_inventory_usage, public.hold_requests TO authenticated;
GRANT SELECT ON public.payment_transactions, public.rework_records TO authenticated;
GRANT EXECUTE ON FUNCTION
  public.is_workshop_admin_or_owner(TEXT),
  public.rpc_review_hold_request(TEXT, TEXT, TEXT)
TO authenticated;

COMMIT;
