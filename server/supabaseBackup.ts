import type { ServerStateSnapshot } from './queueEngine.ts';
import type { BackupMediaPayloadEntry, PortableBackupManifest } from '../src/types/models.ts';
import {
  hasDurableSnapshotData,
  selectFreshestNonEmptyBackupCandidate,
} from '../src/utils/formatters.ts';

export interface PortableBackupPayload {
  exportedAt: number;
  schemaVersion: number;
  snapshot: ServerStateSnapshot;
  pinRecords: Array<{ memberId: string; pinHash: string; updatedAt: number }>;
  mediaPayloads?: BackupMediaPayloadEntry[];
  backupManifest?: PortableBackupManifest;
}

export function hasPortablePayloadDurableData(payload: PortableBackupPayload | null | undefined): boolean {
  if (!payload || !payload.snapshot) return false;
  return hasDurableSnapshotData(
    payload.snapshot as unknown as Record<string, unknown>,
    Array.isArray(payload.pinRecords) ? payload.pinRecords.length : 0
  );
}

export interface SupabaseBackupSummary {
  id: string;
  workshopId: string;
  backupLabel: string;
  schemaVersion: number;
  appBuildTag: string;
  ordersCount: number;
  shoesCount: number;
  customersCount: number;
  createdBy: string;
  createdAt: string;
}

export interface SupabaseBackupStatusInfo {
  configured: boolean;
  hasUrl: boolean;
  urlValid: boolean;
  hasServiceKey: boolean;
  maskedUrl: string | null;
  tableName: string;
  reachable: boolean;
  error?: string;
  needsTableSetup?: boolean;
  backups: SupabaseBackupSummary[];
}

interface SupabaseBackupRow {
  id: string;
  workshop_id: string;
  backup_label: string;
  schema_version: number;
  app_build_tag: string;
  orders_count: number;
  shoes_count: number;
  customers_count: number;
  created_by: string;
  created_at: string;
  payload_json?: PortableBackupPayload;
}

const REQUEST_TIMEOUT_MS = 15_000;

function isDisallowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80')
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

export function validateSupabaseBaseUrl(rawUrl?: string | null): URL | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (isDisallowedHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function resolveTableName(): string {
  const raw = (process.env.SUPABASE_BACKUP_TABLE ?? 'reshoes_cloud_backups').trim();
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(raw) ? raw : 'reshoes_cloud_backups';
}

function resolveEnvConfig(): {
  baseUrl: URL;
  serviceKey: string;
  tableName: string;
} | null {
  const baseUrl = validateSupabaseBaseUrl(process.env.SUPABASE_URL);
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!baseUrl || !serviceKey) return null;
  return {
    baseUrl,
    serviceKey,
    tableName: resolveTableName(),
  };
}

export function isSupabaseBackupConfigured(): boolean {
  return resolveEnvConfig() !== null;
}

export function maskSupabaseHost(baseUrl: URL): string {
  const host = baseUrl.hostname;
  const dotIdx = host.indexOf('.');
  if (dotIdx <= 4) {
    return `https://${host.slice(0, 2)}***${dotIdx >= 0 ? host.slice(dotIdx) : ''}`;
  }
  return `https://${host.slice(0, 4)}***${host.slice(dotIdx)}`;
}

export function getSupabaseBackupConfigSummary(): {
  configured: boolean;
  hasUrl: boolean;
  urlValid: boolean;
  hasServiceKey: boolean;
  maskedUrl: string | null;
  tableName: string;
} {
  const rawUrl = (process.env.SUPABASE_URL ?? '').trim();
  const parsedUrl = validateSupabaseBaseUrl(rawUrl);
  const hasServiceKey = Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim());
  const cfg = resolveEnvConfig();
  return {
    configured: cfg !== null,
    hasUrl: Boolean(rawUrl),
    urlValid: parsedUrl !== null,
    hasServiceKey,
    maskedUrl: cfg ? maskSupabaseHost(cfg.baseUrl) : null,
    tableName: resolveTableName(),
  };
}

function mapSummary(row: SupabaseBackupRow): SupabaseBackupSummary {
  return {
    id: row.id,
    workshopId: row.workshop_id,
    backupLabel: row.backup_label,
    schemaVersion: Number(row.schema_version) || 1,
    appBuildTag: row.app_build_tag || '',
    ordersCount: Number(row.orders_count) || 0,
    shoesCount: Number(row.shoes_count) || 0,
    customersCount: Number(row.customers_count) || 0,
    createdBy: row.created_by || 'System',
    createdAt: row.created_at,
  };
}

function parseSupabaseError(status: number, bodyText: string): { message: string; needsTableSetup: boolean } {
  const lower = bodyText.toLowerCase();
  if (
    status === 404 ||
    lower.includes('42p01') ||
    lower.includes('does not exist') ||
    lower.includes('could not find the table')
  ) {
    return {
      needsTableSetup: true,
      message:
        'Tabel reshoes_cloud_backups belum tersedia di Supabase. Jalankan SQL migrasi 006_supabase_cloud_backups.sql di SQL Editor Supabase Anda.',
    };
  }
  if (status === 401 || status === 403) {
    return {
      needsTableSetup: false,
      message: 'Autentikasi Supabase ditolak. Periksa SUPABASE_SERVICE_ROLE_KEY di panel Secrets server.',
    };
  }
  try {
    const parsed = JSON.parse(bodyText) as { message?: string; error?: string };
    return {
      needsTableSetup: false,
      message: parsed.message || parsed.error || `Supabase merespons HTTP ${status}.`,
    };
  } catch {
    return {
      needsTableSetup: false,
      message: `Supabase merespons HTTP ${status}.`,
    };
  }
}

async function supabaseRestFetch<T>(
  pathAndQuery: string,
  init: RequestInit = {}
): Promise<{ ok: true; data: T } | { ok: false; error: string; needsTableSetup?: boolean }> {
  const cfg = resolveEnvConfig();
  if (!cfg) {
    return {
      ok: false,
      error: 'SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diatur di server.',
    };
  }

  const endpoint = new URL(`/rest/v1/${cfg.tableName}${pathAndQuery}`, cfg.baseUrl);
  const headers = new Headers(init.headers);
  headers.set('apikey', cfg.serviceKey);
  if (!cfg.serviceKey.startsWith('sb_')) {
    headers.set('Authorization', `Bearer ${cfg.serviceKey}`);
  }
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const res = await fetch(endpoint.toString(), {
      ...init,
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const text = await res.text();
    if (!res.ok) {
      const parsed = parseSupabaseError(res.status, text);
      return { ok: false, error: parsed.message, needsTableSetup: parsed.needsTableSetup };
    }
    const data = (text ? JSON.parse(text) : null) as T;
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungi server Supabase.',
    };
  }
}

export async function listSupabaseBackups(
  workshopId: string,
  limit = 15
): Promise<{ ok: true; backups: SupabaseBackupSummary[] } | { ok: false; error: string; needsTableSetup?: boolean }> {
  const params = new URLSearchParams({
    select:
      'id,workshop_id,backup_label,schema_version,app_build_tag,orders_count,shoes_count,customers_count,created_by,created_at',
    workshop_id: `eq.${workshopId}`,
    order: 'created_at.desc',
    limit: String(Math.max(1, Math.min(50, limit))),
  });
  const res = await supabaseRestFetch<SupabaseBackupRow[]>(`?${params.toString()}`, { method: 'GET' });
  if (!res.ok) return res;
  return {
    ok: true,
    backups: Array.isArray(res.data) ? res.data.map(mapSummary) : [],
  };
}

export async function getSupabaseBackupStatus(workshopId: string): Promise<SupabaseBackupStatusInfo> {
  const summary = getSupabaseBackupConfigSummary();
  if (!summary.configured) {
    return {
      ...summary,
      reachable: false,
      backups: [],
    };
  }
  const listRes = await listSupabaseBackups(workshopId, 15);
  if (!listRes.ok) {
    return {
      ...summary,
      reachable: false,
      error: listRes.error,
      needsTableSetup: listRes.needsTableSetup,
      backups: [],
    };
  }
  return {
    ...summary,
    reachable: true,
    backups: listRes.backups,
  };
}

async function pruneOldAutoBackups(workshopId: string): Promise<void> {
  const params = new URLSearchParams({
    select: 'id',
    workshop_id: `eq.${workshopId}`,
    backup_label: 'eq.auto_sync',
    order: 'created_at.desc',
    offset: '10',
    limit: '25',
  });
  const res = await supabaseRestFetch<Array<{ id: string }>>(`?${params.toString()}`, { method: 'GET' });
  if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) return;
  const ids = res.data.map((r) => r.id).filter((id) => /^[a-zA-Z0-9_-]+$/.test(id));
  if (ids.length === 0) return;
  const delParams = new URLSearchParams({
    workshop_id: `eq.${workshopId}`,
    id: `in.(${ids.join(',')})`,
  });
  await supabaseRestFetch(`?${delParams.toString()}`, { method: 'DELETE' });
}

export async function pushSupabaseBackup(input: {
  workshopId: string;
  label: string;
  appBuildTag: string;
  createdBy: string;
  payload: PortableBackupPayload;
  allowEmpty?: boolean;
}): Promise<{ ok: true; backup: SupabaseBackupSummary } | { ok: false; error: string; needsTableSetup?: boolean }> {
  const safeLabel = input.label.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'manual';
  const isExplicitClearLabel = safeLabel === 'operational_cleared' || safeLabel === 'demo_cleared';
  if (!input.allowEmpty && !isExplicitClearLabel && !hasPortablePayloadDurableData(input.payload)) {
    return {
      ok: false,
      error: 'Database masih kosong (0 order & belum ada data operasional). Backup otomatis ke Supabase dilewati.',
    };
  }
  const id = `supabk_${safeLabel}_${Date.now()}`;
  const row = {
    id,
    workshop_id: input.workshopId,
    backup_label: safeLabel,
    schema_version: input.payload.schemaVersion,
    app_build_tag: input.appBuildTag,
    orders_count: input.payload.snapshot.orders?.length ?? 0,
    shoes_count: input.payload.snapshot.shoes?.length ?? 0,
    customers_count: input.payload.snapshot.customers?.length ?? 0,
    created_by: input.createdBy || 'Owner',
    payload_json: input.payload,
  };

  const res = await supabaseRestFetch<SupabaseBackupRow[]>('', {
    method: 'POST',
    headers: {
      Prefer: 'return=representation',
    },
    body: JSON.stringify(row),
  });
  if (!res.ok) return res;

  if (safeLabel === 'auto_sync') {
    void pruneOldAutoBackups(input.workshopId).catch(() => undefined);
  }

  const savedRow = Array.isArray(res.data) ? res.data[0] : undefined;
  return {
    ok: true,
    backup: savedRow
      ? mapSummary(savedRow)
      : {
          id,
          workshopId: input.workshopId,
          backupLabel: safeLabel,
          schemaVersion: input.payload.schemaVersion,
          appBuildTag: input.appBuildTag,
          ordersCount: row.orders_count,
          shoesCount: row.shoes_count,
          customersCount: row.customers_count,
          createdBy: row.created_by,
          createdAt: new Date().toISOString(),
        },
  };
}

export async function fetchSupabaseBackupById(
  workshopId: string,
  backupId: string
): Promise<
  | { ok: true; summary: SupabaseBackupSummary; payload: PortableBackupPayload }
  | { ok: false; error: string; needsTableSetup?: boolean }
> {
  if (!backupId || !/^[a-zA-Z0-9_-]+$/.test(backupId)) {
    return { ok: false, error: 'ID backup Supabase tidak valid.' };
  }
  const params = new URLSearchParams({
    select: '*',
    workshop_id: `eq.${workshopId}`,
    id: `eq.${backupId}`,
    limit: '1',
  });
  const res = await supabaseRestFetch<SupabaseBackupRow[]>(`?${params.toString()}`, { method: 'GET' });
  if (!res.ok) return res;
  const row = Array.isArray(res.data) ? res.data[0] : undefined;
  if (!row || !row.payload_json) {
    return { ok: false, error: 'Backup Supabase tidak ditemukan atau tidak berisi payload valid.' };
  }
  return {
    ok: true,
    summary: mapSummary(row),
    payload: row.payload_json,
  };
}

export async function fetchLatestPopulatedSupabaseBackup(workshopId: string): Promise<{
  summary: SupabaseBackupSummary;
  payload: PortableBackupPayload;
} | null> {
  if (!isSupabaseBackupConfigured()) return null;

  // Prefer the strictly freshest & most populated snapshot among recent backups with orders > 0
  const withOrdersParams = new URLSearchParams({
    select: '*',
    workshop_id: `eq.${workshopId}`,
    orders_count: 'gt.0',
    order: 'created_at.desc',
    limit: '5',
  });
  const resOrders = await supabaseRestFetch<SupabaseBackupRow[]>(`?${withOrdersParams.toString()}`, { method: 'GET' });
  if (resOrders.ok && Array.isArray(resOrders.data) && resOrders.data.length > 0) {
    const validRows = resOrders.data.filter((r) => Boolean(r.payload_json));
    if (validRows.length > 0) {
      const selected = selectFreshestNonEmptyBackupCandidate(
        validRows.map((r) => ({
          source: r.id,
          payload: r.payload_json as unknown as Record<string, unknown>,
          savedAtFallback: Date.parse(r.created_at) || 0,
        }))
      );
      if (selected) {
        const matchedRow = validRows.find((r) => r.id === selected.source) ?? validRows[0];
        return {
          summary: mapSummary(matchedRow),
          payload: selected.payload as unknown as PortableBackupPayload,
        };
      }
    }
  }

  // Fallback: newest snapshot even with 0 orders only if it contains durable workshop data (custom staff/OPEX/PINs)
  const latestParams = new URLSearchParams({
    select: '*',
    workshop_id: `eq.${workshopId}`,
    order: 'created_at.desc',
    limit: '5',
  });
  const resLatest = await supabaseRestFetch<SupabaseBackupRow[]>(`?${latestParams.toString()}`, { method: 'GET' });
  if (resLatest.ok && Array.isArray(resLatest.data) && resLatest.data.length > 0) {
    const validRows = resLatest.data.filter((r) => Boolean(r.payload_json));
    const selected = selectFreshestNonEmptyBackupCandidate(
      validRows.map((r) => ({
        source: r.id,
        payload: r.payload_json as unknown as Record<string, unknown>,
        savedAtFallback: Date.parse(r.created_at) || 0,
      }))
    );
    if (selected) {
      const matchedRow = validRows.find((r) => r.id === selected.source) ?? validRows[0];
      return {
        summary: mapSummary(matchedRow),
        payload: selected.payload as unknown as PortableBackupPayload,
      };
    }
  }

  return null;
}

export const SUPABASE_BACKUP_MIGRATION_SQL = `-- Jalankan di Supabase SQL Editor (aman & idempoten)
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

ALTER TABLE public.reshoes_cloud_backups ENABLE ROW LEVEL SECURITY;`;
