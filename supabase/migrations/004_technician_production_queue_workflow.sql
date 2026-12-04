-- Migration 004: Technician Production Queue & FIFO Workflow Control
-- Compatible with PostgreSQL 15+ / Supabase (Multi-Workshop Isolated + Strict RLS + Atomic RPCs)

BEGIN;

-- 0. Bootstrap compatibility guards for fresh/non-Supabase PostgreSQL test environments
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
    CREATE SCHEMA auth;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'auth' AND p.proname = 'uid'
  ) THEN
    EXECUTE $fn$
      CREATE FUNCTION auth.uid()
      RETURNS UUID
      LANGUAGE sql
      STABLE
      AS $body$
        SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::UUID;
      $body$;
    $fn$;
  END IF;
END $$;

-- 1. Base / Extended Workshop Tables with mandatory workshop_id isolation
CREATE TABLE IF NOT EXISTS public.workshop_members (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  uid TEXT,
  email TEXT,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'QC_INSPECTOR', 'TECHNICIAN')),
  linked_technician_id TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.workshop_members
  ADD COLUMN IF NOT EXISTS workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  ADD COLUMN IF NOT EXISTS uid TEXT,
  ADD COLUMN IF NOT EXISTS linked_technician_id TEXT,
  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_workshop_members_lookup
  ON public.workshop_members (workshop_id, uid, active);

CREATE TABLE IF NOT EXISTS public.technicians (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  linked_account_id TEXT,
  name TEXT NOT NULL,
  skills TEXT[] NOT NULL DEFAULT '{}',
  max_active_tasks INTEGER NOT NULL DEFAULT 3,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.technicians
  ADD COLUMN IF NOT EXISTS workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  ADD COLUMN IF NOT EXISTS skills TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS max_active_tasks INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  order_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS workshop_id TEXT NOT NULL DEFAULT 'reshoes_main';

CREATE TABLE IF NOT EXISTS public.shoes (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  shoe_code TEXT NOT NULL,
  service_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'WAITING',
  global_queue_seq BIGINT,
  queue_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (queue_status IN ('ACTIVE', 'HOLD', 'BLOCKED', 'COMPLETED')),
  hold_reason TEXT,
  held_by_id TEXT,
  held_at_millis BIGINT,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.shoes
  ADD COLUMN IF NOT EXISTS workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'WAITING',
  ADD COLUMN IF NOT EXISTS global_queue_seq BIGINT,
  ADD COLUMN IF NOT EXISTS queue_status TEXT NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS hold_reason TEXT,
  ADD COLUMN IF NOT EXISTS held_by_id TEXT,
  ADD COLUMN IF NOT EXISTS held_at_millis BIGINT,
  ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_shoes_workshop_global_seq
  ON public.shoes (workshop_id, global_queue_seq ASC, created_at ASC);

-- 2. Production Queues (per workshop + service_type + stage FIFO ordering)
CREATE TABLE IF NOT EXISTS public.production_queues (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  queue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  service_type TEXT NOT NULL,
  stage_id TEXT NOT NULL,
  stage_queue_key TEXT NOT NULL,
  queue_number INTEGER NOT NULL CHECK (queue_number > 0),
  work_order_id TEXT NOT NULL REFERENCES public.shoes(id) ON DELETE CASCADE,
  assignment_id TEXT NOT NULL,
  queue_status TEXT NOT NULL DEFAULT 'LOCKED'
    CHECK (queue_status IN ('LOCKED', 'WAITING', 'READY', 'CLAIMED', 'IN_PROGRESS', 'PENDING_QC', 'APPROVED', 'REWORK', 'HOLD', 'BLOCKED', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workshop_id, stage_queue_key, work_order_id)
);

ALTER TABLE public.production_queues
  ADD COLUMN IF NOT EXISTS workshop_id TEXT NOT NULL DEFAULT 'reshoes_main';

CREATE INDEX IF NOT EXISTS idx_production_queues_fifo
  ON public.production_queues (workshop_id, stage_queue_key, queue_status, queue_number);

-- 3. Production Stage Tasks (normalized stage execution, SOP & lock tracking)
CREATE TABLE IF NOT EXISTS public.production_stage_tasks (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  work_order_id TEXT NOT NULL REFERENCES public.shoes(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  service_code TEXT NOT NULL,
  stage_id TEXT NOT NULL,
  stage_name TEXT NOT NULL,
  stage_sequence INTEGER NOT NULL CHECK (stage_sequence >= 0),
  required_skill TEXT NOT NULL DEFAULT 'DEEP_CLEAN',
  wage_snapshot_rp BIGINT NOT NULL DEFAULT 0,
  require_qc BOOLEAN NOT NULL DEFAULT TRUE,
  require_photo_before BOOLEAN NOT NULL DEFAULT FALSE,
  require_photo_process BOOLEAN NOT NULL DEFAULT FALSE,
  require_photo_after BOOLEAN NOT NULL DEFAULT FALSE,
  queue_number INTEGER NOT NULL DEFAULT 1,
  assigned_technician_id TEXT,
  assigned_to_account_id TEXT,
  task_status TEXT NOT NULL DEFAULT 'LOCKED'
    CHECK (task_status IN ('LOCKED', 'WAITING', 'READY', 'CLAIMED', 'IN_PROGRESS', 'PENDING_QC', 'APPROVED', 'REWORK', 'ARCHIVED')),
  claimed_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  notes TEXT,
  qc_rejection_reason TEXT,
  rework_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.production_stage_tasks
  ADD COLUMN IF NOT EXISTS workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  ADD COLUMN IF NOT EXISTS required_skill TEXT NOT NULL DEFAULT 'DEEP_CLEAN',
  ADD COLUMN IF NOT EXISTS wage_snapshot_rp BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS require_qc BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS require_photo_before BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS require_photo_process BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS require_photo_after BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS assigned_to_account_id TEXT,
  ADD COLUMN IF NOT EXISTS qc_rejection_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_stage_tasks_wo_seq
  ON public.production_stage_tasks (work_order_id, stage_sequence);

CREATE INDEX IF NOT EXISTS idx_stage_tasks_stage_fifo
  ON public.production_stage_tasks (workshop_id, service_code, stage_id, task_status, queue_number);

-- 4. Work Photos (SOP photo verification backing complete_stage_task)
CREATE TABLE IF NOT EXISTS public.work_photos (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  assignment_id TEXT NOT NULL REFERENCES public.production_stage_tasks(id) ON DELETE CASCADE,
  shoe_id TEXT NOT NULL REFERENCES public.shoes(id) ON DELETE CASCADE,
  photo_type TEXT NOT NULL CHECK (photo_type IN ('BEFORE', 'PROCESS', 'AFTER')),
  image_url TEXT NOT NULL,
  uploaded_by_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_work_photos_assignment
  ON public.work_photos (assignment_id, photo_type);

-- 5. Production Stage History (immutable timeline per work order)
CREATE TABLE IF NOT EXISTS public.production_stage_history (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  work_order_id TEXT NOT NULL REFERENCES public.shoes(id) ON DELETE CASCADE,
  stage_id TEXT NOT NULL,
  technician_id TEXT,
  actor_id TEXT,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  notes TEXT,
  event_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.production_stage_history
  ADD COLUMN IF NOT EXISTS workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  ADD COLUMN IF NOT EXISTS actor_id TEXT;

CREATE INDEX IF NOT EXISTS idx_stage_history_wo
  ON public.production_stage_history (workshop_id, work_order_id, event_timestamp DESC);

-- 6. Supervisor Queue Overrides (audit trail when bypassing or reordering FIFO)
CREATE TABLE IF NOT EXISTS public.production_queue_overrides (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  work_order_id TEXT NOT NULL REFERENCES public.shoes(id) ON DELETE CASCADE,
  stage_id TEXT NOT NULL,
  old_queue_number INTEGER NOT NULL,
  new_queue_number INTEGER NOT NULL,
  supervisor_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (LENGTH(TRIM(reason)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.production_queue_overrides
  ADD COLUMN IF NOT EXISTS workshop_id TEXT NOT NULL DEFAULT 'reshoes_main';

-- 7. Notifications (idempotent multi-device in-app + realtime alert store)
CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  user_id TEXT NOT NULL,
  work_order_id TEXT NOT NULL,
  shoe_code TEXT NOT NULL,
  notification_type TEXT NOT NULL
    CHECK (notification_type IN ('NEW_ORDER', 'TECHNICIAN_TURN', 'STAGE_COMPLETED', 'REMINDER', 'OVERDUE', 'REWORK', 'HOLD', 'QC_APPROVED')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  idempotency_key TEXT NOT NULL,
  deep_link_screen TEXT NOT NULL DEFAULT 'production_queue',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, idempotency_key)
);

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS workshop_id TEXT NOT NULL DEFAULT 'reshoes_main';

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (workshop_id, user_id, is_read, created_at DESC);

-- 8. Production Audit Logs (strict immutable security & supervisor action log)
CREATE TABLE IF NOT EXISTS public.production_audit_logs (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  work_order_code TEXT,
  stage_name TEXT,
  old_value TEXT,
  new_value TEXT,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.production_audit_logs
  ADD COLUMN IF NOT EXISTS workshop_id TEXT NOT NULL DEFAULT 'reshoes_main';

-- 9. Idempotency Keys (network retry & disconnect safety)
CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  key TEXT NOT NULL,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  action TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  response_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workshop_id, actor_id, action, key)
);

-- 10. Technician Earnings & Payroll Deduplication (1 earning per stage assignment)
CREATE TABLE IF NOT EXISTS public.technician_earnings (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  technician_id TEXT NOT NULL,
  assignment_id TEXT NOT NULL,
  shoe_id TEXT NOT NULL,
  amount_rp BIGINT NOT NULL DEFAULT 0,
  period_month TEXT NOT NULL,
  paid_status TEXT NOT NULL DEFAULT 'UNPAID',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.technician_earnings
  ADD COLUMN IF NOT EXISTS workshop_id TEXT NOT NULL DEFAULT 'reshoes_main';

ALTER TABLE public.technician_earnings
  DROP CONSTRAINT IF EXISTS uq_technician_earnings_assignment;
ALTER TABLE public.technician_earnings
  ADD CONSTRAINT uq_technician_earnings_assignment UNIQUE (assignment_id);

-- 11. Auth & Multi-Workshop RLS Helper Functions
CREATE OR REPLACE FUNCTION public.current_actor_uid()
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = public, auth, pg_temp
AS $$
  SELECT NULLIF(COALESCE(auth.uid()::TEXT, current_setting('request.jwt.claim.sub', true)), '');
$$;

CREATE OR REPLACE FUNCTION public.is_workshop_member(p_workshop_id TEXT)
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
      AND (m.uid = public.current_actor_uid() OR m.id = public.current_actor_uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_workshop_supervisor(p_workshop_id TEXT)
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
      AND m.role IN ('OWNER', 'ADMIN', 'QC_INSPECTOR')
      AND (m.uid = public.current_actor_uid() OR m.id = public.current_actor_uid())
  );
$$;

-- 12. Helper: Recompute FIFO READY vs WAITING head-of-line scoped to (workshop_id, service_code, stage_id)
CREATE OR REPLACE FUNCTION public.recompute_stage_queue_fifo(
  p_workshop_id TEXT,
  p_service_code TEXT,
  p_stage_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_head_id TEXT;
BEGIN
  -- Demote any READY/WAITING row on HOLD/BLOCKED shoes back to WAITING so they do not deadlock
  UPDATE public.production_stage_tasks t
  SET task_status = 'WAITING',
      updated_at = NOW()
  FROM public.shoes s
  WHERE s.id = t.work_order_id
    AND t.workshop_id = p_workshop_id
    AND t.service_code = p_service_code
    AND t.stage_id = p_stage_id
    AND t.task_status = 'READY'
    AND (s.queue_status <> 'ACTIVE' OR s.archived = TRUE);

  -- Pick eligible head-of-line within this workshop + service + stage
  SELECT t.id INTO v_head_id
  FROM public.production_stage_tasks t
  JOIN public.shoes s ON s.id = t.work_order_id
  WHERE t.workshop_id = p_workshop_id
    AND t.service_code = p_service_code
    AND t.stage_id = p_stage_id
    AND t.task_status IN ('WAITING', 'READY')
    AND s.queue_status = 'ACTIVE'
    AND s.archived = FALSE
    AND NOT EXISTS (
      SELECT 1 FROM public.production_stage_tasks prev_t
      WHERE prev_t.work_order_id = t.work_order_id
        AND prev_t.stage_sequence < t.stage_sequence
        AND prev_t.task_status <> 'APPROVED'
    )
  ORDER BY t.queue_number ASC, COALESCE(s.global_queue_seq, 999999999) ASC, t.created_at ASC, s.shoe_code ASC
  LIMIT 1
  FOR UPDATE OF t SKIP LOCKED;

  UPDATE public.production_stage_tasks t
  SET task_status = CASE WHEN t.id = v_head_id THEN 'READY' ELSE 'WAITING' END,
      updated_at = NOW()
  FROM public.shoes s
  WHERE s.id = t.work_order_id
    AND t.workshop_id = p_workshop_id
    AND t.service_code = p_service_code
    AND t.stage_id = p_stage_id
    AND t.task_status IN ('WAITING', 'READY')
    AND s.queue_status = 'ACTIVE'
    AND s.archived = FALSE;

  UPDATE public.production_queues pq
  SET queue_status = CASE
        WHEN s.queue_status <> 'ACTIVE' THEN s.queue_status
        ELSE t.task_status
      END,
      queue_number = t.queue_number,
      updated_at = NOW()
  FROM public.production_stage_tasks t
  JOIN public.shoes s ON s.id = t.work_order_id
  WHERE pq.assignment_id = t.id
    AND t.workshop_id = p_workshop_id
    AND t.service_code = p_service_code
    AND t.stage_id = p_stage_id;
END;
$$;

-- 13. Atomic RPC: Claim Stage Task with strict multi-workshop auth, FIFO, concurrency lock & idempotency
CREATE OR REPLACE FUNCTION public.rpc_claim_stage_task(
  p_task_id TEXT,
  p_technician_id TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.production_stage_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid TEXT;
  v_actor public.workshop_members;
  v_task public.production_stage_tasks;
  v_shoe public.shoes;
  v_tech public.technicians;
  v_blocker_wo TEXT;
  v_active_cnt INTEGER;
  v_cached_json JSONB;
BEGIN
  v_uid := public.current_actor_uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_task
  FROM public.production_stage_tasks
  WHERE id = p_task_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TASK_NOT_FOUND';
  END IF;

  SELECT * INTO v_actor
  FROM public.workshop_members m
  WHERE m.workshop_id = v_task.workshop_id
    AND m.active = TRUE
    AND (m.uid = v_uid OR m.id = v_uid)
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN_CROSS_WORKSHOP';
  END IF;

  IF p_idempotency_key IS NOT NULL AND LENGTH(TRIM(p_idempotency_key)) > 0 THEN
    SELECT ik.response_json INTO v_cached_json
    FROM public.idempotency_keys ik
    WHERE ik.workshop_id = v_task.workshop_id
      AND ik.actor_id = v_actor.id
      AND ik.action = 'CLAIM'
      AND ik.key = p_idempotency_key;

    IF FOUND THEN
      RETURN jsonb_populate_record(NULL::public.production_stage_tasks, v_cached_json);
    END IF;
  END IF;

  SELECT * INTO v_shoe FROM public.shoes WHERE id = v_task.work_order_id FOR UPDATE;
  IF v_shoe.queue_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'ORDER_HELD_OR_BLOCKED';
  END IF;

  IF v_task.task_status IN ('CLAIMED', 'IN_PROGRESS', 'PENDING_QC', 'APPROVED') THEN
    RAISE EXCEPTION 'ALREADY_CLAIMED';
  END IF;

  IF v_task.task_status = 'LOCKED' THEN
    RAISE EXCEPTION 'PREVIOUS_STAGE_INCOMPLETE';
  END IF;

  PERFORM public.recompute_stage_queue_fifo(v_task.workshop_id, v_task.service_code, v_task.stage_id);
  SELECT * INTO v_task FROM public.production_stage_tasks WHERE id = p_task_id;

  IF v_task.task_status <> 'READY' THEN
    SELECT s.shoe_code INTO v_blocker_wo
    FROM public.production_stage_tasks t
    JOIN public.shoes s ON s.id = t.work_order_id
    WHERE t.workshop_id = v_task.workshop_id
      AND t.service_code = v_task.service_code
      AND t.stage_id = v_task.stage_id
      AND t.task_status = 'READY'
      AND s.queue_status = 'ACTIVE'
    ORDER BY t.queue_number ASC
    LIMIT 1;

    RAISE EXCEPTION 'FIFO_VIOLATION:%', COALESCE(v_blocker_wo, 'QUEUE_LOCKED');
  END IF;

  IF v_actor.role IN ('OWNER', 'ADMIN', 'QC_INSPECTOR') AND p_technician_id IS NOT NULL THEN
    SELECT * INTO v_tech FROM public.technicians
    WHERE id = p_technician_id AND workshop_id = v_task.workshop_id AND active = TRUE;
  ELSIF v_actor.linked_technician_id IS NOT NULL THEN
    SELECT * INTO v_tech FROM public.technicians
    WHERE id = v_actor.linked_technician_id AND workshop_id = v_task.workshop_id AND active = TRUE;
  ELSE
    SELECT * INTO v_tech FROM public.technicians
    WHERE linked_account_id = v_actor.id AND workshop_id = v_task.workshop_id AND active = TRUE;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NO_TECHNICIAN_PROFILE';
  END IF;

  IF v_actor.role NOT IN ('OWNER', 'ADMIN', 'QC_INSPECTOR')
     AND NOT (v_task.required_skill = ANY(v_tech.skills)) THEN
    RAISE EXCEPTION 'SKILL_MISMATCH';
  END IF;

  SELECT COUNT(*) INTO v_active_cnt
  FROM public.production_stage_tasks
  WHERE workshop_id = v_task.workshop_id
    AND assigned_technician_id = v_tech.id
    AND task_status IN ('CLAIMED', 'IN_PROGRESS', 'REWORK');

  IF v_active_cnt >= GREATEST(1, v_tech.max_active_tasks) THEN
    RAISE EXCEPTION 'TECH_CAPACITY_FULL';
  END IF;

  UPDATE public.production_stage_tasks
  SET task_status = 'CLAIMED',
      assigned_technician_id = v_tech.id,
      assigned_to_account_id = v_actor.id,
      claimed_at = NOW(),
      updated_at = NOW()
  WHERE id = p_task_id
  RETURNING * INTO v_task;

  UPDATE public.shoes
  SET status = CASE WHEN status = 'WAITING' THEN 'IN_PROGRESS' ELSE status END,
      updated_at = NOW()
  WHERE id = v_task.work_order_id;

  INSERT INTO public.production_stage_history(
    id, workshop_id, work_order_id, stage_id, technician_id, actor_id, previous_status, new_status, notes
  )
  VALUES (
    'hist_' || gen_random_uuid(), v_task.workshop_id, v_task.work_order_id, v_task.stage_id,
    v_tech.id, v_actor.id, 'READY', 'CLAIMED', 'Antrean diambil teknisi'
  );

  INSERT INTO public.production_audit_logs(
    id, workshop_id, actor_id, actor_name, actor_role, action, entity_type, entity_id,
    work_order_code, stage_name, old_value, new_value, reason
  )
  VALUES (
    'paud_' || gen_random_uuid(), v_task.workshop_id, v_actor.id, v_actor.display_name, v_actor.role,
    'CLAIM_STAGE', 'WorkAssignment', v_task.id, v_shoe.shoe_code, v_task.stage_name, 'READY', 'CLAIMED',
    'Klaim antrean FIFO #' || v_task.queue_number
  );

  PERFORM public.recompute_stage_queue_fifo(v_task.workshop_id, v_task.service_code, v_task.stage_id);

  IF p_idempotency_key IS NOT NULL AND LENGTH(TRIM(p_idempotency_key)) > 0 THEN
    INSERT INTO public.idempotency_keys(key, workshop_id, action, actor_id, response_json)
    VALUES (p_idempotency_key, v_task.workshop_id, 'CLAIM', v_actor.id, to_jsonb(v_task))
    ON CONFLICT (workshop_id, actor_id, action, key) DO NOTHING;
  END IF;

  RETURN v_task;
END;
$$;

-- 14. Atomic RPC: Start Stage Task
CREATE OR REPLACE FUNCTION public.rpc_start_stage_task(
  p_task_id TEXT,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.production_stage_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid TEXT;
  v_actor public.workshop_members;
  v_task public.production_stage_tasks;
  v_shoe public.shoes;
  v_prev_status TEXT;
  v_cached_json JSONB;
BEGIN
  v_uid := public.current_actor_uid();
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;

  SELECT * INTO v_task FROM public.production_stage_tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TASK_NOT_FOUND'; END IF;

  SELECT * INTO v_actor FROM public.workshop_members m
  WHERE m.workshop_id = v_task.workshop_id AND m.active = TRUE AND (m.uid = v_uid OR m.id = v_uid) LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN_CROSS_WORKSHOP'; END IF;

  IF p_idempotency_key IS NOT NULL AND LENGTH(TRIM(p_idempotency_key)) > 0 THEN
    SELECT ik.response_json INTO v_cached_json FROM public.idempotency_keys ik
    WHERE ik.workshop_id = v_task.workshop_id AND ik.actor_id = v_actor.id AND ik.action = 'START' AND ik.key = p_idempotency_key;
    IF FOUND THEN
      RETURN jsonb_populate_record(NULL::public.production_stage_tasks, v_cached_json);
    END IF;
  END IF;

  SELECT * INTO v_shoe FROM public.shoes WHERE id = v_task.work_order_id FOR UPDATE;
  IF v_shoe.queue_status <> 'ACTIVE' THEN RAISE EXCEPTION 'ORDER_HELD_OR_BLOCKED'; END IF;

  IF v_task.task_status NOT IN ('CLAIMED', 'REWORK') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION';
  END IF;

  IF v_actor.role NOT IN ('OWNER', 'ADMIN', 'QC_INSPECTOR')
     AND v_actor.linked_technician_id IS NOT NULL
     AND v_task.assigned_technician_id <> v_actor.linked_technician_id THEN
    RAISE EXCEPTION 'NOT_ASSIGNED_TECH';
  END IF;

  v_prev_status := v_task.task_status;
  UPDATE public.production_stage_tasks
  SET task_status = 'IN_PROGRESS',
      started_at = COALESCE(started_at, NOW()),
      updated_at = NOW()
  WHERE id = p_task_id
  RETURNING * INTO v_task;

  UPDATE public.shoes SET status = 'IN_PROGRESS', updated_at = NOW() WHERE id = v_task.work_order_id;
  UPDATE public.production_queues SET queue_status = 'IN_PROGRESS', updated_at = NOW() WHERE assignment_id = v_task.id;

  INSERT INTO public.production_stage_history(
    id, workshop_id, work_order_id, stage_id, technician_id, actor_id, previous_status, new_status, notes
  )
  VALUES (
    'hist_' || gen_random_uuid(), v_task.workshop_id, v_task.work_order_id, v_task.stage_id,
    v_task.assigned_technician_id, v_actor.id, v_prev_status, 'IN_PROGRESS', 'Pengerjaan dimulai teknisi'
  );

  IF p_idempotency_key IS NOT NULL AND LENGTH(TRIM(p_idempotency_key)) > 0 THEN
    INSERT INTO public.idempotency_keys(key, workshop_id, action, actor_id, response_json)
    VALUES (p_idempotency_key, v_task.workshop_id, 'START', v_actor.id, to_jsonb(v_task))
    ON CONFLICT (workshop_id, actor_id, action, key) DO NOTHING;
  END IF;

  RETURN v_task;
END;
$$;

-- 15. Atomic RPC: Complete Stage Task (validates SOP notes & photos, supports auto-approve & idempotency)
CREATE OR REPLACE FUNCTION public.rpc_complete_stage_task(
  p_task_id TEXT,
  p_work_notes TEXT,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.production_stage_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid TEXT;
  v_actor public.workshop_members;
  v_task public.production_stage_tasks;
  v_shoe public.shoes;
  v_notes TEXT;
  v_cached_json JSONB;
  v_next_id TEXT;
  v_next_service TEXT;
  v_next_stage TEXT;
BEGIN
  v_uid := public.current_actor_uid();
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;

  SELECT * INTO v_task FROM public.production_stage_tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TASK_NOT_FOUND'; END IF;

  SELECT * INTO v_actor FROM public.workshop_members m
  WHERE m.workshop_id = v_task.workshop_id AND m.active = TRUE AND (m.uid = v_uid OR m.id = v_uid) LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN_CROSS_WORKSHOP'; END IF;

  IF p_idempotency_key IS NOT NULL AND LENGTH(TRIM(p_idempotency_key)) > 0 THEN
    SELECT ik.response_json INTO v_cached_json FROM public.idempotency_keys ik
    WHERE ik.workshop_id = v_task.workshop_id AND ik.actor_id = v_actor.id AND ik.action = 'COMPLETE' AND ik.key = p_idempotency_key;
    IF FOUND THEN
      RETURN jsonb_populate_record(NULL::public.production_stage_tasks, v_cached_json);
    END IF;
  END IF;

  SELECT * INTO v_shoe FROM public.shoes WHERE id = v_task.work_order_id FOR UPDATE;
  IF v_shoe.queue_status <> 'ACTIVE' THEN RAISE EXCEPTION 'ORDER_HELD_OR_BLOCKED'; END IF;

  IF v_task.task_status NOT IN ('IN_PROGRESS', 'REWORK') THEN
    RAISE EXCEPTION 'MUST_START_FIRST';
  END IF;

  IF v_actor.role NOT IN ('OWNER', 'ADMIN', 'QC_INSPECTOR')
     AND v_actor.linked_technician_id IS NOT NULL
     AND v_task.assigned_technician_id <> v_actor.linked_technician_id THEN
    RAISE EXCEPTION 'NOT_ASSIGNED_TECH';
  END IF;

  v_notes := TRIM(COALESCE(p_work_notes, ''));
  IF LENGTH(v_notes) = 0 THEN
    RAISE EXCEPTION 'WORK_NOTES_REQUIRED';
  END IF;

  IF v_task.require_photo_before AND NOT EXISTS (
    SELECT 1 FROM public.work_photos WHERE assignment_id = v_task.id AND photo_type = 'BEFORE'
  ) THEN
    RAISE EXCEPTION 'PHOTO_BEFORE_REQUIRED';
  END IF;
  IF v_task.require_photo_process AND NOT EXISTS (
    SELECT 1 FROM public.work_photos WHERE assignment_id = v_task.id AND photo_type = 'PROCESS'
  ) THEN
    RAISE EXCEPTION 'PHOTO_PROCESS_REQUIRED';
  END IF;
  IF v_task.require_photo_after AND NOT EXISTS (
    SELECT 1 FROM public.work_photos WHERE assignment_id = v_task.id AND photo_type = 'AFTER'
  ) THEN
    RAISE EXCEPTION 'PHOTO_AFTER_REQUIRED';
  END IF;

  IF v_task.require_qc THEN
    UPDATE public.production_stage_tasks
    SET task_status = 'PENDING_QC',
        notes = v_notes,
        completed_at = NOW(),
        updated_at = NOW()
    WHERE id = p_task_id
    RETURNING * INTO v_task;

    UPDATE public.shoes SET status = 'PENDING_QC', updated_at = NOW() WHERE id = v_task.work_order_id;
    UPDATE public.production_queues SET queue_status = 'PENDING_QC', updated_at = NOW() WHERE assignment_id = v_task.id;
  ELSE
    UPDATE public.production_stage_tasks
    SET task_status = 'APPROVED',
        notes = v_notes,
        completed_at = NOW(),
        approved_at = NOW(),
        qc_rejection_reason = NULL,
        updated_at = NOW()
    WHERE id = p_task_id
    RETURNING * INTO v_task;

    INSERT INTO public.technician_earnings(
      id, workshop_id, technician_id, assignment_id, shoe_id, amount_rp, period_month, paid_status
    )
    VALUES (
      'earn_' || gen_random_uuid(), v_task.workshop_id, COALESCE(v_task.assigned_technician_id, 'tech_01'),
      v_task.id, v_task.work_order_id, v_task.wage_snapshot_rp, TO_CHAR(NOW(), 'YYYY-MM'), 'UNPAID'
    )
    ON CONFLICT (assignment_id) DO NOTHING;

    SELECT id, service_code, stage_id INTO v_next_id, v_next_service, v_next_stage
    FROM public.production_stage_tasks
    WHERE work_order_id = v_task.work_order_id
      AND stage_sequence > v_task.stage_sequence
      AND task_status = 'LOCKED'
    ORDER BY stage_sequence ASC
    LIMIT 1;

    IF v_next_id IS NOT NULL THEN
      UPDATE public.production_stage_tasks SET task_status = 'WAITING', updated_at = NOW() WHERE id = v_next_id;
      PERFORM public.recompute_stage_queue_fifo(v_task.workshop_id, v_next_service, v_next_stage);
    END IF;
  END IF;

  IF p_idempotency_key IS NOT NULL AND LENGTH(TRIM(p_idempotency_key)) > 0 THEN
    INSERT INTO public.idempotency_keys(key, workshop_id, action, actor_id, response_json)
    VALUES (p_idempotency_key, v_task.workshop_id, 'COMPLETE', v_actor.id, to_jsonb(v_task))
    ON CONFLICT (workshop_id, actor_id, action, key) DO NOTHING;
  END IF;

  RETURN v_task;
END;
$$;

-- 16. Atomic RPC: QC Decision (Approve -> Payroll + Unlock Next Stage, Reject -> Rework)
CREATE OR REPLACE FUNCTION public.rpc_qc_decision(
  p_task_id TEXT,
  p_approved BOOLEAN,
  p_notes TEXT DEFAULT NULL,
  p_rejection_reason TEXT DEFAULT NULL,
  p_target_stage_id TEXT DEFAULT NULL
)
RETURNS public.production_stage_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid TEXT;
  v_sup public.workshop_members;
  v_task public.production_stage_tasks;
  v_shoe public.shoes;
  v_rework_task public.production_stage_tasks;
  v_next_id TEXT;
  v_next_service TEXT;
  v_next_stage TEXT;
  v_all_done BOOLEAN;
  v_reason TEXT;
BEGIN
  v_uid := public.current_actor_uid();
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;

  SELECT * INTO v_task FROM public.production_stage_tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TASK_NOT_FOUND'; END IF;

  SELECT * INTO v_sup FROM public.workshop_members m
  WHERE m.workshop_id = v_task.workshop_id
    AND m.active = TRUE
    AND m.role IN ('OWNER', 'ADMIN', 'QC_INSPECTOR')
    AND (m.uid = v_uid OR m.id = v_uid)
  LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN_SUPERVISOR_ONLY'; END IF;

  SELECT * INTO v_shoe FROM public.shoes WHERE id = v_task.work_order_id FOR UPDATE;

  IF p_approved THEN
    IF v_task.task_status = 'APPROVED' THEN
      RETURN v_task;
    END IF;

    UPDATE public.production_stage_tasks
    SET task_status = 'APPROVED',
        approved_at = NOW(),
        qc_rejection_reason = NULL,
        updated_at = NOW()
    WHERE id = p_task_id
    RETURNING * INTO v_task;

    INSERT INTO public.technician_earnings(
      id, workshop_id, technician_id, assignment_id, shoe_id, amount_rp, period_month, paid_status
    )
    VALUES (
      'earn_' || gen_random_uuid(), v_task.workshop_id, COALESCE(v_task.assigned_technician_id, 'tech_01'),
      v_task.id, v_task.work_order_id, v_task.wage_snapshot_rp, TO_CHAR(NOW(), 'YYYY-MM'), 'UNPAID'
    )
    ON CONFLICT (assignment_id) DO NOTHING;

    SELECT id, service_code, stage_id INTO v_next_id, v_next_service, v_next_stage
    FROM public.production_stage_tasks
    WHERE work_order_id = v_task.work_order_id
      AND stage_sequence > v_task.stage_sequence
      AND task_status = 'LOCKED'
    ORDER BY stage_sequence ASC
    LIMIT 1;

    IF v_next_id IS NOT NULL THEN
      UPDATE public.production_stage_tasks SET task_status = 'WAITING', updated_at = NOW() WHERE id = v_next_id;
      PERFORM public.recompute_stage_queue_fifo(v_task.workshop_id, v_next_service, v_next_stage);
    END IF;

    SELECT NOT EXISTS (
      SELECT 1 FROM public.production_stage_tasks
      WHERE work_order_id = v_task.work_order_id AND task_status <> 'APPROVED'
    ) INTO v_all_done;

    UPDATE public.shoes
    SET status = CASE WHEN v_all_done THEN 'COMPLETED' ELSE 'WAITING' END,
        queue_status = CASE WHEN v_all_done THEN 'COMPLETED' ELSE queue_status END,
        updated_at = NOW()
    WHERE id = v_task.work_order_id;

    UPDATE public.production_queues SET queue_status = 'APPROVED', updated_at = NOW() WHERE assignment_id = v_task.id;

    IF v_task.assigned_to_account_id IS NOT NULL THEN
      INSERT INTO public.notifications(
        id, workshop_id, user_id, work_order_id, shoe_code, notification_type, title, message, idempotency_key
      )
      VALUES (
        'notif_' || gen_random_uuid(), v_task.workshop_id, v_task.assigned_to_account_id,
        v_task.work_order_id, v_shoe.shoe_code, 'QC_APPROVED', 'QC Disetujui',
        'Order ' || v_shoe.shoe_code || ' (' || v_task.stage_name || ') lulus QC.', 'qc_approved:' || v_task.id
      )
      ON CONFLICT (user_id, idempotency_key) DO NOTHING;
    END IF;

    RETURN v_task;
  END IF;

  -- REWORK flow
  v_reason := COALESCE(NULLIF(TRIM(p_rejection_reason), ''), 'Hasil belum memenuhi standar QC ReShoes.');
  SELECT * INTO v_rework_task
  FROM public.production_stage_tasks
  WHERE id = COALESCE(p_target_stage_id, p_task_id)
    AND work_order_id = v_task.work_order_id
  FOR UPDATE;

  UPDATE public.production_stage_tasks
  SET task_status = 'REWORK',
      qc_rejection_reason = v_reason,
      rework_count = rework_count + 1,
      updated_at = NOW()
  WHERE id = v_rework_task.id
  RETURNING * INTO v_rework_task;

  UPDATE public.production_stage_tasks
  SET task_status = 'LOCKED', updated_at = NOW()
  WHERE work_order_id = v_task.work_order_id AND stage_sequence > v_rework_task.stage_sequence;

  UPDATE public.shoes SET status = 'REWORK', queue_status = 'ACTIVE', updated_at = NOW() WHERE id = v_task.work_order_id;

  INSERT INTO public.production_stage_history(
    id, workshop_id, work_order_id, stage_id, technician_id, actor_id, previous_status, new_status, notes
  )
  VALUES (
    'hist_' || gen_random_uuid(), v_task.workshop_id, v_rework_task.work_order_id, v_rework_task.stage_id,
    v_rework_task.assigned_technician_id, v_sup.id, v_task.task_status, 'REWORK', v_reason
  );

  IF v_rework_task.assigned_to_account_id IS NOT NULL THEN
    INSERT INTO public.notifications(
      id, workshop_id, user_id, work_order_id, shoe_code, notification_type, title, message, idempotency_key
    )
    VALUES (
      'notif_' || gen_random_uuid(), v_task.workshop_id, v_rework_task.assigned_to_account_id,
      v_rework_task.work_order_id, v_shoe.shoe_code, 'REWORK', 'Perlu Perbaikan (Rework)',
      'Order ' || v_shoe.shoe_code || ' (' || v_rework_task.stage_name || '): ' || v_reason,
      'rework:' || v_rework_task.id || ':' || v_rework_task.rework_count
    )
    ON CONFLICT (user_id, idempotency_key) DO NOTHING;
  END IF;

  RETURN v_rework_task;
END;
$$;

-- 17. Atomic RPC: Supervisor Queue Override (server-verified role + deterministic queue re-indexing)
CREATE OR REPLACE FUNCTION public.rpc_supervisor_override_queue(
  p_task_id TEXT,
  p_new_queue_number INTEGER,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid TEXT;
  v_sup public.workshop_members;
  v_task public.production_stage_tasks;
  v_shoe public.shoes;
  v_desired INTEGER;
BEGIN
  v_uid := public.current_actor_uid();
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;

  IF LENGTH(TRIM(COALESCE(p_reason, ''))) = 0 THEN
    RAISE EXCEPTION 'REASON_REQUIRED';
  END IF;

  SELECT * INTO v_task FROM public.production_stage_tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TASK_NOT_FOUND'; END IF;

  SELECT * INTO v_sup FROM public.workshop_members m
  WHERE m.workshop_id = v_task.workshop_id
    AND m.active = TRUE
    AND m.role IN ('OWNER', 'ADMIN', 'QC_INSPECTOR')
    AND (m.uid = v_uid OR m.id = v_uid)
  LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN_SUPERVISOR_ONLY'; END IF;

  SELECT * INTO v_shoe FROM public.shoes WHERE id = v_task.work_order_id;
  v_desired := GREATEST(1, p_new_queue_number);

  WITH peers AS (
    SELECT id,
           ROW_NUMBER() OVER (ORDER BY queue_number ASC, created_at ASC, id ASC) AS seq
    FROM public.production_stage_tasks
    WHERE workshop_id = v_task.workshop_id
      AND service_code = v_task.service_code
      AND stage_id = v_task.stage_id
      AND id <> v_task.id
  ),
  reindexed AS (
    SELECT id,
           CASE WHEN seq >= v_desired THEN seq + 1 ELSE seq END AS next_q
    FROM peers
    UNION ALL
    SELECT v_task.id AS id, v_desired AS next_q
  )
  UPDATE public.production_stage_tasks t
  SET queue_number = r.next_q,
      updated_at = NOW()
  FROM reindexed r
  WHERE t.id = r.id;

  INSERT INTO public.production_queue_overrides(
    id, workshop_id, work_order_id, stage_id, old_queue_number, new_queue_number, supervisor_id, reason
  )
  VALUES (
    'ovr_' || gen_random_uuid(), v_task.workshop_id, v_task.work_order_id, v_task.stage_id,
    v_task.queue_number, v_desired, v_sup.id, TRIM(p_reason)
  );

  INSERT INTO public.production_audit_logs(
    id, workshop_id, actor_id, actor_name, actor_role, action, entity_type, entity_id,
    work_order_code, stage_name, old_value, new_value, reason
  )
  VALUES (
    'paud_' || gen_random_uuid(), v_task.workshop_id, v_sup.id, v_sup.display_name, v_sup.role,
    'SUPERVISOR_QUEUE_OVERRIDE', 'WorkAssignment', v_task.id, v_shoe.shoe_code, v_task.stage_name,
    'Antrean #' || v_task.queue_number, 'Antrean #' || v_desired, TRIM(p_reason)
  );

  PERFORM public.recompute_stage_queue_fifo(v_task.workshop_id, v_task.service_code, v_task.stage_id);
END;
$$;

-- 18. Atomic RPC: Supervisor Hold / Block / Release (non-deadlocking FIFO bypass)
CREATE OR REPLACE FUNCTION public.rpc_supervisor_hold_release(
  p_work_order_id TEXT,
  p_queue_status TEXT,
  p_reason TEXT
)
RETURNS public.shoes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid TEXT;
  v_sup public.workshop_members;
  v_shoe public.shoes;
  v_old_status TEXT;
  v_stg RECORD;
BEGIN
  v_uid := public.current_actor_uid();
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF LENGTH(TRIM(COALESCE(p_reason, ''))) = 0 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  IF p_queue_status NOT IN ('ACTIVE', 'HOLD', 'BLOCKED') THEN RAISE EXCEPTION 'INVALID_QUEUE_STATUS'; END IF;

  SELECT * INTO v_shoe FROM public.shoes WHERE id = p_work_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WORK_ORDER_NOT_FOUND'; END IF;

  SELECT * INTO v_sup FROM public.workshop_members m
  WHERE m.workshop_id = v_shoe.workshop_id
    AND m.active = TRUE
    AND m.role IN ('OWNER', 'ADMIN', 'QC_INSPECTOR')
    AND (m.uid = v_uid OR m.id = v_uid)
  LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN_SUPERVISOR_ONLY'; END IF;

  v_old_status := v_shoe.queue_status;

  UPDATE public.shoes
  SET queue_status = p_queue_status,
      hold_reason = CASE WHEN p_queue_status = 'ACTIVE' THEN NULL ELSE TRIM(p_reason) END,
      held_by_id = CASE WHEN p_queue_status = 'ACTIVE' THEN NULL ELSE v_sup.id END,
      held_at_millis = CASE WHEN p_queue_status = 'ACTIVE' THEN NULL ELSE (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT END,
      updated_at = NOW()
  WHERE id = p_work_order_id
  RETURNING * INTO v_shoe;

  INSERT INTO public.production_audit_logs(
    id, workshop_id, actor_id, actor_name, actor_role, action, entity_type, entity_id,
    work_order_code, old_value, new_value, reason
  )
  VALUES (
    'paud_' || gen_random_uuid(), v_shoe.workshop_id, v_sup.id, v_sup.display_name, v_sup.role,
    CASE WHEN p_queue_status = 'ACTIVE' THEN 'SUPERVISOR_RELEASE_HOLD' ELSE 'SUPERVISOR_HOLD_ORDER' END,
    'Shoe', v_shoe.id, v_shoe.shoe_code, v_old_status, p_queue_status, TRIM(p_reason)
  );

  FOR v_stg IN
    SELECT DISTINCT service_code, stage_id
    FROM public.production_stage_tasks
    WHERE work_order_id = v_shoe.id
  LOOP
    PERFORM public.recompute_stage_queue_fifo(v_shoe.workshop_id, v_stg.service_code, v_stg.stage_id);
  END LOOP;

  RETURN v_shoe;
END;
$$;

-- 19. Strict Multi-Workshop RLS Policies
ALTER TABLE public.workshop_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.technicians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_queues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_stage_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_stage_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_queue_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.technician_earnings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_members_workshop_read ON public.workshop_members;
CREATE POLICY p_members_workshop_read ON public.workshop_members
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_technicians_workshop_read ON public.technicians;
CREATE POLICY p_technicians_workshop_read ON public.technicians
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_orders_workshop_read ON public.orders;
CREATE POLICY p_orders_workshop_read ON public.orders
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_shoes_workshop_read ON public.shoes;
CREATE POLICY p_shoes_workshop_read ON public.shoes
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_queues_read ON public.production_queues;
CREATE POLICY p_queues_read ON public.production_queues
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_tasks_read ON public.production_stage_tasks;
CREATE POLICY p_tasks_read ON public.production_stage_tasks
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_work_photos_read ON public.work_photos;
CREATE POLICY p_work_photos_read ON public.work_photos
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_work_photos_insert ON public.work_photos;
CREATE POLICY p_work_photos_insert ON public.work_photos
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_stage_history_read ON public.production_stage_history;
CREATE POLICY p_stage_history_read ON public.production_stage_history
  FOR SELECT TO authenticated
  USING (public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_overrides_supervisor_read ON public.production_queue_overrides;
CREATE POLICY p_overrides_supervisor_read ON public.production_queue_overrides
  FOR SELECT TO authenticated
  USING (public.is_workshop_supervisor(workshop_id));

DROP POLICY IF EXISTS p_audit_supervisor_read ON public.production_audit_logs;
CREATE POLICY p_audit_supervisor_read ON public.production_audit_logs
  FOR SELECT TO authenticated
  USING (public.is_workshop_supervisor(workshop_id));

DROP POLICY IF EXISTS p_notifications_own_read ON public.notifications;
CREATE POLICY p_notifications_own_read ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = public.current_actor_uid() AND public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_notifications_own_update ON public.notifications;
CREATE POLICY p_notifications_own_update ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = public.current_actor_uid() AND public.is_workshop_member(workshop_id))
  WITH CHECK (user_id = public.current_actor_uid() AND public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_idempotency_own_read ON public.idempotency_keys;
CREATE POLICY p_idempotency_own_read ON public.idempotency_keys
  FOR SELECT TO authenticated
  USING (actor_id = public.current_actor_uid() AND public.is_workshop_member(workshop_id));

DROP POLICY IF EXISTS p_earnings_workshop_read ON public.technician_earnings;
CREATE POLICY p_earnings_workshop_read ON public.technician_earnings
  FOR SELECT TO authenticated
  USING (
    public.is_workshop_supervisor(workshop_id)
    OR EXISTS (
      SELECT 1 FROM public.workshop_members m
      WHERE m.workshop_id = technician_earnings.workshop_id
        AND m.active = TRUE
        AND (m.uid = public.current_actor_uid() OR m.id = public.current_actor_uid())
        AND m.linked_technician_id = technician_earnings.technician_id
    )
  );

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT SELECT ON
  public.workshop_members,
  public.technicians,
  public.orders,
  public.shoes,
  public.production_queues,
  public.production_stage_tasks,
  public.work_photos,
  public.production_stage_history,
  public.production_queue_overrides,
  public.notifications,
  public.production_audit_logs,
  public.idempotency_keys,
  public.technician_earnings
TO authenticated;
GRANT INSERT ON public.work_photos TO authenticated;
GRANT UPDATE (is_read) ON public.notifications TO authenticated;
GRANT EXECUTE ON FUNCTION
  public.current_actor_uid(),
  public.is_workshop_member(TEXT),
  public.is_workshop_supervisor(TEXT),
  public.recompute_stage_queue_fifo(TEXT, TEXT, TEXT),
  public.rpc_claim_stage_task(TEXT, TEXT, TEXT),
  public.rpc_start_stage_task(TEXT, TEXT),
  public.rpc_complete_stage_task(TEXT, TEXT, TEXT),
  public.rpc_qc_decision(TEXT, BOOLEAN, TEXT, TEXT, TEXT),
  public.rpc_supervisor_override_queue(TEXT, INTEGER, TEXT),
  public.rpc_supervisor_hold_release(TEXT, TEXT, TEXT)
TO authenticated;

-- 20. Idempotently enable Supabase Realtime if publication exists
DO $$
DECLARE
  v_tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_tbl IN ARRAY ARRAY[
      'production_queues',
      'production_stage_tasks',
      'notifications',
      'production_queue_overrides',
      'shoes'
    ] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
      END IF;
    END LOOP;
  END IF;
END $$;

COMMIT;
