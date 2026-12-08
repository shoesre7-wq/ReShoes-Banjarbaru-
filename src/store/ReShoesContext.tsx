import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createDefaultOwnerTarget,
  createDefaultPrinterSettings,
  createDefaultServiceTemplates,
  createDefaultSystemSettings,
  createDefaultTechnicians,
  createDefaultWhatsAppTemplates,
  createDefaultWorkshopMembers,
  DEFAULT_INVENTORY_ITEMS,
  RESHOES_MASTER_CATALOG,
} from '../data/masterData';
import {
  computeFullAnalytics,
  buildAiPromptSummary,
  OwnerFinancialAnalytics,
} from '../domain/financialEngine';
import {
  AppearanceMode,
  AppRole,
  AppScreenId,
  ArchiveBatch,
  AuditLog,
  Customer,
  DryRunResetSummary,
  FinancialAdjustment,
  FinancialPeriodFilter,
  FinancialPeriodSnapshot,
  GoogleSyncLog,
  HoldRequest,
  InventoryItem,
  InventoryMovement,
  InventoryMovementType,
  MasterServiceItem,
  NewShoeInput,
  OperatingExpense,
  OpexStatus,
  Order,
  OrderPhoto,
  OrderPhotoDocType,
  OrderStatus,
  OrderUpdateInput,
  OtherFinancialEntry,
  OwnerFinancialTarget,
  PairInventoryUsageStatus,
  Partner,
  PayrollStatus,
  PersistedState,
  PhotoType,
  PosOrderBillingInput,
  PrinterReceiptSettings,
  ProductionAuditLog,
  ProductionNotification,
  ProductionQueueOverride,
  QcInspection,
  ReworkDefectCategory,
  ReworkRecord,
  ServiceTemplate,
  Shoe,
  ShoeQueueStatus,
  ShoeStageEditItem,
  StageProgressHistory,
  SystemSettings,
  Technician,
  TechnicianEarning,
  WhatsAppDeliveryStatus,
  WhatsAppMessageLog,
  WhatsAppTemplate,
  WorkAssignment,
  WorkPhoto,
  WorkshopInvite,
  WorkshopMember,
} from '../types/models';
import {
  computeIntegrityHash,
  generateId,
} from '../utils/formatters';
import {
  ConnectedGmailState,
  connectPhoneGmailAccount,
  disconnectPhoneGmailAccount,
  firebaseAuth,
  getCurrentGmailLoginProof,
  subscribeGmailAuthState,
} from '../services/gmailAuth';
import {
  deleteOrderDocsFromFirestore,
  fetchWorkshopCloudMeta,
  FIRESTORE_QUOTA_UPGRADE_URL,
  isFirestoreQuotaError,
  loadBackupPayloadFromFirestore,
  PinRecordEntry,
  resetFirestoreSyncCache,
  syncWorkshopStateToFirestore,
  testFirestoreConnection,
} from '../services/firestoreSync';

export type AiNarrativeState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; text: string; generatedAt: number }
  | { status: 'error'; message: string };

export type RealtimeConnectionStatus = 'online' | 'reconnecting' | 'offline';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export type DeltaSnapshotPayload = Partial<PersistedState> & {
  serverTimestamp?: number;
  stateVersion?: number;
  isPartialSnapshot?: boolean;
  isRowPatchSnapshot?: boolean;
  baseStateVersion?: number;
  ordersPatch?: Order[];
  shoesPatch?: Shoe[];
  assignmentsPatch?: WorkAssignment[];
  notificationsPatch?: ProductionNotification[];
  stageHistoryPatch?: StageProgressHistory[];
  queueOverridesPatch?: ProductionQueueOverride[];
  productionAuditLogsPatch?: ProductionAuditLog[];
  auditLogsPatch?: AuditLog[];
  qcInspectionsPatch?: QcInspection[];
  earningsPatch?: TechnicianEarning[];
  reworkRecordsPatch?: ReworkRecord[];
  holdRequestsPatch?: HoldRequest[];
  addedWorkPhoto?: WorkPhoto;
  addedOrderPhotos?: OrderPhoto[];
};

function mergeById<T extends { id: string }>(
  existing: T[],
  patch: T[] | undefined,
  opts?: { prepend?: boolean; limit?: number }
): T[] {
  if (!patch || patch.length === 0) return existing;
  const patchMap = new Map<string, T>();
  for (const item of patch) {
    patchMap.set(item.id, item);
  }
  const updated = existing.map((item) => {
    const next = patchMap.get(item.id);
    if (next) {
      patchMap.delete(item.id);
      return next;
    }
    return item;
  });
  const newItems = Array.from(patchMap.values());
  const combined =
    newItems.length > 0
      ? opts?.prepend
        ? [...newItems, ...updated]
        : [...updated, ...newItems]
      : updated;
  return opts?.limit && combined.length > opts.limit ? combined.slice(0, opts.limit) : combined;
}

export type { PersistedState } from '../types/models';

const STORAGE_KEY = 'reshoes_web_state_v2';
const SERVER_URL_STORAGE_KEY = 'reshoes_server_url';
const FALLBACK_SHARED_APP_URL = 'https://ais-pre-m2xegghi5nketrtw2oka5z-149422170415.asia-northeast1.run.app';
const RETIRED_APK_SERVER_URLS = new Set([
  'https://ais-pre-qjrxsvawvlqqfnndhqxwm3-491326563806.asia-northeast1.run.app',
]);

function getBridgeDefaultServerUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const win = window as unknown as {
      __RESHOES_DEFAULT_SERVER_URL__?: string;
      __RESHOES_NET_BRIDGE__?: { getDefaultServerUrl?: () => string };
    };
    const fromBridge = win.__RESHOES_NET_BRIDGE__?.getDefaultServerUrl?.() || '';
    const fromGlobal = win.__RESHOES_DEFAULT_SERVER_URL__ || '';
    return (fromBridge || fromGlobal).trim();
  } catch {
    return '';
  }
}

export function getDefaultApkServerUrl(): string {
  const configured = (import.meta.env.VITE_SERVER_URL || getBridgeDefaultServerUrl() || FALLBACK_SHARED_APP_URL).trim();
  return normalizeServerBaseUrl(configured) || FALLBACK_SHARED_APP_URL;
}

export const DEFAULT_APK_SERVER_URL = (
  import.meta.env.VITE_SERVER_URL ||
  FALLBACK_SHARED_APP_URL
).trim();

function detectStandaloneShell(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return (
    host === 'appassets.androidplatform.net' ||
    window.location.protocol === 'file:' ||
    Boolean((window as unknown as { __RESHOES_NATIVE_APK__?: boolean }).__RESHOES_NATIVE_APK__)
  );
}

export function normalizeServerBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  let withScheme = trimmed;
  if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(withScheme)) {
    const isLocalOrIp =
      /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(
        withScheme
      ) || /^[^/]+:\d+(\/|$)/.test(withScheme);
    withScheme = `${isLocalOrIp ? 'http' : 'https'}://${withScheme}`;
  }
  try {
    const parsed = new URL(withScheme);
    let pathname = parsed.pathname.replace(/\/+$/, '');
    pathname = pathname.replace(/\/index\.html$/i, '');
    if (/\/api(\/.*)?$/i.test(pathname)) {
      pathname = pathname.replace(/\/api(\/.*)?$/i, '');
    }
    return `${parsed.origin}${pathname}`;
  } catch {
    return withScheme.split(/[?#]/)[0].replace(/\/index\.html$/i, '').replace(/\/+$/, '');
  }
}

function buildHealth404Error(targetBase: string, responseSnippet = ''): string {
  const isAiStudioSharedHost = /^https:\/\/ais-pre-[^/]+\.run\.app$/i.test(targetBase);
  if (isAiStudioSharedHost || /page not found/i.test(responseSnippet)) {
    return 'Server merespons HTTP 404 pada /api/health. URL Shared App ReShoes belum dipublikasikan/diaktifkan (klik Share / Publish di AI Studio), atau arahkan APK ke server Cloud Run / IP lokal workshop (mis. http://192.168.1.10:3000).';
  }
  return 'Server merespons HTTP 404 pada /api/health. Pastikan URL mengarah ke server Node/Express ReShoes yang aktif dan bukan halaman statis.';
}

function loadInitialServerUrl(): string {
  const defaultUrl = getDefaultApkServerUrl();
  try {
    const saved = localStorage.getItem(SERVER_URL_STORAGE_KEY);
    if (saved !== null && saved.trim() !== '') {
      const normalized = normalizeServerBaseUrl(saved);
      if (RETIRED_APK_SERVER_URLS.has(normalized)) {
        if (detectStandaloneShell() && defaultUrl) {
          localStorage.setItem(SERVER_URL_STORAGE_KEY, defaultUrl);
          return defaultUrl;
        }
        localStorage.removeItem(SERVER_URL_STORAGE_KEY);
        return '';
      }
      return normalized;
    }
  } catch {
    // Ignore storage read errors
  }
  return detectStandaloneShell() && defaultUrl ? defaultUrl : '';
}

function createInitialPersistedState(): PersistedState {
  const now = Date.now();
  return {
    activeMemberId: null,
    appearanceMode: 'dark',
    settings: createDefaultSystemSettings(now),
    members: createDefaultWorkshopMembers(now),
    invites: [],
    technicians: createDefaultTechnicians(now),
    templates: createDefaultServiceTemplates(now),
    catalogItems: [...RESHOES_MASTER_CATALOG],
    inventoryItems: [...DEFAULT_INVENTORY_ITEMS],
    inventoryMovements: [],
    customers: [],
    partners: [],
    pairInventoryUsage: [],
    paymentTransactions: [],
    holdRequests: [],
    reworkRecords: [],
    googleSyncLogs: [],
    orders: [],
    shoes: [],
    assignments: [],
    workPhotos: [],
    orderPhotos: [],
    qcInspections: [],
    earnings: [],
    payrolls: [],
    payrollPayments: [],
    adjustments: [],
    archiveBatches: [],
    auditLogs: [],
    operatingExpenses: [],
    otherFinancialEntries: [],
    ownerTarget: createDefaultOwnerTarget(now),
    financialSnapshots: [],
    printerSettings: createDefaultPrinterSettings(now),
    whatsappTemplates: createDefaultWhatsAppTemplates(now),
    whatsappLogs: [],
    stageHistory: [],
    notifications: [],
    queueOverrides: [],
    productionAuditLogs: [],
  };
}

function loadInitialState(): PersistedState {
  try {
    try {
      localStorage.removeItem('reshoes_active_member');
    } catch {
      // Ignore cleanup errors
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialPersistedState();
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const defaults = createInitialPersistedState();
    const sanitizedMembers = (parsed.members?.length ? parsed.members : defaults.members).map((m) => {
      const { pinCode: _omit, ...rest } = m;
      void _omit;
      return rest as WorkshopMember;
    });
    return {
      ...defaults,
      ...parsed,
      // Enforce PIN login every browser session; never restore activeMemberId from localStorage
      activeMemberId: null,
      settings: { ...defaults.settings, ...(parsed.settings ?? {}) },
      ownerTarget: { ...defaults.ownerTarget, ...(parsed.ownerTarget ?? {}) },
      printerSettings: { ...defaults.printerSettings, ...(parsed.printerSettings ?? {}) },
      templates: parsed.templates?.length ? parsed.templates : defaults.templates,
      catalogItems: parsed.catalogItems?.length ? parsed.catalogItems : defaults.catalogItems,
      inventoryItems: parsed.inventoryItems?.length ? parsed.inventoryItems : defaults.inventoryItems,
      whatsappTemplates: parsed.whatsappTemplates?.length ? parsed.whatsappTemplates : defaults.whatsappTemplates,
      members: sanitizedMembers,
      technicians: parsed.technicians?.length ? parsed.technicians : defaults.technicians,
      customers: parsed.customers ?? [],
      partners: parsed.partners ?? [],
      pairInventoryUsage: parsed.pairInventoryUsage ?? [],
      paymentTransactions: parsed.paymentTransactions ?? [],
      holdRequests: parsed.holdRequests ?? [],
      reworkRecords: parsed.reworkRecords ?? [],
      googleSyncLogs: parsed.googleSyncLogs ?? [],
      notifications: parsed.notifications ?? [],
      queueOverrides: parsed.queueOverrides ?? [],
      productionAuditLogs: parsed.productionAuditLogs ?? [],
    };
  } catch {
    return createInitialPersistedState();
  }
}

export interface DatabasePersistenceInfo {
  engine: string;
  schemaVersion: number;
  persistentFile: boolean;
  needsCloudRestore?: boolean;
  backupsCount: number;
  lastBackupAt: number | null;
  counts: {
    orders: number;
    shoes: number;
    assignments: number;
    customers: number;
    earnings: number;
  };
}

export interface FirestoreSyncStatusInfo {
  status: 'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'auth_required';
  lastSyncedAt: number | null;
  cloudOrdersCount: number;
  cloudShoesCount: number;
  cloudRevision: number;
  error: string | null;
  quotaUrl?: string | null;
  skippedPhotosCount?: number;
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
  maskedUrl: string | null;
  tableName: string;
  reachable: boolean;
  error?: string;
  needsTableSetup?: boolean;
  backups: SupabaseBackupSummary[];
  setupSql?: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

interface ReShoesContextValue {
  state: PersistedState;
  activeMember: WorkshopMember | null;
  activeTechnician: Technician | null;
  isManager: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  isTechnician: boolean;
  currentScreen: AppScreenId;
  setCurrentScreen: (screen: AppScreenId) => void;
  highlightedShoeId: string | null;
  setHighlightedShoeId: (shoeId: string | null) => void;
  connectionStatus: RealtimeConnectionStatus;
  lastSyncedAt: number | null;
  serverUrl: string;
  defaultApkServerUrl: string;
  isStandaloneApp: boolean;
  ownerInitialized: boolean;
  isOwnerSession: boolean;
  ownerMemberId: string | null;
  authToken: string | null;
  isSyncing: boolean;
  firestoreSyncStatus: FirestoreSyncStatusInfo;
  needsCloudRestore: boolean;
  syncNowToFirestore: (forceFull?: boolean) => Promise<ActionResult>;
  restoreFromFirestoreCloud: () => Promise<ActionResult>;
  refreshFirestoreSummary: () => Promise<void>;
  setServerUrl: (url: string) => string;
  resetServerUrlToDefault: () => string;
  testServerConnection: (candidateUrl?: string) => Promise<{ ok: boolean; latencyMs?: number; normalizedUrl?: string; error?: string }>;
  refreshFromServer: (manual?: boolean) => Promise<void>;
  toasts: ToastItem[];
  showToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;

  setAppearanceMode: (mode: AppearanceMode) => void;

  setupInitialOwnerPin: (pin: string) => Promise<ActionResult>;
  connectedGmail: ConnectedGmailState;
  connectAndLoginWithGmail: (forcePickAccount?: boolean) => Promise<ActionResult>;
  disconnectGmailAccount: () => Promise<void>;
  loginWithEmail: (email: string) => Promise<ActionResult>;
  switchToMember: (targetMemberId: string) => Promise<ActionResult>;
  returnToOwner: () => Promise<ActionResult>;
  loginAsMember: (memberId: string, pinAttempt: string) => Promise<ActionResult>;
  logout: () => void;
  setMemberPin: (targetMemberId: string, pin: string) => Promise<ActionResult>;
  createWorkshopMember: (payload: {
    id?: string;
    email: string;
    displayName: string;
    role: AppRole;
    slotCode: string;
    linkedTechnicianId?: string | null;
    pin?: string;
    active?: boolean;
  }) => Promise<ActionResult>;
  createEmailInvite: (payload: {
    email: string;
    displayName: string;
    role: AppRole;
    slotCode?: string;
    linkedTechnicianId?: string | null;
    activateImmediately?: boolean;
  }) => Promise<ActionResult>;
  revokeEmailInvite: (inviteId: string) => Promise<ActionResult>;
  inviteWorkshopMember: (payload: {
    email: string;
    displayName: string;
    role: AppRole;
    slotCode: string;
    linkedTechnicianId?: string | null;
    pinCode?: string;
    activateImmediately?: boolean;
  }) => Promise<ActionResult>;
  toggleMemberActive: (memberId: string) => Promise<ActionResult>;
  deleteInvite: (inviteId: string) => void;
  deleteMember: (memberId: string) => void;

  createOrderWithShoes: (params: {
    idempotencyKey?: string;
    customerName: string;
    customerPhone?: string;
    notes?: string;
    deadlineHours?: number;
    deadlineDays?: number;
    shoes: NewShoeInput[];
    billing: PosOrderBillingInput;
    initialPhotos?: Array<{
      dataUrl: string;
      sizeBytes: number;
      docType: OrderPhotoDocType;
      caption?: string;
      targetShoeIndex?: number | null;
      isPrimary?: boolean;
    }>;
  }) => Promise<{
    ok: boolean;
    order?: Order;
    shoes?: Shoe[];
    deduplicated?: boolean;
    verifiedAfterTimeout?: boolean;
    isNetworkTimeout?: boolean;
    error?: string;
  }>;
  recordOrderPosPayment: (orderId: string, additionalPaidRp: number, method: string, notes?: string) => Promise<ActionResult>;
  reverseOrderPayment: (params: {
    orderId: string;
    transactionId: string;
    reason: string;
    mode?: 'REFUND' | 'REVERSAL';
  }) => Promise<ActionResult>;
  updateShoeFinancials: (shoeId: string, posPriceRp: number, directMaterialCostRp: number) => Promise<void>;
  updateShoeDeadline: (params: { shoeId: string; deadlineMillis: number; reason?: string }) => Promise<ActionResult>;
  addPairInventoryUsage: (params: {
    shoeId: string;
    inventoryItemId: string;
    quantityUsed: number;
    unit?: string;
    status?: PairInventoryUsageStatus;
    notes?: string;
  }) => Promise<ActionResult>;
  updatePairInventoryUsageStatus: (params: {
    usageId: string;
    status: PairInventoryUsageStatus;
    notes?: string;
  }) => Promise<ActionResult>;
  upsertCustomer: (customer: Partial<Customer> & { name: string }) => Promise<{ ok: boolean; customer?: Customer; error?: string }>;
  deleteCustomer: (customerId: string) => Promise<ActionResult>;
  upsertPartner: (partner: Partial<Partner> & { partnerName: string }) => Promise<{ ok: boolean; partner?: Partner; error?: string }>;
  deletePartner: (partnerId: string) => Promise<ActionResult>;
  requestHold: (params: { shoeId: string; reason: string; requestedDurationMinutes: number }) => Promise<ActionResult>;
  reviewHoldRequest: (params: { requestId: string; decision: 'APPROVED' | 'REJECTED'; reviewNotes?: string }) => Promise<ActionResult>;
  addGoogleSyncLog: (entry: Omit<GoogleSyncLog, 'id' | 'actorId' | 'actorName' | 'createdAt'>) => Promise<void>;
  addPhotosToOrder: (
    orderId: string,
    photos: Array<{
      dataUrl: string;
      sizeBytes: number;
      docType: OrderPhotoDocType;
      caption?: string;
      shoeId?: string | null;
    }>
  ) => Promise<void>;
  deleteOrder: (orderId: string) => Promise<void>;
  updateOrderStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  updateOrderDetails: (orderId: string, input: OrderUpdateInput) => Promise<ActionResult>;
  updateShoeStages: (shoeId: string, stages: ShoeStageEditItem[]) => Promise<ActionResult>;

  claimAssignment: (assignmentId: string, technicianId?: string) => Promise<ActionResult>;
  startAssignment: (assignmentId: string) => Promise<ActionResult>;
  uploadWorkPhoto: (params: {
    assignmentId: string;
    photoType: PhotoType;
    imageDataUrl: string;
    fileSizeBytes: number;
    caption?: string;
  }) => Promise<ActionResult>;
  submitToQc: (assignmentId: string, workNotes: string) => Promise<{ ok: boolean; autoApproved?: boolean; error?: string }>;
  reassignAssignment: (assignmentId: string, technicianId: string, reason?: string) => Promise<ActionResult>;
  processQcInspection: (params: {
    assignmentId: string;
    approved: boolean;
    notes?: string;
    rejectionReason?: string;
    targetStageId?: string;
    defectCategory?: ReworkDefectCategory;
    additionalMaterialCostRp?: number;
    additionalLaborCostRp?: number;
  }) => Promise<ActionResult>;

  supervisorOverrideQueue: (params: { assignmentId: string; newQueueNumber: number; reason: string }) => Promise<ActionResult>;
  supervisorHoldRelease: (params: { shoeId: string; queueStatus: ShoeQueueStatus; reason: string }) => Promise<ActionResult>;

  myNotifications: ProductionNotification[];
  unreadNotificationCount: number;
  markNotificationsRead: (notificationIds?: string[]) => Promise<void>;
  scanOverdueAlerts: () => Promise<void>;

  generateMonthlyPayroll: (periodMonth: string) => void;
  advancePayrollStatus: (payrollId: string, nextStatus: PayrollStatus) => void;
  addFinancialAdjustment: (payrollId: string, amountRp: number, reason: string) => void;
  recordPayrollPayment: (params: {
    payrollId: string;
    amountRp: number;
    method: string;
    referenceNote?: string;
    receiptImageDataUrl?: string | null;
  }) => void;
  updatePayroll: (
    payrollId: string,
    patch: {
      grossEarningsRp?: number;
      adjustmentTotalRp?: number;
      stageCount?: number;
      totalPaidRp?: number;
      status?: PayrollStatus;
      reason?: string;
    }
  ) => Promise<ActionResult>;
  updateTechnicianEarning: (earningId: string, amountRp: number, reason?: string) => Promise<ActionResult>;
  resetPayroll: (payrollId: string, mode?: 'RECALCULATE' | 'DELETE') => Promise<ActionResult>;
  resetPeriodPayroll: (periodMonth: string) => Promise<ActionResult>;

  saveServiceTemplate: (template: ServiceTemplate, syncActiveRates?: boolean) => Promise<ActionResult>;
  syncActiveRates: (reason?: string) => Promise<{ ok: boolean; updatedCount?: number; error?: string }>;
  saveCatalogItem: (item: MasterServiceItem) => void;
  deleteCatalogItem: (catalogCode: string) => void;
  saveInventoryItem: (item: InventoryItem) => void;
  recordInventoryMovement: (params: {
    itemId: string;
    movementType: InventoryMovementType;
    quantity: number;
    unitCostRp?: number;
    notes?: string;
  }) => void;
  deleteInventoryItem: (itemId: string) => void;
  saveTechnician: (tech: Technician) => Promise<void>;
  updateSystemSettings: (patch: Partial<SystemSettings>) => Promise<void>;

  savePrinterSettings: (settings: PrinterReceiptSettings) => void;
  saveWhatsAppTemplate: (template: WhatsAppTemplate) => void;
  recordWhatsAppLog: (log: Omit<WhatsAppMessageLog, 'id' | 'createdAt' | 'sentById' | 'sentByName'>) => void;
  approvePendingWhatsAppLog: (logId: string) => void;

  computeDryRunSummary: () => DryRunResetSummary;
  generateArchiveBatch: (startMonth: string, endMonth: string) => ArchiveBatch | null;
  verifyArchiveBatch: (batchId: string) => void;
  approveArchiveBatch: (batchId: string) => void;
  executeArchiveReset: (batchId: string) => void;
  executeMonthlyBatchReset: (orderIds: string[]) => void;

  ownerPeriodFilter: FinancialPeriodFilter;
  setOwnerPeriodFilter: (f: FinancialPeriodFilter) => void;
  ownerCustomStartMillis: number | null;
  ownerCustomEndMillis: number | null;
  setOwnerCustomRange: (start: number | null, end: number | null) => void;
  ownerAnalytics: OwnerFinancialAnalytics;
  saveOpex: (opex: Omit<OperatingExpense, 'id' | 'createdAt' | 'updatedAt' | 'createdById' | 'createdByName'> & { id?: string }) => void;
  updateOpexStatus: (opexId: string, status: OpexStatus) => void;
  deleteOpex: (opexId: string) => void;
  saveOwnerTarget: (target: Partial<OwnerFinancialTarget>) => void;
  saveOtherFinancialEntry: (entry: Omit<OtherFinancialEntry, 'id' | 'createdAt' | 'createdById' | 'createdByName'> & { id?: string }) => void;
  deleteOtherFinancialEntry: (entryId: string) => void;
  lockFinancialSnapshot: () => void;
  aiNarrativeState: AiNarrativeState;
  runAiFinancialAnalysis: () => Promise<void>;

  getDatabasePersistenceInfo: () => Promise<{ ok: boolean; info?: DatabasePersistenceInfo; error?: string }>;
  createDatabaseBackupCheckpoint: () => Promise<{ ok: boolean; backupFile?: string | null; info?: DatabasePersistenceInfo; error?: string }>;
  exportDatabaseBackup: () => Promise<{ ok: boolean; backup?: unknown; error?: string }>;
  restoreDatabaseBackup: (payload: unknown) => Promise<ActionResult>;
  getSupabaseBackupStatus: () => Promise<{ ok: boolean; status?: SupabaseBackupStatusInfo; error?: string }>;
  pushSupabaseBackup: (label?: string) => Promise<{ ok: boolean; backup?: SupabaseBackupSummary; status?: SupabaseBackupStatusInfo; error?: string; needsTableSetup?: boolean }>;
  restoreFromSupabaseBackup: (backupId: string) => Promise<ActionResult>;

  loadDemoWorkshopData: (forceOverwrite?: boolean) => Promise<void>;
  loadFullMonthSimulationData: (forceOverwrite?: boolean, days?: number) => Promise<ActionResult>;
  clearAllOperationalData: () => Promise<void>;
}

const ReShoesContext = createContext<ReShoesContextValue | null>(null);

export const ReShoesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(() => loadInitialState());
  const [currentScreen, setCurrentScreen] = useState<AppScreenId>('dashboard');
  const [highlightedShoeId, setHighlightedShoeId] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<RealtimeConnectionStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [ownerPeriodFilter, setOwnerPeriodFilter] = useState<FinancialPeriodFilter>('THIS_MONTH');
  const [ownerCustomStartMillis, setOwnerCustomStartMillis] = useState<number | null>(null);
  const [ownerCustomEndMillis, setOwnerCustomEndMillis] = useState<number | null>(null);
  const [aiNarrativeState, setAiNarrativeState] = useState<AiNarrativeState>({ status: 'idle' });
  const [serverUrl, setServerUrlState] = useState<string>(() => loadInitialServerUrl());
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [ownerInitialized, setOwnerInitialized] = useState<boolean>(true);
  const [isOwnerSession, setIsOwnerSession] = useState<boolean>(false);
  const [ownerMemberId, setOwnerMemberId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [needsCloudRestore, setNeedsCloudRestore] = useState<boolean>(false);
  const [firestoreSyncStatus, setFirestoreSyncStatus] = useState<FirestoreSyncStatusInfo>({
    status: 'idle',
    lastSyncedAt: null,
    cloudOrdersCount: 0,
    cloudShoesCount: 0,
    cloudRevision: 0,
    error: null,
    quotaUrl: null,
    skippedPhotosCount: 0,
  });
  const [connectedGmail, setConnectedGmail] = useState<ConnectedGmailState>({
    connected: false,
    email: null,
    displayName: null,
    photoUrl: null,
    source: null,
    checking: true,
  });
  const isStandaloneApp = useMemo(() => detectStandaloneShell(), []);

  useEffect(() => {
    return subscribeGmailAuthState((nextGmail) => {
      setConnectedGmail(nextGmail);
    });
  }, []);

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const serverUrlRef = useRef(serverUrl);
  useEffect(() => {
    serverUrlRef.current = serverUrl;
  }, [serverUrl]);

  const authTokenRef = useRef<string | null>(authToken);
  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  const lastLocalMutationAtRef = useRef<number>(0);
  const lastFocusSyncAtRef = useRef<number>(0);
  const lastAppliedStateVersionRef = useRef<number>(0);
  const lastSnapshotReceivedAtRef = useRef<number>(0);
  const refreshFromServerRef = useRef<((manual?: boolean) => Promise<void>) | null>(null);
  const pendingGapResyncRef = useRef<boolean>(false);
  const inFlightOrderKeysRef = useRef<Set<string>>(new Set());
  const cloudSyncInFlightRef = useRef<boolean>(false);
  const autoRestoreRunningRef = useRef<boolean>(false);
  const cloudRestoreAttemptedKeyRef = useRef<string | null>(null);
  const cloudWarnedMemberRef = useRef<string | null>(null);
  const cachedPinRecordsRef = useRef<{ pinSig: string; records: PinRecordEntry[] } | null>(null);

  const showToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const buildApiUrl = useCallback((path: string) => {
    const base = normalizeServerBaseUrl(serverUrlRef.current);
    return base ? `${base}${path}` : path;
  }, []);

  const buildWsUrl = useCallback(() => {
    const base = normalizeServerBaseUrl(serverUrlRef.current);
    if (base) {
      return `${base.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:')}/ws`;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }, []);

  const clearSessionState = useCallback(() => {
    authTokenRef.current = null;
    lastAppliedStateVersionRef.current = 0;
    lastSnapshotReceivedAtRef.current = 0;
    setAuthToken(null);
    setIsOwnerSession(false);
    setOwnerMemberId(null);
    setState((prev) => ({ ...prev, activeMemberId: null }));
    setAiNarrativeState({ status: 'idle' });
    setCurrentScreen('dashboard');
  }, []);

  const applyServerSnapshot = useCallback(
    (snapshot: DeltaSnapshotPayload, options?: { force?: boolean }) => {
      if (
        !options?.force &&
        typeof snapshot.stateVersion === 'number' &&
        snapshot.stateVersion > 0 &&
        snapshot.stateVersion <= lastAppliedStateVersionRef.current
      ) {
        return;
      }
      const prevVersion = lastAppliedStateVersionRef.current;
      const hasVersionGap =
        !options?.force &&
        Boolean(snapshot.isRowPatchSnapshot) &&
        prevVersion > 0 &&
        typeof snapshot.baseStateVersion === 'number' &&
        snapshot.baseStateVersion > prevVersion;

      if (typeof snapshot.stateVersion === 'number' && snapshot.stateVersion > lastAppliedStateVersionRef.current) {
        lastAppliedStateVersionRef.current = snapshot.stateVersion;
      }
      lastSnapshotReceivedAtRef.current = Date.now();
      setState((prev) => {
        const nextOrders = snapshot.ordersPatch
          ? mergeById(prev.orders, snapshot.ordersPatch, { prepend: true })
          : snapshot.orders ?? prev.orders;
        const nextShoes = snapshot.shoesPatch
          ? mergeById(prev.shoes, snapshot.shoesPatch)
          : snapshot.shoes ?? prev.shoes;
        const nextAssignments = snapshot.assignmentsPatch
          ? mergeById(prev.assignments, snapshot.assignmentsPatch)
          : snapshot.assignments ?? prev.assignments;
        const nextNotifications = snapshot.notificationsPatch
          ? mergeById(prev.notifications, snapshot.notificationsPatch, { prepend: true, limit: 300 })
          : snapshot.notifications ?? prev.notifications;
        const nextStageHistory = snapshot.stageHistoryPatch
          ? mergeById(prev.stageHistory, snapshot.stageHistoryPatch, { prepend: true, limit: 400 })
          : snapshot.stageHistory ?? prev.stageHistory;
        const nextQueueOverrides = snapshot.queueOverridesPatch
          ? mergeById(prev.queueOverrides, snapshot.queueOverridesPatch, { prepend: true, limit: 200 })
          : snapshot.queueOverrides ?? prev.queueOverrides;
        const nextProdAudits = snapshot.productionAuditLogsPatch
          ? mergeById(prev.productionAuditLogs, snapshot.productionAuditLogsPatch, { prepend: true, limit: 300 })
          : snapshot.productionAuditLogs ?? prev.productionAuditLogs;
        const nextAuditLogs = snapshot.auditLogsPatch
          ? mergeById(prev.auditLogs, snapshot.auditLogsPatch, { prepend: true, limit: 500 })
          : snapshot.auditLogs ?? prev.auditLogs;
        const nextQcInspections = snapshot.qcInspectionsPatch
          ? mergeById(prev.qcInspections, snapshot.qcInspectionsPatch, { prepend: true, limit: 400 })
          : snapshot.qcInspections ?? prev.qcInspections;
        const nextEarnings = snapshot.earningsPatch
          ? mergeById(prev.earnings, snapshot.earningsPatch, { prepend: true })
          : snapshot.earnings ?? prev.earnings;
        const nextReworkRecords = snapshot.reworkRecordsPatch
          ? mergeById(prev.reworkRecords, snapshot.reworkRecordsPatch, { prepend: true })
          : snapshot.reworkRecords ?? prev.reworkRecords;
        const nextHoldRequests = snapshot.holdRequestsPatch
          ? mergeById(prev.holdRequests, snapshot.holdRequestsPatch, { prepend: true })
          : snapshot.holdRequests ?? prev.holdRequests;
        const nextWorkPhotos = snapshot.addedWorkPhoto
          ? mergeById(prev.workPhotos, [snapshot.addedWorkPhoto], { prepend: true })
          : snapshot.workPhotos ?? prev.workPhotos;
        const nextOrderPhotos =
          snapshot.addedOrderPhotos && snapshot.addedOrderPhotos.length > 0
            ? mergeById(prev.orderPhotos, snapshot.addedOrderPhotos, { prepend: true })
            : snapshot.orderPhotos ?? prev.orderPhotos;

        return {
          ...prev,
          settings: snapshot.settings ?? prev.settings,
          members: snapshot.members ?? prev.members,
          invites: snapshot.invites ?? prev.invites,
          technicians: snapshot.technicians ?? prev.technicians,
          templates: snapshot.templates ?? prev.templates,
          catalogItems: snapshot.catalogItems ?? prev.catalogItems,
          inventoryItems: snapshot.inventoryItems ?? prev.inventoryItems,
          inventoryMovements: snapshot.inventoryMovements ?? prev.inventoryMovements,
          customers: snapshot.customers ?? prev.customers,
          partners: snapshot.partners ?? prev.partners,
          pairInventoryUsage: snapshot.pairInventoryUsage ?? prev.pairInventoryUsage,
          paymentTransactions: snapshot.paymentTransactions ?? prev.paymentTransactions,
          holdRequests: nextHoldRequests,
          reworkRecords: nextReworkRecords,
          googleSyncLogs: snapshot.googleSyncLogs ?? prev.googleSyncLogs,
          orders: nextOrders,
          shoes: nextShoes,
          assignments: nextAssignments,
          workPhotos: nextWorkPhotos,
          orderPhotos: nextOrderPhotos,
          qcInspections: nextQcInspections,
          earnings: nextEarnings,
          payrolls: snapshot.payrolls ?? prev.payrolls,
          payrollPayments: snapshot.payrollPayments ?? prev.payrollPayments,
          adjustments: snapshot.adjustments ?? prev.adjustments,
          archiveBatches: snapshot.archiveBatches ?? prev.archiveBatches,
          auditLogs: nextAuditLogs,
          operatingExpenses: snapshot.operatingExpenses ?? prev.operatingExpenses,
          otherFinancialEntries: snapshot.otherFinancialEntries ?? prev.otherFinancialEntries,
          ownerTarget: snapshot.ownerTarget ?? prev.ownerTarget,
          financialSnapshots: snapshot.financialSnapshots ?? prev.financialSnapshots,
          printerSettings: snapshot.printerSettings ?? prev.printerSettings,
          whatsappTemplates: snapshot.whatsappTemplates ?? prev.whatsappTemplates,
          whatsappLogs: snapshot.whatsappLogs ?? prev.whatsappLogs,
          stageHistory: nextStageHistory,
          notifications: nextNotifications,
          queueOverrides: nextQueueOverrides,
          productionAuditLogs: nextProdAudits,
        };
      });
      setLastSyncedAt(snapshot.serverTimestamp ?? Date.now());

      if (hasVersionGap && !pendingGapResyncRef.current) {
        pendingGapResyncRef.current = true;
        setTimeout(() => {
          pendingGapResyncRef.current = false;
          void refreshFromServerRef.current?.(false);
        }, 60);
      }
    },
    []
  );

  const fetchPublicAccounts = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setConnectionStatus('offline');
      return;
    }
    if (isStandaloneApp && !normalizeServerBaseUrl(serverUrlRef.current)) {
      setConnectionStatus('offline');
      return;
    }
    try {
      const res = await fetch(buildApiUrl('/api/auth/accounts'));
      if (!res.ok) throw new Error('HTTP error');
      const data = (await res.json()) as {
        accounts?: WorkshopMember[];
        pendingInvites?: WorkshopInvite[];
        ownerInitialized?: boolean;
        needsCloudRestore?: boolean;
      };
      if (Array.isArray(data.accounts) || Array.isArray(data.pendingInvites)) {
        setState((prev) => ({
          ...prev,
          members: Array.isArray(data.accounts) ? data.accounts : prev.members,
          invites: Array.isArray(data.pendingInvites) ? data.pendingInvites : prev.invites,
        }));
      }
      if (typeof data.ownerInitialized === 'boolean') {
        setOwnerInitialized(data.ownerInitialized);
      }
      if (typeof data.needsCloudRestore === 'boolean') {
        setNeedsCloudRestore(data.needsCloudRestore);
      }
      setConnectionStatus('online');
    } catch {
      setConnectionStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
    }
  }, [buildApiUrl, isStandaloneApp]);

  const refreshFromServer = useCallback(
    async (manual = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionStatus('offline');
        if (manual) showToast('Perangkat sedang offline.', 'warning');
        return;
      }
      if (isStandaloneApp && !normalizeServerBaseUrl(serverUrlRef.current)) {
        setConnectionStatus('offline');
        if (manual) showToast('URL server workshop belum diatur.', 'warning');
        return;
      }
      setIsSyncing(true);
      try {
        const token = authTokenRef.current;
        if (!token) {
          await fetchPublicAccounts();
          if (manual) showToast('Daftar akun workshop disinkronkan.', 'success');
          return;
        }
        const res = await fetch(buildApiUrl('/api/state'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          clearSessionState();
          await fetchPublicAccounts();
          if (manual) showToast('Sesi login berakhir. Silakan masuk ulang dengan email.', 'warning');
          return;
        }
        if (!res.ok) throw new Error('HTTP error');
        const data = (await res.json()) as {
          snapshot?: Partial<PersistedState> & { serverTimestamp?: number };
          needsCloudRestore?: boolean;
        };
        if (typeof data.needsCloudRestore === 'boolean') {
          setNeedsCloudRestore(data.needsCloudRestore);
        }
        if (data.snapshot) {
          applyServerSnapshot(data.snapshot);
          setConnectionStatus('online');
          if (manual) showToast('Data workshop tersinkron dengan server.', 'success');
        }
      } catch {
        setConnectionStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
        if (manual) showToast('Gagal menghubungi server untuk sinkronisasi.', 'error');
      } finally {
        setIsSyncing(false);
      }
    },
    [applyServerSnapshot, buildApiUrl, clearSessionState, fetchPublicAccounts, isStandaloneApp, showToast]
  );

  useEffect(() => {
    refreshFromServerRef.current = refreshFromServer;
  }, [refreshFromServer]);

  // Initial public account fetch when logged out or serverUrl changes
  useEffect(() => {
    const t = setTimeout(() => {
      void fetchPublicAccounts();
    }, 0);
    return () => clearTimeout(t);
  }, [fetchPublicAccounts, serverUrl]);

  // Authenticated WebSocket subscription + reconnect + throttled focus resync
  useEffect(() => {
    if (!authToken) {
      return;
    }
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let unmounted = false;
    let retryDelayMs = 1500;
    let wsOpen = false;
    let firstConnect = true;

    const connectWs = () => {
      if (unmounted) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionStatus('offline');
        return;
      }
      if (isStandaloneApp && !normalizeServerBaseUrl(serverUrlRef.current)) {
        setConnectionStatus('offline');
        return;
      }
      const hasFreshSnapshot = firstConnect && Date.now() - lastSnapshotReceivedAtRef.current < 5000;
      firstConnect = false;
      const url = `${buildWsUrl()}?token=${encodeURIComponent(authToken)}${hasFreshSnapshot ? '&skipInitialSnapshot=1' : ''}`;

      try {
        ws = new WebSocket(url);
        ws.onopen = () => {
          wsOpen = true;
          retryDelayMs = 1500;
          setConnectionStatus('online');
        };
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(String(evt.data)) as {
              type?: string;
              event?: string;
              timestamp?: number;
              stateVersion?: number;
              snapshot?: DeltaSnapshotPayload;
            };
            if (msg.type === 'ws:connected') {
              if (typeof msg.stateVersion === 'number' && msg.stateVersion > lastAppliedStateVersionRef.current) {
                lastAppliedStateVersionRef.current = msg.stateVersion;
              }
              setLastSyncedAt(msg.timestamp ?? Date.now());
              return;
            }
            if (msg.type === 'state:sync' && msg.snapshot) {
              applyServerSnapshot(msg.snapshot);
              const isRecentLocal = Date.now() - lastLocalMutationAtRef.current < 800;
              if (!isRecentLocal && msg.event && msg.event !== 'ws:connected') {
                const remoteLabels: Record<string, string> = {
                  'order:updated': 'Perubahan data order disinkronkan real-time.',
                  'shoe:stages_updated': 'Pembaruan tahapan sepatu disinkronkan real-time.',
                  'template:saved': 'Pembaruan template & tarif tahapan disinkronkan.',
                  'rates:synced': 'Tarif upah teknisi pada antrean aktif disinkronkan.',
                  'member:pin_updated': 'Pembaruan PIN akun disinkronkan.',
                  'database:restored': 'Pemulihan database Owner disinkronkan.',
                };
                const label = remoteLabels[msg.event];
                if (label) {
                  showToast(label, 'info');
                }
              }
            }
          } catch {
            // Ignore malformed message
          }
        };
        ws.onclose = (ev) => {
          wsOpen = false;
          if (unmounted) return;
          if (ev.code === 1008) {
            clearSessionState();
            return;
          }
          setConnectionStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
          reconnectTimer = setTimeout(() => {
            retryDelayMs = Math.min(6000, retryDelayMs + 1000);
            connectWs();
          }, retryDelayMs);
        };
        ws.onerror = () => {
          wsOpen = false;
          ws?.close();
        };
      } catch {
        wsOpen = false;
        setConnectionStatus('offline');
      }
    };

    const initialTimer = setTimeout(() => {
      if (Date.now() - lastSnapshotReceivedAtRef.current > 4000) {
        void refreshFromServer(false);
      }
      connectWs();
    }, 0);

    const handleOnline = () => {
      void refreshFromServer(false);
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        connectWs();
      }
    };
    const handleOffline = () => {
      setConnectionStatus('offline');
    };
    const handleFocus = () => {
      const now = Date.now();
      const staleSnapshot = now - lastSnapshotReceivedAtRef.current > 60_000;
      if ((!wsOpen || staleSnapshot) && now - lastFocusSyncAtRef.current > 8000) {
        lastFocusSyncAtRef.current = now;
        void refreshFromServer(false);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleFocus);

    return () => {
      unmounted = true;
      clearTimeout(initialTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleFocus);
      ws?.close();
    };
  }, [applyServerSnapshot, authToken, buildWsUrl, clearSessionState, isStandaloneApp, refreshFromServer, serverUrl, showToast]);

  // Debounced warm-boot cache write without heavy base64 photos so UI thread never freezes
  useEffect(() => {
    const timer = setTimeout(() => {
      const writeCache = () => {
        try {
          const sanitizedForCache: PersistedState = {
            ...state,
            activeMemberId: null,
            workPhotos: [],
            orderPhotos: [],
            auditLogs: state.auditLogs.slice(0, 40),
            productionAuditLogs: state.productionAuditLogs.slice(0, 40),
            stageHistory: state.stageHistory.slice(0, 80),
            notifications: state.notifications.slice(0, 80),
            operatingExpenses: state.operatingExpenses.map((e) => ({ ...e, receiptImageDataUrl: null })),
            members: state.members.map((m) => {
              const { pinCode: _omit, ...rest } = m;
              void _omit;
              return rest as WorkshopMember;
            }),
          };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizedForCache));
        } catch {
          // Ignore quota errors
        }
      };
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        (window as unknown as { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback(
          writeCache,
          { timeout: 1500 }
        );
      } else {
        writeCache();
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    const root = document.documentElement;
    const apply = (dark: boolean) => {
      if (dark) root.classList.add('dark');
      else root.classList.remove('dark');
    };

    if (state.appearanceMode === 'dark') {
      apply(true);
      return;
    }
    if (state.appearanceMode === 'light') {
      apply(false);
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    apply(mq.matches);
    const handler = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [state.appearanceMode]);

  const activeMember = useMemo(
    () => state.members.find((m) => m.id === state.activeMemberId && m.active) ?? null,
    [state.members, state.activeMemberId]
  );

  const activeTechnician = useMemo(() => {
    if (!activeMember) return null;
    if (activeMember.linkedTechnicianId) {
      return state.technicians.find((t) => t.id === activeMember.linkedTechnicianId) ?? null;
    }
    return state.technicians.find((t) => t.linkedAccountId === activeMember.id) ?? null;
  }, [activeMember, state.technicians]);

  const isOwner = activeMember?.role === 'OWNER';
  const isAdmin = activeMember?.role === 'ADMIN' || activeMember?.role === 'QC_INSPECTOR';
  const isManager = isOwner || isAdmin;
  const isTechnician = activeMember?.role === 'TECHNICIAN';

  const setServerUrl = useCallback(
    (nextUrl: string) => {
      const normalized = normalizeServerBaseUrl(nextUrl);
      serverUrlRef.current = normalized;
      setServerUrlState(normalized);
      try {
        if (normalized) {
          localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
        } else {
          localStorage.removeItem(SERVER_URL_STORAGE_KEY);
        }
      } catch {
        // Ignore storage errors
      }
      showToast(
        normalized
          ? `Server workshop diatur ke ${normalized}`
          : isStandaloneApp
            ? 'URL server dikosongkan (mode lokal APK).'
            : 'Menggunakan server bawaan (same-origin).',
        'info'
      );
      void refreshFromServer();
      return normalized;
    },
    [isStandaloneApp, refreshFromServer, showToast]
  );

  const defaultApkServerUrl = useMemo(() => getDefaultApkServerUrl(), []);

  const resetServerUrlToDefault = useCallback(
    () => setServerUrl(defaultApkServerUrl),
    [defaultApkServerUrl, setServerUrl]
  );

  const testServerConnection = useCallback(
    async (
      candidateUrl?: string
    ): Promise<{ ok: boolean; latencyMs?: number; normalizedUrl?: string; error?: string }> => {
      const targetBase = normalizeServerBaseUrl(candidateUrl ?? serverUrlRef.current);
      if (isStandaloneApp && !targetBase) {
        return {
          ok: false,
          error: 'Masukkan URL server workshop terlebih dahulu (contoh: http://192.168.1.10:3000 atau https://server-anda.com).',
        };
      }
      const endpoint = targetBase ? `${targetBase}/api/health` : '/api/health';
      const started = Date.now();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(endpoint, { method: 'GET', signal: controller.signal });
        if (!res.ok) {
          if (res.status === 404) {
            const snippet = await res.text().catch(() => '');
            return {
              ok: false,
              normalizedUrl: targetBase,
              error: buildHealth404Error(targetBase, snippet),
            };
          }
          return {
            ok: false,
            normalizedUrl: targetBase,
            error: `Server merespons HTTP ${res.status} pada /api/health. Pastikan URL mengarah ke server ReShoes.`,
          };
        }
        const json = (await res.json()) as { ok?: boolean };
        if (!json.ok) {
          return {
            ok: false,
            normalizedUrl: targetBase,
            error: 'Respons /api/health tidak valid (bukan server ReShoes).',
          };
        }
        return { ok: true, normalizedUrl: targetBase, latencyMs: Date.now() - started };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return { ok: false, normalizedUrl: targetBase, error: 'Timeout 5 detik saat menghubungi server.' };
        }
        const netBridge = (
          window as unknown as {
            __RESHOES_NET_BRIDGE__?: { probeHealth?: (u: string) => string };
          }
        ).__RESHOES_NET_BRIDGE__;
        if (netBridge?.probeHealth && targetBase) {
          try {
            const probeRaw = netBridge.probeHealth(endpoint);
            const probe = JSON.parse(probeRaw) as {
              ok?: boolean;
              statusCode?: number;
              location?: string;
              corsOrigin?: string;
              body?: string;
              errorType?: string;
              errorMessage?: string;
            };
            if (probe.statusCode && [301, 302, 303, 307, 308].includes(probe.statusCode)) {
              const loc = probe.location || '';
              if (loc.includes('__cookie_check') || loc.includes('accounts.google.com')) {
                return {
                  ok: false,
                  normalizedUrl: targetBase,
                  error: `URL preview privat memerlukan login browser (HTTP ${probe.statusCode}). Gunakan URL Shared App yang sudah dipublikasikan atau IP lokal workshop (mis. http://192.168.1.10:3000).`,
                };
              }
              return {
                ok: false,
                normalizedUrl: targetBase,
                error: `Server mengalihkan permintaan (HTTP ${probe.statusCode}). Gunakan URL tujuan akhir secara langsung.`,
              };
            }
            if (probe.statusCode === 404) {
              return {
                ok: false,
                normalizedUrl: targetBase,
                error: buildHealth404Error(targetBase, probe.body || ''),
              };
            }
            if (probe.statusCode && probe.statusCode >= 400) {
              return {
                ok: false,
                normalizedUrl: targetBase,
                error: `Server merespons HTTP ${probe.statusCode}.`,
              };
            }
            if (probe.statusCode === 200) {
              return {
                ok: false,
                normalizedUrl: targetBase,
                error:
                  'Server terjangkau, namun WebView memblokir akses lintas-origin (CORS / Private Network Access). Pastikan backend ReShoes sudah diperbarui.',
              };
            }
            if (probe.errorType === 'UnknownHostException') {
              return {
                ok: false,
                normalizedUrl: targetBase,
                error: 'Host/domain server tidak ditemukan (DNS gagal). Periksa penulisan URL atau koneksi internet.',
              };
            }
            if (probe.errorType === 'ConnectException') {
              return {
                ok: false,
                normalizedUrl: targetBase,
                error:
                  'Koneksi ditolak oleh server/port tersebut. Pastikan server ReShoes berjalan dan perangkat berada di jaringan Wi-Fi yang sama.',
              };
            }
            if (probe.errorType === 'SocketTimeoutException') {
              return {
                ok: false,
                normalizedUrl: targetBase,
                error: 'Timeout menghubungi server. Periksa firewall atau alamat IP/port server.',
              };
            }
            if (probe.errorType?.includes('SSL')) {
              return {
                ok: false,
                normalizedUrl: targetBase,
                error: 'Sertifikat SSL/HTTPS server tidak valid atau tidak cocok dengan domain.',
              };
            }
            if (probe.errorMessage) {
              return {
                ok: false,
                normalizedUrl: targetBase,
                error: `Gagal terhubung: ${probe.errorMessage}`,
              };
            }
          } catch {
            // Fall back to generic message below
          }
        }
        return {
          ok: false,
          normalizedUrl: targetBase,
          error:
            'Tidak dapat terhubung ke server tersebut (periksa alamat URL, koneksi Wi-Fi/internet, firewall, atau pastikan server ReShoes sedang aktif).',
        };
      } finally {
        clearTimeout(timeout);
      }
    },
    [isStandaloneApp]
  );

  const apiRequest = useCallback(
    async <T,>(
      url: string,
      options?: { method?: string; body?: unknown; timeoutMs?: number; forceApplySnapshot?: boolean }
    ): Promise<{ ok: boolean; data?: T; error?: string }> => {
      if (isStandaloneApp && !normalizeServerBaseUrl(serverUrlRef.current)) {
        return {
          ok: false,
          error: 'URL server workshop belum dikonfigurasi pada aplikasi APK. Simpan URL server terlebih dahulu.',
        };
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return {
          ok: false,
          error: 'Koneksi internet terputus. Perubahan antrean produksi membutuhkan konfirmasi server agar aturan FIFO tetap aman.',
        };
      }
      const token = authTokenRef.current;
      if (!token) {
        return {
          ok: false,
          error: 'Sesi login belum aktif. Silakan masuk terlebih dahulu menggunakan PIN akun Anda.',
        };
      }
      lastLocalMutationAtRef.current = Date.now();
      const controller = options?.timeoutMs ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), options!.timeoutMs) : null;
      try {
        const res = await fetch(buildApiUrl(url), {
          method: options?.method ?? 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
          signal: controller?.signal,
        });
        const rawText = await res.text();
        let json = {} as T & { error?: string; snapshot?: DeltaSnapshotPayload };
        if (rawText) {
          try {
            json = JSON.parse(rawText) as typeof json;
          } catch {
            if (res.status === 413) {
              return { ok: false, error: 'Ukuran file backup melebihi batas upload server (HTTP 413).' };
            }
            return {
              ok: false,
              error: `Respons server tidak valid (HTTP ${res.status}).`,
            };
          }
        }
        if (res.status === 401) {
          clearSessionState();
          void fetchPublicAccounts();
          return { ok: false, error: json.error || 'Sesi login berakhir. Silakan login kembali menggunakan email Anda.' };
        }
        if (!res.ok) {
          return { ok: false, error: json.error || `Gagal memproses permintaan (HTTP ${res.status}).` };
        }
        if (json.snapshot) {
          applyServerSnapshot(json.snapshot, options?.forceApplySnapshot ? { force: true } : undefined);
        }
        setConnectionStatus('online');
        return { ok: true, data: json };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return {
            ok: false,
            error: 'Waktu pemrosesan server habis saat mengunggah/memulihkan data. Periksa ukuran file atau koneksi jaringan.',
          };
        }
        setConnectionStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
        return {
          ok: false,
          error: 'Gagal terhubung ke server produksi. Periksa URL server & jaringan lalu coba ulang.',
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
    [applyServerSnapshot, buildApiUrl, clearSessionState, fetchPublicAccounts, isStandaloneApp]
  );

  const syncKvPatchToServer = useCallback(
    async (
      patch: Partial<PersistedState>,
      auditEntry?: { action: string; entityType: string; entityId: string; details: string }
    ): Promise<void> => {
      if (isStandaloneApp && !normalizeServerBaseUrl(serverUrlRef.current)) return;
      const token = authTokenRef.current;
      if (!token) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      lastLocalMutationAtRef.current = Date.now();
      try {
        const r = await fetch(buildApiUrl('/api/state/sync'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ patch, auditEntry }),
        });
        const data = (await r.json()) as {
          snapshot?: Partial<PersistedState> & { serverTimestamp?: number };
          error?: string;
        };
        if (r.status === 401) {
          clearSessionState();
          return;
        }
        if (!r.ok) {
          throw new Error(data.error || `Gagal menyimpan perubahan (HTTP ${r.status}).`);
        }
        if (data.snapshot) {
          applyServerSnapshot(data.snapshot);
          setConnectionStatus('online');
        }
      } catch (err) {
        if (err instanceof Error && err.message && err.message.startsWith('Gagal')) {
          setToasts((prev) => [...prev.slice(-3), { id: generateId('toast'), message: err.message, tone: 'error' }]);
        }
      }
    },
    [applyServerSnapshot, buildApiUrl, clearSessionState, isStandaloneApp]
  );

  const makeAudit = useCallback(
    (prev: PersistedState, action: string, entityType: string, entityId: string, details: string): AuditLog => {
      const actor = prev.members.find((m) => m.id === prev.activeMemberId);
      return {
        id: generateId('audit'),
        actorId: actor?.id ?? 'system',
        actorName: actor?.displayName ?? 'Sistem ReShoes',
        actorRole: actor?.role ?? 'OWNER',
        action,
        entityType,
        entityId,
        details,
        createdAt: Date.now(),
      };
    },
    []
  );

  const setAppearanceMode = useCallback((mode: AppearanceMode) => {
    setState((prev) => ({ ...prev, appearanceMode: mode }));
  }, []);

  const setupInitialOwnerPin = useCallback(
    async (pin: string): Promise<ActionResult> => {
      const cleanedPin = pin.trim();
      if (!/^\d{4,8}$/.test(cleanedPin)) {
        const err = 'PIN Owner wajib 4 sampai 8 digit angka.';
        showToast(err, 'error');
        return { ok: false, error: err };
      }
      try {
        const res = await fetch(buildApiUrl('/api/auth/setup-owner-pin'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: cleanedPin }),
        });
        const json = (await res.json()) as {
          token?: string;
          member?: WorkshopMember;
          snapshot?: Partial<PersistedState> & { serverTimestamp?: number };
          error?: string;
        };
        if (!res.ok || !json.token || !json.member) {
          const err = json.error || 'Gagal mengaktifkan PIN Owner.';
          showToast(err, 'error');
          return { ok: false, error: err };
        }
        authTokenRef.current = json.token;
        setAuthToken(json.token);
        setOwnerInitialized(true);
        if (json.snapshot) {
          applyServerSnapshot(json.snapshot);
        }
        setState((prev) => ({ ...prev, activeMemberId: json.member!.id }));
        setCurrentScreen('dashboard');
        setConnectionStatus('online');
        showToast(`PIN Owner diaktifkan. Selamat datang, ${json.member.displayName}`, 'success');
        return { ok: true };
      } catch {
        const err = 'Gagal terhubung ke server untuk aktivasi PIN Owner.';
        showToast(err, 'error');
        return { ok: false, error: err };
      }
    },
    [applyServerSnapshot, buildApiUrl, showToast]
  );

  const connectAndLoginWithGmail = useCallback(
    async (forcePickAccount = false): Promise<ActionResult> => {
      try {
        const existingProof = forcePickAccount ? null : await getCurrentGmailLoginProof();
        const proof = existingProof ?? (await connectPhoneGmailAccount(true));
        setConnectedGmail({
          connected: true,
          email: proof.email,
          displayName: proof.displayName,
          photoUrl: proof.photoUrl,
          source: proof.source,
          checking: false,
        });

        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (proof.source === 'ANDROID_ACCOUNT') {
          headers['X-Reshoes-Native-Apk'] = 'com.reshoes.technician';
        }

        const res = await fetch(buildApiUrl('/api/auth/login-google'), {
          method: 'POST',
          headers,
          body: JSON.stringify({
            idToken: proof.idToken,
            androidDeviceAccount: proof.androidDeviceAccount,
          }),
        });
        const json = (await res.json()) as {
          token?: string;
          member?: WorkshopMember;
          isOwnerSession?: boolean;
          ownerMemberId?: string | null;
          needsCloudRestore?: boolean;
          snapshot?: Partial<PersistedState> & { serverTimestamp?: number };
          error?: string;
        };
        if (!res.ok || !json.token || !json.member) {
          const err =
            json.error ||
            `Akun Gmail ${proof.email} terhubung, namun belum terdaftar atau diundang oleh Owner.`;
          showToast(err, 'error');
          return { ok: false, error: err };
        }
        authTokenRef.current = json.token;
        setAuthToken(json.token);
        const ownerFlag = Boolean(json.isOwnerSession || json.member.role === 'OWNER');
        setIsOwnerSession(ownerFlag);
        setOwnerMemberId(ownerFlag ? (json.ownerMemberId ?? json.member.id) : null);
        if (typeof json.needsCloudRestore === 'boolean') {
          setNeedsCloudRestore(json.needsCloudRestore);
        }
        if (json.snapshot) {
          applyServerSnapshot(json.snapshot);
        }
        setState((prev) => ({ ...prev, activeMemberId: json.member!.id }));
        setCurrentScreen(json.member.role === 'TECHNICIAN' ? 'production_queue' : 'dashboard');
        setConnectionStatus('online');
        showToast(`Terhubung Gmail (${proof.email}) · Selamat datang, ${json.member.displayName}`, 'success');
        return { ok: true };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menghubungkan akun Gmail di HP. Pastikan akun Gmail aktif di perangkat.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [applyServerSnapshot, buildApiUrl, showToast]
  );

  const disconnectGmailAccount = useCallback(async () => {
    resetFirestoreSyncCache();
    cachedPinRecordsRef.current = null;
    cloudRestoreAttemptedKeyRef.current = null;
    await disconnectPhoneGmailAccount();
    setConnectedGmail({
      connected: false,
      email: null,
      displayName: null,
      photoUrl: null,
      source: null,
      checking: false,
    });
    showToast('Koneksi akun Gmail di perangkat dilepas. Silakan pilih akun Gmail lain.', 'info');
  }, [showToast]);

  const loginWithEmail = useCallback(
    async (_rawEmail: string): Promise<ActionResult> => {
      return connectAndLoginWithGmail(false);
    },
    [connectAndLoginWithGmail]
  );

  const switchToMember = useCallback(
    async (targetMemberId: string): Promise<ActionResult> => {
      const token = authTokenRef.current;
      if (!token) {
        const err = 'Sesi Owner diperlukan untuk berpindah akun.';
        showToast(err, 'error');
        return { ok: false, error: err };
      }
      try {
        const res = await fetch(buildApiUrl('/api/auth/switch-member'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ targetMemberId }),
        });
        const json = (await res.json()) as {
          token?: string;
          member?: WorkshopMember;
          isOwnerSession?: boolean;
          ownerMemberId?: string | null;
          snapshot?: Partial<PersistedState> & { serverTimestamp?: number };
          error?: string;
        };
        if (!res.ok || !json.token || !json.member) {
          const err = json.error || 'Gagal berpindah ke akun pengguna.';
          showToast(err, 'error');
          return { ok: false, error: err };
        }
        authTokenRef.current = json.token;
        setAuthToken(json.token);
        setIsOwnerSession(true);
        if (json.ownerMemberId) {
          setOwnerMemberId(json.ownerMemberId);
        }
        if (json.snapshot) {
          applyServerSnapshot(json.snapshot);
        }
        setState((prev) => ({ ...prev, activeMemberId: json.member!.id }));
        setCurrentScreen(json.member.role === 'TECHNICIAN' ? 'production_queue' : 'dashboard');
        showToast(`Masuk sebagai ${json.member.displayName} (Akses Owner Aktif)`, 'success');
        return { ok: true };
      } catch {
        const err = 'Gagal terhubung ke server saat berpindah akun.';
        showToast(err, 'error');
        return { ok: false, error: err };
      }
    },
    [applyServerSnapshot, buildApiUrl, showToast]
  );

  const returnToOwner = useCallback(async (): Promise<ActionResult> => {
    const ownerTarget =
      ownerMemberId ||
      stateRef.current.members.find((m) => m.role === 'OWNER' && m.active)?.id ||
      'acc_owner';
    return switchToMember(ownerTarget);
  }, [ownerMemberId, switchToMember]);

  const loginAsMember = useCallback(
    async (memberId: string, pinAttempt: string): Promise<ActionResult> => {
      const target = stateRef.current.members.find((m) => m.id === memberId);
      if (target && !pinAttempt?.trim()) {
        return loginWithEmail(target.email);
      }
      const cleanedPin = (pinAttempt ?? '').trim();
      try {
        const res = await fetch(buildApiUrl('/api/auth/login'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberId, pin: cleanedPin, email: target?.email }),
        });
        const json = (await res.json()) as {
          token?: string;
          member?: WorkshopMember;
          isOwnerSession?: boolean;
          ownerMemberId?: string | null;
          needsCloudRestore?: boolean;
          snapshot?: Partial<PersistedState> & { serverTimestamp?: number };
          error?: string;
        };
        if (!res.ok || !json.token || !json.member) {
          const err = json.error || 'Gagal masuk ke akun workshop.';
          showToast(err, 'error');
          return { ok: false, error: err };
        }
        authTokenRef.current = json.token;
        setAuthToken(json.token);
        const ownerFlag = Boolean(json.isOwnerSession || json.member.role === 'OWNER');
        setIsOwnerSession(ownerFlag);
        setOwnerMemberId(ownerFlag ? (json.ownerMemberId ?? json.member.id) : null);
        if (typeof json.needsCloudRestore === 'boolean') {
          setNeedsCloudRestore(json.needsCloudRestore);
        }
        if (json.snapshot) {
          applyServerSnapshot(json.snapshot);
        }
        setState((prev) => ({ ...prev, activeMemberId: json.member!.id }));
        setCurrentScreen(json.member.role === 'TECHNICIAN' ? 'production_queue' : 'dashboard');
        setConnectionStatus('online');
        showToast(`Selamat datang, ${json.member.displayName}`, 'success');
        return { ok: true };
      } catch {
        const err = 'Gagal menghubungi server autentikasi workshop.';
        showToast(err, 'error');
        return { ok: false, error: err };
      }
    },
    [applyServerSnapshot, buildApiUrl, loginWithEmail, showToast]
  );

  const logout = useCallback(() => {
    const token = authTokenRef.current;
    if (token) {
      void fetch(buildApiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
    resetFirestoreSyncCache();
    cachedPinRecordsRef.current = null;
    cloudRestoreAttemptedKeyRef.current = null;
    cloudWarnedMemberRef.current = null;
    clearSessionState();
    void fetchPublicAccounts();
  }, [buildApiUrl, clearSessionState, fetchPublicAccounts]);

  const setMemberPin = useCallback(
    async (targetMemberId: string, pin: string): Promise<ActionResult> => {
      const cleaned = pin.trim();
      if (!/^\d{4,8}$/.test(cleaned)) {
        const err = 'PIN opsional wajib 4 sampai 8 digit angka.';
        showToast(err, 'error');
        return { ok: false, error: err };
      }
      const res = await apiRequest('/api/members/' + encodeURIComponent(targetMemberId) + '/pin', {
        method: 'PATCH',
        body: { pin: cleaned },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memperbarui PIN akun.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('PIN akun berhasil diperbarui oleh Owner.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const createWorkshopMember = useCallback<ReShoesContextValue['createWorkshopMember']>(
    async (payload) => {
      const res = await apiRequest('/api/members', {
        method: 'POST',
        body: payload,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menyimpan akun workshop.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(`Akun ${payload.displayName} (${payload.email}) berhasil disimpan.`, 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const createEmailInvite = useCallback<ReShoesContextValue['createEmailInvite']>(
    async (payload) => {
      const res = await apiRequest('/api/invites', {
        method: 'POST',
        body: payload,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengirim undangan email.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(
        payload.activateImmediately
          ? `Akun ${payload.displayName} (${payload.email}) langsung diaktifkan & siap login.`
          : `Undangan email untuk ${payload.displayName} (${payload.email}) berhasil dibuat.`,
        'success'
      );
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const revokeEmailInvite = useCallback(
    async (inviteId: string): Promise<ActionResult> => {
      const res = await apiRequest('/api/invites/' + encodeURIComponent(inviteId), {
        method: 'DELETE',
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal membatalkan undangan email.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Undangan email dibatalkan.', 'info');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const inviteWorkshopMember = useCallback<ReShoesContextValue['inviteWorkshopMember']>(
    async (payload) => {
      return createEmailInvite({
        email: payload.email,
        displayName: payload.displayName,
        role: payload.role,
        slotCode: payload.slotCode,
        linkedTechnicianId: payload.linkedTechnicianId ?? null,
        activateImmediately: payload.activateImmediately,
      });
    },
    [createEmailInvite]
  );

  const toggleMemberActive = useCallback(
    async (memberId: string): Promise<ActionResult> => {
      const target = stateRef.current.members.find((m) => m.id === memberId);
      if (!target) return { ok: false, error: 'Akun tidak ditemukan.' };
      const res = await apiRequest('/api/members', {
        method: 'POST',
        body: {
          id: target.id,
          email: target.email,
          displayName: target.displayName,
          role: target.role,
          slotCode: target.slotCode,
          linkedTechnicianId: target.linkedTechnicianId ?? null,
          active: !target.active,
        },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengubah status aktif akun.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(`Status akun ${target.displayName} diperbarui.`, 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const deleteInvite = useCallback(
    (inviteId: string) => {
      void revokeEmailInvite(inviteId);
    },
    [revokeEmailInvite]
  );

  const deleteMember = useCallback(
    (memberId: string) => {
      if (memberId === activeMember?.id) {
        showToast('Tidak dapat menghapus akun yang sedang aktif.', 'warning');
        return;
      }
      const nextMembers = stateRef.current.members.filter((m) => m.id !== memberId);
      setState((prev) => ({
        ...prev,
        members: nextMembers,
        auditLogs: [makeAudit(prev, 'DELETE_MEMBER', 'WorkshopMember', memberId, 'Hapus akun slot workshop'), ...prev.auditLogs],
      }));
      syncKvPatchToServer(
        { members: nextMembers },
        {
          action: 'DELETE_MEMBER',
          entityType: 'WorkshopMember',
          entityId: memberId,
          details: 'Hapus akun slot workshop',
        }
      );
    },
    [activeMember, makeAudit, showToast, syncKvPatchToServer]
  );

  const createOrderWithShoes = useCallback<ReShoesContextValue['createOrderWithShoes']>(
    async (params) => {
      if (!params.customerName.trim() || params.shoes.length === 0) {
        return { ok: false, error: 'Nama pelanggan dan minimal 1 pasang sepatu wajib diisi.' };
      }
      const key = params.idempotencyKey?.trim() || generateId('ord_idem');
      if (inFlightOrderKeysRef.current.has(key)) {
        return {
          ok: false,
          deduplicated: true,
          error: 'Order dengan data yang sama sedang diproses atau sudah tersimpan. Silakan periksa daftar transaksi sebelum membuat order baru.',
        };
      }
      if (isStandaloneApp && !normalizeServerBaseUrl(serverUrlRef.current)) {
        return {
          ok: false,
          error: 'URL server workshop belum dikonfigurasi pada aplikasi APK. Simpan URL server terlebih dahulu.',
        };
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return {
          ok: false,
          isNetworkTimeout: true,
          error: 'Koneksi internet terputus. Data form tetap aman — coba simpan ulang saat online.',
        };
      }
      const token = authTokenRef.current;
      if (!token) {
        return { ok: false, error: 'Sesi login belum aktif. Silakan masuk terlebih dahulu.' };
      }

      inFlightOrderKeysRef.current.add(key);
      lastLocalMutationAtRef.current = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      try {
        const res = await fetch(buildApiUrl('/api/orders'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ ...params, idempotencyKey: key }),
          signal: controller.signal,
        });
        const json = (await res.json()) as {
          order?: Order;
          shoes?: Shoe[];
          snapshot?: Partial<PersistedState> & { serverTimestamp?: number };
          deduplicated?: boolean;
          error?: string;
        };
        if (res.status === 401) {
          clearSessionState();
          void fetchPublicAccounts();
          return { ok: false, error: json.error || 'Sesi login berakhir. Silakan login kembali menggunakan email Anda.' };
        }
        if (!res.ok || !json.order || !json.snapshot) {
          return { ok: false, error: json.error || `Gagal menyimpan order (HTTP ${res.status}).` };
        }
        applyServerSnapshot(json.snapshot);
        setConnectionStatus('online');
        const orderShoes = json.shoes ?? json.snapshot.shoes?.filter((s) => s.orderId === json.order!.id) ?? [];
        if (!json.deduplicated) {
          showToast(`Order ${json.order.orderNumber} (${orderShoes.length} pasang) masuk antrean FIFO.`, 'success');
        }
        return {
          ok: true,
          order: json.order,
          shoes: orderShoes,
          deduplicated: Boolean(json.deduplicated),
        };
      } catch {
        // Timeout or network interruption: check server BEFORE allowing another transaction
        try {
          const checkRes = await fetch(buildApiUrl(`/api/orders/idempotency/${encodeURIComponent(key)}`), {
            method: 'GET',
            headers: { Authorization: `Bearer ${token}` },
          });
          if (checkRes.ok) {
            const checkData = (await checkRes.json()) as {
              found?: boolean;
              order?: Order;
              shoes?: Shoe[];
              snapshot?: Partial<PersistedState> & { serverTimestamp?: number };
            };
            if (checkData.found && checkData.order) {
              if (checkData.snapshot) applyServerSnapshot(checkData.snapshot);
              setConnectionStatus('online');
              const orderShoes =
                checkData.shoes ?? checkData.snapshot?.shoes?.filter((s) => s.orderId === checkData.order!.id) ?? [];
              showToast(`Order ${checkData.order.orderNumber} terkonfirmasi sudah tersimpan di server.`, 'success');
              return {
                ok: true,
                order: checkData.order,
                shoes: orderShoes,
                deduplicated: true,
                verifiedAfterTimeout: true,
              };
            }
          }
        } catch {
          // Server still unreachable; fall through to safe retry message with same key preserved
        }
        setConnectionStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
        return {
          ok: false,
          isNetworkTimeout: true,
          error: 'Koneksi lambat atau terputus sebelum konfirmasi server. Data tetap aman — tekan SIMPAN ORDER untuk mencoba lagi.',
        };
      } finally {
        clearTimeout(timer);
        inFlightOrderKeysRef.current.delete(key);
      }
    },
    [applyServerSnapshot, buildApiUrl, clearSessionState, fetchPublicAccounts, isStandaloneApp, showToast]
  );

  const recordOrderPosPayment = useCallback<ReShoesContextValue['recordOrderPosPayment']>(
    async (orderId, additionalPaidRp, method, notes) => {
      if (additionalPaidRp <= 0) return { ok: false, error: 'Nominal pembayaran harus lebih dari Rp0.' };
      const res = await apiRequest('/api/orders/' + encodeURIComponent(orderId) + '/payment', {
        method: 'POST',
        body: { additionalPaidRp, method, notes },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mencatat pembayaran POS.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Pembayaran POS tercatat.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const reverseOrderPayment = useCallback<ReShoesContextValue['reverseOrderPayment']>(
    async ({ orderId, transactionId, reason, mode }) => {
      const res = await apiRequest('/api/orders/' + encodeURIComponent(orderId) + '/payment/reverse', {
        method: 'POST',
        body: { transactionId, reason, mode },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal melakukan refund/reversal pembayaran.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Reversal/Refund pembayaran dicatat sebagai transaksi pembalik.', 'warning');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const updateShoeFinancials = useCallback(
    async (shoeId: string, posPriceRp: number, directMaterialCostRp: number) => {
      const res = await apiRequest('/api/shoes/' + encodeURIComponent(shoeId) + '/financials', {
        method: 'PATCH',
        body: { posPriceRp, directMaterialCostRp },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memperbarui harga & HPP sepatu.', 'error');
        return;
      }
      showToast('Harga & HPP sepatu diperbarui.', 'success');
    },
    [apiRequest, showToast]
  );

  const updateShoeDeadline = useCallback<ReShoesContextValue['updateShoeDeadline']>(
    async ({ shoeId, deadlineMillis, reason }) => {
      const res = await apiRequest('/api/shoes/' + encodeURIComponent(shoeId) + '/deadline', {
        method: 'PATCH',
        body: { deadlineMillis, reason },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memperbarui deadline sepatu.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Deadline pasang sepatu diperbarui & diaudit.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const addPairInventoryUsage = useCallback<ReShoesContextValue['addPairInventoryUsage']>(
    async ({ shoeId, inventoryItemId, quantityUsed, unit, status, notes }) => {
      const res = await apiRequest('/api/shoes/' + encodeURIComponent(shoeId) + '/inventory', {
        method: 'POST',
        body: { inventoryItemId, quantityUsed, unit, status, notes },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mencatat pemakaian bahan sepatu.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Pemakaian bahan per pasang tercatat & stok persediaan diperbarui.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const updatePairInventoryUsageStatus = useCallback<ReShoesContextValue['updatePairInventoryUsageStatus']>(
    async ({ usageId, status, notes }) => {
      const res = await apiRequest('/api/inventory-usage/' + encodeURIComponent(usageId) + '/status', {
        method: 'PATCH',
        body: { status, notes },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memperbarui status pemakaian bahan.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(`Status pemakaian bahan -> ${status}.`, 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const upsertCustomer = useCallback<ReShoesContextValue['upsertCustomer']>(
    async (customer) => {
      const res = await apiRequest<{ customer: Customer }>('/api/customers', {
        method: 'POST',
        body: customer,
      });
      if (!res.ok || !res.data) {
        showToast(res.error || 'Gagal menyimpan data pelanggan.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(`Pelanggan ${res.data.customer.name} disimpan.`, 'success');
      return { ok: true, customer: res.data.customer };
    },
    [apiRequest, showToast]
  );

  const deleteCustomer = useCallback<ReShoesContextValue['deleteCustomer']>(
    async (customerId) => {
      const res = await apiRequest('/api/customers/' + encodeURIComponent(customerId), {
        method: 'DELETE',
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menghapus pelanggan.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Data pelanggan dihapus.', 'info');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const upsertPartner = useCallback<ReShoesContextValue['upsertPartner']>(
    async (partner) => {
      const res = await apiRequest<{ partner: Partner }>('/api/partners', {
        method: 'POST',
        body: partner,
      });
      if (!res.ok || !res.data) {
        showToast(res.error || 'Gagal menyimpan data mitra.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(`Mitra ${res.data.partner.partnerName} disimpan.`, 'success');
      return { ok: true, partner: res.data.partner };
    },
    [apiRequest, showToast]
  );

  const deletePartner = useCallback<ReShoesContextValue['deletePartner']>(
    async (partnerId) => {
      const res = await apiRequest('/api/partners/' + encodeURIComponent(partnerId), {
        method: 'DELETE',
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menghapus mitra.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Data mitra dihapus.', 'info');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const requestHold = useCallback<ReShoesContextValue['requestHold']>(
    async ({ shoeId, reason, requestedDurationMinutes }) => {
      const res = await apiRequest('/api/hold-requests', {
        method: 'POST',
        body: { shoeId, reason, requestedDurationMinutes },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengajukan permintaan Hold.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Permintaan Hold dikirim untuk ditinjau Owner/Admin.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const reviewHoldRequest = useCallback<ReShoesContextValue['reviewHoldRequest']>(
    async ({ requestId, decision, reviewNotes }) => {
      const res = await apiRequest('/api/hold-requests/' + encodeURIComponent(requestId) + '/review', {
        method: 'POST',
        body: { decision, reviewNotes },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memproses review Hold.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(
        decision === 'APPROVED' ? 'Permintaan Hold disetujui & sepatu berstatus ON HOLD.' : 'Permintaan Hold ditolak.',
        decision === 'APPROVED' ? 'warning' : 'info'
      );
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const addGoogleSyncLog = useCallback<ReShoesContextValue['addGoogleSyncLog']>(
    async (entry) => {
      await apiRequest('/api/google-sync/log', {
        method: 'POST',
        body: entry,
      });
    },
    [apiRequest]
  );

  const addPhotosToOrder = useCallback<ReShoesContextValue['addPhotosToOrder']>(
    async (orderId, photos) => {
      const res = await apiRequest('/api/orders/' + encodeURIComponent(orderId) + '/photos', {
        method: 'POST',
        body: { photos },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menyimpan foto dokumentasi order.', 'error');
        return;
      }
      showToast(`${photos.length} foto dokumentasi order ditambahkan.`, 'success');
    },
    [apiRequest, showToast]
  );

  const deleteOrder = useCallback(
    async (orderId: string) => {
      const targetShoeIds = stateRef.current.shoes.filter((s) => s.orderId === orderId).map((s) => s.id);
      const targetAssignmentIds = stateRef.current.assignments
        .filter((a) => a.orderId === orderId)
        .map((a) => a.id);
      const res = await apiRequest('/api/orders/' + encodeURIComponent(orderId), {
        method: 'DELETE',
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menghapus order.', 'error');
        return;
      }
      if (firebaseAuth.currentUser?.emailVerified && stateRef.current.members.find((m) => m.id === stateRef.current.activeMemberId)?.role === 'OWNER') {
        void deleteOrderDocsFromFirestore(orderId, targetShoeIds, targetAssignmentIds).catch(() => undefined);
      }
      showToast('Order berhasil dihapus & antrean FIFO diperbarui.', 'info');
    },
    [apiRequest, showToast]
  );

  const updateOrderStatus = useCallback(
    async (orderId: string, status: OrderStatus) => {
      const res = await apiRequest('/api/orders/' + encodeURIComponent(orderId) + '/status', {
        method: 'PATCH',
        body: { status },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memperbarui status order.', 'error');
      }
    },
    [apiRequest, showToast]
  );

  const updateOrderDetails = useCallback<ReShoesContextValue['updateOrderDetails']>(
    async (orderId, input) => {
      const res = await apiRequest('/api/orders/' + encodeURIComponent(orderId), {
        method: 'PATCH',
        body: input,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memperbarui detail order.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Data order berhasil diperbarui & disinkronkan.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const updateShoeStages = useCallback<ReShoesContextValue['updateShoeStages']>(
    async (shoeId, stages) => {
      const res = await apiRequest('/api/shoes/' + encodeURIComponent(shoeId) + '/stages', {
        method: 'PUT',
        body: { stages },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memperbarui tahapan sepatu.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Tahapan produksi sepatu diperbarui & antrean FIFO disesuaikan.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const claimAssignment = useCallback(
    async (assignmentId: string, technicianId?: string): Promise<ActionResult> => {
      if (connectionStatus === 'offline') {
        const msg = 'Mode Offline: Pengambilan antrean diblokir untuk mencegah pelanggaran FIFO & double-claim.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
      const idempotencyKey = generateId(`claim_${assignmentId}`);
      const res = await apiRequest<{ assignment: WorkAssignment }>('/api/queue/claim', {
        method: 'POST',
        body: { assignmentId, technicianId, idempotencyKey },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengambil antrean.', 'error');
        return { ok: false, error: res.error };
      }
      const asg = res.data?.assignment;
      showToast(
        asg ? `Antrean ${asg.shoeCode} (${asg.stageName}) berhasil diklaim.` : 'Antrean berhasil diklaim.',
        'success'
      );
      return { ok: true };
    },
    [apiRequest, connectionStatus, showToast]
  );

  const startAssignment = useCallback(
    async (assignmentId: string): Promise<ActionResult> => {
      if (connectionStatus === 'offline') {
        const msg = 'Koneksi terputus. Mulai pengerjaan harus dikonfirmasi oleh server.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
      const res = await apiRequest('/api/queue/start', {
        method: 'POST',
        body: { assignmentId },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memulai pengerjaan.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Timer aktif & pengerjaan tahapan dimulai.', 'info');
      return { ok: true };
    },
    [apiRequest, connectionStatus, showToast]
  );

  const uploadWorkPhoto = useCallback<ReShoesContextValue['uploadWorkPhoto']>(
    async (params): Promise<ActionResult> => {
      if (connectionStatus === 'offline') {
        const msg = 'Koneksi terputus. Unggah foto bukti memerlukan koneksi server aktif.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
      const res = await apiRequest('/api/queue/photo', {
        method: 'POST',
        body: params,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengunggah foto bukti kerja.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Foto bukti kerja berhasil diunggah.', 'success');
      return { ok: true };
    },
    [apiRequest, connectionStatus, showToast]
  );

  const submitToQc = useCallback(
    async (assignmentId: string, workNotes: string): Promise<{ ok: boolean; autoApproved?: boolean; error?: string }> => {
      if (connectionStatus === 'offline') {
        const msg = 'Mode Offline: Penyelesaian tahapan membutuhkan verifikasi server.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
      const idempotencyKey = generateId(`complete_${assignmentId}`);
      const res = await apiRequest<{ autoApproved: boolean; assignment: WorkAssignment }>('/api/queue/complete', {
        method: 'POST',
        body: { assignmentId, workNotes, idempotencyKey },
      });
      if (!res.ok || !res.data) {
        showToast(res.error || 'Gagal menyelesaikan tahapan.', 'error');
        return { ok: false, error: res.error };
      }
      if (res.data.autoApproved) {
        showToast(`Tahap ${res.data.assignment.stageName} (${res.data.assignment.shoeCode}) selesai & disetujui otomatis.`, 'success');
        return { ok: true, autoApproved: true };
      }
      showToast(`Tahap ${res.data.assignment.stageName} (${res.data.assignment.shoeCode}) dikirim ke QC.`, 'success');
      return { ok: true, autoApproved: false };
    },
    [apiRequest, connectionStatus, showToast]
  );

  const reassignAssignment = useCallback(
    async (assignmentId: string, technicianId: string, reason?: string): Promise<ActionResult> => {
      const res = await apiRequest('/api/queue/supervisor/reassign', {
        method: 'POST',
        body: { assignmentId, technicianId, reason },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengalihkan PIC tahapan.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('PIC teknisi berhasil dialihkan & tercatat di audit log.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const processQcInspection = useCallback<ReShoesContextValue['processQcInspection']>(
    async (params): Promise<ActionResult> => {
      const res = await apiRequest('/api/queue/qc', {
        method: 'POST',
        body: params,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memproses keputusan QC.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(
        params.approved ? 'QC disetujui & upah teknisi diterbitkan.' : 'Order dikembalikan untuk Rework.',
        params.approved ? 'success' : 'warning'
      );
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const supervisorOverrideQueue = useCallback<ReShoesContextValue['supervisorOverrideQueue']>(
    async (params): Promise<ActionResult> => {
      const res = await apiRequest('/api/queue/supervisor/override', {
        method: 'POST',
        body: params,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal melakukan override antrean.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(`Urutan antrean diperbarui ke #${params.newQueueNumber} & dicatat di audit log.`, 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const supervisorHoldRelease = useCallback<ReShoesContextValue['supervisorHoldRelease']>(
    async (params): Promise<ActionResult> => {
      const res = await apiRequest('/api/queue/supervisor/hold', {
        method: 'POST',
        body: params,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memperbarui status penahanan order.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(
        params.queueStatus === 'ACTIVE' ? 'Order dibuka kembali ke antrean aktif.' : `Status order diubah ke ${params.queueStatus}.`,
        params.queueStatus === 'ACTIVE' ? 'success' : 'warning'
      );
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const myNotifications = useMemo(() => {
    if (!activeMember) return [];
    return state.notifications
      .filter((n) => n.userId === activeMember.id)
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [state.notifications, activeMember]);

  const unreadNotificationCount = useMemo(
    () => myNotifications.filter((n) => !n.isRead).length,
    [myNotifications]
  );

  const markNotificationsRead = useCallback(
    async (notificationIds?: string[]) => {
      await apiRequest('/api/notifications/read', {
        method: 'POST',
        body: { notificationIds },
      });
    },
    [apiRequest]
  );

  const scanOverdueAlerts = useCallback(async () => {
    await apiRequest('/api/queue/scan-alerts', { method: 'POST' });
  }, [apiRequest]);

  const generateMonthlyPayroll = useCallback(
    async (periodMonth: string) => {
      const res = await apiRequest<{ generatedCount: number }>('/api/payroll/generate', {
        method: 'POST',
        body: { periodMonth },
      });
      if (!res.ok) {
        showToast(res.error || `Gagal generate payroll periode ${periodMonth}.`, 'error');
        return;
      }
      if ((res.data?.generatedCount ?? 0) === 0) {
        showToast(`Belum ada upah teknisi yang terbit pada periode ${periodMonth}.`, 'warning');
        return;
      }
      showToast(`Payroll periode ${periodMonth} berhasil digenerate/diperbarui.`, 'success');
    },
    [apiRequest, showToast]
  );

  const advancePayrollStatus = useCallback(
    (payrollId: string, nextStatus: PayrollStatus) => {
      const now = Date.now();
      const nextPayrolls = stateRef.current.payrolls.map((p) =>
        p.id === payrollId
          ? {
              ...p,
              status: nextStatus,
              approvedById: nextStatus === 'APPROVED' ? activeMember?.id ?? p.approvedById : p.approvedById,
              updatedAt: now,
            }
          : p
      );
      setState((prev) => ({
        ...prev,
        payrolls: nextPayrolls,
        auditLogs: [
          makeAudit(prev, 'UPDATE_PAYROLL_STATUS', 'Payroll', payrollId, `Status payroll -> ${nextStatus}`),
          ...prev.auditLogs,
        ],
      }));
      syncKvPatchToServer(
        { payrolls: nextPayrolls },
        {
          action: 'UPDATE_PAYROLL_STATUS',
          entityType: 'Payroll',
          entityId: payrollId,
          details: `Status payroll -> ${nextStatus}`,
        }
      );
      showToast(`Status payroll diperbarui ke ${nextStatus}.`, 'success');
    },
    [activeMember, makeAudit, showToast, syncKvPatchToServer]
  );

  const addFinancialAdjustment = useCallback(
    (payrollId: string, amountRp: number, reason: string) => {
      const now = Date.now();
      const payroll = stateRef.current.payrolls.find((p) => p.id === payrollId);
      if (!payroll) return;
      const adj: FinancialAdjustment = {
        id: generateId('adj'),
        payrollId,
        technicianId: payroll.technicianId,
        technicianName: payroll.technicianName,
        periodMonth: payroll.periodMonth,
        amountRp,
        reason: reason.trim(),
        createdById: activeMember?.id ?? 'system',
        createdByName: activeMember?.displayName ?? 'Owner',
        createdAt: now,
      };
      const newAdjTotal = payroll.adjustmentTotalRp + amountRp;
      const net = Math.max(0, payroll.grossEarningsRp + newAdjTotal);
      const outstanding = Math.max(0, net - payroll.totalPaidRp);
      const nextAdjustments = [adj, ...stateRef.current.adjustments];
      const nextPayrolls = stateRef.current.payrolls.map((p) =>
        p.id === payrollId ? { ...p, adjustmentTotalRp: newAdjTotal, outstandingRp: outstanding, updatedAt: now } : p
      );
      const details = `${payroll.technicianName} adjustment Rp${amountRp.toLocaleString('id-ID')} (${reason})`;
      setState((prev) => ({
        ...prev,
        adjustments: nextAdjustments,
        payrolls: nextPayrolls,
        auditLogs: [makeAudit(prev, 'PAYROLL_ADJUSTMENT', 'Payroll', payrollId, details), ...prev.auditLogs],
      }));
      syncKvPatchToServer(
        { adjustments: nextAdjustments, payrolls: nextPayrolls },
        {
          action: 'PAYROLL_ADJUSTMENT',
          entityType: 'Payroll',
          entityId: payrollId,
          details,
        }
      );
      showToast('Penyesuaian (bonus/potongan) payroll dicatat.', 'success');
    },
    [activeMember, makeAudit, showToast, syncKvPatchToServer]
  );

  const recordPayrollPayment = useCallback<ReShoesContextValue['recordPayrollPayment']>(
    async (params) => {
      const res = await apiRequest('/api/payroll/payment', {
        method: 'POST',
        body: params,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mencatat pembayaran gaji teknisi.', 'error');
        return;
      }
      showToast('Pembayaran gaji teknisi berhasil dicatat.', 'success');
    },
    [apiRequest, showToast]
  );

  const updatePayroll = useCallback<ReShoesContextValue['updatePayroll']>(
    async (payrollId, patch) => {
      const res = await apiRequest(`/api/payroll/${encodeURIComponent(payrollId)}`, {
        method: 'PATCH',
        body: patch,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengedit payroll teknisi.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Data payroll teknisi berhasil diperbarui.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const updateTechnicianEarning = useCallback<ReShoesContextValue['updateTechnicianEarning']>(
    async (earningId, amountRp, reason) => {
      const res = await apiRequest(`/api/payroll/earning/${encodeURIComponent(earningId)}`, {
        method: 'PATCH',
        body: { amountRp, reason },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengubah nominal upah tahapan.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Nominal upah tahapan teknisi berhasil diperbarui.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const resetPayroll = useCallback<ReShoesContextValue['resetPayroll']>(
    async (payrollId, mode = 'RECALCULATE') => {
      const res = await apiRequest(`/api/payroll/${encodeURIComponent(payrollId)}/reset`, {
        method: 'POST',
        body: { mode },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mereset payroll teknisi.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(
        mode === 'DELETE'
          ? 'Payroll teknisi dihapus & status upah dikembalikan ke belum dibayar.'
          : 'Payroll teknisi berhasil direset & dihitung ulang dari data QC.',
        'success'
      );
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const resetPeriodPayroll = useCallback<ReShoesContextValue['resetPeriodPayroll']>(
    async (periodMonth) => {
      const res = await apiRequest('/api/payroll/reset-period', {
        method: 'POST',
        body: { periodMonth },
      });
      if (!res.ok) {
        showToast(res.error || `Gagal mereset payroll periode ${periodMonth}.`, 'error');
        return { ok: false, error: res.error };
      }
      showToast(`Seluruh payroll periode ${periodMonth} berhasil direset.`, 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const saveServiceTemplate = useCallback<ReShoesContextValue['saveServiceTemplate']>(
    async (template, syncActiveRates = true) => {
      const res = await apiRequest('/api/templates/save', {
        method: 'POST',
        body: { template, syncActiveRates },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menyimpan template layanan.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(
        syncActiveRates
          ? `Template ${template.name} disimpan & tarif tugas aktif disinkronkan.`
          : `Template layanan ${template.name} disimpan.`,
        'success'
      );
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const syncActiveRates = useCallback<ReShoesContextValue['syncActiveRates']>(
    async (reason) => {
      const res = await apiRequest<{ updatedCount?: number }>('/api/rates/sync-active', {
        method: 'POST',
        body: { reason },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menyinkronkan tarif ke antrean aktif.', 'error');
        return { ok: false, error: res.error };
      }
      const updatedCount = res.data?.updatedCount ?? 0;
      showToast(
        updatedCount > 0
          ? `${updatedCount} tugas aktif diperbarui mengikuti tarif tahapan & kebijakan upah terbaru.`
          : 'Semua tarif tugas aktif sudah sesuai dengan konfigurasi terbaru.',
        'success'
      );
      return { ok: true, updatedCount };
    },
    [apiRequest, showToast]
  );

  const saveCatalogItem = useCallback(
    (item: MasterServiceItem) => {
      const exists = stateRef.current.catalogItems.some((c) => c.catalogCode === item.catalogCode);
      const next = (exists
        ? stateRef.current.catalogItems.map((c) => (c.catalogCode === item.catalogCode ? item : c))
        : [...stateRef.current.catalogItems, item]
      ).sort((a, b) => a.sortOrder - b.sortOrder);
      setState((prev) => ({
        ...prev,
        catalogItems: next,
        auditLogs: [
          makeAudit(prev, 'SAVE_CATALOG', 'MasterServiceItem', item.catalogCode, `Simpan item katalog ${item.displayName}`),
          ...prev.auditLogs,
        ],
      }));
      syncKvPatchToServer(
        { catalogItems: next },
        {
          action: 'SAVE_CATALOG',
          entityType: 'MasterServiceItem',
          entityId: item.catalogCode,
          details: `Simpan item katalog ${item.displayName}`,
        }
      );
      showToast(`Item katalog "${item.displayName}" disimpan.`, 'success');
    },
    [makeAudit, showToast, syncKvPatchToServer]
  );

  const deleteCatalogItem = useCallback(
    (catalogCode: string) => {
      const next = stateRef.current.catalogItems.filter((c) => c.catalogCode !== catalogCode);
      setState((prev) => ({ ...prev, catalogItems: next }));
      syncKvPatchToServer({ catalogItems: next });
      showToast('Item katalog dihapus.', 'info');
    },
    [showToast, syncKvPatchToServer]
  );

  const saveInventoryItem = useCallback(
    (item: InventoryItem) => {
      const now = Date.now();
      const exists = stateRef.current.inventoryItems.some((i) => i.id === item.id);
      const nextItem = { ...item, updatedAt: now };
      const nextInventoryItems = exists
        ? stateRef.current.inventoryItems.map((i) => (i.id === item.id ? nextItem : i))
        : [...stateRef.current.inventoryItems, nextItem];
      setState((prev) => ({
        ...prev,
        inventoryItems: nextInventoryItems,
        auditLogs: [makeAudit(prev, 'SAVE_INVENTORY', 'InventoryItem', item.id, `Simpan SKU ${item.name}`), ...prev.auditLogs],
      }));
      syncKvPatchToServer(
        { inventoryItems: nextInventoryItems },
        {
          action: 'SAVE_INVENTORY',
          entityType: 'InventoryItem',
          entityId: item.id,
          details: `Simpan SKU ${item.name}`,
        }
      );
      showToast(`SKU "${item.name}" disimpan.`, 'success');
    },
    [makeAudit, showToast, syncKvPatchToServer]
  );

  const recordInventoryMovement = useCallback<ReShoesContextValue['recordInventoryMovement']>(
    (params) => {
      const now = Date.now();
      const item = stateRef.current.inventoryItems.find((i) => i.id === params.itemId);
      if (!item) return;
      const delta =
        params.movementType === 'STOCK_OUT_MANUAL' || params.movementType === 'STOCK_OUT_ORDER'
          ? -Math.abs(params.quantity)
          : params.movementType === 'ADJUSTMENT'
            ? params.quantity - item.currentStock
            : Math.abs(params.quantity);

      const after = params.movementType === 'ADJUSTMENT' ? params.quantity : item.currentStock + delta;

      const mov: InventoryMovement = {
        id: generateId('mov'),
        itemId: item.id,
        itemName: item.name,
        movementType: params.movementType,
        quantityDelta: delta,
        stockBefore: item.currentStock,
        stockAfter: after,
        unitCostRp: params.unitCostRp ?? item.unitCostRp,
        notes: params.notes?.trim() || null,
        actorUid: activeMember?.id ?? 'system',
        actorName: activeMember?.displayName ?? 'Admin',
        createdAt: now,
      };

      const nextInventoryItems = stateRef.current.inventoryItems.map((i) =>
        i.id === item.id
          ? { ...i, currentStock: after, unitCostRp: params.unitCostRp ?? i.unitCostRp, updatedAt: now }
          : i
      );
      const nextInventoryMovements = [mov, ...stateRef.current.inventoryMovements];
      const details = `${item.name} ${params.movementType}: ${delta >= 0 ? `+${delta}` : delta}`;

      setState((prev) => ({
        ...prev,
        inventoryItems: nextInventoryItems,
        inventoryMovements: nextInventoryMovements,
        auditLogs: [makeAudit(prev, 'INVENTORY_MOVEMENT', 'InventoryItem', item.id, details), ...prev.auditLogs],
      }));
      syncKvPatchToServer(
        { inventoryItems: nextInventoryItems, inventoryMovements: nextInventoryMovements },
        {
          action: 'INVENTORY_MOVEMENT',
          entityType: 'InventoryItem',
          entityId: item.id,
          details,
        }
      );
      showToast('Mutasi stok persediaan dicatat.', 'success');
    },
    [activeMember, makeAudit, showToast, syncKvPatchToServer]
  );

  const deleteInventoryItem = useCallback(
    (itemId: string) => {
      const next = stateRef.current.inventoryItems.filter((i) => i.id !== itemId);
      setState((prev) => ({ ...prev, inventoryItems: next }));
      syncKvPatchToServer({ inventoryItems: next });
      showToast('Item persediaan dihapus.', 'info');
    },
    [showToast, syncKvPatchToServer]
  );

  const saveTechnician = useCallback(
    async (tech: Technician) => {
      const now = Date.now();
      const exists = stateRef.current.technicians.some((t) => t.id === tech.id);
      const nextTech = { ...tech, updatedAt: now };
      const nextTechnicians = exists
        ? stateRef.current.technicians.map((t) => (t.id === tech.id ? nextTech : t))
        : [...stateRef.current.technicians, nextTech];
      setState((prev) => ({
        ...prev,
        technicians: nextTechnicians,
        auditLogs: [
          makeAudit(prev, 'SAVE_TECHNICIAN', 'Technician', tech.id, `Simpan profil teknisi ${tech.name}`),
          ...prev.auditLogs,
        ],
      }));
      await syncKvPatchToServer(
        { technicians: nextTechnicians },
        {
          action: 'SAVE_TECHNICIAN',
          entityType: 'Technician',
          entityId: tech.id,
          details: `Simpan profil teknisi ${tech.name}`,
        }
      );
      showToast(`Profil teknisi ${tech.name} disimpan.`, 'success');
    },
    [makeAudit, showToast, syncKvPatchToServer]
  );

  const updateSystemSettings = useCallback(
    async (patch: Partial<SystemSettings>) => {
      const nextSettings = { ...stateRef.current.settings, ...patch, updatedAt: Date.now() };
      setState((prev) => ({ ...prev, settings: nextSettings }));
      await syncKvPatchToServer(
        { settings: nextSettings },
        {
          action: 'UPDATE_SETTINGS',
          entityType: 'SystemSettings',
          entityId: nextSettings.id,
          details: `Perbarui konfigurasi workshop (${nextSettings.shopName})`,
        }
      );
      showToast('Pengaturan workshop disimpan.', 'success');
    },
    [showToast, syncKvPatchToServer]
  );

  const savePrinterSettings = useCallback(
    (printerSettings: PrinterReceiptSettings) => {
      const nextPrinter = {
        ...printerSettings,
        updatedById: activeMember?.id ?? 'system',
        updatedAt: Date.now(),
      };
      setState((prev) => ({ ...prev, printerSettings: nextPrinter }));
      syncKvPatchToServer({ printerSettings: nextPrinter });
      showToast('Konfigurasi printer & kwitansi disimpan.', 'success');
    },
    [activeMember, showToast, syncKvPatchToServer]
  );

  const saveWhatsAppTemplate = useCallback(
    (tpl: WhatsAppTemplate) => {
      const nextTemplates = stateRef.current.whatsappTemplates.map((w) =>
        w.templateKey === tpl.templateKey
          ? { ...tpl, updatedById: activeMember?.id ?? 'system', updatedAt: Date.now() }
          : w
      );
      setState((prev) => ({ ...prev, whatsappTemplates: nextTemplates }));
      syncKvPatchToServer({ whatsappTemplates: nextTemplates });
      showToast(`Template WhatsApp "${tpl.title}" diperbarui.`, 'success');
    },
    [activeMember, showToast, syncKvPatchToServer]
  );

  const recordWhatsAppLog = useCallback<ReShoesContextValue['recordWhatsAppLog']>(
    (log) => {
      const entry: WhatsAppMessageLog = {
        ...log,
        id: generateId('walog'),
        sentById: activeMember?.id ?? 'system',
        sentByName: activeMember?.displayName ?? 'Admin',
        createdAt: Date.now(),
      };
      const nextLogs = [entry, ...stateRef.current.whatsappLogs];
      setState((prev) => ({ ...prev, whatsappLogs: nextLogs }));
      syncKvPatchToServer({ whatsappLogs: nextLogs });
    },
    [activeMember, syncKvPatchToServer]
  );

  const approvePendingWhatsAppLog = useCallback(
    (logId: string) => {
      const nextLogs = stateRef.current.whatsappLogs.map((l) =>
        l.id === logId ? { ...l, status: 'OPENED_IN_WHATSAPP' as WhatsAppDeliveryStatus } : l
      );
      setState((prev) => ({ ...prev, whatsappLogs: nextLogs }));
      syncKvPatchToServer({ whatsappLogs: nextLogs });
      showToast('Log pesan WhatsApp disetujui.', 'success');
    },
    [showToast, syncKvPatchToServer]
  );

  const computeDryRunSummary = useCallback((): DryRunResetSummary => {
    const completedOrders = state.orders.filter((o) => !o.archived && o.status === 'COMPLETED');
    const orderIds = new Set(completedOrders.map((o) => o.id));
    const eligibleShoes = state.shoes.filter((s) => !s.archived && orderIds.has(s.orderId));
    const eligibleAssignments = state.assignments.filter((a) => !a.archived && orderIds.has(a.orderId));
    const blockedPendingQc = state.assignments.filter((a) => !a.archived && a.status === 'PENDING_QC').length;
    const blockedRework = state.assignments.filter((a) => !a.archived && a.status === 'REWORK').length;
    const blockedUnpaidPayrolls = state.payrolls.filter((p) => p.outstandingRp > 0 || p.status !== 'PAID').length;
    const canExecute =
      completedOrders.length > 0 && blockedPendingQc === 0 && blockedRework === 0 && blockedUnpaidPayrolls === 0;
    return {
      eligibleOrders: completedOrders.length,
      eligibleShoes: eligibleShoes.length,
      eligibleAssignments: eligibleAssignments.length,
      blockedPendingQc,
      blockedRework,
      blockedUnpaidPayrolls,
      canExecute,
    };
  }, [state.orders, state.shoes, state.assignments, state.payrolls]);

  const generateArchiveBatch = useCallback(
    (startMonth: string, endMonth: string) => {
      const dryRun = computeDryRunSummary();
      if (dryRun.eligibleOrders === 0) {
        showToast('Belum ada order berstatus Selesai yang siap diarsipkan.', 'warning');
        return null;
      }
      const now = Date.now();
      const batchId = generateId('arch');
      const totalEarnings = state.earnings.reduce((a, e) => a + e.amountRp, 0);
      const totalPaid = state.payrolls.reduce((a, p) => a + p.totalPaidRp, 0);
      const batch: ArchiveBatch = {
        id: batchId,
        periodLabel: `${startMonth} s/d ${endMonth}`,
        startMonth,
        endMonth,
        orderCount: dryRun.eligibleOrders,
        shoeCount: dryRun.eligibleShoes,
        assignmentCount: dryRun.eligibleAssignments,
        photoCount: state.workPhotos.length,
        totalEarningsRp: totalEarnings,
        totalPaidRp: totalPaid,
        payrollClear: dryRun.blockedUnpaidPayrolls === 0,
        qcClear: dryRun.blockedPendingQc === 0 && dryRun.blockedRework === 0,
        integrityHash: computeIntegrityHash(`${batchId}|${startMonth}|${endMonth}|${dryRun.eligibleOrders}|${totalEarnings}`),
        status: 'GENERATED',
        approvedById: null,
        createdAt: now,
        updatedAt: now,
      };
      const nextBatches = [batch, ...stateRef.current.archiveBatches];
      setState((prev) => ({
        ...prev,
        archiveBatches: nextBatches,
        auditLogs: [makeAudit(prev, 'GENERATE_ARCHIVE', 'ArchiveBatch', batchId, `Buat arsip ${batch.periodLabel}`), ...prev.auditLogs],
      }));
      syncKvPatchToServer(
        { archiveBatches: nextBatches },
        {
          action: 'GENERATE_ARCHIVE',
          entityType: 'ArchiveBatch',
          entityId: batchId,
          details: `Buat arsip ${batch.periodLabel}`,
        }
      );
      showToast(`Batch arsip ${batch.periodLabel} dibuat.`, 'success');
      return batch;
    },
    [computeDryRunSummary, state.earnings, state.payrolls, state.workPhotos.length, makeAudit, showToast, syncKvPatchToServer]
  );

  const verifyArchiveBatch = useCallback(
    (batchId: string) => {
      const nextBatches = stateRef.current.archiveBatches.map((b) =>
        b.id === batchId ? { ...b, status: 'VERIFIED' as const, updatedAt: Date.now() } : b
      );
      setState((prev) => ({ ...prev, archiveBatches: nextBatches }));
      syncKvPatchToServer({ archiveBatches: nextBatches });
      showToast('Hash integritas arsip terverifikasi.', 'success');
    },
    [showToast, syncKvPatchToServer]
  );

  const approveArchiveBatch = useCallback(
    (batchId: string) => {
      const nextBatches = stateRef.current.archiveBatches.map((b) =>
        b.id === batchId ? { ...b, status: 'APPROVED' as const, approvedById: activeMember?.id ?? 'acc_owner', updatedAt: Date.now() } : b
      );
      setState((prev) => ({ ...prev, archiveBatches: nextBatches }));
      syncKvPatchToServer({ archiveBatches: nextBatches });
      showToast('Batch arsip disetujui Owner.', 'success');
    },
    [activeMember, showToast, syncKvPatchToServer]
  );

  const executeArchiveReset = useCallback(
    async (batchId: string) => {
      const res = await apiRequest('/api/archive/execute-reset', {
        method: 'POST',
        body: { batchId },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengeksekusi reset arsip.', 'error');
        return;
      }
      showToast('Reset operasional selesai. Data akrual & P&L Owner tetap terjaga.', 'success');
    },
    [apiRequest, showToast]
  );

  const executeMonthlyBatchReset = useCallback(
    (orderIds: string[]) => {
      orderIds.forEach((id) => {
        void deleteOrder(id);
      });
      showToast(`${orderIds.length} order pada bulan terpilih diproses reset.`, 'success');
    },
    [deleteOrder, showToast]
  );

  const setOwnerCustomRange = useCallback((start: number | null, end: number | null) => {
    setOwnerCustomStartMillis(start);
    setOwnerCustomEndMillis(end);
  }, []);

  const ownerAnalytics = useMemo(() => {
    if (!activeMember || activeMember.role === 'TECHNICIAN') {
      return computeFullAnalytics({
        orders: [],
        shoes: [],
        earnings: [],
        operatingExpenses: [],
        otherEntries: [],
        qcInspections: [],
        inventoryItems: [],
        target: state.ownerTarget,
        filter: ownerPeriodFilter,
        customStartMillis: ownerCustomStartMillis,
        customEndMillis: ownerCustomEndMillis,
      });
    }
    return computeFullAnalytics({
      orders: state.orders,
      shoes: state.shoes,
      earnings: state.earnings,
      operatingExpenses: state.operatingExpenses,
      otherEntries: state.otherFinancialEntries,
      qcInspections: state.qcInspections,
      inventoryItems: state.inventoryItems,
      target: state.ownerTarget,
      filter: ownerPeriodFilter,
      customStartMillis: ownerCustomStartMillis,
      customEndMillis: ownerCustomEndMillis,
    });
  }, [
    activeMember,
    state.orders,
    state.shoes,
    state.earnings,
    state.operatingExpenses,
    state.otherFinancialEntries,
    state.qcInspections,
    state.inventoryItems,
    state.ownerTarget,
    ownerPeriodFilter,
    ownerCustomStartMillis,
    ownerCustomEndMillis,
  ]);

  const saveOpex = useCallback<ReShoesContextValue['saveOpex']>(
    (opex) => {
      const now = Date.now();
      const exists = opex.id ? stateRef.current.operatingExpenses.some((x) => x.id === opex.id) : false;
      const id = opex.id || generateId('opex');
      const nextRow: OperatingExpense = {
        id,
        expenseDateMillis: opex.expenseDateMillis,
        categoryCode: opex.categoryCode,
        categoryName: opex.categoryName,
        title: opex.title.trim(),
        description: opex.description?.trim() || null,
        amountRp: Math.max(0, opex.amountRp),
        paymentMethod: opex.paymentMethod,
        vendorName: opex.vendorName?.trim() || null,
        paymentAccount: opex.paymentAccount?.trim() || null,
        receiptImageDataUrl: opex.receiptImageDataUrl ?? null,
        status: opex.status,
        createdById: activeMember?.id ?? 'acc_owner',
        createdByName: activeMember?.displayName ?? 'Owner ReShoes',
        approvedById: opex.status === 'APPROVED' ? activeMember?.id ?? 'acc_owner' : null,
        createdAt: now,
        updatedAt: now,
      };
      const nextOpex = exists
        ? stateRef.current.operatingExpenses.map((x) => (x.id === id ? { ...x, ...nextRow, createdAt: x.createdAt } : x))
        : [nextRow, ...stateRef.current.operatingExpenses];
      const details = `OPEX "${nextRow.title}" Rp${nextRow.amountRp.toLocaleString('id-ID')} (${nextRow.status})`;
      setState((prev) => ({
        ...prev,
        operatingExpenses: nextOpex,
        auditLogs: [makeAudit(prev, 'SAVE_OPEX', 'OperatingExpense', id, details), ...prev.auditLogs],
      }));
      syncKvPatchToServer(
        { operatingExpenses: nextOpex },
        {
          action: 'SAVE_OPEX',
          entityType: 'OperatingExpense',
          entityId: id,
          details,
        }
      );
      showToast('Biaya operasional (OPEX) disimpan.', 'success');
    },
    [activeMember, makeAudit, showToast, syncKvPatchToServer]
  );

  const updateOpexStatus = useCallback(
    (opexId: string, status: OpexStatus) => {
      const nextOpex = stateRef.current.operatingExpenses.map((x) =>
        x.id === opexId
          ? { ...x, status, approvedById: status === 'APPROVED' ? activeMember?.id ?? 'acc_owner' : x.approvedById, updatedAt: Date.now() }
          : x
      );
      setState((prev) => ({ ...prev, operatingExpenses: nextOpex }));
      syncKvPatchToServer({ operatingExpenses: nextOpex });
      showToast(`Status OPEX diubah ke ${status}.`, 'success');
    },
    [activeMember, showToast, syncKvPatchToServer]
  );

  const deleteOpex = useCallback(
    (opexId: string) => {
      const nextOpex = stateRef.current.operatingExpenses.filter((x) => x.id !== opexId);
      setState((prev) => ({ ...prev, operatingExpenses: nextOpex }));
      syncKvPatchToServer({ operatingExpenses: nextOpex });
      showToast('Catatan OPEX dihapus.', 'info');
    },
    [showToast, syncKvPatchToServer]
  );

  const saveOwnerTarget = useCallback(
    (patch: Partial<OwnerFinancialTarget>) => {
      const nextTarget = {
        ...stateRef.current.ownerTarget,
        ...patch,
        updatedById: activeMember?.id ?? 'acc_owner',
        updatedAt: Date.now(),
      };
      setState((prev) => ({ ...prev, ownerTarget: nextTarget }));
      syncKvPatchToServer({ ownerTarget: nextTarget });
      showToast('Target keuangan Owner disimpan.', 'success');
    },
    [activeMember, showToast, syncKvPatchToServer]
  );

  const saveOtherFinancialEntry = useCallback<ReShoesContextValue['saveOtherFinancialEntry']>(
    (entry) => {
      const now = Date.now();
      const id = entry.id || generateId('oth');
      const next: OtherFinancialEntry = {
        id,
        entryDateMillis: entry.entryDateMillis,
        entryType: entry.entryType,
        title: entry.title.trim(),
        notes: entry.notes?.trim() || null,
        amountRp: Math.max(0, entry.amountRp),
        createdById: activeMember?.id ?? 'acc_owner',
        createdByName: activeMember?.displayName ?? 'Owner ReShoes',
        createdAt: now,
      };
      const nextEntries = [next, ...stateRef.current.otherFinancialEntries];
      setState((prev) => ({ ...prev, otherFinancialEntries: nextEntries }));
      syncKvPatchToServer({ otherFinancialEntries: nextEntries });
      showToast('Pos pendapatan/beban non-operasional dicatat.', 'success');
    },
    [activeMember, showToast, syncKvPatchToServer]
  );

  const deleteOtherFinancialEntry = useCallback(
    (entryId: string) => {
      const nextEntries = stateRef.current.otherFinancialEntries.filter((x) => x.id !== entryId);
      setState((prev) => ({ ...prev, otherFinancialEntries: nextEntries }));
      syncKvPatchToServer({ otherFinancialEntries: nextEntries });
    },
    [syncKvPatchToServer]
  );

  const lockFinancialSnapshot = useCallback(() => {
    const c = ownerAnalytics.current;
    const w = ownerAnalytics.window;
    const snap: FinancialPeriodSnapshot = {
      id: generateId('snap'),
      periodLabel: w.label,
      periodStartMillis: w.startMillis,
      periodEndMillis: w.endMillis,
      recognizedRevenueRp: c.recognizedRevenueRp,
      directMaterialCostRp: c.directMaterialCostRp,
      approvedTechnicianWagesRp: c.approvedTechnicianWagesRp,
      contributionProfitRp: c.contributionProfitRp,
      totalOpexRp: c.totalOpexRp,
      operatingProfitRp: c.operatingProfitRp,
      otherIncomeRp: c.otherIncomeRp,
      otherExpenseRp: c.otherExpenseRp,
      taxExpenseRp: c.taxExpenseRp,
      netProfitRp: c.netProfitRp,
      totalOrdersCount: c.completedOrdersCount,
      totalPairsCount: c.completedPairsCount,
      lockedById: activeMember?.id ?? 'acc_owner',
      lockedByName: activeMember?.displayName ?? 'Owner ReShoes',
      lockedAtMillis: Date.now(),
    };
    const nextSnapshots = [snap, ...stateRef.current.financialSnapshots];
    setState((prev) => ({
      ...prev,
      financialSnapshots: nextSnapshots,
      auditLogs: [
        makeAudit(prev, 'LOCK_FINANCIAL_SNAPSHOT', 'FinancialPeriodSnapshot', snap.id, `Kunci snapshot P&L ${w.label}`),
        ...prev.auditLogs,
      ],
    }));
    syncKvPatchToServer(
      { financialSnapshots: nextSnapshots },
      {
        action: 'LOCK_FINANCIAL_SNAPSHOT',
        entityType: 'FinancialPeriodSnapshot',
        entityId: snap.id,
        details: `Kunci snapshot P&L ${w.label}`,
      }
    );
    showToast(`Snapshot keuangan periode "${w.label}" dikunci permanen.`, 'success');
  }, [ownerAnalytics, activeMember, makeAudit, showToast, syncKvPatchToServer]);

  const runAiFinancialAnalysis = useCallback(async () => {
    const token = authTokenRef.current;
    if (!token) {
      setAiNarrativeState({ status: 'error', message: 'Sesi Owner belum aktif.' });
      return;
    }
    setAiNarrativeState({ status: 'loading' });
    try {
      const payload = buildAiPromptSummary(ownerAnalytics);
      const res = await fetch(buildApiUrl('/api/owner/ai-analysis'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ payload }),
      });
      const json = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !json.text) {
        setAiNarrativeState({
          status: 'error',
          message: json.error || `Gagal menjalankan analisis AI (HTTP ${res.status}).`,
        });
        return;
      }
      setAiNarrativeState({ status: 'success', text: json.text, generatedAt: Date.now() });
    } catch (err) {
      setAiNarrativeState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Koneksi ke server AI gagal.',
      });
    }
  }, [buildApiUrl, ownerAnalytics]);

  const getDatabasePersistenceInfo = useCallback<ReShoesContextValue['getDatabasePersistenceInfo']>(async () => {
    const res = await apiRequest<DatabasePersistenceInfo>('/api/backup/status', { method: 'GET' });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error };
    }
    return { ok: true, info: res.data };
  }, [apiRequest]);

  const createDatabaseBackupCheckpoint = useCallback<ReShoesContextValue['createDatabaseBackupCheckpoint']>(async () => {
    const res = await apiRequest<{ backupFile?: string | null; info?: DatabasePersistenceInfo }>('/api/backup/create', {
      method: 'POST',
    });
    if (!res.ok || !res.data) {
      showToast(res.error || 'Gagal membuat checkpoint backup database.', 'error');
      return { ok: false, error: res.error };
    }
    showToast('Backup pengaman database (.db) berhasil disimpan di server.', 'success');
    return { ok: true, backupFile: res.data.backupFile, info: res.data.info };
  }, [apiRequest, showToast]);

  const exportDatabaseBackup = useCallback<ReShoesContextValue['exportDatabaseBackup']>(async () => {
    const res = await apiRequest<unknown>('/api/backup/export', { method: 'GET' });
    if (!res.ok || !res.data) {
      showToast(res.error || 'Gagal mengekspor backup database.', 'error');
      return { ok: false, error: res.error };
    }
    showToast('Backup penuh database siap diunduh.', 'success');
    return { ok: true, backup: res.data };
  }, [apiRequest, showToast]);

  const fetchOwnerPinRecordsIfChanged = useCallback(async (): Promise<PinRecordEntry[] | undefined> => {
    const currentMember = stateRef.current.members.find((m) => m.id === stateRef.current.activeMemberId && m.active);
    if (!currentMember || currentMember.role !== 'OWNER' || !authTokenRef.current) {
      return undefined;
    }
    const pinSig = stateRef.current.members
      .map((m) => `${m.id}:${m.hasPin ? '1' : '0'}:${m.pinUpdatedAt ?? 0}`)
      .join('|');
    if (cachedPinRecordsRef.current?.pinSig === pinSig) {
      return cachedPinRecordsRef.current.records;
    }
    try {
      const res = await fetch(buildApiUrl('/api/backup/export'), {
        headers: { Authorization: `Bearer ${authTokenRef.current}` },
      });
      if (!res.ok) return cachedPinRecordsRef.current?.records;
      const json = (await res.json()) as { pinRecords?: PinRecordEntry[] };
      const records = Array.isArray(json.pinRecords) ? json.pinRecords : [];
      cachedPinRecordsRef.current = { pinSig, records };
      return records;
    } catch {
      return cachedPinRecordsRef.current?.records;
    }
  }, [buildApiUrl]);

  const refreshFirestoreSummary = useCallback(async () => {
    if (!firebaseAuth.currentUser?.emailVerified) {
      setFirestoreSyncStatus((prev) => ({
        ...prev,
        status: 'auth_required',
        error: 'Login menggunakan akun Gmail Google Sign-In untuk memeriksa Cloud Firestore.',
      }));
      return;
    }
    try {
      const meta = await fetchWorkshopCloudMeta();
      setFirestoreSyncStatus((prev) => ({
        ...prev,
        status: meta.exists ? 'synced' : 'idle',
        lastSyncedAt: meta.updatedAtMillis ?? prev.lastSyncedAt,
        cloudOrdersCount: meta.ordersCount,
        cloudShoesCount: meta.shoesCount,
        cloudRevision: meta.cloudRevision,
        error: null,
        quotaUrl: null,
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membaca status Cloud Firestore.';
      setFirestoreSyncStatus((prev) => ({
        ...prev,
        status: 'error',
        error: msg,
        quotaUrl: isFirestoreQuotaError(msg) ? FIRESTORE_QUOTA_UPGRADE_URL : null,
      }));
    }
  }, []);

  const syncNowToFirestore = useCallback(
    async (forceFull = false): Promise<ActionResult> => {
      if (cloudSyncInFlightRef.current) {
        return { ok: false, error: 'Sinkronisasi Cloud Firestore sedang berjalan.' };
      }
      const fbUser = firebaseAuth.currentUser;
      if (!fbUser || !fbUser.emailVerified) {
        setFirestoreSyncStatus((prev) => ({
          ...prev,
          status: 'auth_required',
          error: 'Masuk dengan akun Gmail workshop di browser untuk menyinkronkan ke Cloud Firestore.',
        }));
        return { ok: false, error: 'Login Gmail terverifikasi diperlukan untuk menulis ke Cloud Firestore.' };
      }
      cloudSyncInFlightRef.current = true;
      setFirestoreSyncStatus((prev) => ({ ...prev, status: 'syncing', error: null }));
      try {
        const currentMember = stateRef.current.members.find((m) => m.id === stateRef.current.activeMemberId && m.active);
        const pinRecords =
          currentMember?.role === 'OWNER' ? await fetchOwnerPinRecordsIfChanged() : undefined;
        const result = await syncWorkshopStateToFirestore({
          state: stateRef.current,
          actorName: currentMember?.displayName || fbUser.displayName || fbUser.email || 'Workshop User',
          pinRecords,
          forceFull,
        });
        if (!result.synced) {
          const reasonMap: Record<string, string> = {
            AUTH_REQUIRED: 'Login Gmail terverifikasi diperlukan.',
            NO_STAFF_GRANT: 'Akun Gmail ini belum mendapat grant akses Cloud Firestore dari Owner.',
            WORKSHOP_NOT_INITIALIZED: 'Workshop cloud belum diinisialisasi oleh Owner (shoesre7@gmail.com).',
          };
          const errMsg = reasonMap[result.reason || ''] || 'Sinkronisasi Cloud Firestore dilewati.';
          setFirestoreSyncStatus((prev) => ({
            ...prev,
            status: result.reason === 'AUTH_REQUIRED' ? 'auth_required' : 'error',
            error: errMsg,
          }));
          return { ok: false, error: errMsg };
        }
        setFirestoreSyncStatus({
          status: 'synced',
          lastSyncedAt: Date.now(),
          cloudOrdersCount: result.ordersCount,
          cloudShoesCount: result.shoesCount,
          cloudRevision: result.cloudRevision,
          error: null,
          quotaUrl: null,
          skippedPhotosCount: result.skippedOversizedPhotos,
        });
        return { ok: true };
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : 'Gagal menyinkronkan ke Cloud Firestore.';
        let readable = rawMsg;
        try {
          const parsed = JSON.parse(rawMsg) as { error?: string };
          if (parsed && parsed.error) readable = parsed.error;
        } catch {
          // Keep raw string
        }
        const quota = isFirestoreQuotaError(readable);
        setFirestoreSyncStatus((prev) => ({
          ...prev,
          status: quota || /offline|unavailable|network/i.test(readable) ? (quota ? 'error' : 'offline') : 'error',
          error: quota
            ? 'Kuota harian gratis Cloud Firestore penuh. Upgrade paket Blaze di Firebase Console.'
            : readable,
          quotaUrl: quota ? FIRESTORE_QUOTA_UPGRADE_URL : null,
        }));
        return { ok: false, error: readable };
      } finally {
        cloudSyncInFlightRef.current = false;
      }
    },
    [fetchOwnerPinRecordsIfChanged]
  );

  const restoreDatabaseBackup = useCallback<ReShoesContextValue['restoreDatabaseBackup']>(
    async (payload) => {
      const res = await apiRequest<{
        token?: string;
        member?: WorkshopMember;
        isOwnerSession?: boolean;
        ownerMemberId?: string | null;
        needsCloudRestore?: boolean;
      }>('/api/backup/restore', {
        method: 'POST',
        body: payload,
        timeoutMs: 120_000,
        forceApplySnapshot: true,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memulihkan backup database.', 'error');
        return { ok: false, error: res.error };
      }
      setNeedsCloudRestore(false);
      cachedPinRecordsRef.current = null;
      if (res.data?.token) {
        authTokenRef.current = res.data.token;
        setAuthToken(res.data.token);
      }
      if (res.data?.member) {
        const restoredMember = res.data.member;
        setState((prev) => ({ ...prev, activeMemberId: restoredMember.id }));
      }
      if (typeof res.data?.isOwnerSession === 'boolean') {
        setIsOwnerSession(res.data.isOwnerSession);
      }
      if (res.data?.ownerMemberId !== undefined) {
        setOwnerMemberId(res.data.ownerMemberId);
      }
      if (!autoRestoreRunningRef.current && firebaseAuth.currentUser?.emailVerified && (stateRef.current.settings.autoSyncFirestore ?? true)) {
        setTimeout(() => void syncNowToFirestore(true), 300);
      }
      showToast('Database berhasil dipulihkan dari file backup.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast, syncNowToFirestore]
  );

  const restoreFromFirestoreCloud = useCallback(async (): Promise<ActionResult> => {
    const fbUser = firebaseAuth.currentUser;
    const currentMember = stateRef.current.members.find((m) => m.id === stateRef.current.activeMemberId && m.active);
    if (!fbUser || !fbUser.emailVerified || currentMember?.role !== 'OWNER') {
      const msg = 'Pemulihan dari Cloud Firestore memerlukan akun Owner (shoesre7@gmail.com) yang terhubung Gmail.';
      showToast(msg, 'error');
      return { ok: false, error: msg };
    }
    autoRestoreRunningRef.current = true;
    setFirestoreSyncStatus((prev) => ({ ...prev, status: 'syncing', error: null }));
    try {
      const payload = await loadBackupPayloadFromFirestore();
      const res = await restoreDatabaseBackup(payload);
      if (!res.ok) {
        setFirestoreSyncStatus((prev) => ({ ...prev, status: 'error', error: res.error || 'Gagal memulihkan backup.' }));
        return res;
      }
      setFirestoreSyncStatus((prev) => ({
        ...prev,
        status: 'synced',
        lastSyncedAt: Date.now(),
        cloudOrdersCount: payload.snapshot.orders?.length ?? prev.cloudOrdersCount,
        cloudShoesCount: payload.snapshot.shoes?.length ?? prev.cloudShoesCount,
        error: null,
        quotaUrl: null,
      }));
      return { ok: true };
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Gagal memuat data dari Cloud Firestore.';
      const quota = isFirestoreQuotaError(rawMsg);
      setFirestoreSyncStatus((prev) => ({
        ...prev,
        status: 'error',
        error: rawMsg,
        quotaUrl: quota ? FIRESTORE_QUOTA_UPGRADE_URL : null,
      }));
      showToast(rawMsg, 'error');
      return { ok: false, error: rawMsg };
    } finally {
      autoRestoreRunningRef.current = false;
    }
  }, [restoreDatabaseBackup, showToast]);

  // Verify Cloud Firestore connectivity once at startup
  useEffect(() => {
    void testFirestoreConnection().catch(() => {
      setFirestoreSyncStatus((prev) => ({
        ...prev,
        status: 'offline',
        error: 'Cloud Firestore tidak terjangkau saat ini (offline).',
      }));
    });
  }, []);

  // Automatic fresh-boot cloud restore or first-time cloud baseline push
  useEffect(() => {
    if (!activeMember || !needsCloudRestore || connectedGmail.checking || autoRestoreRunningRef.current) {
      return;
    }
    const fbUser = firebaseAuth.currentUser;
    if (!fbUser || !fbUser.emailVerified) {
      if (cloudWarnedMemberRef.current !== activeMember.id) {
        cloudWarnedMemberRef.current = activeMember.id;
        setFirestoreSyncStatus((prev) => ({ ...prev, status: 'auth_required' }));
        showToast(
          'Server baru dimulai ulang. Masuk dengan Gmail Owner (shoesre7@gmail.com) agar data Cloud Firestore dipulihkan otomatis.',
          'warning'
        );
      }
      return;
    }
    const attemptKey = `${activeMember.id}:${fbUser.uid}`;
    if (cloudRestoreAttemptedKeyRef.current === attemptKey) {
      return;
    }
    cloudRestoreAttemptedKeyRef.current = attemptKey;

    let cancelled = false;
    (async () => {
      autoRestoreRunningRef.current = true;
      try {
        const meta = await fetchWorkshopCloudMeta();
        if (cancelled) return;
        const hasCloudData = meta.exists && (meta.ordersCount > 0 || meta.customersCount > 0 || meta.cloudRevision > 0);
        if (hasCloudData) {
          if (activeMember.role === 'OWNER') {
            setFirestoreSyncStatus((prev) => ({ ...prev, status: 'syncing', error: null }));
            const payload = await loadBackupPayloadFromFirestore();
            if (cancelled) return;
            const restored = await restoreDatabaseBackup(payload);
            if (restored.ok) {
              setNeedsCloudRestore(false);
              setFirestoreSyncStatus({
                status: 'synced',
                lastSyncedAt: Date.now(),
                cloudOrdersCount: meta.ordersCount,
                cloudShoesCount: meta.shoesCount,
                cloudRevision: meta.cloudRevision,
                error: null,
                quotaUrl: null,
              });
              showToast(
                `Server baru aktif ulang — data workshop (${meta.ordersCount} order) otomatis dipulihkan dari Cloud Firestore.`,
                'success'
              );
            }
          } else if (cloudWarnedMemberRef.current !== activeMember.id) {
            cloudWarnedMemberRef.current = activeMember.id;
            showToast(
              `Server baru dimulai ulang. Minta Owner (${meta.ownerEmail}) masuk sebentar untuk memulihkan ${meta.ordersCount} order dari Cloud Firestore.`,
              'warning'
            );
          }
          return;
        }

        if (activeMember.role === 'OWNER') {
          if (!meta.exists) {
            await syncNowToFirestore(true);
          }
          if (authTokenRef.current) {
            await fetch(buildApiUrl('/api/backup/cloud-checked'), {
              method: 'POST',
              headers: { Authorization: `Bearer ${authTokenRef.current}` },
            }).catch(() => undefined);
          }
          if (!cancelled) {
            setNeedsCloudRestore(false);
          }
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Gagal memeriksa Cloud Firestore saat boot.';
          setFirestoreSyncStatus((prev) => ({
            ...prev,
            status: 'error',
            error: msg,
            quotaUrl: isFirestoreQuotaError(msg) ? FIRESTORE_QUOTA_UPGRADE_URL : null,
          }));
        }
      } finally {
        autoRestoreRunningRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activeMember,
    buildApiUrl,
    connectedGmail.checking,
    connectedGmail.connected,
    needsCloudRestore,
    restoreDatabaseBackup,
    showToast,
    syncNowToFirestore,
  ]);

  // Fast O(1) mutation fingerprint over operational & config slices (excludes activeMemberId & appearanceMode)
  const operationalMutationTick = useMemo(
    () => ({
      settings: state.settings,
      members: state.members,
      invites: state.invites,
      technicians: state.technicians,
      templates: state.templates,
      catalogItems: state.catalogItems,
      inventoryItems: state.inventoryItems,
      inventoryMovements: state.inventoryMovements,
      customers: state.customers,
      partners: state.partners,
      pairInventoryUsage: state.pairInventoryUsage,
      paymentTransactions: state.paymentTransactions,
      holdRequests: state.holdRequests,
      reworkRecords: state.reworkRecords,
      googleSyncLogs: state.googleSyncLogs,
      orders: state.orders,
      shoes: state.shoes,
      assignments: state.assignments,
      workPhotos: state.workPhotos,
      orderPhotos: state.orderPhotos,
      qcInspections: state.qcInspections,
      earnings: state.earnings,
      payrolls: state.payrolls,
      payrollPayments: state.payrollPayments,
      adjustments: state.adjustments,
      archiveBatches: state.archiveBatches,
      auditLogs: state.auditLogs,
      operatingExpenses: state.operatingExpenses,
      otherFinancialEntries: state.otherFinancialEntries,
      ownerTarget: state.ownerTarget,
      financialSnapshots: state.financialSnapshots,
      printerSettings: state.printerSettings,
      whatsappTemplates: state.whatsappTemplates,
      whatsappLogs: state.whatsappLogs,
      stageHistory: state.stageHistory,
      notifications: state.notifications,
      queueOverrides: state.queueOverrides,
      productionAuditLogs: state.productionAuditLogs,
    }),
    [
      state.settings,
      state.members,
      state.invites,
      state.technicians,
      state.templates,
      state.catalogItems,
      state.inventoryItems,
      state.inventoryMovements,
      state.customers,
      state.partners,
      state.pairInventoryUsage,
      state.paymentTransactions,
      state.holdRequests,
      state.reworkRecords,
      state.googleSyncLogs,
      state.orders,
      state.shoes,
      state.assignments,
      state.workPhotos,
      state.orderPhotos,
      state.qcInspections,
      state.earnings,
      state.payrolls,
      state.payrollPayments,
      state.adjustments,
      state.archiveBatches,
      state.auditLogs,
      state.operatingExpenses,
      state.otherFinancialEntries,
      state.ownerTarget,
      state.financialSnapshots,
      state.printerSettings,
      state.whatsappTemplates,
      state.whatsappLogs,
      state.stageHistory,
      state.notifications,
      state.queueOverrides,
      state.productionAuditLogs,
    ]
  );

  // Debounced incremental auto-sync to Cloud Firestore (skips when autoSyncFirestore === false or offline or pending restore)
  useEffect(() => {
    if (!activeMember || needsCloudRestore || autoRestoreRunningRef.current) return;
    if ((state.settings.autoSyncFirestore ?? true) === false) return;
    if (!firebaseAuth.currentUser?.emailVerified) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const timer = setTimeout(() => {
      void syncNowToFirestore(false);
    }, 2500);
    return () => clearTimeout(timer);
  }, [
    activeMember,
    connectedGmail.connected,
    needsCloudRestore,
    operationalMutationTick,
    state.settings.autoSyncFirestore,
    syncNowToFirestore,
  ]);

  const getSupabaseBackupStatus = useCallback<ReShoesContextValue['getSupabaseBackupStatus']>(async () => {
    const res = await apiRequest<SupabaseBackupStatusInfo>('/api/backup/supabase/status', { method: 'GET' });
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error };
    }
    return { ok: true, status: res.data };
  }, [apiRequest]);

  const pushSupabaseBackup = useCallback<ReShoesContextValue['pushSupabaseBackup']>(
    async (label = 'pre_update') => {
      const res = await apiRequest<{ backup: SupabaseBackupSummary; status?: SupabaseBackupStatusInfo }>(
        '/api/backup/supabase/push',
        {
          method: 'POST',
          body: { label },
          timeoutMs: 60_000,
        }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Gagal mencadangkan database ke Supabase.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(
        `Backup Supabase tersimpan (${res.data.backup.ordersCount} order, ${res.data.backup.shoesCount} sepatu).`,
        'success'
      );
      return { ok: true, backup: res.data.backup, status: res.data.status };
    },
    [apiRequest, showToast]
  );

  const restoreFromSupabaseBackup = useCallback<ReShoesContextValue['restoreFromSupabaseBackup']>(
    async (backupId) => {
      const res = await apiRequest<{ summary?: SupabaseBackupSummary }>('/api/backup/supabase/restore', {
        method: 'POST',
        body: { backupId },
        timeoutMs: 120_000,
        forceApplySnapshot: true,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memulihkan database dari Supabase.', 'error');
        return { ok: false, error: res.error };
      }
      setNeedsCloudRestore(false);
      showToast(
        res.data?.summary
          ? `Data dipulihkan dari Supabase (${res.data.summary.ordersCount} order, ${res.data.summary.shoesCount} sepatu).`
          : 'Database berhasil dipulihkan dari Supabase.',
        'success'
      );
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const loadDemoWorkshopData = useCallback(
    async (forceOverwrite?: boolean) => {
      const force = typeof forceOverwrite === 'boolean' ? forceOverwrite : false;
      const res = await apiRequest('/api/demo/load', {
        method: 'POST',
        body: { forceOverwrite: force },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memuat simulasi antrean workshop.', 'error');
        return;
      }
      setNeedsCloudRestore(false);
      if (firebaseAuth.currentUser?.emailVerified && isOwner && (stateRef.current.settings.autoSyncFirestore ?? true)) {
        setTimeout(() => void syncNowToFirestore(true), 250);
      }
      showToast('Skenario produksi FIFO berhasil dimuat (3 order, 5 WO, antrean aktif).', 'success');
    },
    [apiRequest, isOwner, showToast, syncNowToFirestore]
  );

  const loadFullMonthSimulationData = useCallback(
    async (forceOverwrite?: boolean, days = 30): Promise<ActionResult> => {
      const force = typeof forceOverwrite === 'boolean' ? forceOverwrite : false;
      const res = await apiRequest<{
        summary?: {
          daysSpan: number;
          ordersCount: number;
          shoesCount: number;
          completedShoesCount: number;
          activeQueueCount: number;
          earningsCount: number;
          opexCount: number;
        };
      }>('/api/demo/load-month', {
        method: 'POST',
        body: { forceOverwrite: force, days },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memuat simulasi data 1 bulan penuh.', 'error');
        return { ok: false, error: res.error };
      }
      setNeedsCloudRestore(false);
      if (firebaseAuth.currentUser?.emailVerified && isOwner && (stateRef.current.settings.autoSyncFirestore ?? true)) {
        setTimeout(() => void syncNowToFirestore(true), 250);
      }
      const sum = res.data?.summary;
      showToast(
        sum
          ? `Simulasi ${sum.daysSpan} hari dimuat: ${sum.ordersCount} order (${sum.shoesCount} pasang, ${sum.completedShoesCount} selesai, ${sum.activeQueueCount} antrean aktif, ${sum.opexCount} OPEX).`
          : 'Simulasi data dummy 1 bulan penuh berhasil dimuat.',
        'success'
      );
      return { ok: true };
    },
    [apiRequest, isOwner, showToast, syncNowToFirestore]
  );

  const clearAllOperationalData = useCallback(async () => {
    const res = await apiRequest('/api/demo/clear', { method: 'POST' });
    if (!res.ok) {
      showToast(res.error || 'Gagal membersihkan data operasional.', 'error');
      return;
    }
    setNeedsCloudRestore(false);
    setAiNarrativeState({ status: 'idle' });
    if (firebaseAuth.currentUser?.emailVerified && isOwner && (stateRef.current.settings.autoSyncFirestore ?? true)) {
      setTimeout(() => void syncNowToFirestore(true), 250);
    }
    showToast('Semua data operasional telah dibersihkan (backup pengaman tersimpan otomatis).', 'info');
  }, [apiRequest, isOwner, showToast, syncNowToFirestore]);

  const value = useMemo<ReShoesContextValue>(
    () => ({
      state,
      activeMember,
      activeTechnician,
      isManager,
      isOwner,
      isAdmin,
      isTechnician,
      currentScreen,
      setCurrentScreen,
      highlightedShoeId,
      setHighlightedShoeId,
      connectionStatus,
      lastSyncedAt,
      serverUrl,
      defaultApkServerUrl,
      isStandaloneApp,
      ownerInitialized,
      isOwnerSession,
      ownerMemberId,
      authToken,
      isSyncing,
      firestoreSyncStatus,
      needsCloudRestore,
      syncNowToFirestore,
      restoreFromFirestoreCloud,
      refreshFirestoreSummary,
      setServerUrl,
      resetServerUrlToDefault,
      testServerConnection,
      refreshFromServer,
      toasts,
      showToast,
      dismissToast,
      setAppearanceMode,
      setupInitialOwnerPin,
      connectedGmail,
      connectAndLoginWithGmail,
      disconnectGmailAccount,
      loginWithEmail,
      switchToMember,
      returnToOwner,
      loginAsMember,
      logout,
      setMemberPin,
      createWorkshopMember,
      createEmailInvite,
      revokeEmailInvite,
      inviteWorkshopMember,
      toggleMemberActive,
      deleteInvite,
      deleteMember,
      createOrderWithShoes,
      recordOrderPosPayment,
      reverseOrderPayment,
      updateShoeFinancials,
      updateShoeDeadline,
      addPairInventoryUsage,
      updatePairInventoryUsageStatus,
      upsertCustomer,
      deleteCustomer,
      upsertPartner,
      deletePartner,
      requestHold,
      reviewHoldRequest,
      addGoogleSyncLog,
      addPhotosToOrder,
      deleteOrder,
      updateOrderStatus,
      updateOrderDetails,
      updateShoeStages,
      claimAssignment,
      startAssignment,
      uploadWorkPhoto,
      submitToQc,
      reassignAssignment,
      processQcInspection,
      supervisorOverrideQueue,
      supervisorHoldRelease,
      myNotifications,
      unreadNotificationCount,
      markNotificationsRead,
      scanOverdueAlerts,
      generateMonthlyPayroll,
      advancePayrollStatus,
      addFinancialAdjustment,
      recordPayrollPayment,
      updatePayroll,
      updateTechnicianEarning,
      resetPayroll,
      resetPeriodPayroll,
      saveServiceTemplate,
      syncActiveRates,
      saveCatalogItem,
      deleteCatalogItem,
      saveInventoryItem,
      recordInventoryMovement,
      deleteInventoryItem,
      saveTechnician,
      updateSystemSettings,
      savePrinterSettings,
      saveWhatsAppTemplate,
      recordWhatsAppLog,
      approvePendingWhatsAppLog,
      computeDryRunSummary,
      generateArchiveBatch,
      verifyArchiveBatch,
      approveArchiveBatch,
      executeArchiveReset,
      executeMonthlyBatchReset,
      ownerPeriodFilter,
      setOwnerPeriodFilter,
      ownerCustomStartMillis,
      ownerCustomEndMillis,
      setOwnerCustomRange,
      ownerAnalytics,
      saveOpex,
      updateOpexStatus,
      deleteOpex,
      saveOwnerTarget,
      saveOtherFinancialEntry,
      deleteOtherFinancialEntry,
      lockFinancialSnapshot,
      aiNarrativeState,
      runAiFinancialAnalysis,
      getDatabasePersistenceInfo,
      createDatabaseBackupCheckpoint,
      exportDatabaseBackup,
      restoreDatabaseBackup,
      getSupabaseBackupStatus,
      pushSupabaseBackup,
      restoreFromSupabaseBackup,
      loadDemoWorkshopData,
      loadFullMonthSimulationData,
      clearAllOperationalData,
    }),
    [
      state,
      activeMember,
      activeTechnician,
      isManager,
      isOwner,
      isAdmin,
      isTechnician,
      currentScreen,
      highlightedShoeId,
      connectionStatus,
      lastSyncedAt,
      serverUrl,
      defaultApkServerUrl,
      isStandaloneApp,
      ownerInitialized,
      isOwnerSession,
      ownerMemberId,
      authToken,
      isSyncing,
      firestoreSyncStatus,
      needsCloudRestore,
      syncNowToFirestore,
      restoreFromFirestoreCloud,
      refreshFirestoreSummary,
      setServerUrl,
      resetServerUrlToDefault,
      testServerConnection,
      refreshFromServer,
      toasts,
      showToast,
      dismissToast,
      setAppearanceMode,
      setupInitialOwnerPin,
      connectedGmail,
      connectAndLoginWithGmail,
      disconnectGmailAccount,
      loginWithEmail,
      switchToMember,
      returnToOwner,
      loginAsMember,
      logout,
      setMemberPin,
      createWorkshopMember,
      createEmailInvite,
      revokeEmailInvite,
      inviteWorkshopMember,
      toggleMemberActive,
      deleteInvite,
      deleteMember,
      createOrderWithShoes,
      recordOrderPosPayment,
      reverseOrderPayment,
      updateShoeFinancials,
      updateShoeDeadline,
      addPairInventoryUsage,
      updatePairInventoryUsageStatus,
      upsertCustomer,
      deleteCustomer,
      upsertPartner,
      deletePartner,
      requestHold,
      reviewHoldRequest,
      addGoogleSyncLog,
      addPhotosToOrder,
      deleteOrder,
      updateOrderStatus,
      updateOrderDetails,
      updateShoeStages,
      claimAssignment,
      startAssignment,
      uploadWorkPhoto,
      submitToQc,
      reassignAssignment,
      processQcInspection,
      supervisorOverrideQueue,
      supervisorHoldRelease,
      myNotifications,
      unreadNotificationCount,
      markNotificationsRead,
      scanOverdueAlerts,
      generateMonthlyPayroll,
      advancePayrollStatus,
      addFinancialAdjustment,
      recordPayrollPayment,
      updatePayroll,
      updateTechnicianEarning,
      resetPayroll,
      resetPeriodPayroll,
      saveServiceTemplate,
      syncActiveRates,
      saveCatalogItem,
      deleteCatalogItem,
      saveInventoryItem,
      recordInventoryMovement,
      deleteInventoryItem,
      saveTechnician,
      updateSystemSettings,
      savePrinterSettings,
      saveWhatsAppTemplate,
      recordWhatsAppLog,
      approvePendingWhatsAppLog,
      computeDryRunSummary,
      generateArchiveBatch,
      verifyArchiveBatch,
      approveArchiveBatch,
      executeArchiveReset,
      executeMonthlyBatchReset,
      ownerPeriodFilter,
      ownerCustomStartMillis,
      ownerCustomEndMillis,
      setOwnerCustomRange,
      ownerAnalytics,
      saveOpex,
      updateOpexStatus,
      deleteOpex,
      saveOwnerTarget,
      saveOtherFinancialEntry,
      deleteOtherFinancialEntry,
      lockFinancialSnapshot,
      aiNarrativeState,
      runAiFinancialAnalysis,
      getDatabasePersistenceInfo,
      createDatabaseBackupCheckpoint,
      exportDatabaseBackup,
      restoreDatabaseBackup,
      getSupabaseBackupStatus,
      pushSupabaseBackup,
      restoreFromSupabaseBackup,
      loadDemoWorkshopData,
      loadFullMonthSimulationData,
      clearAllOperationalData,
    ]
  );

  return <ReShoesContext.Provider value={value}>{children}</ReShoesContext.Provider>;
};

export function useReShoes(): ReShoesContextValue {
  const ctx = useContext(ReShoesContext);
  if (!ctx) throw new Error('useReShoes must be used inside ReShoesProvider');
  return ctx;
}
