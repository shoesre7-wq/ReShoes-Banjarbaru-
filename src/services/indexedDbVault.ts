import {
  hasCustomizedMemberDirectory,
  mergePreservingCustomMemberEmails,
} from '../data/masterData';
import type { PersistedState } from '../types/models';
import {
  compareSnapshotFreshness,
  computeSnapshotFreshness,
  isCandidateSnapshotFresher,
  scrubDummySimulationFromSnapshot,
  type SnapshotFreshnessMetrics,
} from '../utils/formatters';
import type { PinRecordEntry } from './firestoreSync';

const IDB_DB_NAME = 'reshoes_ssot_durable_vault_db_v1';
const IDB_DB_VERSION = 2;
const IDB_STORE_NAME = 'workshop_ssot_vault';
const IDB_PRIMARY_KEY = 'canonical_workshop_snapshot_v1';
const IDB_LAST_GOOD_KEY = 'last_populated_workshop_snapshot_v1';
const IDB_STAGING_STORE_NAME = 'drive_staging_outbox';
const IDB_STAGING_ACTIVE_KEY = 'active_drive_staging_v1';

export interface DurableVaultPayload {
  backupFormat: 'RESHOES_FULL_DB_V2';
  version: number;
  savedAt: number;
  workshopName: string;
  stateVersion: number;
  storageEpoch: string;
  cloudRevision: number;
  ordersCount: number;
  shoesCount: number;
  snapshot: PersistedState;
  pinRecords: PinRecordEntry[];
}

export type DriveStagingSyncState =
  | 'EMPTY'
  | 'PENDING_DRIVE_PUSH'
  | 'PUSHING_TO_DRIVE'
  | 'PUSHED_TO_DRIVE'
  | 'SYNCED';

export interface DriveStagingRecord {
  id: typeof IDB_STAGING_ACTIVE_KEY;
  syncState: DriveStagingSyncState;
  stagedAt: number;
  stagedRevision: number;
  stateVersion: number;
  cloudRevision: number;
  ordersCount: number;
  shoesCount: number;
  pendingChangesCount: number;
  lastMutationReason: string;
  lastPushedToDriveAt: number | null;
  lastSyncedAt: number | null;
  driveFileId: string | null;
  driveFileName: string | null;
  driveWebViewLink: string | null;
  lastError: string | null;
  payload: DurableVaultPayload | null;
}

export type DriveSyncDirection =
  | 'PUSH_LOCAL_TO_DRIVE'
  | 'PULL_DRIVE_TO_LOCAL'
  | 'ALREADY_IN_SYNC'
  | 'NO_DATA';

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
        if (!db.objectStoreNames.contains(IDB_STAGING_STORE_NAME)) {
          db.createObjectStore(IDB_STAGING_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const DEFAULT_CASH_ACCOUNT_IDS = new Set(['cash_acc_drawer', 'cash_acc_bank', 'cash_acc_qris']);

function hasCustomizedCashAccounts(cashAccounts?: PersistedState['cashAccounts']): boolean {
  if (!Array.isArray(cashAccounts) || cashAccounts.length === 0) return false;
  if (cashAccounts.length > 3) return true;
  return cashAccounts.some(
    (acc) =>
      Boolean(acc?.id && !DEFAULT_CASH_ACCOUNT_IDS.has(acc.id)) ||
      Math.round(Number(acc?.openingBalanceRp ?? 0)) > 0
  );
}

export function hasDurableMembersOrData(snapshot?: Partial<PersistedState> | null): boolean {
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
  if (hasCustomizedCashAccounts(snapshot.cashAccounts)) return true;
  if (hasCustomizedMemberDirectory(snapshot.members)) return true;
  return false;
}

export function buildEmptyDriveStagingRecord(): DriveStagingRecord {
  return {
    id: IDB_STAGING_ACTIVE_KEY,
    syncState: 'EMPTY',
    stagedAt: 0,
    stagedRevision: 0,
    stateVersion: 0,
    cloudRevision: 0,
    ordersCount: 0,
    shoesCount: 0,
    pendingChangesCount: 0,
    lastMutationReason: '',
    lastPushedToDriveAt: null,
    lastSyncedAt: null,
    driveFileId: null,
    driveFileName: null,
    driveWebViewLink: null,
    lastError: null,
    payload: null,
  };
}

export function buildNextDriveStagingRecord(
  existing: DriveStagingRecord | null,
  payload: DurableVaultPayload,
  reason: string,
  options?: { markAsAlreadySynced?: boolean }
): DriveStagingRecord {
  const now = Date.now();
  const markSynced = Boolean(options?.markAsAlreadySynced);
  const nextRevision = (existing?.stagedRevision ?? 0) + 1;
  return {
    id: IDB_STAGING_ACTIVE_KEY,
    syncState: markSynced ? 'SYNCED' : 'PENDING_DRIVE_PUSH',
    stagedAt: now,
    stagedRevision: nextRevision,
    stateVersion: payload.stateVersion,
    cloudRevision: payload.cloudRevision,
    ordersCount: payload.ordersCount,
    shoesCount: payload.shoesCount,
    pendingChangesCount: markSynced ? 0 : (existing?.pendingChangesCount ?? 0) + 1,
    lastMutationReason: reason,
    lastPushedToDriveAt: markSynced ? now : (existing?.lastPushedToDriveAt ?? null),
    lastSyncedAt: markSynced ? now : (existing?.lastSyncedAt ?? null),
    driveFileId: existing?.driveFileId ?? null,
    driveFileName: existing?.driveFileName ?? null,
    driveWebViewLink: existing?.driveWebViewLink ?? null,
    lastError: null,
    payload,
  };
}

export function buildPushedDriveStagingRecord(
  existing: DriveStagingRecord,
  expectedStagedRevision: number,
  driveMeta: {
    fileId: string;
    name: string;
    webViewLink: string;
    syncedAt?: number;
  },
  options?: { markSynced?: boolean }
): DriveStagingRecord {
  const now = driveMeta.syncedAt ?? Date.now();
  const mutatedDuringUpload = existing.stagedRevision > expectedStagedRevision;
  const markSynced = Boolean(options?.markSynced) && !mutatedDuringUpload;
  return {
    ...existing,
    syncState: mutatedDuringUpload
      ? 'PENDING_DRIVE_PUSH'
      : markSynced
        ? 'SYNCED'
        : 'PUSHED_TO_DRIVE',
    pendingChangesCount: mutatedDuringUpload ? Math.max(1, existing.pendingChangesCount) : 0,
    lastPushedToDriveAt: now,
    lastSyncedAt: markSynced ? now : existing.lastSyncedAt,
    driveFileId: driveMeta.fileId || existing.driveFileId,
    driveFileName: driveMeta.name || existing.driveFileName,
    driveWebViewLink: driveMeta.webViewLink || existing.driveWebViewLink,
    lastError: null,
  };
}

export function resolveDriveSyncDirection(params: {
  localPayload: DurableVaultPayload | null;
  drivePayload: Record<string, unknown> | null;
  hasPendingLocalPush: boolean;
  driveModifiedTimeMs?: number;
}): {
  direction: DriveSyncDirection;
  localFreshness: SnapshotFreshnessMetrics;
  driveFreshness: SnapshotFreshnessMetrics;
} {
  const localFreshness = computeSnapshotFreshness(
    (params.localPayload?.snapshot ?? null) as Record<string, unknown> | null,
    {
      stateVersion: params.localPayload?.stateVersion ?? 0,
      cloudRevision: params.localPayload?.cloudRevision ?? 0,
      savedAt: params.localPayload?.savedAt ?? 0,
    }
  );

  const driveSnap =
    params.drivePayload && typeof params.drivePayload === 'object'
      ? ((params.drivePayload.snapshot && typeof params.drivePayload.snapshot === 'object'
          ? params.drivePayload.snapshot
          : params.drivePayload) as Record<string, unknown>)
      : null;

  const driveFreshness = computeSnapshotFreshness(driveSnap, {
    stateVersion: Number(params.drivePayload?.stateVersion ?? driveSnap?.stateVersion ?? 0) || 0,
    cloudRevision: Number(params.drivePayload?.cloudRevision ?? driveSnap?.cloudRevision ?? 0) || 0,
    savedAt:
      Number(params.drivePayload?.exportedAt ?? params.driveModifiedTimeMs ?? 0) || 0,
  });

  const localHasData =
    localFreshness.ordersCount > 0 ||
    hasDurableMembersOrData((params.localPayload?.snapshot ?? null) as Partial<PersistedState> | null);
  const driveHasData =
    driveFreshness.ordersCount > 0 ||
    hasDurableMembersOrData((driveSnap ?? null) as Partial<PersistedState> | null);

  if (!localHasData && !driveHasData) {
    return { direction: 'NO_DATA', localFreshness, driveFreshness };
  }
  if (localHasData && !driveHasData) {
    return { direction: 'PUSH_LOCAL_TO_DRIVE', localFreshness, driveFreshness };
  }
  if (!localHasData && driveHasData) {
    return { direction: 'PULL_DRIVE_TO_LOCAL', localFreshness, driveFreshness };
  }

  // Both local staging and Google Drive contain durable workshop data.
  if (params.hasPendingLocalPush) {
    // Only prefer Drive over pending local IndexedDB staging if Drive is strictly newer by content/timestamp.
    const driveIsStrictlyNewer =
      compareSnapshotFreshness(driveFreshness, localFreshness) < 0 &&
      isCandidateSnapshotFresher(localFreshness, driveFreshness);
    if (driveIsStrictlyNewer) {
      return { direction: 'PULL_DRIVE_TO_LOCAL', localFreshness, driveFreshness };
    }
    return { direction: 'PUSH_LOCAL_TO_DRIVE', localFreshness, driveFreshness };
  }

  if (isCandidateSnapshotFresher(localFreshness, driveFreshness)) {
    return { direction: 'PULL_DRIVE_TO_LOCAL', localFreshness, driveFreshness };
  }
  if (isCandidateSnapshotFresher(driveFreshness, localFreshness)) {
    return { direction: 'PUSH_LOCAL_TO_DRIVE', localFreshness, driveFreshness };
  }

  return { direction: 'ALREADY_IN_SYNC', localFreshness, driveFreshness };
}

function buildSanitizedVaultPayload(params: {
  state: PersistedState;
  stateVersion: number;
  storageEpoch: string;
  cloudRevision: number;
  pinRecords?: PinRecordEntry[];
  existing?: DurableVaultPayload | null;
  allowEmptyOverwrite?: boolean;
}): {
  payload: DurableVaultPayload | null;
  finalHasDurable: boolean;
  allowEmpty: boolean;
} {
  const { scrubbed, hadDummyRecords } = scrubDummySimulationFromSnapshot(
    params.state as unknown as Record<string, unknown>
  );
  const cleanState = scrubbed as unknown as PersistedState;
  const ordersCount = Array.isArray(cleanState.orders) ? cleanState.orders.length : 0;
  const shoesCount = Array.isArray(cleanState.shoes) ? cleanState.shoes.length : 0;
  const hasDurableContent =
    ordersCount > 0 || hasDurableMembersOrData(cleanState) || (params.pinRecords?.length ?? 0) > 0;
  const allowEmpty = Boolean(params.allowEmptyOverwrite);

  // Never create or persist an empty database snapshot during automatic backups unless explicitly cleared
  if (!hasDurableContent && !allowEmpty) {
    return { payload: null, finalHasDurable: false, allowEmpty: false };
  }

  const existing = params.existing ?? null;
  if (
    existing &&
    !allowEmpty &&
    !hadDummyRecords &&
    (existing.ordersCount > 0 || hasDurableMembersOrData(existing.snapshot))
  ) {
    const candidateFreshness = computeSnapshotFreshness(cleanState as unknown as Record<string, unknown>, {
      stateVersion: params.stateVersion,
      cloudRevision: params.cloudRevision,
      savedAt: Date.now(),
      explicitOperationalClearAt:
        Number((cleanState as unknown as { explicitOperationalClearAt?: number }).explicitOperationalClearAt ?? 0) ||
        0,
    });
    const existingFreshness = computeSnapshotFreshness(existing.snapshot as unknown as Record<string, unknown>, {
      stateVersion: existing.stateVersion,
      cloudRevision: existing.cloudRevision,
      savedAt: existing.savedAt,
      explicitOperationalClearAt:
        Number(
          (existing.snapshot as unknown as { explicitOperationalClearAt?: number }).explicitOperationalClearAt ?? 0
        ) || 0,
    });
    if (isCandidateSnapshotFresher(candidateFreshness, existingFreshness)) {
      return { payload: null, finalHasDurable: false, allowEmpty: false };
    }
  }

  const protectedMembers =
    existing?.snapshot?.members && Array.isArray(cleanState.members)
      ? mergePreservingCustomMemberEmails(cleanState.members, existing.snapshot.members)
      : cleanState.members;
  const protectedInvites =
    Array.isArray(cleanState.invites) &&
    cleanState.invites.length === 0 &&
    Array.isArray(existing?.snapshot?.invites) &&
    existing.snapshot.invites.length > 0 &&
    !hasCustomizedMemberDirectory(cleanState.members)
      ? existing.snapshot.invites
      : cleanState.invites;
  const finalState: PersistedState = {
    ...cleanState,
    members: protectedMembers,
    invites: protectedInvites,
  };
  const finalHasDurable =
    ordersCount > 0 || hasDurableMembersOrData(finalState) || (params.pinRecords?.length ?? 0) > 0;

  return {
    payload: {
      backupFormat: 'RESHOES_FULL_DB_V2',
      version: 2,
      savedAt: Date.now(),
      workshopName: finalState.settings?.shopName || 'ReShoes Banjarbaru',
      stateVersion: params.stateVersion,
      storageEpoch: params.storageEpoch,
      cloudRevision: params.cloudRevision,
      ordersCount,
      shoesCount,
      snapshot: finalState,
      pinRecords: params.pinRecords ?? [],
    },
    finalHasDurable,
    allowEmpty,
  };
}

export async function saveStateToIndexedDbVault(params: {
  state: PersistedState;
  stateVersion: number;
  storageEpoch: string;
  cloudRevision: number;
  pinRecords?: PinRecordEntry[];
  allowEmptyOverwrite?: boolean;
}): Promise<boolean> {
  const db = await openVaultDb();
  if (!db) return false;

  try {
    const existing = await loadStateFromIndexedDbVault();
    const { payload, finalHasDurable, allowEmpty } = buildSanitizedVaultPayload({
      ...params,
      existing,
    });
    if (!payload) {
      db.close();
      return false;
    }

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.put(payload, IDB_PRIMARY_KEY);
      if (finalHasDurable) {
        store.put(payload, IDB_LAST_GOOD_KEY);
      } else if (allowEmpty) {
        store.delete(IDB_LAST_GOOD_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    try {
      db.close();
    } catch {
      // Ignore close error
    }
    return false;
  }
}

export async function loadDriveStagingRecord(): Promise<DriveStagingRecord | null> {
  const db = await openVaultDb();
  if (!db) return null;

  try {
    const record = await new Promise<DriveStagingRecord | null>((resolve) => {
      try {
        if (!db.objectStoreNames.contains(IDB_STAGING_STORE_NAME)) {
          resolve(null);
          return;
        }
        const tx = db.transaction(IDB_STAGING_STORE_NAME, 'readonly');
        const store = tx.objectStore(IDB_STAGING_STORE_NAME);
        const req = store.get(IDB_STAGING_ACTIVE_KEY);
        req.onsuccess = () => {
          const val = req.result as DriveStagingRecord | undefined;
          resolve(val && val.id === IDB_STAGING_ACTIVE_KEY ? val : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    db.close();
    return record;
  } catch {
    try {
      db.close();
    } catch {
      // Ignore close error
    }
    return null;
  }
}

async function writeDriveStagingRecord(record: DriveStagingRecord): Promise<boolean> {
  const db = await openVaultDb();
  if (!db) return false;
  try {
    if (!db.objectStoreNames.contains(IDB_STAGING_STORE_NAME)) {
      db.close();
      return false;
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STAGING_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STAGING_STORE_NAME);
      store.put(record, IDB_STAGING_ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    try {
      db.close();
    } catch {
      // Ignore close error
    }
    return false;
  }
}

export async function stageLocalSnapshotForDrive(params: {
  state: PersistedState;
  stateVersion: number;
  storageEpoch: string;
  cloudRevision: number;
  pinRecords?: PinRecordEntry[];
  allowEmptyOverwrite?: boolean;
  reason?: string;
  markAsAlreadySynced?: boolean;
}): Promise<DriveStagingRecord | null> {
  const existingVault = await loadStateFromIndexedDbVault();
  const { payload, finalHasDurable } = buildSanitizedVaultPayload({
    state: params.state,
    stateVersion: params.stateVersion,
    storageEpoch: params.storageEpoch,
    cloudRevision: params.cloudRevision,
    pinRecords: params.pinRecords,
    allowEmptyOverwrite: params.allowEmptyOverwrite,
    existing: existingVault,
  });
  if (!payload || (!finalHasDurable && !params.allowEmptyOverwrite)) {
    return null;
  }

  const existingStaging = await loadDriveStagingRecord();
  if (
    existingStaging?.payload &&
    !params.allowEmptyOverwrite &&
    (existingStaging.payload.ordersCount > 0 || hasDurableMembersOrData(existingStaging.payload.snapshot))
  ) {
    const incomingFreshness = computeSnapshotFreshness(
      payload.snapshot as unknown as Record<string, unknown>,
      {
        stateVersion: payload.stateVersion,
        cloudRevision: payload.cloudRevision,
        savedAt: payload.savedAt,
      }
    );
    const stagedFreshness = computeSnapshotFreshness(
      existingStaging.payload.snapshot as unknown as Record<string, unknown>,
      {
        stateVersion: existingStaging.payload.stateVersion,
        cloudRevision: existingStaging.payload.cloudRevision,
        savedAt: existingStaging.payload.savedAt,
      }
    );
    if (isCandidateSnapshotFresher(incomingFreshness, stagedFreshness)) {
      return existingStaging;
    }
  }

  const nextRecord = buildNextDriveStagingRecord(
    existingStaging,
    payload,
    params.reason ?? 'local_mutation',
    { markAsAlreadySynced: params.markAsAlreadySynced }
  );
  const ok = await writeDriveStagingRecord(nextRecord);
  return ok ? nextRecord : null;
}

export async function markDriveStagingPushed(params: {
  expectedStagedRevision: number;
  fileId: string;
  name: string;
  webViewLink: string;
  syncedAt?: number;
  markSynced?: boolean;
}): Promise<DriveStagingRecord | null> {
  const existing = (await loadDriveStagingRecord()) ?? buildEmptyDriveStagingRecord();
  const nextRecord = buildPushedDriveStagingRecord(
    existing,
    params.expectedStagedRevision,
    {
      fileId: params.fileId,
      name: params.name,
      webViewLink: params.webViewLink,
      syncedAt: params.syncedAt,
    },
    { markSynced: params.markSynced }
  );
  const ok = await writeDriveStagingRecord(nextRecord);
  return ok ? nextRecord : null;
}

export async function markDriveStagingSynced(params?: {
  expectedStagedRevision?: number;
  fileId?: string | null;
  name?: string | null;
  webViewLink?: string | null;
}): Promise<DriveStagingRecord | null> {
  const existing = (await loadDriveStagingRecord()) ?? buildEmptyDriveStagingRecord();
  const mutatedDuringSync =
    typeof params?.expectedStagedRevision === 'number' &&
    existing.stagedRevision > params.expectedStagedRevision;
  const now = Date.now();
  const nextRecord: DriveStagingRecord = {
    ...existing,
    syncState: mutatedDuringSync ? 'PENDING_DRIVE_PUSH' : 'SYNCED',
    pendingChangesCount: mutatedDuringSync ? Math.max(1, existing.pendingChangesCount) : 0,
    lastSyncedAt: mutatedDuringSync ? existing.lastSyncedAt : now,
    driveFileId: params?.fileId ?? existing.driveFileId,
    driveFileName: params?.name ?? existing.driveFileName,
    driveWebViewLink: params?.webViewLink ?? existing.driveWebViewLink,
    lastError: null,
  };
  const ok = await writeDriveStagingRecord(nextRecord);
  return ok ? nextRecord : null;
}

export async function markDriveStagingError(errorMessage: string): Promise<DriveStagingRecord | null> {
  const existing = (await loadDriveStagingRecord()) ?? buildEmptyDriveStagingRecord();
  const nextRecord: DriveStagingRecord = {
    ...existing,
    syncState: existing.payload ? 'PENDING_DRIVE_PUSH' : existing.syncState,
    lastError: errorMessage,
  };
  const ok = await writeDriveStagingRecord(nextRecord);
  return ok ? nextRecord : null;
}

function sanitizeVaultRecord(record: DurableVaultPayload | null): {
  clean: DurableVaultPayload | null;
  hadDummyRecords: boolean;
} {
  if (!record || !record.snapshot) {
    return { clean: null, hadDummyRecords: false };
  }
  const { scrubbed, hadDummyRecords } = scrubDummySimulationFromSnapshot(
    record.snapshot as unknown as Record<string, unknown>
  );
  if (!hadDummyRecords) {
    return { clean: record, hadDummyRecords: false };
  }
  const cleanSnap = scrubbed as unknown as PersistedState;
  return {
    clean: {
      ...record,
      ordersCount: Array.isArray(cleanSnap.orders) ? cleanSnap.orders.length : 0,
      shoesCount: Array.isArray(cleanSnap.shoes) ? cleanSnap.shoes.length : 0,
      snapshot: cleanSnap,
    },
    hadDummyRecords: true,
  };
}

export async function loadStateFromIndexedDbVault(): Promise<DurableVaultPayload | null> {
  const db = await openVaultDb();
  if (!db) return null;

  try {
    const readKey = (key: string): Promise<DurableVaultPayload | null> =>
      new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE_NAME, 'readonly');
          const store = tx.objectStore(IDB_STORE_NAME);
          const req = store.get(key);
          req.onsuccess = () => {
            const val = req.result as DurableVaultPayload | undefined;
            resolve(val && val.snapshot ? val : null);
          };
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });

    const rawPrimary = await readKey(IDB_PRIMARY_KEY);
    const rawLastGood = await readKey(IDB_LAST_GOOD_KEY);
    db.close();

    const pRes = sanitizeVaultRecord(rawPrimary);
    const lRes = sanitizeVaultRecord(rawLastGood);
    const chosen =
      pRes.clean && (pRes.clean.ordersCount > 0 || hasDurableMembersOrData(pRes.clean.snapshot))
        ? pRes.clean
        : lRes.clean && (lRes.clean.ordersCount > 0 || hasDurableMembersOrData(lRes.clean.snapshot))
          ? lRes.clean
          : pRes.clean ?? lRes.clean ?? null;

    if ((pRes.hadDummyRecords || lRes.hadDummyRecords) && chosen) {
      void saveStateToIndexedDbVault({
        state: chosen.snapshot,
        stateVersion: chosen.stateVersion,
        storageEpoch: chosen.storageEpoch,
        cloudRevision: chosen.cloudRevision,
        pinRecords: chosen.pinRecords,
        allowEmptyOverwrite: true,
      });
    }

    return chosen;
  } catch {
    try {
      db.close();
    } catch {
      // Ignore close error
    }
    return null;
  }
}
