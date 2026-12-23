import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryConstraint,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  getFirestore,
  initializeFirestore,
  DocumentData,
  FieldValue,
  QueryDocumentSnapshot,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { isPlaceholderStaffEmail, WORKSHOP_CLOUD_CONSTANTS } from '../data/masterData';
import type {
  AppRole,
  ArchiveBatch,
  AuditLog,
  Customer,
  FinancialAdjustment,
  FinancialPeriodSnapshot,
  GoogleSyncLog,
  HoldRequest,
  InventoryItem,
  InventoryMovement,
  MasterServiceItem,
  OperatingExpense,
  Order,
  OrderPhoto,
  OtherFinancialEntry,
  OwnerFinancialTarget,
  PairInventoryUsage,
  Partner,
  PaymentTransaction,
  Payroll,
  PayrollPayment,
  PersistedState,
  PrinterReceiptSettings,
  ProductionAuditLog,
  ProductionNotification,
  ProductionQueueOverride,
  QcInspection,
  ReworkRecord,
  ServiceCode,
  ServiceTemplate,
  Shoe,
  ShoeQueueStatus,
  StageProgressHistory,
  SystemSettings,
  Technician,
  TechnicianEarning,
  WhatsAppMessageLog,
  WhatsAppTemplate,
  WorkAssignment,
  WorkPhoto,
  WorkshopInvite,
  WorkshopMember,
  CashAccount,
  CashTransaction,
  FinancialBudget,
  BudgetRevision,
  TechScoreWeights,
  CapacityConfig,
  ServiceMaterialRecipe,
  MaterialConsumptionRecord,
  SopTemplate,
  SopExecutionRecord,
  SopLibraryDocument,
  DeliveryJob,
  LoyaltyConfig,
  CustomerMembership,
  LoyaltyTransaction,
  CustomerFeedback,
  ReferralRecord,
  AnomalyAlert,
  AiShoeAssessment,
  MarketingResearchJob,
  MarketingResearchSource,
  MarketingReport,
  MarketingInsight,
  MarketingRecommendation,
  MarketingCampaignDraft,
  MarketingExperiment,
  MarketingAgentSettings,
  MarketingAgentLog,
  AttendanceSettings,
  AttendanceRateChangeLog,
  WorkSchedule,
  WorkScheduleAssignment,
  HolidayCalendarItem,
  AttendanceRecord,
  AttendanceLocationLog,
  AttendanceLeaveRequest,
  AttendanceCorrectionRequest,
  AttendancePenalty,
  AttendancePenaltyPayment,
  AttendanceMonthlySummary,
  KasDapurSettings,
  KasDapurCategory,
  KasDapurTransaction,
  KasDapurExpenseRequest,
  KasDapurReconciliation,
} from '../types/models';
import { hasDurableSnapshotData } from '../utils/formatters';
import { firebaseApp, firebaseAuth } from './gmailAuth';

// CRITICAL: Connect to the named Firestore database provisioned in firebase-applet-config.json
function createResilientFirestoreDb() {
  if (typeof window === 'undefined') {
    return getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
  }
  try {
    return initializeFirestore(
      firebaseApp,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createResilientFirestoreDb();

export const FIRESTORE_QUOTA_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export class FirestoreQuotaExceededError extends Error {
  public readonly operationType: OperationType;
  public readonly path: string | null;
  public readonly quotaUrl: string;

  constructor(operationType: OperationType, path: string | null, rawMessage?: string) {
    super(
      rawMessage ||
        'Kuota baca/tulis harian gratis Firestore tercapai (reset besok tengah malam waktu Pasifik). Penyimpanan lokal, SQLite, dan Google Drive tetap aktif.'
    );
    this.name = 'FirestoreQuotaExceededError';
    this.operationType = operationType;
    this.path = path;
    this.quotaUrl = FIRESTORE_QUOTA_UPGRADE_URL;
  }
}

export class FirestoreOfflineError extends Error {
  public readonly operationType: OperationType;
  public readonly path: string | null;

  constructor(operationType: OperationType, path: string | null, rawMessage?: string) {
    super(
      rawMessage ||
        'Koneksi ke Cloud Firestore sedang offline atau lambat. Penyimpanan lokal, IndexedDB, SQLite, dan Google Drive tetap aktif.'
    );
    this.name = 'FirestoreOfflineError';
    this.operationType = operationType;
    this.path = path;
  }
}

const FIRESTORE_QUOTA_PAUSE_STORAGE_KEY = 'reshoes_firestore_quota_pause_until_v1';
let firestoreQuotaPauseUntilMs = 0;
let firestoreQuotaWarningLogged = false;

function computeNextPacificMidnightMs(nowMs = Date.now()): number {
  // Firestore free-tier daily quota resets at midnight America/Los_Angeles (UTC-8 / UTC-7).
  // Use a conservative 15-minute minimum backoff and cap at next UTC-7/UTC-8 boundary (~24h max).
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(new Date(nowMs));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const hours = get('hour') % 24;
    const minutes = get('minute');
    const seconds = get('second');
    const secondsRemaining = (24 - hours) * 3600 - minutes * 60 - seconds + 120; // +2m buffer
    if (Number.isFinite(secondsRemaining) && secondsRemaining > 900) {
      return nowMs + Math.min(secondsRemaining * 1000, 24 * 3600 * 1000);
    }
  } catch {
    // Fallback if Intl timezone is unavailable
  }
  return nowMs + 60 * 60 * 1000;
}

function hydrateQuotaPauseFromStorage(): number {
  if (firestoreQuotaPauseUntilMs > 0) return firestoreQuotaPauseUntilMs;
  if (typeof window === 'undefined' || !window.localStorage) return 0;
  try {
    const raw = window.localStorage.getItem(FIRESTORE_QUOTA_PAUSE_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > Date.now()) {
      firestoreQuotaPauseUntilMs = parsed;
      return parsed;
    }
    window.localStorage.removeItem(FIRESTORE_QUOTA_PAUSE_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
  return 0;
}

export function getFirestoreQuotaPauseUntil(): number {
  const until = hydrateQuotaPauseFromStorage();
  if (until > 0 && Date.now() >= until) {
    clearFirestoreQuotaPause();
    return 0;
  }
  return until;
}

export function isFirestoreQuotaPaused(): boolean {
  return getFirestoreQuotaPauseUntil() > Date.now();
}

export function markFirestoreQuotaExceeded(error?: unknown): number {
  const until = computeNextPacificMidnightMs(Date.now());
  firestoreQuotaPauseUntilMs = until;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(FIRESTORE_QUOTA_PAUSE_STORAGE_KEY, String(until));
    } catch {
      // Ignore storage write errors
    }
  }
  if (!firestoreQuotaWarningLogged) {
    firestoreQuotaWarningLogged = true;
    const rawMsg = error instanceof Error ? error.message : String(error ?? '');
    console.warn(
      `[Firestore] Free-tier daily quota reached; background Firestore sync paused until ${new Date(
        until
      ).toISOString()}. Upgrade URL: ${FIRESTORE_QUOTA_UPGRADE_URL}`,
      rawMsg ? `(${rawMsg.slice(0, 160)})` : ''
    );
  }
  return until;
}

export function clearFirestoreQuotaPause(): void {
  firestoreQuotaPauseUntilMs = 0;
  firestoreQuotaWarningLogged = false;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(FIRESTORE_QUOTA_PAUSE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export function isFirestoreQuotaError(error: unknown): boolean {
  if (error instanceof FirestoreQuotaExceededError) return true;
  const msg = error instanceof Error ? error.message : String(error);
  return /quota exceeded|quota limit exceeded|resource-exhausted|resource_exhausted|free daily .* units per project/i.test(
    msg
  );
}

export function isFirestoreOfflineError(error: unknown): boolean {
  if (error instanceof FirestoreOfflineError) return true;
  const code = String((error as { code?: unknown })?.code ?? '').toLowerCase();
  if (code === 'unavailable' || code === 'failed-precondition') {
    const msg = error instanceof Error ? error.message : String(error);
    if (code === 'unavailable' || /offline|network|backend|reach cloud firestore/i.test(msg)) {
      return true;
    }
  }
  const msg = error instanceof Error ? error.message : String(error);
  return /the client is offline|client is offline|could not reach cloud firestore|backend didn't respond|network-request-failed|unavailable/i.test(
    msg
  );
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  if (isFirestoreQuotaError(error)) {
    markFirestoreQuotaExceeded(error);
    throw new FirestoreQuotaExceededError(
      operationType,
      path,
      'Kuota harian gratis Firestore tercapai (reset besok tengah malam waktu Pasifik). Penyimpanan lokal, SQLite, dan Google Drive tetap aktif.'
    );
  }
  if (isFirestoreOfflineError(error)) {
    throw new FirestoreOfflineError(
      operationType,
      path,
      error instanceof Error ? error.message : String(error)
    );
  }
  const user = firebaseAuth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isValidFirestoreId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function toSafeFirestoreId(rawId: string, prefix = 'doc'): string {
  const trimmed = String(rawId ?? '').trim();
  if (isValidFirestoreId(trimmed)) {
    return trimmed;
  }
  const cleanedBase = (trimmed || prefix).replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^_+|_+$/g, '') || prefix;
  let hash = 2166136261;
  for (let i = 0; i < trimmed.length; i++) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(16).padStart(8, '0');
  const maxBaseLen = Math.max(1, 128 - suffix.length - 1);
  return `${cleanedBase.slice(0, maxBaseLen)}_${suffix}`;
}

export function clipReqStr(val: unknown, maxLen: number, fallback = '-'): string {
  const s = typeof val === 'string' ? val.trim() : val !== null && val !== undefined ? String(val).trim() : '';
  const nonEmpty = s.length > 0 ? s : fallback;
  return nonEmpty.length > maxLen ? nonEmpty.slice(0, maxLen) : nonEmpty;
}

export function clipOptStr(val: unknown, maxLen: number): string | null {
  if (val === null || val === undefined) return null;
  const s = typeof val === 'string' ? val.trim() : String(val).trim();
  if (!s) return null;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export function finiteNum(val: unknown, fallback = 0): number {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') {
    return fallback;
  }
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Object.is(n, -0) ? 0 : n;
}

export function optNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') return null;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return null;
  return Object.is(n, -0) ? 0 : n;
}

function sanitizeFirestoreValue(value: unknown, insideArray: boolean, seen: WeakSet<object>): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0;
    return Object.is(value, -0) ? 0 : value;
  }
  if (typeof value === 'bigint') {
    const asNum = Number(value);
    return Number.isSafeInteger(asNum) ? asNum : value.toString();
  }
  if (typeof value === 'function' || typeof value === 'symbol') {
    return insideArray ? null : undefined;
  }
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.getTime() : null;
  }
  if (typeof value === 'object') {
    if (seen.has(value)) {
      return null;
    }
    seen.add(value);
    try {
      if (value instanceof Set) {
        const items = Array.from(value.values()).map((item) => sanitizeFirestoreValue(item, true, seen));
        return insideArray ? { items } : items;
      }
      if (value instanceof Map) {
        const obj: Record<string, unknown> = {};
        for (const [mk, mv] of value.entries()) {
          const key = String(mk);
          if (!key || /^__.*__$/.test(key)) continue;
          const cleaned = sanitizeFirestoreValue(mv, false, seen);
          if (cleaned !== undefined) obj[key] = cleaned;
        }
        return obj;
      }
      if (Array.isArray(value)) {
        const mapped = value.map((item) => sanitizeFirestoreValue(item, true, seen));
        // Firestore rejects nested arrays (array directly inside an array)
        return insideArray ? { items: mapped } : mapped;
      }
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (!k || /^__.*__$/.test(k)) continue;
        if (v !== undefined) {
          const cleaned = sanitizeFirestoreValue(v, false, seen);
          if (cleaned !== undefined) {
            out[k] = cleaned;
          }
        }
      }
      return out;
    } finally {
      seen.delete(value);
    }
  }
  return null;
}

export function stripUndefinedDeep<T>(value: T): T {
  const cleaned = sanitizeFirestoreValue(value, false, new WeakSet<object>());
  return (cleaned === undefined ? null : cleaned) as T;
}

export const MAX_FIRESTORE_PHOTO_CHARS = 850_000;
export const PHOTO_SHARD_CHAR_LIMIT = 700_000;
export const LEDGER_SHARD_CHAR_LIMIT = 650_000;
export const MAX_FIRESTORE_DOC_BYTES = 950_000;
export const MAX_BATCH_BYTES = 3_200_000;
export const MAX_HTTP_RESTORE_CHUNK_BYTES = 8_000_000;
const MAX_RECEIPT_IMAGE_CHARS = 350_000;
const PAGE_SIZE = 250;
const MAX_BATCH_OPS = 250;

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export function estimateUtf8Bytes(value: unknown): number {
  const json = JSON.stringify(value) ?? '';
  if (utf8Encoder) {
    return utf8Encoder.encode(json).byteLength;
  }
  let bytes = 0;
  for (let i = 0; i < json.length; i++) {
    const code = json.charCodeAt(i);
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code >= 0xd800 && code <= 0xdfff ? 2 : 3;
  }
  return bytes;
}

function scrubOversizedInlineMediaDeep(value: unknown, maxDataUrlChars: number): unknown {
  if (typeof value === 'string') {
    if (value.startsWith('data:image/') && value.length > maxDataUrlChars) {
      return null;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubOversizedInlineMediaDeep(item, maxDataUrlChars));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = scrubOversizedInlineMediaDeep(v, maxDataUrlChars);
    }
    return out;
  }
  return value;
}

const VALID_SERVICE_CODES = new Set<ServiceCode>(['REGLUE', 'DEEP_CLEAN', 'REPAINT', 'UNYELLOWING', 'SWAP_SOLE']);
const VALID_ROLES = new Set<AppRole>(['OWNER', 'ADMIN', 'QC_INSPECTOR', 'TECHNICIAN']);
const VALID_ORDER_STATUSES = new Set(['OPEN', 'IN_PROGRESS', 'COMPLETED', 'ARCHIVED']);
const VALID_PAYMENT_STATUSES = new Set(['UNPAID', 'DP', 'PARTIAL', 'PAID', 'REFUNDED', 'CANCELLED']);
const VALID_ORDER_SOURCES = new Set(['POS_COUNTER', 'WHATSAPP', 'B2B', 'RESELLER']);
const VALID_SHOE_STATUSES = new Set(['WAITING', 'IN_PROGRESS', 'PENDING_QC', 'REWORK', 'COMPLETED', 'ARCHIVED']);
const VALID_QUEUE_STATUSES = new Set<ShoeQueueStatus>(['ACTIVE', 'HOLD', 'BLOCKED', 'COMPLETED']);
const VALID_ASG_STATUSES = new Set([
  'LOCKED',
  'WAITING',
  'READY',
  'CLAIMED',
  'IN_PROGRESS',
  'PENDING_QC',
  'APPROVED',
  'REWORK',
  'ARCHIVED',
]);
const VALID_SEGMENTS = new Set(['NEW', 'REPEAT', 'VIP', 'B2B_PARTNER']);

function safeServiceCode(val: unknown): ServiceCode {
  return typeof val === 'string' && VALID_SERVICE_CODES.has(val as ServiceCode) ? (val as ServiceCode) : 'DEEP_CLEAN';
}

function safeRole(val: unknown): AppRole {
  return typeof val === 'string' && VALID_ROLES.has(val as AppRole) ? (val as AppRole) : 'TECHNICIAN';
}

function safeEmail(val: unknown, fallback = 'staff@reshoes.id'): string {
  const cleaned = typeof val === 'string' ? val.trim().toLowerCase() : '';
  if (cleaned.length >= 3 && cleaned.length <= 200 && /^[^@ ]+@[^@ ]+[.][^@ ]+$/.test(cleaned)) {
    return cleaned;
  }
  return fallback;
}

export type PinRecordEntry = { memberId: string; pinHash: string; updatedAt: number };

export interface WorkshopCloudMeta {
  exists: boolean;
  id: string;
  ownerUid: string;
  ownerEmail: string;
  shopName: string;
  schemaVersion: number;
  cloudRevision: number;
  ordersCount: number;
  shoesCount: number;
  assignmentsCount: number;
  customersCount: number;
  photosCount: number;
  lastSyncedByUid: string;
  lastSyncedByName: string;
  updatedAtMillis: number | null;
}

export type LedgerKind =
  | 'EARNING'
  | 'PAYROLL'
  | 'PAYROLL_PAYMENT'
  | 'ADJUSTMENT'
  | 'QC'
  | 'STAGE_HISTORY'
  | 'NOTIFICATION'
  | 'QUEUE_OVERRIDE'
  | 'PROD_AUDIT'
  | 'AUDIT'
  | 'OPEX'
  | 'OTHER_FIN'
  | 'FIN_SNAPSHOT'
  | 'HOLD_REQUEST'
  | 'REWORK'
  | 'INV_MOVEMENT'
  | 'PAIR_USAGE'
  | 'PAYMENT_TX'
  | 'ARCHIVE_BATCH'
  | 'WA_LOG'
  | 'GOOGLE_SYNC'
  | 'CASH_TX'
  | 'BUDGET'
  | 'BUDGET_REV'
  | 'MAT_CONSUMPTION'
  | 'SOP_EXEC'
  | 'DELIVERY_JOB'
  | 'LOYALTY_MEMBER'
  | 'LOYALTY_TX'
  | 'FEEDBACK'
  | 'REFERRAL'
  | 'ANOMALY_ALERT'
  | 'AI_ASSESSMENT'
  | 'MKT_JOB'
  | 'MKT_SOURCE'
  | 'MKT_REPORT'
  | 'MKT_INSIGHT'
  | 'MKT_REC'
  | 'MKT_CAMPAIGN'
  | 'MKT_EXPERIMENT'
  | 'MKT_LOG'
  | 'SOP_DOC'
  | 'ATT_RECORD'
  | 'ATT_LOC'
  | 'ATT_LEAVE'
  | 'ATT_CORR'
  | 'ATT_PENALTY'
  | 'ATT_PEN_PAY'
  | 'ATT_LOCK'
  | 'KD_TX'
  | 'KD_REQ'
  | 'KD_REC';

const NON_SENSITIVE_LEDGER_KINDS: LedgerKind[] = [
  'EARNING',
  'QC',
  'STAGE_HISTORY',
  'NOTIFICATION',
  'QUEUE_OVERRIDE',
  'PROD_AUDIT',
  'AUDIT',
  'HOLD_REQUEST',
  'REWORK',
  'INV_MOVEMENT',
  'PAIR_USAGE',
  'ARCHIVE_BATCH',
  'GOOGLE_SYNC',
  'SOP_DOC',
];

const ADMIN_READABLE_LEDGER_KINDS: LedgerKind[] = [
  ...NON_SENSITIVE_LEDGER_KINDS,
  'PAYROLL',
  'PAYROLL_PAYMENT',
  'ADJUSTMENT',
  'OPEX',
  'OTHER_FIN',
  'FIN_SNAPSHOT',
  'PAYMENT_TX',
  'WA_LOG',
  'ATT_RECORD',
  'ATT_LOC',
  'ATT_LEAVE',
  'ATT_CORR',
  'ATT_PENALTY',
  'ATT_PEN_PAY',
  'ATT_LOCK',
  'KD_TX',
  'KD_REQ',
  'KD_REC',
];

const OWNER_ONLY_BI_LEDGER_KINDS: LedgerKind[] = [
  'CASH_TX',
  'BUDGET',
  'BUDGET_REV',
  'MAT_CONSUMPTION',
  'SOP_EXEC',
  'DELIVERY_JOB',
  'LOYALTY_MEMBER',
  'LOYALTY_TX',
  'FEEDBACK',
  'REFERRAL',
  'ANOMALY_ALERT',
  'AI_ASSESSMENT',
  'MKT_JOB',
  'MKT_SOURCE',
  'MKT_REPORT',
  'MKT_INSIGHT',
  'MKT_REC',
  'MKT_CAMPAIGN',
  'MKT_EXPERIMENT',
  'MKT_LOG',
];

const TECH_ALLOWED_LEDGER_SET = new Set<LedgerKind>(NON_SENSITIVE_LEDGER_KINDS);
const OWNER_ONLY_LEDGER_SET = new Set<LedgerKind>(OWNER_ONLY_BI_LEDGER_KINDS);

export type ConfigDocKind =
  | 'settings'
  | 'ownerTarget'
  | 'printerSettings'
  | 'templates'
  | 'catalogItems'
  | 'inventoryItems'
  | 'technicians'
  | 'whatsappTemplates'
  | 'partners'
  | 'invites'
  | 'ownerPinRecords'
  | 'biConfig'
  | 'marketingConfig'
  | 'hrisConfig'
  | 'kasDapurConfig';

const ALL_CONFIG_KINDS: ConfigDocKind[] = [
  'settings',
  'ownerTarget',
  'printerSettings',
  'templates',
  'catalogItems',
  'inventoryItems',
  'technicians',
  'whatsappTemplates',
  'partners',
  'invites',
  'ownerPinRecords',
  'biConfig',
  'marketingConfig',
  'hrisConfig',
  'kasDapurConfig',
];

const ADMIN_READABLE_CONFIG_KINDS: ConfigDocKind[] = [
  'settings',
  'ownerTarget',
  'printerSettings',
  'templates',
  'catalogItems',
  'inventoryItems',
  'technicians',
  'whatsappTemplates',
  'partners',
  'invites',
  'hrisConfig',
  'kasDapurConfig',
];

const TECH_READABLE_CONFIG_KINDS: ConfigDocKind[] = [
  'settings',
  'ownerTarget',
  'printerSettings',
  'templates',
  'catalogItems',
  'inventoryItems',
  'technicians',
  'whatsappTemplates',
  'hrisConfig',
  'kasDapurConfig',
];

let connectionTestRunPromise: Promise<{ ok: boolean; offline: boolean; error?: string }> | null = null;

export async function testFirestoreConnection(): Promise<{ ok: boolean; offline: boolean; error?: string }> {
  if (isFirestoreQuotaPaused()) {
    return { ok: false, offline: false, error: 'QUOTA_EXCEEDED' };
  }
  if (connectionTestRunPromise) return connectionTestRunPromise;
  connectionTestRunPromise = (async () => {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      return { ok: true, offline: false };
    } catch (error) {
      if (isFirestoreQuotaError(error)) {
        markFirestoreQuotaExceeded(error);
        return { ok: false, offline: false, error: 'QUOTA_EXCEEDED' };
      }
      const msg = error instanceof Error ? error.message : String(error);
      if (isFirestoreOfflineError(error)) {
        console.warn('[Firestore] Client sedang offline atau backend belum merespons; penyimpanan lokal tetap aktif.');
        return { ok: false, offline: true, error: msg };
      }
      // Permission-denied when signed out is expected for protected test doc; network is reachable.
      return { ok: true, offline: false };
    }
  })();
  return connectionTestRunPromise;
}

if (typeof window !== 'undefined') {
  void testFirestoreConnection();
}

// =========================================================================
// MAPPERS: STRICTLY ALIGNED WITH firebase-blueprint.json & firestore.rules
// =========================================================================

export function buildMemberRecordFields(
  member: WorkshopMember,
  workshopId: string,
  creatorUid: string
): Record<string, unknown> {
  const safeId = toSafeFirestoreId(member.id, 'acc');
  return {
    id: safeId,
    workshopId,
    uid: clipReqStr(member.firebaseUid || member.uid || safeId, 128, safeId),
    email: safeEmail(member.email),
    displayName: clipReqStr(member.displayName, 160, 'User Workshop'),
    role: safeRole(member.role),
    slotCode: clipReqStr(member.slotCode, 40, 'SLOT'),
    linkedTechnicianId: clipOptStr(member.linkedTechnicianId, 128),
    hasPin: Boolean(member.hasPin),
    pinUpdatedAt: optNum(member.pinUpdatedAt),
    active: Boolean(member.active),
    recordCreatedAt: finiteNum(member.createdAt, Date.now()),
    recordUpdatedAt: finiteNum(member.updatedAt, Date.now()),
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

export function buildCustomerRecordFields(
  customer: Customer,
  workshopId: string,
  creatorUid: string
): Record<string, unknown> {
  const safeId = toSafeFirestoreId(customer.id, 'cust');
  const segment = VALID_SEGMENTS.has(customer.segment) ? customer.segment : 'NEW';
  return {
    id: safeId,
    workshopId,
    customerCode: clipReqStr(customer.customerCode || safeId, 80, safeId),
    name: clipReqStr(customer.name, 160, 'Pelanggan'),
    phone: clipOptStr(customer.phone, 60),
    address: clipOptStr(customer.address, 400),
    firstTxAt: optNum(customer.firstTxAt),
    lastTxAt: optNum(customer.lastTxAt),
    totalOrders: Math.max(0, finiteNum(customer.totalOrders, 0)),
    totalPairs: Math.max(0, finiteNum(customer.totalPairs, 0)),
    totalSpentRp: finiteNum(customer.totalSpentRp, 0),
    segment,
    notes: clipOptStr(customer.notes, 1000),
    recordCreatedAt: finiteNum(customer.createdAt, Date.now()),
    recordUpdatedAt: finiteNum(customer.updatedAt, Date.now()),
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

export function buildOrderRecordFields(
  order: Order,
  workshopId: string,
  creatorUid: string
): Record<string, unknown> {
  const safeId = toSafeFirestoreId(order.id, 'ord');
  const entityType = order.entityType === 'PARTNER' ? 'PARTNER' : 'CUSTOMER';
  const status = VALID_ORDER_STATUSES.has(order.status) ? order.status : 'OPEN';
  const paymentStatus = VALID_PAYMENT_STATUSES.has(order.paymentStatus) ? order.paymentStatus : 'UNPAID';
  const orderSource = VALID_ORDER_SOURCES.has(order.orderSource) ? order.orderSource : 'POS_COUNTER';
  return {
    id: safeId,
    workshopId,
    orderNumber: clipReqStr(order.orderNumber || safeId, 80, safeId),
    entityType,
    customerId: clipOptStr(order.customerId, 128),
    partnerId: clipOptStr(order.partnerId, 128),
    partnerName: clipOptStr(order.partnerName, 160),
    partnerOrderNumber: clipOptStr(order.partnerOrderNumber, 100),
    customerName: clipReqStr(order.customerName, 160, 'Pelanggan'),
    customerPhone: clipOptStr(order.customerPhone, 60),
    notes: clipOptStr(order.notes, 1500),
    status,
    totalShoes: Math.max(0, finiteNum(order.totalShoes, 0)),
    archived: Boolean(order.archived),
    archiveBatchId: clipOptStr(order.archiveBatchId, 128),
    deadlineMillis: finiteNum(order.deadlineMillis, Date.now() + 86_400_000),
    recordCreatedAt: finiteNum(order.createdAt, Date.now()),
    recordUpdatedAt: finiteNum(order.updatedAt, Date.now()),
    posSubtotalRp: finiteNum(order.posSubtotalRp, 0),
    expressFeeRp: finiteNum(order.expressFeeRp, 0),
    deliveryFeeRp: finiteNum(order.deliveryFeeRp, 0),
    discountRp: finiteNum(order.discountRp, 0),
    otherDirectCostRp: finiteNum(order.otherDirectCostRp, 0),
    totalBillRp: finiteNum(order.totalBillRp, 0),
    downPaymentRp: finiteNum(order.downPaymentRp, 0),
    amountPaidRp: finiteNum(order.amountPaidRp, 0),
    paymentStatus,
    paymentMethod: clipOptStr(order.paymentMethod, 80),
    orderSource,
    recognizedAtMillis: optNum(order.recognizedAtMillis),
    ...(order.pricePending ? { pricePending: true } : { pricePending: false }),
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

export function buildShoeRecordFields(
  shoe: Shoe,
  workshopId: string,
  creatorUid: string
): Record<string, unknown> {
  const safeId = toSafeFirestoreId(shoe.id, 'shoe');
  const safeOrderId = toSafeFirestoreId(shoe.orderId, 'ord');
  const entityType = shoe.entityType === 'PARTNER' ? 'PARTNER' : 'CUSTOMER';
  const status = VALID_SHOE_STATUSES.has(shoe.status) ? shoe.status : 'WAITING';
  const queueStatus = VALID_QUEUE_STATUSES.has(shoe.queueStatus as ShoeQueueStatus) ? shoe.queueStatus! : 'ACTIVE';
  const safeLines = Array.isArray(shoe.serviceLines)
    ? shoe.serviceLines
        .slice(0, 20)
        .filter((l) => Boolean(l) && typeof l === 'object' && !Array.isArray(l))
        .map((l) => stripUndefinedDeep(l))
    : [];

  return {
    id: safeId,
    workshopId,
    orderId: safeOrderId,
    orderNumber: clipReqStr(shoe.orderNumber || safeOrderId, 80, safeOrderId),
    shoeCode: clipReqStr(shoe.shoeCode || safeId, 80, safeId),
    queueCode: clipOptStr(shoe.queueCode, 80),
    entityType,
    customerId: clipOptStr(shoe.customerId, 128),
    partnerId: clipOptStr(shoe.partnerId, 128),
    partnerName: clipOptStr(shoe.partnerName, 160),
    customerName: clipReqStr(shoe.customerName, 160, 'Pelanggan'),
    brand: clipReqStr(shoe.brand, 120, 'Sepatu'),
    model: clipOptStr(shoe.model, 120),
    color: clipOptStr(shoe.color, 80),
    material: clipOptStr(shoe.material, 100),
    serviceCode: safeServiceCode(shoe.serviceCode),
    serviceName: clipReqStr(shoe.serviceName, 120, 'Layanan'),
    serviceLines: safeLines,
    templateId: clipReqStr(shoe.templateId, 128, 'tpl_deep_clean'),
    templateVersion: finiteNum(shoe.templateVersion, 1),
    initialConditionNotes: clipOptStr(shoe.initialConditionNotes, 1500),
    qrPayload: clipOptStr(shoe.qrPayload, 400),
    status,
    currentStageIndex: Math.max(0, finiteNum(shoe.currentStageIndex, 0)),
    totalStages: Math.max(1, finiteNum(shoe.totalStages, 1)),
    archived: Boolean(shoe.archived),
    archiveBatchId: clipOptStr(shoe.archiveBatchId, 128),
    deadlineMillis: finiteNum(shoe.deadlineMillis, Date.now() + 86_400_000),
    recordCreatedAt: finiteNum(shoe.createdAt, Date.now()),
    recordUpdatedAt: finiteNum(shoe.updatedAt, Date.now()),
    serviceCatalogCode: clipOptStr(shoe.serviceCatalogCode, 120),
    financialCategory: clipOptStr(shoe.financialCategory, 80),
    posPriceRp: finiteNum(shoe.posPriceRp, 0),
    directMaterialCostRp: finiteNum(shoe.directMaterialCostRp, 0),
    otherDirectCostRp: finiteNum(shoe.otherDirectCostRp, 0),
    recognizedRevenueAtMillis: optNum(shoe.recognizedRevenueAtMillis),
    globalQueueSeq: optNum(shoe.globalQueueSeq),
    queueStatus,
    holdReason: clipOptStr(shoe.holdReason, 500),
    heldById: clipOptStr(shoe.heldById, 128),
    heldAtMillis: optNum(shoe.heldAtMillis),
    stageTransitionFlag: Boolean(shoe.stageTransitionFlag),
    lastStageTransitionAtMillis: optNum(shoe.lastStageTransitionAtMillis),
    isExpressPriority: Boolean(shoe.isExpressPriority),
    priorityReason: clipOptStr(shoe.priorityReason, 300),
    ...(shoe.pricePending ? { pricePending: true } : { pricePending: false }),
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

export function buildAssignmentRecordFields(
  asg: WorkAssignment,
  workshopId: string,
  creatorUid: string
): Record<string, unknown> {
  const safeId = toSafeFirestoreId(asg.id, 'asg');
  const safeOrderId = toSafeFirestoreId(asg.orderId, 'ord');
  const safeShoeId = toSafeFirestoreId(asg.shoeId, 'shoe');
  const rawStatus = String(asg.status ?? 'READY');
  const status = VALID_ASG_STATUSES.has(rawStatus) ? rawStatus : rawStatus === 'AVAILABLE' ? 'READY' : 'WAITING';

  return {
    id: safeId,
    workshopId,
    orderId: safeOrderId,
    orderNumber: clipReqStr(asg.orderNumber || safeOrderId, 80, safeOrderId),
    shoeId: safeShoeId,
    shoeCode: clipReqStr(asg.shoeCode || safeShoeId, 80, safeShoeId),
    shoeSummary: clipOptStr(asg.shoeSummary, 240),
    serviceCode: safeServiceCode(asg.serviceCode),
    serviceName: clipReqStr(asg.serviceName, 120, 'Layanan'),
    stageCode: clipReqStr(asg.stageCode, 80, 'STAGE'),
    stageName: clipReqStr(asg.stageName, 120, 'Tahap'),
    stageOrder: finiteNum(asg.stageOrder, 0),
    requiredSkill: safeServiceCode(asg.requiredSkill),
    estimatedMinutes: finiteNum(asg.estimatedMinutes, 30),
    wageSnapshotRp: finiteNum(asg.wageSnapshotRp, 0),
    requireQc: Boolean(asg.requireQc),
    requirePhotoBefore: Boolean(asg.requirePhotoBefore),
    requirePhotoProcess: Boolean(asg.requirePhotoProcess),
    requirePhotoAfter: Boolean(asg.requirePhotoAfter),
    status,
    technicianId: clipOptStr(asg.technicianId, 128),
    technicianName: clipOptStr(asg.technicianName, 160),
    assignedToAccountId: clipOptStr(asg.assignedToAccountId, 128),
    workNotes: clipOptStr(asg.workNotes, 1500),
    qcRejectionReason: clipOptStr(asg.qcRejectionReason, 1000),
    reworkCount: Math.max(0, finiteNum(asg.reworkCount, 0)),
    photoCount: Math.max(0, finiteNum(asg.photoCount, 0)),
    archived: Boolean(asg.archived),
    archiveBatchId: clipOptStr(asg.archiveBatchId, 128),
    deadlineMillis: finiteNum(asg.deadlineMillis, Date.now() + 86_400_000),
    queueNumber: optNum(asg.queueNumber),
    stageQueueKey: clipOptStr(asg.stageQueueKey, 120),
    claimedAtMillis: optNum(asg.claimedAtMillis),
    startedAtMillis: optNum(asg.startedAtMillis),
    completedAtMillis: optNum(asg.completedAtMillis),
    approvedAtMillis: optNum(asg.approvedAtMillis),
    recordCreatedAt: finiteNum(asg.createdAt, Date.now()),
    recordUpdatedAt: finiteNum(asg.updatedAt, Date.now()),
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

function isCloudRenderablePhotoUrl(url: string): boolean {
  const trimmed = url.trim();
  return trimmed.startsWith('data:image/') || /^https:\/\//i.test(trimmed);
}

function appendOptionalPhotoStorageMetadata(
  record: Record<string, unknown>,
  item: WorkPhoto | OrderPhoto
): Record<string, unknown> {
  if (item.photoId) record.photoId = clipOptStr(item.photoId, 128);
  if (item.storageProvider) record.storageProvider = item.storageProvider;
  if (item.storageBucket) record.storageBucket = clipOptStr(item.storageBucket, 200);
  if (item.thumbnailPath) record.thumbnailPath = clipOptStr(item.thumbnailPath, 500);
  if (item.mediumPath) record.mediumPath = clipOptStr(item.mediumPath, 500);
  if (item.originalPath) record.originalPath = clipOptStr(item.originalPath, 500);
  if (item.thumbnailUrl && /^https:\/\//i.test(item.thumbnailUrl)) {
    record.thumbnailUrl = clipOptStr(item.thumbnailUrl, 2048);
  }
  if (item.mediumUrl && /^https:\/\//i.test(item.mediumUrl)) {
    record.mediumUrl = clipOptStr(item.mediumUrl, 2048);
  }
  if (item.originalUrl && /^https:\/\//i.test(item.originalUrl)) {
    record.originalUrl = clipOptStr(item.originalUrl, 2048);
  }
  if (item.checksumSha256) record.checksumSha256 = clipOptStr(item.checksumSha256, 128);
  if (item.mimeType) record.mimeType = clipOptStr(item.mimeType, 80);
  if (typeof item.imageWidth === 'number' && Number.isFinite(item.imageWidth)) {
    record.imageWidth = Math.max(0, Math.round(item.imageWidth));
  }
  if (typeof item.imageHeight === 'number' && Number.isFinite(item.imageHeight)) {
    record.imageHeight = Math.max(0, Math.round(item.imageHeight));
  }
  if (item.sourcePlatform) record.sourcePlatform = item.sourcePlatform;
  if (typeof item.verifiedAt === 'number' && Number.isFinite(item.verifiedAt)) {
    record.verifiedAt = Math.round(item.verifiedAt);
  }
  return record;
}

export function buildPhotoRecordFields(
  photo: { kind: 'WORK'; item: WorkPhoto } | { kind: 'ORDER'; item: OrderPhoto },
  workshopId: string,
  creatorUid: string
): Record<string, unknown> | null {
  const preferredHttpsUrl = [
    photo.item.mediumUrl,
    photo.item.originalUrl,
    photo.item.thumbnailUrl,
    photo.item.imageDataUrl,
  ].find((u) => typeof u === 'string' && /^https:\/\//i.test(u.trim()));
  const dataUrl = preferredHttpsUrl ? preferredHttpsUrl.trim() : String(photo.item.imageDataUrl ?? '');
  if (!dataUrl || !isCloudRenderablePhotoUrl(dataUrl) || dataUrl.length > MAX_FIRESTORE_PHOTO_CHARS) {
    return null;
  }
  if (photo.kind === 'WORK') {
    const wp = photo.item;
    const safeId = toSafeFirestoreId(`wp_${wp.id}`, 'wp');
    const record: Record<string, unknown> = appendOptionalPhotoStorageMetadata(
      {
        id: safeId,
        workshopId,
        kind: 'WORK',
        assignmentId: clipOptStr(wp.assignmentId, 128),
        orderId: null,
        shoeId: clipOptStr(wp.shoeId, 128),
        shoeCode: clipOptStr(wp.shoeCode, 80),
        photoType: clipOptStr(wp.photoType, 40),
        docType: null,
        isPrimary: false,
        imageDataUrl: dataUrl,
        caption: clipOptStr(wp.caption, 500),
        uploadedById: clipReqStr(wp.uploadedById, 128, 'system'),
        uploadedByName: clipReqStr(wp.uploadedByName, 160, 'Teknisi'),
        fileSizeBytes: Math.max(0, finiteNum(wp.fileSizeBytes, dataUrl.length)),
        recordCreatedAt: finiteNum(wp.createdAt, 0),
        createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
      },
      wp
    );
    return estimateUtf8Bytes(record) <= MAX_FIRESTORE_DOC_BYTES ? record : null;
  }
  const op = photo.item;
  const safeId = toSafeFirestoreId(`op_${op.id}`, 'op');
  const record: Record<string, unknown> = appendOptionalPhotoStorageMetadata(
    {
      id: safeId,
      workshopId,
      kind: 'ORDER',
      assignmentId: null,
      orderId: clipOptStr(op.orderId, 128),
      shoeId: clipOptStr(op.shoeId, 128),
      shoeCode: null,
      photoType: null,
      docType: clipOptStr(op.docType, 40),
      isPrimary: Boolean(op.isPrimary),
      imageDataUrl: dataUrl,
      caption: clipOptStr(op.caption, 500),
      uploadedById: clipReqStr(op.uploadedById, 128, 'system'),
      uploadedByName: clipReqStr(op.uploadedByName, 160, 'Admin'),
      fileSizeBytes: Math.max(0, finiteNum(op.fileSizeBytes, dataUrl.length)),
      recordCreatedAt: finiteNum(op.createdAt, 0),
      createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
    },
    op
  );
  return estimateUtf8Bytes(record) <= MAX_FIRESTORE_DOC_BYTES ? record : null;
}

/**
 * Splits any WORK or ORDER photo (even multi-MB high-res photos > 850 KB) into 1..N
 * valid PhotoRecord documents that each strictly satisfy firestore.rules (<= 850,000 chars, <= 950 KB).
 * Uses the unused type field (`docType` for WORK, `photoType` for ORDER) to store `SHARD:i:N`.
 */
export function buildPhotoRecordShards(
  photo: { kind: 'WORK'; item: WorkPhoto } | { kind: 'ORDER'; item: OrderPhoto },
  workshopId: string,
  creatorUid: string
): Array<Record<string, unknown>> {
  const dataUrl = String(photo.item.imageDataUrl ?? '');
  if (!dataUrl || !isCloudRenderablePhotoUrl(dataUrl)) {
    return [];
  }

  if (dataUrl.length <= PHOTO_SHARD_CHAR_LIMIT) {
    const single = buildPhotoRecordFields(photo, workshopId, creatorUid);
    if (single) {
      return [single];
    }
  }

  const totalShards = Math.ceil(dataUrl.length / PHOTO_SHARD_CHAR_LIMIT);
  const safeCreatorUid = toSafeFirestoreId(creatorUid, 'uid');
  const shards: Array<Record<string, unknown>> = [];

  if (photo.kind === 'WORK') {
    const wp = photo.item;
    const baseSafeId = toSafeFirestoreId(`wp_${wp.id}`, 'wp').slice(0, 114);
    const totalBytes = Math.max(0, finiteNum(wp.fileSizeBytes, dataUrl.length));
    for (let i = 0; i < totalShards; i++) {
      const slice = dataUrl.slice(i * PHOTO_SHARD_CHAR_LIMIT, (i + 1) * PHOTO_SHARD_CHAR_LIMIT);
      const shardId = i === 0 ? baseSafeId : `${baseSafeId}__s${i}`;
      shards.push({
        id: shardId,
        workshopId,
        kind: 'WORK',
        assignmentId: clipOptStr(wp.assignmentId, 128),
        orderId: null,
        shoeId: clipOptStr(wp.shoeId, 128),
        shoeCode: clipOptStr(wp.shoeCode, 80),
        photoType: clipOptStr(wp.photoType, 40),
        docType: `SHARD:${i}:${totalShards}`,
        isPrimary: false,
        imageDataUrl: slice,
        caption: clipOptStr(wp.caption, 500),
        uploadedById: clipReqStr(wp.uploadedById, 128, 'system'),
        uploadedByName: clipReqStr(wp.uploadedByName, 160, 'Teknisi'),
        fileSizeBytes: i === 0 ? totalBytes : slice.length,
        recordCreatedAt: finiteNum(wp.createdAt, 0),
        createdByUid: safeCreatorUid,
      });
    }
    return shards;
  }

  const op = photo.item;
  const baseSafeId = toSafeFirestoreId(`op_${op.id}`, 'op').slice(0, 114);
  const totalBytes = Math.max(0, finiteNum(op.fileSizeBytes, dataUrl.length));
  for (let i = 0; i < totalShards; i++) {
    const slice = dataUrl.slice(i * PHOTO_SHARD_CHAR_LIMIT, (i + 1) * PHOTO_SHARD_CHAR_LIMIT);
    const shardId = i === 0 ? baseSafeId : `${baseSafeId}__s${i}`;
    shards.push({
      id: shardId,
      workshopId,
      kind: 'ORDER',
      assignmentId: null,
      orderId: clipOptStr(op.orderId, 128),
      shoeId: clipOptStr(op.shoeId, 128),
      shoeCode: null,
      photoType: `SHARD:${i}:${totalShards}`,
      docType: clipOptStr(op.docType, 40),
      isPrimary: Boolean(op.isPrimary),
      imageDataUrl: slice,
      caption: clipOptStr(op.caption, 500),
      uploadedById: clipReqStr(op.uploadedById, 128, 'system'),
      uploadedByName: clipReqStr(op.uploadedByName, 160, 'Admin'),
      fileSizeBytes: i === 0 ? totalBytes : slice.length,
      recordCreatedAt: finiteNum(op.createdAt, 0),
      createdByUid: safeCreatorUid,
    });
  }
  return shards;
}

/**
 * Reassembles sharded WORK and ORDER photo documents loaded from Firestore back into
 * complete WorkPhoto[] and OrderPhoto[] objects without any truncation or data loss.
 */
export function reassemblePhotoShards(rawPhotoDocs: Array<Record<string, unknown>>): {
  workPhotos: WorkPhoto[];
  orderPhotos: OrderPhoto[];
} {
  const workPhotos: WorkPhoto[] = [];
  const orderPhotos: OrderPhoto[] = [];

  interface ShardBucket {
    kind: 'WORK' | 'ORDER';
    baseId: string;
    totalShards: number;
    parts: Map<number, Record<string, unknown>>;
  }

  const shardBuckets = new Map<string, ShardBucket>();

  const parseShardTag = (val: unknown): { index: number; total: number } | null => {
    if (typeof val !== 'string' || !val.startsWith('SHARD:')) return null;
    const parts = val.split(':');
    if (parts.length !== 3) return null;
    const index = Number.parseInt(parts[1], 10);
    const total = Number.parseInt(parts[2], 10);
    if (!Number.isFinite(index) || !Number.isFinite(total) || index < 0 || total < 1) return null;
    return { index, total };
  };

  const deriveServerMediaUrls = (
    url: string
  ): {
    photoId?: string;
    thumbnailUrl?: string;
    mediumUrl?: string;
    originalUrl?: string;
  } => {
    const match = url.match(/\/api\/media\/([^/?#]+)/i);
    if (!match?.[1]) return {};
    const pid = decodeURIComponent(match[1]);
    return {
      photoId: pid,
      thumbnailUrl: `/api/media/${encodeURIComponent(pid)}/thumbnail`,
      mediumUrl: `/api/media/${encodeURIComponent(pid)}/medium`,
      originalUrl: `/api/media/${encodeURIComponent(pid)}/original`,
    };
  };

  for (const r of rawPhotoDocs) {
    const kind = r.kind === 'ORDER' ? 'ORDER' : 'WORK';
    const rawDocId = String(r.id ?? '');
    const shardMeta = kind === 'WORK' ? parseShardTag(r.docType) : parseShardTag(r.photoType);

    if (!shardMeta && !/__s\d+$/.test(rawDocId)) {
      const imageUrl = String(r.imageDataUrl ?? '');
      const derived = deriveServerMediaUrls(imageUrl);
      const storageMeta: Partial<WorkPhoto & OrderPhoto> = {
        ...(typeof r.photoId === 'string' && r.photoId ? { photoId: r.photoId } : {}),
        ...(typeof r.storageProvider === 'string' && r.storageProvider
          ? { storageProvider: r.storageProvider as WorkPhoto['storageProvider'] }
          : {}),
        ...(typeof r.storageBucket === 'string' && r.storageBucket ? { storageBucket: r.storageBucket } : {}),
        ...(typeof r.thumbnailPath === 'string' && r.thumbnailPath ? { thumbnailPath: r.thumbnailPath } : {}),
        ...(typeof r.mediumPath === 'string' && r.mediumPath ? { mediumPath: r.mediumPath } : {}),
        ...(typeof r.originalPath === 'string' && r.originalPath ? { originalPath: r.originalPath } : {}),
        ...(typeof r.thumbnailUrl === 'string' && r.thumbnailUrl ? { thumbnailUrl: r.thumbnailUrl } : {}),
        ...(typeof r.mediumUrl === 'string' && r.mediumUrl ? { mediumUrl: r.mediumUrl } : {}),
        ...(typeof r.originalUrl === 'string' && r.originalUrl ? { originalUrl: r.originalUrl } : {}),
        ...(typeof r.checksumSha256 === 'string' && r.checksumSha256 ? { checksumSha256: r.checksumSha256 } : {}),
        ...(typeof r.mimeType === 'string' && r.mimeType ? { mimeType: r.mimeType } : {}),
        ...(typeof r.imageWidth === 'number' && Number.isFinite(r.imageWidth) ? { imageWidth: r.imageWidth } : {}),
        ...(typeof r.imageHeight === 'number' && Number.isFinite(r.imageHeight) ? { imageHeight: r.imageHeight } : {}),
        ...(typeof r.sourcePlatform === 'string' && r.sourcePlatform
          ? { sourcePlatform: r.sourcePlatform as WorkPhoto['sourcePlatform'] }
          : {}),
        ...(typeof r.verifiedAt === 'number' && Number.isFinite(r.verifiedAt) ? { verifiedAt: r.verifiedAt } : {}),
      };
      if (kind === 'WORK') {
        workPhotos.push({
          id: rawDocId.replace(/^wp_/, ''),
          ...derived,
          ...storageMeta,
          assignmentId: String(r.assignmentId ?? ''),
          shoeId: (r.shoeId as string | null) ?? null,
          shoeCode: (r.shoeCode as string | null) ?? null,
          photoType: (r.photoType as WorkPhoto['photoType']) ?? 'PROCESS',
          imageDataUrl: (storageMeta.mediumUrl || storageMeta.originalUrl || imageUrl),
          caption: (r.caption as string | null) ?? null,
          uploadedById: String(r.uploadedById ?? ''),
          uploadedByName: String(r.uploadedByName ?? ''),
          fileSizeBytes: finiteNum(r.fileSizeBytes, 0),
          createdAt: finiteNum(r.recordCreatedAt, Date.now()),
        });
      } else {
        orderPhotos.push({
          id: rawDocId.replace(/^op_/, ''),
          ...derived,
          ...storageMeta,
          orderId: String(r.orderId ?? ''),
          shoeId: (r.shoeId as string | null) ?? null,
          docType: (r.docType as OrderPhoto['docType']) ?? 'INITIAL_CONDITION',
          imageDataUrl: (storageMeta.mediumUrl || storageMeta.originalUrl || imageUrl),
          isPrimary: Boolean(r.isPrimary),
          caption: (r.caption as string | null) ?? null,
          uploadedById: String(r.uploadedById ?? ''),
          uploadedByName: String(r.uploadedByName ?? ''),
          fileSizeBytes: finiteNum(r.fileSizeBytes, 0),
          createdAt: finiteNum(r.recordCreatedAt, Date.now()),
        });
      }
      continue;
    }

    const baseId = rawDocId.replace(/__s\d+$/, '');
    const suffixMatch = rawDocId.match(/__s(\d+)$/);
    const shardIndex = shardMeta ? shardMeta.index : suffixMatch ? Number.parseInt(suffixMatch[1], 10) : 0;
    const totalShards = shardMeta ? shardMeta.total : shardIndex + 1;
    const bucketKey = `${kind}:${baseId}`;
    let bucket = shardBuckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        kind,
        baseId,
        totalShards,
        parts: new Map<number, Record<string, unknown>>(),
      };
      shardBuckets.set(bucketKey, bucket);
    } else if (totalShards > bucket.totalShards) {
      bucket.totalShards = totalShards;
    }
    bucket.parts.set(shardIndex, r);
  }

  for (const bucket of shardBuckets.values()) {
    const orderedIndices = Array.from(bucket.parts.keys()).sort((a, b) => a - b);
    if (orderedIndices.length === 0) continue;
    // Strict integrity validation: reject incomplete/corrupted legacy shard sets
    if (bucket.parts.size < bucket.totalShards) continue;
    let contiguous = true;
    for (let i = 0; i < bucket.totalShards; i += 1) {
      const part = bucket.parts.get(i);
      if (!part || !String(part.imageDataUrl ?? '').length) {
        contiguous = false;
        break;
      }
    }
    if (!contiguous) continue;

    const head = bucket.parts.get(0)!;
    const fullDataUrl = Array.from({ length: bucket.totalShards }, (_, i) =>
      String(bucket.parts.get(i)?.imageDataUrl ?? '')
    ).join('');
    if (!fullDataUrl || !isCloudRenderablePhotoUrl(fullDataUrl)) continue;
    const derived = deriveServerMediaUrls(fullDataUrl);

    if (bucket.kind === 'WORK') {
      workPhotos.push({
        id: bucket.baseId.replace(/^wp_/, ''),
        ...derived,
        assignmentId: String(head.assignmentId ?? ''),
        shoeId: (head.shoeId as string | null) ?? null,
        shoeCode: (head.shoeCode as string | null) ?? null,
        photoType: (head.photoType as WorkPhoto['photoType']) ?? 'PROCESS',
        imageDataUrl: fullDataUrl,
        caption: (head.caption as string | null) ?? null,
        uploadedById: String(head.uploadedById ?? ''),
        uploadedByName: String(head.uploadedByName ?? ''),
        fileSizeBytes: Math.max(finiteNum(head.fileSizeBytes, 0), fullDataUrl.length),
        createdAt: finiteNum(head.recordCreatedAt, Date.now()),
      });
    } else {
      orderPhotos.push({
        id: bucket.baseId.replace(/^op_/, ''),
        ...derived,
        orderId: String(head.orderId ?? ''),
        shoeId: (head.shoeId as string | null) ?? null,
        docType: (head.docType as OrderPhoto['docType']) ?? 'INITIAL_CONDITION',
        imageDataUrl: fullDataUrl,
        isPrimary: Boolean(head.isPrimary),
        caption: (head.caption as string | null) ?? null,
        uploadedById: String(head.uploadedById ?? ''),
        uploadedByName: String(head.uploadedByName ?? ''),
        fileSizeBytes: Math.max(finiteNum(head.fileSizeBytes, 0), fullDataUrl.length),
        createdAt: finiteNum(head.recordCreatedAt, Date.now()),
      });
    }
  }

  return { workPhotos, orderPhotos };
}

export function buildConfigDocFields(
  docKind: ConfigDocKind,
  workshopId: string,
  creatorUid: string,
  value: { dataMap?: Record<string, unknown> | null; itemsList?: Array<Record<string, unknown>> }
): Record<string, unknown> {
  const safeList = (value.itemsList ?? [])
    .slice(0, 250)
    .filter((entry) => Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry))
    .map((entry) => scrubOversizedInlineMediaDeep(stripUndefinedDeep(entry), 64_000) as Record<string, unknown>);
  const rawMap =
    value.dataMap && typeof value.dataMap === 'object' && !Array.isArray(value.dataMap)
      ? (scrubOversizedInlineMediaDeep(stripUndefinedDeep(value.dataMap), 64_000) as Record<string, unknown>)
      : null;

  const docObj: Record<string, unknown> = {
    id: docKind,
    workshopId,
    docKind,
    dataMap: rawMap,
    itemsList: safeList,
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };

  while (safeList.length > 0 && estimateUtf8Bytes(docObj) > MAX_FIRESTORE_DOC_BYTES) {
    safeList.pop();
  }

  return docObj;
}

export function buildLedgerRecordFields(
  recordKind: LedgerKind,
  rawId: string,
  entityId: string,
  periodMonth: string | null,
  recordCreatedAt: number,
  rawPayload: Record<string, unknown>,
  workshopId: string,
  creatorUid: string
): Record<string, unknown> {
  const safeId = toSafeFirestoreId(`${recordKind.toLowerCase()}_${rawId}`, recordKind.toLowerCase());
  const cleaned = scrubOversizedInlineMediaDeep(
    stripUndefinedDeep({ ...(rawPayload && typeof rawPayload === 'object' ? rawPayload : {}) }),
    MAX_RECEIPT_IMAGE_CHARS
  ) as Record<string, unknown>;
  if (
    typeof cleaned.receiptImageDataUrl === 'string' &&
    cleaned.receiptImageDataUrl.length > MAX_RECEIPT_IMAGE_CHARS
  ) {
    cleaned.receiptImageDataUrl = null;
  }

  const record: Record<string, unknown> = {
    id: safeId,
    workshopId,
    recordKind,
    entityId: clipReqStr(entityId || rawId, 128, safeId),
    periodMonth: clipOptStr(periodMonth, 32),
    recordCreatedAt: finiteNum(recordCreatedAt, 0),
    payload: cleaned,
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };

  // Guarantee single-document payload never exceeds Firestore 1 MiB ceiling
  if (estimateUtf8Bytes(record) > MAX_FIRESTORE_DOC_BYTES) {
    const compacted: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(cleaned)) {
      if (typeof v === 'string' && v.startsWith('data:')) {
        compacted[k] = null;
      } else if (typeof v === 'string' && v.length > 16_000) {
        compacted[k] = v.slice(0, 16_000);
      } else if (Array.isArray(v) && v.length > 100) {
        compacted[k] = v.slice(0, 100);
      } else {
        compacted[k] = v;
      }
    }
    compacted._truncatedForFirestore = true;
    record.payload = compacted;

    if (estimateUtf8Bytes(record) > MAX_FIRESTORE_DOC_BYTES) {
      record.payload = {
        id: clipReqStr(cleaned.id ?? rawId, 128, safeId),
        _truncatedForFirestore: true,
      };
    }
  }

  return record;
}

/**
 * Splits any LedgerRecord (including records with multi-MB receipt images or large AI/BI payloads)
 * into 1..N valid LedgerRecord documents that each stay strictly below MAX_FIRESTORE_DOC_BYTES (950 KB).
 */
export function buildLedgerRecordShards(
  recordKind: LedgerKind,
  rawId: string,
  entityId: string,
  periodMonth: string | null,
  recordCreatedAt: number,
  rawPayload: Record<string, unknown>,
  workshopId: string,
  creatorUid: string
): Array<Record<string, unknown>> {
  const baseSafeId = toSafeFirestoreId(`${recordKind.toLowerCase()}_${rawId}`, recordKind.toLowerCase()).slice(0, 114);
  const safeEntityId = clipReqStr(entityId || rawId, 128, baseSafeId);
  const safePeriod = clipOptStr(periodMonth, 32);
  const safeCreatedAt = finiteNum(recordCreatedAt, 0);
  const safeCreatorUid = toSafeFirestoreId(creatorUid, 'uid');

  const cleaned = stripUndefinedDeep({
    ...(rawPayload && typeof rawPayload === 'object' ? rawPayload : {}),
  }) as Record<string, unknown>;

  const candidateRecord: Record<string, unknown> = {
    id: baseSafeId,
    workshopId,
    recordKind,
    entityId: safeEntityId,
    periodMonth: safePeriod,
    recordCreatedAt: safeCreatedAt,
    payload: cleaned,
    createdByUid: safeCreatorUid,
  };

  if (estimateUtf8Bytes(candidateRecord) <= MAX_FIRESTORE_DOC_BYTES) {
    return [candidateRecord];
  }

  const fullJson = JSON.stringify(cleaned) ?? '{}';
  const totalShards = Math.max(1, Math.ceil(fullJson.length / LEDGER_SHARD_CHAR_LIMIT));
  const shards: Array<Record<string, unknown>> = [];

  for (let i = 0; i < totalShards; i++) {
    const chunkStr = fullJson.slice(i * LEDGER_SHARD_CHAR_LIMIT, (i + 1) * LEDGER_SHARD_CHAR_LIMIT);
    const shardId = i === 0 ? baseSafeId : `${baseSafeId}__s${i}`;
    shards.push({
      id: shardId,
      workshopId,
      recordKind,
      entityId: safeEntityId,
      periodMonth: safePeriod,
      recordCreatedAt: safeCreatedAt,
      payload: {
        _reshoesShardV1: true,
        _parentDocId: baseSafeId,
        _shardIndex: i,
        _shardTotal: totalShards,
        _jsonChunk: chunkStr,
      },
      createdByUid: safeCreatorUid,
    });
  }

  return shards;
}

/**
 * Reassembles sharded LedgerRecord documents back into their original full payload objects
 * grouped by LedgerKind.
 */
export function reassembleLedgerShards(
  rawLedgerDocs: Array<{ id?: string; recordKind?: LedgerKind; payload?: Record<string, unknown> }>
): Map<LedgerKind, Array<Record<string, unknown>>> {
  const byKind = new Map<LedgerKind, Array<Record<string, unknown>>>();

  interface LedgerShardGroup {
    recordKind: LedgerKind;
    parentDocId: string;
    totalShards: number;
    chunks: Map<number, string>;
  }

  const shardGroups = new Map<string, LedgerShardGroup>();

  for (const r of rawLedgerDocs) {
    if (!r.recordKind || !r.payload || typeof r.payload !== 'object') continue;
    const p = r.payload;
    if (p._reshoesShardV1 === true && typeof p._jsonChunk === 'string') {
      const parentDocId = String(p._parentDocId || String(r.id ?? '').replace(/__s\d+$/, ''));
      const shardIndex = finiteNum(p._shardIndex, 0);
      const shardTotal = Math.max(1, finiteNum(p._shardTotal, 1));
      const key = `${r.recordKind}:${parentDocId}`;
      let group = shardGroups.get(key);
      if (!group) {
        group = {
          recordKind: r.recordKind,
          parentDocId,
          totalShards: shardTotal,
          chunks: new Map<number, string>(),
        };
        shardGroups.set(key, group);
      } else if (shardTotal > group.totalShards) {
        group.totalShards = shardTotal;
      }
      group.chunks.set(shardIndex, p._jsonChunk);
      continue;
    }

    const list = byKind.get(r.recordKind) ?? [];
    list.push(p);
    byKind.set(r.recordKind, list);
  }

  for (const group of shardGroups.values()) {
    const indices = Array.from(group.chunks.keys()).sort((a, b) => a - b);
    if (indices.length === 0) continue;
    const joinedJson = indices.map((idx) => group.chunks.get(idx) ?? '').join('');
    try {
      const parsed = JSON.parse(joinedJson) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const list = byKind.get(group.recordKind) ?? [];
        list.push(parsed);
        byKind.set(group.recordKind, list);
      }
    } catch {
      // Ignore malformed/incomplete shard group
    }
  }

  return byKind;
}

// =========================================================================
// SESSION HYDRATION CACHE & PAGINATED HELPERS
// =========================================================================

const FIRESTORE_DIGEST_CACHE_STORAGE_KEY = 'reshoes_firestore_digest_cache_v1';
const ROLE_CACHE_TTL_MS = 10 * 60 * 1000;
const USERS_DIRECTORY_CACHE_TTL_MS = 10 * 60 * 1000;

const knownDocPaths = new Set<string>();
const knownArchivedPaths = new Set<string>();
const knownCloudMemberEmails = new Map<string, string>();
const syncedDigests = new Map<string, string>();
let hydratedSessionKey: string | null = null;
let cloudRevisionCounter = 0;

interface CachedRoleResolution {
  key: string;
  fetchedAt: number;
  result: {
    uid: string;
    email: string;
    isBootstrappedOwner: boolean;
    effectiveRole: AppRole | null;
    workshopExists: boolean;
  };
}
let cachedRoleResolution: CachedRoleResolution | null = null;
let cachedUsersByEmail: { fetchedAt: number; map: Map<string, string> } = {
  fetchedAt: 0,
  map: new Map<string, string>(),
};

interface PersistedDigestCacheShape {
  sessionKey: string;
  cloudRevision: number;
  savedAt: number;
  knownPaths: string[];
  archivedPaths: string[];
  memberEmails: Array<[string, string]>;
  digests: Array<[string, string]>;
}

function persistDigestCacheToStorage(): void {
  if (!hydratedSessionKey || typeof window === 'undefined' || !window.localStorage) return;
  if (knownDocPaths.size > 4000 || syncedDigests.size > 4000) return;
  try {
    const payload: PersistedDigestCacheShape = {
      sessionKey: hydratedSessionKey,
      cloudRevision: cloudRevisionCounter,
      savedAt: Date.now(),
      knownPaths: Array.from(knownDocPaths),
      archivedPaths: Array.from(knownArchivedPaths),
      memberEmails: Array.from(knownCloudMemberEmails.entries()),
      digests: Array.from(syncedDigests.entries()),
    };
    const serialized = JSON.stringify(payload);
    if (serialized.length <= 450_000) {
      window.localStorage.setItem(FIRESTORE_DIGEST_CACHE_STORAGE_KEY, serialized);
    }
  } catch {
    // Non-fatal: ignore localStorage quota errors
  }
}

function restoreDigestCacheFromStorage(expectedSessionKey: string): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    const raw = window.localStorage.getItem(FIRESTORE_DIGEST_CACHE_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<PersistedDigestCacheShape>;
    if (!parsed || parsed.sessionKey !== expectedSessionKey) return false;
    // Expire persistent cache after 24 hours so cross-device updates reconcile cleanly
    if (!parsed.savedAt || Date.now() - parsed.savedAt > 24 * 60 * 60 * 1000) return false;
    knownDocPaths.clear();
    knownArchivedPaths.clear();
    knownCloudMemberEmails.clear();
    syncedDigests.clear();
    for (const p of parsed.knownPaths ?? []) knownDocPaths.add(String(p));
    for (const p of parsed.archivedPaths ?? []) knownArchivedPaths.add(String(p));
    for (const [k, v] of parsed.memberEmails ?? []) knownCloudMemberEmails.set(String(k), String(v));
    for (const [k, v] of parsed.digests ?? []) syncedDigests.set(String(k), String(v));
    if (typeof parsed.cloudRevision === 'number' && parsed.cloudRevision > cloudRevisionCounter) {
      cloudRevisionCounter = parsed.cloudRevision;
    }
    hydratedSessionKey = expectedSessionKey;
    return true;
  } catch {
    return false;
  }
}

export function resetFirestoreSyncCache(): void {
  knownDocPaths.clear();
  knownArchivedPaths.clear();
  knownCloudMemberEmails.clear();
  syncedDigests.clear();
  hydratedSessionKey = null;
  cachedRoleResolution = null;
  cachedUsersByEmail = { fetchedAt: 0, map: new Map<string, string>() };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(FIRESTORE_DIGEST_CACHE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

function sortKeysCanonical(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sortKeysCanonical(item));
  }
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    sorted[key] = sortKeysCanonical((value as Record<string, unknown>)[key]);
  }
  return sorted;
}

export function stableDigest(value: unknown): string {
  const canonicalJson = JSON.stringify(sortKeysCanonical(value)) ?? '';
  let h1 = 0xdeadbeef ^ canonicalJson.length;
  let h2 = 0x41c6ce57 ^ canonicalJson.length;
  for (let i = 0; i < canonicalJson.length; i++) {
    const ch = canonicalJson.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${canonicalJson.length}:${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

export interface PendingWriteOp {
  kind: 'create' | 'update' | 'delete';
  path: string;
  fields?: Record<string, unknown>;
  updateFields?: Record<string, unknown>;
  digest?: string;
  archived?: boolean;
}

const OWNER_DELETABLE_SUBCOLLECTIONS = new Set([
  'staffAccess',
  'members',
  'customers',
  'orders',
  'shoes',
  'assignments',
  'photos',
  'configDocs',
  'ledgerRecords',
]);

function isOwnerDeletableWorkshopDocPath(docPath: string): boolean {
  const parts = docPath.split('/');
  return parts.length === 4 && parts[0] === 'workshops' && OWNER_DELETABLE_SUBCOLLECTIONS.has(parts[2]);
}

function isFirestoreTimestampValue(val: unknown): boolean {
  if (!val || typeof val !== 'object') return false;
  return (
    typeof (val as { toMillis?: unknown }).toMillis === 'function' ||
    (typeof (val as { seconds?: unknown }).seconds === 'number' &&
      typeof (val as { nanoseconds?: unknown }).nanoseconds === 'number')
  );
}

export function hasLegacySchemaDrift(
  existingData: Record<string, unknown> | undefined,
  expectedFields: Record<string, unknown>
): boolean {
  if (!existingData || typeof existingData !== 'object') return true;
  if (!isFirestoreTimestampValue(existingData.createdAt) || !isFirestoreTimestampValue(existingData.updatedAt)) {
    return true;
  }
  if (
    typeof existingData.createdByUid !== 'string' ||
    !isValidFirestoreId(existingData.createdByUid)
  ) {
    return true;
  }
  const allowedKeys = new Set([...Object.keys(expectedFields), 'createdAt', 'updatedAt']);
  for (const reqKey of Object.keys(expectedFields)) {
    if (!(reqKey in existingData)) {
      return true;
    }
  }
  for (const existingKey of Object.keys(existingData)) {
    if (!allowedKeys.has(existingKey)) {
      return true;
    }
  }
  if (
    'id' in expectedFields &&
    existingData.id !== expectedFields.id
  ) {
    return true;
  }
  if (
    'workshopId' in expectedFields &&
    existingData.workshopId !== expectedFields.workshopId
  ) {
    return true;
  }
  return false;
}

export function chunkWriteOpsByLimits(ops: PendingWriteOp[]): PendingWriteOp[][] {
  if (ops.length === 0) return [];
  // Deduplicate by document path (latest op wins) because Firestore forbids multiple writes to one doc in a batch
  const dedupedMap = new Map<string, PendingWriteOp>();
  for (const op of ops) {
    dedupedMap.set(op.path, op);
  }
  const deduped = Array.from(dedupedMap.values());

  const chunks: PendingWriteOp[][] = [];
  let current: PendingWriteOp[] = [];
  let currentBytes = 0;

  for (const op of deduped) {
    const payload =
      op.kind === 'create' ? op.fields : op.kind === 'update' ? op.updateFields : { path: op.path };
    const opBytes = estimateUtf8Bytes(payload) + 512;

    if (
      current.length > 0 &&
      (current.length >= MAX_BATCH_OPS || currentBytes + opBytes > MAX_BATCH_BYTES)
    ) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }

    current.push(op);
    currentBytes += opBytes;
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

function recordCommittedOpsInCache(ops: PendingWriteOp[]): void {
  for (const op of ops) {
    if (op.kind === 'delete') {
      knownDocPaths.delete(op.path);
      knownArchivedPaths.delete(op.path);
      syncedDigests.delete(op.path);
    } else {
      knownDocPaths.add(op.path);
      if (op.archived === true) {
        knownArchivedPaths.add(op.path);
      } else if (op.archived === false) {
        knownArchivedPaths.delete(op.path);
      }
      if (op.digest !== undefined) {
        syncedDigests.set(op.path, op.digest);
      }
    }
  }
}

async function tryRecoverSingleWriteOp(
  op: PendingWriteOp,
  canOwnerRepairLegacyDoc: boolean
): Promise<boolean> {
  if ((op.kind !== 'update' && op.kind !== 'create') || !op.fields) {
    return false;
  }
  const segments = op.path.split('/');
  if (segments.length < 2) return false;
  const ref = doc(db, segments[0], ...segments.slice(1));
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    await setDoc(ref, {
      ...op.fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    recordCommittedOpsInCache([{ ...op, kind: 'create' }]);
    return true;
  }

  const existingData = snap.data() as Record<string, unknown> | undefined;
  if (
    op.kind === 'create' &&
    op.updateFields &&
    existingData &&
    !hasLegacySchemaDrift(existingData, op.fields)
  ) {
    await updateDoc(ref, {
      ...op.updateFields,
      updatedAt: serverTimestamp(),
    });
    recordCommittedOpsInCache([{ ...op, kind: 'update' }]);
    return true;
  }

  if (canOwnerRepairLegacyDoc && isOwnerDeletableWorkshopDocPath(op.path)) {
    // Update/create already failed despite valid op.fields; replace drifted/corrupted doc atomically as Owner
    await deleteDoc(ref);
    await setDoc(ref, {
      ...op.fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    recordCommittedOpsInCache([{ ...op, kind: 'create' }]);
    return true;
  }

  return false;
}

async function commitChunkWithBisectAndRecovery(
  chunk: PendingWriteOp[],
  canOwnerRepairLegacyDoc: boolean
): Promise<void> {
  if (chunk.length === 0) return;
  const batch = writeBatch(db);
  for (const op of chunk) {
    const segments = op.path.split('/');
    const ref = doc(db, segments[0], ...segments.slice(1));
    if (op.kind === 'delete') {
      batch.delete(ref);
    } else if (op.kind === 'create') {
      batch.set(ref, {
        ...(op.fields ?? {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(ref, {
        ...(op.updateFields ?? {}),
        updatedAt: serverTimestamp(),
      });
    }
  }
  try {
    await batch.commit();
    recordCommittedOpsInCache(chunk);
  } catch (error) {
    if (isFirestoreQuotaError(error) || isFirestoreOfflineError(error)) {
      const samplePath = chunk[0]?.path ?? 'workshops';
      const opType =
        chunk[0]?.kind === 'delete'
          ? OperationType.DELETE
          : chunk[0]?.kind === 'create'
            ? OperationType.CREATE
            : OperationType.UPDATE;
      handleFirestoreError(error, opType, samplePath);
    }

    if (chunk.length > 1) {
      const mid = Math.floor(chunk.length / 2);
      await commitChunkWithBisectAndRecovery(chunk.slice(0, mid), canOwnerRepairLegacyDoc);
      await commitChunkWithBisectAndRecovery(chunk.slice(mid), canOwnerRepairLegacyDoc);
      return;
    }

    const singleOp = chunk[0];
    try {
      const recovered = await tryRecoverSingleWriteOp(singleOp, canOwnerRepairLegacyDoc);
      if (recovered) {
        return;
      }
    } catch (recoveryErr) {
      resetFirestoreSyncCache();
      handleFirestoreError(recoveryErr, OperationType.WRITE, singleOp.path);
    }

    resetFirestoreSyncCache();
    const opType =
      singleOp.kind === 'delete'
        ? OperationType.DELETE
        : singleOp.kind === 'create'
          ? OperationType.CREATE
          : OperationType.UPDATE;
    handleFirestoreError(error, opType, singleOp.path);
  }
}

async function commitWriteOps(
  ops: PendingWriteOp[],
  options?: { canOwnerRepairLegacyDoc?: boolean }
): Promise<void> {
  if (ops.length === 0) return;
  const canOwnerRepairLegacyDoc = Boolean(options?.canOwnerRepairLegacyDoc);
  const chunks = chunkWriteOpsByLimits(ops);
  for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
    await commitChunkWithBisectAndRecovery(chunks[chunkIdx], canOwnerRepairLegacyDoc);
    // Yield to browser event loop between large multi-MB batch commits to keep UI responsive
    if (chunkIdx + 1 < chunks.length) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }
  persistDigestCacheToStorage();
}

async function fetchPaginatedDocs(
  collectionPath: string,
  extraConstraints: QueryConstraint[] = []
): Promise<Array<QueryDocumentSnapshot<DocumentData>>> {
  const segments = collectionPath.split('/');
  const colRef = collection(db, segments[0], ...segments.slice(1));
  const collected: Array<QueryDocumentSnapshot<DocumentData>> = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

  while (true) {
    const constraints: QueryConstraint[] = [
      ...extraConstraints,
      ...(extraConstraints.length === 0 ? [orderBy(documentId())] : []),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(PAGE_SIZE),
    ];
    try {
      const snap = await getDocs(query(colRef, ...constraints));
      if (snap.empty) break;
      collected.push(...snap.docs);
      if (snap.docs.length < PAGE_SIZE) break;
      cursor = snap.docs[snap.docs.length - 1];
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionPath);
    }
  }
  return collected;
}

// =========================================================================
// PUBLIC API: META, SYNC & CLOUD RESTORE
// =========================================================================

export async function fetchWorkshopCloudMeta(
  workshopId = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): Promise<WorkshopCloudMeta> {
  const path = `workshops/${workshopId}`;
  if (isFirestoreQuotaPaused()) {
    throw new FirestoreQuotaExceededError(OperationType.GET, path);
  }
  try {
    const snap = await getDoc(doc(db, 'workshops', workshopId));
    if (!snap.exists()) {
      return {
        exists: false,
        id: workshopId,
        ownerUid: '',
        ownerEmail: WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL,
        shopName: 'ReShoes Banjarbaru',
        schemaVersion: 4,
        cloudRevision: 0,
        ordersCount: 0,
        shoesCount: 0,
        assignmentsCount: 0,
        customersCount: 0,
        photosCount: 0,
        lastSyncedByUid: '',
        lastSyncedByName: '',
        updatedAtMillis: null,
      };
    }
    const d = snap.data() as Record<string, unknown>;
    knownDocPaths.add(path);
    const updatedAt = d.updatedAt as { toMillis?: () => number } | undefined;
    const rev = finiteNum(d.cloudRevision, 0);
    if (rev > cloudRevisionCounter) {
      cloudRevisionCounter = rev;
    }
    return {
      exists: true,
      id: String(d.id || workshopId),
      ownerUid: String(d.ownerUid || ''),
      ownerEmail: String(d.ownerEmail || WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL),
      shopName: String(d.shopName || 'ReShoes Banjarbaru'),
      schemaVersion: finiteNum(d.schemaVersion, 4),
      cloudRevision: rev,
      ordersCount: finiteNum(d.ordersCount, 0),
      shoesCount: finiteNum(d.shoesCount, 0),
      assignmentsCount: finiteNum(d.assignmentsCount, 0),
      customersCount: finiteNum(d.customersCount, 0),
      photosCount: finiteNum(d.photosCount, 0),
      lastSyncedByUid: String(d.lastSyncedByUid || ''),
      lastSyncedByName: String(d.lastSyncedByName || ''),
      updatedAtMillis: typeof updatedAt?.toMillis === 'function' ? updatedAt.toMillis() : null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeWorkshopCloudMeta(
  onMetaChange: (meta: WorkshopCloudMeta) => void,
  onError?: (err: unknown) => void,
  workshopId = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): () => void {
  const user = firebaseAuth.currentUser;
  if (!user || !user.email || !user.emailVerified || isFirestoreQuotaPaused()) {
    return () => {};
  }
  const path = `workshops/${workshopId}`;
  const docRef = doc(db, 'workshops', workshopId);
  const unsubscribe = onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onMetaChange({
          exists: false,
          id: workshopId,
          ownerUid: '',
          ownerEmail: WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL,
          shopName: 'ReShoes Banjarbaru',
          schemaVersion: 4,
          cloudRevision: 0,
          ordersCount: 0,
          shoesCount: 0,
          assignmentsCount: 0,
          customersCount: 0,
          photosCount: 0,
          lastSyncedByUid: '',
          lastSyncedByName: '',
          updatedAtMillis: null,
        });
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      knownDocPaths.add(path);
      const updatedAt = d.updatedAt as { toMillis?: () => number } | undefined;
      const rev = finiteNum(d.cloudRevision, 0);
      const syncedByUid = String(d.lastSyncedByUid || '');
      if (rev > cloudRevisionCounter) {
        if (syncedByUid && syncedByUid !== (firebaseAuth.currentUser?.uid ?? '')) {
          hydratedSessionKey = null;
        }
        cloudRevisionCounter = rev;
      }
      onMetaChange({
        exists: true,
        id: String(d.id || workshopId),
        ownerUid: String(d.ownerUid || ''),
        ownerEmail: String(d.ownerEmail || WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL),
        shopName: String(d.shopName || 'ReShoes Banjarbaru'),
        schemaVersion: finiteNum(d.schemaVersion, 4),
        cloudRevision: rev,
        ordersCount: finiteNum(d.ordersCount, 0),
        shoesCount: finiteNum(d.shoesCount, 0),
        assignmentsCount: finiteNum(d.assignmentsCount, 0),
        customersCount: finiteNum(d.customersCount, 0),
        photosCount: finiteNum(d.photosCount, 0),
        lastSyncedByUid: syncedByUid,
        lastSyncedByName: String(d.lastSyncedByName || ''),
        updatedAtMillis: typeof updatedAt?.toMillis === 'function' ? updatedAt.toMillis() : null,
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      }
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );
  return unsubscribe;
}

async function resolveVerifiedRoleForCurrentUser(
  workshopId: string,
  forceRefresh = false
): Promise<{
  uid: string;
  email: string;
  isBootstrappedOwner: boolean;
  effectiveRole: AppRole | null;
  workshopExists: boolean;
}> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.email || !user.emailVerified) {
    return {
      uid: '',
      email: '',
      isBootstrappedOwner: false,
      effectiveRole: null,
      workshopExists: false,
    };
  }
  const email = user.email.trim().toLowerCase();
  const cacheKey = `${workshopId}:${user.uid}:${email}`;
  if (
    !forceRefresh &&
    cachedRoleResolution &&
    cachedRoleResolution.key === cacheKey &&
    cachedRoleResolution.result.effectiveRole !== null &&
    Date.now() - cachedRoleResolution.fetchedAt < ROLE_CACHE_TTL_MS
  ) {
    return cachedRoleResolution.result;
  }

  const isBootstrappedOwner = email === WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL.toLowerCase();
  const wsPath = `workshops/${workshopId}`;

  if (isFirestoreQuotaPaused()) {
    throw new FirestoreQuotaExceededError(OperationType.GET, wsPath);
  }

  // Fast path: only skip getDoc if this in-memory session already verified the workshop root
  if (!forceRefresh && isBootstrappedOwner && hydratedSessionKey && knownDocPaths.has(wsPath)) {
    const fastRes = {
      uid: user.uid,
      email,
      isBootstrappedOwner: true,
      effectiveRole: 'OWNER' as AppRole,
      workshopExists: true,
    };
    cachedRoleResolution = { key: cacheKey, fetchedAt: Date.now(), result: fastRes };
    return fastRes;
  }

  let wsExists = false;
  let wsOwnerUid = '';
  try {
    const wsSnap = await getDoc(doc(db, 'workshops', workshopId));
    wsExists = wsSnap.exists();
    if (wsExists) {
      knownDocPaths.add(wsPath);
      const d = wsSnap.data() as { ownerUid?: string; cloudRevision?: number };
      wsOwnerUid = String(d.ownerUid || '');
      if (typeof d.cloudRevision === 'number' && d.cloudRevision > cloudRevisionCounter) {
        cloudRevisionCounter = d.cloudRevision;
      }
    }
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      handleFirestoreError(error, OperationType.GET, wsPath);
    }
    // Non-staff user gets permission-denied on workshops/{workshopId}
    if (!isBootstrappedOwner) {
      // Check staffAccess first before failing
      wsExists = false;
    } else {
      handleFirestoreError(error, OperationType.GET, wsPath);
    }
  }

  if (isBootstrappedOwner || (wsExists && wsOwnerUid === user.uid)) {
    const ownerRes = {
      uid: user.uid,
      email,
      isBootstrappedOwner,
      effectiveRole: 'OWNER' as AppRole,
      workshopExists: wsExists,
    };
    if (wsExists) {
      cachedRoleResolution = { key: cacheKey, fetchedAt: Date.now(), result: ownerRes };
    }
    return ownerRes;
  }

  const grantPath = `workshops/${workshopId}/staffAccess/${user.uid}`;
  try {
    const grantSnap = await getDoc(doc(db, 'workshops', workshopId, 'staffAccess', user.uid));
    if (grantSnap.exists()) {
      knownDocPaths.add(grantPath);
      const gd = grantSnap.data() as { active?: boolean; role?: AppRole };
      if (gd.active) {
        const staffRes = {
          uid: user.uid,
          email,
          isBootstrappedOwner: false,
          effectiveRole: safeRole(gd.role),
          workshopExists: true,
        };
        cachedRoleResolution = { key: cacheKey, fetchedAt: Date.now(), result: staffRes };
        return staffRes;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, grantPath);
  }

  try {
    const memberQ = query(
      collection(db, 'workshops', workshopId, 'members'),
      where('email', '==', email),
      limit(1)
    );
    const memberSnap = await getDocs(memberQ);
    if (!memberSnap.empty) {
      const mDoc = memberSnap.docs[0];
      const md = mDoc.data() as { active?: boolean; role?: AppRole };
      if (md.active) {
        const memberRes = {
          uid: user.uid,
          email,
          isBootstrappedOwner: false,
          effectiveRole: safeRole(md.role),
          workshopExists: true,
        };
        cachedRoleResolution = { key: cacheKey, fetchedAt: Date.now(), result: memberRes };
        return memberRes;
      }
    }
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      handleFirestoreError(error, OperationType.LIST, `workshops/${workshopId}/members`);
    }
    // Non-fatal fallback if member query is unavailable
  }

  return {
    uid: user.uid,
    email,
    isBootstrappedOwner: false,
    effectiveRole: null,
    workshopExists: wsExists,
  };
}

export interface WorkshopCloudPreview {
  role: AppRole;
  shopName: string;
  ordersCount: number;
  shoesCount: number;
  cloudRevision: number;
  updatedAtMillis: number | null;
  members?: WorkshopMember[];
  invites?: WorkshopInvite[];
}

export async function fetchWorkshopCloudPreviewFromFirestore(
  workshopId = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): Promise<WorkshopCloudPreview | null> {
  const access = await resolveVerifiedRoleForCurrentUser(workshopId);
  if (!access.effectiveRole) {
    return null;
  }
  const role = access.effectiveRole;
  let meta: WorkshopCloudMeta;
  try {
    meta = await fetchWorkshopCloudMeta(workshopId);
  } catch {
    return null;
  }
  if (!meta.exists) {
    return null;
  }

  let members: WorkshopMember[] | undefined;
  let invites: WorkshopInvite[] | undefined;

  if (role === 'OWNER' || role === 'ADMIN' || role === 'QC_INSPECTOR') {
    try {
      const membersDocs = await fetchPaginatedDocs(`workshops/${workshopId}/members`);
      if (membersDocs.length > 0) {
        members = membersDocs.map((d) => {
          const r = d.data() as Record<string, unknown>;
          return {
            id: String(r.id),
            uid: String(r.id),
            firebaseUid: typeof r.uid === 'string' && r.uid !== r.id ? r.uid : null,
            email: String(r.email),
            displayName: String(r.displayName),
            role: safeRole(r.role),
            slotCode: String(r.slotCode),
            linkedTechnicianId: (r.linkedTechnicianId as string | null) ?? null,
            hasPin: Boolean(r.hasPin),
            pinUpdatedAt: optNum(r.pinUpdatedAt),
            active: Boolean(r.active),
            createdAt: finiteNum(r.recordCreatedAt, Date.now()),
            updatedAt: finiteNum(r.recordUpdatedAt, Date.now()),
          };
        });
      }
    } catch {
      // Optional preview enrichment
    }

    try {
      const invSnap = await getDoc(doc(db, 'workshops', workshopId, 'configDocs', 'invites'));
      if (invSnap.exists()) {
        const d = invSnap.data() as { itemsList?: unknown[] };
        if (Array.isArray(d.itemsList)) {
          invites = d.itemsList as WorkshopInvite[];
        }
      }
    } catch {
      // Optional preview enrichment
    }
  }

  return {
    role,
    shopName: meta.shopName,
    ordersCount: meta.ordersCount,
    shoesCount: meta.shoesCount,
    cloudRevision: meta.cloudRevision,
    updatedAtMillis: meta.updatedAtMillis,
    members,
    invites,
  };
}

async function ensureUserProfileDoc(
  uid: string,
  email: string,
  displayName: string,
  photoUrl: string | null,
  workshopId: string
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const safeFields = {
    uid: toSafeFirestoreId(uid, 'uid'),
    email: safeEmail(email),
    displayName: clipReqStr(displayName || email, 160, 'User ReShoes'),
    photoUrl: clipOptStr(photoUrl, 500),
    role: 'USER',
    workshopId,
  };
  const digest = stableDigest(safeFields);
  if (knownDocPaths.has(path) && syncedDigests.get(path) === digest) {
    return;
  }
  if (isFirestoreQuotaPaused()) {
    throw new FirestoreQuotaExceededError(OperationType.WRITE, path);
  }
  try {
    const existing = knownDocPaths.has(path) ? null : await getDoc(ref);
    if (existing && existing.exists()) {
      knownDocPaths.add(path);
    }
    if (!knownDocPaths.has(path)) {
      await setDoc(ref, {
        ...safeFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownDocPaths.add(path);
    } else {
      try {
        await updateDoc(ref, {
          email: safeFields.email,
          displayName: safeFields.displayName,
          photoUrl: safeFields.photoUrl,
          workshopId: safeFields.workshopId,
          updatedAt: serverTimestamp(),
        });
      } catch (updateErr) {
        if (isFirestoreQuotaError(updateErr) || isFirestoreOfflineError(updateErr)) {
          throw updateErr;
        }
        const checkSnap = await getDoc(ref);
        if (!checkSnap.exists()) {
          await setDoc(ref, {
            ...safeFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          knownDocPaths.add(path);
        } else {
          throw updateErr;
        }
      }
    }
    syncedDigests.set(path, digest);
    persistDigestCacheToStorage();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function computeHydratedUpdateDigest(
  subCollection: string,
  data: Record<string, unknown>,
  role: AppRole
): string {
  const pickKeys = (keys: string[]) => {
    const out: Record<string, unknown> = {};
    for (const k of keys) {
      out[k] = data[k] ?? null;
    }
    return stableDigest(out);
  };

  switch (subCollection) {
    case 'photos':
      return stableDigest({
        caption: data.caption ?? null,
        isPrimary: Boolean(data.isPrimary),
      });
    case 'members':
      return pickKeys([
        'uid',
        'email',
        'displayName',
        'role',
        'slotCode',
        'linkedTechnicianId',
        'hasPin',
        'pinUpdatedAt',
        'active',
        'recordUpdatedAt',
      ]);
    case 'customers':
      return pickKeys([
        'customerCode',
        'name',
        'phone',
        'address',
        'firstTxAt',
        'lastTxAt',
        'totalOrders',
        'totalPairs',
        'totalSpentRp',
        'segment',
        'notes',
        'recordUpdatedAt',
      ]);
    case 'orders':
      if (role === 'TECHNICIAN') {
        return pickKeys(['status', 'recordUpdatedAt']);
      }
      return pickKeys([
        'orderNumber',
        'entityType',
        'customerId',
        'partnerId',
        'partnerName',
        'partnerOrderNumber',
        'customerName',
        'customerPhone',
        'notes',
        'status',
        'totalShoes',
        'archived',
        'archiveBatchId',
        'deadlineMillis',
        'recordUpdatedAt',
        'posSubtotalRp',
        'expressFeeRp',
        'deliveryFeeRp',
        'discountRp',
        'otherDirectCostRp',
        'totalBillRp',
        'downPaymentRp',
        'amountPaidRp',
        'paymentStatus',
        'paymentMethod',
        'orderSource',
        'recognizedAtMillis',
        'pricePending',
      ]);
    case 'shoes':
      if (role === 'TECHNICIAN') {
        return pickKeys([
          'status',
          'currentStageIndex',
          'queueStatus',
          'stageTransitionFlag',
          'lastStageTransitionAtMillis',
          'recordUpdatedAt',
        ]);
      }
      return pickKeys([
        'orderId',
        'orderNumber',
        'shoeCode',
        'queueCode',
        'entityType',
        'customerId',
        'partnerId',
        'partnerName',
        'customerName',
        'brand',
        'model',
        'color',
        'material',
        'serviceCode',
        'serviceName',
        'serviceLines',
        'templateId',
        'templateVersion',
        'initialConditionNotes',
        'qrPayload',
        'status',
        'currentStageIndex',
        'totalStages',
        'archived',
        'archiveBatchId',
        'deadlineMillis',
        'recordUpdatedAt',
        'serviceCatalogCode',
        'financialCategory',
        'posPriceRp',
        'directMaterialCostRp',
        'otherDirectCostRp',
        'recognizedRevenueAtMillis',
        'globalQueueSeq',
        'queueStatus',
        'holdReason',
        'heldById',
        'heldAtMillis',
        'stageTransitionFlag',
        'lastStageTransitionAtMillis',
        'isExpressPriority',
        'priorityReason',
        'pricePending',
      ]);
    case 'assignments':
      if (role === 'TECHNICIAN') {
        return pickKeys([
          'status',
          'technicianId',
          'technicianName',
          'assignedToAccountId',
          'workNotes',
          'photoCount',
          'claimedAtMillis',
          'startedAtMillis',
          'completedAtMillis',
          'approvedAtMillis',
          'recordUpdatedAt',
        ]);
      }
      return pickKeys([
        'orderId',
        'orderNumber',
        'shoeId',
        'shoeCode',
        'shoeSummary',
        'serviceCode',
        'serviceName',
        'stageCode',
        'stageName',
        'stageOrder',
        'requiredSkill',
        'estimatedMinutes',
        'wageSnapshotRp',
        'requireQc',
        'requirePhotoBefore',
        'requirePhotoProcess',
        'requirePhotoAfter',
        'status',
        'technicianId',
        'technicianName',
        'assignedToAccountId',
        'workNotes',
        'qcRejectionReason',
        'reworkCount',
        'photoCount',
        'archived',
        'archiveBatchId',
        'deadlineMillis',
        'queueNumber',
        'stageQueueKey',
        'claimedAtMillis',
        'startedAtMillis',
        'completedAtMillis',
        'approvedAtMillis',
        'recordUpdatedAt',
      ]);
    case 'configDocs':
      return pickKeys(['dataMap', 'itemsList']);
    case 'ledgerRecords':
      return pickKeys(['periodMonth', 'recordCreatedAt', 'payload']);
    case 'staffAccess':
      return pickKeys(['memberId', 'email', 'role', 'active', 'grantedByUid']);
    default:
      break;
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (k === 'id' || k === 'workshopId' || k === 'createdByUid' || k === 'createdAt' || k === 'updatedAt') {
      continue;
    }
    out[k] = v;
  }
  return stableDigest(out);
}

function recordHydratedDoc(subCollection: string, path: string, data: Record<string, unknown>, role: AppRole): void {
  knownDocPaths.add(path);
  if (subCollection === 'members' && typeof data.email === 'string') {
    knownCloudMemberEmails.set(path, data.email.trim().toLowerCase());
  }
  if (data.status === 'ARCHIVED') {
    knownArchivedPaths.add(path);
  } else {
    knownArchivedPaths.delete(path);
  }
  syncedDigests.set(path, computeHydratedUpdateDigest(subCollection, data, role));
}

async function hydrateKnownDocsForRole(workshopId: string, role: AppRole): Promise<void> {
  const subCollections: string[] = ['orders', 'shoes', 'assignments', 'photos', 'ledgerRecords'];
  if (role === 'OWNER') {
    subCollections.push('staffAccess', 'members', 'customers', 'configDocs');
  } else if (role === 'ADMIN' || role === 'QC_INSPECTOR') {
    subCollections.push('members', 'customers');
  }

  for (const sub of subCollections) {
    const colPath = `workshops/${workshopId}/${sub}`;
    if (sub === 'ledgerRecords' && role !== 'OWNER') {
      const allowedKinds = role === 'TECHNICIAN' ? NON_SENSITIVE_LEDGER_KINDS : ADMIN_READABLE_LEDGER_KINDS;
      for (let i = 0; i < allowedKinds.length; i += 10) {
        const chunk = allowedKinds.slice(i, i + 10);
        const docs = await fetchPaginatedDocs(colPath, [where('recordKind', 'in', chunk)]);
        for (const d of docs) {
          recordHydratedDoc(sub, `${colPath}/${d.id}`, d.data(), role);
        }
      }
      continue;
    }
    const docs = await fetchPaginatedDocs(colPath);
    for (const d of docs) {
      recordHydratedDoc(sub, `${colPath}/${d.id}`, d.data(), role);
    }
  }

  if (role === 'ADMIN' || role === 'QC_INSPECTOR') {
    for (const docKind of ADMIN_READABLE_CONFIG_KINDS) {
      const p = `workshops/${workshopId}/configDocs/${docKind}`;
      try {
        const snap = await getDoc(doc(db, 'workshops', workshopId, 'configDocs', docKind));
        if (snap.exists()) {
          recordHydratedDoc('configDocs', p, snap.data(), role);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, p);
      }
    }
  }
}

export interface SyncToFirestoreParams {
  state: PersistedState;
  actorName: string;
  pinRecords?: PinRecordEntry[];
  forceFull?: boolean;
  allowEmpty?: boolean;
  workshopId?: string;
}

export interface SyncToFirestoreResult {
  synced: boolean;
  reason?: string;
  writtenCount: number;
  deletedCount: number;
  skippedOversizedPhotos: number;
  cloudRevision: number;
  ordersCount: number;
  shoesCount: number;
}

export async function syncWorkshopStateToFirestore(
  params: SyncToFirestoreParams
): Promise<SyncToFirestoreResult> {
  const workshopId = params.workshopId ?? WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID;
  const user = firebaseAuth.currentUser;
  if (!user || !user.email || !user.emailVerified) {
    return {
      synced: false,
      reason: 'AUTH_REQUIRED',
      writtenCount: 0,
      deletedCount: 0,
      skippedOversizedPhotos: 0,
      cloudRevision: cloudRevisionCounter,
      ordersCount: params.state.orders.length,
      shoesCount: params.state.shoes.length,
    };
  }

  const hasDurableState = hasDurableSnapshotData(
    params.state as unknown as Record<string, unknown>,
    params.pinRecords?.length ?? 0
  );
  if (!hasDurableState && !params.allowEmpty) {
    return {
      synced: false,
      reason: 'EMPTY_STATE_GUARD',
      writtenCount: 0,
      deletedCount: 0,
      skippedOversizedPhotos: 0,
      cloudRevision: cloudRevisionCounter,
      ordersCount: params.state.orders.length,
      shoesCount: params.state.shoes.length,
    };
  }

  if (isFirestoreQuotaPaused()) {
    if (!params.forceFull) {
      return {
        synced: false,
        reason: 'QUOTA_EXCEEDED',
        writtenCount: 0,
        deletedCount: 0,
        skippedOversizedPhotos: 0,
        cloudRevision: cloudRevisionCounter,
        ordersCount: params.state.orders.length,
        shoesCount: params.state.shoes.length,
      };
    }
    // Allow a single explicit manual retry probe; if Firestore is still over quota, handleFirestoreError re-arms the pause immediately.
    clearFirestoreQuotaPause();
  }

  // Restore lightweight persisted path/digest cache before checking role or user profile so reloads incur 0 unnecessary reads
  const emailLowerHint = user.email.trim().toLowerCase();
  const probableRoleHint: AppRole | null =
    emailLowerHint === WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL.toLowerCase()
      ? 'OWNER'
      : cachedRoleResolution?.result.effectiveRole ?? null;
  if (!hydratedSessionKey && probableRoleHint) {
    restoreDigestCacheFromStorage(`${workshopId}:${user.uid}:${probableRoleHint}`);
  }

  try {
    await ensureUserProfileDoc(
      user.uid,
      user.email,
      user.displayName || params.actorName || user.email,
      user.photoURL ?? null,
      workshopId
    );
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      return {
        synced: false,
        reason: 'OFFLINE',
        writtenCount: 0,
        deletedCount: 0,
        skippedOversizedPhotos: 0,
        cloudRevision: cloudRevisionCounter,
        ordersCount: params.state.orders.length,
        shoesCount: params.state.shoes.length,
      };
    }
    throw err;
  }

  let access: Awaited<ReturnType<typeof resolveVerifiedRoleForCurrentUser>>;
  try {
    access = await resolveVerifiedRoleForCurrentUser(workshopId, Boolean(params.forceFull));
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      return {
        synced: false,
        reason: 'OFFLINE',
        writtenCount: 0,
        deletedCount: 0,
        skippedOversizedPhotos: 0,
        cloudRevision: cloudRevisionCounter,
        ordersCount: params.state.orders.length,
        shoesCount: params.state.shoes.length,
      };
    }
    throw err;
  }
  if (!access.effectiveRole) {
    return {
      synced: false,
      reason: 'NO_STAFF_GRANT',
      writtenCount: 0,
      deletedCount: 0,
      skippedOversizedPhotos: 0,
      cloudRevision: cloudRevisionCounter,
      ordersCount: params.state.orders.length,
      shoesCount: params.state.shoes.length,
    };
  }

  const role = access.effectiveRole;
  const uid = access.uid;

  // Ensure /workshops/{workshopId} root doc exists first (only Bootstrapped Owner can create it)
  const wsPath = `workshops/${workshopId}`;
  const wsRef = doc(db, 'workshops', workshopId);
  if (!access.workshopExists) {
    if (!access.isBootstrappedOwner) {
      return {
        synced: false,
        reason: 'WORKSHOP_NOT_INITIALIZED',
        writtenCount: 0,
        deletedCount: 0,
        skippedOversizedPhotos: 0,
        cloudRevision: cloudRevisionCounter,
        ordersCount: params.state.orders.length,
        shoesCount: params.state.shoes.length,
      };
    }
    try {
      cloudRevisionCounter = Math.max(cloudRevisionCounter + 1, 1);
      await setDoc(wsRef, {
        id: workshopId,
        ownerUid: toSafeFirestoreId(uid, 'uid'),
        ownerEmail: safeEmail(access.email),
        shopName: clipReqStr(params.state.settings.shopName, 160, 'ReShoes Banjarbaru'),
        schemaVersion: 4,
        cloudRevision: cloudRevisionCounter,
        ordersCount: params.state.orders.length,
        shoesCount: params.state.shoes.length,
        assignmentsCount: params.state.assignments.length,
        customersCount: params.state.customers.length,
        photosCount: params.state.workPhotos.length + params.state.orderPhotos.length,
        lastSyncedByUid: toSafeFirestoreId(uid, 'uid'),
        lastSyncedByName: clipReqStr(params.actorName, 160, 'Owner ReShoes'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownDocPaths.add(wsPath);
      cachedRoleResolution = {
        key: `${workshopId}:${uid}:${access.email}`,
        fetchedAt: Date.now(),
        result: { ...access, workshopExists: true },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, wsPath);
    }
  }

  const sessionKey = `${workshopId}:${uid}:${role}`;
  if (hydratedSessionKey !== sessionKey) {
    const restoredFromLocal = !params.forceFull && restoreDigestCacheFromStorage(sessionKey);
    if (!restoredFromLocal) {
      await hydrateKnownDocsForRole(workshopId, role);
      hydratedSessionKey = sessionKey;
      persistDigestCacheToStorage();
    }
  } else if (params.forceFull) {
    await hydrateKnownDocsForRole(workshopId, role);
    hydratedSessionKey = sessionKey;
    persistDigestCacheToStorage();
  }

  const desiredPaths = new Set<string>();
  const ops: PendingWriteOp[] = [];
  let skippedOversizedPhotos = 0;

  const enqueueRecord = (
    path: string,
    fullFields: Record<string, unknown>,
    updateFields: Record<string, unknown>,
    skipIfExists = false
  ) => {
    desiredPaths.add(path);
    const exists = knownDocPaths.has(path);
    if (exists && skipIfExists) return;

    const updateDigest = stableDigest(updateFields);
    if (exists && syncedDigests.get(path) === updateDigest) return;

    const isArchived = fullFields.status === 'ARCHIVED';
    if (!exists) {
      ops.push({
        kind: 'create',
        path,
        fields: fullFields,
        updateFields,
        digest: updateDigest,
        archived: isArchived,
      });
    } else {
      ops.push({
        kind: 'update',
        path,
        fields: fullFields,
        updateFields,
        digest: updateDigest,
        archived: isArchived,
      });
    }
  };

  // 1. OWNER: staffAccess + members + ownerPinRecords
  if (role === 'OWNER') {
    const needsUsersDirectoryLookup =
      params.forceFull ||
      (Date.now() - cachedUsersByEmail.fetchedAt > USERS_DIRECTORY_CACHE_TTL_MS &&
        params.state.members.some((m) => m.active && !m.firebaseUid && !isPlaceholderStaffEmail(m.email)));
    if (needsUsersDirectoryLookup) {
      try {
        const userDocs = await fetchPaginatedDocs('users');
        const nextUsersMap = new Map<string, string>();
        for (const u of userDocs) {
          const ud = u.data() as { email?: string; uid?: string };
          if (ud.email && ud.uid) {
            nextUsersMap.set(ud.email.trim().toLowerCase(), ud.uid);
          }
        }
        cachedUsersByEmail = { fetchedAt: Date.now(), map: nextUsersMap };
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          handleFirestoreError(err, OperationType.LIST, 'users');
        }
        // Optional enrichment from /users directory
      }
    }
    const usersByEmail = cachedUsersByEmail.map;

    const grantedUids = new Set<string>();
    const ownerMember = params.state.members.find((m) => m.role === 'OWNER' && m.active) ?? params.state.members[0];
    if (ownerMember) {
      grantedUids.add(uid);
      const ownerGrantPath = `workshops/${workshopId}/staffAccess/${uid}`;
      const ownerGrantFields = {
        uid: toSafeFirestoreId(uid, 'uid'),
        workshopId,
        memberId: toSafeFirestoreId(ownerMember.id, 'acc'),
        email: safeEmail(access.email),
        role: 'OWNER' as AppRole,
        active: true,
        grantedByUid: toSafeFirestoreId(uid, 'uid'),
      };
      enqueueRecord(ownerGrantPath, ownerGrantFields, {
        memberId: ownerGrantFields.memberId,
        email: ownerGrantFields.email,
        role: ownerGrantFields.role,
        active: ownerGrantFields.active,
        grantedByUid: ownerGrantFields.grantedByUid,
      });
    }

    for (const member of params.state.members) {
      const emailLower = member.email.trim().toLowerCase();
      const targetUid = member.firebaseUid || usersByEmail.get(emailLower);
      if (targetUid && isValidFirestoreId(targetUid) && !grantedUids.has(targetUid)) {
        grantedUids.add(targetUid);
        const saPath = `workshops/${workshopId}/staffAccess/${targetUid}`;
        const saFields = {
          uid: targetUid,
          workshopId,
          memberId: toSafeFirestoreId(member.id, 'acc'),
          email: safeEmail(member.email),
          role: safeRole(member.role),
          active: Boolean(member.active),
          grantedByUid: toSafeFirestoreId(uid, 'uid'),
        };
        enqueueRecord(saPath, saFields, {
          memberId: saFields.memberId,
          email: saFields.email,
          role: saFields.role,
          active: saFields.active,
          grantedByUid: saFields.grantedByUid,
        });
      }

      const memberFields = buildMemberRecordFields(member, workshopId, uid);
      const memberPath = `workshops/${workshopId}/members/${memberFields.id}`;
      const incomingEmailStr = String(memberFields.email ?? '').trim().toLowerCase();
      const existingCloudEmail = knownCloudMemberEmails.get(memberPath);
      const cloudHasRealEmail =
        Boolean(existingCloudEmail) && !isPlaceholderStaffEmail(existingCloudEmail);
      // CRITICAL GUARD: Never overwrite a real custom email already saved in Firestore with a factory placeholder email
      if (cloudHasRealEmail && isPlaceholderStaffEmail(incomingEmailStr)) {
        desiredPaths.add(memberPath);
        continue;
      }
      knownCloudMemberEmails.set(memberPath, incomingEmailStr);
      enqueueRecord(memberPath, memberFields, {
        uid: memberFields.uid,
        email: memberFields.email,
        displayName: memberFields.displayName,
        role: memberFields.role,
        slotCode: memberFields.slotCode,
        linkedTechnicianId: memberFields.linkedTechnicianId,
        hasPin: memberFields.hasPin,
        pinUpdatedAt: memberFields.pinUpdatedAt,
        active: memberFields.active,
        recordUpdatedAt: memberFields.recordUpdatedAt,
      });
    }

    if (params.pinRecords) {
      const pinDocFields = buildConfigDocFields('ownerPinRecords', workshopId, uid, {
        dataMap: { count: params.pinRecords.length },
        itemsList: params.pinRecords.map((p) => ({
          memberId: String(p.memberId),
          pinHash: String(p.pinHash),
          updatedAt: finiteNum(p.updatedAt, Date.now()),
        })),
      });
      enqueueRecord(`workshops/${workshopId}/configDocs/ownerPinRecords`, pinDocFields, {
        dataMap: pinDocFields.dataMap,
        itemsList: pinDocFields.itemsList,
      });
    }

    const biItemsList: Array<Record<string, unknown>> = [
      ...(params.state.cashAccounts ?? []).map((record) => ({ _biKind: 'CASH_ACCOUNT', record })),
      ...(params.state.serviceMaterialRecipes ?? []).map((record) => ({ _biKind: 'BOM_RECIPE', record })),
      ...(params.state.sopTemplates ?? []).map((record) => ({ _biKind: 'SOP_TEMPLATE', record })),
    ];
    const biConfigFields = buildConfigDocFields('biConfig', workshopId, uid, {
      dataMap: {
        techScoreWeights: params.state.techScoreWeights ?? null,
        capacityConfig: params.state.capacityConfig ?? null,
        loyaltyConfig: params.state.loyaltyConfig ?? null,
      },
      itemsList: biItemsList,
    });
    enqueueRecord(`workshops/${workshopId}/configDocs/biConfig`, biConfigFields, {
      dataMap: biConfigFields.dataMap,
      itemsList: biConfigFields.itemsList,
    });

    const marketingConfigFields = buildConfigDocFields('marketingConfig', workshopId, uid, {
      dataMap: (params.state.marketingAgentSettings ?? null) as unknown as Record<string, unknown> | null,
      itemsList: [],
    });
    enqueueRecord(`workshops/${workshopId}/configDocs/marketingConfig`, marketingConfigFields, {
      dataMap: marketingConfigFields.dataMap,
      itemsList: marketingConfigFields.itemsList,
    });
  }

  // 2. OWNER & ADMIN: configDocs + customers
  if (role === 'OWNER' || role === 'ADMIN' || role === 'QC_INSPECTOR') {
    const configPayloads: Array<[ConfigDocKind, { dataMap?: Record<string, unknown> | null; itemsList?: Array<Record<string, unknown>> }]> = [
      ['settings', { dataMap: { ...params.state.settings } as Record<string, unknown>, itemsList: [] }],
      ['ownerTarget', { dataMap: { ...params.state.ownerTarget } as Record<string, unknown>, itemsList: [] }],
      ['printerSettings', { dataMap: { ...params.state.printerSettings } as Record<string, unknown>, itemsList: [] }],
      ['templates', { dataMap: { count: params.state.templates.length }, itemsList: params.state.templates as unknown as Array<Record<string, unknown>> }],
      ['catalogItems', { dataMap: { count: params.state.catalogItems.length }, itemsList: params.state.catalogItems as unknown as Array<Record<string, unknown>> }],
      ['inventoryItems', { dataMap: { count: params.state.inventoryItems.length }, itemsList: params.state.inventoryItems as unknown as Array<Record<string, unknown>> }],
      ['technicians', { dataMap: { count: params.state.technicians.length }, itemsList: params.state.technicians as unknown as Array<Record<string, unknown>> }],
      ['whatsappTemplates', { dataMap: { count: params.state.whatsappTemplates.length }, itemsList: params.state.whatsappTemplates as unknown as Array<Record<string, unknown>> }],
      ['partners', { dataMap: { count: params.state.partners.length }, itemsList: params.state.partners as unknown as Array<Record<string, unknown>> }],
      ['invites', { dataMap: { count: params.state.invites.length }, itemsList: params.state.invites as unknown as Array<Record<string, unknown>> }],
      [
        'hrisConfig',
        {
          dataMap: (params.state.attendanceSettings ?? null) as unknown as Record<string, unknown> | null,
          itemsList: [
            ...(params.state.workSchedules ?? []).map((record) => ({ _hrisKind: 'SCHEDULE', record })),
            ...(params.state.workScheduleAssignments ?? []).map((record) => ({ _hrisKind: 'SCHEDULE_ASSIGNMENT', record })),
            ...(params.state.holidayCalendar ?? []).map((record) => ({ _hrisKind: 'HOLIDAY', record })),
            ...(params.state.attendanceRateHistory ?? []).slice(0, 60).map((record) => ({ _hrisKind: 'RATE_LOG', record })),
          ],
        },
      ],
      [
        'kasDapurConfig',
        {
          dataMap: (params.state.kasDapurSettings ?? null) as unknown as Record<string, unknown> | null,
          itemsList: (params.state.kasDapurCategories ?? []) as unknown as Array<Record<string, unknown>>,
        },
      ],
    ];

    for (const [docKind, val] of configPayloads) {
      const cfgFields = buildConfigDocFields(docKind, workshopId, uid, val);
      enqueueRecord(`workshops/${workshopId}/configDocs/${docKind}`, cfgFields, {
        dataMap: cfgFields.dataMap,
        itemsList: cfgFields.itemsList,
      });
    }

    for (const customer of params.state.customers) {
      const cf = buildCustomerRecordFields(customer, workshopId, uid);
      enqueueRecord(`workshops/${workshopId}/customers/${cf.id}`, cf, {
        customerCode: cf.customerCode,
        name: cf.name,
        phone: cf.phone,
        address: cf.address,
        firstTxAt: cf.firstTxAt,
        lastTxAt: cf.lastTxAt,
        totalOrders: cf.totalOrders,
        totalPairs: cf.totalPairs,
        totalSpentRp: cf.totalSpentRp,
        segment: cf.segment,
        notes: cf.notes,
        recordUpdatedAt: cf.recordUpdatedAt,
      });
    }
  }

  // 3. Orders, Shoes, Assignments
  for (const order of params.state.orders) {
    const ofields = buildOrderRecordFields(order, workshopId, uid);
    const oPath = `workshops/${workshopId}/orders/${ofields.id}`;
    if (role === 'TECHNICIAN') {
      if (knownDocPaths.has(oPath) && !knownArchivedPaths.has(oPath) && order.status !== 'ARCHIVED') {
        enqueueRecord(oPath, ofields, {
          status: ofields.status,
          recordUpdatedAt: ofields.recordUpdatedAt,
        });
      } else {
        desiredPaths.add(oPath);
      }
    } else if (role === 'ADMIN' || role === 'QC_INSPECTOR') {
      const isExistingArchived = knownArchivedPaths.has(oPath);
      if (!isExistingArchived) {
        enqueueRecord(oPath, ofields, {
          orderNumber: ofields.orderNumber,
          entityType: ofields.entityType,
          customerId: ofields.customerId,
          partnerId: ofields.partnerId,
          partnerName: ofields.partnerName,
          partnerOrderNumber: ofields.partnerOrderNumber,
          customerName: ofields.customerName,
          customerPhone: ofields.customerPhone,
          notes: ofields.notes,
          status: ofields.status,
          totalShoes: ofields.totalShoes,
          archived: ofields.archived,
          archiveBatchId: ofields.archiveBatchId,
          deadlineMillis: ofields.deadlineMillis,
          recordUpdatedAt: ofields.recordUpdatedAt,
          posSubtotalRp: ofields.posSubtotalRp,
          expressFeeRp: ofields.expressFeeRp,
          deliveryFeeRp: ofields.deliveryFeeRp,
          discountRp: ofields.discountRp,
          otherDirectCostRp: ofields.otherDirectCostRp,
          totalBillRp: ofields.totalBillRp,
          downPaymentRp: ofields.downPaymentRp,
          amountPaidRp: ofields.amountPaidRp,
          paymentStatus: ofields.paymentStatus,
          paymentMethod: ofields.paymentMethod,
          orderSource: ofields.orderSource,
          recognizedAtMillis: ofields.recognizedAtMillis,
          pricePending: ofields.pricePending,
        });
      } else {
        desiredPaths.add(oPath);
      }
    } else {
      enqueueRecord(oPath, ofields, {
        orderNumber: ofields.orderNumber,
        entityType: ofields.entityType,
        customerId: ofields.customerId,
        partnerId: ofields.partnerId,
        partnerName: ofields.partnerName,
        partnerOrderNumber: ofields.partnerOrderNumber,
        customerName: ofields.customerName,
        customerPhone: ofields.customerPhone,
        notes: ofields.notes,
        status: ofields.status,
        totalShoes: ofields.totalShoes,
        archived: ofields.archived,
        archiveBatchId: ofields.archiveBatchId,
        deadlineMillis: ofields.deadlineMillis,
        recordUpdatedAt: ofields.recordUpdatedAt,
        posSubtotalRp: ofields.posSubtotalRp,
        expressFeeRp: ofields.expressFeeRp,
        deliveryFeeRp: ofields.deliveryFeeRp,
        discountRp: ofields.discountRp,
        otherDirectCostRp: ofields.otherDirectCostRp,
        totalBillRp: ofields.totalBillRp,
        downPaymentRp: ofields.downPaymentRp,
        amountPaidRp: ofields.amountPaidRp,
        paymentStatus: ofields.paymentStatus,
        paymentMethod: ofields.paymentMethod,
        orderSource: ofields.orderSource,
        recognizedAtMillis: ofields.recognizedAtMillis,
        pricePending: ofields.pricePending,
      });
    }
  }

  for (const shoe of params.state.shoes) {
    const sf = buildShoeRecordFields(shoe, workshopId, uid);
    const sPath = `workshops/${workshopId}/shoes/${sf.id}`;
    if (role === 'TECHNICIAN') {
      if (knownDocPaths.has(sPath) && !knownArchivedPaths.has(sPath) && shoe.status !== 'ARCHIVED') {
        enqueueRecord(sPath, sf, {
          status: sf.status,
          currentStageIndex: sf.currentStageIndex,
          queueStatus: sf.queueStatus,
          stageTransitionFlag: sf.stageTransitionFlag,
          lastStageTransitionAtMillis: sf.lastStageTransitionAtMillis,
          recordUpdatedAt: sf.recordUpdatedAt,
        });
      } else {
        desiredPaths.add(sPath);
      }
    } else {
      const isExistingArchived = knownArchivedPaths.has(sPath);
      if (role !== 'OWNER' && isExistingArchived) {
        desiredPaths.add(sPath);
        continue;
      }
      enqueueRecord(sPath, sf, {
        orderId: sf.orderId,
        orderNumber: sf.orderNumber,
        shoeCode: sf.shoeCode,
        queueCode: sf.queueCode,
        entityType: sf.entityType,
        customerId: sf.customerId,
        partnerId: sf.partnerId,
        partnerName: sf.partnerName,
        customerName: sf.customerName,
        brand: sf.brand,
        model: sf.model,
        color: sf.color,
        material: sf.material,
        serviceCode: sf.serviceCode,
        serviceName: sf.serviceName,
        serviceLines: sf.serviceLines,
        templateId: sf.templateId,
        templateVersion: sf.templateVersion,
        initialConditionNotes: sf.initialConditionNotes,
        qrPayload: sf.qrPayload,
        status: sf.status,
        currentStageIndex: sf.currentStageIndex,
        totalStages: sf.totalStages,
        archived: sf.archived,
        archiveBatchId: sf.archiveBatchId,
        deadlineMillis: sf.deadlineMillis,
        recordUpdatedAt: sf.recordUpdatedAt,
        serviceCatalogCode: sf.serviceCatalogCode,
        financialCategory: sf.financialCategory,
        posPriceRp: sf.posPriceRp,
        directMaterialCostRp: sf.directMaterialCostRp,
        otherDirectCostRp: sf.otherDirectCostRp,
        recognizedRevenueAtMillis: sf.recognizedRevenueAtMillis,
        globalQueueSeq: sf.globalQueueSeq,
        queueStatus: sf.queueStatus,
        holdReason: sf.holdReason,
        heldById: sf.heldById,
        heldAtMillis: sf.heldAtMillis,
        stageTransitionFlag: sf.stageTransitionFlag,
        lastStageTransitionAtMillis: sf.lastStageTransitionAtMillis,
        isExpressPriority: sf.isExpressPriority,
        priorityReason: sf.priorityReason,
        pricePending: sf.pricePending,
      });
    }
  }

  for (const asg of params.state.assignments) {
    const af = buildAssignmentRecordFields(asg, workshopId, uid);
    const aPath = `workshops/${workshopId}/assignments/${af.id}`;
    if (role === 'TECHNICIAN') {
      if (knownDocPaths.has(aPath) && !knownArchivedPaths.has(aPath) && asg.status !== 'ARCHIVED') {
        enqueueRecord(aPath, af, {
          status: af.status,
          technicianId: af.technicianId,
          technicianName: af.technicianName,
          assignedToAccountId: af.assignedToAccountId,
          workNotes: af.workNotes,
          photoCount: af.photoCount,
          claimedAtMillis: af.claimedAtMillis,
          startedAtMillis: af.startedAtMillis,
          completedAtMillis: af.completedAtMillis,
          approvedAtMillis: af.approvedAtMillis,
          recordUpdatedAt: af.recordUpdatedAt,
        });
      } else {
        desiredPaths.add(aPath);
      }
    } else {
      const isExistingArchived = knownArchivedPaths.has(aPath);
      if (role !== 'OWNER' && isExistingArchived) {
        desiredPaths.add(aPath);
        continue;
      }
      enqueueRecord(aPath, af, {
        orderId: af.orderId,
        orderNumber: af.orderNumber,
        shoeId: af.shoeId,
        shoeCode: af.shoeCode,
        shoeSummary: af.shoeSummary,
        serviceCode: af.serviceCode,
        serviceName: af.serviceName,
        stageCode: af.stageCode,
        stageName: af.stageName,
        stageOrder: af.stageOrder,
        requiredSkill: af.requiredSkill,
        estimatedMinutes: af.estimatedMinutes,
        wageSnapshotRp: af.wageSnapshotRp,
        requireQc: af.requireQc,
        requirePhotoBefore: af.requirePhotoBefore,
        requirePhotoProcess: af.requirePhotoProcess,
        requirePhotoAfter: af.requirePhotoAfter,
        status: af.status,
        technicianId: af.technicianId,
        technicianName: af.technicianName,
        assignedToAccountId: af.assignedToAccountId,
        workNotes: af.workNotes,
        qcRejectionReason: af.qcRejectionReason,
        reworkCount: af.reworkCount,
        photoCount: af.photoCount,
        archived: af.archived,
        archiveBatchId: af.archiveBatchId,
        deadlineMillis: af.deadlineMillis,
        queueNumber: af.queueNumber,
        stageQueueKey: af.stageQueueKey,
        claimedAtMillis: af.claimedAtMillis,
        startedAtMillis: af.startedAtMillis,
        completedAtMillis: af.completedAtMillis,
        approvedAtMillis: af.approvedAtMillis,
        recordUpdatedAt: af.recordUpdatedAt,
      });
    }
  }

  // 4. Photos — store ONLY lightweight HTTPS Cloud Storage download URLs & metadata in Firestore (never Base64 blobs).
  for (const wp of params.state.workPhotos) {
    const urlCandidate = [wp.mediumUrl, wp.originalUrl, wp.thumbnailUrl, wp.imageDataUrl].find(
      (u) => typeof u === 'string' && /^https:\/\//i.test(u.trim())
    );
    if (!urlCandidate) continue;
    const pf = buildPhotoRecordFields({ kind: 'WORK', item: { ...wp, imageDataUrl: urlCandidate.trim() } }, workshopId, uid);
    if (!pf) {
      skippedOversizedPhotos += 1;
      continue;
    }
    const pPath = `workshops/${workshopId}/photos/${pf.id}`;
    enqueueRecord(
      pPath,
      pf,
      {
        photoId: pf.photoId ?? null,
        caption: pf.caption,
        isPrimary: pf.isPrimary,
        imageDataUrl: pf.imageDataUrl,
        storageProvider: pf.storageProvider ?? null,
        storageBucket: pf.storageBucket ?? null,
        thumbnailPath: pf.thumbnailPath ?? null,
        mediumPath: pf.mediumPath ?? null,
        originalPath: pf.originalPath ?? null,
        thumbnailUrl: pf.thumbnailUrl ?? null,
        mediumUrl: pf.mediumUrl ?? null,
        originalUrl: pf.originalUrl ?? null,
        checksumSha256: pf.checksumSha256 ?? null,
        mimeType: pf.mimeType ?? null,
        imageWidth: pf.imageWidth ?? null,
        imageHeight: pf.imageHeight ?? null,
        sourcePlatform: pf.sourcePlatform ?? null,
        verifiedAt: pf.verifiedAt ?? null,
        fileSizeBytes: pf.fileSizeBytes,
      },
      role !== 'OWNER'
    );
  }
  for (const op of params.state.orderPhotos) {
    const urlCandidate = [op.mediumUrl, op.originalUrl, op.thumbnailUrl, op.imageDataUrl].find(
      (u) => typeof u === 'string' && /^https:\/\//i.test(u.trim())
    );
    if (!urlCandidate) continue;
    const pf = buildPhotoRecordFields({ kind: 'ORDER', item: { ...op, imageDataUrl: urlCandidate.trim() } }, workshopId, uid);
    if (!pf) {
      skippedOversizedPhotos += 1;
      continue;
    }
    const pPath = `workshops/${workshopId}/photos/${pf.id}`;
    enqueueRecord(
      pPath,
      pf,
      {
        photoId: pf.photoId ?? null,
        caption: pf.caption,
        isPrimary: pf.isPrimary,
        imageDataUrl: pf.imageDataUrl,
        storageProvider: pf.storageProvider ?? null,
        storageBucket: pf.storageBucket ?? null,
        thumbnailPath: pf.thumbnailPath ?? null,
        mediumPath: pf.mediumPath ?? null,
        originalPath: pf.originalPath ?? null,
        thumbnailUrl: pf.thumbnailUrl ?? null,
        mediumUrl: pf.mediumUrl ?? null,
        originalUrl: pf.originalUrl ?? null,
        checksumSha256: pf.checksumSha256 ?? null,
        mimeType: pf.mimeType ?? null,
        imageWidth: pf.imageWidth ?? null,
        imageHeight: pf.imageHeight ?? null,
        sourcePlatform: pf.sourcePlatform ?? null,
        verifiedAt: pf.verifiedAt ?? null,
        fileSizeBytes: pf.fileSizeBytes,
      },
      role !== 'OWNER'
    );
  }

  // 5. Normalized Ledger Records (uncapped for multi-hundred-MB workshop history + automatic sharding for >950 KB records)
  const ledgerSources: Array<{
    kind: LedgerKind;
    rows: Array<Record<string, unknown>>;
    getId: (r: Record<string, unknown>) => string;
    getEntityId: (r: Record<string, unknown>) => string;
    getPeriodMonth?: (r: Record<string, unknown>) => string | null;
    getCreatedAt: (r: Record<string, unknown>) => number;
  }> = [
    {
      kind: 'EARNING',
      rows: params.state.earnings as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.assignmentId || r.id || ''),
      getPeriodMonth: (r) => String(r.periodMonth || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'PAYROLL',
      rows: params.state.payrolls as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.technicianId || r.id || ''),
      getPeriodMonth: (r) => String(r.periodMonth || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'PAYROLL_PAYMENT',
      rows: params.state.payrollPayments as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.payrollId || r.id || ''),
      getPeriodMonth: (r) => String(r.periodMonth || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'ADJUSTMENT',
      rows: params.state.adjustments as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.payrollId || r.id || ''),
      getPeriodMonth: (r) => String(r.periodMonth || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'QC',
      rows: params.state.qcInspections as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.assignmentId || r.shoeId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'STAGE_HISTORY',
      rows: params.state.stageHistory as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.shoeId || r.assignmentId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'NOTIFICATION',
      rows: params.state.notifications as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.workOrderId || r.userId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'QUEUE_OVERRIDE',
      rows: params.state.queueOverrides as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.workOrderId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'PROD_AUDIT',
      rows: params.state.productionAuditLogs as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.entityId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'AUDIT',
      rows: params.state.auditLogs as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.entityId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'OPEX',
      rows: params.state.operatingExpenses as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.categoryCode || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'OTHER_FIN',
      rows: params.state.otherFinancialEntries as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.entryType || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'FIN_SNAPSHOT',
      rows: params.state.financialSnapshots as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.periodLabel || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.lockedAtMillis, 0),
    },
    {
      kind: 'HOLD_REQUEST',
      rows: params.state.holdRequests as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.shoeId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'REWORK',
      rows: params.state.reworkRecords as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.shoeId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'INV_MOVEMENT',
      rows: params.state.inventoryMovements as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.itemId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'PAIR_USAGE',
      rows: params.state.pairInventoryUsage as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.shoeId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'PAYMENT_TX',
      rows: params.state.paymentTransactions as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.orderId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'ARCHIVE_BATCH',
      rows: params.state.archiveBatches as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.periodLabel || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'WA_LOG',
      rows: params.state.whatsappLogs as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.orderId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'GOOGLE_SYNC',
      rows: params.state.googleSyncLogs as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.syncType || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'CASH_TX',
      rows: (params.state.cashTransactions ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.accountId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.transactionDateMillis ?? r.createdAt, 0),
    },
    {
      kind: 'BUDGET',
      rows: (params.state.financialBudgets ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.id || ''),
      getPeriodMonth: (r) => String(r.periodKey || r.periodMonth || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'BUDGET_REV',
      rows: (params.state.budgetRevisions ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.budgetId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'MAT_CONSUMPTION',
      rows: (params.state.materialConsumptionRecords ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.shoeId || r.inventoryItemId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'SOP_EXEC',
      rows: (params.state.sopExecutionRecords ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.shoeId || r.templateId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'DELIVERY_JOB',
      rows: (params.state.deliveryJobs ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.orderId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'LOYALTY_MEMBER',
      rows: (params.state.customerMemberships ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.customerId || r.id || ''),
      getEntityId: (r) => String(r.customerId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.updatedAt ?? r.lastEarnedAt ?? r.createdAt, 0),
    },
    {
      kind: 'LOYALTY_TX',
      rows: (params.state.loyaltyTransactions ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.customerId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'FEEDBACK',
      rows: (params.state.customerFeedback ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.customerId || r.orderId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'REFERRAL',
      rows: (params.state.referralRecords ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.referrerCustomerId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'ANOMALY_ALERT',
      rows: (params.state.anomalyAlerts ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.entityId || r.category || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.detectedAt ?? r.detectedAtMillis ?? r.createdAt, 0),
    },
    {
      kind: 'AI_ASSESSMENT',
      rows: (params.state.aiAssessments ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.shoeId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'MKT_JOB',
      rows: (params.state.marketingResearchJobs ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'MKT_SOURCE',
      rows: (params.state.marketingResearchSources ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.jobId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.accessedAt, 0),
    },
    {
      kind: 'MKT_REPORT',
      rows: (params.state.marketingReports ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.jobId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'MKT_INSIGHT',
      rows: (params.state.marketingInsights ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.reportId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'MKT_REC',
      rows: (params.state.marketingRecommendations ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.reportId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'MKT_CAMPAIGN',
      rows: (params.state.marketingCampaigns ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.recommendationId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'MKT_EXPERIMENT',
      rows: (params.state.marketingExperiments ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.campaignId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'MKT_LOG',
      rows: (params.state.marketingAgentLogs ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.jobId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'SOP_DOC',
      rows: (params.state.sopDocuments ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.code || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'ATT_RECORD',
      rows: (params.state.attendanceRecords ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.memberId || r.id || ''),
      getPeriodMonth: (r) => String(r.attendanceDate || '').slice(0, 7) || null,
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'ATT_LOC',
      rows: (params.state.attendanceLocationLogs ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.attendanceId || r.memberId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.capturedAt || r.createdAt, 0),
    },
    {
      kind: 'ATT_LEAVE',
      rows: (params.state.attendanceLeaves ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.memberId || r.id || ''),
      getPeriodMonth: (r) => String(r.startDate || '').slice(0, 7) || null,
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'ATT_CORR',
      rows: (params.state.attendanceCorrections ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.memberId || r.id || ''),
      getPeriodMonth: (r) => String(r.attendanceDate || '').slice(0, 7) || null,
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'ATT_PENALTY',
      rows: (params.state.attendancePenalties ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.memberId || r.id || ''),
      getPeriodMonth: (r) => String(r.attendanceDate || '').slice(0, 7) || null,
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'ATT_PEN_PAY',
      rows: (params.state.attendancePenaltyPayments ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.penaltyId || r.memberId || r.id || ''),
      getCreatedAt: (r) => finiteNum(r.paidAt || r.createdAt, 0),
    },
    {
      kind: 'ATT_LOCK',
      rows: (params.state.attendanceMonthlyLocks ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.monthKey || r.id || ''),
      getPeriodMonth: (r) => String(r.monthKey || ''),
      getCreatedAt: (r) => finiteNum(r.lockedAt || r.createdAt, 0),
    },
    {
      kind: 'KD_TX',
      rows: (params.state.kasDapurTransactions ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.txCode || r.categoryId || r.id || ''),
      getPeriodMonth: (r) => String(r.txDate || '').slice(0, 7) || null,
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'KD_REQ',
      rows: (params.state.kasDapurExpenseRequests ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.requesterMemberId || r.id || ''),
      getPeriodMonth: (r) => String(r.requestDate || '').slice(0, 7) || null,
      getCreatedAt: (r) => finiteNum(r.createdAt, 0),
    },
    {
      kind: 'KD_REC',
      rows: (params.state.kasDapurReconciliations ?? []) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id || ''),
      getEntityId: (r) => String(r.periodKey || r.id || ''),
      getPeriodMonth: (r) => String(r.periodKey || '').slice(0, 7) || null,
      getCreatedAt: (r) => finiteNum(r.reconciledAt || r.createdAt, 0),
    },
  ];

  for (const src of ledgerSources) {
    if (role !== 'OWNER' && OWNER_ONLY_LEDGER_SET.has(src.kind)) {
      continue;
    }
    if (role === 'TECHNICIAN' && !TECH_ALLOWED_LEDGER_SET.has(src.kind)) {
      continue;
    }
    for (let idx = 0; idx < src.rows.length; idx++) {
      const row = src.rows[idx];
      if (!row || typeof row !== 'object') continue;
      const rawId = src.getId(row).trim() || `${src.kind}_${idx}`;
      const rawEntityId = src.getEntityId(row).trim() || rawId;
      const shards = buildLedgerRecordShards(
        src.kind,
        rawId,
        rawEntityId,
        src.getPeriodMonth ? src.getPeriodMonth(row) : null,
        src.getCreatedAt(row),
        row,
        workshopId,
        uid
      );
      for (const lf of shards) {
        const lPath = `workshops/${workshopId}/ledgerRecords/${lf.id}`;
        enqueueRecord(lPath, lf, {
          periodMonth: lf.periodMonth,
          recordCreatedAt: lf.recordCreatedAt,
          payload: lf.payload,
        });
      }
    }
  }

  // 6. On forceFull or delete by OWNER: prune stale operational docs (NEVER auto-delete members/emails or wipe populated orders with empty state!)
  let deletedCount = 0;
  const cloudHasOrders = Array.from(knownDocPaths).some((p) => p.includes(`/workshops/${workshopId}/orders/`));
  const safeToPrune = params.state.orders.length > 0 || !cloudHasOrders || Boolean(params.allowEmpty);
  if (role === 'OWNER' && params.forceFull && safeToPrune) {
    const deletablePrefixes = [
      `workshops/${workshopId}/orders/`,
      `workshops/${workshopId}/shoes/`,
      `workshops/${workshopId}/assignments/`,
      `workshops/${workshopId}/photos/`,
      `workshops/${workshopId}/customers/`,
      `workshops/${workshopId}/ledgerRecords/`,
    ];
    for (const existingPath of Array.from(knownDocPaths)) {
      if (deletablePrefixes.some((pfx) => existingPath.startsWith(pfx)) && !desiredPaths.has(existingPath)) {
        ops.push({ kind: 'delete', path: existingPath });
        deletedCount += 1;
      }
    }
  }

  const writeOpsCount = ops.filter((o) => o.kind !== 'delete').length;
  await commitWriteOps(ops, { canOwnerRepairLegacyDoc: role === 'OWNER' });

  // 7. Update workshop meta summary counters if Owner/Admin and anything changed or meta not yet synced
  if ((role === 'OWNER' || role === 'ADMIN' || role === 'QC_INSPECTOR') && (ops.length > 0 || !syncedDigests.has(wsPath))) {
    cloudRevisionCounter += 1;
    const metaUpdate: Record<string, FieldValue | string | number> = {
      cloudRevision: cloudRevisionCounter,
      ordersCount: params.state.orders.length,
      shoesCount: params.state.shoes.length,
      assignmentsCount: params.state.assignments.length,
      customersCount: params.state.customers.length,
      photosCount: params.state.workPhotos.length + params.state.orderPhotos.length,
      lastSyncedByUid: toSafeFirestoreId(uid, 'uid'),
      lastSyncedByName: clipReqStr(params.actorName, 160, 'User'),
      updatedAt: serverTimestamp(),
    };
    if (role === 'OWNER') {
      metaUpdate.shopName = clipReqStr(params.state.settings.shopName, 160, 'ReShoes Banjarbaru');
      metaUpdate.schemaVersion = 4;
    }
    try {
      await updateDoc(wsRef, metaUpdate);
      syncedDigests.set(wsPath, stableDigest({ rev: cloudRevisionCounter, orders: params.state.orders.length }));
      persistDigestCacheToStorage();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, wsPath);
    }
  }

  return {
    synced: true,
    writtenCount: writeOpsCount,
    deletedCount,
    skippedOversizedPhotos,
    cloudRevision: cloudRevisionCounter,
    ordersCount: params.state.orders.length,
    shoesCount: params.state.shoes.length,
  };
}

export async function deleteOrderDocsFromFirestore(
  orderId: string,
  shoeIds: string[],
  assignmentIds: string[],
  workshopId = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): Promise<void> {
  if (isFirestoreQuotaPaused()) return;
  const access = await resolveVerifiedRoleForCurrentUser(workshopId);
  if (access.effectiveRole !== 'OWNER') return;
  const ops: PendingWriteOp[] = [];
  const oPath = `workshops/${workshopId}/orders/${toSafeFirestoreId(orderId, 'ord')}`;
  ops.push({ kind: 'delete', path: oPath });
  for (const sid of shoeIds) {
    ops.push({ kind: 'delete', path: `workshops/${workshopId}/shoes/${toSafeFirestoreId(sid, 'shoe')}` });
  }
  for (const aid of assignmentIds) {
    ops.push({ kind: 'delete', path: `workshops/${workshopId}/assignments/${toSafeFirestoreId(aid, 'asg')}` });
  }
  await commitWriteOps(ops);
}

export async function deleteMemberDocFromFirestore(
  memberId: string,
  workshopId = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): Promise<void> {
  if (isFirestoreQuotaPaused()) return;
  const access = await resolveVerifiedRoleForCurrentUser(workshopId);
  if (access.effectiveRole !== 'OWNER') return;
  const safeId = toSafeFirestoreId(memberId, 'acc');
  const mPath = `workshops/${workshopId}/members/${safeId}`;
  await deleteSingleDocFromFirestore(mPath);
  knownCloudMemberEmails.delete(mPath);
}

export async function deleteSopDocFromFirestore(
  docId: string,
  workshopId = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): Promise<void> {
  if (isFirestoreQuotaPaused()) return;
  const access = await resolveVerifiedRoleForCurrentUser(workshopId);
  if (!access.effectiveRole) return;
  const safeId = toSafeFirestoreId(`sop_doc_${docId}`, 'sop_doc').slice(0, 114);
  const path = `workshops/${workshopId}/ledgerRecords/${safeId}`;
  await deleteSingleDocFromFirestore(path);
}

export async function deleteSingleDocFromFirestore(path: string): Promise<void> {
  if (isFirestoreQuotaPaused()) return;
  const segments = path.split('/');
  if (segments.length < 2) return;
  try {
    await deleteDoc(doc(db, segments[0], ...segments.slice(1)));
    knownDocPaths.delete(path);
    knownCloudMemberEmails.delete(path);
    syncedDigests.delete(path);
    persistDigestCacheToStorage();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface FirestoreRestorePayload {
  exportedAt: number;
  schemaVersion: number;
  snapshot: Partial<PersistedState>;
  pinRecords?: PinRecordEntry[];
}

export async function loadBackupPayloadFromFirestore(
  workshopId = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): Promise<FirestoreRestorePayload> {
  if (isFirestoreQuotaPaused()) {
    throw new FirestoreQuotaExceededError(OperationType.LIST, `workshops/${workshopId}`);
  }
  const access = await resolveVerifiedRoleForCurrentUser(workshopId);
  if (!access.effectiveRole) {
    throw new Error('Akun Gmail Anda belum terdaftar atau belum diberi izin akses Cloud Firestore oleh Owner.');
  }
  const role = access.effectiveRole;

  const configKindsToRead: ConfigDocKind[] =
    role === 'OWNER'
      ? ALL_CONFIG_KINDS
      : role === 'ADMIN' || role === 'QC_INSPECTOR'
        ? ADMIN_READABLE_CONFIG_KINDS
        : TECH_READABLE_CONFIG_KINDS;

  const configResults = new Map<ConfigDocKind, { dataMap: Record<string, unknown> | null; itemsList: Array<Record<string, unknown>> }>();
  for (const kind of configKindsToRead) {
    const p = `workshops/${workshopId}/configDocs/${kind}`;
    try {
      const snap = await getDoc(doc(db, 'workshops', workshopId, 'configDocs', kind));
      if (snap.exists()) {
        knownDocPaths.add(p);
        const d = snap.data() as { dataMap?: Record<string, unknown> | null; itemsList?: Array<Record<string, unknown>> };
        configResults.set(kind, {
          dataMap: d.dataMap ?? null,
          itemsList: Array.isArray(d.itemsList) ? d.itemsList : [],
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, p);
    }
  }

  const membersDocs =
    role === 'OWNER' || role === 'ADMIN' || role === 'QC_INSPECTOR'
      ? await fetchPaginatedDocs(`workshops/${workshopId}/members`)
      : [];
  const customersDocs =
    role === 'OWNER' || role === 'ADMIN' || role === 'QC_INSPECTOR'
      ? await fetchPaginatedDocs(`workshops/${workshopId}/customers`)
      : [];
  const ordersDocs = await fetchPaginatedDocs(`workshops/${workshopId}/orders`);
  const shoesDocs = await fetchPaginatedDocs(`workshops/${workshopId}/shoes`);
  const assignmentsDocs = await fetchPaginatedDocs(`workshops/${workshopId}/assignments`);
  const photosDocs = await fetchPaginatedDocs(`workshops/${workshopId}/photos`);

  let ledgerDocs: Array<QueryDocumentSnapshot<DocumentData>> = [];
  if (role === 'OWNER') {
    ledgerDocs = await fetchPaginatedDocs(`workshops/${workshopId}/ledgerRecords`);
  } else {
    const allowedKinds = role === 'TECHNICIAN' ? NON_SENSITIVE_LEDGER_KINDS : ADMIN_READABLE_LEDGER_KINDS;
    for (let i = 0; i < allowedKinds.length; i += 10) {
      const chunk = allowedKinds.slice(i, i + 10);
      const batchDocs = await fetchPaginatedDocs(`workshops/${workshopId}/ledgerRecords`, [
        where('recordKind', 'in', chunk),
      ]);
      ledgerDocs.push(...batchDocs);
    }
  }

  const members: WorkshopMember[] = membersDocs.map((d) => {
    const r = d.data() as Record<string, unknown>;
    return {
      id: String(r.id),
      uid: String(r.id),
      firebaseUid: typeof r.uid === 'string' && r.uid !== r.id ? r.uid : null,
      email: String(r.email),
      displayName: String(r.displayName),
      role: safeRole(r.role),
      slotCode: String(r.slotCode),
      linkedTechnicianId: (r.linkedTechnicianId as string | null) ?? null,
      hasPin: Boolean(r.hasPin),
      pinUpdatedAt: optNum(r.pinUpdatedAt),
      active: Boolean(r.active),
      createdAt: finiteNum(r.recordCreatedAt, Date.now()),
      updatedAt: finiteNum(r.recordUpdatedAt, Date.now()),
    };
  });

  const customers: Customer[] = customersDocs.map((d) => {
    const r = d.data() as Record<string, unknown>;
    return {
      id: String(r.id),
      customerCode: String(r.customerCode),
      name: String(r.name),
      phone: String(r.phone ?? ''),
      address: (r.address as string | null) ?? null,
      firstTxAt: optNum(r.firstTxAt),
      lastTxAt: optNum(r.lastTxAt),
      totalOrders: finiteNum(r.totalOrders, 0),
      totalPairs: finiteNum(r.totalPairs, 0),
      totalSpentRp: finiteNum(r.totalSpentRp, 0),
      segment: (r.segment as Customer['segment']) ?? 'NEW',
      notes: (r.notes as string | null) ?? null,
      createdAt: finiteNum(r.recordCreatedAt, Date.now()),
      updatedAt: finiteNum(r.recordUpdatedAt, Date.now()),
    };
  });

  const orders: Order[] = ordersDocs.map((d) => {
    const r = d.data() as Record<string, unknown>;
    return {
      id: String(r.id),
      orderNumber: String(r.orderNumber),
      entityType: (r.entityType as Order['entityType']) ?? 'CUSTOMER',
      customerId: (r.customerId as string | null) ?? null,
      partnerId: (r.partnerId as string | null) ?? null,
      partnerName: (r.partnerName as string | null) ?? null,
      partnerOrderNumber: (r.partnerOrderNumber as string | null) ?? null,
      customerName: String(r.customerName),
      customerPhone: (r.customerPhone as string | null) ?? null,
      notes: (r.notes as string | null) ?? null,
      status: (r.status as Order['status']) ?? 'OPEN',
      totalShoes: finiteNum(r.totalShoes, 0),
      archived: Boolean(r.archived),
      archiveBatchId: (r.archiveBatchId as string | null) ?? null,
      deadlineMillis: finiteNum(r.deadlineMillis, Date.now()),
      createdAt: finiteNum(r.recordCreatedAt, Date.now()),
      updatedAt: finiteNum(r.recordUpdatedAt, Date.now()),
      posSubtotalRp: finiteNum(r.posSubtotalRp, 0),
      expressFeeRp: finiteNum(r.expressFeeRp, 0),
      deliveryFeeRp: finiteNum(r.deliveryFeeRp, 0),
      discountRp: finiteNum(r.discountRp, 0),
      otherDirectCostRp: finiteNum(r.otherDirectCostRp, 0),
      totalBillRp: finiteNum(r.totalBillRp, 0),
      downPaymentRp: finiteNum(r.downPaymentRp, 0),
      amountPaidRp: finiteNum(r.amountPaidRp, 0),
      paymentStatus: (r.paymentStatus as Order['paymentStatus']) ?? 'UNPAID',
      paymentMethod: (r.paymentMethod as string | null) ?? null,
      orderSource: (r.orderSource as Order['orderSource']) ?? 'POS_COUNTER',
      recognizedAtMillis: optNum(r.recognizedAtMillis),
      pricePending: r.pricePending === true ? true : undefined,
    };
  });

  const shoes: Shoe[] = shoesDocs.map((d) => {
    const r = d.data() as Record<string, unknown>;
    return {
      id: String(r.id),
      orderId: String(r.orderId),
      orderNumber: String(r.orderNumber),
      shoeCode: String(r.shoeCode),
      queueCode: (r.queueCode as string | undefined) ?? undefined,
      entityType: (r.entityType as Shoe['entityType']) ?? 'CUSTOMER',
      customerId: (r.customerId as string | null) ?? null,
      partnerId: (r.partnerId as string | null) ?? null,
      partnerName: (r.partnerName as string | null) ?? null,
      customerName: String(r.customerName),
      brand: String(r.brand),
      model: (r.model as string | null) ?? null,
      color: (r.color as string | null) ?? null,
      material: (r.material as string | null) ?? null,
      serviceCode: safeServiceCode(r.serviceCode),
      serviceName: String(r.serviceName),
      serviceLines: Array.isArray(r.serviceLines) ? (r.serviceLines as Shoe['serviceLines']) : [],
      templateId: String(r.templateId),
      templateVersion: finiteNum(r.templateVersion, 1),
      initialConditionNotes: (r.initialConditionNotes as string | null) ?? null,
      qrPayload: String(r.qrPayload ?? ''),
      status: (r.status as Shoe['status']) ?? 'WAITING',
      currentStageIndex: finiteNum(r.currentStageIndex, 0),
      totalStages: finiteNum(r.totalStages, 1),
      archived: Boolean(r.archived),
      archiveBatchId: (r.archiveBatchId as string | null) ?? null,
      deadlineMillis: finiteNum(r.deadlineMillis, Date.now()),
      createdAt: finiteNum(r.recordCreatedAt, Date.now()),
      updatedAt: finiteNum(r.recordUpdatedAt, Date.now()),
      serviceCatalogCode: String(r.serviceCatalogCode ?? ''),
      financialCategory: (r.financialCategory as Shoe['financialCategory']) ?? 'DEEP_CLEANING',
      posPriceRp: finiteNum(r.posPriceRp, 0),
      directMaterialCostRp: finiteNum(r.directMaterialCostRp, 0),
      otherDirectCostRp: finiteNum(r.otherDirectCostRp, 0),
      recognizedRevenueAtMillis: optNum(r.recognizedRevenueAtMillis),
      globalQueueSeq: optNum(r.globalQueueSeq) ?? undefined,
      queueStatus: (r.queueStatus as Shoe['queueStatus']) ?? 'ACTIVE',
      holdReason: (r.holdReason as string | null) ?? null,
      heldById: (r.heldById as string | null) ?? null,
      heldAtMillis: optNum(r.heldAtMillis),
      stageTransitionFlag: Boolean(r.stageTransitionFlag),
      lastStageTransitionAtMillis: optNum(r.lastStageTransitionAtMillis),
      isExpressPriority: Boolean(r.isExpressPriority),
      priorityReason: (r.priorityReason as string | null) ?? null,
      pricePending: r.pricePending === true ? true : undefined,
    };
  });

  const assignments: WorkAssignment[] = assignmentsDocs.map((d) => {
    const r = d.data() as Record<string, unknown>;
    return {
      id: String(r.id),
      orderId: String(r.orderId),
      orderNumber: String(r.orderNumber),
      shoeId: String(r.shoeId),
      shoeCode: String(r.shoeCode),
      shoeSummary: (r.shoeSummary as string | null) ?? null,
      serviceCode: safeServiceCode(r.serviceCode),
      serviceName: String(r.serviceName),
      stageCode: String(r.stageCode),
      stageName: String(r.stageName),
      stageOrder: finiteNum(r.stageOrder, 0),
      requiredSkill: safeServiceCode(r.requiredSkill),
      estimatedMinutes: finiteNum(r.estimatedMinutes, 30),
      wageSnapshotRp: finiteNum(r.wageSnapshotRp, 0),
      requireQc: Boolean(r.requireQc),
      requirePhotoBefore: Boolean(r.requirePhotoBefore),
      requirePhotoProcess: Boolean(r.requirePhotoProcess),
      requirePhotoAfter: Boolean(r.requirePhotoAfter),
      status: (r.status as WorkAssignment['status']) ?? 'READY',
      technicianId: (r.technicianId as string | null) ?? null,
      technicianName: (r.technicianName as string | null) ?? null,
      assignedToAccountId: (r.assignedToAccountId as string | null) ?? null,
      workNotes: (r.workNotes as string | null) ?? null,
      qcRejectionReason: (r.qcRejectionReason as string | null) ?? null,
      reworkCount: finiteNum(r.reworkCount, 0),
      photoCount: finiteNum(r.photoCount, 0),
      archived: Boolean(r.archived),
      archiveBatchId: (r.archiveBatchId as string | null) ?? null,
      deadlineMillis: finiteNum(r.deadlineMillis, Date.now()),
      queueNumber: optNum(r.queueNumber) ?? undefined,
      stageQueueKey: (r.stageQueueKey as string | undefined) ?? undefined,
      claimedAtMillis: optNum(r.claimedAtMillis),
      startedAtMillis: optNum(r.startedAtMillis),
      completedAtMillis: optNum(r.completedAtMillis),
      approvedAtMillis: optNum(r.approvedAtMillis),
      createdAt: finiteNum(r.recordCreatedAt, Date.now()),
      updatedAt: finiteNum(r.recordUpdatedAt, Date.now()),
    };
  });

  const { workPhotos, orderPhotos } = reassemblePhotoShards(
    photosDocs.map((d) => d.data() as Record<string, unknown>)
  );

  const byKind = reassembleLedgerShards(
    ledgerDocs.map(
      (d) =>
        ({
          id: d.id,
          ...(d.data() as { recordKind?: LedgerKind; payload?: Record<string, unknown> }),
        }) as { id?: string; recordKind?: LedgerKind; payload?: Record<string, unknown> }
    )
  );
  const sortNewest = <T extends { createdAt?: number }>(arr: T[]): T[] =>
    arr.sort((a, b) => finiteNum(b.createdAt, 0) - finiteNum(a.createdAt, 0));

  const snapshot: Partial<PersistedState> = {
    settings: (configResults.get('settings')?.dataMap as SystemSettings | undefined) ?? undefined,
    ownerTarget: (configResults.get('ownerTarget')?.dataMap as OwnerFinancialTarget | undefined) ?? undefined,
    printerSettings: (configResults.get('printerSettings')?.dataMap as PrinterReceiptSettings | undefined) ?? undefined,
    templates: configResults.get('templates')?.itemsList as ServiceTemplate[] | undefined,
    catalogItems: configResults.get('catalogItems')?.itemsList as MasterServiceItem[] | undefined,
    inventoryItems: configResults.get('inventoryItems')?.itemsList as InventoryItem[] | undefined,
    technicians: configResults.get('technicians')?.itemsList as Technician[] | undefined,
    whatsappTemplates: configResults.get('whatsappTemplates')?.itemsList as WhatsAppTemplate[] | undefined,
    partners: configResults.get('partners')?.itemsList as Partner[] | undefined,
    invites: configResults.get('invites')?.itemsList as WorkshopInvite[] | undefined,
    members: members.length > 0 ? members : undefined,
    customers,
    orders: orders.sort((a, b) => b.createdAt - a.createdAt),
    shoes,
    assignments,
    workPhotos: sortNewest(workPhotos),
    orderPhotos: sortNewest(orderPhotos),
    earnings: sortNewest((byKind.get('EARNING') ?? []) as unknown as TechnicianEarning[]),
    payrolls: sortNewest((byKind.get('PAYROLL') ?? []) as unknown as Payroll[]),
    payrollPayments: sortNewest((byKind.get('PAYROLL_PAYMENT') ?? []) as unknown as PayrollPayment[]),
    adjustments: sortNewest((byKind.get('ADJUSTMENT') ?? []) as unknown as FinancialAdjustment[]),
    qcInspections: sortNewest((byKind.get('QC') ?? []) as unknown as QcInspection[]),
    stageHistory: sortNewest((byKind.get('STAGE_HISTORY') ?? []) as unknown as StageProgressHistory[]),
    notifications: sortNewest((byKind.get('NOTIFICATION') ?? []) as unknown as ProductionNotification[]),
    queueOverrides: sortNewest((byKind.get('QUEUE_OVERRIDE') ?? []) as unknown as ProductionQueueOverride[]),
    productionAuditLogs: sortNewest((byKind.get('PROD_AUDIT') ?? []) as unknown as ProductionAuditLog[]),
    auditLogs: sortNewest((byKind.get('AUDIT') ?? []) as unknown as AuditLog[]),
    operatingExpenses: sortNewest((byKind.get('OPEX') ?? []) as unknown as OperatingExpense[]),
    otherFinancialEntries: sortNewest((byKind.get('OTHER_FIN') ?? []) as unknown as OtherFinancialEntry[]),
    financialSnapshots: ((byKind.get('FIN_SNAPSHOT') ?? []) as unknown as FinancialPeriodSnapshot[]).sort(
      (a, b) => b.lockedAtMillis - a.lockedAtMillis
    ),
    holdRequests: sortNewest((byKind.get('HOLD_REQUEST') ?? []) as unknown as HoldRequest[]),
    reworkRecords: sortNewest((byKind.get('REWORK') ?? []) as unknown as ReworkRecord[]),
    inventoryMovements: sortNewest((byKind.get('INV_MOVEMENT') ?? []) as unknown as InventoryMovement[]),
    pairInventoryUsage: sortNewest((byKind.get('PAIR_USAGE') ?? []) as unknown as PairInventoryUsage[]),
    paymentTransactions: sortNewest((byKind.get('PAYMENT_TX') ?? []) as unknown as PaymentTransaction[]),
    archiveBatches: sortNewest((byKind.get('ARCHIVE_BATCH') ?? []) as unknown as ArchiveBatch[]),
    whatsappLogs: sortNewest((byKind.get('WA_LOG') ?? []) as unknown as WhatsAppMessageLog[]),
    googleSyncLogs: sortNewest((byKind.get('GOOGLE_SYNC') ?? []) as unknown as GoogleSyncLog[]),
    sopDocuments: sortNewest((byKind.get('SOP_DOC') ?? []) as unknown as SopLibraryDocument[]),
    ...(() => {
      const hrisDoc = configResults.get('hrisConfig');
      const hrisItems = (hrisDoc?.itemsList ?? []) as Array<{ _hrisKind?: string; record?: Record<string, unknown> }>;
      const kasDapurDoc = configResults.get('kasDapurConfig');
      const hasHrisLedger =
        role === 'OWNER' || role === 'ADMIN' || role === 'QC_INSPECTOR';
      return {
        attendanceSettings: (hrisDoc?.dataMap as AttendanceSettings | undefined) ?? undefined,
        workSchedules: hrisItems
          .filter((x) => x._hrisKind === 'SCHEDULE' && x.record)
          .map((x) => x.record as unknown as WorkSchedule),
        workScheduleAssignments: hrisItems
          .filter((x) => x._hrisKind === 'SCHEDULE_ASSIGNMENT' && x.record)
          .map((x) => x.record as unknown as WorkScheduleAssignment),
        holidayCalendar: hrisItems
          .filter((x) => x._hrisKind === 'HOLIDAY' && x.record)
          .map((x) => x.record as unknown as HolidayCalendarItem),
        attendanceRateHistory: hrisItems
          .filter((x) => x._hrisKind === 'RATE_LOG' && x.record)
          .map((x) => x.record as unknown as AttendanceRateChangeLog),
        kasDapurSettings: (kasDapurDoc?.dataMap as KasDapurSettings | undefined) ?? undefined,
        kasDapurCategories: kasDapurDoc?.itemsList as KasDapurCategory[] | undefined,
        ...(hasHrisLedger
          ? {
              attendanceRecords: sortNewest((byKind.get('ATT_RECORD') ?? []) as unknown as AttendanceRecord[]),
              attendanceLocationLogs: ((byKind.get('ATT_LOC') ?? []) as unknown as AttendanceLocationLog[]).sort(
                (a, b) => finiteNum(b.capturedAt, 0) - finiteNum(a.capturedAt, 0)
              ),
              attendanceLeaves: sortNewest((byKind.get('ATT_LEAVE') ?? []) as unknown as AttendanceLeaveRequest[]),
              attendanceCorrections: sortNewest(
                (byKind.get('ATT_CORR') ?? []) as unknown as AttendanceCorrectionRequest[]
              ),
              attendancePenalties: sortNewest((byKind.get('ATT_PENALTY') ?? []) as unknown as AttendancePenalty[]),
              attendancePenaltyPayments: ((byKind.get('ATT_PEN_PAY') ?? []) as unknown as AttendancePenaltyPayment[]).sort(
                (a, b) => finiteNum(b.paidAt, 0) - finiteNum(a.paidAt, 0)
              ),
              attendanceMonthlyLocks: ((byKind.get('ATT_LOCK') ?? []) as unknown as AttendanceMonthlySummary[]).sort(
                (a, b) => finiteNum(b.lockedAt, 0) - finiteNum(a.lockedAt, 0)
              ),
              kasDapurTransactions: sortNewest((byKind.get('KD_TX') ?? []) as unknown as KasDapurTransaction[]),
              kasDapurExpenseRequests: sortNewest((byKind.get('KD_REQ') ?? []) as unknown as KasDapurExpenseRequest[]),
              kasDapurReconciliations: ((byKind.get('KD_REC') ?? []) as unknown as KasDapurReconciliation[]).sort(
                (a, b) => finiteNum(b.reconciledAt, 0) - finiteNum(a.reconciledAt, 0)
              ),
            }
          : {}),
      };
    })(),
    ...(role === 'OWNER'
      ? (() => {
          const biDoc = configResults.get('biConfig');
          const biData = (biDoc?.dataMap ?? {}) as {
            techScoreWeights?: TechScoreWeights | null;
            capacityConfig?: CapacityConfig | null;
            loyaltyConfig?: LoyaltyConfig | null;
          };
          const biItems = (biDoc?.itemsList ?? []) as Array<{ _biKind?: string; record?: Record<string, unknown> }>;
          return {
            techScoreWeights: biData.techScoreWeights ?? undefined,
            capacityConfig: biData.capacityConfig ?? undefined,
            loyaltyConfig: biData.loyaltyConfig ?? undefined,
            cashAccounts: biItems
              .filter((x) => x._biKind === 'CASH_ACCOUNT' && x.record)
              .map((x) => x.record as unknown as CashAccount),
            serviceMaterialRecipes: biItems
              .filter((x) => x._biKind === 'BOM_RECIPE' && x.record)
              .map((x) => x.record as unknown as ServiceMaterialRecipe),
            sopTemplates: biItems
              .filter((x) => x._biKind === 'SOP_TEMPLATE' && x.record)
              .map((x) => x.record as unknown as SopTemplate),
            cashTransactions: sortNewest((byKind.get('CASH_TX') ?? []) as unknown as CashTransaction[]),
            financialBudgets: sortNewest((byKind.get('BUDGET') ?? []) as unknown as FinancialBudget[]),
            budgetRevisions: sortNewest((byKind.get('BUDGET_REV') ?? []) as unknown as BudgetRevision[]),
            materialConsumptionRecords: sortNewest(
              (byKind.get('MAT_CONSUMPTION') ?? []) as unknown as MaterialConsumptionRecord[]
            ),
            sopExecutionRecords: sortNewest((byKind.get('SOP_EXEC') ?? []) as unknown as SopExecutionRecord[]),
            deliveryJobs: sortNewest((byKind.get('DELIVERY_JOB') ?? []) as unknown as DeliveryJob[]),
            customerMemberships: ((byKind.get('LOYALTY_MEMBER') ?? []) as unknown as CustomerMembership[]).sort(
              (a, b) => finiteNum(b.updatedAt, 0) - finiteNum(a.updatedAt, 0)
            ),
            loyaltyTransactions: sortNewest((byKind.get('LOYALTY_TX') ?? []) as unknown as LoyaltyTransaction[]),
            customerFeedback: sortNewest((byKind.get('FEEDBACK') ?? []) as unknown as CustomerFeedback[]),
            referralRecords: sortNewest((byKind.get('REFERRAL') ?? []) as unknown as ReferralRecord[]),
            anomalyAlerts: ((byKind.get('ANOMALY_ALERT') ?? []) as unknown as AnomalyAlert[]).sort(
              (a, b) => finiteNum(b.detectedAt, 0) - finiteNum(a.detectedAt, 0)
            ),
            aiAssessments: sortNewest((byKind.get('AI_ASSESSMENT') ?? []) as unknown as AiShoeAssessment[]),
            marketingAgentSettings:
              (configResults.get('marketingConfig')?.dataMap as MarketingAgentSettings | undefined) ?? undefined,
            marketingResearchJobs: sortNewest((byKind.get('MKT_JOB') ?? []) as unknown as MarketingResearchJob[]),
            marketingResearchSources: ((byKind.get('MKT_SOURCE') ?? []) as unknown as MarketingResearchSource[]).sort(
              (a, b) => finiteNum(b.accessedAt, 0) - finiteNum(a.accessedAt, 0)
            ),
            marketingReports: sortNewest((byKind.get('MKT_REPORT') ?? []) as unknown as MarketingReport[]),
            marketingInsights: sortNewest((byKind.get('MKT_INSIGHT') ?? []) as unknown as MarketingInsight[]),
            marketingRecommendations: sortNewest(
              (byKind.get('MKT_REC') ?? []) as unknown as MarketingRecommendation[]
            ),
            marketingCampaigns: sortNewest((byKind.get('MKT_CAMPAIGN') ?? []) as unknown as MarketingCampaignDraft[]),
            marketingExperiments: sortNewest((byKind.get('MKT_EXPERIMENT') ?? []) as unknown as MarketingExperiment[]),
            marketingAgentLogs: sortNewest((byKind.get('MKT_LOG') ?? []) as unknown as MarketingAgentLog[]),
          };
        })()
      : {}),
  };

  const pinRecords =
    role === 'OWNER'
      ? ((configResults.get('ownerPinRecords')?.itemsList ?? []) as unknown as PinRecordEntry[])
      : undefined;

  return {
    exportedAt: Date.now(),
    schemaVersion: 5,
    snapshot,
    pinRecords,
  };
}

const CHUNKABLE_STATE_ARRAY_KEYS: Array<keyof PersistedState> = [
  'orders',
  'shoes',
  'assignments',
  'customers',
  'workPhotos',
  'orderPhotos',
  'earnings',
  'payrolls',
  'payrollPayments',
  'adjustments',
  'qcInspections',
  'stageHistory',
  'notifications',
  'queueOverrides',
  'productionAuditLogs',
  'auditLogs',
  'operatingExpenses',
  'otherFinancialEntries',
  'financialSnapshots',
  'holdRequests',
  'reworkRecords',
  'inventoryMovements',
  'pairInventoryUsage',
  'paymentTransactions',
  'archiveBatches',
  'whatsappLogs',
  'googleSyncLogs',
  'cashTransactions',
  'financialBudgets',
  'budgetRevisions',
  'materialConsumptionRecords',
  'sopExecutionRecords',
  'deliveryJobs',
  'customerMemberships',
  'loyaltyTransactions',
  'customerFeedback',
  'referralRecords',
  'anomalyAlerts',
  'aiAssessments',
  'marketingResearchJobs',
  'marketingResearchSources',
  'marketingReports',
  'marketingInsights',
  'marketingRecommendations',
  'marketingCampaigns',
  'marketingExperiments',
  'marketingAgentLogs',
  'sopDocuments',
  'attendanceRateHistory',
  'workSchedules',
  'workScheduleAssignments',
  'holidayCalendar',
  'attendanceRecords',
  'attendanceLocationLogs',
  'attendanceLeaves',
  'attendanceCorrections',
  'attendancePenalties',
  'attendancePenaltyPayments',
  'attendanceMonthlyLocks',
  'kasDapurCategories',
  'kasDapurTransactions',
  'kasDapurAttachments',
  'kasDapurExpenseRequests',
  'kasDapurReconciliations',
];

const CHUNKABLE_KEY_SET = new Set<string>(CHUNKABLE_STATE_ARRAY_KEYS as string[]);

export interface ChunkedRestorePlan {
  basePayload: Record<string, unknown>;
  appendSlices: Array<Partial<PersistedState> & { mediaPayloads?: unknown[] }>;
  totalEstimatedBytes: number;
}

/**
 * Splits a multi-hundred-MB backup/cloud payload into a base payload (<= maxChunkBytes)
 * for `/api/backup/restore` and sequential append slices (each <= maxChunkBytes)
 * for `/api/backup/restore-append`, avoiding HTTP 413 limits (such as Cloud Run's 32 MiB ceiling)
 * and avoiding V8 `RangeError: Invalid string length` on huge single-payload JSON serialization.
 */
export function splitBackupPayloadIntoHttpChunks(
  rawPayload: unknown,
  maxChunkBytes = MAX_HTTP_RESTORE_CHUNK_BYTES
): ChunkedRestorePlan {
  if (!rawPayload || typeof rawPayload !== 'object') {
    return { basePayload: {}, appendSlices: [], totalEstimatedBytes: 0 };
  }

  const rootObj = rawPayload as Record<string, unknown>;
  const hasSnapshotWrapper =
    Boolean(rootObj.snapshot) && typeof rootObj.snapshot === 'object' && !Array.isArray(rootObj.snapshot);
  const sourceState = (hasSnapshotWrapper ? rootObj.snapshot : rootObj) as Record<string, unknown>;

  const baseState: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(sourceState)) {
    if (!CHUNKABLE_KEY_SET.has(k)) {
      baseState[k] = v;
    } else if (Array.isArray(v)) {
      baseState[k] = [];
    }
  }

  const rawMediaPayloads = Array.isArray(rootObj.mediaPayloads)
    ? rootObj.mediaPayloads
    : Array.isArray(sourceState.mediaPayloads)
      ? sourceState.mediaPayloads
      : [];

  const basePayload: Record<string, unknown> = hasSnapshotWrapper
    ? {
        ...rootObj,
        ...(Array.isArray(rootObj.mediaPayloads) ? { mediaPayloads: [] } : {}),
        snapshot: baseState,
      }
    : {
        ...baseState,
        ...(Array.isArray(sourceState.mediaPayloads) ? { mediaPayloads: [] } : {}),
      };

  let baseBytes = estimateUtf8Bytes(basePayload);
  let totalEstimatedBytes = baseBytes;
  const appendSlices: Array<Partial<PersistedState> & { mediaPayloads?: unknown[] }> = [];
  let currentSlice: Record<string, unknown[]> | null = null;
  let currentSliceBytes = 0;
  let currentSliceItemCount = 0;

  for (const key of CHUNKABLE_STATE_ARRAY_KEYS) {
    const rawArr = sourceState[key as string];
    if (!Array.isArray(rawArr) || rawArr.length === 0) continue;

    for (const item of rawArr) {
      const itemBytes = estimateUtf8Bytes(item) + 64;
      totalEstimatedBytes += itemBytes;

      if (appendSlices.length === 0 && !currentSlice && baseBytes + itemBytes <= maxChunkBytes) {
        (baseState[key as string] as unknown[]).push(item);
        baseBytes += itemBytes;
        continue;
      }

      if (currentSlice && currentSliceItemCount > 0 && currentSliceBytes + itemBytes > maxChunkBytes) {
        appendSlices.push(currentSlice as unknown as Partial<PersistedState> & { mediaPayloads?: unknown[] });
        currentSlice = null;
        currentSliceBytes = 0;
        currentSliceItemCount = 0;
      }

      if (!currentSlice) {
        currentSlice = {};
        currentSliceBytes = 64;
        currentSliceItemCount = 0;
      }
      if (!currentSlice[key as string]) {
        currentSlice[key as string] = [];
      }
      currentSlice[key as string].push(item);
      currentSliceBytes += itemBytes;
      currentSliceItemCount += 1;
    }
  }

  for (const mediaItem of rawMediaPayloads) {
    const itemBytes = estimateUtf8Bytes(mediaItem) + 64;
    totalEstimatedBytes += itemBytes;

    if (appendSlices.length === 0 && !currentSlice && baseBytes + itemBytes <= maxChunkBytes) {
      if (!Array.isArray(basePayload.mediaPayloads)) {
        basePayload.mediaPayloads = [];
      }
      (basePayload.mediaPayloads as unknown[]).push(mediaItem);
      baseBytes += itemBytes;
      continue;
    }

    if (currentSlice && currentSliceItemCount > 0 && currentSliceBytes + itemBytes > maxChunkBytes) {
      appendSlices.push(currentSlice as unknown as Partial<PersistedState> & { mediaPayloads?: unknown[] });
      currentSlice = null;
      currentSliceBytes = 0;
      currentSliceItemCount = 0;
    }

    if (!currentSlice) {
      currentSlice = {};
      currentSliceBytes = 64;
      currentSliceItemCount = 0;
    }
    if (!currentSlice.mediaPayloads) {
      currentSlice.mediaPayloads = [];
    }
    currentSlice.mediaPayloads.push(mediaItem);
    currentSliceBytes += itemBytes;
    currentSliceItemCount += 1;
  }

  if (currentSlice && currentSliceItemCount > 0) {
    appendSlices.push(currentSlice as unknown as Partial<PersistedState> & { mediaPayloads?: unknown[] });
  }

  return {
    basePayload,
    appendSlices,
    totalEstimatedBytes,
  };
}

// ============================================================================
// REAL-TIME CROSS-ROLE FIRESTORE PHOTO BACKUP & RECOVERY
// ============================================================================

const photoMissCache = new Map<string, number>();
const PHOTO_MISS_TTL_MS = 20_000;

/**
 * Saves ONLY a Cloud Storage for Firebase HTTPS download URL + structured metadata
 * into workshops/{workshopId}/photos/{docId}. NEVER shards Base64 images into Firestore.
 */
export async function pushPhotoToFirestoreImmediately(
  photo:
    | { kind: 'WORK'; item: WorkPhoto }
    | { kind: 'ORDER'; item: OrderPhoto },
  workshopId: string = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): Promise<boolean> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified || isFirestoreQuotaPaused()) {
    return false;
  }
  const httpsUrl = [
    photo.item.mediumUrl,
    photo.item.originalUrl,
    photo.item.thumbnailUrl,
    photo.item.imageDataUrl,
  ].find((u) => typeof u === 'string' && /^https:\/\//i.test(u.trim()));

  const inlineCandidate =
    photo.item.storageProvider !== 'FIREBASE_STORAGE' &&
    typeof photo.item.imageDataUrl === 'string' &&
    photo.item.imageDataUrl.startsWith('data:image/') &&
    photo.item.imageDataUrl.length <= MAX_FIRESTORE_PHOTO_CHARS
      ? photo.item.imageDataUrl
      : null;

  const preferredUrl = httpsUrl?.trim() || inlineCandidate;
  if (!preferredUrl) {
    return false;
  }

  const normalizedPhoto = {
    kind: photo.kind,
    item: {
      ...photo.item,
      imageDataUrl: preferredUrl,
    },
  } as typeof photo;

  const record = buildPhotoRecordFields(normalizedPhoto, workshopId, user.uid);
  if (!record) {
    return false;
  }

  const docId = String(record.id);
  const photoDocPath = `workshops/${workshopId}/photos/${docId}`;
  try {
    const ref = doc(db, 'workshops', workshopId, 'photos', docId);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const prev = existing.data() as Record<string, unknown>;
      const prevUrl = String(prev.imageDataUrl ?? '');
      const prevProvider = String(prev.storageProvider ?? '');
      const incomingIsFirebase = /^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com)\//i.test(
        String(record.imageDataUrl ?? '')
      );
      const prevIsFirebase =
        prevProvider === 'FIREBASE_STORAGE' &&
        /^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com)\//i.test(prevUrl);
      if (prevIsFirebase && incomingIsFirebase && prevUrl === record.imageDataUrl) {
        return true;
      }
      await setDoc(ref, {
        ...record,
        createdByUid: prev.createdByUid ?? record.createdByUid,
        createdAt: prev.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...record,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const rawId = photo.item.id || photo.item.photoId || '';
    if (rawId) photoMissCache.delete(rawId);
    return true;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExceeded(err);
      return false;
    }
    console.warn(`Firestore photo metadata save failed at ${photoDocPath}:`, err);
    return false;
  }
}

export async function deletePhotoFromFirestore(
  photoId: string,
  workshopId: string = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): Promise<boolean> {
  const cleanId = (photoId || '').trim();
  if (!cleanId) return false;
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified || isFirestoreQuotaPaused()) {
    return false;
  }
  const candidateDocIds = Array.from(
    new Set([
      toSafeFirestoreId(`op_${cleanId}`, 'op'),
      toSafeFirestoreId(`wp_${cleanId}`, 'wp'),
    ])
  );
  let deleted = false;
  for (const docId of candidateDocIds) {
    try {
      const ref = doc(db, 'workshops', workshopId, 'photos', docId);
      const snap = await getDoc(ref);
      if (!snap.exists()) continue;
      await deleteDoc(ref);
      deleted = true;
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExceeded(err);
        return deleted;
      }
    }
  }
  photoMissCache.delete(cleanId);
  return deleted;
}

/**
 * Looks up a photo by ID from workshops/{workshopId}/photos (trying both wp_ and op_ doc IDs)
 * and strictly validates sharded legacy image documents before returning.
 */
export async function fetchPhotoDataUrlFromFirestore(
  photoId: string,
  workshopId: string = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): Promise<string | null> {
  const cleanId = (photoId || '').trim();
  if (!cleanId) return null;
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified || isFirestoreQuotaPaused()) {
    return null;
  }
  const missAt = photoMissCache.get(cleanId);
  if (missAt && Date.now() - missAt < PHOTO_MISS_TTL_MS) {
    return null;
  }

  const candidateDocIds = Array.from(
    new Set([
      toSafeFirestoreId(`op_${cleanId}`, 'op'),
      toSafeFirestoreId(`wp_${cleanId}`, 'wp'),
      toSafeFirestoreId(`op_${cleanId}`, 'op').slice(0, 114),
      toSafeFirestoreId(`wp_${cleanId}`, 'wp').slice(0, 114),
    ])
  );

  for (const docId of candidateDocIds) {
    try {
      const snap = await getDoc(doc(db, 'workshops', workshopId, 'photos', docId));
      if (!snap.exists()) continue;
      const data = snap.data() as Record<string, unknown>;
      const kind = data.kind === 'ORDER' ? 'ORDER' : 'WORK';
      const tag = String(kind === 'WORK' ? data.docType ?? '' : data.photoType ?? '');
      const shardMatch = tag.match(/^SHARD:0:(\d+)$/);
      if (shardMatch) {
        const total = Number.parseInt(shardMatch[1], 10);
        const parts: string[] = [String(data.imageDataUrl ?? '')];
        let allPresent = Boolean(parts[0]);
        for (let i = 1; i < total; i += 1) {
          const partSnap = await getDoc(doc(db, 'workshops', workshopId, 'photos', `${docId}__s${i}`));
          if (!partSnap.exists()) {
            allPresent = false;
            break;
          }
          const slice = String(partSnap.data()?.imageDataUrl ?? '');
          if (!slice) {
            allPresent = false;
            break;
          }
          parts.push(slice);
        }
        if (!allPresent || parts.length !== total) {
          // Reject incomplete shard set rather than showing a corrupted image
          continue;
        }
        const joined = parts.join('');
        if (isCloudRenderablePhotoUrl(joined)) {
          photoMissCache.delete(cleanId);
          return joined;
        }
        continue;
      }
      const url = String(data.imageDataUrl ?? '');
      if (isCloudRenderablePhotoUrl(url)) {
        photoMissCache.delete(cleanId);
        return url;
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExceeded(err);
        return null;
      }
    }
  }

  photoMissCache.set(cleanId, Date.now());
  return null;
}

/**
 * Quota-safe bounded realtime listener for workshop photo metadata updates.
 * Fires only lightweight photo references (no binary blobs).
 */
export function subscribeWorkshopMediaMetadata(
  onUpdate: (photoIds: string[]) => void,
  workshopId: string = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): () => void {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified || isFirestoreQuotaPaused()) {
    return () => {};
  }
  const q = query(
    collection(db, 'workshops', workshopId, 'photos'),
    orderBy('updatedAt', 'desc'),
    limit(25)
  );
  const unsub = onSnapshot(
    q,
    (snap) => {
      if (snap.empty) return;
      const changedIds: string[] = [];
      for (const change of snap.docChanges()) {
        if (change.type === 'removed') continue;
        const rawId = change.doc.id.replace(/^(wp|op)_/, '').replace(/__s\d+$/, '');
        if (rawId) {
          photoMissCache.delete(rawId);
          changedIds.push(rawId);
        }
      }
      if (changedIds.length > 0) {
        onUpdate(Array.from(new Set(changedIds)));
      }
    },
    (err) => {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExceeded(err);
      }
    }
  );
  return unsub;
}

