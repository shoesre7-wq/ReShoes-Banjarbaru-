import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ServerStateSnapshot } from './queueEngine.ts';
import { hasCustomizedMemberDirectory } from '../src/data/masterData.ts';
import {
  compareSnapshotFreshness,
  computeSnapshotFreshness,
  isCandidateSnapshotFresher,
  type SnapshotFreshnessMetrics,
} from '../src/utils/formatters.ts';

export interface SsotLiveStorageStatus {
  providerLabel: string;
  intervalSeconds: number;
  stateVersion: number;
  storageEpoch: string;
  cloudRevision: number;
  ordersCount: number;
  shoesCount: number;
  lastAutoBackupAt: number | null;
  lastRemotePushAt: number | null;
  lastBackupReason: string | null;
  mirrorFileSizeBytes: number;
  remoteEndpointConfigured: boolean;
  remoteEndpointType: 'CLOUDFLARE_EDGE' | 'GOOGLE_DRIVE_WEBHOOK' | 'DRIVE_OAUTH_AND_LOCAL_WAL';
  lastError: string | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PRIMARY_MIRROR_PATH = path.join(DATA_DIR, 'reshoes_ssot_live_mirror.json');
const FALLBACK_DATA_DIR = path.join(os.tmpdir(), 'reshoes_data');
const FALLBACK_MIRROR_PATH = path.join(FALLBACK_DATA_DIR, 'reshoes_ssot_live_mirror.json');
let activeMirrorPath = PRIMARY_MIRROR_PATH;

let lastBackedUpStateVersion = 0;
let lastAutoBackupAt: number | null = null;
let lastRemotePushAt: number | null = null;
let lastBackupReason: string | null = 'boot_init';
let lastError: string | null = null;
let lastRemotePushedFreshness: SnapshotFreshnessMetrics | null = null;

function getConfiguredRemoteUrl(snapshot?: ServerStateSnapshot): {
  url: string | null;
  type: 'CLOUDFLARE_EDGE' | 'GOOGLE_DRIVE_WEBHOOK' | 'DRIVE_OAUTH_AND_LOCAL_WAL';
} {
  const cfEnv = (process.env.CLOUDFLARE_SSOT_WEBHOOK_URL ?? '').trim();
  if (cfEnv && /^https:\/\//i.test(cfEnv)) {
    return { url: cfEnv, type: 'CLOUDFLARE_EDGE' };
  }
  const settingUrl = (snapshot?.settings?.driveWebAppUrl ?? '').trim();
  if (settingUrl && /^https:\/\//i.test(settingUrl)) {
    const isCloudflare = /workers\.dev|cloudflare|pages\.dev|r2\.dev/i.test(settingUrl);
    return {
      url: settingUrl,
      type: isCloudflare ? 'CLOUDFLARE_EDGE' : 'GOOGLE_DRIVE_WEBHOOK',
    };
  }
  return { url: null, type: 'DRIVE_OAUTH_AND_LOCAL_WAL' };
}

const DEFAULT_MIRROR_CASH_ACCOUNT_IDS = new Set(['cash_acc_drawer', 'cash_acc_bank', 'cash_acc_qris']);

function hasMirrorCustomizedCashAccounts(cashAccounts?: ServerStateSnapshot['cashAccounts']): boolean {
  if (!Array.isArray(cashAccounts) || cashAccounts.length === 0) return false;
  if (cashAccounts.length > 3) return true;
  return cashAccounts.some(
    (acc) =>
      Boolean(acc?.id && !DEFAULT_MIRROR_CASH_ACCOUNT_IDS.has(acc.id)) ||
      Math.round(Number(acc?.openingBalanceRp ?? 0)) > 0
  );
}

export function hasMirrorDurableStaffOrData(snapshot?: Partial<ServerStateSnapshot> | null): boolean {
  if (!snapshot || typeof snapshot !== 'object') return false;
  if (Array.isArray(snapshot.orders) && snapshot.orders.length > 0) return true;
  if (Array.isArray(snapshot.invites) && snapshot.invites.length > 0) return true;
  if (Array.isArray(snapshot.customers) && snapshot.customers.length > 0) return true;
  if (Array.isArray(snapshot.sopDocuments) && snapshot.sopDocuments.length > 0) return true;
  if (Array.isArray(snapshot.operatingExpenses) && snapshot.operatingExpenses.length > 0) return true;
  if (Array.isArray(snapshot.otherFinancialEntries) && snapshot.otherFinancialEntries.length > 0) return true;
  if (Array.isArray(snapshot.cashTransactions) && snapshot.cashTransactions.length > 0) return true;
  if (Array.isArray(snapshot.financialBudgets) && snapshot.financialBudgets.length > 0) return true;
  if (Array.isArray(snapshot.budgetRevisions) && snapshot.budgetRevisions.length > 0) return true;
  if (Array.isArray(snapshot.financialSnapshots) && snapshot.financialSnapshots.length > 0) return true;
  if (Array.isArray(snapshot.inventoryMovements) && snapshot.inventoryMovements.length > 0) return true;
  if (Array.isArray(snapshot.pairInventoryUsage) && snapshot.pairInventoryUsage.length > 0) return true;
  if (Array.isArray(snapshot.materialConsumptionRecords) && snapshot.materialConsumptionRecords.length > 0) return true;
  if (Array.isArray(snapshot.payrolls) && snapshot.payrolls.length > 0) return true;
  if (Array.isArray(snapshot.payrollPayments) && snapshot.payrollPayments.length > 0) return true;
  if (Array.isArray(snapshot.adjustments) && snapshot.adjustments.length > 0) return true;
  if (Array.isArray(snapshot.paymentTransactions) && snapshot.paymentTransactions.length > 0) return true;
  if (hasMirrorCustomizedCashAccounts(snapshot.cashAccounts)) return true;
  if (hasCustomizedMemberDirectory(snapshot.members)) return true;
  return false;
}

export function writeLocalSsotMirror(snapshot: ServerStateSnapshot, reason: string): {
  sizeBytes: number;
  syncedAt: number;
} {
  const now = Date.now();
  const isExplicitClear = reason === 'operational:cleared' || reason === 'demo:cleared';
  const hasDurable = snapshot.orders.length > 0 || hasMirrorDurableStaffOrData(snapshot);
  const existing = readLocalSsotMirror();

  // Never create or overwrite local SSOT mirror with an empty database unless explicitly cleared by Owner
  if (!hasDurable && !isExplicitClear) {
    return {
      sizeBytes: 0,
      syncedAt: existing.syncedAt ?? now,
    };
  }

  // Never overwrite a strictly newer / richer existing mirror with an older snapshot
  if (
    !isExplicitClear &&
    existing.found &&
    existing.snapshot &&
    (existing.ordersCount > 0 || hasMirrorDurableStaffOrData(existing.snapshot))
  ) {
    const incomingFreshness = computeSnapshotFreshness(
      snapshot as unknown as Record<string, unknown>,
      {
        stateVersion: snapshot.stateVersion ?? 1,
        cloudRevision: snapshot.cloudRevision ?? snapshot.stateVersion ?? 1,
        savedAt: now,
        explicitOperationalClearAt: snapshot.explicitOperationalClearAt ?? 0,
      }
    );
    const existingFreshness = computeSnapshotFreshness(
      existing.snapshot as unknown as Record<string, unknown>,
      {
        stateVersion: existing.stateVersion,
        cloudRevision: existing.cloudRevision,
        savedAt: existing.syncedAt ?? 0,
        explicitOperationalClearAt: existing.snapshot.explicitOperationalClearAt ?? 0,
      }
    );
    if (isCandidateSnapshotFresher(incomingFreshness, existingFreshness)) {
      return {
        sizeBytes: 0,
        syncedAt: existing.syncedAt ?? now,
      };
    }
  }
  const envelope = {
    schema: 'reshoes-ssot-live-v1',
    reason,
    syncedAt: now,
    stateVersion: snapshot.stateVersion ?? 1,
    storageEpoch: snapshot.storageEpoch ?? 'epoch_initial',
    cloudRevision: snapshot.cloudRevision ?? snapshot.stateVersion ?? 1,
    explicitOperationalClearAt: snapshot.explicitOperationalClearAt ?? 0,
    ordersCount: snapshot.orders.length,
    shoesCount: snapshot.shoes.length,
    snapshot,
  };
  const serialized = JSON.stringify(envelope);

  const tryWriteTo = (targetPath: string): boolean => {
    try {
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${targetPath}.tmp`;
      fs.writeFileSync(tmpPath, serialized, 'utf8');
      fs.renameSync(tmpPath, targetPath);
      activeMirrorPath = targetPath;
      return true;
    } catch {
      return false;
    }
  };

  if (!tryWriteTo(PRIMARY_MIRROR_PATH)) {
    tryWriteTo(FALLBACK_MIRROR_PATH);
  }

  lastBackedUpStateVersion = snapshot.stateVersion ?? 1;
  lastAutoBackupAt = now;
  lastBackupReason = reason;
  return {
    sizeBytes: Buffer.byteLength(serialized, 'utf8'),
    syncedAt: now,
  };
}

export function readLocalSsotMirror(): {
  found: boolean;
  syncedAt: number | null;
  stateVersion: number;
  storageEpoch: string;
  cloudRevision: number;
  ordersCount: number;
  shoesCount: number;
  snapshot: ServerStateSnapshot | null;
} {
  const emptyResult = {
    found: false,
    syncedAt: null as number | null,
    stateVersion: 0,
    storageEpoch: 'epoch_initial',
    cloudRevision: 0,
    ordersCount: 0,
    shoesCount: 0,
    snapshot: null as ServerStateSnapshot | null,
  };

  const candidates = [FALLBACK_MIRROR_PATH, PRIMARY_MIRROR_PATH];
  let best = emptyResult;
  let bestFreshness = computeSnapshotFreshness(null);

  for (const candidatePath of candidates) {
    try {
      if (!fs.existsSync(candidatePath)) continue;
      const raw = fs.readFileSync(candidatePath, 'utf8');
      const parsed = JSON.parse(raw) as {
        syncedAt?: number;
        stateVersion?: number;
        storageEpoch?: string;
        cloudRevision?: number;
        explicitOperationalClearAt?: number;
        snapshot?: ServerStateSnapshot;
      };
      const snap = parsed.snapshot ?? null;
      if (!snap || !Array.isArray(snap.orders)) continue;
      const entry = {
        found: true,
        syncedAt: parsed.syncedAt ?? null,
        stateVersion: Number(parsed.stateVersion ?? snap.stateVersion ?? 1),
        storageEpoch: String(parsed.storageEpoch ?? snap.storageEpoch ?? 'epoch_initial'),
        cloudRevision: Number(parsed.cloudRevision ?? snap.cloudRevision ?? 1),
        ordersCount: snap.orders.length,
        shoesCount: snap.shoes.length,
        snapshot: snap,
      };
      const entryFreshness = computeSnapshotFreshness(snap as unknown as Record<string, unknown>, {
        stateVersion: entry.stateVersion,
        cloudRevision: entry.cloudRevision,
        savedAt: entry.syncedAt ?? 0,
        explicitOperationalClearAt: parsed.explicitOperationalClearAt ?? snap.explicitOperationalClearAt ?? 0,
      });
      if (!best.found || compareSnapshotFreshness(entryFreshness, bestFreshness) < 0) {
        best = entry;
        bestFreshness = entryFreshness;
      }
    } catch {
      // Ignore unreadable candidate
    }
  }
  return best;
}

export async function pushSsotToRemoteEndpoint(
  snapshot: ServerStateSnapshot,
  reason: string
): Promise<{ pushed: boolean; endpointType: string; error: string | null }> {
  const remote = getConfiguredRemoteUrl(snapshot);
  if (!remote.url) {
    return { pushed: false, endpointType: remote.type, error: null };
  }
  const isExplicitClear = reason === 'operational:cleared' || reason === 'demo:cleared';
  if (snapshot.orders.length === 0 && !hasMirrorDurableStaffOrData(snapshot) && !isExplicitClear) {
    return { pushed: false, endpointType: remote.type, error: null };
  }

  const now = Date.now();
  const candidateFreshness = computeSnapshotFreshness(
    snapshot as unknown as Record<string, unknown>,
    {
      stateVersion: snapshot.stateVersion ?? 1,
      cloudRevision: snapshot.cloudRevision ?? snapshot.stateVersion ?? 1,
      savedAt: now,
      explicitOperationalClearAt: snapshot.explicitOperationalClearAt ?? 0,
    }
  );
  if (
    !isExplicitClear &&
    lastRemotePushedFreshness &&
    isCandidateSnapshotFresher(candidateFreshness, lastRemotePushedFreshness)
  ) {
    return { pushed: false, endpointType: remote.type, error: null };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    const cfToken = (process.env.CLOUDFLARE_API_TOKEN ?? '').trim();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (cfToken) {
      headers.Authorization = `Bearer ${cfToken}`;
    }

    const res = await fetch(remote.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        action: 'SSOT_LIVE_BACKUP',
        reason,
        syncedAt: now,
        stateVersion: snapshot.stateVersion ?? 1,
        storageEpoch: snapshot.storageEpoch ?? 'epoch_initial',
        cloudRevision: snapshot.cloudRevision ?? snapshot.stateVersion ?? 1,
        ordersCount: snapshot.orders.length,
        shoesCount: snapshot.shoes.length,
        snapshot,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      lastError = `Remote SSOT HTTP ${res.status}: ${errText.slice(0, 120)}`;
      return { pushed: false, endpointType: remote.type, error: lastError };
    }

    lastRemotePushAt = Date.now();
    lastRemotePushedFreshness = isExplicitClear ? null : candidateFreshness;
    lastError = null;
    return { pushed: true, endpointType: remote.type, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal mengirim ke endpoint SSOT remote.';
    lastError = msg;
    return { pushed: false, endpointType: remote.type, error: msg };
  }
}

export async function pullSsotFromRemoteEndpoint(
  snapshot?: ServerStateSnapshot,
  timeoutMs = 12_000
): Promise<{ found: boolean; payload: unknown | null; error: string | null }> {
  const remote = getConfiguredRemoteUrl(snapshot);
  if (!remote.url) {
    return { found: false, payload: null, error: 'Endpoint Cloudflare / Google Drive Webhook belum dikonfigurasi.' };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const cfToken = (process.env.CLOUDFLARE_API_TOKEN ?? '').trim();
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (cfToken) {
      headers.Authorization = `Bearer ${cfToken}`;
    }

    const res = await fetch(remote.url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return { found: false, payload: null, error: `Endpoint mengembalikan HTTP ${res.status}.` };
    }
    const json = (await res.json()) as unknown;
    return { found: Boolean(json), payload: json, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menarik data dari endpoint SSOT remote.';
    return { found: false, payload: null, error: msg };
  }
}

export function getSsotLiveStorageStatus(snapshot: ServerStateSnapshot): SsotLiveStorageStatus {
  const remote = getConfiguredRemoteUrl(snapshot);
  let mirrorSize = 0;
  try {
    if (fs.existsSync(activeMirrorPath)) {
      mirrorSize = fs.statSync(activeMirrorPath).size;
    } else if (fs.existsSync(PRIMARY_MIRROR_PATH)) {
      mirrorSize = fs.statSync(PRIMARY_MIRROR_PATH).size;
    }
  } catch {
    mirrorSize = 0;
  }

  return {
    providerLabel:
      remote.type === 'CLOUDFLARE_EDGE'
        ? 'Cloudflare Edge SSOT + Google Drive Live + SQLite WAL'
        : remote.type === 'GOOGLE_DRIVE_WEBHOOK'
          ? 'Google Drive Live Webhook + OAuth Drive + SQLite WAL'
          : 'Google Drive Live Database (1-Menit Auto-Backup) + SQLite WAL',
    intervalSeconds: 60,
    stateVersion: snapshot.stateVersion ?? 1,
    storageEpoch: snapshot.storageEpoch ?? 'epoch_initial',
    cloudRevision: snapshot.cloudRevision ?? snapshot.stateVersion ?? 1,
    ordersCount: snapshot.orders.length,
    shoesCount: snapshot.shoes.length,
    lastAutoBackupAt,
    lastRemotePushAt,
    lastBackupReason,
    mirrorFileSizeBytes: mirrorSize,
    remoteEndpointConfigured: Boolean(remote.url),
    remoteEndpointType: remote.type,
    lastError,
  };
}

export function hasPendingSsotChanges(currentStateVersion: number): boolean {
  return currentStateVersion > lastBackedUpStateVersion || lastAutoBackupAt === null;
}
