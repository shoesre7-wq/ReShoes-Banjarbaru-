-- Migration 006: ReShoes Banjarbaru Supabase Cloud Backups
-- Additive, idempotent table for storing full portable JSON backups (orders, shoes, customers, financials, PIN hashes)
-- prior to app updates so order history is preserved across container rebuilds or deployments.

BEGIN;

CREATE TABLE IF NOT EXISTS public.reshoes_cloud_backups (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL DEFAULT 'reshoes_main',
  backup_label TEXT NOT NULL DEFAULT 'manual',
  schema_version INTEGER NOT NULL DEFAULT 3,
  app_build_tag TEXT NOT NULL DEFAULT '',
  orders_count INTEGER NOT NULL DEFAULT 0,
  shoes_count INTEGER NOT NULL DEFAULT 0,
  customers_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT 'Owner',
  payload_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reshoes_cloud_backups_workshop_created
  ON public.reshoes_cloud_backups (workshop_id, created_at DESC);

ALTER TABLE public.reshoes_cloud_backups ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'reshoes_cloud_backups'
      AND policyname = 'reshoes_cloud_backups_owner_service_access'
  ) THEN
    CREATE POLICY reshoes_cloud_backups_owner_service_access
      ON public.reshoes_cloud_backups
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.workshop_accounts wa
          WHERE wa.auth_uid = auth.uid()
            AND wa.workshop_id = reshoes_cloud_backups.workshop_id
            AND wa.role = 'OWNER'
            AND wa.active = TRUE
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.workshop_accounts wa
          WHERE wa.auth_uid = auth.uid()
            AND wa.workshop_id = reshoes_cloud_backups.workshop_id
            AND wa.role = 'OWNER'
            AND wa.active = TRUE
        )
      );
  END IF;
END $$;

COMMIT;
