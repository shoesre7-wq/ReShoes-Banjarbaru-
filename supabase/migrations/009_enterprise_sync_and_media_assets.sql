-- Migration 009: ReShoes Enterprise Sync & Media Optimization Engine
-- Additive PostgreSQL / Supabase Migration (Non-Destructive)
-- Covers: Module A (Database Indexes & Version Columns), Module B (Smart Delta Sync CDC & Cursors),
--         Module C (Google Drive Media Assets Metadata), Module H (Conflict Audit), Module J (Metrics)

BEGIN;

-- 1. Additive synchronization & optimistic concurrency columns on core operational tables (if present)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'orders') THEN
    ALTER TABLE public.orders
      ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS updated_by TEXT,
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS sync_status TEXT NOT NULL DEFAULT 'SYNCED';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'shoes') THEN
    ALTER TABLE public.shoes
      ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS updated_by TEXT,
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS sync_status TEXT NOT NULL DEFAULT 'SYNCED';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'work_assignments') THEN
    ALTER TABLE public.work_assignments
      ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS updated_by TEXT,
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS sync_status TEXT NOT NULL DEFAULT 'SYNCED';
  END IF;
END $$;

-- 2. Module B: CDC Synchronization Log (Monotonic Cursor)
CREATE TABLE IF NOT EXISTS public.sync_changes (
  change_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  entity_type TEXT NOT NULL,
  record_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  actor_name TEXT,
  payload_json JSONB,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_sync_changes_cursor
  ON public.sync_changes (workshop_id, change_id ASC);
CREATE INDEX IF NOT EXISTS idx_pg_sync_changes_entity
  ON public.sync_changes (workshop_id, entity_type, record_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pg_sync_changes_idempotency
  ON public.sync_changes (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 3. Module B & G: Per-Device Synchronization Cursors
CREATE TABLE IF NOT EXISTS public.sync_cursors (
  device_id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  member_id TEXT,
  member_name TEXT,
  role TEXT,
  last_cursor BIGINT NOT NULL DEFAULT 0,
  last_sync_at TIMESTAMPTZ,
  last_duration_ms INTEGER NOT NULL DEFAULT 0,
  bytes_transferred BIGINT NOT NULL DEFAULT 0,
  connection_status TEXT NOT NULL DEFAULT 'ONLINE',
  pending_local_changes INTEGER NOT NULL DEFAULT 0,
  pending_media_uploads INTEGER NOT NULL DEFAULT 0,
  failed_media_uploads INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_sync_cursors_workshop
  ON public.sync_cursors (workshop_id, updated_at DESC);

-- 4. Module C: Google Drive Media Assets Reference Table (No Binary / Base64 Stored in DB)
CREATE TABLE IF NOT EXISTS public.media_assets (
  photo_id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  transaction_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  shoe_id TEXT,
  assignment_id TEXT,
  entity_kind TEXT NOT NULL DEFAULT 'WORK_PHOTO',
  stage_type TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  file_name TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  original_file_id TEXT,
  thumbnail_file_id TEXT,
  medium_file_id TEXT,
  mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  file_size INTEGER NOT NULL DEFAULT 0,
  thumbnail_size INTEGER NOT NULL DEFAULT 0,
  medium_size INTEGER NOT NULL DEFAULT 0,
  image_width INTEGER NOT NULL DEFAULT 0,
  image_height INTEGER NOT NULL DEFAULT 0,
  upload_status TEXT NOT NULL DEFAULT 'WAITING_UPLOAD'
    CHECK (upload_status IN ('LOCAL_PENDING', 'WAITING_UPLOAD', 'UPLOADING', 'COMPLETED', 'FAILED', 'RETRYING', 'CANCELLED')),
  idempotency_key TEXT UNIQUE,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  drive_web_view_link TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pg_media_assets_tx
  ON public.media_assets (workshop_id, transaction_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_pg_media_assets_assignment
  ON public.media_assets (assignment_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_pg_media_assets_sha256
  ON public.media_assets (checksum_sha256);
CREATE INDEX IF NOT EXISTS idx_pg_media_assets_status
  ON public.media_assets (upload_status, updated_at DESC);

-- 5. Module H & J: Conflict Resolution Audit & Sync Telemetry
CREATE TABLE IF NOT EXISTS public.sync_conflicts (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  entity_type TEXT NOT NULL,
  record_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  expected_version INTEGER NOT NULL,
  server_version INTEGER NOT NULL,
  resolution TEXT NOT NULL,
  conflict_fields_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  client_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  server_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sync_metrics_log (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  device_id TEXT NOT NULL,
  member_id TEXT,
  sync_type TEXT NOT NULL,
  cursor_from BIGINT NOT NULL DEFAULT 0,
  cursor_to BIGINT NOT NULL DEFAULT 0,
  changes_count INTEGER NOT NULL DEFAULT 0,
  bytes_transferred BIGINT NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_sync_metrics_recent
  ON public.sync_metrics_log (workshop_id, created_at DESC);

-- 6. Strict Row Level Security (Workshop Members Only)
ALTER TABLE public.sync_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_cursors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_conflicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_metrics_log ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'media_assets' AND policyname = 'media_assets_authenticated_workshop'
  ) THEN
    CREATE POLICY media_assets_authenticated_workshop ON public.media_assets
      FOR ALL TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.workshop_members wm
          WHERE wm.uid = auth.uid()::TEXT
            AND wm.workshop_id = media_assets.workshop_id
            AND wm.active = TRUE
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.workshop_members wm
          WHERE wm.uid = auth.uid()::TEXT
            AND wm.workshop_id = media_assets.workshop_id
            AND wm.active = TRUE
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sync_changes' AND policyname = 'sync_changes_authenticated_read'
  ) THEN
    CREATE POLICY sync_changes_authenticated_read ON public.sync_changes
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.workshop_members wm
          WHERE wm.uid = auth.uid()::TEXT
            AND wm.workshop_id = sync_changes.workshop_id
            AND wm.active = TRUE
        )
      );
  END IF;
END $$;

COMMIT;
