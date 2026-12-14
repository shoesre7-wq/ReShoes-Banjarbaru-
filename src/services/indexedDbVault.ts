import {
  hasCustomizedMemberDirectory,
  mergePreservingCustomMemberEmails,
} from '../data/masterData';
import type { PersistedState } from '../types/models';
import { scrubDummySimulationFromSnapshot } from '../utils/formatters';
import type { PinRecordEntry } from './firestoreSync';

const IDB_DB_NAME = 'reshoes_ssot_durable_vault_db_v1';
const IDB_STORE_NAME = 'workshop_ssot_vault';
const IDB_PRIMARY_KEY = 'canonical_workshop_snapshot_v1';
const IDB_LAST_GOOD_KEY = 'last_populated_workshop_snapshot_v1';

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

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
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

  const { scrubbed, hadDummyRecords } = scrubDummySimulationFromSnapshot(
    params.state as unknown as Record<string, unknown>
  );
  const cleanState = scrubbed as unknown as PersistedState;
  const ordersCount = Array.isArray(cleanState.orders) ? cleanState.orders.length : 0;
  const shoesCount = Array.isArray(cleanState.shoes) ? cleanState.shoes.length : 0;
  const hasDurableContent = ordersCount > 0 || hasDurableMembersOrData(cleanState) || (params.pinRecords?.length ?? 0) > 0;
  const allowEmpty = Boolean(params.allowEmptyOverwrite || (hadDummyRecords && !hasDurableContent));

  try {
    const existing = await loadStateFromIndexedDbVault();
    if (!hasDurableContent && !allowEmpty) {
      if (existing && (existing.ordersCount > 0 || hasDurableMembersOrData(existing.snapshot))) {
        db.close();
        return false;
      }
    }

    // Never allow factory placeholder emails (@reshoes.id) to downgrade existing real user emails in the browser Vault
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

    const payload: DurableVaultPayload = {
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
    };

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
