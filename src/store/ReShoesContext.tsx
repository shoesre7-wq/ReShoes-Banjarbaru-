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
  hasCustomizedMemberDirectory,
  isPlaceholderStaffEmail,
  mergePreservingCustomMemberEmails,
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
  BackupPhotoInventorySummary,
  BackupPhotoResolutionMode,
  BackupSettings,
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
  CashAccount,
  CashAccountType,
  CashTransaction,
  CashTransactionDirection,
  CashTransactionCategory,
  FinancialBudget,
  BudgetPeriodType,
  BudgetTargetType,
  BudgetRevision,
  TechScoreWeights,
  CapacityConfig,
  ServiceMaterialRecipe,
  BomConsumptionPolicy,
  MaterialConsumptionRecord,
  ServiceCode,
  SopTemplate,
  SopExecutionRecord,
  SopExecutionCheckResult,
  DeliveryJob,
  DeliveryJobStatus,
  DeliveryCourierType,
  LoyaltyConfig,
  CustomerMembership,
  LoyaltyTransaction,
  CustomerFeedback,
  FeedbackComplaintCategory,
  FeedbackResolutionStatus,
  ReferralRecord,
  AnomalyAlert,
  AnomalyAlertStatus,
  AiShoeAssessment,
  MarketingAgentLog,
  MarketingAgentSettings,
  MarketingCampaignDraft,
  MarketingCampaignStatus,
  AiGeneratedCustomVisual,
  MarketingChannelType,
  MarketingEconomicFrameworkReport,
  MarketingExperiment,
  MarketingExperimentStatus,
  MarketingInsight,
  MarketingJobType,
  MarketingRecommendation,
  MarketingRecommendationStatus,
  MarketingReport,
  MarketingResearchJob,
  MarketingResearchSource,
  SopLibraryDocument,
  SopLibraryDocumentInput,
  AttendanceSettings,
  WorkSchedule,
  AttendanceRecord,
  AttendancePenalty,
  AttendanceStatus,
  LeaveRequestType,
  AttendanceCorrectionType,
  PenaltyPaymentMethod,
  KasDapurSettings,
  KasDapurCategory,
  KasDapurDirection,
  MediaSourcePlatform,
  MediaStorageProvider,
  MediaUploadQueueItem,
} from '../types/models';
import {
  createDefaultAttendanceSettings,
  createDefaultWorkSchedule,
  createInitialRateLog,
} from '../domain/hrisAttendanceEngine';
import {
  createDefaultKasDapurCategories,
  createDefaultKasDapurSettings,
} from '../domain/kasDapurEngine';
import {
  compareSnapshotFreshness,
  computeIntegrityHash,
  computeSnapshotFreshness,
  generateId,
  hasDurableSnapshotData,
  isCandidateSnapshotFresher,
  scrubDummySimulationFromSnapshot,
  selectFreshestNonEmptyBackupCandidate,
  type SnapshotFreshnessMetrics,
} from '../utils/formatters';
import {
  ConnectedGmailState,
  connectPhoneGmailAccount,
  disconnectPhoneGmailAccount,
  firebaseAuth,
  getCurrentFirebaseTokenRemainingMs,
  getCurrentGmailLoginProof,
  getJwtRemainingMs,
  subscribeGmailAuthState,
} from '../services/gmailAuth';
import {
  fetchLiveDatabaseFromGoogleDrive,
  getGoogleWorkspaceSession,
  hasActiveGoogleWorkspaceToken,
  signInWithGoogleWorkspace,
  subscribeGoogleWorkspaceTokenChange,
  syncLiveDatabaseToGoogleDrive,
} from '../services/googleWorkspace';
import {
  deleteMemberDocFromFirestore,
  deletePhotoFromFirestore,
  deleteSopDocFromFirestore,
  fetchPhotoDataUrlFromFirestore,
  fetchWorkshopCloudMeta,
  FIRESTORE_QUOTA_UPGRADE_URL,
  isFirestoreQuotaError,
  isFirestoreQuotaPaused,
  loadBackupPayloadFromFirestore,
  PinRecordEntry,
  pushPhotoToFirestoreImmediately,
  splitBackupPayloadIntoHttpChunks,
  subscribeWorkshopMediaMetadata,
  syncWorkshopStateToFirestore,
  WorkshopCloudPreview,
} from '../services/firestoreSync';
import {
  DEFAULT_WORKSHOP_ID,
  deletePhotoFromFirebaseStorage,
  isFirebaseStorageDownloadUrl,
  resolveFirebaseStorageDownloadUrl,
  uploadDataUrlToFirebaseStorage,
} from '../services/firebaseStorageMedia';
import {
  buildEmptyDriveStagingRecord,
  type DriveStagingRecord,
  type DriveStagingSyncState,
  hasDurableMembersOrData,
  loadDriveStagingRecord,
  loadStateFromIndexedDbVault,
  markDriveStagingError,
  markDriveStagingPushed,
  markDriveStagingSynced,
  resolveDriveSyncDirection,
  saveStateToIndexedDbVault,
  stageLocalSnapshotForDrive,
} from '../services/indexedDbVault';
import {
  clearAllLocalMediaCache,
  cancelPendingMediaUpload,
  enqueueOfflineMutation,
  flushOfflineMutationOutbox,
  getOfflineSyncEngineStatus,
  getSyncCursorMeta,
  type OfflineSyncEngineStatus,
  processAsyncMediaUploadQueue,
  removeCachedMediaBlob,
  removeQueuedMediaUpload,
  retryFailedMediaUploads,
  stagePhotoForAsyncUpload,
  subscribeOfflineSyncEngine,
  updateSyncCursorMeta,
} from '../services/offlineSyncEngine';
import {
  setSmartMediaAuthConfig,
  setSmartMediaFirestoreConfig,
  setSmartMediaStorageResolver,
} from '../components/SmartMediaImage';
import type { SyncChangeRecord, SyncDashboardSummary } from '../types/models';

interface SsotBackupPayloadShape {
  backupFormat?: string;
  version?: number;
  exportedAt?: number;
  workshopName?: string;
  stateVersion?: number;
  storageEpoch?: string | number;
  cloudRevision?: number;
  snapshot?: Record<string, unknown>;
  pinRecords?: PinRecordEntry[];
  [key: string]: unknown;
}

export interface DriveStagingSummary {
  syncState: DriveStagingSyncState;
  stagedAt: number | null;
  stagedRevision: number;
  ordersCount: number;
  shoesCount: number;
  pendingChangesCount: number;
  lastMutationReason: string | null;
  lastPushedToDriveAt: number | null;
  lastSyncedAt: number | null;
  driveFileId: string | null;
  driveFileName: string | null;
  driveWebViewLink: string | null;
  lastError: string | null;
  driveConnected: boolean;
  driveEmail: string | null;
  autoPushEnabled: boolean;
}

const AUTO_PUSH_DRIVE_STORAGE_KEY = 'reshoes_auto_push_drive_enabled';

function loadInitialAutoPushDriveEnabled(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return true;
  try {
    const raw = window.localStorage.getItem(AUTO_PUSH_DRIVE_STORAGE_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

export type CloudRestoreMode = 'NONE' | 'FULL_REQUIRED' | 'PARTIAL_TECH';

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
  storageEpoch?: string;
  cloudRevision?: number;
  explicitOperationalClearAt?: number;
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

const LEGACY_OPERATIONAL_STORAGE_KEY = 'reshoes_web_state_v2';
const LEGACY_WORKSHOP_STORAGE_KEY = 'reshoes_workshop_v1';
const UI_PREFS_STORAGE_KEY = 'reshoes_ui_prefs_v1';
const SERVER_URL_STORAGE_KEY = 'reshoes_server_url';
const STAY_SIGNED_IN_KEY = 'reshoes_stay_signed_in';

function getStaySignedInFlag(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(STAY_SIGNED_IN_KEY) === '1';
  } catch {
    return false;
  }
}

function setStaySignedInFlag(enabled: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (enabled) {
      localStorage.setItem(STAY_SIGNED_IN_KEY, '1');
    } else {
      localStorage.removeItem(STAY_SIGNED_IN_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

const FALLBACK_SHARED_APP_URL = 'https://reshoesbanjarbaru.ai.studio';
const RETIRED_APK_SERVER_URLS = new Set([
  'https://ais-pre-qjrxsvawvlqqfnndhqxwm3-491326563806.asia-northeast1.run.app',
  'https://ais-pre-m2xegghi5nketrtw2oka5z-149422170415.asia-northeast1.run.app',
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

function isEphemeralAiStudioPreviewUrl(url: string): boolean {
  return /^https:\/\/ais-(dev|pre)-[^/]+\.run\.app$/i.test(url);
}

function loadInitialServerUrl(): string {
  const defaultUrl = getDefaultApkServerUrl();
  const isApk = detectStandaloneShell();
  try {
    const saved = localStorage.getItem(SERVER_URL_STORAGE_KEY);
    if (saved !== null && saved.trim() !== '') {
      const normalized = normalizeServerBaseUrl(saved);
      const isRetiredOrEphemeral =
        RETIRED_APK_SERVER_URLS.has(normalized) || isEphemeralAiStudioPreviewUrl(normalized);
      if (isApk) {
        if (isRetiredOrEphemeral && defaultUrl) {
          localStorage.setItem(SERVER_URL_STORAGE_KEY, defaultUrl);
          return defaultUrl;
        }
        return normalized;
      }
      // On Web, never let a stale saved server URL split Web onto a different database than the page origin.
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      const isLocalDevHost = host === 'localhost' || host === '127.0.0.1';
      if (!isLocalDevHost || isRetiredOrEphemeral) {
        localStorage.removeItem(SERVER_URL_STORAGE_KEY);
        return '';
      }
      return normalized;
    }
  } catch {
    // Ignore storage read errors
  }
  return isApk && defaultUrl ? defaultUrl : '';
}

function createDefaultBiFields() {
  const now = Date.now();
  const techScoreWeights: TechScoreWeights = {
    productivityWeight: 25,
    qualityWeight: 35,
    onTimeWeight: 20,
    reworkControlWeight: 20,
    excludeHoldTime: true,
    excludeExternalDefects: true,
    updatedAt: now,
  };
  const capacityConfig: CapacityConfig = {
    workHoursPerDay: 8,
    workDaysPerWeek: 6,
    utilizationTargetPct: 85,
    maxOvertimePct: 20,
    updatedAt: now,
  };
  const loyaltyConfig: LoyaltyConfig = {
    enabled: true,
    pointsPerRp: 10_000,
    rpValuePerPoint: 500,
    minSpendForPointsRp: 50_000,
    pointExpiryDays: 365,
    silverMinPoints: 30,
    goldMinPoints: 100,
    vipMinPoints: 250,
    excludeDiscountedOrders: false,
    updatedAt: now,
  };
  return {
    cashAccounts: [] as CashAccount[],
    cashTransactions: [] as CashTransaction[],
    financialBudgets: [] as FinancialBudget[],
    budgetRevisions: [] as BudgetRevision[],
    techScoreWeights,
    capacityConfig,
    serviceMaterialRecipes: [] as ServiceMaterialRecipe[],
    materialConsumptionRecords: [] as MaterialConsumptionRecord[],
    sopTemplates: [] as SopTemplate[],
    sopExecutionRecords: [] as SopExecutionRecord[],
    sopDocuments: [] as SopLibraryDocument[],
    deliveryJobs: [] as DeliveryJob[],
    loyaltyConfig,
    customerMemberships: [] as CustomerMembership[],
    loyaltyTransactions: [] as LoyaltyTransaction[],
    customerFeedback: [] as CustomerFeedback[],
    referralRecords: [] as ReferralRecord[],
    anomalyAlerts: [] as AnomalyAlert[],
    aiAssessments: [] as AiShoeAssessment[],
    outboxEvents: [],
    marketingResearchJobs: [] as MarketingResearchJob[],
    marketingResearchSources: [] as MarketingResearchSource[],
    marketingReports: [] as MarketingReport[],
    marketingInsights: [] as MarketingInsight[],
    marketingRecommendations: [] as MarketingRecommendation[],
    marketingCampaigns: [] as MarketingCampaignDraft[],
    marketingExperiments: [] as MarketingExperiment[],
    marketingAgentSettings: {
      webResearchEnabled: true,
      searchProvider: 'GEMINI_GOOGLE_SEARCH' as const,
      allowedSourceDomains: [] as string[],
      marketRegion: 'Banjarbaru & Kalimantan Selatan',
      scheduleDailyEnabled: false,
      scheduleWeeklyEnabled: true,
      scheduleMonthlyEnabled: true,
      autoTriggerScansEnabled: true,
      minPredictiveDaysCoverage: 14,
      minPredictiveOrdersCount: 10,
      piiMaskingEnabled: true,
      dataRetentionDays: 180,
      updatedById: null,
      updatedAt: now,
    } satisfies MarketingAgentSettings,
    marketingAgentLogs: [] as MarketingAgentLog[],
    marketingEconomicAnalyses: [] as MarketingEconomicFrameworkReport[],
  };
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
    attendanceSettings: createDefaultAttendanceSettings(now),
    attendanceRateHistory: [createInitialRateLog(createDefaultAttendanceSettings(now), now)],
    workSchedules: [createDefaultWorkSchedule(now)],
    workScheduleAssignments: [],
    holidayCalendar: [],
    attendanceRecords: [],
    attendanceLocationLogs: [],
    attendanceLeaves: [],
    attendanceCorrections: [],
    attendancePenalties: [],
    attendancePenaltyPayments: [],
    attendanceMonthlyLocks: [],
    kasDapurSettings: createDefaultKasDapurSettings(now),
    kasDapurCategories: createDefaultKasDapurCategories(now),
    kasDapurTransactions: [],
    kasDapurAttachments: [],
    kasDapurExpenseRequests: [],
    kasDapurReconciliations: [],
    ...createDefaultBiFields(),
  };
}

function loadInitialState(): PersistedState {
  const defaults = createInitialPersistedState();
  try {
    let resolvedAppearance: AppearanceMode = defaults.appearanceMode;
    const rawUiPrefs = localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (rawUiPrefs) {
      const parsedPrefs = JSON.parse(rawUiPrefs) as { appearanceMode?: AppearanceMode };
      if (
        parsedPrefs.appearanceMode === 'light' ||
        parsedPrefs.appearanceMode === 'dark' ||
        parsedPrefs.appearanceMode === 'system'
      ) {
        resolvedAppearance = parsedPrefs.appearanceMode;
      }
    } else {
      const legacyRaw = localStorage.getItem(LEGACY_OPERATIONAL_STORAGE_KEY);
      if (legacyRaw) {
        const legacyParsed = JSON.parse(legacyRaw) as { appearanceMode?: AppearanceMode };
        if (
          legacyParsed.appearanceMode === 'light' ||
          legacyParsed.appearanceMode === 'dark' ||
          legacyParsed.appearanceMode === 'system'
        ) {
          resolvedAppearance = legacyParsed.appearanceMode;
        }
      }
    }
    // Purge legacy operational localStorage caches so browser localStorage never competes with Backend + Firestore SSOT
    localStorage.removeItem('reshoes_active_member');
    localStorage.removeItem(LEGACY_OPERATIONAL_STORAGE_KEY);
    localStorage.removeItem(LEGACY_WORKSHOP_STORAGE_KEY);
    return {
      ...defaults,
      appearanceMode: resolvedAppearance,
      activeMemberId: null,
    };
  } catch {
    return defaults;
  }
}

export interface DatabasePersistenceInfo {
  engine: string;
  schemaVersion: number;
  persistentFile: boolean;
  needsCloudRestore?: boolean;
  backupsCount: number;
  mediaBackupsCount?: number;
  lastBackupAt: number | null;
  backupSettings?: BackupSettings;
  photoInventory?: BackupPhotoInventorySummary;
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
  hasUrl?: boolean;
  urlValid?: boolean;
  hasServiceKey?: boolean;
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

export interface MarketingTriggerSignalItem {
  id: string;
  triggerType: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  observation: string;
  suggestedAction: string;
}

export interface MarketingWebStatusInfo {
  ready: boolean;
  status: 'OK' | 'DISABLED_BY_OWNER' | 'UNCONFIGURED';
  provider: string;
  region: string;
  reason: string;
}

export interface MarketingInternalOverviewData {
  generatedAt: number;
  periodLabel: string;
  piiMaskingApplied: boolean;
  dataCoverage: {
    distinctOrderDays: number;
    spanDays: number;
    totalOrdersAllTime: number;
    totalShoesAllTime: number;
    periodOrdersCount: number;
    periodShoesCount: number;
    predictiveMinDaysRequired: number;
    predictiveMinOrdersRequired: number;
    predictiveReady: boolean;
    coverageScorePct: number;
  };
  transactionsAndRevenue: {
    grossOrderBillRp: number;
    recognizedRevenueRp: number;
    cashCollectedRp: number;
    outstandingReceivablesRp: number;
    directCostsRp: number;
    contributionProfitRp: number;
    contributionMarginPct: number | null;
    operatingProfitRp: number;
    netProfitRp: number;
    marketingPromoOpexRp: number;
    estimatedCacRp: number | null;
    newCustomersCountInPeriod: number;
    averageOrderValueRp: number;
    avgPairsPerOrder: number;
    totalDiscountRp: number;
    discountSharePct: number | null;
    byOrderSource: Array<{
      source: string;
      ordersCount: number;
      totalBillRp: number;
      sharePct: number;
    }>;
  };
  servicesPerformance: Array<{
    catalogCode: string;
    serviceName: string;
    serviceCode: string;
    pairsCount: number;
    revenueRp: number;
    directCostRp: number;
    contributionProfitRp: number;
    marginPct: number | null;
    revenueSharePct: number;
    reworkCount: number;
    reworkRatePct: number;
  }>;
  customerSegments: {
    totalCustomers: number;
    maskedSampleLabel: string;
    bySegment: Array<{
      segment: string;
      customersCount: number;
      totalOrders: number;
      totalSpentRp: number;
      shareOfCustomersPct: number;
    }>;
    repeatRatePct: number | null;
    churnRiskOver45dCount: number;
    loyaltyEnabled: boolean;
    loyaltyMembersCount: number;
    avgHistoricalClvRp: number;
    referralsTotal: number;
    referralsRewarded: number;
  };
  capacityAndOperations: {
    activeTechniciansCount: number;
    wipTotalStages: number;
    utilizationPct: number;
    overdueOrdersCount: number;
    totalReworkCount: number;
    reworkRatePct: number;
    qcPassRatePct: number | null;
    bottleneckStages: Array<{
      stageCode: string;
      stageName: string;
      pendingCount: number;
    }>;
    deliveryCompletedCount: number;
    deliveryFailedCount: number;
  };
  reviewsAndFeedback: {
    reviewDataState: 'AVAILABLE' | 'DATA_UNAVAILABLE';
    totalReviews: number;
    averageRating: number | null;
    complaintBreakdown: Array<{ category: string; count: number }>;
  };
  inventoryReadiness: {
    activeItemsCount: number;
    lowStockItemsCount: number;
    lowStockNames: string[];
  };
  triggers: MarketingTriggerSignalItem[];
}

export interface MarketingOverviewPayload {
  internal: MarketingInternalOverviewData;
  webStatus: MarketingWebStatusInfo;
  settings: MarketingAgentSettings;
  reports: MarketingReport[];
  insights: MarketingInsight[];
  recommendations: MarketingRecommendation[];
  campaigns: MarketingCampaignDraft[];
  experiments: MarketingExperiment[];
  jobs: MarketingResearchJob[];
  sources: MarketingResearchSource[];
  logs: MarketingAgentLog[];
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
  cloudRestoreMode: CloudRestoreMode;
  isResumingSession: boolean;
  cloudRestoringBoot: boolean;
  cloudPreview: WorkshopCloudPreview | null;
  syncNowToFirestore: (forceFull?: boolean, options?: { bypassCooldown?: boolean }) => Promise<ActionResult>;
  restoreFromFirestoreCloud: () => Promise<ActionResult>;
  refreshFirestoreSummary: () => Promise<void>;
  driveStagingStatus: DriveStagingSummary;
  setAutoPushDriveEnabled: (enabled: boolean) => void;
  connectGoogleDriveForSync: () => Promise<ActionResult>;
  pushIndexedDbStagingToDrive: (options?: {
    syncAfterPush?: boolean;
    interactive?: boolean;
    quiet?: boolean;
  }) => Promise<ActionResult>;
  syncIndexedDbWithDrive: (options?: { interactive?: boolean }) => Promise<ActionResult>;
  refreshDriveStagingStatus: () => Promise<void>;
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
  connectAndLoginWithGmail: (
    forcePickAccount?: boolean,
    options?: { nextScreen?: AppScreenId }
  ) => Promise<ActionResult>;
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
  unclaimAssignment: (assignmentId: string, reason?: string) => Promise<ActionResult>;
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
  ownerUnlockQueueTask: (params: { assignmentId: string; reason?: string }) => Promise<ActionResult>;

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
  deleteServiceTemplate: (templateId: string) => Promise<ActionResult>;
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
  saveOpex: (opex: Omit<OperatingExpense, 'id' | 'createdAt' | 'updatedAt' | 'createdById' | 'createdByName'> & { id?: string }) => Promise<ActionResult>;
  updateOpexStatus: (opexId: string, status: OpexStatus) => Promise<ActionResult>;
  deleteOpex: (opexId: string) => Promise<ActionResult>;
  saveOwnerTarget: (target: Partial<OwnerFinancialTarget>) => void;
  saveOtherFinancialEntry: (entry: Omit<OtherFinancialEntry, 'id' | 'createdAt' | 'createdById' | 'createdByName'> & { id?: string }) => Promise<ActionResult>;
  deleteOtherFinancialEntry: (entryId: string) => Promise<ActionResult>;
  lockFinancialSnapshot: () => void;
  aiNarrativeState: AiNarrativeState;
  runAiFinancialAnalysis: () => Promise<void>;

  // Strictly OWNER-ONLY Business Intelligence & Command Center actions
  upsertCashAccount: (input: {
    id?: string;
    name: string;
    accountType: CashAccountType;
    openingBalanceRp: number;
    notes?: string;
  }) => Promise<ActionResult>;
  recordCashTransaction: (input: {
    accountId: string;
    direction: CashTransactionDirection;
    category: CashTransactionCategory;
    amountRp: number;
    transactionDateMillis?: number;
    notes: string;
  }) => Promise<ActionResult>;
  createFinancialBudget: (input: {
    title: string;
    periodKey: string;
    periodType: BudgetPeriodType;
    targetType: BudgetTargetType;
    categoryCode: string;
    costCenter: string;
    budgetAmountRp: number;
    notes?: string;
  }) => Promise<ActionResult>;
  approveFinancialBudget: (budgetId: string, lock?: boolean) => Promise<ActionResult>;
  reviseFinancialBudget: (
    budgetId: string,
    input: { newAmountRp: number; reason: string; forceOverride?: boolean }
  ) => Promise<ActionResult>;
  updateTechScoreWeights: (weights: Partial<TechScoreWeights>) => Promise<ActionResult>;
  updateCapacityConfig: (config: Partial<CapacityConfig>) => Promise<ActionResult>;
  upsertBomRecipe: (recipe: {
    id?: string;
    serviceCatalogCode: string;
    serviceName: string;
    stageCode?: string | null;
    inventoryItemId: string;
    standardQtyPerPair: number;
    consumptionPolicy: BomConsumptionPolicy;
  }) => Promise<ActionResult>;
  deleteBomRecipe: (recipeId: string) => Promise<ActionResult>;
  reverseMaterialConsumption: (consumptionId: string, reason: string) => Promise<ActionResult>;
  adjustMaterialConsumptionActual: (consumptionId: string, actualQty: number, notes?: string) => Promise<ActionResult>;
  upsertSopTemplate: (tpl: {
    id?: string;
    serviceCode: ServiceCode;
    stageCode: string;
    title: string;
    items: SopTemplate['items'];
  }) => Promise<ActionResult>;
  recordSopExecution: (input: {
    templateId: string;
    assignmentId: string;
    checks: SopExecutionCheckResult[];
    completed: boolean;
  }) => Promise<ActionResult>;
  verifySopExecutionQc: (executionId: string) => Promise<ActionResult>;
  saveSopDocument: (
    input: SopLibraryDocumentInput
  ) => Promise<ActionResult & { document?: SopLibraryDocument }>;
  deleteSopDocument: (docId: string) => Promise<ActionResult>;
  createDeliveryJob: (input: {
    orderId: string;
    pickupAddress: string;
    deliveryAddress: string;
    zoneLabel?: string;
    courierType: DeliveryCourierType;
    courierName: string;
    courierPhone?: string;
    deliveryFeeRp: number;
    scheduledAtMillis?: number;
  }) => Promise<ActionResult>;
  updateDeliveryJobStatus: (
    jobId: string,
    input: { status: DeliveryJobStatus; proofNotes?: string; failureReason?: string }
  ) => Promise<ActionResult>;
  updateLoyaltyConfig: (cfg: Partial<LoyaltyConfig>) => Promise<ActionResult>;
  adjustOrRedeemLoyaltyPoints: (input: {
    customerId: string;
    mode: 'OWNER_ADJUST' | 'REDEEM';
    pointsDelta: number;
    notes: string;
  }) => Promise<ActionResult>;
  createCustomerFeedback: (input: {
    orderId: string;
    rating: number;
    reviewText: string;
    complaintCategory: FeedbackComplaintCategory;
  }) => Promise<ActionResult>;
  moderateCustomerFeedback: (
    feedbackId: string,
    input: { status: FeedbackResolutionStatus; adminResponse?: string; internalNotes?: string }
  ) => Promise<ActionResult>;
  createReferralRecord: (input: {
    referrerCustomerId: string;
    referredPhone?: string;
    referredName?: string;
    minQualifyingOrderRp?: number;
    referrerRewardRp?: number;
    referredRewardRp?: number;
  }) => Promise<ActionResult>;
  rewardOrRejectReferral: (referralId: string, action: 'REWARD' | 'REJECT', reason?: string) => Promise<ActionResult>;
  scanBiAnomalies: () => Promise<ActionResult>;
  updateAnomalyStatus: (
    anomalyId: string,
    input: { status: AnomalyAlertStatus; investigationNotes?: string }
  ) => Promise<ActionResult>;
  runOwnerCopilot: (params: {
    question: string;
    periodFilter?: FinancialPeriodFilter;
    customStartMillis?: number;
    customEndMillis?: number;
  }) => Promise<{ ok: boolean; answer?: string; modelUsed?: string; groundedMetrics?: Record<string, unknown>; error?: string }>;
  runAiShoeAssessment: (params: {
    imageDataUrl: string;
    brandHint?: string;
    notes?: string;
    orderId?: string | null;
    shoeId?: string | null;
  }) => Promise<{ ok: boolean; assessment?: AiShoeAssessment; error?: string }>;
  approveAiShoeAssessment: (
    assessmentId: string,
    input: { humanVerified: boolean; pricingApproved: boolean; humanNotes?: string }
  ) => Promise<ActionResult>;

  fetchMarketingOverview: (periodFilter?: FinancialPeriodFilter) => Promise<{
    ok: boolean;
    data?: MarketingOverviewPayload;
    error?: string;
  }>;
  runMarketingResearch: (params: {
    focusTopic?: string;
    queryText?: string;
    jobType?: MarketingJobType;
    includeWebResearch?: boolean;
    periodFilter?: FinancialPeriodFilter;
  }) => Promise<{
    ok: boolean;
    report?: MarketingReport;
    deduplicated?: boolean;
    existingReportId?: string;
    triggers?: MarketingTriggerSignalItem[];
    webStatus?: MarketingWebStatusInfo;
    error?: string;
  }>;
  fetchMarketingEconomicAnalyses: () => Promise<{
    ok: boolean;
    reports?: MarketingEconomicFrameworkReport[];
    error?: string;
  }>;
  runMarketingEconomicFrameworkResearch: (params: {
    periodFilter?: FinancialPeriodFilter;
    regionFocus?: string;
    economicFocus?: string;
    customBrief?: string;
  }) => Promise<{
    ok: boolean;
    report?: MarketingEconomicFrameworkReport;
    error?: string;
  }>;
  generateMarketingAiVisual: (params: {
    reportId: string;
    visualType: AiGeneratedCustomVisual['visualType'];
    customBrief?: string;
  }) => Promise<{
    ok: boolean;
    visual?: AiGeneratedCustomVisual;
    error?: string;
  }>;
  scanMarketingTriggers: (periodFilter?: FinancialPeriodFilter) => Promise<{
    ok: boolean;
    triggers?: MarketingTriggerSignalItem[];
    error?: string;
  }>;
  verifyMarketingSourceUrl: (params: {
    url: string;
    sourceId?: string;
    jobId?: string;
  }) => Promise<{
    ok: boolean;
    openResult?: {
      ok: boolean;
      url: string;
      domain: string | null;
      title: string;
      excerpt: string;
      accessedAt: number;
      verificationStatus: string;
      errorMessage?: string | null;
    };
    error?: string;
  }>;
  decideMarketingRecommendation: (
    recId: string,
    input: { status: MarketingRecommendationStatus; ownerNotes?: string }
  ) => Promise<ActionResult>;
  upsertMarketingCampaign: (input: {
    id?: string;
    recommendationId?: string | null;
    title: string;
    channel: MarketingChannelType;
    targetSegment: string;
    objective: string;
    headline: string;
    copyText: string;
    ctaText: string;
    promoOffer?: string | null;
    budgetRp?: number;
    status?: MarketingCampaignStatus;
    notes?: string | null;
  }) => Promise<ActionResult>;
  upsertMarketingExperiment: (input: {
    id?: string;
    campaignId?: string | null;
    recommendationId?: string | null;
    title: string;
    hypothesis: string;
    metricTarget: string;
    baselineValue: string;
    targetValue: string;
    actualValue?: string | null;
    sampleSize?: number;
    status?: MarketingExperimentStatus;
    learnings?: string | null;
  }) => Promise<ActionResult>;
  updateMarketingSettings: (patch: Partial<MarketingAgentSettings>) => Promise<ActionResult>;

  getDatabasePersistenceInfo: () => Promise<{ ok: boolean; info?: DatabasePersistenceInfo; error?: string }>;
  createDatabaseBackupCheckpoint: () => Promise<{ ok: boolean; backupFile?: string | null; info?: DatabasePersistenceInfo; error?: string }>;
  exportDatabaseBackup: (options?: {
    includePhotos?: boolean;
    photoResolutionMode?: BackupPhotoResolutionMode;
    forceAll?: boolean;
  }) => Promise<{ ok: boolean; backup?: unknown; error?: string }>;
  restoreDatabaseBackup: (payload: unknown) => Promise<ActionResult>;
  getSupabaseBackupStatus: () => Promise<{ ok: boolean; status?: SupabaseBackupStatusInfo; error?: string }>;
  pushSupabaseBackup: (label?: string) => Promise<{ ok: boolean; backup?: SupabaseBackupSummary; status?: SupabaseBackupStatusInfo; error?: string; needsTableSetup?: boolean }>;
  restoreFromSupabaseBackup: (backupId: string) => Promise<ActionResult>;

  loadDemoWorkshopData: (forceOverwrite?: boolean) => Promise<void>;
  loadFullMonthSimulationData: (forceOverwrite?: boolean, days?: number) => Promise<ActionResult>;
  clearAllOperationalData: () => Promise<void>;

  offlineSyncStatus: OfflineSyncEngineStatus | null;
  stageAndUploadWorkPhoto: (params: {
    assignmentId: string;
    shoeId?: string | null;
    shoeCode?: string | null;
    orderId: string;
    transactionId: string;
    photoType: PhotoType;
    file: File;
    caption?: string;
  }) => Promise<ActionResult>;
  stageAndUploadOrderPhotos: (params: {
    orderId: string;
    transactionId: string;
    files: Array<{
      file: File;
      docType: OrderPhotoDocType;
      caption?: string;
      shoeId?: string | null;
    }>;
  }) => Promise<ActionResult>;
  retryMediaUploads: () => Promise<number>;
  cancelQueuedMediaUpload: (photoId: string) => Promise<boolean>;
  deletePhoto: (params: {
    entityKind?: 'ORDER_PHOTO' | 'WORK_PHOTO';
    recordId?: string;
    photoId?: string;
  }) => Promise<ActionResult>;
  clearLocalMediaCache: () => Promise<void>;
  triggerDeltaSync: (
    manual?: boolean,
    syncTypeOverride?: 'INITIAL' | 'INCREMENTAL' | 'BACKGROUND' | 'MANUAL' | 'AUTO'
  ) => Promise<{ ok: boolean; changesApplied: number; latestCursor: number }>;
  fetchSyncDashboard: () => Promise<{ ok: boolean; summary?: SyncDashboardSummary; error?: string }>;

  // MODUL 1: HRIS & Attendance + GPS Tracking
  fetchHrisKasOverview: (monthKey?: string) => Promise<{ ok: boolean; error?: string }>;
  hrisUpdateSettings: (
    patch: Partial<AttendanceSettings> & { changeReason?: string; effectiveFromDate?: string },
  ) => Promise<ActionResult>;
  hrisUpsertWorkSchedule: (input: Partial<WorkSchedule> & { name: string }) => Promise<ActionResult>;
  hrisAssignWorkSchedule: (memberId: string, scheduleId: string, effectiveFrom?: string) => Promise<ActionResult>;
  hrisUpsertHoliday: (input: {
    holidayDate: string;
    title: string;
    isNationalHoliday?: boolean;
    isWorkshopClosed?: boolean;
  }) => Promise<ActionResult>;
  hrisDeleteHoliday: (holidayId: string) => Promise<ActionResult>;
  hrisCheckIn: (input: {
    latitude?: number | null;
    longitude?: number | null;
    accuracyMeters?: number | null;
    isMockFlag?: boolean;
    notes?: string | null;
    photoDataUrl?: string | null;
    deviceId?: string | null;
    clientTimestampMs?: number | null;
  }) => Promise<{ ok: boolean; record?: AttendanceRecord; penalty?: AttendancePenalty | null; error?: string }>;
  hrisCheckOut: (input: {
    latitude?: number | null;
    longitude?: number | null;
    accuracyMeters?: number | null;
    isMockFlag?: boolean;
    notes?: string | null;
    deviceId?: string | null;
  }) => Promise<{ ok: boolean; record?: AttendanceRecord; error?: string }>;
  hrisVerifyAttendance: (
    attendanceId: string,
    input: { decision: 'APPROVE_GPS' | 'OVERRIDE_STATUS'; newStatus?: AttendanceStatus; notes?: string },
  ) => Promise<ActionResult>;
  hrisSubmitLeave: (input: {
    leaveType: LeaveRequestType;
    startDate: string;
    endDate: string;
    reason: string;
    attachmentUrl?: string | null;
    attachmentName?: string | null;
  }) => Promise<ActionResult>;
  hrisReviewLeave: (leaveId: string, decision: 'APPROVED' | 'REJECTED', reviewNotes?: string) => Promise<ActionResult>;
  hrisSubmitCorrection: (input: {
    attendanceId?: string | null;
    targetDate: string;
    correctionType: AttendanceCorrectionType;
    requestedCheckInTime?: string | null;
    requestedCheckOutTime?: string | null;
    requestedStatus?: AttendanceStatus | null;
    reason: string;
    evidenceUrl?: string | null;
  }) => Promise<ActionResult>;
  hrisReviewCorrection: (
    correctionId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNotes?: string,
  ) => Promise<ActionResult>;
  hrisDisputePenalty: (penaltyId: string, disputeReason: string) => Promise<ActionResult>;
  hrisReviewPenalty: (
    penaltyId: string,
    input: { decision: 'APPROVE' | 'WAIVE' | 'ADJUST'; adjustedAmountRp?: number; notes?: string },
  ) => Promise<ActionResult>;
  hrisCollectPenaltyToKasDapur: (
    penaltyId: string,
    input: { paymentMethod: PenaltyPaymentMethod; notes?: string; idempotencyKey?: string },
  ) => Promise<ActionResult>;
  hrisScanEodAbsences: (targetDateYmd?: string) => Promise<{ ok: boolean; flaggedCount?: number; error?: string }>;
  hrisLockMonth: (monthKey: string, notes?: string) => Promise<ActionResult>;

  // MODUL 2: Kas Dapur & Internal Cash Management
  kasDapurUpdateSettings: (patch: Partial<KasDapurSettings>) => Promise<ActionResult>;
  kasDapurUpsertCategory: (
    input: Partial<KasDapurCategory> & { name: string; direction: KasDapurDirection; code?: string },
  ) => Promise<ActionResult>;
  kasDapurRecordIncome: (input: {
    transactionType: 'OWNER_CASH_DEPOSIT' | 'OTHER_INCOME' | 'OPENING_BALANCE_ADJUSTMENT';
    categoryId?: string;
    amountRp: number;
    transactionDate?: string;
    description: string;
    notes?: string;
    attachmentDataUrl?: string | null;
    attachmentFileName?: string | null;
    idempotencyKey?: string;
  }) => Promise<ActionResult>;
  kasDapurRecordExpense: (input: {
    categoryId: string;
    amountRp: number;
    transactionDate?: string;
    description: string;
    notes?: string;
    attachmentDataUrl?: string | null;
    attachmentFileName?: string | null;
    idempotencyKey?: string;
  }) => Promise<ActionResult>;
  kasDapurSubmitExpenseRequest: (input: {
    categoryId: string;
    amountRp: number;
    title: string;
    description: string;
    urgency?: 'NORMAL' | 'URGENT';
    attachmentUrl?: string | null;
    attachmentName?: string | null;
  }) => Promise<ActionResult>;
  kasDapurReviewExpenseRequest: (
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNotes?: string,
  ) => Promise<ActionResult>;
  kasDapurReverseTransaction: (transactionId: string, reason: string) => Promise<ActionResult>;
  kasDapurReconcileMonth: (input: {
    monthKey: string;
    physicalCashCountedRp: number;
    varianceNotes?: string;
    lockPeriod: boolean;
  }) => Promise<ActionResult>;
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
  const [cloudRestoreMode, setCloudRestoreMode] = useState<CloudRestoreMode>('NONE');
  const [isResumingSession, setIsResumingSession] = useState<boolean>(() => getStaySignedInFlag());
  const [cloudRestoringBoot, setCloudRestoringBoot] = useState<boolean>(false);
  const [cloudPreview, setCloudPreview] = useState<WorkshopCloudPreview | null>(null);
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
  const [autoPushDriveEnabled, setAutoPushDriveEnabledState] = useState<boolean>(() =>
    loadInitialAutoPushDriveEnabled()
  );
  const autoPushDriveEnabledRef = useRef<boolean>(autoPushDriveEnabled);
  useEffect(() => {
    autoPushDriveEnabledRef.current = autoPushDriveEnabled;
  }, [autoPushDriveEnabled]);

  const [driveStagingStatus, setDriveStagingStatus] = useState<DriveStagingSummary>(() => {
    const empty = buildEmptyDriveStagingRecord();
    const wsSession = getGoogleWorkspaceSession();
    return {
      syncState: empty.syncState,
      stagedAt: null,
      stagedRevision: 0,
      ordersCount: 0,
      shoesCount: 0,
      pendingChangesCount: 0,
      lastMutationReason: null,
      lastPushedToDriveAt: null,
      lastSyncedAt: null,
      driveFileId: null,
      driveFileName: null,
      driveWebViewLink: null,
      lastError: null,
      driveConnected: wsSession.hasToken,
      driveEmail: wsSession.email,
      autoPushEnabled: loadInitialAutoPushDriveEnabled(),
    };
  });
  const isStandaloneApp = useMemo(() => detectStandaloneShell(), []);

  const drivePushInFlightRef = useRef<Promise<ActionResult> | null>(null);
  const driveAutoPushNextRetryAtRef = useRef<number>(0);
  const driveAutoPushBackoffMsRef = useRef<number>(10_000);
  const autoFlushPendingDriveStagingRef = useRef<((reason: string) => Promise<void>) | null>(null);

  const applyStagingRecordToSummary = useCallback((record: DriveStagingRecord | null) => {
    const wsSession = getGoogleWorkspaceSession();
    if (!record) {
      setDriveStagingStatus((prev) => ({
        ...prev,
        driveConnected: wsSession.hasToken,
        driveEmail: wsSession.email,
        autoPushEnabled: autoPushDriveEnabledRef.current,
      }));
      return;
    }
    setDriveStagingStatus({
      syncState: record.syncState,
      stagedAt: record.stagedAt > 0 ? record.stagedAt : null,
      stagedRevision: record.stagedRevision,
      ordersCount: record.ordersCount,
      shoesCount: record.shoesCount,
      pendingChangesCount: record.pendingChangesCount,
      lastMutationReason: record.lastMutationReason || null,
      lastPushedToDriveAt: record.lastPushedToDriveAt,
      lastSyncedAt: record.lastSyncedAt,
      driveFileId: record.driveFileId,
      driveFileName: record.driveFileName,
      driveWebViewLink: record.driveWebViewLink,
      lastError: record.lastError,
      driveConnected: wsSession.hasToken,
      driveEmail: wsSession.email,
      autoPushEnabled: autoPushDriveEnabledRef.current,
    });
  }, []);

  const refreshDriveStagingStatus = useCallback(async () => {
    const existing = await loadDriveStagingRecord();
    if (existing) {
      applyStagingRecordToSummary(existing);
      return;
    }
    const vault = await loadStateFromIndexedDbVault();
    if (vault && (vault.ordersCount > 0 || hasDurableMembersOrData(vault.snapshot))) {
      const staged = await stageLocalSnapshotForDrive({
        state: vault.snapshot,
        stateVersion: vault.stateVersion,
        storageEpoch: vault.storageEpoch,
        cloudRevision: vault.cloudRevision,
        pinRecords: vault.pinRecords,
        reason: 'vault_bootstrap',
      });
      if (staged) {
        applyStagingRecordToSummary(staged);
        return;
      }
    }
    applyStagingRecordToSummary(null);
  }, [applyStagingRecordToSummary]);

  useEffect(() => {
    void refreshDriveStagingStatus();
    const unsubGmail = subscribeGmailAuthState((nextGmail) => {
      setConnectedGmail(nextGmail);
      void refreshDriveStagingStatus();
    });
    const unsubWsToken = subscribeGoogleWorkspaceTokenChange(() => {
      void refreshDriveStagingStatus();
      if (hasActiveGoogleWorkspaceToken() && autoPushDriveEnabledRef.current) {
        driveAutoPushNextRetryAtRef.current = 0;
        driveAutoPushBackoffMsRef.current = 10_000;
        setTimeout(() => {
          void autoFlushPendingDriveStagingRef.current?.('drive_token_connected');
        }, 250);
      }
    });
    return () => {
      unsubGmail();
      unsubWsToken();
    };
  }, [refreshDriveStagingStatus]);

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
  const flushBackendPersistenceNowRef = useRef<((reason: string, keepalive?: boolean) => void) | null>(null);
  const lastAppliedStorageEpochRef = useRef<string>('');
  const lastKnownCloudRevisionRef = useRef<number>(0);
  const lastSnapshotReceivedAtRef = useRef<number>(0);
  const refreshFromServerRef = useRef<((manual?: boolean) => Promise<void>) | null>(null);
  const syncNowToFirestoreRef = useRef<((forceFull?: boolean, options?: { bypassCooldown?: boolean }) => Promise<ActionResult>) | null>(null);
  const commitCloudPhotoRef = useRef<
    | ((payload: {
        item: MediaUploadQueueItem;
        mediumDataUrl: string;
        thumbnailDataUrl: string;
        firebaseUrls?: { thumbnailUrl: string | null; mediumUrl: string | null; originalUrl: string | null };
        storagePaths?: { thumbnailPath: string; mediumPath: string; originalPath: string };
        storageBucket?: string | null;
        storageProvider?: MediaStorageProvider;
      }) => Promise<boolean>)
    | null
  >(null);
  const pendingGapResyncRef = useRef<boolean>(false);
  const inFlightOrderKeysRef = useRef<Set<string>>(new Set());
  const cloudSyncInFlightRef = useRef<boolean>(false);
  const autoRestoreRunningRef = useRef<boolean>(false);
  const suppressNextFirestorePushAfterCloudPullRef = useRef<boolean>(false);
  const suppressNextDriveStagingRef = useRef<boolean>(false);
  const cloudRestoreAttemptedKeyRef = useRef<string | null>(null);
  const cloudWarnedMemberRef = useRef<string | null>(null);
  const cachedPinRecordsRef = useRef<{ pinSig: string; records: PinRecordEntry[] } | null>(null);
  const needsCloudRestoreRef = useRef<boolean>(false);
  const cloudRestoreModeRef = useRef<CloudRestoreMode>('NONE');
  const resumeInFlightRef = useRef<Promise<boolean> | null>(null);
  const resumeGmailSessionRef = useRef<((options?: { showBootBanner?: boolean }) => Promise<boolean>) | null>(null);
  const runBootCloudRecoveryRef = useRef<
    ((
      member: WorkshopMember,
      needsRestore: boolean,
      mode: CloudRestoreMode,
      options?: {
        forceCheck?: boolean;
        serverSnapshot?: Partial<PersistedState> & {
          serverTimestamp?: number;
          stateVersion?: number;
          cloudRevision?: number;
          explicitOperationalClearAt?: number;
        };
      }
    ) => Promise<void>) | null
  >(null);
  const bootRecoveryPromiseRef = useRef<Promise<void> | null>(null);
  const silentResumeAttemptedForEmailRef = useRef<string | null>(null);
  const firestoreDirtyRef = useRef<boolean>(false);
  const firestoreMutationEpochRef = useRef<number>(0);
  const pendingCloudResyncRef = useRef<boolean>(false);
  const nextCloudRetryAtRef = useRef<number>(0);
  const cloudRetryBackoffMsRef = useRef<number>(15_000);
  const lastFirestoreCloudPushAtRef = useRef<number>(0);
  const lastFlushedServerVersionRef = useRef<number>(0);
  const initialFirestoreSyncMountRef = useRef<boolean>(true);
  const explicitOperationalClearRef = useRef<boolean>(false);
  const emergencySaveInFlightRef = useRef<Promise<boolean> | null>(null);
  const lastEmergencyClientSaveAtRef = useRef<number>(0);
  const lastTokenRefreshAtRef = useRef<number>(0);
  const containerExpiringSoonRef = useRef<boolean>(false);
  const runEmergencyFullSaveRef = useRef<
    ((
      reason: string,
      options?: { keepalive?: boolean; refreshTokens?: boolean; forceFirestore?: boolean }
    ) => Promise<boolean>) | null
  >(null);

  const updateCloudRestoreState = useCallback((needs: boolean, mode?: CloudRestoreMode) => {
    const resolvedMode: CloudRestoreMode = mode ?? (needs ? (cloudRestoreModeRef.current === 'NONE' ? 'FULL_REQUIRED' : cloudRestoreModeRef.current) : 'NONE');
    needsCloudRestoreRef.current = needs;
    cloudRestoreModeRef.current = resolvedMode;
    setNeedsCloudRestore(needs);
    setCloudRestoreMode(resolvedMode);
  }, []);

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

  const [offlineSyncStatus, setOfflineSyncStatus] = useState<OfflineSyncEngineStatus | null>(null);
  const lastAppliedDeltaCursorRef = useRef<number>(0);

  useEffect(() => {
    void getSyncCursorMeta().then((meta) => {
      if (meta.lastAppliedCursor > lastAppliedDeltaCursorRef.current) {
        lastAppliedDeltaCursorRef.current = meta.lastAppliedCursor;
      }
    });
    return subscribeOfflineSyncEngine((status) => {
      setOfflineSyncStatus(status);
    });
  }, []);

  const buildApiUrl = useCallback((path: string) => {
    const base = normalizeServerBaseUrl(serverUrlRef.current);
    return base ? `${base}${path}` : path;
  }, []);

  useEffect(() => {
    setSmartMediaAuthConfig({
      getAuthToken: () => authTokenRef.current,
      buildApiUrl,
    });
    setSmartMediaStorageResolver({
      resolveStorageUrl: (storagePath) => resolveFirebaseStorageDownloadUrl(storagePath),
    });
    setSmartMediaFirestoreConfig({
      fetchPhotoFromFirestore: (photoId) => fetchPhotoDataUrlFromFirestore(photoId),
      healServerMedia: async (photoId, dataUrl) => {
        const token = authTokenRef.current;
        if (!token || !dataUrl.startsWith('data:image/')) return;
        await fetch(buildApiUrl(`/api/media/${encodeURIComponent(photoId)}/restore`), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ dataUrl }),
        });
      },
    });
    if (!authToken) return;
    const unsubMediaMeta = subscribeWorkshopMediaMetadata((changedIds) => {
      if (typeof window === 'undefined') return;
      for (const pid of changedIds) {
        window.dispatchEvent(new CustomEvent('reshoes:media-synced', { detail: { photoId: pid, source: 'firestore' } }));
      }
    });
    return () => {
      unsubMediaMeta();
    };
  }, [buildApiUrl, authToken]);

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
    (rawSnapshot: DeltaSnapshotPayload, options?: { force?: boolean; allowEmptyWipe?: boolean }) => {
      let snapshot = rawSnapshot;
      let allowEmptyFromDummyScrub = false;
      if (Array.isArray(rawSnapshot.orders) && rawSnapshot.orders.length > 0) {
        const { scrubbed, hadDummyRecords } = scrubDummySimulationFromSnapshot(
          rawSnapshot as unknown as Record<string, unknown>
        );
        if (hadDummyRecords) {
          snapshot = scrubbed as unknown as DeltaSnapshotPayload;
          allowEmptyFromDummyScrub = true;
        }
      }

      const localHasDurableState =
        stateRef.current.orders.length > 0 || hasDurableMembersOrData(stateRef.current);
      const incomingHasDurableState =
        (Array.isArray(snapshot.orders) && snapshot.orders.length > 0) ||
        hasDurableMembersOrData(snapshot as Partial<PersistedState>);

      const incomingIsFullEmptyReset =
        Array.isArray(snapshot.orders) &&
        snapshot.orders.length === 0 &&
        !snapshot.ordersPatch &&
        !incomingHasDurableState &&
        !options?.allowEmptyWipe &&
        !allowEmptyFromDummyScrub &&
        !explicitOperationalClearRef.current;

      if (incomingIsFullEmptyReset && localHasDurableState) {
        const currentScrub = scrubDummySimulationFromSnapshot(
          stateRef.current as unknown as Record<string, unknown>
        );
        const scrubbedState = currentScrub.scrubbed as unknown as PersistedState;
        const realOrdersInMemory = Array.isArray(scrubbedState.orders)
          ? scrubbedState.orders.length
          : 0;
        const otherRealDurableInMemory = hasDurableMembersOrData(scrubbedState);
        if (realOrdersInMemory === 0 && !otherRealDurableInMemory) {
          // In-memory state only held dummy simulation records; allow clean reset!
          explicitOperationalClearRef.current = true;
        }
      }

      if (incomingIsFullEmptyReset && localHasDurableState && !explicitOperationalClearRef.current) {
        // ANTI-RESET GUARD: Server container just cold-booted empty after hourly rotation!
        // Never let an empty cold-boot server snapshot wipe out the browser's populated workshop state (including OPEX/Biaya when orders=0).
        // Instead, mark needsCloudRestore = true and immediately push our populated state back to the server!
        updateCloudRestoreState(true, 'FULL_REQUIRED');
        const currentMember = stateRef.current.members.find((m) => m.id === stateRef.current.activeMemberId && m.active);
        if (currentMember && runBootCloudRecoveryRef.current) {
          cloudRestoreAttemptedKeyRef.current = null;
          setTimeout(() => {
            void runBootCloudRecoveryRef.current?.(currentMember, true, 'FULL_REQUIRED');
          }, 40);
        }
        return;
      }

      if (typeof snapshot.explicitOperationalClearAt === 'number' && snapshot.explicitOperationalClearAt > 0) {
        explicitOperationalClearRef.current = true;
      } else if (
        snapshot.explicitOperationalClearAt === 0 ||
        (Array.isArray(snapshot.orders) && snapshot.orders.length > 0) ||
        (Array.isArray(snapshot.ordersPatch) && snapshot.ordersPatch.length > 0)
      ) {
        explicitOperationalClearRef.current = false;
      }

      if (snapshot.storageEpoch && snapshot.storageEpoch !== lastAppliedStorageEpochRef.current) {
        lastAppliedStorageEpochRef.current = snapshot.storageEpoch;
        lastAppliedStateVersionRef.current = 0;
      }
      if (
        typeof snapshot.cloudRevision === 'number' &&
        snapshot.cloudRevision > lastKnownCloudRevisionRef.current
      ) {
        lastKnownCloudRevisionRef.current = snapshot.cloudRevision;
      }
      const hasPhotoPayload = Boolean(
        snapshot.addedWorkPhoto || (snapshot.addedOrderPhotos && snapshot.addedOrderPhotos.length > 0)
      );
      if (
        !options?.force &&
        !hasPhotoPayload &&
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
        const preserveInlineMedia = <T extends { id: string; photoId?: string | null; imageDataUrl: string }>(
          prevList: T[],
          incomingList: T[]
        ): T[] => {
          const prevInlineByKey = new Map<string, string>();
          for (const p of prevList) {
            if (p.imageDataUrl && p.imageDataUrl.startsWith('data:image/')) {
              prevInlineByKey.set(p.id, p.imageDataUrl);
              if (p.photoId) prevInlineByKey.set(p.photoId, p.imageDataUrl);
            }
          }
          if (prevInlineByKey.size === 0) return incomingList;
          return incomingList.map((item) => {
            if (item.imageDataUrl && item.imageDataUrl.startsWith('data:image/')) return item;
            const keep =
              prevInlineByKey.get(item.id) || (item.photoId ? prevInlineByKey.get(item.photoId) : undefined);
            return keep ? { ...item, imageDataUrl: keep } : item;
          });
        };
        const nextWorkPhotos = snapshot.addedWorkPhoto
          ? preserveInlineMedia(prev.workPhotos, mergeById(prev.workPhotos, [snapshot.addedWorkPhoto], { prepend: true }))
          : snapshot.workPhotos
            ? preserveInlineMedia(prev.workPhotos, snapshot.workPhotos)
            : prev.workPhotos;
        const nextOrderPhotos =
          snapshot.addedOrderPhotos && snapshot.addedOrderPhotos.length > 0
            ? preserveInlineMedia(prev.orderPhotos, mergeById(prev.orderPhotos, snapshot.addedOrderPhotos, { prepend: true }))
            : snapshot.orderPhotos
              ? preserveInlineMedia(prev.orderPhotos, snapshot.orderPhotos)
              : prev.orderPhotos;

        const nextMembers = snapshot.members
          ? hasCustomizedMemberDirectory(snapshot.members) || !hasCustomizedMemberDirectory(prev.members)
            ? snapshot.members
            : mergePreservingCustomMemberEmails(snapshot.members, prev.members)
          : prev.members;
        const nextInvites =
          snapshot.invites !== undefined
            ? snapshot.invites.length === 0 &&
              prev.invites.length > 0 &&
              snapshot.members &&
              !hasCustomizedMemberDirectory(snapshot.members)
              ? prev.invites
              : snapshot.invites
            : prev.invites;

        return {
          ...prev,
          settings: snapshot.settings ?? prev.settings,
          members: nextMembers,
          invites: nextInvites,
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
          whatsappAgentConfig: snapshot.whatsappAgentConfig ?? prev.whatsappAgentConfig,
          stageHistory: nextStageHistory,
          notifications: nextNotifications,
          queueOverrides: nextQueueOverrides,
          productionAuditLogs: nextProdAudits,
          cashAccounts: snapshot.cashAccounts ?? prev.cashAccounts,
          cashTransactions: snapshot.cashTransactions ?? prev.cashTransactions,
          financialBudgets: snapshot.financialBudgets ?? prev.financialBudgets,
          budgetRevisions: snapshot.budgetRevisions ?? prev.budgetRevisions,
          techScoreWeights: snapshot.techScoreWeights ?? prev.techScoreWeights,
          capacityConfig: snapshot.capacityConfig ?? prev.capacityConfig,
          serviceMaterialRecipes: snapshot.serviceMaterialRecipes ?? prev.serviceMaterialRecipes,
          materialConsumptionRecords: snapshot.materialConsumptionRecords ?? prev.materialConsumptionRecords,
          sopTemplates: snapshot.sopTemplates ?? prev.sopTemplates,
          sopExecutionRecords: snapshot.sopExecutionRecords ?? prev.sopExecutionRecords,
          sopDocuments: snapshot.sopDocuments ?? prev.sopDocuments,
          deliveryJobs: snapshot.deliveryJobs ?? prev.deliveryJobs,
          loyaltyConfig: snapshot.loyaltyConfig ?? prev.loyaltyConfig,
          customerMemberships: snapshot.customerMemberships ?? prev.customerMemberships,
          loyaltyTransactions: snapshot.loyaltyTransactions ?? prev.loyaltyTransactions,
          customerFeedback: snapshot.customerFeedback ?? prev.customerFeedback,
          referralRecords: snapshot.referralRecords ?? prev.referralRecords,
          anomalyAlerts: snapshot.anomalyAlerts ?? prev.anomalyAlerts,
          aiAssessments: snapshot.aiAssessments ?? prev.aiAssessments,
          outboxEvents: snapshot.outboxEvents ?? prev.outboxEvents,
          marketingResearchJobs: snapshot.marketingResearchJobs ?? prev.marketingResearchJobs,
          marketingResearchSources: snapshot.marketingResearchSources ?? prev.marketingResearchSources,
          marketingReports: snapshot.marketingReports ?? prev.marketingReports,
          marketingInsights: snapshot.marketingInsights ?? prev.marketingInsights,
          marketingRecommendations: snapshot.marketingRecommendations ?? prev.marketingRecommendations,
          marketingCampaigns: snapshot.marketingCampaigns ?? prev.marketingCampaigns,
          marketingExperiments: snapshot.marketingExperiments ?? prev.marketingExperiments,
          marketingAgentSettings: snapshot.marketingAgentSettings ?? prev.marketingAgentSettings,
          marketingAgentLogs: snapshot.marketingAgentLogs ?? prev.marketingAgentLogs,
          marketingEconomicAnalyses: snapshot.marketingEconomicAnalyses ?? prev.marketingEconomicAnalyses,
          attendanceSettings: snapshot.attendanceSettings ?? prev.attendanceSettings,
          attendanceRateHistory: snapshot.attendanceRateHistory ?? prev.attendanceRateHistory,
          workSchedules: snapshot.workSchedules ?? prev.workSchedules,
          workScheduleAssignments: snapshot.workScheduleAssignments ?? prev.workScheduleAssignments,
          holidayCalendar: snapshot.holidayCalendar ?? prev.holidayCalendar,
          attendanceRecords: snapshot.attendanceRecords ?? prev.attendanceRecords,
          attendanceLocationLogs: snapshot.attendanceLocationLogs ?? prev.attendanceLocationLogs,
          attendanceLeaves: snapshot.attendanceLeaves ?? prev.attendanceLeaves,
          attendanceCorrections: snapshot.attendanceCorrections ?? prev.attendanceCorrections,
          attendancePenalties: snapshot.attendancePenalties ?? prev.attendancePenalties,
          attendancePenaltyPayments: snapshot.attendancePenaltyPayments ?? prev.attendancePenaltyPayments,
          attendanceMonthlyLocks: snapshot.attendanceMonthlyLocks ?? prev.attendanceMonthlyLocks,
          kasDapurSettings: snapshot.kasDapurSettings ?? prev.kasDapurSettings,
          kasDapurCategories: snapshot.kasDapurCategories ?? prev.kasDapurCategories,
          kasDapurTransactions: snapshot.kasDapurTransactions ?? prev.kasDapurTransactions,
          kasDapurAttachments: snapshot.kasDapurAttachments ?? prev.kasDapurAttachments,
          kasDapurExpenseRequests: snapshot.kasDapurExpenseRequests ?? prev.kasDapurExpenseRequests,
          kasDapurReconciliations: snapshot.kasDapurReconciliations ?? prev.kasDapurReconciliations,
        };
      });
      setLastSyncedAt(snapshot.serverTimestamp ?? Date.now());

      if (hasPhotoPayload && typeof window !== 'undefined') {
        const photoIds: string[] = [];
        if (snapshot.addedWorkPhoto?.photoId) photoIds.push(snapshot.addedWorkPhoto.photoId);
        if (snapshot.addedWorkPhoto?.id) photoIds.push(snapshot.addedWorkPhoto.id);
        snapshot.addedOrderPhotos?.forEach((p) => {
          if (p.photoId) photoIds.push(p.photoId);
          if (p.id) photoIds.push(p.id);
        });
        const uniquePhotoIds = Array.from(new Set(photoIds));
        if (uniquePhotoIds.length === 1) {
          window.dispatchEvent(new CustomEvent('reshoes:media-synced', { detail: { photoId: uniquePhotoIds[0] } }));
        } else {
          window.dispatchEvent(new CustomEvent('reshoes:media-synced', { detail: { photoId: null } }));
        }
      }

      if (hasVersionGap && !pendingGapResyncRef.current) {
        pendingGapResyncRef.current = true;
        setTimeout(() => {
          pendingGapResyncRef.current = false;
          void refreshFromServerRef.current?.(false);
        }, 60);
      }
    },
    [updateCloudRestoreState]
  );

  // Hydrate immediately from Browser IndexedDB Durable Vault on startup so hourly server resets never show an empty screen
  useEffect(() => {
    let cancelled = false;
    void loadStateFromIndexedDbVault().then((vault) => {
      if (
        cancelled ||
        !vault ||
        !vault.snapshot ||
        (vault.ordersCount === 0 && !hasDurableMembersOrData(vault.snapshot))
      ) {
        return;
      }
      if (
        stateRef.current.orders.length === 0 &&
        !hasDurableMembersOrData(stateRef.current) &&
        !explicitOperationalClearRef.current
      ) {
        setState((prev) => ({
          ...prev,
          ...vault.snapshot,
          activeMemberId: prev.activeMemberId,
          appearanceMode: prev.appearanceMode,
        }));
        if (vault.pinRecords && vault.pinRecords.length > 0 && !cachedPinRecordsRef.current) {
          cachedPinRecordsRef.current = {
            pinSig: `vault_${vault.savedAt || Date.now()}`,
            records: vault.pinRecords,
          };
        }
        if (vault.cloudRevision > lastKnownCloudRevisionRef.current) {
          lastKnownCloudRevisionRef.current = vault.cloudRevision;
        }
        setFirestoreSyncStatus((prev) => ({
          ...prev,
          status: 'synced',
          lastSyncedAt: vault.savedAt || prev.lastSyncedAt,
          cloudOrdersCount: Math.max(prev.cloudOrdersCount, vault.ordersCount),
          cloudShoesCount: Math.max(prev.cloudShoesCount, vault.shoesCount),
          cloudRevision: Math.max(prev.cloudRevision, vault.cloudRevision, vault.stateVersion),
          error: null,
          quotaUrl: null,
        }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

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
        cloudRestoreMode?: CloudRestoreMode;
      };
      if (typeof data.needsCloudRestore === 'boolean') {
        updateCloudRestoreState(
          data.needsCloudRestore,
          data.cloudRestoreMode ?? (data.needsCloudRestore ? 'FULL_REQUIRED' : 'NONE')
        );
      }
      if (Array.isArray(data.accounts) || Array.isArray(data.pendingInvites)) {
        setState((prev) => {
          const serverNeedsRestore = Boolean(data.needsCloudRestore);
          const localHasDurable = prev.orders.length > 0 || hasDurableMembersOrData(prev);
          if (serverNeedsRestore && localHasDurable) {
            const mergedMembers = [...prev.members];
            for (const acc of data.accounts ?? []) {
              const exists = mergedMembers.some(
                (m) => m.id === acc.id || m.email.trim().toLowerCase() === acc.email.trim().toLowerCase()
              );
              if (!exists) {
                mergedMembers.push(acc);
              }
            }
            const mergedInvites = [...prev.invites];
            for (const inv of data.pendingInvites ?? []) {
              const exists = mergedInvites.some(
                (i) => i.id === inv.id || i.email.trim().toLowerCase() === inv.email.trim().toLowerCase()
              );
              if (!exists) {
                mergedInvites.push(inv);
              }
            }
            return {
              ...prev,
              members: mergedMembers,
              invites: mergedInvites,
            };
          }
          return {
            ...prev,
            members: Array.isArray(data.accounts) ? data.accounts : prev.members,
            invites: Array.isArray(data.pendingInvites) ? data.pendingInvites : prev.invites,
          };
        });
      }
      if (typeof data.ownerInitialized === 'boolean') {
        setOwnerInitialized(data.ownerInitialized);
      }
      setConnectionStatus('online');
    } catch {
      setConnectionStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
    }
  }, [buildApiUrl, isStandaloneApp, updateCloudRestoreState]);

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
          if (getStaySignedInFlag() && (await resumeGmailSessionRef.current?.())) {
            if (manual) showToast('Sesi Gmail & data workshop disinkronkan.', 'success');
            return;
          }
          clearSessionState();
          await fetchPublicAccounts();
          if (manual) showToast('Sesi login berakhir. Silakan masuk ulang dengan email.', 'warning');
          return;
        }
        if (!res.ok) throw new Error('HTTP error');
        const data = (await res.json()) as {
          snapshot?: Partial<PersistedState> & { serverTimestamp?: number };
          needsCloudRestore?: boolean;
          cloudRestoreMode?: CloudRestoreMode;
        };
        if (typeof data.needsCloudRestore === 'boolean') {
          updateCloudRestoreState(
            data.needsCloudRestore,
            data.cloudRestoreMode ?? (data.needsCloudRestore ? 'FULL_REQUIRED' : 'NONE')
          );
        }
        if (data.snapshot) {
          applyServerSnapshot(data.snapshot);
          setConnectionStatus('online');
          if (manual) {
            if (!cloudSyncInFlightRef.current) {
              void syncNowToFirestoreRef.current?.(false);
            }
            showToast('Data workshop & Single Source of Truth berhasil disinkronkan.', 'success');
          }
        }
      } catch {
        setConnectionStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
        if (manual) showToast('Gagal menghubungi server untuk sinkronisasi.', 'error');
      } finally {
        setIsSyncing(false);
      }
    },
    [applyServerSnapshot, buildApiUrl, clearSessionState, fetchPublicAccounts, isStandaloneApp, showToast, updateCloudRestoreState]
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
          void flushOfflineMutationOutbox({
            getAuthToken: () => authTokenRef.current,
            buildApiUrl,
            onSnapshotApplied: (snap) => applyServerSnapshot(snap as DeltaSnapshotPayload),
          }).then(() =>
            processAsyncMediaUploadQueue({
              getAuthToken: () => authTokenRef.current,
              buildApiUrl,
              onPhotoReadyForCloud: (payload) => commitCloudPhotoRef.current?.(payload),
              onAssetCompleted: ({ snapshot }) => {
                if (snapshot) applyServerSnapshot(snapshot as DeltaSnapshotPayload);
              },
            })
          );
          if (Date.now() - lastSnapshotReceivedAtRef.current > 3000) {
            void refreshFromServerRef.current?.(false);
          }
        };
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(String(evt.data)) as {
              type?: string;
              event?: string;
              reason?: string;
              timestamp?: number;
              stateVersion?: number;
              latestCursor?: number;
              snapshot?: DeltaSnapshotPayload;
              payload?: { photoId?: string; eventType?: string; orderId?: string | null; uploadStatus?: string };
            };
            if (msg.type === 'media:event' && msg.payload?.photoId) {
              const targetPid = msg.payload.photoId;
              if (msg.payload.eventType === 'MEDIA_SOFT_DELETED') {
                setState((prev) => ({
                  ...prev,
                  orderPhotos: prev.orderPhotos.filter((p) => p.photoId !== targetPid && p.id !== targetPid),
                  workPhotos: prev.workPhotos.filter((p) => p.photoId !== targetPid && p.id !== targetPid),
                }));
                void removeCachedMediaBlob(targetPid);
                void removeQueuedMediaUpload(targetPid);
              }
              if (typeof window !== 'undefined') {
                window.dispatchEvent(
                  new CustomEvent('reshoes:media-synced', {
                    detail: { photoId: targetPid, event: msg.payload.eventType, source: 'ws' },
                  })
                );
              }
              return;
            }
            if (msg.type === 'container:pre_expiry_save') {
              containerExpiringSoonRef.current = true;
              void runEmergencyFullSaveRef.current?.(msg.reason || 'container_pre_expiry', {
                refreshTokens: true,
                forceFirestore: true,
              });
              return;
            }
            if (msg.type === 'ws:connected') {
              if (typeof msg.stateVersion === 'number' && msg.stateVersion > lastAppliedStateVersionRef.current) {
                lastAppliedStateVersionRef.current = msg.stateVersion;
              }
              if (typeof msg.latestCursor === 'number' && msg.latestCursor > lastAppliedDeltaCursorRef.current) {
                lastAppliedDeltaCursorRef.current = msg.latestCursor;
                void updateSyncCursorMeta({ lastAppliedCursor: msg.latestCursor, lastSyncAt: Date.now() });
              }
              setLastSyncedAt(msg.timestamp ?? Date.now());
              return;
            }
            if (msg.type === 'state:sync' && msg.snapshot) {
              applyServerSnapshot(msg.snapshot);
              if (typeof msg.latestCursor === 'number' && msg.latestCursor > lastAppliedDeltaCursorRef.current) {
                lastAppliedDeltaCursorRef.current = msg.latestCursor;
                void updateSyncCursorMeta({ lastAppliedCursor: msg.latestCursor, lastSyncAt: Date.now() });
              }
              const mediaEvents = new Set([
                'media:uploaded',
                'queue:photo',
                'order:photos',
                'media:drive_linked',
                'database:restored',
              ]);
              if (msg.event && mediaEvents.has(msg.event) && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('reshoes:media-synced', { detail: { event: msg.event } }));
              }
              const isRecentLocal = Date.now() - lastLocalMutationAtRef.current < 800;
              if (!isRecentLocal && msg.event && msg.event !== 'ws:connected') {
                const remoteLabels: Record<string, string> = {
                  'order:updated': 'Perubahan data order disinkronkan real-time.',
                  'shoe:stages_updated': 'Pembaruan tahapan sepatu disinkronkan real-time.',
                  'queue:unclaimed': 'Klaim antrean dibatalkan & dikembalikan ke daftar siap ambil.',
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
            if (getStaySignedInFlag() && resumeGmailSessionRef.current) {
              void resumeGmailSessionRef.current().then((recovered) => {
                if (!recovered && !unmounted) {
                  clearSessionState();
                }
              });
              return;
            }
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
      void flushOfflineMutationOutbox({
        getAuthToken: () => authTokenRef.current,
        buildApiUrl,
        onSnapshotApplied: (snap) => applyServerSnapshot(snap as DeltaSnapshotPayload),
      }).then(() =>
        processAsyncMediaUploadQueue({
          getAuthToken: () => authTokenRef.current,
          buildApiUrl,
          onPhotoReadyForCloud: (payload) => commitCloudPhotoRef.current?.(payload),
          onAssetCompleted: ({ snapshot }) => {
            if (snapshot) applyServerSnapshot(snapshot as DeltaSnapshotPayload);
          },
        })
      );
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

    const handleVisibilityCheck = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      const staleSnapshot = now - lastSnapshotReceivedAtRef.current > 60_000;
      if ((!wsOpen || staleSnapshot) && now - lastFocusSyncAtRef.current > 8000) {
        lastFocusSyncAtRef.current = now;
        void refreshFromServer(false);
        if (!ws || ws.readyState === WebSocket.CLOSED) {
          connectWs();
        }
      }
    };

    const backgroundMediaTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void flushOfflineMutationOutbox({
        getAuthToken: () => authTokenRef.current,
        buildApiUrl,
        onSnapshotApplied: (snap) => applyServerSnapshot(snap as DeltaSnapshotPayload),
      });
      void processAsyncMediaUploadQueue({
        getAuthToken: () => authTokenRef.current,
        buildApiUrl,
        onPhotoReadyForCloud: (payload) => commitCloudPhotoRef.current?.(payload),
        onAssetCompleted: ({ snapshot }) => {
          if (snapshot) applyServerSnapshot(snapshot as DeltaSnapshotPayload);
        },
      });
    }, 15_000);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('reshoes:app-resume', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityCheck);

    return () => {
      unmounted = true;
      clearTimeout(initialTimer);
      clearInterval(backgroundMediaTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('reshoes:app-resume', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityCheck);
      ws?.close();
    };
  }, [applyServerSnapshot, authToken, buildApiUrl, buildWsUrl, clearSessionState, isStandaloneApp, refreshFromServer, serverUrl, showToast]);

  // Persist ONLY UI preferences (appearanceMode) in localStorage; operational state comes exclusively from Backend + Cloud Firestore SSOT
  useEffect(() => {
    try {
      localStorage.setItem(
        UI_PREFS_STORAGE_KEY,
        JSON.stringify({ appearanceMode: state.appearanceMode })
      );
    } catch {
      // Ignore storage errors
    }
  }, [state.appearanceMode]);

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

  const defaultApkServerUrl = useMemo(() => getDefaultApkServerUrl(), []);

  const setServerUrl = useCallback(
    (nextUrl: string) => {
      const rawNormalized = normalizeServerBaseUrl(nextUrl);
      const normalized = !rawNormalized && isStandaloneApp ? defaultApkServerUrl : rawNormalized;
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
          : 'Menggunakan server utama halaman web (same-origin).',
        'info'
      );
      void refreshFromServer();
      return normalized;
    },
    [defaultApkServerUrl, isStandaloneApp, refreshFromServer, showToast]
  );

  const resetServerUrlToDefault = useCallback(
    () => setServerUrl(isStandaloneApp ? defaultApkServerUrl : ''),
    [defaultApkServerUrl, isStandaloneApp, setServerUrl]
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
      options?: {
        method?: string;
        body?: unknown;
        timeoutMs?: number;
        forceApplySnapshot?: boolean;
        allowEmptyWipe?: boolean;
        _retriedAfterAuth?: boolean;
      }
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
          error: 'Koneksi internet terputus. Perubahan membutuhkan konfirmasi server agar data tetap sinkron & aman.',
        };
      }
      const token = authTokenRef.current;
      if (!token) {
        return {
          ok: false,
          error: 'Sesi login belum aktif. Silakan masuk terlebih dahulu menggunakan Gmail akun Anda.',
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
          if (!options?._retriedAfterAuth && getStaySignedInFlag() && (await resumeGmailSessionRef.current?.())) {
            return apiRequest<T>(url, { ...options, _retriedAfterAuth: true });
          }
          clearSessionState();
          void fetchPublicAccounts();
          return { ok: false, error: json.error || 'Sesi login berakhir. Silakan login kembali menggunakan email Anda.' };
        }
        if (!res.ok) {
          return { ok: false, error: json.error || `Gagal memproses permintaan (HTTP ${res.status}).` };
        }
        if (!options?.allowEmptyWipe) {
          explicitOperationalClearRef.current = false;
        }
        if (json.snapshot) {
          applyServerSnapshot(
            json.snapshot,
            options?.forceApplySnapshot || options?.allowEmptyWipe
              ? {
                  force: Boolean(options?.forceApplySnapshot),
                  allowEmptyWipe: Boolean(options?.allowEmptyWipe),
                }
              : undefined
          );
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
      auditEntry?: { action: string; entityType: string; entityId: string; details: string },
      retriedAfterAuth = false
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
          snapshot?: DeltaSnapshotPayload;
          error?: string;
        };
        if (r.status === 401) {
          if (!retriedAfterAuth && getStaySignedInFlag() && (await resumeGmailSessionRef.current?.())) {
            await syncKvPatchToServer(patch, auditEntry, true);
            return;
          }
          clearSessionState();
          return;
        }
        if (!r.ok) {
          throw new Error(data.error || `Gagal menyimpan perubahan (HTTP ${r.status}).`);
        }
        if (data.snapshot) {
          applyServerSnapshot(data.snapshot, { force: true });
          setConnectionStatus('online');
        }
      } catch (err) {
        if (err instanceof Error && err.message && err.message.startsWith('Gagal')) {
          setToasts((prev) => [...prev.slice(-3), { id: generateId('toast'), message: err.message, tone: 'error' }]);
        }
        // Authoritative SSOT rollback: immediately re-pull canonical backend state on any rejected or failed mutation
        void refreshFromServerRef.current?.(false);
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

  const collectClientAuthDirectory = useCallback(async () => {
    let mergedMembers: WorkshopMember[] = [...(stateRef.current.members ?? [])];
    const inviteMap = new Map<string, WorkshopInvite>();
    const pinMap = new Map<string, PinRecordEntry>();

    for (const inv of stateRef.current.invites ?? []) {
      if (inv?.id && inv?.email) inviteMap.set(inv.id, inv);
    }
    for (const p of cachedPinRecordsRef.current?.records ?? []) {
      if (p?.memberId && p?.pinHash) pinMap.set(p.memberId, p);
    }

    try {
      const vault = await loadStateFromIndexedDbVault();
      if (vault?.snapshot) {
        if (Array.isArray(vault.snapshot.members) && vault.snapshot.members.length > 0) {
          // Vault real emails always override fresh-tab default placeholders
          mergedMembers = mergePreservingCustomMemberEmails(mergedMembers, vault.snapshot.members);
          mergedMembers = mergePreservingCustomMemberEmails(vault.snapshot.members, mergedMembers);
        }
        for (const inv of vault.snapshot.invites ?? []) {
          if (inv?.id && inv?.email) inviteMap.set(inv.id, inv);
        }
      }
      for (const p of vault?.pinRecords ?? []) {
        if (p?.memberId && p?.pinHash) pinMap.set(p.memberId, p);
      }
    } catch {
      // Non-fatal vault directory lookup
    }

    // NEVER transmit factory placeholder staff emails (@reshoes.id / legacy seeds) from fresh tabs
    const realClientMembers = mergedMembers.filter(
      (m) => Boolean(m?.id && m?.email && !isPlaceholderStaffEmail(m.email))
    );

    return {
      clientMembers: realClientMembers,
      clientInvites: Array.from(inviteMap.values()),
      clientPinRecords: Array.from(pinMap.values()),
    };
  }, []);

  const connectAndLoginWithGmail = useCallback(
    async (
      forcePickAccount = false,
      options?: { nextScreen?: AppScreenId }
    ): Promise<ActionResult> => {
      try {
        const existingProof = forcePickAccount ? null : await getCurrentGmailLoginProof(false);
        let proof = existingProof ?? (await connectPhoneGmailAccount(true));
        setConnectedGmail({
          connected: true,
          email: proof.email,
          displayName: proof.displayName,
          photoUrl: proof.photoUrl,
          source: proof.source,
          checking: false,
        });

        const clientDirectory = await collectClientAuthDirectory();
        const sendGoogleLogin = async (currentProof: typeof proof) => {
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
          };
          if (currentProof.source === 'ANDROID_ACCOUNT') {
            headers['X-Reshoes-Native-Apk'] = 'com.reshoes.technician';
          }
          return fetch(buildApiUrl('/api/auth/login-google'), {
            method: 'POST',
            headers,
            body: JSON.stringify({
              idToken: currentProof.idToken,
              androidDeviceAccount: currentProof.androidDeviceAccount,
              ...clientDirectory,
            }),
          });
        };

        let res = await sendGoogleLogin(proof);
        if (res.status === 401 && existingProof) {
          const refreshedProof = await getCurrentGmailLoginProof(true);
          if (refreshedProof && refreshedProof.idToken) {
            proof = refreshedProof;
            res = await sendGoogleLogin(proof);
          }
        }

        const json = (await res.json()) as {
          token?: string;
          member?: WorkshopMember;
          isOwnerSession?: boolean;
          ownerMemberId?: string | null;
          needsCloudRestore?: boolean;
          cloudRestoreMode?: CloudRestoreMode;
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
        const serverOrdersLen = Array.isArray(json.snapshot?.orders) ? json.snapshot!.orders!.length : 0;
        const localHasMoreData =
          (stateRef.current.orders.length > 0 || hasDurableMembersOrData(stateRef.current)) &&
          serverOrdersLen === 0 &&
          !hasDurableMembersOrData(json.snapshot);
        const needsRestore = Boolean(json.needsCloudRestore || localHasMoreData);
        const nextMode: CloudRestoreMode = json.cloudRestoreMode ?? (needsRestore ? 'FULL_REQUIRED' : 'NONE');
        if (typeof json.needsCloudRestore === 'boolean' || localHasMoreData) {
          updateCloudRestoreState(needsRestore, nextMode);
        }
        setStaySignedInFlag(true);
        silentResumeAttemptedForEmailRef.current = proof.email.trim().toLowerCase();
        if (json.snapshot) {
          applyServerSnapshot(json.snapshot, { force: true });
        }
        setState((prev) => ({ ...prev, activeMemberId: json.member!.id }));
        const targetScreen: AppScreenId =
          options?.nextScreen ?? (json.member.role === 'TECHNICIAN' ? 'production_queue' : 'dashboard');
        setCurrentScreen(targetScreen);
        setConnectionStatus('online');
        showToast(`Terhubung Gmail (${proof.email}) · Selamat datang, ${json.member.displayName}`, 'success');
        cloudRestoreAttemptedKeyRef.current = null;
        void runBootCloudRecoveryRef.current?.(json.member, needsRestore, nextMode, {
          forceCheck: true,
          serverSnapshot: json.snapshot,
        });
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
    [applyServerSnapshot, buildApiUrl, collectClientAuthDirectory, showToast, updateCloudRestoreState]
  );

  const disconnectGmailAccount = useCallback(async () => {
    cachedPinRecordsRef.current = null;
    cloudRestoreAttemptedKeyRef.current = null;
    silentResumeAttemptedForEmailRef.current = null;
    setStaySignedInFlag(false);
    setCloudPreview(null);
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
        const clientDirectory = await collectClientAuthDirectory();
        const res = await fetch(buildApiUrl('/api/auth/login'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            memberId,
            pin: cleanedPin,
            email: target?.email,
            ...clientDirectory,
          }),
        });
        const json = (await res.json()) as {
          token?: string;
          member?: WorkshopMember;
          isOwnerSession?: boolean;
          ownerMemberId?: string | null;
          needsCloudRestore?: boolean;
          cloudRestoreMode?: CloudRestoreMode;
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
        const serverOrdersLen = Array.isArray(json.snapshot?.orders) ? json.snapshot!.orders!.length : 0;
        const localHasMoreData =
          (stateRef.current.orders.length > 0 || hasDurableMembersOrData(stateRef.current)) &&
          serverOrdersLen === 0 &&
          !hasDurableMembersOrData(json.snapshot);
        const needsRestore = Boolean(json.needsCloudRestore || localHasMoreData);
        const nextMode: CloudRestoreMode = json.cloudRestoreMode ?? (needsRestore ? 'FULL_REQUIRED' : 'NONE');
        if (typeof json.needsCloudRestore === 'boolean' || localHasMoreData) {
          updateCloudRestoreState(needsRestore, nextMode);
        }
        if (json.snapshot) {
          applyServerSnapshot(json.snapshot, { force: true });
        }
        setState((prev) => ({ ...prev, activeMemberId: json.member!.id }));
        setCurrentScreen(json.member.role === 'TECHNICIAN' ? 'production_queue' : 'dashboard');
        setConnectionStatus('online');
        showToast(`Selamat datang, ${json.member.displayName}`, 'success');
        cloudRestoreAttemptedKeyRef.current = null;
        void runBootCloudRecoveryRef.current?.(json.member, needsRestore, nextMode, {
          forceCheck: true,
          serverSnapshot: json.snapshot,
        });
        return { ok: true };
      } catch {
        const err = 'Gagal menghubungi server autentikasi workshop.';
        showToast(err, 'error');
        return { ok: false, error: err };
      }
    },
    [applyServerSnapshot, buildApiUrl, collectClientAuthDirectory, loginWithEmail, showToast, updateCloudRestoreState]
  );

  const logout = useCallback(() => {
    const hasUnsavedOrDurable =
      firestoreDirtyRef.current ||
      stateRef.current.orders.length > 0 ||
      hasDurableMembersOrData(stateRef.current);
    if (hasUnsavedOrDurable) {
      void runEmergencyFullSaveRef.current?.('logout_save', { keepalive: true, forceFirestore: false });
    }
    const token = authTokenRef.current;
    if (token) {
      void fetch(buildApiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
    cachedPinRecordsRef.current = null;
    cloudRestoreAttemptedKeyRef.current = null;
    cloudWarnedMemberRef.current = null;
    silentResumeAttemptedForEmailRef.current = null;
    setStaySignedInFlag(false);
    setCloudPreview(null);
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
      setTimeout(() => void syncNowToFirestoreRef.current?.(false), 150);
      showToast(`Akun ${payload.displayName} (${payload.email}) berhasil disimpan permanen.`, 'success');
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
      setTimeout(() => void syncNowToFirestoreRef.current?.(false), 150);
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
      setTimeout(() => void syncNowToFirestoreRef.current?.(false), 150);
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
      setTimeout(() => void syncNowToFirestoreRef.current?.(false), 150);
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
      if (firebaseAuth.currentUser?.emailVerified) {
        void deleteMemberDocFromFirestore(memberId).catch(() => {});
      }
      setTimeout(() => void syncNowToFirestoreRef.current?.(false), 200);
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
        const now = Date.now();
        const offlineOrderId = generateId('ord_off');
        const offlineOrderNo = `OFF-${now.toString(36).toUpperCase().slice(-6)}`;
        const deadlineDays = Math.max(1, Math.round(params.deadlineDays || 2));
        const deadlineMillis = now + deadlineDays * 86_400_000;
        const subtotal = params.shoes.reduce((sum, s) => sum + Math.max(0, s.posPriceRp), 0);
        const totalBill = Math.max(
          0,
          subtotal + (params.billing.expressFeeRp ?? 0) + (params.billing.deliveryFeeRp ?? 0) - (params.billing.discountRp ?? 0)
        );
        const paid = Math.max(0, Math.min(totalBill, params.billing.amountPaidRp ?? 0));
        const offlineOrder: Order = {
          id: offlineOrderId,
          orderNumber: offlineOrderNo,
          entityType: params.billing.entityType ?? 'CUSTOMER',
          customerId: params.billing.customerId ?? null,
          partnerId: params.billing.partnerId ?? null,
          partnerName: null,
          partnerOrderNumber: params.billing.partnerOrderNumber ?? null,
          customerName: params.customerName.trim(),
          customerPhone: params.customerPhone?.trim() || null,
          notes: params.notes?.trim() || null,
          status: 'IN_PROGRESS',
          totalShoes: params.shoes.length,
          archived: false,
          deadlineMillis,
          createdAt: now,
          updatedAt: now,
          posSubtotalRp: subtotal,
          expressFeeRp: params.billing.expressFeeRp ?? 0,
          deliveryFeeRp: params.billing.deliveryFeeRp ?? 0,
          discountRp: params.billing.discountRp ?? 0,
          totalBillRp: totalBill,
          downPaymentRp: paid,
          amountPaidRp: paid,
          paymentStatus: paid >= totalBill && totalBill > 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
          paymentMethod: params.billing.paymentMethod ?? null,
          orderSource: params.billing.orderSource ?? 'POS_COUNTER',
          version: 1,
          updatedBy: activeMember?.id ?? 'offline',
          syncStatus: 'PENDING',
        };
        const offlineShoes: Shoe[] = params.shoes.map((s, idx) => {
          const tpl = state.templates.find((t) => t.code === s.serviceCode);
          const shoeCode = `${offlineOrderNo}-P${idx + 1}`;
          return {
            id: generateId('shoe_off'),
            orderId: offlineOrderId,
            orderNumber: offlineOrderNo,
            shoeCode,
            queueCode: `OFF#${idx + 1}`,
            globalQueueSeq: now + idx,
            customerName: offlineOrder.customerName,
            brand: s.brand,
            model: s.model ?? null,
            color: s.color ?? null,
            material: s.material ?? null,
            serviceCode: s.serviceCode,
            serviceName: s.catalogDisplayName || s.serviceCode,
            serviceCatalogCode: s.serviceCatalogCode,
            financialCategory: s.financialCategory,
            serviceLines: s.services ?? [],
            templateId: tpl?.id ?? `tpl_${s.serviceCode}`,
            templateVersion: tpl?.version ?? 1,
            qrPayload: `RESHOES:${shoeCode}`,
            posPriceRp: s.posPriceRp,
            directMaterialCostRp: s.directMaterialCostRp,
            recognizedRevenueAtMillis: null,
            initialConditionNotes: s.initialConditionNotes ?? null,
            currentStageIndex: 1,
            totalStages: tpl?.stageConfigs.length ?? 1,
            status: 'WAITING',
            queueStatus: 'ACTIVE',
            deadlineMillis: s.deadlineMillis ?? deadlineMillis,
            archived: false,
            version: 1,
            updatedBy: activeMember?.id ?? 'offline',
            syncStatus: 'PENDING',
            createdAt: now,
            updatedAt: now,
          };
        });
        await enqueueOfflineMutation({
          mutationType: 'CREATE_ORDER',
          endpoint: '/api/orders',
          method: 'POST',
          payload: { ...params, idempotencyKey: key },
          idempotencyKey: key,
          recordId: offlineOrderId,
        });
        setState((prev) => ({
          ...prev,
          orders: [offlineOrder, ...prev.orders],
          shoes: [...offlineShoes, ...prev.shoes],
        }));
        showToast(
          `Order ${offlineOrderNo} disimpan di antrean offline & otomatis disinkronkan saat koneksi kembali.`,
          'warning'
        );
        return {
          ok: true,
          order: offlineOrder,
          shoes: offlineShoes,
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
        const sendOrderRequest = (bearerToken: string) =>
          fetch(buildApiUrl('/api/orders'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${bearerToken}`,
            },
            body: JSON.stringify({ ...params, idempotencyKey: key }),
            signal: controller.signal,
          });
        let res = await sendOrderRequest(token);
        if (res.status === 401 && getStaySignedInFlag() && (await resumeGmailSessionRef.current?.()) && authTokenRef.current) {
          res = await sendOrderRequest(authTokenRef.current);
        }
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
        updateCloudRestoreState(false, 'NONE');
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
    [
      activeMember?.id,
      applyServerSnapshot,
      buildApiUrl,
      clearSessionState,
      fetchPublicAccounts,
      isStandaloneApp,
      showToast,
      state.templates,
      updateCloudRestoreState,
    ]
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
      if (!photos || photos.length === 0) return;
      const sourcePlatform: MediaSourcePlatform =
        typeof navigator !== 'undefined' && /Android.*wv|ReShoesAPK/i.test(navigator.userAgent)
          ? 'ANDROID_APK'
          : 'WEB';
      const uploadedPhotos: Array<{
        photoId: string;
        dataUrl: string;
        firestorePreviewDataUrl?: string;
        sizeBytes: number;
        docType: OrderPhotoDocType;
        caption?: string;
        shoeId?: string | null;
        storageProvider: 'FIREBASE_STORAGE' | 'SERVER_DURABLE' | 'LEGACY_INLINE';
        storageBucket: string | null;
        thumbnailPath: string;
        mediumPath: string;
        originalPath: string;
        thumbnailUrl: string | null;
        mediumUrl: string | null;
        originalUrl: string | null;
        checksumSha256: string | null;
        mimeType: string | null;
        imageWidth: number | null;
        imageHeight: number | null;
        sourcePlatform: MediaSourcePlatform;
        verifiedAt: number;
      }> = [];

      const { optimizeImageIntoThreeTiers } = await import('../utils/imageOptimizer');
      const token = authTokenRef.current;

      for (const p of photos) {
        const photoId = generateId('oph');
        const uploadRes = await uploadDataUrlToFirebaseStorage({
          dataUrl: p.dataUrl,
          workshopId: DEFAULT_WORKSHOP_ID,
          photoId,
          orderId,
          sourcePlatform,
        });

        if (
          uploadRes.uploaded &&
          uploadRes.verified &&
          uploadRes.downloadUrls.thumbnailUrl &&
          uploadRes.downloadUrls.mediumUrl &&
          uploadRes.downloadUrls.originalUrl
        ) {
          uploadedPhotos.push({
            photoId,
            dataUrl: uploadRes.downloadUrls.mediumUrl,
            sizeBytes: uploadRes.fileSizeBytes ?? p.sizeBytes,
            docType: p.docType,
            caption: p.caption,
            shoeId: p.shoeId ?? null,
            storageProvider: 'FIREBASE_STORAGE',
            storageBucket: uploadRes.storageBucket,
            thumbnailPath: uploadRes.storagePaths.thumbnailPath,
            mediumPath: uploadRes.storagePaths.mediumPath,
            originalPath: uploadRes.storagePaths.originalPath,
            thumbnailUrl: uploadRes.downloadUrls.thumbnailUrl,
            mediumUrl: uploadRes.downloadUrls.mediumUrl,
            originalUrl: uploadRes.downloadUrls.originalUrl,
            checksumSha256: uploadRes.checksumSha256,
            mimeType: uploadRes.mimeType,
            imageWidth: uploadRes.imageWidth,
            imageHeight: uploadRes.imageHeight,
            sourcePlatform,
            verifiedAt: uploadRes.verifiedAt ?? Date.now(),
          });
          continue;
        }

        // Failover to Express Server Durable Storage if Firebase Storage bucket is unavailable/404/unauthenticated
        const blobRes = await fetch(p.dataUrl);
        const rawBlob = await blobRes.blob();
        const opt = await optimizeImageIntoThreeTiers(rawBlob);
        const compactPreview =
          opt.mediumDataUrl.length <= 450_000 ? opt.mediumDataUrl : opt.thumbnailDataUrl;

        if (token) {
          const durableRes = await fetch(buildApiUrl('/api/media/upload'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              photoId,
              workshopId: DEFAULT_WORKSHOP_ID,
              entityKind: 'ORDER_PHOTO',
              transactionId: orderId,
              orderId,
              shoeId: p.shoeId ?? null,
              stageType: p.docType,
              caption: p.caption ?? 'Dokumentasi Order',
              mimeType: opt.mimeType,
              imageWidth: opt.imageWidth,
              imageHeight: opt.imageHeight,
              originalDataUrl: opt.originalDataUrl,
              thumbnailDataUrl: opt.thumbnailDataUrl,
              mediumDataUrl: opt.mediumDataUrl,
              fileSize: opt.originalSizeBytes,
              thumbnailSize: opt.thumbnailSizeBytes,
              mediumSize: opt.mediumSizeBytes,
              checksumSha256: opt.checksumSha256,
              checksumThumbSha256: opt.checksumThumbSha256,
              checksumMediumSha256: opt.checksumMediumSha256,
              storageProvider: 'SERVER_DURABLE',
              sourcePlatform,
              verifiedAt: Date.now(),
            }),
          });
          if (!durableRes.ok) {
            showToast(uploadRes.errorMessage || 'Gagal mengunggah foto ke Firebase Storage & Server.', 'error');
            return;
          }
          const pidEnc = encodeURIComponent(photoId);
          const thumbPath = `/api/media/${pidEnc}/thumbnail`;
          const medPath = `/api/media/${pidEnc}/medium`;
          const origPath = `/api/media/${pidEnc}/original`;
          uploadedPhotos.push({
            photoId,
            dataUrl: medPath,
            firestorePreviewDataUrl: compactPreview,
            sizeBytes: opt.originalSizeBytes,
            docType: p.docType,
            caption: p.caption,
            shoeId: p.shoeId ?? null,
            storageProvider: 'SERVER_DURABLE',
            storageBucket: null,
            thumbnailPath: thumbPath,
            mediumPath: medPath,
            originalPath: origPath,
            thumbnailUrl: thumbPath,
            mediumUrl: medPath,
            originalUrl: origPath,
            checksumSha256: opt.checksumSha256,
            mimeType: opt.mimeType,
            imageWidth: opt.imageWidth,
            imageHeight: opt.imageHeight,
            sourcePlatform,
            verifiedAt: Date.now(),
          });
        } else {
          uploadedPhotos.push({
            photoId,
            dataUrl: compactPreview,
            firestorePreviewDataUrl: compactPreview,
            sizeBytes: opt.originalSizeBytes,
            docType: p.docType,
            caption: p.caption,
            shoeId: p.shoeId ?? null,
            storageProvider: 'LEGACY_INLINE',
            storageBucket: null,
            thumbnailPath: '',
            mediumPath: '',
            originalPath: '',
            thumbnailUrl: null,
            mediumUrl: null,
            originalUrl: null,
            checksumSha256: opt.checksumSha256,
            mimeType: opt.mimeType,
            imageWidth: opt.imageWidth,
            imageHeight: opt.imageHeight,
            sourcePlatform,
            verifiedAt: Date.now(),
          });
        }
      }

      const actorNow = stateRef.current.members.find((m) => m.id === stateRef.current.activeMemberId && m.active);
      let firestoreOkCount = 0;
      const now = Date.now();
      for (let idx = 0; idx < uploadedPhotos.length; idx += 1) {
        const up = uploadedPhotos[idx];
        const saved = await pushPhotoToFirestoreImmediately({
          kind: 'ORDER',
          item: {
            id: up.photoId,
            photoId: up.photoId,
            orderId,
            shoeId: up.shoeId ?? null,
            docType: up.docType,
            imageDataUrl:
              up.storageProvider === 'FIREBASE_STORAGE'
                ? up.mediumUrl || up.dataUrl
                : up.firestorePreviewDataUrl || up.dataUrl,
            thumbnailUrl: up.thumbnailUrl,
            mediumUrl: up.mediumUrl,
            originalUrl: up.originalUrl,
            thumbnailPath: up.thumbnailPath,
            mediumPath: up.mediumPath,
            originalPath: up.originalPath,
            storageProvider: up.storageProvider,
            storageBucket: up.storageBucket,
            checksumSha256: up.checksumSha256,
            mimeType: up.mimeType,
            imageWidth: up.imageWidth,
            imageHeight: up.imageHeight,
            sourcePlatform: up.sourcePlatform,
            verifiedAt: up.verifiedAt,
            uploadStatus: 'COMPLETED',
            isPrimary: idx === 0,
            caption: up.caption ?? 'Dokumentasi Order',
            uploadedById: actorNow?.id ?? 'system',
            uploadedByName: actorNow?.displayName ?? 'Admin',
            fileSizeBytes: up.sizeBytes,
            version: 1,
            updatedAt: now,
            createdAt: now,
          },
        });
        if (saved) firestoreOkCount += 1;
      }

      const anyServerDurable = uploadedPhotos.some((u) => u.storageProvider === 'SERVER_DURABLE');
      if (firestoreOkCount === 0 && !anyServerDurable) {
        showToast(
          'Foto gagal disimpan ke Firestore dan Server Durable.',
          'error'
        );
        return;
      }

      const firebasePhotosToAttach = uploadedPhotos.filter((u) => u.storageProvider === 'FIREBASE_STORAGE');
      if (firebasePhotosToAttach.length > 0) {
        await apiRequest<{ snapshot?: DeltaSnapshotPayload }>(
          '/api/orders/' + encodeURIComponent(orderId) + '/photos',
          {
            method: 'POST',
            body: { photos: firebasePhotosToAttach },
          }
        );
      }

      setState((prev) => ({
        ...prev,
        orderPhotos: mergeById(
          prev.orderPhotos,
          uploadedPhotos.map((up, idx) => ({
            id: up.photoId,
            photoId: up.photoId,
            orderId,
            shoeId: up.shoeId ?? null,
            docType: up.docType,
            imageDataUrl: up.mediumUrl || up.dataUrl,
            thumbnailUrl: up.thumbnailUrl,
            mediumUrl: up.mediumUrl,
            originalUrl: up.originalUrl,
            thumbnailPath: up.thumbnailPath,
            mediumPath: up.mediumPath,
            originalPath: up.originalPath,
            storageProvider: up.storageProvider,
            storageBucket: up.storageBucket,
            checksumSha256: up.checksumSha256,
            mimeType: up.mimeType,
            imageWidth: up.imageWidth,
            imageHeight: up.imageHeight,
            sourcePlatform: up.sourcePlatform,
            verifiedAt: up.verifiedAt,
            uploadStatus: 'COMPLETED' as const,
            isPrimary: idx === 0,
            caption: up.caption ?? 'Dokumentasi Order',
            uploadedById: actorNow?.id ?? 'system',
            uploadedByName: actorNow?.displayName ?? 'Admin',
            fileSizeBytes: up.sizeBytes,
            version: 1,
            updatedAt: now,
            createdAt: now,
          })),
          { prepend: true }
        ),
      }));
      firestoreDirtyRef.current = true;
      showToast(
        anyServerDurable
          ? `${uploadedPhotos.length} foto disimpan via Failover Server Durable (bucket Firebase Storage belum aktif).`
          : `${uploadedPhotos.length} foto diunggah ke Firebase Storage & metadata disimpan di Firestore.`,
        anyServerDurable ? 'info' : 'success'
      );
    },
    [apiRequest, buildApiUrl, showToast]
  );

  const deleteOrder = useCallback(
    async (orderId: string) => {
      const res = await apiRequest('/api/orders/' + encodeURIComponent(orderId), {
        method: 'DELETE',
        allowEmptyWipe: true,
        forceApplySnapshot: true,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menghapus order.', 'error');
        return;
      }
      setState((prev) => ({
        ...prev,
        orders: prev.orders.filter((o) => o.id !== orderId),
        shoes: prev.shoes.filter((s) => s.orderId !== orderId),
        assignments: prev.assignments.filter((a) => a.orderId !== orderId),
        orderPhotos: prev.orderPhotos.filter((p) => p.orderId !== orderId),
        paymentTransactions: prev.paymentTransactions.filter((t) => t.orderId !== orderId),
      }));
      firestoreDirtyRef.current = true;
      showToast('Order berhasil dihapus & antrean FIFO diperbarui.', 'info');
    },
    [apiRequest, showToast]
  );

  const updateOrderStatus = useCallback(
    async (orderId: string, status: OrderStatus) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await enqueueOfflineMutation({
          mutationType: 'UPDATE_ORDER_STATUS',
          endpoint: '/api/orders/' + encodeURIComponent(orderId) + '/status',
          method: 'PATCH',
          payload: { status },
          recordId: orderId,
        });
        setState((prev) => ({
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId ? { ...o, status, syncStatus: 'PENDING', updatedAt: Date.now() } : o
          ),
        }));
        showToast('Perubahan status order disimpan offline & menunggu sinkronisasi.', 'warning');
        return;
      }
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

  const unclaimAssignment = useCallback(
    async (assignmentId: string, reason?: string): Promise<ActionResult> => {
      if (connectionStatus === 'offline') {
        const msg = 'Mode Offline: Pembatalan klaim harus dikonfirmasi oleh server.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
      const idempotencyKey = generateId(`unclaim_${assignmentId}`);
      const res = await apiRequest<{ assignment: WorkAssignment }>('/api/queue/unclaim', {
        method: 'POST',
        body: { assignmentId, reason, idempotencyKey },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal membatalkan klaim antrean.', 'error');
        return { ok: false, error: res.error };
      }
      const asg = res.data?.assignment;
      showToast(
        asg
          ? `Klaim ${asg.shoeCode} (${asg.stageName}) dibatalkan & kembali ke antrean siap ambil.`
          : 'Klaim antrean berhasil dibatalkan.',
        'success'
      );
      return { ok: true };
    },
    [apiRequest, connectionStatus, showToast]
  );

  const uploadWorkPhoto = useCallback<ReShoesContextValue['uploadWorkPhoto']>(
    async (params): Promise<ActionResult> => {
      if (connectionStatus === 'offline') {
        const msg = 'Koneksi terputus. Unggah foto bukti memerlukan koneksi aktif ke Cloud Storage for Firebase.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
      const task = stateRef.current.assignments.find((a) => a.id === params.assignmentId);
      const orderId = task?.orderId || params.assignmentId;
      const photoId = generateId('wph');
      const sourcePlatform: MediaSourcePlatform =
        typeof navigator !== 'undefined' && /Android.*wv|ReShoesAPK/i.test(navigator.userAgent)
          ? 'ANDROID_APK'
          : 'WEB';

      const uploadRes = await uploadDataUrlToFirebaseStorage({
        dataUrl: params.imageDataUrl,
        workshopId: DEFAULT_WORKSHOP_ID,
        photoId,
        orderId,
        sourcePlatform,
      });
      if (
        !uploadRes.uploaded ||
        !uploadRes.verified ||
        !uploadRes.downloadUrls.thumbnailUrl ||
        !uploadRes.downloadUrls.mediumUrl ||
        !uploadRes.downloadUrls.originalUrl
      ) {
        const msg =
          uploadRes.errorMessage ||
          (uploadRes.skippedReason === 'FIREBASE_AUTH_REQUIRED'
            ? 'Login Google terverifikasi diperlukan untuk mengunggah foto ke Cloud Storage for Firebase.'
            : 'Gagal mengunggah foto bukti kerja ke Cloud Storage for Firebase.');
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }

      const actorNow = stateRef.current.members.find((m) => m.id === stateRef.current.activeMemberId && m.active);
      const now = Date.now();
      const verifiedAt = uploadRes.verifiedAt ?? now;
      const metadataItem: WorkPhoto = {
        id: photoId,
        photoId,
        assignmentId: params.assignmentId,
        shoeId: task?.shoeId ?? null,
        shoeCode: task?.shoeCode ?? null,
        photoType: params.photoType,
        imageDataUrl: uploadRes.downloadUrls.mediumUrl,
        thumbnailUrl: uploadRes.downloadUrls.thumbnailUrl,
        mediumUrl: uploadRes.downloadUrls.mediumUrl,
        originalUrl: uploadRes.downloadUrls.originalUrl,
        thumbnailPath: uploadRes.storagePaths.thumbnailPath,
        mediumPath: uploadRes.storagePaths.mediumPath,
        originalPath: uploadRes.storagePaths.originalPath,
        storageProvider: 'FIREBASE_STORAGE',
        storageBucket: uploadRes.storageBucket,
        checksumSha256: uploadRes.checksumSha256,
        mimeType: uploadRes.mimeType,
        imageWidth: uploadRes.imageWidth,
        imageHeight: uploadRes.imageHeight,
        sourcePlatform,
        verifiedAt,
        uploadStatus: 'COMPLETED',
        caption: params.caption ?? null,
        uploadedById: actorNow?.id ?? 'system',
        uploadedByName: actorNow?.displayName ?? 'Teknisi',
        fileSizeBytes: uploadRes.fileSizeBytes ?? params.fileSizeBytes,
        version: 1,
        updatedAt: now,
        createdAt: now,
      };

      const firestoreSaved = await pushPhotoToFirestoreImmediately({
        kind: 'WORK',
        item: metadataItem,
      });
      if (!firestoreSaved) {
        const msg = 'Foto berhasil masuk Cloud Storage for Firebase, tetapi gagal menyimpan URL & metadata ke Firestore.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }

      const res = await apiRequest<{ snapshot?: DeltaSnapshotPayload }>('/api/queue/photo', {
        method: 'POST',
        body: {
          photoId,
          assignmentId: params.assignmentId,
          photoType: params.photoType,
          imageDataUrl: uploadRes.downloadUrls.mediumUrl,
          fileSizeBytes: metadataItem.fileSizeBytes,
          caption: params.caption,
          storageProvider: 'FIREBASE_STORAGE',
          storageBucket: uploadRes.storageBucket,
          thumbnailPath: uploadRes.storagePaths.thumbnailPath,
          mediumPath: uploadRes.storagePaths.mediumPath,
          originalPath: uploadRes.storagePaths.originalPath,
          thumbnailUrl: uploadRes.downloadUrls.thumbnailUrl,
          mediumUrl: uploadRes.downloadUrls.mediumUrl,
          originalUrl: uploadRes.downloadUrls.originalUrl,
          checksumSha256: uploadRes.checksumSha256,
          mimeType: uploadRes.mimeType,
          imageWidth: uploadRes.imageWidth,
          imageHeight: uploadRes.imageHeight,
          sourcePlatform,
          verifiedAt,
        },
      });
      if (!res.ok) {
        setState((prev) => ({
          ...prev,
          workPhotos: mergeById(prev.workPhotos, [metadataItem], { prepend: true }),
        }));
      }
      firestoreDirtyRef.current = true;
      showToast('Foto diunggah ke Firebase Storage & metadata disimpan di Firestore.', 'success');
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

  const ownerUnlockQueueTask = useCallback<ReShoesContextValue['ownerUnlockQueueTask']>(
    async (params): Promise<ActionResult> => {
      if (!activeMember || activeMember.role !== 'OWNER') {
        const msg = 'Hanya Owner yang memiliki hak membuka kembali kunci pengerjaan antrean.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
      const res = await apiRequest('/api/queue/owner/unlock', {
        method: 'POST',
        body: params,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal membuka kembali kunci pengerjaan antrean.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Kunci pengerjaan antrean dibuka oleh Owner & siap diklaim.', 'success');
      return { ok: true };
    },
    [activeMember, apiRequest, showToast]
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

  const deleteServiceTemplate = useCallback<ReShoesContextValue['deleteServiceTemplate']>(
    async (templateId) => {
      const res = await apiRequest('/api/templates/delete', {
        method: 'POST',
        body: { templateId },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menghapus template layanan.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Template alur kerja dihapus.', 'info');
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

  const cachedOwnerAnalyticsRef = useRef<OwnerFinancialAnalytics | null>(null);

  const ownerAnalytics = useMemo(() => {
    if (!activeMember || activeMember.role === 'TECHNICIAN') {
      if (!cachedOwnerAnalyticsRef.current) {
        cachedOwnerAnalyticsRef.current = computeFullAnalytics({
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
      return cachedOwnerAnalyticsRef.current;
    }
    const needsFreshOwnerAnalytics =
      currentScreen === 'dashboard' ||
      currentScreen === 'owner_financial_center' ||
      currentScreen === 'owner_marketing' ||
      currentScreen === 'finance' ||
      currentScreen === 'reports' ||
      !cachedOwnerAnalyticsRef.current;

    if (!needsFreshOwnerAnalytics && cachedOwnerAnalyticsRef.current) {
      return cachedOwnerAnalyticsRef.current;
    }

    const computed = computeFullAnalytics({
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
    cachedOwnerAnalyticsRef.current = computed;
    return computed;
  }, [
    activeMember,
    currentScreen,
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
    async (opex) => {
      explicitOperationalClearRef.current = false;
      const res = await apiRequest<{ expense?: OperatingExpense; snapshot?: DeltaSnapshotPayload }>(
        '/api/owner/opex',
        {
          method: 'POST',
          body: opex,
          forceApplySnapshot: true,
        }
      );
      if (!res.ok) {
        const err = res.error || 'Gagal menyimpan biaya operasional (OPEX).';
        showToast(err, 'error');
        return { ok: false, error: err };
      }
      if (res.data?.snapshot) {
        void saveStateToIndexedDbVault({
          state: { ...stateRef.current, ...(res.data.snapshot as Partial<PersistedState>) },
          stateVersion: lastAppliedStateVersionRef.current,
          storageEpoch: lastAppliedStorageEpochRef.current,
          cloudRevision: lastKnownCloudRevisionRef.current,
          allowEmptyOverwrite: false,
        });
      }
      showToast('Biaya operasional (OPEX) disimpan permanen.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const updateOpexStatus = useCallback<ReShoesContextValue['updateOpexStatus']>(
    async (opexId: string, status: OpexStatus) => {
      explicitOperationalClearRef.current = false;
      const res = await apiRequest<{ snapshot?: DeltaSnapshotPayload }>(
        `/api/owner/opex/${encodeURIComponent(opexId)}/status`,
        {
          method: 'PATCH',
          body: { status },
          forceApplySnapshot: true,
        }
      );
      if (!res.ok) {
        const err = res.error || 'Gagal memperbarui status OPEX.';
        showToast(err, 'error');
        return { ok: false, error: err };
      }
      showToast(`Status OPEX diubah ke ${status}.`, 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const deleteOpex = useCallback<ReShoesContextValue['deleteOpex']>(
    async (opexId: string) => {
      const res = await apiRequest<{ deletedId?: string; snapshot?: DeltaSnapshotPayload }>(
        `/api/owner/opex/${encodeURIComponent(opexId)}`,
        {
          method: 'DELETE',
          forceApplySnapshot: true,
          allowEmptyWipe: true,
        }
      );
      if (!res.ok) {
        const err = res.error || 'Gagal menghapus catatan OPEX.';
        showToast(err, 'error');
        return { ok: false, error: err };
      }
      if (res.data?.snapshot) {
        const nextSnap = { ...stateRef.current, ...(res.data.snapshot as Partial<PersistedState>) };
        void saveStateToIndexedDbVault({
          state: nextSnap,
          stateVersion: lastAppliedStateVersionRef.current,
          storageEpoch: lastAppliedStorageEpochRef.current,
          cloudRevision: lastKnownCloudRevisionRef.current,
          allowEmptyOverwrite: !hasDurableMembersOrData(nextSnap),
        });
      }
      showToast('Catatan OPEX dihapus.', 'info');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const saveOwnerTarget = useCallback(
    (patch: Partial<OwnerFinancialTarget>) => {
      explicitOperationalClearRef.current = false;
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
    async (entry) => {
      explicitOperationalClearRef.current = false;
      const res = await apiRequest<{ entry?: OtherFinancialEntry; snapshot?: DeltaSnapshotPayload }>(
        '/api/owner/other-financial',
        {
          method: 'POST',
          body: entry,
          forceApplySnapshot: true,
        }
      );
      if (!res.ok) {
        const err = res.error || 'Gagal menyimpan pos pendapatan/beban non-operasional.';
        showToast(err, 'error');
        return { ok: false, error: err };
      }
      if (res.data?.snapshot) {
        void saveStateToIndexedDbVault({
          state: { ...stateRef.current, ...(res.data.snapshot as Partial<PersistedState>) },
          stateVersion: lastAppliedStateVersionRef.current,
          storageEpoch: lastAppliedStorageEpochRef.current,
          cloudRevision: lastKnownCloudRevisionRef.current,
          allowEmptyOverwrite: false,
        });
      }
      showToast('Pos pendapatan/beban non-operasional dicatat permanen.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast]
  );

  const deleteOtherFinancialEntry = useCallback<ReShoesContextValue['deleteOtherFinancialEntry']>(
    async (entryId: string) => {
      const res = await apiRequest<{ deletedId?: string; snapshot?: DeltaSnapshotPayload }>(
        `/api/owner/other-financial/${encodeURIComponent(entryId)}`,
        {
          method: 'DELETE',
          forceApplySnapshot: true,
          allowEmptyWipe: true,
        }
      );
      if (!res.ok) {
        const err = res.error || 'Gagal menghapus pos non-operasional.';
        showToast(err, 'error');
        return { ok: false, error: err };
      }
      if (res.data?.snapshot) {
        const nextSnap = { ...stateRef.current, ...(res.data.snapshot as Partial<PersistedState>) };
        void saveStateToIndexedDbVault({
          state: nextSnap,
          stateVersion: lastAppliedStateVersionRef.current,
          storageEpoch: lastAppliedStorageEpochRef.current,
          cloudRevision: lastKnownCloudRevisionRef.current,
          allowEmptyOverwrite: !hasDurableMembersOrData(nextSnap),
        });
      }
      showToast('Pos non-operasional dihapus.', 'info');
      return { ok: true };
    },
    [apiRequest, showToast]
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

  const ownerBiCall = useCallback(
    async (path: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body: unknown, successToast?: string): Promise<ActionResult> => {
      if (!isOwner) {
        const msg = 'Akses ditolak: Hanya Owner yang dapat mengakses Business Intelligence Command Center.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
      const res = await apiRequest(path, { method, body });
      if (!res.ok) {
        showToast(res.error || 'Operasi BI gagal diproses.', 'error');
        return { ok: false, error: res.error };
      }
      if (successToast) showToast(successToast, 'success');
      return { ok: true };
    },
    [apiRequest, isOwner, showToast]
  );

  const upsertCashAccount = useCallback<ReShoesContextValue['upsertCashAccount']>(
    (input) => ownerBiCall('/api/owner/bi/cash-accounts', 'POST', input, 'Akun kas berhasil disimpan.'),
    [ownerBiCall]
  );
  const recordCashTransaction = useCallback<ReShoesContextValue['recordCashTransaction']>(
    (input) => ownerBiCall('/api/owner/bi/cash-transactions', 'POST', input, 'Transaksi kas dicatat.'),
    [ownerBiCall]
  );
  const createFinancialBudget = useCallback<ReShoesContextValue['createFinancialBudget']>(
    (input) => ownerBiCall('/api/owner/bi/budgets', 'POST', input, 'Anggaran baru disimpan (Draft).'),
    [ownerBiCall]
  );
  const approveFinancialBudget = useCallback<ReShoesContextValue['approveFinancialBudget']>(
    (budgetId, lock = true) =>
      ownerBiCall(`/api/owner/bi/budgets/${encodeURIComponent(budgetId)}/approve`, 'POST', { lock }, 'Anggaran disetujui.'),
    [ownerBiCall]
  );
  const reviseFinancialBudget = useCallback<ReShoesContextValue['reviseFinancialBudget']>(
    (budgetId, input) =>
      ownerBiCall(`/api/owner/bi/budgets/${encodeURIComponent(budgetId)}/revise`, 'POST', input, 'Revisi resmi anggaran tercatat.'),
    [ownerBiCall]
  );
  const updateTechScoreWeights = useCallback<ReShoesContextValue['updateTechScoreWeights']>(
    (weights) => ownerBiCall('/api/owner/bi/tech-weights', 'PUT', weights, 'Bobot skor performa teknisi diperbarui.'),
    [ownerBiCall]
  );
  const updateCapacityConfig = useCallback<ReShoesContextValue['updateCapacityConfig']>(
    (config) => ownerBiCall('/api/owner/bi/capacity-config', 'PUT', config, 'Konfigurasi kapasitas workshop diperbarui.'),
    [ownerBiCall]
  );
  const upsertBomRecipe = useCallback<ReShoesContextValue['upsertBomRecipe']>(
    (recipe) => ownerBiCall('/api/owner/bi/bom-recipes', 'POST', recipe, 'Resep BOM bahan layanan disimpan.'),
    [ownerBiCall]
  );
  const deleteBomRecipe = useCallback<ReShoesContextValue['deleteBomRecipe']>(
    (recipeId) => ownerBiCall(`/api/owner/bi/bom-recipes/${encodeURIComponent(recipeId)}`, 'DELETE', {}, 'Resep BOM dihapus.'),
    [ownerBiCall]
  );
  const reverseMaterialConsumption = useCallback<ReShoesContextValue['reverseMaterialConsumption']>(
    (consumptionId, reason) =>
      ownerBiCall(`/api/owner/bi/material-consumption/${encodeURIComponent(consumptionId)}/reverse`, 'POST', { reason }, 'Pemakaian bahan dibalikkan & stok dikembalikan.'),
    [ownerBiCall]
  );
  const adjustMaterialConsumptionActual = useCallback<ReShoesContextValue['adjustMaterialConsumptionActual']>(
    (consumptionId, actualQty, notes) =>
      ownerBiCall(`/api/owner/bi/material-consumption/${encodeURIComponent(consumptionId)}/actual`, 'PATCH', { actualQty, notes }, 'Pemakaian aktual BOM & varians stok diperbarui.'),
    [ownerBiCall]
  );
  const upsertSopTemplate = useCallback<ReShoesContextValue['upsertSopTemplate']>(
    (tpl) => ownerBiCall('/api/owner/bi/sop-templates', 'POST', tpl, 'Template SOP checklist disimpan.'),
    [ownerBiCall]
  );
  const recordSopExecution = useCallback<ReShoesContextValue['recordSopExecution']>(
    (input) => ownerBiCall('/api/owner/bi/sop-executions', 'POST', input, 'Eksekusi SOP disimpan.'),
    [ownerBiCall]
  );
  const verifySopExecutionQc = useCallback<ReShoesContextValue['verifySopExecutionQc']>(
    (executionId) => ownerBiCall(`/api/owner/bi/sop-executions/${encodeURIComponent(executionId)}/verify`, 'POST', {}, 'SOP diverifikasi & dikunci.'),
    [ownerBiCall]
  );
  const createDeliveryJob = useCallback<ReShoesContextValue['createDeliveryJob']>(
    (input) => ownerBiCall('/api/owner/bi/deliveries', 'POST', input, 'Jadwal Pickup/Delivery dibuat.'),
    [ownerBiCall]
  );
  const updateDeliveryJobStatus = useCallback<ReShoesContextValue['updateDeliveryJobStatus']>(
    (jobId, input) =>
      ownerBiCall(`/api/owner/bi/deliveries/${encodeURIComponent(jobId)}/status`, 'PATCH', input, 'Status pengantaran diperbarui.'),
    [ownerBiCall]
  );
  const updateLoyaltyConfig = useCallback<ReShoesContextValue['updateLoyaltyConfig']>(
    (cfg) => ownerBiCall('/api/owner/bi/loyalty-config', 'PUT', cfg, 'Aturan Loyalty & Tier diperbarui.'),
    [ownerBiCall]
  );
  const adjustOrRedeemLoyaltyPoints = useCallback<ReShoesContextValue['adjustOrRedeemLoyaltyPoints']>(
    (input) => ownerBiCall('/api/owner/bi/loyalty/points', 'POST', input, 'Poin loyalty member diperbarui.'),
    [ownerBiCall]
  );
  const createCustomerFeedback = useCallback<ReShoesContextValue['createCustomerFeedback']>(
    (input) => ownerBiCall('/api/owner/bi/feedback', 'POST', input, 'Feedback/keluhan pelanggan dicatat.'),
    [ownerBiCall]
  );
  const moderateCustomerFeedback = useCallback<ReShoesContextValue['moderateCustomerFeedback']>(
    (feedbackId, input) =>
      ownerBiCall(`/api/owner/bi/feedback/${encodeURIComponent(feedbackId)}`, 'PATCH', input, 'Status keluhan diperbarui.'),
    [ownerBiCall]
  );
  const createReferralRecord = useCallback<ReShoesContextValue['createReferralRecord']>(
    (input) => ownerBiCall('/api/owner/bi/referrals', 'POST', input, 'Referral pelanggan dicatat.'),
    [ownerBiCall]
  );
  const rewardOrRejectReferral = useCallback<ReShoesContextValue['rewardOrRejectReferral']>(
    (referralId, action, reason) =>
      ownerBiCall(`/api/owner/bi/referrals/${encodeURIComponent(referralId)}/decision`, 'POST', { action, reason }, action === 'REWARD' ? 'Reward referral diberikan.' : 'Referral ditolak.'),
    [ownerBiCall]
  );
  const scanBiAnomalies = useCallback<ReShoesContextValue['scanBiAnomalies']>(
    () => ownerBiCall('/api/owner/bi/anomalies/scan', 'POST', {}, 'Pemindaian anomali keuangan selesai.'),
    [ownerBiCall]
  );
  const updateAnomalyStatus = useCallback<ReShoesContextValue['updateAnomalyStatus']>(
    (anomalyId, input) =>
      ownerBiCall(`/api/owner/bi/anomalies/${encodeURIComponent(anomalyId)}`, 'PATCH', input, 'Status anomali diperbarui.'),
    [ownerBiCall]
  );

  const runOwnerCopilot = useCallback<ReShoesContextValue['runOwnerCopilot']>(
    async (params) => {
      if (!isOwner) {
        return { ok: false, error: 'Khusus Owner.' };
      }
      const res = await apiRequest<{
        answer: string;
        modelUsed: string;
        groundedMetrics: Record<string, unknown>;
      }>('/api/owner/bi/copilot', {
        method: 'POST',
        body: params,
        timeoutMs: 45_000,
      });
      if (!res.ok || !res.data) {
        return { ok: false, error: res.error || 'Gagal menjalankan Copilot.' };
      }
      return {
        ok: true,
        answer: res.data.answer,
        modelUsed: res.data.modelUsed,
        groundedMetrics: res.data.groundedMetrics,
      };
    },
    [apiRequest, isOwner]
  );

  const runAiShoeAssessment = useCallback<ReShoesContextValue['runAiShoeAssessment']>(
    async (params) => {
      if (!isOwner) {
        return { ok: false, error: 'Khusus Owner.' };
      }
      const res = await apiRequest<{ assessment: AiShoeAssessment }>('/api/owner/bi/shoe-assessment', {
        method: 'POST',
        body: params,
        timeoutMs: 60_000,
      });
      if (!res.ok || !res.data) {
        showToast(res.error || 'Analisa AI kondisi sepatu gagal.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Draf analisa AI sepatu selesai — wajib verifikasi manual sebelum disetujui.', 'info');
      return { ok: true, assessment: res.data.assessment };
    },
    [apiRequest, isOwner, showToast]
  );

  const approveAiShoeAssessment = useCallback<ReShoesContextValue['approveAiShoeAssessment']>(
    (assessmentId, input) =>
      ownerBiCall(`/api/owner/bi/shoe-assessment/${encodeURIComponent(assessmentId)}/approve`, 'PATCH', input, 'Verifikasi & approval harga AI Assessment disimpan.'),
    [ownerBiCall]
  );

  const fetchMarketingOverview = useCallback<ReShoesContextValue['fetchMarketingOverview']>(
    async (periodFilter = 'THIS_MONTH') => {
      if (!isOwner) return { ok: false, error: 'Akses Marketing AI khusus untuk Owner.' };
      const res = await apiRequest<MarketingOverviewPayload>(
        `/api/owner/marketing/overview?periodFilter=${encodeURIComponent(periodFilter)}`,
        { method: 'GET' }
      );
      if (!res.ok || !res.data) {
        return { ok: false, error: res.error || 'Gagal memuat Marketing Intelligence.' };
      }
      return { ok: true, data: res.data };
    },
    [apiRequest, isOwner]
  );

  const runMarketingResearch = useCallback<ReShoesContextValue['runMarketingResearch']>(
    async (params) => {
      if (!isOwner) return { ok: false, error: 'Akses Marketing AI khusus untuk Owner.' };
      const res = await apiRequest<{
        report: MarketingReport;
        snapshot: DeltaSnapshotPayload;
        deduplicated: boolean;
        existingReportId?: string;
        triggers: MarketingTriggerSignalItem[];
        webStatus: MarketingWebStatusInfo;
      }>('/api/owner/marketing/research/run', {
        method: 'POST',
        body: params,
        timeoutMs: 90_000,
      });
      if (!res.ok || !res.data) {
        showToast(res.error || 'Gagal menjalankan riset Marketing AI.', 'error');
        return { ok: false, error: res.error };
      }
      if (res.data.snapshot) applyServerSnapshot(res.data.snapshot);
      showToast(
        res.data.deduplicated
          ? 'Permintaan riset duplikat digabung dengan laporan terbaru (<2 menit).'
          : 'Riset Marketing AI selesai & laporan siap ditinjau Owner.',
        res.data.deduplicated ? 'info' : 'success'
      );
      return {
        ok: true,
        report: res.data.report,
        deduplicated: res.data.deduplicated,
        existingReportId: res.data.existingReportId,
        triggers: res.data.triggers,
        webStatus: res.data.webStatus,
      };
    },
    [apiRequest, applyServerSnapshot, isOwner, showToast]
  );

  const fetchMarketingEconomicAnalyses = useCallback<ReShoesContextValue['fetchMarketingEconomicAnalyses']>(
    async () => {
      if (!isOwner) return { ok: false, error: 'Akses riset ekonomi khusus untuk Owner.' };
      const res = await apiRequest<{ reports: MarketingEconomicFrameworkReport[] }>(
        '/api/owner/marketing/economic-framework/latest',
        { method: 'GET' }
      );
      if (!res.ok || !res.data) {
        return { ok: false, error: res.error || 'Gagal memuat laporan riset ekonomi & 7P.' };
      }
      return { ok: true, reports: res.data.reports };
    },
    [apiRequest, isOwner]
  );

  const runMarketingEconomicFrameworkResearch = useCallback<
    ReShoesContextValue['runMarketingEconomicFrameworkResearch']
  >(
    async (params) => {
      if (!isOwner) return { ok: false, error: 'Akses riset ekonomi khusus untuk Owner.' };
      const res = await apiRequest<{
        report: MarketingEconomicFrameworkReport;
        snapshot: DeltaSnapshotPayload;
      }>('/api/owner/marketing/economic-framework/run', {
        method: 'POST',
        body: params,
        timeoutMs: 120_000,
      });
      if (!res.ok || !res.data) {
        showToast(res.error || 'Gagal menjalankan riset ekonomi & framework 7P.', 'error');
        return { ok: false, error: res.error };
      }
      if (res.data.snapshot) applyServerSnapshot(res.data.snapshot);
      showToast('Riset Ekonomi, Strategic Insight & Framework 7P selesai disusun AI.', 'success');
      return { ok: true, report: res.data.report };
    },
    [apiRequest, applyServerSnapshot, isOwner, showToast]
  );

  const generateMarketingAiVisual = useCallback<ReShoesContextValue['generateMarketingAiVisual']>(
    async (params) => {
      if (!isOwner) return { ok: false, error: 'Akses generator visual AI khusus untuk Owner.' };
      const res = await apiRequest<{
        visual: AiGeneratedCustomVisual;
        snapshot: DeltaSnapshotPayload;
      }>('/api/owner/marketing/economic-framework/generate-visual', {
        method: 'POST',
        body: params,
        timeoutMs: 90_000,
      });
      if (!res.ok || !res.data) {
        showToast(res.error || 'Gagal membuat visualisasi infografis AI.', 'error');
        return { ok: false, error: res.error };
      }
      if (res.data.snapshot) applyServerSnapshot(res.data.snapshot);
      showToast('Visualisasi infografis & grafik bisnis AI berhasil dibuat.', 'success');
      return { ok: true, visual: res.data.visual };
    },
    [apiRequest, applyServerSnapshot, isOwner, showToast]
  );

  const scanMarketingTriggers = useCallback<ReShoesContextValue['scanMarketingTriggers']>(
    async (periodFilter = 'THIS_MONTH') => {
      if (!isOwner) return { ok: false, error: 'Khusus Owner.' };
      const res = await apiRequest<{ triggers: MarketingTriggerSignalItem[]; snapshot: DeltaSnapshotPayload }>(
        '/api/owner/marketing/triggers/scan',
        { method: 'POST', body: { periodFilter } }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Gagal memindai sinyal marketing.', 'error');
        return { ok: false, error: res.error };
      }
      if (res.data.snapshot) applyServerSnapshot(res.data.snapshot);
      showToast(`Pemindaian selesai: ${res.data.triggers.length} sinyal ditemukan.`, 'info');
      return { ok: true, triggers: res.data.triggers };
    },
    [apiRequest, applyServerSnapshot, isOwner, showToast]
  );

  const verifyMarketingSourceUrl = useCallback<ReShoesContextValue['verifyMarketingSourceUrl']>(
    async (params) => {
      if (!isOwner) return { ok: false, error: 'Khusus Owner.' };
      const res = await apiRequest<{
        openResult: NonNullable<Awaited<ReturnType<ReShoesContextValue['verifyMarketingSourceUrl']>>['openResult']>;
        snapshot: DeltaSnapshotPayload;
      }>('/api/owner/marketing/sources/verify', {
        method: 'POST',
        body: params,
        timeoutMs: 25_000,
      });
      if (!res.ok || !res.data) {
        showToast(res.error || 'Gagal memverifikasi URL sumber.', 'error');
        return { ok: false, error: res.error };
      }
      if (res.data.snapshot) applyServerSnapshot(res.data.snapshot);
      showToast(
        res.data.openResult.ok ? 'URL publik berhasil diverifikasi.' : res.data.openResult.errorMessage || 'URL diblokir/gagal.',
        res.data.openResult.ok ? 'success' : 'warning'
      );
      return { ok: true, openResult: res.data.openResult };
    },
    [apiRequest, applyServerSnapshot, isOwner, showToast]
  );

  const decideMarketingRecommendation = useCallback<ReShoesContextValue['decideMarketingRecommendation']>(
    (recId, input) =>
      ownerBiCall(`/api/owner/marketing/recommendations/${encodeURIComponent(recId)}`, 'PATCH', input, 'Status rekomendasi diperbarui.'),
    [ownerBiCall]
  );

  const upsertMarketingCampaign = useCallback<ReShoesContextValue['upsertMarketingCampaign']>(
    (input) =>
      ownerBiCall(
        input.id ? `/api/owner/marketing/campaigns/${encodeURIComponent(input.id)}` : '/api/owner/marketing/campaigns',
        input.id ? 'PATCH' : 'POST',
        input,
        'Draf / persetujuan campaign disimpan.'
      ),
    [ownerBiCall]
  );

  const upsertMarketingExperiment = useCallback<ReShoesContextValue['upsertMarketingExperiment']>(
    (input) =>
      ownerBiCall(
        input.id ? `/api/owner/marketing/experiments/${encodeURIComponent(input.id)}` : '/api/owner/marketing/experiments',
        input.id ? 'PATCH' : 'POST',
        input,
        'Eksperimen marketing disimpan.'
      ),
    [ownerBiCall]
  );

  const updateMarketingSettings = useCallback<ReShoesContextValue['updateMarketingSettings']>(
    (patch) => ownerBiCall('/api/owner/marketing/settings', 'PUT', patch, 'Pengaturan Marketing Agent disimpan.'),
    [ownerBiCall]
  );

  const saveSopDocument = useCallback<ReShoesContextValue['saveSopDocument']>(
    async (input) => {
      const res = await apiRequest<{
        document: SopLibraryDocument;
        snapshot: DeltaSnapshotPayload;
      }>('/api/sop-documents', {
        method: 'POST',
        body: input,
      });
      if (!res.ok || !res.data) {
        showToast(res.error || 'Gagal menyimpan dokumen SOP.', 'error');
        return { ok: false, error: res.error };
      }
      if (res.data.snapshot) applyServerSnapshot(res.data.snapshot);
      setTimeout(() => void syncNowToFirestoreRef.current?.(false), 150);
      showToast(
        input.id ? 'Dokumen SOP berhasil diperbarui.' : 'Dokumen SOP baru berhasil ditambahkan.',
        'success'
      );
      return { ok: true, document: res.data.document };
    },
    [apiRequest, applyServerSnapshot, showToast]
  );

  const deleteSopDocument = useCallback<ReShoesContextValue['deleteSopDocument']>(
    async (docId) => {
      const res = await apiRequest<{
        deletedId: string;
        snapshot: DeltaSnapshotPayload;
      }>(`/api/sop-documents/${encodeURIComponent(docId)}`, {
        method: 'DELETE',
      });
      if (!res.ok || !res.data) {
        showToast(res.error || 'Gagal menghapus dokumen SOP.', 'error');
        return { ok: false, error: res.error };
      }
      if (res.data.snapshot) applyServerSnapshot(res.data.snapshot);
      void deleteSopDocFromFirestore(docId).catch(() => {});
      setTimeout(() => void syncNowToFirestoreRef.current?.(false), 150);
      showToast('Dokumen SOP berhasil dihapus.', 'success');
      return { ok: true };
    },
    [apiRequest, applyServerSnapshot, showToast]
  );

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

  const exportDatabaseBackup = useCallback<ReShoesContextValue['exportDatabaseBackup']>(
    async (options) => {
      const params = new URLSearchParams();
      if (typeof options?.includePhotos === 'boolean') {
        params.set('includePhotos', options.includePhotos ? 'true' : 'false');
      }
      if (options?.photoResolutionMode) {
        params.set('photoMode', options.photoResolutionMode);
      }
      if (options?.forceAll) {
        params.set('forceAll', 'true');
      }
      const query = params.toString();
      const res = await apiRequest<unknown>(query ? `/api/backup/export?${query}` : '/api/backup/export', {
        method: 'GET',
        timeoutMs: 120_000,
      });
      if (!res.ok || !res.data) {
        showToast(res.error || 'Gagal mengekspor backup database.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(
        options?.forceAll
          ? 'Backup lengkap (semua data, foto & settingan) siap diunduh.'
          : options?.includePhotos === false
            ? 'Backup data (tanpa foto) siap diunduh.'
            : 'Backup penuh database beserta seluruh foto siap diunduh.',
        'success'
      );
      return { ok: true, backup: res.data };
    },
    [apiRequest, showToast]
  );

  const fetchOwnerPinRecordsIfChanged = useCallback(async (): Promise<PinRecordEntry[] | undefined> => {
    const currentMember = stateRef.current.members.find((m) => m.id === stateRef.current.activeMemberId && m.active);
    if (!currentMember || !authTokenRef.current) {
      return undefined;
    }
    const pinSig = stateRef.current.members
      .map((m) => `${m.id}:${m.hasPin ? '1' : '0'}:${m.pinUpdatedAt ?? 0}`)
      .join('|');
    if (cachedPinRecordsRef.current?.pinSig === pinSig) {
      return cachedPinRecordsRef.current.records;
    }
    try {
      const res = await fetch(buildApiUrl('/api/backup/export?includePhotos=false'), {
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
    try {
      let hasLocalSsotStatus = false;
      const quotaPaused = isFirestoreQuotaPaused();
      const vault = await loadStateFromIndexedDbVault();
      if (vault && vault.ordersCount > 0) {
        hasLocalSsotStatus = true;
        setFirestoreSyncStatus((prev) => ({
          ...prev,
          status: 'synced',
          lastSyncedAt: vault.savedAt || prev.lastSyncedAt,
          cloudOrdersCount: Math.max(prev.cloudOrdersCount, vault.ordersCount),
          cloudShoesCount: Math.max(prev.cloudShoesCount, vault.shoesCount),
          cloudRevision: Math.max(prev.cloudRevision, vault.cloudRevision, vault.stateVersion),
          error: null,
          quotaUrl: quotaPaused ? FIRESTORE_QUOTA_UPGRADE_URL : null,
        }));
      }

      const token = authTokenRef.current;
      if (token) {
        const res = await fetch(buildApiUrl('/api/ssot/status'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const json = (await res.json()) as {
            status?: {
              lastSyncedAt: number | null;
              ordersCount: number;
              shoesCount: number;
              cloudRevision: number;
              stateVersion: number;
              error: string | null;
            };
          };
          const st = json.status;
          if (st) {
            hasLocalSsotStatus = true;
            setFirestoreSyncStatus((prev) => ({
              ...prev,
              status: 'synced',
              lastSyncedAt: st.lastSyncedAt ?? prev.lastSyncedAt ?? Date.now(),
              cloudOrdersCount: Math.max(prev.cloudOrdersCount, st.ordersCount),
              cloudShoesCount: Math.max(prev.cloudShoesCount, st.shoesCount),
              cloudRevision: Math.max(prev.cloudRevision, st.cloudRevision || 0, st.stateVersion || 0),
              error: null,
              quotaUrl: isFirestoreQuotaPaused() ? FIRESTORE_QUOTA_UPGRADE_URL : null,
            }));
          }
        }
      }

      // Only query Firestore meta when local SSOT has no status yet AND Firestore free-tier quota is not paused
      if (!hasLocalSsotStatus && firebaseAuth.currentUser?.emailVerified && !isFirestoreQuotaPaused()) {
        try {
          const meta = await fetchWorkshopCloudMeta();
          if (meta.exists) {
            setFirestoreSyncStatus((prev) => ({
              ...prev,
              status: 'synced',
              lastSyncedAt: meta.updatedAtMillis ?? prev.lastSyncedAt,
              cloudOrdersCount: Math.max(prev.cloudOrdersCount, meta.ordersCount),
              cloudShoesCount: Math.max(prev.cloudShoesCount, meta.shoesCount),
              cloudRevision: Math.max(prev.cloudRevision, meta.cloudRevision),
              error: null,
              quotaUrl: null,
            }));
          }
        } catch (metaErr) {
          if (isFirestoreQuotaError(metaErr)) {
            setFirestoreSyncStatus((prev) => ({
              ...prev,
              quotaUrl: FIRESTORE_QUOTA_UPGRADE_URL,
            }));
          }
        }
      }

      if (hasActiveGoogleWorkspaceToken()) {
        const driveDb = await fetchLiveDatabaseFromGoogleDrive({ interactive: false });
        if (driveDb.summary.found) {
          setFirestoreSyncStatus((prev) => ({
            ...prev,
            status: 'synced',
            lastSyncedAt: driveDb.summary.modifiedTime
              ? new Date(driveDb.summary.modifiedTime).getTime()
              : prev.lastSyncedAt,
            cloudOrdersCount: Math.max(prev.cloudOrdersCount, driveDb.summary.ordersCount),
            cloudShoesCount: Math.max(prev.cloudShoesCount, driveDb.summary.shoesCount),
            cloudRevision: Math.max(prev.cloudRevision, driveDb.summary.cloudRevision),
            error: null,
            quotaUrl: isFirestoreQuotaPaused() ? FIRESTORE_QUOTA_UPGRADE_URL : null,
          }));
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membaca status Single Source of Truth (SSOT).';
      setFirestoreSyncStatus((prev) => ({
        ...prev,
        status: 'error',
        error: msg,
        quotaUrl: isFirestoreQuotaError(err) || isFirestoreQuotaPaused() ? FIRESTORE_QUOTA_UPGRADE_URL : null,
      }));
    }
  }, [buildApiUrl]);

  const syncNowToFirestore = useCallback(
    async (forceFull = false, options?: { bypassCooldown?: boolean }): Promise<ActionResult> => {
      if (cloudSyncInFlightRef.current) {
        pendingCloudResyncRef.current = true;
        return { ok: false, error: 'Sinkronisasi Single Source of Truth (SSOT) sedang berjalan.' };
      }

      const [vault, staged] = await Promise.all([
        loadStateFromIndexedDbVault(),
        loadDriveStagingRecord(),
      ]);
      const clientMemoryHasDurable =
        stateRef.current.orders.length > 0 || hasDurableMembersOrData(stateRef.current);

      // ANTI-EMPTY-OVERWRITE GUARD: Never overwrite populated backups (orders OR custom user data) with an empty cold-boot state
      if (!clientMemoryHasDurable && !explicitOperationalClearRef.current) {
        const localPopulated = selectFreshestNonEmptyBackupCandidate([
          {
            source: 'INDEXEDDB_VAULT',
            payload: vault as unknown as Record<string, unknown> | null,
          },
          {
            source: 'INDEXEDDB_STAGING',
            payload: staged?.payload as unknown as Record<string, unknown> | null,
          },
        ]);
        if (localPopulated) {
          const currentMember = stateRef.current.members.find((m) => m.id === stateRef.current.activeMemberId && m.active);
          if (currentMember && runBootCloudRecoveryRef.current) {
            cloudRestoreAttemptedKeyRef.current = null;
            void runBootCloudRecoveryRef.current(currentMember, true, 'FULL_REQUIRED');
          }
          return { ok: true };
        }
      }

      cloudSyncInFlightRef.current = true;
      const syncStartEpoch = firestoreMutationEpochRef.current;
      setFirestoreSyncStatus((prev) => ({ ...prev, status: 'syncing', error: null, quotaUrl: null }));
      try {
        const pinRecords = await fetchOwnerPinRecordsIfChanged();
        let ordersCount = stateRef.current.orders.length;
        let shoesCount = stateRef.current.shoes.length;
        let nextRevision = Math.max(lastKnownCloudRevisionRef.current, lastAppliedStateVersionRef.current, 1);

        // Tier 1: Save immediately to Browser IndexedDB Durable Vault only when state has durable data (or explicit clear)
        if (clientMemoryHasDurable || (pinRecords?.length ?? 0) > 0 || explicitOperationalClearRef.current) {
          await saveStateToIndexedDbVault({
            state: stateRef.current,
            stateVersion: lastAppliedStateVersionRef.current || 1,
            storageEpoch: lastAppliedStorageEpochRef.current || 'local_epoch',
            cloudRevision: nextRevision,
            pinRecords,
            allowEmptyOverwrite: explicitOperationalClearRef.current,
          });
        }

        // Tier 2: Sync to Backend SQLite WAL + Local SSOT Mirror + Cloudflare Edge + Supabase
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authTokenRef.current) {
          headers.Authorization = `Bearer ${authTokenRef.current}`;
        }
        const ssotRes = await fetch(buildApiUrl('/api/ssot/sync-now'), {
          method: 'POST',
          headers,
          body: JSON.stringify({ reason: forceFull ? 'manual_sync' : 'auto_1min_live_backup' }),
        });

        let serverPayload: SsotBackupPayloadShape | null = null;
        if (ssotRes.ok) {
          const ssotJson = (await ssotRes.json()) as {
            ok?: boolean;
            status?: {
              ordersCount: number;
              shoesCount: number;
              cloudRevision: number;
              stateVersion: number;
              lastSyncedAt: number | null;
            };
            payload?: SsotBackupPayloadShape | null;
          };
          if (ssotJson.payload) {
            serverPayload = ssotJson.payload;
          }
          if (ssotJson.status) {
            ordersCount = Math.max(ordersCount, ssotJson.status.ordersCount);
            shoesCount = Math.max(shoesCount, ssotJson.status.shoesCount);
            nextRevision = Math.max(
              nextRevision,
              ssotJson.status.cloudRevision || 0,
              ssotJson.status.stateVersion || 0
            );
          }
        }

        const clientMemoryPayload: SsotBackupPayloadShape = {
          backupFormat: 'RESHOES_FULL_DB_V2',
          version: 2,
          exportedAt: Date.now(),
          workshopName: stateRef.current.settings.shopName || 'ReShoes Banjarbaru',
          stateVersion: lastAppliedStateVersionRef.current || 1,
          cloudRevision: nextRevision,
          snapshot: { ...(stateRef.current as unknown as Record<string, unknown>) },
          pinRecords: pinRecords ?? [],
        };

        // Pick the strictly newest non-empty database across Client Memory, IndexedDB Vault, Staging, and Server SSOT
        const freshestNonEmpty = selectFreshestNonEmptyBackupCandidate([
          {
            source: 'CLIENT_MEMORY',
            payload: clientMemoryPayload as unknown as Record<string, unknown>,
            savedAtFallback: Date.now(),
          },
          {
            source: 'INDEXEDDB_VAULT',
            payload: vault as unknown as Record<string, unknown> | null,
          },
          {
            source: 'INDEXEDDB_STAGING',
            payload: staged?.payload as unknown as Record<string, unknown> | null,
          },
          {
            source: 'SERVER_SSOT',
            payload: serverPayload as unknown as Record<string, unknown> | null,
          },
        ]);

        // If every single source is completely empty and no explicit clear occurred, NEVER execute an empty auto-backup
        if (!freshestNonEmpty && !explicitOperationalClearRef.current) {
          if (firestoreMutationEpochRef.current === syncStartEpoch) {
            firestoreDirtyRef.current = false;
          }
          setFirestoreSyncStatus((prev) => ({
            ...prev,
            status: 'synced',
            error: null,
            quotaUrl: isFirestoreQuotaPaused() ? FIRESTORE_QUOTA_UPGRADE_URL : null,
          }));
          return { ok: true };
        }

        const payloadForDrive: SsotBackupPayloadShape = freshestNonEmpty
          ? {
              ...(freshestNonEmpty.payload as SsotBackupPayloadShape),
              exportedAt: Date.now(),
              pinRecords:
                pinRecords && pinRecords.length > 0
                  ? pinRecords
                  : ((freshestNonEmpty.payload as SsotBackupPayloadShape).pinRecords ?? []),
            }
          : clientMemoryPayload;

        const stateForBackup = (
          freshestNonEmpty?.payload &&
          typeof (freshestNonEmpty.payload as SsotBackupPayloadShape).snapshot === 'object'
            ? (freshestNonEmpty.payload as SsotBackupPayloadShape).snapshot
            : stateRef.current
        ) as PersistedState;

        if (freshestNonEmpty) {
          ordersCount = Math.max(ordersCount, freshestNonEmpty.freshness.ordersCount);
          shoesCount = Math.max(shoesCount, freshestNonEmpty.freshness.shoesCount);
        }

        // Tier 3: Zero-Popup Multi-Device Cloud Sharded Backup (throttled & quota-safe)
        let firestoreQuotaLimited = isFirestoreQuotaPaused();
        const currentFirebaseUser = firebaseAuth.currentUser;
        const shouldPushFirestoreNow =
          Boolean(currentFirebaseUser?.emailVerified) &&
          (typeof navigator === 'undefined' || navigator.onLine) &&
          (hasDurableSnapshotData(
            stateForBackup as unknown as Record<string, unknown>,
            pinRecords?.length ?? 0
          ) ||
            explicitOperationalClearRef.current) &&
          (forceFull ||
            Boolean(options?.bypassCooldown && !firestoreQuotaLimited) ||
            (!firestoreQuotaLimited && Date.now() - lastFirestoreCloudPushAtRef.current >= 8_000));
        if (shouldPushFirestoreNow && currentFirebaseUser) {
          try {
            const currentMember = stateRef.current.members.find((m) => m.id === stateRef.current.activeMemberId && m.active);
            const cloudRes = await syncWorkshopStateToFirestore({
              state: stateForBackup,
              actorName:
                currentMember?.displayName ||
                currentFirebaseUser.displayName ||
                currentFirebaseUser.email ||
                'Workshop User',
              pinRecords,
              forceFull,
              allowEmpty: explicitOperationalClearRef.current,
            });
            if (cloudRes.synced) {
              lastFirestoreCloudPushAtRef.current = Date.now();
              firestoreQuotaLimited = false;
              if (cloudRes.cloudRevision > nextRevision) {
                nextRevision = cloudRes.cloudRevision;
              }
            } else if (cloudRes.reason === 'QUOTA_EXCEEDED') {
              firestoreQuotaLimited = true;
            }
          } catch (cloudErr) {
            if (isFirestoreQuotaError(cloudErr) || isFirestoreQuotaPaused()) {
              firestoreQuotaLimited = true;
            }
            // Silent background tier; local SQLite WAL, IndexedDB Vault & Google Drive SSOT remain active
          }
        }

        // Tier 4: Google Drive Live Database (reshoes-ssot-live-database.json) live auto-backup (zero-popup)
        if (
          hasActiveGoogleWorkspaceToken() &&
          (autoPushDriveEnabledRef.current || forceFull) &&
          (Boolean(freshestNonEmpty) || explicitOperationalClearRef.current)
        ) {
          if (drivePushInFlightRef.current) {
            await drivePushInFlightRef.current.catch(() => undefined);
          } else {
            try {
              const prePushStaging = await loadDriveStagingRecord();
              const driveResult = await syncLiveDatabaseToGoogleDrive(payloadForDrive, {
                interactive: false,
                allowEmptyOverwrite: explicitOperationalClearRef.current,
              });
              driveAutoPushBackoffMsRef.current = 10_000;
              driveAutoPushNextRetryAtRef.current = 0;
              const updatedStaging = await markDriveStagingPushed({
                expectedStagedRevision: prePushStaging?.stagedRevision ?? 0,
                fileId: driveResult.fileId,
                name: driveResult.name,
                webViewLink: driveResult.webViewLink,
                syncedAt: driveResult.syncedAt,
                markSynced: true,
              });
              if (updatedStaging) {
                applyStagingRecordToSummary(updatedStaging);
              }
            } catch (driveErr) {
              const driveMsg = driveErr instanceof Error ? driveErr.message : 'Gagal mengirim ke Google Drive.';
              if (driveMsg !== 'EMPTY_DATABASE_BACKUP_BLOCKED' && driveMsg !== 'DRIVE_HAS_NEWER_DATABASE' && driveMsg !== 'STALE_DATABASE_BACKUP_BLOCKED') {
                const errored = await markDriveStagingError(driveMsg);
                if (errored) applyStagingRecordToSummary(errored);
              }
            }
          }
        }

        explicitOperationalClearRef.current = false;
        if (firestoreMutationEpochRef.current === syncStartEpoch) {
          firestoreDirtyRef.current = false;
        } else {
          pendingCloudResyncRef.current = true;
        }
        cloudRetryBackoffMsRef.current = 15_000;
        nextCloudRetryAtRef.current = 0;
        if (nextRevision > lastKnownCloudRevisionRef.current) {
          lastKnownCloudRevisionRef.current = nextRevision;
        }
        setFirestoreSyncStatus({
          status: 'synced',
          lastSyncedAt: Date.now(),
          cloudOrdersCount: ordersCount,
          cloudShoesCount: shoesCount,
          cloudRevision: nextRevision,
          error: null,
          quotaUrl: firestoreQuotaLimited ? FIRESTORE_QUOTA_UPGRADE_URL : null,
          skippedPhotosCount: 0,
        });
        return { ok: true };
      } catch (err) {
        const rawMsg =
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan ke Single Source of Truth (Google Drive Live / Server SSOT).';
        nextCloudRetryAtRef.current = Date.now() + cloudRetryBackoffMsRef.current;
        cloudRetryBackoffMsRef.current = Math.min(120_000, cloudRetryBackoffMsRef.current * 2);
        setFirestoreSyncStatus((prev) => ({
          ...prev,
          status: /offline|unavailable|network/i.test(rawMsg) ? 'offline' : 'error',
          error: rawMsg,
          quotaUrl: null,
        }));
        return { ok: false, error: rawMsg };
      } finally {
        cloudSyncInFlightRef.current = false;
        if (pendingCloudResyncRef.current && firestoreDirtyRef.current) {
          pendingCloudResyncRef.current = false;
          setTimeout(() => {
            if (firestoreDirtyRef.current && !autoRestoreRunningRef.current) {
              void syncNowToFirestore(false, { bypassCooldown: true });
            }
          }, 750);
        }
      }
    },
    [applyStagingRecordToSummary, buildApiUrl, fetchOwnerPinRecordsIfChanged]
  );

  useEffect(() => {
    syncNowToFirestoreRef.current = syncNowToFirestore;
  }, [syncNowToFirestore]);

  const restoreDatabaseBackup = useCallback<ReShoesContextValue['restoreDatabaseBackup']>(
    async (payload) => {
      const plan = splitBackupPayloadIntoHttpChunks(payload);
      const res = await apiRequest<{
        token?: string;
        member?: WorkshopMember;
        isOwnerSession?: boolean;
        ownerMemberId?: string | null;
        needsCloudRestore?: boolean;
        cloudRestoreMode?: CloudRestoreMode;
      }>('/api/backup/restore', {
        method: 'POST',
        body: plan.basePayload,
        timeoutMs: 120_000,
        forceApplySnapshot: plan.appendSlices.length === 0,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memulihkan backup database.', 'error');
        return { ok: false, error: res.error };
      }
      if (res.data?.token) {
        authTokenRef.current = res.data.token;
        setAuthToken(res.data.token);
      }
      for (let i = 0; i < plan.appendSlices.length; i++) {
        const isLastSlice = i === plan.appendSlices.length - 1;
        const sliceRes = await apiRequest<{
          ok?: boolean;
          needsCloudRestore?: boolean;
          cloudRestoreMode?: CloudRestoreMode;
        }>('/api/backup/restore-append', {
          method: 'POST',
          body: plan.appendSlices[i],
          timeoutMs: 120_000,
          forceApplySnapshot: isLastSlice,
        });
        if (!sliceRes.ok) {
          showToast(
            sliceRes.error || `Gagal memulihkan bagian backup ke-${i + 2}/${plan.appendSlices.length + 1}.`,
            'error'
          );
          return { ok: false, error: sliceRes.error };
        }
      }
      updateCloudRestoreState(
        Boolean(res.data?.needsCloudRestore),
        res.data?.cloudRestoreMode ?? 'NONE'
      );
      setCloudPreview(null);
      cachedPinRecordsRef.current = null;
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
      if (
        !autoRestoreRunningRef.current &&
        !suppressNextFirestorePushAfterCloudPullRef.current &&
        (stateRef.current.settings.autoSyncFirestore ?? true)
      ) {
        setTimeout(() => void syncNowToFirestore(false), 300);
      }
      suppressNextFirestorePushAfterCloudPullRef.current = false;
      showToast('Database berhasil dipulihkan dari file backup.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast, syncNowToFirestore, updateCloudRestoreState]
  );

  const restoreFromFirestoreCloud = useCallback(async (): Promise<ActionResult> => {
    const currentMember = stateRef.current.members.find((m) => m.id === stateRef.current.activeMemberId && m.active);
    if (!currentMember) {
      const msg = 'Sesi anggota workshop aktif diperlukan untuk memulihkan database dari Single Source of Truth.';
      showToast(msg, 'error');
      return { ok: false, error: msg };
    }
    autoRestoreRunningRef.current = true;
    setFirestoreSyncStatus((prev) => ({ ...prev, status: 'syncing', error: null, quotaUrl: null }));
    try {
      let payload: SsotBackupPayloadShape | null = null;

      // 1. Check Google Drive Live Database (zero-popup when Drive is connected)
      if (hasActiveGoogleWorkspaceToken()) {
        try {
          const driveRes = await fetchLiveDatabaseFromGoogleDrive({ interactive: false });
          if (driveRes.summary.found && driveRes.payload && typeof driveRes.payload === 'object') {
            payload = driveRes.payload as SsotBackupPayloadShape;
          }
        } catch {
          // Fallback to Cloud Sharded Store / IndexedDB Vault / Server SSOT Mirror
        }
      }

      // 2. Check Zero-Popup Cloud Sharded Store (includes custom user emails & invites even at 0 orders)
      if (!payload && firebaseAuth.currentUser?.emailVerified) {
        try {
          const cloudPayload = await loadBackupPayloadFromFirestore();
          if (
            cloudPayload &&
            ((Array.isArray(cloudPayload.snapshot?.orders) && cloudPayload.snapshot.orders.length > 0) ||
              hasDurableMembersOrData(cloudPayload.snapshot))
          ) {
            payload = cloudPayload as unknown as SsotBackupPayloadShape;
          }
        } catch {
          // Fallback to IndexedDB Vault / Server SSOT Mirror
        }
      }

      // 3. Check Browser IndexedDB Durable Vault (orders OR custom user emails)
      if (!payload) {
        const vault = await loadStateFromIndexedDbVault();
        if (vault && (vault.ordersCount > 0 || hasDurableMembersOrData(vault.snapshot))) {
          payload = vault as unknown as SsotBackupPayloadShape;
        }
      }

      // 4. Check Remote Edge / Server SSOT Mirror
      if (!payload) {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authTokenRef.current) {
          headers.Authorization = `Bearer ${authTokenRef.current}`;
        }
        const remoteRes = await fetch(buildApiUrl('/api/ssot/pull-remote'), {
          method: 'POST',
          headers,
        });
        if (remoteRes.ok) {
          const remoteJson = (await remoteRes.json()) as { payload?: SsotBackupPayloadShape };
          if (remoteJson.payload) {
            payload = remoteJson.payload;
          }
        }
      }

      if (!payload) {
        const notFoundMsg = 'Belum ada cadangan data yang ditemukan di Google Drive, Cloud SSOT, maupun Vault lokal.';
        setFirestoreSyncStatus((prev) => ({ ...prev, status: 'error', error: notFoundMsg }));
        showToast(notFoundMsg, 'warning');
        return { ok: false, error: notFoundMsg };
      }

      suppressNextDriveStagingRef.current = true;
      const res = await restoreDatabaseBackup(payload as Parameters<ReShoesContextValue['restoreDatabaseBackup']>[0]);
      if (!res.ok) {
        setFirestoreSyncStatus((prev) => ({ ...prev, status: 'error', error: res.error || 'Gagal memulihkan backup SSOT.' }));
        return res;
      }
      const snap = payload.snapshot || {};
      const ordersCount = Array.isArray(snap.orders) ? snap.orders.length : stateRef.current.orders.length;
      const shoesCount = Array.isArray(snap.shoes) ? snap.shoes.length : stateRef.current.shoes.length;
      setFirestoreSyncStatus((prev) => ({
        ...prev,
        status: 'synced',
        lastSyncedAt: Date.now(),
        cloudOrdersCount: ordersCount,
        cloudShoesCount: shoesCount,
        cloudRevision: Number(payload?.cloudRevision || payload?.stateVersion || prev.cloudRevision || 1),
        error: null,
        quotaUrl: null,
      }));
      return { ok: true };
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Gagal memuat data dari Live Database Google Drive / SSOT.';
      setFirestoreSyncStatus((prev) => ({
        ...prev,
        status: 'error',
        error: rawMsg,
        quotaUrl: null,
      }));
      showToast(rawMsg, 'error');
      return { ok: false, error: rawMsg };
    } finally {
      autoRestoreRunningRef.current = false;
    }
  }, [buildApiUrl, restoreDatabaseBackup, showToast]);

  const pushIndexedDbStagingToDrive = useCallback(
    async (options?: { syncAfterPush?: boolean; interactive?: boolean; quiet?: boolean }): Promise<ActionResult> => {
      if (drivePushInFlightRef.current) {
        return drivePushInFlightRef.current;
      }
      const interactive = options?.interactive ?? false;
      const syncAfterPush = Boolean(options?.syncAfterPush);
      const quiet = Boolean(options?.quiet);

      const task = (async (): Promise<ActionResult> => {
        setDriveStagingStatus((prev) => ({
          ...prev,
          syncState: 'PUSHING_TO_DRIVE',
          lastError: null,
        }));
        try {
          const pinRecords = await fetchOwnerPinRecordsIfChanged();
          let staged = await loadDriveStagingRecord();
          const vault = await loadStateFromIndexedDbVault();
          const memoryCandidate: SsotBackupPayloadShape = {
            backupFormat: 'RESHOES_FULL_DB_V2',
            version: 2,
            exportedAt: Date.now(),
            workshopName: stateRef.current.settings.shopName || 'ReShoes Banjarbaru',
            stateVersion: lastAppliedStateVersionRef.current || 1,
            cloudRevision: Math.max(lastKnownCloudRevisionRef.current, lastAppliedStateVersionRef.current, 1),
            snapshot: stateRef.current as unknown as Record<string, unknown>,
            pinRecords: pinRecords ?? [],
          };
          const freshestCandidate = selectFreshestNonEmptyBackupCandidate([
            { source: 'INDEXEDDB_STAGING', payload: staged?.payload as unknown as Record<string, unknown> | null },
            { source: 'INDEXEDDB_VAULT', payload: vault as unknown as Record<string, unknown> | null },
            { source: 'CLIENT_MEMORY', payload: memoryCandidate as unknown as Record<string, unknown>, savedAtFallback: Date.now() },
          ]);

          if (freshestCandidate && (!staged?.payload || freshestCandidate.source !== 'INDEXEDDB_STAGING')) {
            const bestSnap = ((freshestCandidate.payload as SsotBackupPayloadShape).snapshot ??
              stateRef.current) as PersistedState;
            const refreshedStage = await stageLocalSnapshotForDrive({
              state: bestSnap,
              stateVersion:
                Number((freshestCandidate.payload as SsotBackupPayloadShape).stateVersion || lastAppliedStateVersionRef.current || 1) || 1,
              storageEpoch: String(vault?.storageEpoch || lastAppliedStorageEpochRef.current || 'local_epoch'),
              cloudRevision:
                Number((freshestCandidate.payload as SsotBackupPayloadShape).cloudRevision || lastKnownCloudRevisionRef.current || 1) || 1,
              pinRecords: pinRecords ?? (freshestCandidate.payload as SsotBackupPayloadShape).pinRecords ?? [],
              allowEmptyOverwrite: explicitOperationalClearRef.current,
              reason: staged?.payload ? 'fresher_snapshot_sync' : 'manual_drive_stage',
            });
            if (refreshedStage) {
              staged = refreshedStage;
            }
          }

          if ((!staged?.payload || (!freshestCandidate && !explicitOperationalClearRef.current))) {
            const emptyMsg = 'Belum ada data terbaru di IndexedDB sementara yang siap dicadangkan (database masih kosong).';
            await refreshDriveStagingStatus();
            if (!quiet) showToast(emptyMsg, 'warning');
            return { ok: false, error: emptyMsg };
          }

          if (!interactive && !hasActiveGoogleWorkspaceToken()) {
            flushBackendPersistenceNowRef.current?.('zero_popup_web_backup', false);
            await syncNowToFirestore(false, { bypassCooldown: true });
            await refreshDriveStagingStatus();
            if (!quiet) {
              showToast(
                `Backup web (${staged.ordersCount} order) tersimpan ke IndexedDB, Server & Firestore tanpa Sign Account.`,
                'success'
              );
            }
            return { ok: true };
          }

          const payloadToPush: SsotBackupPayloadShape = {
            ...(freshestCandidate ? (freshestCandidate.payload as SsotBackupPayloadShape) : staged.payload),
            snapshot: (freshestCandidate
              ? ((freshestCandidate.payload as SsotBackupPayloadShape).snapshot ?? staged.payload.snapshot)
              : staged.payload.snapshot) as unknown as Record<string, unknown>,
            exportedAt: Date.now(),
            pinRecords: pinRecords ?? staged.payload.pinRecords ?? [],
          };

          const driveResult = await syncLiveDatabaseToGoogleDrive(payloadToPush, {
            interactive,
            allowEmptyOverwrite: explicitOperationalClearRef.current,
          });
          driveAutoPushBackoffMsRef.current = 10_000;
          driveAutoPushNextRetryAtRef.current = 0;

          const pushedRecord = await markDriveStagingPushed({
            expectedStagedRevision: staged.stagedRevision,
            fileId: driveResult.fileId,
            name: driveResult.name,
            webViewLink: driveResult.webViewLink,
            syncedAt: driveResult.syncedAt,
            markSynced: syncAfterPush,
          });
          if (pushedRecord) {
            applyStagingRecordToSummary(pushedRecord);
          }

          if (syncAfterPush) {
            flushBackendPersistenceNowRef.current?.('drive_staging_push_sync', false);
            if (firebaseAuth.currentUser?.emailVerified) {
              await syncNowToFirestore(false, { bypassCooldown: true });
            }
            const syncedRec = await markDriveStagingSynced({
              expectedStagedRevision: pushedRecord?.stagedRevision ?? staged.stagedRevision,
              fileId: driveResult.fileId,
              name: driveResult.name,
              webViewLink: driveResult.webViewLink,
            });
            if (syncedRec) {
              applyStagingRecordToSummary(syncedRec);
            }
            if (!quiet) {
              showToast(
                `Data sementara IndexedDB (${staged.ordersCount} order) berhasil di-push ke Google Drive & disinkronkan.`,
                'success'
              );
            }
          } else if (!quiet) {
            showToast(
              `Data sementara IndexedDB (${staged.ordersCount} order) berhasil di-push ke Google Drive.`,
              'success'
            );
          }
          return { ok: true };
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Gagal mengirim penyimpanan sementara IndexedDB ke Google Drive.';
          driveAutoPushNextRetryAtRef.current = Date.now() + driveAutoPushBackoffMsRef.current;
          driveAutoPushBackoffMsRef.current = Math.min(120_000, driveAutoPushBackoffMsRef.current * 2);
          const errored = await markDriveStagingError(msg);
          if (errored) applyStagingRecordToSummary(errored);
          else await refreshDriveStagingStatus();
          if (!quiet) showToast(msg, 'error');
          return { ok: false, error: msg };
        } finally {
          drivePushInFlightRef.current = null;
        }
      })();

      drivePushInFlightRef.current = task;
      return task;
    },
    [
      applyStagingRecordToSummary,
      fetchOwnerPinRecordsIfChanged,
      refreshDriveStagingStatus,
      showToast,
      syncNowToFirestore,
    ]
  );

  const autoFlushPendingDriveStaging = useCallback(
    async (_reason: string): Promise<void> => {
      if (!autoPushDriveEnabledRef.current) return;
      if (!hasActiveGoogleWorkspaceToken()) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (autoRestoreRunningRef.current) return;
      if (Date.now() < driveAutoPushNextRetryAtRef.current) return;
      if (drivePushInFlightRef.current) {
        await drivePushInFlightRef.current.catch(() => undefined);
        return;
      }

      const staged = await loadDriveStagingRecord();
      if (!staged || staged.syncState !== 'PENDING_DRIVE_PUSH' || !staged.payload) {
        return;
      }
      await pushIndexedDbStagingToDrive({ syncAfterPush: true, interactive: false, quiet: true });
    },
    [pushIndexedDbStagingToDrive]
  );

  useEffect(() => {
    autoFlushPendingDriveStagingRef.current = autoFlushPendingDriveStaging;
  }, [autoFlushPendingDriveStaging]);

  const setAutoPushDriveEnabled = useCallback(
    (enabled: boolean) => {
      autoPushDriveEnabledRef.current = enabled;
      setAutoPushDriveEnabledState(enabled);
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem(AUTO_PUSH_DRIVE_STORAGE_KEY, enabled ? 'true' : 'false');
        } catch {
          // Ignore storage error
        }
      }
      setDriveStagingStatus((prev) => ({ ...prev, autoPushEnabled: enabled }));
      if (enabled) {
        driveAutoPushNextRetryAtRef.current = 0;
        driveAutoPushBackoffMsRef.current = 10_000;
        if (hasActiveGoogleWorkspaceToken()) {
          void autoFlushPendingDriveStaging('auto_push_enabled');
        }
      }
      showToast(
        enabled
          ? 'Push otomatis IndexedDB ke Google Drive diaktifkan.'
          : 'Push otomatis ke Google Drive dinonaktifkan (mode manual).',
        'info'
      );
    },
    [autoFlushPendingDriveStaging, showToast]
  );

  const syncIndexedDbWithDrive = useCallback(
    async (options?: { interactive?: boolean }): Promise<ActionResult> => {
      const interactive = options?.interactive ?? false;
      setDriveStagingStatus((prev) => ({
        ...prev,
        syncState: 'PUSHING_TO_DRIVE',
        lastError: null,
      }));
      try {
        if (!interactive && !hasActiveGoogleWorkspaceToken()) {
          flushBackendPersistenceNowRef.current?.('zero_popup_web_sync', false);
          const fsRes = await syncNowToFirestore(false, { bypassCooldown: true });
          await refreshDriveStagingStatus();
          if (!fsRes.ok && fsRes.error) {
            showToast(fsRes.error, 'error');
            return fsRes;
          }
          showToast(
            'Sinkronisasi backup web berhasil melalui IndexedDB, Server & Firestore tanpa Sign Account.',
            'success'
          );
          return { ok: true };
        }

        const [staged, vault] = await Promise.all([
          loadDriveStagingRecord(),
          loadStateFromIndexedDbVault(),
        ]);
        const localPayload = staged?.payload ?? vault ?? null;
        const hasPendingLocalPush =
          staged?.syncState === 'PENDING_DRIVE_PUSH' || (staged?.pendingChangesCount ?? 0) > 0;

        const driveRes = await fetchLiveDatabaseFromGoogleDrive({ interactive });
        const drivePayloadObj =
          driveRes.payload && typeof driveRes.payload === 'object'
            ? (driveRes.payload as Record<string, unknown>)
            : null;
        const driveModifiedMs = driveRes.summary.modifiedTime
          ? Date.parse(driveRes.summary.modifiedTime) || 0
          : 0;

        const { direction } = resolveDriveSyncDirection({
          localPayload,
          drivePayload: drivePayloadObj,
          hasPendingLocalPush,
          driveModifiedTimeMs: driveModifiedMs,
        });

        if (direction === 'NO_DATA') {
          await refreshDriveStagingStatus();
          const noDataMsg = 'Belum ada data di IndexedDB lokal maupun Google Drive untuk disinkronkan.';
          showToast(noDataMsg, 'info');
          return { ok: true };
        }

        if (direction === 'PUSH_LOCAL_TO_DRIVE') {
          return await pushIndexedDbStagingToDrive({ syncAfterPush: true, interactive });
        }

        if (direction === 'PULL_DRIVE_TO_LOCAL' && drivePayloadObj) {
          suppressNextDriveStagingRef.current = true;
          suppressNextFirestorePushAfterCloudPullRef.current = true;
          autoRestoreRunningRef.current = true;
          try {
            const restored = await restoreDatabaseBackup(drivePayloadObj);
            if (!restored.ok) {
              const errMsg = restored.error || 'Gagal menyinkronkan data dari Google Drive ke aplikasi.';
              await markDriveStagingError(errMsg);
              await refreshDriveStagingStatus();
              return { ok: false, error: errMsg };
            }
            const snapObj = ((drivePayloadObj.snapshot && typeof drivePayloadObj.snapshot === 'object'
              ? drivePayloadObj.snapshot
              : drivePayloadObj) ?? stateRef.current) as PersistedState;
            const syncedStaging = await stageLocalSnapshotForDrive({
              state: snapObj,
              stateVersion:
                Number(driveRes.summary.stateVersion || lastAppliedStateVersionRef.current || 1) || 1,
              storageEpoch: String(driveRes.summary.storageEpoch || lastAppliedStorageEpochRef.current || 'drive_sync'),
              cloudRevision: Number(driveRes.summary.cloudRevision || lastKnownCloudRevisionRef.current || 1) || 1,
              pinRecords: Array.isArray(drivePayloadObj.pinRecords)
                ? (drivePayloadObj.pinRecords as PinRecordEntry[])
                : undefined,
              reason: 'drive_pull_sync',
              markAsAlreadySynced: true,
            });
            const finalRec = await markDriveStagingSynced({
              expectedStagedRevision: syncedStaging?.stagedRevision,
              fileId: driveRes.summary.fileId,
              name: driveRes.summary.fileName,
              webViewLink: driveRes.summary.webViewLink,
            });
            if (finalRec) {
              applyStagingRecordToSummary(finalRec);
            } else {
              await refreshDriveStagingStatus();
            }
            showToast(
              `Data dari Google Drive (${driveRes.summary.ordersCount} order) berhasil disinkronkan ke IndexedDB & workshop.`,
              'success'
            );
            return { ok: true };
          } finally {
            autoRestoreRunningRef.current = false;
          }
        }

        // ALREADY_IN_SYNC
        const syncedRec = await markDriveStagingSynced({
          expectedStagedRevision: staged?.stagedRevision,
          fileId: driveRes.summary.fileId,
          name: driveRes.summary.fileName,
          webViewLink: driveRes.summary.webViewLink,
        });
        if (syncedRec) {
          applyStagingRecordToSummary(syncedRec);
        } else {
          await refreshDriveStagingStatus();
        }
        showToast('Penyimpanan sementara IndexedDB dan Google Drive sudah sinkron.', 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menyinkronkan IndexedDB lokal dengan Google Drive.';
        const errored = await markDriveStagingError(msg);
        if (errored) applyStagingRecordToSummary(errored);
        else await refreshDriveStagingStatus();
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [
      applyStagingRecordToSummary,
      pushIndexedDbStagingToDrive,
      refreshDriveStagingStatus,
      restoreDatabaseBackup,
      showToast,
      syncNowToFirestore,
    ]
  );

  const connectGoogleDriveForSync = useCallback(async (): Promise<ActionResult> => {
    try {
      const info = await signInWithGoogleWorkspace();
      await refreshDriveStagingStatus();
      const syncResult = await syncIndexedDbWithDrive({ interactive: false });
      if (!syncResult.ok) {
        return syncResult;
      }
      showToast(
        `Google Drive terhubung (${info.email || 'akun Google'}). Push otomatis & pemulihan Drive aktif.`,
        'success'
      );
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungkan akun Google Drive.';
      showToast(msg, 'error');
      return { ok: false, error: msg };
    }
  }, [refreshDriveStagingStatus, showToast, syncIndexedDbWithDrive]);

  // Verify Single Source of Truth (SSOT) live storage status at startup
  useEffect(() => {
    void refreshFirestoreSummary();
  }, [refreshFirestoreSummary]);

  const runBootCloudRecovery = useCallback(
    async (
      member: WorkshopMember,
      needsRestore: boolean,
      _mode: CloudRestoreMode,
      options?: {
        forceCheck?: boolean;
        serverSnapshot?: Partial<PersistedState> & {
          serverTimestamp?: number;
          stateVersion?: number;
          cloudRevision?: number;
          explicitOperationalClearAt?: number;
        };
      }
    ): Promise<void> => {
      const forceCheck = Boolean(options?.forceCheck);
      if (!needsRestore && !forceCheck) return;
      if (bootRecoveryPromiseRef.current) {
        return bootRecoveryPromiseRef.current;
      }
      const fbUid = firebaseAuth.currentUser?.uid ?? 'no_fb';
      const attemptKey = `${member.id}:${fbUid}:ssot_boot`;
      if (!forceCheck && cloudRestoreAttemptedKeyRef.current === attemptKey) {
        return;
      }
      const task = (async () => {
        autoRestoreRunningRef.current = true;
        setCloudRestoringBoot(true);
        try {
          const currentServerFreshness = computeSnapshotFreshness(
            (options?.serverSnapshot ?? stateRef.current) as unknown as Record<string, unknown>,
            {
              stateVersion:
                Number(options?.serverSnapshot?.stateVersion ?? lastAppliedStateVersionRef.current ?? 0) || 0,
              cloudRevision:
                Number(options?.serverSnapshot?.cloudRevision ?? lastKnownCloudRevisionRef.current ?? 0) || 0,
              savedAt:
                Number(options?.serverSnapshot?.serverTimestamp ?? lastSnapshotReceivedAtRef.current ?? 0) || 0,
              explicitOperationalClearAt:
                Number(options?.serverSnapshot?.explicitOperationalClearAt ?? 0) || 0,
            }
          );

          const candidates: Array<{
            source: string;
            freshness: SnapshotFreshnessMetrics;
            payload: SsotBackupPayloadShape;
          }> = [];
          let anyTierHadDummySimulation = false;

          const pushScrubbedCandidate = (
            source: string,
            rawPayload: SsotBackupPayloadShape | null | undefined,
            fallbackRevision: number,
            fallbackSavedAt = 0
          ) => {
            if (!rawPayload || !rawPayload.snapshot || typeof rawPayload.snapshot !== 'object') return;
            const { scrubbed, hadDummyRecords } = scrubDummySimulationFromSnapshot(
              rawPayload.snapshot as Record<string, unknown>
            );
            if (hadDummyRecords) {
              anyTierHadDummySimulation = true;
            }
            const cleanOrders = Array.isArray((scrubbed as { orders?: unknown[] }).orders)
              ? ((scrubbed as { orders?: unknown[] }).orders as unknown[]).length
              : 0;
            const scrubbedPartial = scrubbed as Partial<PersistedState>;
            const hasDurableStaff = hasDurableMembersOrData(scrubbedPartial);
            if (cleanOrders > 0 || hasDurableStaff) {
              const freshness = computeSnapshotFreshness(scrubbed, {
                stateVersion: Number(rawPayload.stateVersion ?? fallbackRevision ?? 0) || 0,
                cloudRevision: Math.max(
                  Number(rawPayload.cloudRevision ?? rawPayload.stateVersion ?? fallbackRevision ?? 1),
                  1
                ),
                savedAt: Number(rawPayload.exportedAt ?? fallbackSavedAt ?? 0) || 0,
              });
              candidates.push({
                source,
                freshness,
                payload: {
                  ...rawPayload,
                  snapshot: scrubbed,
                },
              });
            }
          };

          // Tier 1: In-Memory Populated Browser State (when server rotated while browser tab stayed open)
          if (
            (stateRef.current.orders.length > 0 || hasDurableMembersOrData(stateRef.current)) &&
            !explicitOperationalClearRef.current
          ) {
            pushScrubbedCandidate(
              'MEMORY',
              {
                backupFormat: 'RESHOES_FULL_DB_V2',
                version: 1,
                exportedAt: lastSnapshotReceivedAtRef.current || Date.now(),
                workshopName: stateRef.current.settings.shopName || 'ReShoes Banjarbaru',
                stateVersion: lastAppliedStateVersionRef.current || 1,
                cloudRevision: Math.max(lastKnownCloudRevisionRef.current, 1),
                snapshot: { ...(stateRef.current as unknown as Record<string, unknown>) },
                pinRecords: cachedPinRecordsRef.current?.records ?? [],
              },
              Math.max(lastKnownCloudRevisionRef.current, lastAppliedStateVersionRef.current, 1),
              lastSnapshotReceivedAtRef.current || 0
            );
          }

          // Tier 2: Browser IndexedDB Durable Vault (instant 1ms recovery across page reloads & hourly container resets)
          const vault = await loadStateFromIndexedDbVault();
          if (vault && (vault.ordersCount > 0 || hasDurableMembersOrData(vault.snapshot))) {
            pushScrubbedCandidate(
              'INDEXEDDB_VAULT',
              vault as unknown as SsotBackupPayloadShape,
              Math.max(vault.cloudRevision, vault.stateVersion, 1),
              vault.savedAt || 0
            );
          }

          // Tier 3: Zero-Popup Multi-Device Cloud Sharded Store
          // Always perform a lightweight 1-read metadata probe when Firebase Gmail is verified,
          // and only pull full shards if Firestore appears newer/more complete than local tiers or server is empty.
          if (firebaseAuth.currentUser?.emailVerified && !isFirestoreQuotaPaused()) {
            try {
              const meta = await fetchWorkshopCloudMeta();
              if (meta.exists) {
                const bestLocalSoFar = [...candidates].sort((a, b) =>
                  compareSnapshotFreshness(a.freshness, b.freshness)
                )[0];
                const metaOrders = Number(meta.ordersCount ?? 0);
                const metaRev = Number(meta.cloudRevision ?? 0);
                const metaUpdatedAt = Number(meta.updatedAtMillis ?? 0);
                const localOrders = bestLocalSoFar?.freshness.ordersCount ?? 0;
                const localRev = bestLocalSoFar?.freshness.cloudRevision ?? 0;
                const localUpdatedAt = Math.max(
                  bestLocalSoFar?.freshness.latestMutationAt ?? 0,
                  bestLocalSoFar?.freshness.savedAt ?? 0
                );
                const shouldLoadFullFirestore =
                  !bestLocalSoFar ||
                  (localOrders === 0 && metaOrders > 0) ||
                  metaOrders > localOrders ||
                  metaRev > localRev ||
                  metaUpdatedAt > localUpdatedAt + 2_000 ||
                  (currentServerFreshness.ordersCount === 0 && metaOrders > 0);
                if (shouldLoadFullFirestore) {
                  const cloudPayload = await loadBackupPayloadFromFirestore();
                  pushScrubbedCandidate(
                    'FIRESTORE_CLOUD',
                    cloudPayload as unknown as SsotBackupPayloadShape,
                    Math.max(meta.cloudRevision, 1),
                    metaUpdatedAt
                  );
                }
              }
            } catch (bootFsErr) {
              if (isFirestoreQuotaError(bootFsErr)) {
                setFirestoreSyncStatus((prev) => ({
                  ...prev,
                  quotaUrl: FIRESTORE_QUOTA_UPGRADE_URL,
                }));
              }
              // Non-fatal; continue checking other tiers
            }
          }

          // Tier 4: Google Drive Live Database (reshoes-ssot-live-database.json)
          if (hasActiveGoogleWorkspaceToken()) {
            try {
              const driveRes = await fetchLiveDatabaseFromGoogleDrive({ interactive: false });
              if (driveRes.summary.found && driveRes.payload && typeof driveRes.payload === 'object') {
                pushScrubbedCandidate(
                  'GOOGLE_DRIVE',
                  driveRes.payload as SsotBackupPayloadShape,
                  Math.max(driveRes.summary.cloudRevision, driveRes.summary.stateVersion, 1),
                  driveRes.summary.modifiedTime ? Date.parse(driveRes.summary.modifiedTime) || 0 : 0
                );
              }
            } catch {
              // Non-fatal
            }
          }

          // Tier 5: Remote Edge / Supabase / Server SSOT Mirror
          try {
            const headers: Record<string, string> = { 'Content-Type': 'application/json' };
            if (authTokenRef.current) {
              headers.Authorization = `Bearer ${authTokenRef.current}`;
            }
            const remoteRes = await fetch(buildApiUrl('/api/ssot/pull-remote'), {
              method: 'POST',
              headers,
            });
            if (remoteRes.ok) {
              const remoteJson = (await remoteRes.json()) as { payload?: SsotBackupPayloadShape };
              if (remoteJson.payload) {
                pushScrubbedCandidate(
                  'REMOTE_SSOT',
                  remoteJson.payload,
                  Number(remoteJson.payload.cloudRevision || remoteJson.payload.stateVersion || 1),
                  Number(remoteJson.payload.exportedAt ?? 0) || 0
                );
              }
            }
          } catch {
            // Non-fatal
          }

          candidates.sort((a, b) => compareSnapshotFreshness(a.freshness, b.freshness));

          const best = candidates[0];
          // Merge custom user emails from ALL recovery tiers into `best` so no user's email is ever lost
          if (best && candidates.length > 1) {
            let bestMembers = Array.isArray((best.payload.snapshot as Partial<PersistedState>).members)
              ? [...((best.payload.snapshot as Partial<PersistedState>).members as WorkshopMember[])]
              : [];
            for (let i = 1; i < candidates.length; i++) {
              const otherMembers = (candidates[i].payload.snapshot as Partial<PersistedState>).members;
              if (Array.isArray(otherMembers) && otherMembers.length > 0) {
                bestMembers = mergePreservingCustomMemberEmails(bestMembers, otherMembers);
              }
            }
            if (bestMembers.length > 0) {
              best.payload = {
                ...best.payload,
                snapshot: {
                  ...best.payload.snapshot,
                  members: bestMembers,
                },
              };
            }
          }

          const shouldRestoreBest =
            Boolean(best) &&
            (best!.freshness.ordersCount > 0 ||
              hasDurableMembersOrData(best!.payload.snapshot as Partial<PersistedState>)) &&
            isCandidateSnapshotFresher(currentServerFreshness, best!.freshness);

          if (best && shouldRestoreBest) {
            suppressNextDriveStagingRef.current = best.source === 'GOOGLE_DRIVE';
            suppressNextFirestorePushAfterCloudPullRef.current = !anyTierHadDummySimulation;
            const restored = await restoreDatabaseBackup(
              best.payload as Parameters<ReShoesContextValue['restoreDatabaseBackup']>[0]
            );
            if (restored.ok) {
              cloudRestoreAttemptedKeyRef.current = attemptKey;
              updateCloudRestoreState(false, 'NONE');
              setCloudPreview(null);
            }
          } else if (anyTierHadDummySimulation) {
            cloudRestoreAttemptedKeyRef.current = attemptKey;
            updateCloudRestoreState(false, 'NONE');
            setCloudPreview(null);
            explicitOperationalClearRef.current = true;
            setTimeout(() => {
              void syncNowToFirestore(false);
            }, 200);
          } else if (currentServerFreshness.ordersCount > 0 || firebaseAuth.currentUser?.emailVerified) {
            cloudRestoreAttemptedKeyRef.current = attemptKey;
            updateCloudRestoreState(false, 'NONE');
          }
        } catch {
          // Non-fatal boot check
        } finally {
          autoRestoreRunningRef.current = false;
          setCloudRestoringBoot(false);
          bootRecoveryPromiseRef.current = null;
        }
      })();
      bootRecoveryPromiseRef.current = task;
      return task;
    },
    [buildApiUrl, restoreDatabaseBackup, syncNowToFirestore, updateCloudRestoreState]
  );

  useEffect(() => {
    runBootCloudRecoveryRef.current = runBootCloudRecovery;
  }, [runBootCloudRecovery]);

  const resumeGmailSessionSilently = useCallback(
    async (options?: { showBootBanner?: boolean }): Promise<boolean> => {
      if (resumeInFlightRef.current) {
        return resumeInFlightRef.current;
      }
      if (!getStaySignedInFlag()) {
        return false;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return false;
      }
      if (isStandaloneApp && !normalizeServerBaseUrl(serverUrlRef.current)) {
        return false;
      }

      const promise = (async () => {
        if (options?.showBootBanner) {
          setIsResumingSession(true);
        }
        try {
          let proof = await getCurrentGmailLoginProof(false);
          if (!proof) {
            return false;
          }
          setConnectedGmail({
            connected: true,
            email: proof.email,
            displayName: proof.displayName,
            photoUrl: proof.photoUrl,
            source: proof.source,
            checking: false,
          });
          const clientDirectory = await collectClientAuthDirectory();
          const sendResumeLogin = async (currentProof: typeof proof) => {
            const headers: Record<string, string> = {
              'Content-Type': 'application/json',
            };
            if (currentProof!.source === 'ANDROID_ACCOUNT') {
              headers['X-Reshoes-Native-Apk'] = 'com.reshoes.technician';
            }
            return fetch(buildApiUrl('/api/auth/login-google'), {
              method: 'POST',
              headers,
              body: JSON.stringify({
                idToken: currentProof!.idToken,
                androidDeviceAccount: currentProof!.androidDeviceAccount,
                ...clientDirectory,
              }),
            });
          };

          let res = await sendResumeLogin(proof);
          if (res.status === 401 && proof.source === 'FIREBASE_GOOGLE') {
            const refreshedProof = await getCurrentGmailLoginProof(true);
            if (refreshedProof && refreshedProof.idToken) {
              proof = refreshedProof;
              res = await sendResumeLogin(proof);
            }
          }

          const json = (await res.json()) as {
            token?: string;
            member?: WorkshopMember;
            isOwnerSession?: boolean;
            ownerMemberId?: string | null;
            needsCloudRestore?: boolean;
            cloudRestoreMode?: CloudRestoreMode;
            snapshot?: Partial<PersistedState> & {
              serverTimestamp?: number;
              stateVersion?: number;
              cloudRevision?: number;
              explicitOperationalClearAt?: number;
            };
          };
          if (!res.ok || !json.token || !json.member) {
            return false;
          }
          authTokenRef.current = json.token;
          setAuthToken(json.token);
          const ownerFlag = Boolean(json.isOwnerSession || json.member.role === 'OWNER');
          setIsOwnerSession(ownerFlag);
          setOwnerMemberId(ownerFlag ? (json.ownerMemberId ?? json.member.id) : null);
          const serverOrdersLen = Array.isArray(json.snapshot?.orders) ? json.snapshot!.orders!.length : 0;
          const localHasMoreData =
            (stateRef.current.orders.length > 0 || hasDurableMembersOrData(stateRef.current)) &&
            serverOrdersLen === 0 &&
            !hasDurableMembersOrData(json.snapshot);
          const needsRestore = Boolean(json.needsCloudRestore || localHasMoreData);
          const nextMode: CloudRestoreMode = json.cloudRestoreMode ?? (needsRestore ? 'FULL_REQUIRED' : 'NONE');
          if (typeof json.needsCloudRestore === 'boolean' || localHasMoreData) {
            updateCloudRestoreState(needsRestore, nextMode);
          }
          setStaySignedInFlag(true);
          silentResumeAttemptedForEmailRef.current = proof.email.trim().toLowerCase();
          if (json.snapshot) {
            applyServerSnapshot(json.snapshot, { force: true });
          }
          setState((prev) => ({ ...prev, activeMemberId: json.member!.id }));
          setConnectionStatus('online');
          cloudRestoreAttemptedKeyRef.current = null;
          await runBootCloudRecovery(json.member, needsRestore, nextMode, {
            forceCheck: true,
            serverSnapshot: json.snapshot,
          });
          return true;
        } catch {
          return false;
        } finally {
          if (options?.showBootBanner) {
            setIsResumingSession(false);
          }
          resumeInFlightRef.current = null;
        }
      })();

      resumeInFlightRef.current = promise;
      return promise;
    },
    [applyServerSnapshot, buildApiUrl, collectClientAuthDirectory, isStandaloneApp, runBootCloudRecovery, updateCloudRestoreState]
  );

  useEffect(() => {
    resumeGmailSessionRef.current = resumeGmailSessionSilently;
  }, [resumeGmailSessionSilently]);

  // Automatic silent Gmail session resume on reload / Cloud Run cold container boot
  useEffect(() => {
    if (connectedGmail.checking) return;
    if (!getStaySignedInFlag() || !connectedGmail.connected || !connectedGmail.email) {
      setIsResumingSession(false);
      return;
    }
    if (activeMember?.id || authToken) {
      setIsResumingSession(false);
      return;
    }
    const emailKey = connectedGmail.email.trim().toLowerCase();
    if (silentResumeAttemptedForEmailRef.current === emailKey) {
      setIsResumingSession(false);
      return;
    }
    silentResumeAttemptedForEmailRef.current = emailKey;
    void resumeGmailSessionSilently({ showBootBanner: true });
  }, [
    activeMember?.id,
    authToken,
    connectedGmail.checking,
    connectedGmail.connected,
    connectedGmail.email,
    resumeGmailSessionSilently,
  ]);

  // AuthScreen SSOT preview enrichment when server rotated (from local IndexedDB vault to avoid 401 before login)
  useEffect(() => {
    if (activeMember?.id || !needsCloudRestore) {
      setCloudPreview(null);
      return;
    }
    let cancelled = false;
    void loadStateFromIndexedDbVault()
      .then((vault) => {
        if (!cancelled && vault && vault.ordersCount > 0) {
          setCloudPreview({
            role: 'OWNER',
            shopName: vault.snapshot?.settings?.shopName || 'ReShoes Banjarbaru',
            ordersCount: vault.ordersCount,
            shoesCount: vault.shoesCount,
            cloudRevision: vault.cloudRevision || vault.stateVersion || 1,
            updatedAtMillis: vault.savedAt || null,
            members: Array.isArray(vault.snapshot?.members) ? vault.snapshot.members : undefined,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCloudPreview(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeMember?.id, needsCloudRestore]);

  // Trigger role-aware Firestore cloud recovery using primitive dependencies (never canceled by snapshot updates)
  useEffect(() => {
    if (!activeMember || !needsCloudRestore || connectedGmail.checking) {
      return;
    }
    void runBootCloudRecovery(activeMember, needsCloudRestore, cloudRestoreMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeMember?.id,
    activeMember?.role,
    needsCloudRestore,
    cloudRestoreMode,
    connectedGmail.checking,
    connectedGmail.connected,
    runBootCloudRecovery,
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
      cashAccounts: state.cashAccounts,
      cashTransactions: state.cashTransactions,
      financialBudgets: state.financialBudgets,
      budgetRevisions: state.budgetRevisions,
      techScoreWeights: state.techScoreWeights,
      capacityConfig: state.capacityConfig,
      serviceMaterialRecipes: state.serviceMaterialRecipes,
      materialConsumptionRecords: state.materialConsumptionRecords,
      sopTemplates: state.sopTemplates,
      sopExecutionRecords: state.sopExecutionRecords,
      sopDocuments: state.sopDocuments,
      deliveryJobs: state.deliveryJobs,
      loyaltyConfig: state.loyaltyConfig,
      customerMemberships: state.customerMemberships,
      loyaltyTransactions: state.loyaltyTransactions,
      customerFeedback: state.customerFeedback,
      referralRecords: state.referralRecords,
      anomalyAlerts: state.anomalyAlerts,
      aiAssessments: state.aiAssessments,
      marketingResearchJobs: state.marketingResearchJobs,
      marketingResearchSources: state.marketingResearchSources,
      marketingReports: state.marketingReports,
      marketingInsights: state.marketingInsights,
      marketingRecommendations: state.marketingRecommendations,
      marketingCampaigns: state.marketingCampaigns,
      marketingExperiments: state.marketingExperiments,
      marketingAgentSettings: state.marketingAgentSettings,
      marketingAgentLogs: state.marketingAgentLogs,
      marketingEconomicAnalyses: state.marketingEconomicAnalyses,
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
      state.cashAccounts,
      state.cashTransactions,
      state.financialBudgets,
      state.budgetRevisions,
      state.techScoreWeights,
      state.capacityConfig,
      state.serviceMaterialRecipes,
      state.materialConsumptionRecords,
      state.sopTemplates,
      state.sopExecutionRecords,
      state.sopDocuments,
      state.deliveryJobs,
      state.loyaltyConfig,
      state.customerMemberships,
      state.loyaltyTransactions,
      state.customerFeedback,
      state.referralRecords,
      state.anomalyAlerts,
      state.aiAssessments,
      state.marketingResearchJobs,
      state.marketingResearchSources,
      state.marketingReports,
      state.marketingInsights,
      state.marketingRecommendations,
      state.marketingCampaigns,
      state.marketingExperiments,
      state.marketingAgentSettings,
      state.marketingAgentLogs,
      state.marketingEconomicAnalyses,
    ]
  );

  const flushBackendPersistenceNow = useCallback(
    (reason: string, keepalive = false) => {
      const token = authTokenRef.current;
      const curVer = lastAppliedStateVersionRef.current;
      if (!token || curVer <= lastFlushedServerVersionRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      lastFlushedServerVersionRef.current = curVer;
      void fetch(buildApiUrl('/api/persistence/flush'), {
        method: 'POST',
        keepalive,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason }),
      }).catch(() => undefined);
    },
    [buildApiUrl]
  );

  useEffect(() => {
    flushBackendPersistenceNowRef.current = flushBackendPersistenceNow;
  }, [flushBackendPersistenceNow]);

  const runEmergencyFullSave = useCallback(
    async (
      reason: string,
      options?: { keepalive?: boolean; refreshTokens?: boolean; forceFirestore?: boolean }
    ): Promise<boolean> => {
      const hasLocalDurable =
        stateRef.current.orders.length > 0 ||
        hasDurableMembersOrData(stateRef.current) ||
        explicitOperationalClearRef.current;

      if (options?.keepalive) {
        if (hasLocalDurable) {
          void saveStateToIndexedDbVault({
            state: stateRef.current,
            stateVersion: lastAppliedStateVersionRef.current,
            storageEpoch: lastAppliedStorageEpochRef.current,
            cloudRevision: lastKnownCloudRevisionRef.current,
            allowEmptyOverwrite: explicitOperationalClearRef.current,
          });
        }
        const token = authTokenRef.current;
        if (token && (typeof navigator === 'undefined' || navigator.onLine)) {
          lastFlushedServerVersionRef.current = lastAppliedStateVersionRef.current;
          void fetch(buildApiUrl('/api/persistence/emergency-save'), {
            method: 'POST',
            keepalive: true,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ reason }),
          }).catch(() => undefined);
        }
        if (
          firestoreDirtyRef.current &&
          stateRef.current.activeMemberId &&
          !autoRestoreRunningRef.current &&
          (!needsCloudRestoreRef.current || cloudRestoreModeRef.current === 'PARTIAL_TECH') &&
          (stateRef.current.settings.autoSyncFirestore ?? true) !== false &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          void syncNowToFirestoreRef.current?.(Boolean(options?.forceFirestore), { bypassCooldown: true });
        }
        return true;
      }

      if (emergencySaveInFlightRef.current) {
        return emergencySaveInFlightRef.current;
      }
      if (Date.now() - lastEmergencyClientSaveAtRef.current < 4_000 && !options?.refreshTokens) {
        return true;
      }

      const task = (async () => {
        try {
          if (hasLocalDurable) {
            await saveStateToIndexedDbVault({
              state: stateRef.current,
              stateVersion: lastAppliedStateVersionRef.current || 1,
              storageEpoch: lastAppliedStorageEpochRef.current || 'local_epoch',
              cloudRevision: Math.max(
                lastKnownCloudRevisionRef.current,
                lastAppliedStateVersionRef.current,
                1
              ),
              allowEmptyOverwrite: explicitOperationalClearRef.current,
            });
          }

          const token = authTokenRef.current;
          if (token && (typeof navigator === 'undefined' || navigator.onLine)) {
            try {
              await fetch(buildApiUrl('/api/persistence/emergency-save'), {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ reason }),
              });
              lastFlushedServerVersionRef.current = lastAppliedStateVersionRef.current;
            } catch {
              // Non-blocking if backend container is already rotating
            }
          }

          if (
            hasLocalDurable &&
            stateRef.current.activeMemberId &&
            !autoRestoreRunningRef.current &&
            (!needsCloudRestoreRef.current || cloudRestoreModeRef.current === 'PARTIAL_TECH') &&
            (stateRef.current.settings.autoSyncFirestore ?? true) !== false &&
            (typeof navigator === 'undefined' || navigator.onLine)
          ) {
            await syncNowToFirestoreRef.current?.(Boolean(options?.forceFirestore), { bypassCooldown: true });
          }

          if (
            options?.refreshTokens &&
            authTokenRef.current &&
            Date.now() - lastTokenRefreshAtRef.current > 60_000
          ) {
            lastTokenRefreshAtRef.current = Date.now();
            try {
              if (firebaseAuth.currentUser) {
                await firebaseAuth.currentUser.getIdToken(true);
              }
            } catch {
              // Ignore Firebase refresh failure
            }
            try {
              const refreshRes = await fetch(buildApiUrl('/api/auth/refresh-session'), {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${authTokenRef.current}`,
                },
              });
              if (refreshRes.ok) {
                const refreshed = (await refreshRes.json()) as { token?: string };
                if (refreshed.token) {
                  authTokenRef.current = refreshed.token;
                  setAuthToken(refreshed.token);
                }
              }
            } catch {
              // Non-fatal session refresh error
            }
          }

          lastEmergencyClientSaveAtRef.current = Date.now();
          return true;
        } catch {
          return false;
        } finally {
          emergencySaveInFlightRef.current = null;
        }
      })();

      emergencySaveInFlightRef.current = task;
      return task;
    },
    [buildApiUrl]
  );

  useEffect(() => {
    runEmergencyFullSaveRef.current = runEmergencyFullSave;
  }, [runEmergencyFullSave]);

  // Debounced incremental auto-sync to Single Source of Truth (IndexedDB Durable Vault + Multi-Device Cloud Store + Google Drive Live + Server SQLite WAL + Cloudflare Edge)
  useEffect(() => {
    if (initialFirestoreSyncMountRef.current) {
      initialFirestoreSyncMountRef.current = false;
      return;
    }

    const timers: Array<ReturnType<typeof setTimeout>> = [];

    // Tier 1: Save immediately (300ms debounce) to Browser IndexedDB Durable Vault + Drive Staging Outbox on every local mutation
    if (
      stateRef.current.orders.length > 0 ||
      hasDurableMembersOrData(stateRef.current) ||
      explicitOperationalClearRef.current
    ) {
      const skipStagingMark = suppressNextDriveStagingRef.current || autoRestoreRunningRef.current;
      suppressNextDriveStagingRef.current = false;
      timers.push(
        setTimeout(() => {
          void saveStateToIndexedDbVault({
            state: stateRef.current,
            stateVersion: lastAppliedStateVersionRef.current,
            storageEpoch: lastAppliedStorageEpochRef.current,
            cloudRevision: lastKnownCloudRevisionRef.current,
            allowEmptyOverwrite: explicitOperationalClearRef.current,
          });
          if (!skipStagingMark) {
            void stageLocalSnapshotForDrive({
              state: stateRef.current,
              stateVersion: lastAppliedStateVersionRef.current,
              storageEpoch: lastAppliedStorageEpochRef.current,
              cloudRevision: lastKnownCloudRevisionRef.current,
              allowEmptyOverwrite: explicitOperationalClearRef.current,
              reason: 'local_mutation',
            }).then((stagedRec) => {
              if (stagedRec) {
                applyStagingRecordToSummary(stagedRec);
              }
            });
          }
        }, 300)
      );
    }

    if (!activeMember || autoRestoreRunningRef.current) {
      return () => {
        timers.forEach((t) => clearTimeout(t));
      };
    }
    if (needsCloudRestore && cloudRestoreMode !== 'PARTIAL_TECH') {
      return () => {
        timers.forEach((t) => clearTimeout(t));
      };
    }
    const autoSyncEnabled = (state.settings.autoSyncFirestore ?? true) !== false;
    if (autoSyncEnabled) {
      firestoreDirtyRef.current = true;
      firestoreMutationEpochRef.current += 1;
    }

    if (autoSyncEnabled && (typeof navigator === 'undefined' || navigator.onLine)) {
      timers.push(
        setTimeout(() => {
          void syncNowToFirestore(false);
        }, 1200)
      );
    }
    if (
      autoPushDriveEnabledRef.current &&
      hasActiveGoogleWorkspaceToken() &&
      (typeof navigator === 'undefined' || navigator.onLine)
    ) {
      timers.push(
        setTimeout(() => {
          void autoFlushPendingDriveStagingRef.current?.('local_mutation_auto_push');
        }, 1600)
      );
    }
    // Idle backend WAL + SSOT mirror flush after 20s of inactivity post-mutation
    if (authTokenRef.current && lastAppliedStateVersionRef.current > lastFlushedServerVersionRef.current) {
      timers.push(
        setTimeout(() => {
          flushBackendPersistenceNow('idle_autosave', false);
        }, 20_000)
      );
    }
    return () => {
      timers.forEach((t) => clearTimeout(t));
    };
  }, [
    activeMember,
    applyStagingRecordToSummary,
    cloudRestoreMode,
    connectedGmail.connected,
    flushBackendPersistenceNow,
    needsCloudRestore,
    operationalMutationTick,
    state.settings.autoSyncFirestore,
    syncNowToFirestore,
  ]);

  // Periodic Live Database Backup + Automatic Drive Staging Push (only syncs when dirty)
  useEffect(() => {
    const timer = setInterval(() => {
      if (
        (stateRef.current.orders.length > 0 || hasDurableMembersOrData(stateRef.current)) &&
        firestoreDirtyRef.current
      ) {
        void saveStateToIndexedDbVault({
          state: stateRef.current,
          stateVersion: lastAppliedStateVersionRef.current,
          storageEpoch: lastAppliedStorageEpochRef.current,
          cloudRevision: lastKnownCloudRevisionRef.current,
          allowEmptyOverwrite: false,
        });
      }
      if (!stateRef.current.activeMemberId || autoRestoreRunningRef.current) return;
      if (needsCloudRestoreRef.current && cloudRestoreModeRef.current !== 'PARTIAL_TECH') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      if (
        (stateRef.current.settings.autoSyncFirestore ?? true) !== false &&
        firestoreDirtyRef.current &&
        !cloudSyncInFlightRef.current &&
        Date.now() >= nextCloudRetryAtRef.current
      ) {
        void syncNowToFirestore(false);
      }

      if (autoPushDriveEnabledRef.current && hasActiveGoogleWorkspaceToken()) {
        void autoFlushPendingDriveStagingRef.current?.('periodic_auto_push');
      }

      if (authTokenRef.current && lastAppliedStateVersionRef.current > lastFlushedServerVersionRef.current) {
        flushBackendPersistenceNow('auto_1min_live_backup', false);
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [flushBackendPersistenceNow, syncNowToFirestore]);

  // Proactive pre-expiry watchdog: monitor session token, Firebase ID token, and server container lifetime
  useEffect(() => {
    if (!authToken) {
      containerExpiringSoonRef.current = false;
      return;
    }

    let lastLifecycleCheckAt = 0;
    const inspectTokensAndContainer = async () => {
      const token = authTokenRef.current;
      if (!token || autoRestoreRunningRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      const sessionRemainingMs = getJwtRemainingMs(token);
      if (sessionRemainingMs !== null && sessionRemainingMs <= 12 * 3600_000) {
        await runEmergencyFullSave('session_token_pre_expiry', {
          refreshTokens: true,
          forceFirestore: true,
        });
        return;
      }

      const firebaseRemainingMs = await getCurrentFirebaseTokenRemainingMs();
      if (firebaseRemainingMs !== null && firebaseRemainingMs <= 10 * 60_000) {
        await runEmergencyFullSave('firebase_token_pre_expiry', {
          refreshTokens: true,
          forceFirestore: true,
        });
        return;
      }

      const now = Date.now();
      if (now - lastLifecycleCheckAt >= 120_000 || containerExpiringSoonRef.current) {
        lastLifecycleCheckAt = now;
        try {
          const res = await fetch(buildApiUrl('/api/runtime/lifecycle'), {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            const info = (await res.json()) as {
              containerLifecycle?: { expiringSoon?: boolean };
              sessionExpiringSoon?: boolean;
            };
            if (info.containerLifecycle?.expiringSoon || info.sessionExpiringSoon) {
              containerExpiringSoonRef.current = true;
              await runEmergencyFullSave(
                info.containerLifecycle?.expiringSoon ? 'container_pre_expiry' : 'session_token_pre_expiry',
                { refreshTokens: true, forceFirestore: true }
              );
            }
          }
        } catch {
          // Non-fatal lifecycle poll
        }
      }
    };

    const initialProbe = setTimeout(() => {
      void inspectTokensAndContainer();
    }, 5_000);
    const interval = setInterval(() => {
      void inspectTokensAndContainer();
    }, 30_000);

    return () => {
      clearTimeout(initialProbe);
      clearInterval(interval);
    };
  }, [authToken, buildApiUrl, runEmergencyFullSave]);

  // Flush pending IndexedDB, Cloud Store & backend persistence immediately when tab hides, unloads, freezes, or wakes back up
  useEffect(() => {
    const flushUrgent = (reason: string, keepalive: boolean) => {
      void runEmergencyFullSave(reason, { keepalive, forceFirestore: !keepalive });
      if (autoPushDriveEnabledRef.current && hasActiveGoogleWorkspaceToken()) {
        void autoFlushPendingDriveStagingRef.current?.(reason);
      }
    };
    const handlePageHide = () => flushUrgent('pagehide_idle', true);
    const handleBeforeUnload = () => flushUrgent('beforeunload_emergency', true);
    const handleFreeze = () => flushUrgent('page_freeze_emergency', true);
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushUrgent('visibility_hidden', true);
      } else if (document.visibilityState === 'visible') {
        if (
          firestoreDirtyRef.current &&
          stateRef.current.activeMemberId &&
          !autoRestoreRunningRef.current &&
          (!needsCloudRestoreRef.current || cloudRestoreModeRef.current === 'PARTIAL_TECH') &&
          (stateRef.current.settings.autoSyncFirestore ?? true) !== false &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          void syncNowToFirestore(false, { bypassCooldown: true });
        }
        if (autoPushDriveEnabledRef.current && hasActiveGoogleWorkspaceToken()) {
          void autoFlushPendingDriveStagingRef.current?.('visibility_visible');
        }
      }
    };
    const handleOnlineFlush = () => {
      driveAutoPushNextRetryAtRef.current = 0;
      if (firestoreDirtyRef.current || lastAppliedStateVersionRef.current > lastFlushedServerVersionRef.current) {
        flushUrgent('online_resume', false);
      } else if (autoPushDriveEnabledRef.current && hasActiveGoogleWorkspaceToken()) {
        void autoFlushPendingDriveStagingRef.current?.('online_resume');
      }
    };

    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('freeze', handleFreeze);
    window.addEventListener('online', handleOnlineFlush);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('freeze', handleFreeze);
      window.removeEventListener('online', handleOnlineFlush);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [runEmergencyFullSave, syncNowToFirestore]);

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
      updateCloudRestoreState(false, 'NONE');
      showToast(
        res.data?.summary
          ? `Data dipulihkan dari Supabase (${res.data.summary.ordersCount} order, ${res.data.summary.shoesCount} sepatu).`
          : 'Database berhasil dipulihkan dari Supabase.',
        'success'
      );
      return { ok: true };
    },
    [apiRequest, showToast, updateCloudRestoreState]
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
      updateCloudRestoreState(false, 'NONE');
      if (firebaseAuth.currentUser?.emailVerified && isOwner && (stateRef.current.settings.autoSyncFirestore ?? true)) {
        setTimeout(() => void syncNowToFirestore(true), 250);
      }
      showToast('Skenario produksi FIFO berhasil dimuat (3 order, 5 WO, antrean aktif).', 'success');
    },
    [apiRequest, isOwner, showToast, syncNowToFirestore, updateCloudRestoreState]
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
      updateCloudRestoreState(false, 'NONE');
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
    [apiRequest, isOwner, showToast, syncNowToFirestore, updateCloudRestoreState]
  );

  const clearAllOperationalData = useCallback(async () => {
    explicitOperationalClearRef.current = true;
    const res = await apiRequest('/api/demo/clear', { method: 'POST', allowEmptyWipe: true } as Parameters<typeof apiRequest>[1]);
    if (!res.ok) {
      explicitOperationalClearRef.current = false;
      showToast(res.error || 'Gagal membersihkan data operasional.', 'error');
      return;
    }
    updateCloudRestoreState(false, 'NONE');
    setAiNarrativeState({ status: 'idle' });
    await saveStateToIndexedDbVault({
      state: { ...stateRef.current, orders: [], shoes: [], assignments: [] },
      stateVersion: lastAppliedStateVersionRef.current || 1,
      storageEpoch: lastAppliedStorageEpochRef.current || 'cleared_epoch',
      cloudRevision: Math.max(lastKnownCloudRevisionRef.current + 1, 1),
      allowEmptyOverwrite: true,
    });
    if (isOwner && (stateRef.current.settings.autoSyncFirestore ?? true)) {
      setTimeout(() => void syncNowToFirestore(true), 250);
    }
    showToast('Semua data operasional telah dibersihkan (backup pengaman tersimpan otomatis).', 'info');
  }, [apiRequest, isOwner, showToast, syncNowToFirestore, updateCloudRestoreState]);

  const applyDeltaChangesToState = useCallback((changes: SyncChangeRecord[]) => {
    if (!changes || changes.length === 0) return;
    setState((prev) => {
      let nextOrders = prev.orders;
      let nextShoes = prev.shoes;
      let nextAssignments = prev.assignments;
      let nextWorkPhotos = prev.workPhotos;
      let nextOrderPhotos = prev.orderPhotos;

      for (const ch of changes) {
        const rec = ch.payload as Record<string, unknown> | null;
        if (ch.entityType === 'ORDER') {
          if (ch.operation === 'DELETE') {
            nextOrders = nextOrders.filter((o) => o.id !== ch.recordId);
          } else if (rec && typeof rec.id === 'string') {
            nextOrders = mergeById(nextOrders, [rec as unknown as Order], { prepend: true });
          }
        } else if (ch.entityType === 'SHOE') {
          if (ch.operation === 'DELETE') {
            nextShoes = nextShoes.filter((s) => s.id !== ch.recordId);
          } else if (rec && typeof rec.id === 'string') {
            nextShoes = mergeById(nextShoes, [rec as unknown as Shoe]);
          }
        } else if (ch.entityType === 'ASSIGNMENT') {
          if (ch.operation === 'DELETE') {
            nextAssignments = nextAssignments.filter((a) => a.id !== ch.recordId);
          } else if (rec && typeof rec.id === 'string') {
            nextAssignments = mergeById(nextAssignments, [rec as unknown as WorkAssignment]);
          }
        } else if (ch.entityType === 'WORK_PHOTO') {
          if (ch.operation === 'DELETE') {
            nextWorkPhotos = nextWorkPhotos.filter((w) => w.id !== ch.recordId && w.photoId !== ch.recordId);
          } else if (rec && 'assignmentId' in rec && 'photoType' in rec) {
            nextWorkPhotos = mergeById(nextWorkPhotos, [rec as unknown as WorkPhoto], { prepend: true });
          }
        } else if (ch.entityType === 'ORDER_PHOTO') {
          if (ch.operation === 'DELETE') {
            nextOrderPhotos = nextOrderPhotos.filter((o) => o.id !== ch.recordId && o.photoId !== ch.recordId);
          } else if (rec && 'orderId' in rec && 'docType' in rec) {
            nextOrderPhotos = mergeById(nextOrderPhotos, [rec as unknown as OrderPhoto], { prepend: true });
          }
        } else if (ch.entityType === 'MEDIA_ASSET' && rec) {
          const uploadStatus = rec.uploadStatus as WorkPhoto['uploadStatus'];
          const originalFileId = (rec.originalFileId as string | null) ?? null;
          const thumbnailUrl = (rec.thumbnailUrl as string | null) ?? null;
          const mediumUrl = (rec.mediumUrl as string | null) ?? null;
          const originalUrl = (rec.originalUrl as string | null) ?? null;
          if (ch.operation === 'DELETE') {
            nextWorkPhotos = nextWorkPhotos.filter((w) => w.photoId !== ch.recordId && w.id !== ch.recordId);
            nextOrderPhotos = nextOrderPhotos.filter((o) => o.photoId !== ch.recordId && o.id !== ch.recordId);
          } else {
            nextWorkPhotos = nextWorkPhotos.map((w) =>
              w.photoId === ch.recordId || w.id === ch.recordId
                ? {
                    ...w,
                    uploadStatus: uploadStatus ?? w.uploadStatus,
                    driveFileId: originalFileId ?? w.driveFileId,
                    thumbnailUrl: thumbnailUrl ?? w.thumbnailUrl,
                    mediumUrl: mediumUrl ?? w.mediumUrl,
                    originalUrl: originalUrl ?? w.originalUrl,
                  }
                : w
            );
            nextOrderPhotos = nextOrderPhotos.map((o) =>
              o.photoId === ch.recordId || o.id === ch.recordId
                ? {
                    ...o,
                    uploadStatus: uploadStatus ?? o.uploadStatus,
                    driveFileId: originalFileId ?? o.driveFileId,
                    thumbnailUrl: thumbnailUrl ?? o.thumbnailUrl,
                    mediumUrl: mediumUrl ?? o.mediumUrl,
                    originalUrl: originalUrl ?? o.originalUrl,
                  }
                : o
            );
          }
        }
      }

      return {
        ...prev,
        orders: nextOrders,
        shoes: nextShoes,
        assignments: nextAssignments,
        workPhotos: nextWorkPhotos,
        orderPhotos: nextOrderPhotos,
      };
    });
  }, []);

  const triggerDeltaSync = useCallback<ReShoesContextValue['triggerDeltaSync']>(
    async (manual = false, syncTypeOverride) => {
      const token = authTokenRef.current;
      if (!token || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        if (manual) showToast('Perangkat offline. Delta sync menunggu koneksi aktif.', 'warning');
        return { ok: false, changesApplied: 0, latestCursor: lastAppliedDeltaCursorRef.current };
      }

      const startedAt = Date.now();
      try {
        await flushOfflineMutationOutbox({
          getAuthToken: () => authTokenRef.current,
          buildApiUrl,
          onSnapshotApplied: (snap) => applyServerSnapshot(snap as DeltaSnapshotPayload),
        });

        const meta = await getSyncCursorMeta();
        let cursor = Math.max(meta.lastAppliedCursor, lastAppliedDeltaCursorRef.current);
        let changesApplied = 0;
        let bytesTransferred = 0;
        let hasMore = true;
        let guard = 0;

        while (hasMore && guard < 25) {
          guard += 1;
          const res = await fetch(
            buildApiUrl(
              `/api/sync/changes?cursor=${cursor}&limit=200&deviceId=${encodeURIComponent(meta.deviceId)}`
            ),
            {
              headers: { Authorization: `Bearer ${token}` },
            }
          );
          if (!res.ok) {
            throw new Error(`Delta sync HTTP ${res.status}`);
          }
          const rawText = await res.text();
          bytesTransferred += rawText.length;
          const data = JSON.parse(rawText) as {
            changes?: SyncChangeRecord[];
            nextCursor?: number;
            latestCursor?: number;
            hasMore?: boolean;
          };
          const batch = data.changes ?? [];
          if (batch.length > 0) {
            applyDeltaChangesToState(batch);
            changesApplied += batch.length;
          }
          cursor = Math.max(cursor, Number(data.nextCursor ?? data.latestCursor ?? cursor));
          hasMore = Boolean(data.hasMore) && batch.length > 0;
        }

        lastAppliedDeltaCursorRef.current = cursor;
        const durationMs = Math.max(1, Date.now() - startedAt);
        await updateSyncCursorMeta({
          lastAppliedCursor: cursor,
          lastSyncAt: Date.now(),
          lastDurationMs: durationMs,
          lastBytesTransferred: bytesTransferred,
        });

        const statusNow = await getOfflineSyncEngineStatus();
        await fetch(buildApiUrl('/api/sync/acknowledge'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            deviceId: meta.deviceId,
            cursor,
            durationMs,
            bytesTransferred,
            connectionStatus: 'ONLINE',
            pendingLocalChanges: statusNow.pendingMutationsCount,
            pendingMediaUploads:
              statusNow.mediaQueueCounts.waitingUpload +
              statusNow.mediaQueueCounts.uploading +
              statusNow.mediaQueueCounts.retrying,
            failedMediaUploads: statusNow.mediaQueueCounts.failed,
            syncType: syncTypeOverride ?? (manual ? 'MANUAL' : 'INCREMENTAL'),
            changesCount: changesApplied,
          }),
        }).catch(() => undefined);

        void processAsyncMediaUploadQueue({
          getAuthToken: () => authTokenRef.current,
          buildApiUrl,
          onPhotoReadyForCloud: (payload) => commitCloudPhotoRef.current?.(payload),
          onAssetCompleted: ({ snapshot }) => {
            if (snapshot) applyServerSnapshot(snapshot as DeltaSnapshotPayload);
          },
        });

        setLastSyncedAt(Date.now());
        if (manual) {
          showToast(
            changesApplied > 0
              ? `Delta Sync selesai: ${changesApplied} perubahan diterapkan (cursor #${cursor}, ${durationMs} ms).`
              : `Data sudah sinkron pada cursor #${cursor} (${durationMs} ms).`,
            'success'
          );
        }
        return { ok: true, changesApplied, latestCursor: cursor };
      } catch (err) {
        if (manual) {
          showToast(err instanceof Error ? err.message : 'Delta sync gagal.', 'error');
        }
        return { ok: false, changesApplied: 0, latestCursor: lastAppliedDeltaCursorRef.current };
      }
    },
    [applyDeltaChangesToState, applyServerSnapshot, buildApiUrl, showToast]
  );

  const commitCloudPhotoToFirestore = useCallback(
    async (payload: {
      item: MediaUploadQueueItem;
      mediumDataUrl: string;
      thumbnailDataUrl: string;
      firebaseUrls?: { thumbnailUrl: string | null; mediumUrl: string | null; originalUrl: string | null };
      storagePaths?: { thumbnailPath: string; mediumPath: string; originalPath: string };
      storageBucket?: string | null;
      storageProvider?: MediaStorageProvider;
    }): Promise<boolean> => {
      const { item, firebaseUrls, storagePaths, storageBucket, mediumDataUrl, thumbnailDataUrl } = payload;
      const resolvedProvider: MediaStorageProvider = payload.storageProvider ?? item.storageProvider ?? 'FIREBASE_STORAGE';
      const thumbUrl = firebaseUrls?.thumbnailUrl ?? item.thumbnailUrl ?? null;
      const medUrl = firebaseUrls?.mediumUrl ?? item.mediumUrl ?? null;
      const origUrl = firebaseUrls?.originalUrl ?? item.originalUrl ?? null;

      if (
        resolvedProvider === 'FIREBASE_STORAGE' &&
        (!isFirebaseStorageDownloadUrl(thumbUrl) ||
          !isFirebaseStorageDownloadUrl(medUrl) ||
          !isFirebaseStorageDownloadUrl(origUrl))
      ) {
        return false;
      }

      const compactInlinePreview =
        mediumDataUrl && mediumDataUrl.startsWith('data:image/') && mediumDataUrl.length <= 450_000
          ? mediumDataUrl
          : thumbnailDataUrl && thumbnailDataUrl.startsWith('data:image/') && thumbnailDataUrl.length <= 450_000
            ? thumbnailDataUrl
            : '';

      const actorNow = stateRef.current.members.find((m) => m.id === stateRef.current.activeMemberId && m.active);
      const now = Date.now();
      const verifiedAt = item.verifiedAt ?? now;
      const resolvedBucket = storageBucket ?? item.storageBucket ?? null;
      const thumbPath = storagePaths?.thumbnailPath ?? item.thumbnailPath ?? null;
      const medPath = storagePaths?.mediumPath ?? item.mediumPath ?? null;
      const origPath = storagePaths?.originalPath ?? item.originalPath ?? null;

      if (item.entityKind === 'WORK_PHOTO') {
        const existing = stateRef.current.workPhotos.find(
          (wp) => wp.id === item.photoId || wp.photoId === item.photoId
        );
        const assignment = stateRef.current.assignments.find(
          (a) => a.id === (item.assignmentId || existing?.assignmentId)
        );
        const localOrServerDisplayUrl = medUrl || origUrl || compactInlinePreview;
        const workItem: WorkPhoto = {
          ...(existing ?? {
            id: item.photoId,
            photoId: item.photoId,
            assignmentId: item.assignmentId || '',
            shoeId: item.shoeId ?? null,
            shoeCode: assignment?.shoeCode ?? null,
            photoType: (item.stageType as PhotoType) || 'PROCESS',
            caption: item.caption ?? null,
            uploadedById: actorNow?.id ?? item.createdBy ?? 'system',
            uploadedByName: actorNow?.displayName ?? 'Teknisi',
            fileSizeBytes: item.fileSize,
            version: 1,
            createdAt: item.createdAt,
          }),
          id: item.photoId,
          photoId: item.photoId,
          assignmentId: item.assignmentId || existing?.assignmentId || '',
          shoeId: item.shoeId ?? existing?.shoeId ?? null,
          shoeCode: existing?.shoeCode ?? assignment?.shoeCode ?? null,
          photoType: (item.stageType as PhotoType) || existing?.photoType || 'PROCESS',
          imageDataUrl: localOrServerDisplayUrl,
          thumbnailUrl: thumbUrl,
          mediumUrl: medUrl,
          originalUrl: origUrl,
          thumbnailPath: thumbPath,
          mediumPath: medPath,
          originalPath: origPath,
          storageProvider: resolvedProvider,
          storageBucket: resolvedBucket,
          checksumSha256: item.checksumSha256,
          mimeType: item.mimeType,
          imageWidth: item.imageWidth,
          imageHeight: item.imageHeight,
          sourcePlatform: item.sourcePlatform ?? null,
          verifiedAt,
          uploadStatus: 'COMPLETED',
          fileSizeBytes: item.fileSize,
          updatedAt: now,
        };
        const firestoreDocCandidate: WorkPhoto =
          resolvedProvider === 'FIREBASE_STORAGE'
            ? workItem
            : { ...workItem, imageDataUrl: compactInlinePreview || localOrServerDisplayUrl };
        const ok = await pushPhotoToFirestoreImmediately({ kind: 'WORK', item: firestoreDocCandidate });
        if (ok || resolvedProvider === 'SERVER_DURABLE') {
          setState((prev) => ({
            ...prev,
            workPhotos: mergeById(prev.workPhotos, [workItem], { prepend: true }),
          }));
          if (ok) firestoreDirtyRef.current = true;
        }
        return resolvedProvider === 'SERVER_DURABLE' ? true : ok;
      }

      const existingOrder = stateRef.current.orderPhotos.find(
        (op) => op.id === item.photoId || op.photoId === item.photoId
      );
      const localOrServerDisplayUrl = medUrl || origUrl || compactInlinePreview;
      const orderItem: OrderPhoto = {
        ...(existingOrder ?? {
          id: item.photoId,
          photoId: item.photoId,
          orderId: item.orderId,
          shoeId: item.shoeId ?? null,
          docType: (item.stageType as OrderPhotoDocType) || 'INITIAL_CONDITION',
          isPrimary: false,
          caption: item.caption ?? 'Dokumentasi Order',
          uploadedById: actorNow?.id ?? item.createdBy ?? 'system',
          uploadedByName: actorNow?.displayName ?? 'Admin',
          fileSizeBytes: item.fileSize,
          version: 1,
          createdAt: item.createdAt,
        }),
        id: item.photoId,
        photoId: item.photoId,
        orderId: item.orderId || existingOrder?.orderId || '',
        shoeId: item.shoeId ?? existingOrder?.shoeId ?? null,
        docType: (item.stageType as OrderPhotoDocType) || existingOrder?.docType || 'INITIAL_CONDITION',
        imageDataUrl: localOrServerDisplayUrl,
        thumbnailUrl: thumbUrl,
        mediumUrl: medUrl,
        originalUrl: origUrl,
        thumbnailPath: thumbPath,
        mediumPath: medPath,
        originalPath: origPath,
        storageProvider: resolvedProvider,
        storageBucket: resolvedBucket,
        checksumSha256: item.checksumSha256,
        mimeType: item.mimeType,
        imageWidth: item.imageWidth,
        imageHeight: item.imageHeight,
        sourcePlatform: item.sourcePlatform ?? null,
        verifiedAt,
        uploadStatus: 'COMPLETED',
        fileSizeBytes: item.fileSize,
        updatedAt: now,
      };
      const firestoreDocCandidate: OrderPhoto =
        resolvedProvider === 'FIREBASE_STORAGE'
          ? orderItem
          : { ...orderItem, imageDataUrl: compactInlinePreview || localOrServerDisplayUrl };
      const ok = await pushPhotoToFirestoreImmediately({ kind: 'ORDER', item: firestoreDocCandidate });
      if (ok || resolvedProvider === 'SERVER_DURABLE') {
        setState((prev) => ({
          ...prev,
          orderPhotos: mergeById(prev.orderPhotos, [orderItem], { prepend: true }),
        }));
        if (ok) firestoreDirtyRef.current = true;
      }
      return resolvedProvider === 'SERVER_DURABLE' ? true : ok;
    },
    []
  );

  useEffect(() => {
    commitCloudPhotoRef.current = commitCloudPhotoToFirestore;
  }, [commitCloudPhotoToFirestore]);

  const stageAndUploadWorkPhoto = useCallback<ReShoesContextValue['stageAndUploadWorkPhoto']>(
    async (params) => {
      try {
        const staged = await stagePhotoForAsyncUpload({
          file: params.file,
          entityKind: 'WORK_PHOTO',
          transactionId: params.transactionId,
          orderId: params.orderId,
          shoeId: params.shoeId ?? null,
          assignmentId: params.assignmentId,
          stageType: params.photoType,
          caption: params.caption ?? null,
          createdBy: activeMember?.id ?? 'system',
        });

        const now = Date.now();
        const optimisticPhoto: WorkPhoto = {
          id: staged.item.photoId,
          photoId: staged.item.photoId,
          assignmentId: params.assignmentId,
          shoeId: params.shoeId ?? null,
          shoeCode: params.shoeCode ?? null,
          photoType: params.photoType,
          imageDataUrl: staged.localMediumUrl,
          thumbnailUrl: staged.localThumbnailUrl,
          mediumUrl: staged.localMediumUrl,
          originalUrl: staged.localMediumUrl,
          storageProvider: 'FIREBASE_STORAGE',
          uploadStatus: staged.deduplicatedLocally ? staged.item.status : 'WAITING_UPLOAD',
          checksumSha256: staged.item.checksumSha256,
          mimeType: staged.item.mimeType,
          imageWidth: staged.item.imageWidth,
          imageHeight: staged.item.imageHeight,
          caption: params.caption ?? null,
          uploadedById: activeMember?.id ?? 'system',
          uploadedByName: activeMember?.displayName ?? 'Teknisi',
          fileSizeBytes: staged.item.fileSize,
          version: 1,
          updatedAt: now,
          createdAt: now,
        };

        setState((prev) => ({
          ...prev,
          workPhotos: mergeById(prev.workPhotos, [optimisticPhoto], { prepend: true }),
        }));

        // Upload 3-tier strictly to Cloud Storage for Firebase, then commit download URLs + metadata to Firestore
        void processAsyncMediaUploadQueue({
          getAuthToken: () => authTokenRef.current,
          buildApiUrl,
          onPhotoReadyForCloud: commitCloudPhotoToFirestore,
          onAssetCompleted: ({ snapshot }) => {
            firestoreDirtyRef.current = true;
            if (snapshot) applyServerSnapshot(snapshot as DeltaSnapshotPayload);
          },
        });

        showToast(
          staged.deduplicatedLocally
            ? 'Foto identik terdeteksi — menggunakan referensi cache yang sudah ada.'
            : 'Foto disimpan & dijadwalkan unggah otomatis ke Cloud Storage for Firebase.',
          'success'
        );
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal memproses foto bukti kerja.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [activeMember, applyServerSnapshot, buildApiUrl, commitCloudPhotoToFirestore, showToast]
  );

  const stageAndUploadOrderPhotos = useCallback<ReShoesContextValue['stageAndUploadOrderPhotos']>(
    async (params) => {
      if (!params.files || params.files.length === 0) return { ok: true };
      try {
        const optimisticList: OrderPhoto[] = [];
        for (let idx = 0; idx < params.files.length; idx += 1) {
          const entry = params.files[idx];
          const staged = await stagePhotoForAsyncUpload({
            file: entry.file,
            entityKind: 'ORDER_PHOTO',
            transactionId: params.transactionId,
            orderId: params.orderId,
            shoeId: entry.shoeId ?? null,
            assignmentId: null,
            stageType: entry.docType,
            caption: entry.caption ?? null,
            createdBy: activeMember?.id ?? 'system',
          });
          const now = Date.now();
          optimisticList.push({
            id: staged.item.photoId,
            photoId: staged.item.photoId,
            orderId: params.orderId,
            shoeId: entry.shoeId ?? null,
            docType: entry.docType,
            imageDataUrl: staged.localMediumUrl,
            thumbnailUrl: staged.localThumbnailUrl,
            mediumUrl: staged.localMediumUrl,
            originalUrl: staged.localMediumUrl,
            storageProvider: 'FIREBASE_STORAGE',
            uploadStatus: staged.deduplicatedLocally ? staged.item.status : 'WAITING_UPLOAD',
            checksumSha256: staged.item.checksumSha256,
            mimeType: staged.item.mimeType,
            imageWidth: staged.item.imageWidth,
            imageHeight: staged.item.imageHeight,
            isPrimary: idx === 0,
            caption: entry.caption ?? 'Dokumentasi Order',
            uploadedById: activeMember?.id ?? 'system',
            uploadedByName: activeMember?.displayName ?? 'Admin',
            fileSizeBytes: staged.item.fileSize,
            version: 1,
            updatedAt: now,
            createdAt: now,
          });
        }

        setState((prev) => ({
          ...prev,
          orderPhotos: mergeById(prev.orderPhotos, optimisticList, { prepend: true }),
        }));

        // Upload 3-tier strictly to Cloud Storage for Firebase, then commit download URLs + metadata to Firestore
        void processAsyncMediaUploadQueue({
          getAuthToken: () => authTokenRef.current,
          buildApiUrl,
          onPhotoReadyForCloud: commitCloudPhotoToFirestore,
          onAssetCompleted: ({ snapshot }) => {
            firestoreDirtyRef.current = true;
            if (snapshot) applyServerSnapshot(snapshot as DeltaSnapshotPayload);
          },
        });

        showToast(`${optimisticList.length} foto diantrekan unggah ke Cloud Storage for Firebase.`, 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menjadwalkan upload foto order.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [activeMember, applyServerSnapshot, buildApiUrl, commitCloudPhotoToFirestore, showToast]
  );

  const deletePhoto = useCallback<ReShoesContextValue['deletePhoto']>(
    async (params) => {
      const cleanRecordId = (params.recordId || '').trim();
      const cleanPhotoId = (params.photoId || '').trim();
      if (!cleanRecordId && !cleanPhotoId) {
        showToast('ID foto tidak valid.', 'error');
        return { ok: false, error: 'ID foto tidak valid.' };
      }
      const idsToMatch = new Set([cleanRecordId, cleanPhotoId].filter(Boolean));
      const matchesTarget = (p: { id: string; photoId?: string | null }) =>
        idsToMatch.has(p.id) || Boolean(p.photoId && idsToMatch.has(p.photoId));

      // Capture canonical Firebase Storage paths before removing photo records from state
      const matchedOrderPhotos =
        params.entityKind === 'WORK_PHOTO' ? [] : stateRef.current.orderPhotos.filter(matchesTarget);
      const matchedWorkPhotos =
        params.entityKind === 'ORDER_PHOTO' ? [] : stateRef.current.workPhotos.filter(matchesTarget);
      const capturedStoragePaths = Array.from(
        new Set(
          [...matchedOrderPhotos, ...matchedWorkPhotos]
            .flatMap((p) => [p.thumbnailPath, p.mediumPath, p.originalPath])
            .filter((p): p is string => Boolean(p && p.trim()))
        )
      );

      try {
        const res = await fetch(buildApiUrl('/api/photos/delete'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authTokenRef.current ? { Authorization: `Bearer ${authTokenRef.current}` } : {}),
            'x-actor-id': activeMember?.id ?? '',
          },
          body: JSON.stringify({
            entityKind: params.entityKind ?? null,
            recordId: cleanRecordId || null,
            photoId: cleanPhotoId || null,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          deletedPhotoIds?: string[];
          snapshot?: DeltaSnapshotPayload;
        };
        if (!res.ok || !data.ok) {
          const msg = data.error || 'Gagal menghapus foto.';
          showToast(msg, 'error');
          return { ok: false, error: msg };
        }

        if (data.snapshot) {
          applyServerSnapshot(data.snapshot);
        } else {
          setState((prev) => ({
            ...prev,
            orderPhotos: params.entityKind === 'WORK_PHOTO' ? prev.orderPhotos : prev.orderPhotos.filter((p) => !matchesTarget(p)),
            workPhotos: params.entityKind === 'ORDER_PHOTO' ? prev.workPhotos : prev.workPhotos.filter((p) => !matchesTarget(p)),
          }));
        }

        const purgeIds = new Set<string>([
          ...idsToMatch,
          ...(data.deletedPhotoIds ?? []),
          ...matchedOrderPhotos.map((p) => p.photoId || p.id),
          ...matchedWorkPhotos.map((p) => p.photoId || p.id),
        ]);
        await Promise.all(
          Array.from(purgeIds).map(async (pid) => {
            await Promise.allSettled([
              removeCachedMediaBlob(pid),
              removeQueuedMediaUpload(pid),
              deletePhotoFromFirebaseStorage({
                workshopId: DEFAULT_WORKSHOP_ID,
                photoId: pid,
                storagePaths: capturedStoragePaths,
              }),
              deletePhotoFromFirestore(pid),
            ]);
          })
        );
        firestoreDirtyRef.current = true;
        showToast('Foto berhasil dihapus dari Firebase Storage, Firestore, dan semua perangkat.', 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menghubungi server saat menghapus foto.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [activeMember?.id, applyServerSnapshot, buildApiUrl, showToast]
  );

  const retryMediaUploads = useCallback(async () => {
    const count = await retryFailedMediaUploads();
    void processAsyncMediaUploadQueue({
      getAuthToken: () => authTokenRef.current,
      buildApiUrl,
      onPhotoReadyForCloud: commitCloudPhotoToFirestore,
      onAssetCompleted: ({ snapshot }) => {
        if (snapshot) applyServerSnapshot(snapshot as DeltaSnapshotPayload);
      },
    });
    showToast(
      count > 0 ? `${count} antrean upload foto dijadwalkan ulang.` : 'Tidak ada antrean upload foto gagal.',
      count > 0 ? 'info' : 'success'
    );
    return count;
  }, [applyServerSnapshot, buildApiUrl, commitCloudPhotoToFirestore, showToast]);

  const cancelQueuedMediaUpload = useCallback(
    async (photoId: string) => {
      const ok = await cancelPendingMediaUpload(photoId);
      if (ok) showToast('Antrean upload foto dibatalkan.', 'info');
      return ok;
    },
    [showToast]
  );

  const clearLocalMediaCache = useCallback(async () => {
    await clearAllLocalMediaCache();
    showToast('Cache media lokal (IndexedDB LRU) dibersihkan.', 'success');
  }, [showToast]);

  const fetchSyncDashboard = useCallback<ReShoesContextValue['fetchSyncDashboard']>(async () => {
    const res = await apiRequest<{ summary: SyncDashboardSummary }>('/api/sync/dashboard', {
      method: 'GET',
    });
    if (!res.ok || !res.data?.summary) {
      return { ok: false, error: res.error || 'Gagal memuat dashboard monitoring sync.' };
    }
    return { ok: true, summary: res.data.summary };
  }, [apiRequest]);

  // =========================================================================
  // MODUL 1 & 2: HRIS ATTENDANCE, GPS TRACKING & KAS DAPUR ACTIONS
  // =========================================================================

  const fetchHrisKasOverview = useCallback<ReShoesContextValue['fetchHrisKasOverview']>(
    async (monthKey) => {
      const qs = monthKey ? `?monthKey=${encodeURIComponent(monthKey)}` : '';
      const res = await apiRequest<{ slice: Partial<PersistedState> }>(`/api/hris/overview${qs}`, {
        method: 'GET',
      });
      if (!res.ok || !res.data?.slice) {
        return { ok: false, error: res.error || 'Gagal memuat ringkasan HRIS & Kas Dapur.' };
      }
      setState((prev) => ({
        ...prev,
        ...res.data!.slice,
      }));
      return { ok: true };
    },
    [apiRequest],
  );

  const hrisUpdateSettings = useCallback<ReShoesContextValue['hrisUpdateSettings']>(
    async (patch) => {
      const res = await apiRequest<{ attendanceSettings: AttendanceSettings }>('/api/hris/settings', {
        method: 'PUT',
        body: patch,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menyimpan pengaturan HRIS.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Pengaturan absensi & tarif denda diperbarui.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisUpsertWorkSchedule = useCallback<ReShoesContextValue['hrisUpsertWorkSchedule']>(
    async (input) => {
      const res = await apiRequest('/api/hris/schedules', { method: 'POST', body: input });
      if (!res.ok) {
        showToast(res.error || 'Gagal menyimpan jadwal kerja.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Jadwal kerja disimpan.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisAssignWorkSchedule = useCallback<ReShoesContextValue['hrisAssignWorkSchedule']>(
    async (memberId, scheduleId, effectiveFrom) => {
      const res = await apiRequest('/api/hris/schedules/assign', {
        method: 'POST',
        body: { memberId, scheduleId, effectiveFrom },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menetapkan shift karyawan.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Shift karyawan diperbarui.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisUpsertHoliday = useCallback<ReShoesContextValue['hrisUpsertHoliday']>(
    async (input) => {
      const res = await apiRequest('/api/hris/holidays', { method: 'POST', body: input });
      if (!res.ok) {
        showToast(res.error || 'Gagal menyimpan hari libur.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Kalender libur diperbarui.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisDeleteHoliday = useCallback<ReShoesContextValue['hrisDeleteHoliday']>(
    async (holidayId) => {
      const res = await apiRequest(`/api/hris/holidays/${encodeURIComponent(holidayId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menghapus hari libur.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Hari libur dihapus.', 'info');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisCheckIn = useCallback<ReShoesContextValue['hrisCheckIn']>(
    async (input) => {
      const res = await apiRequest<{ record: AttendanceRecord; penalty: AttendancePenalty | null }>(
        '/api/hris/check-in',
        { method: 'POST', body: input },
      );
      if (!res.ok || !res.data?.record) {
        showToast(res.error || 'Gagal mencatat absensi masuk.', 'error');
        return { ok: false, error: res.error };
      }
      const rec = res.data.record;
      const tone = rec.attendanceStatus === 'PRESENT' && rec.checkInGpsStatus === 'VALID' ? 'success' : 'warning';
      showToast(
        rec.lateMinutes > 0
          ? `Absen masuk tercatat (terlambat ${rec.lateMinutes} menit).`
          : 'Absen masuk berhasil tercatat.',
        tone,
      );
      return { ok: true, record: rec, penalty: res.data.penalty };
    },
    [apiRequest, showToast],
  );

  const hrisCheckOut = useCallback<ReShoesContextValue['hrisCheckOut']>(
    async (input) => {
      const res = await apiRequest<{ record: AttendanceRecord }>('/api/hris/check-out', {
        method: 'POST',
        body: input,
      });
      if (!res.ok || !res.data?.record) {
        showToast(res.error || 'Gagal mencatat absen pulang.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Absen pulang berhasil dicatat.', 'success');
      return { ok: true, record: res.data.record };
    },
    [apiRequest, showToast],
  );

  const hrisVerifyAttendance = useCallback<ReShoesContextValue['hrisVerifyAttendance']>(
    async (attendanceId, input) => {
      const res = await apiRequest(`/api/hris/attendance/${encodeURIComponent(attendanceId)}/verify`, {
        method: 'POST',
        body: input,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memverifikasi absensi.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Verifikasi kehadiran disimpan.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisSubmitLeave = useCallback<ReShoesContextValue['hrisSubmitLeave']>(
    async (input) => {
      const res = await apiRequest('/api/hris/leaves', { method: 'POST', body: input });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengirim pengajuan izin/cuti.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Pengajuan izin/cuti berhasil dikirim.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisReviewLeave = useCallback<ReShoesContextValue['hrisReviewLeave']>(
    async (leaveId, decision, reviewNotes) => {
      const res = await apiRequest(`/api/hris/leaves/${encodeURIComponent(leaveId)}/review`, {
        method: 'POST',
        body: { decision, reviewNotes },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memproses izin/cuti.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(
        decision === 'APPROVED' ? 'Izin/cuti disetujui dan kalender kehadiran tersinkron.' : 'Pengajuan izin/cuti ditolak.',
        decision === 'APPROVED' ? 'success' : 'info',
      );
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisSubmitCorrection = useCallback<ReShoesContextValue['hrisSubmitCorrection']>(
    async (input) => {
      const res = await apiRequest('/api/hris/corrections', { method: 'POST', body: input });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengirim koreksi absensi.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Pengajuan koreksi absensi dikirim ke Owner/Admin.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisReviewCorrection = useCallback<ReShoesContextValue['hrisReviewCorrection']>(
    async (correctionId, decision, reviewNotes) => {
      const res = await apiRequest(`/api/hris/corrections/${encodeURIComponent(correctionId)}/review`, {
        method: 'POST',
        body: { decision, reviewNotes },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memproses koreksi absensi.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(
        decision === 'APPROVED' ? 'Koreksi absensi disetujui.' : 'Koreksi absensi ditolak.',
        decision === 'APPROVED' ? 'success' : 'info',
      );
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisDisputePenalty = useCallback<ReShoesContextValue['hrisDisputePenalty']>(
    async (penaltyId, disputeReason) => {
      const res = await apiRequest(`/api/hris/penalties/${encodeURIComponent(penaltyId)}/dispute`, {
        method: 'POST',
        body: { disputeReason },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengajukan keberatan denda.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Keberatan denda dikirim untuk ditinjau Owner.', 'info');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisReviewPenalty = useCallback<ReShoesContextValue['hrisReviewPenalty']>(
    async (penaltyId, input) => {
      const res = await apiRequest(`/api/hris/penalties/${encodeURIComponent(penaltyId)}/review`, {
        method: 'POST',
        body: input,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memproses review denda.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Status denda diperbarui.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisCollectPenaltyToKasDapur = useCallback<ReShoesContextValue['hrisCollectPenaltyToKasDapur']>(
    async (penaltyId, input) => {
      const res = await apiRequest(`/api/hris/penalties/${encodeURIComponent(penaltyId)}/collect`, {
        method: 'POST',
        body: input,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal menyetor denda ke Kas Dapur.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Pembayaran denda dicatat & otomatis masuk ke Kas Dapur.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const hrisScanEodAbsences = useCallback<ReShoesContextValue['hrisScanEodAbsences']>(
    async (targetDateYmd) => {
      const res = await apiRequest<{ flaggedCount: number }>('/api/hris/scan-eod', {
        method: 'POST',
        body: { targetDateYmd },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memindai potensi alpa.', 'error');
        return { ok: false, error: res.error };
      }
      const count = res.data?.flaggedCount ?? 0;
      showToast(
        count > 0 ? `${count} anggota belum check-in ditandai Potensi Alpa.` : 'Semua karyawan terjadwal sudah tercatat hari ini.',
        count > 0 ? 'warning' : 'success',
      );
      return { ok: true, flaggedCount: count };
    },
    [apiRequest, showToast],
  );

  const hrisLockMonth = useCallback<ReShoesContextValue['hrisLockMonth']>(
    async (monthKey, notes) => {
      const res = await apiRequest('/api/hris/lock-month', {
        method: 'POST',
        body: { monthKey, notes },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengunci bulan absensi.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(`Rekap absensi bulan ${monthKey} berhasil dikunci.`, 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const kasDapurUpdateSettings = useCallback<ReShoesContextValue['kasDapurUpdateSettings']>(
    async (patch) => {
      const res = await apiRequest('/api/kas-dapur/settings', { method: 'PUT', body: patch });
      if (!res.ok) {
        showToast(res.error || 'Gagal menyimpan pengaturan Kas Dapur.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Kebijakan Kas Dapur diperbarui.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const kasDapurUpsertCategory = useCallback<ReShoesContextValue['kasDapurUpsertCategory']>(
    async (input) => {
      const res = await apiRequest('/api/kas-dapur/categories', { method: 'POST', body: input });
      if (!res.ok) {
        showToast(res.error || 'Gagal menyimpan kategori Kas Dapur.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Kategori Kas Dapur disimpan.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const kasDapurRecordIncome = useCallback<ReShoesContextValue['kasDapurRecordIncome']>(
    async (input) => {
      const res = await apiRequest('/api/kas-dapur/income', { method: 'POST', body: input });
      if (!res.ok) {
        showToast(res.error || 'Gagal mencatat pemasukan Kas Dapur.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Pemasukan Kas Dapur tercatat.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const kasDapurRecordExpense = useCallback<ReShoesContextValue['kasDapurRecordExpense']>(
    async (input) => {
      const res = await apiRequest('/api/kas-dapur/expense', { method: 'POST', body: input });
      if (!res.ok) {
        showToast(res.error || 'Gagal mencatat pengeluaran Kas Dapur.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Pengeluaran Kas Dapur berhasil dicatat.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const kasDapurSubmitExpenseRequest = useCallback<ReShoesContextValue['kasDapurSubmitExpenseRequest']>(
    async (input) => {
      const res = await apiRequest('/api/kas-dapur/requests', { method: 'POST', body: input });
      if (!res.ok) {
        showToast(res.error || 'Gagal mengirim pengajuan belanja.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Pengajuan belanja dikirim (saldo belum berkurang sampai disetujui).', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const kasDapurReviewExpenseRequest = useCallback<ReShoesContextValue['kasDapurReviewExpenseRequest']>(
    async (requestId, decision, reviewNotes) => {
      const res = await apiRequest(`/api/kas-dapur/requests/${encodeURIComponent(requestId)}/review`, {
        method: 'POST',
        body: { decision, reviewNotes },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memproses pengajuan belanja.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(
        decision === 'APPROVED' ? 'Pengajuan disetujui & pengeluaran langsung diposting.' : 'Pengajuan belanja ditolak.',
        decision === 'APPROVED' ? 'success' : 'info',
      );
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const kasDapurReverseTransaction = useCallback<ReShoesContextValue['kasDapurReverseTransaction']>(
    async (transactionId, reason) => {
      const res = await apiRequest(`/api/kas-dapur/transactions/${encodeURIComponent(transactionId)}/reverse`, {
        method: 'POST',
        body: { reason },
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal membuat jurnal reversal.', 'error');
        return { ok: false, error: res.error };
      }
      showToast('Jurnal koreksi/reversal berhasil dicatat tanpa menghapus histori.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

  const kasDapurReconcileMonth = useCallback<ReShoesContextValue['kasDapurReconcileMonth']>(
    async (input) => {
      const res = await apiRequest('/api/kas-dapur/reconcile', { method: 'POST', body: input });
      if (!res.ok) {
        showToast(res.error || 'Gagal menyimpan rekonsiliasi Kas Dapur.', 'error');
        return { ok: false, error: res.error };
      }
      showToast(input.lockPeriod ? 'Rekonsiliasi disimpan & periode dikunci.' : 'Rekonsiliasi kas fisik disimpan.', 'success');
      return { ok: true };
    },
    [apiRequest, showToast],
  );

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
      cloudRestoreMode,
      isResumingSession,
      cloudRestoringBoot,
      cloudPreview,
      syncNowToFirestore,
      restoreFromFirestoreCloud,
      refreshFirestoreSummary,
      driveStagingStatus,
      setAutoPushDriveEnabled,
      connectGoogleDriveForSync,
      pushIndexedDbStagingToDrive,
      syncIndexedDbWithDrive,
      refreshDriveStagingStatus,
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
      unclaimAssignment,
      uploadWorkPhoto,
      submitToQc,
      reassignAssignment,
      processQcInspection,
      supervisorOverrideQueue,
      supervisorHoldRelease,
      ownerUnlockQueueTask,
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
      deleteServiceTemplate,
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
      upsertCashAccount,
      recordCashTransaction,
      createFinancialBudget,
      approveFinancialBudget,
      reviseFinancialBudget,
      updateTechScoreWeights,
      updateCapacityConfig,
      upsertBomRecipe,
      deleteBomRecipe,
      reverseMaterialConsumption,
      adjustMaterialConsumptionActual,
      upsertSopTemplate,
      recordSopExecution,
      verifySopExecutionQc,
      saveSopDocument,
      deleteSopDocument,
      createDeliveryJob,
      updateDeliveryJobStatus,
      updateLoyaltyConfig,
      adjustOrRedeemLoyaltyPoints,
      createCustomerFeedback,
      moderateCustomerFeedback,
      createReferralRecord,
      rewardOrRejectReferral,
      scanBiAnomalies,
      updateAnomalyStatus,
      runOwnerCopilot,
      runAiShoeAssessment,
      approveAiShoeAssessment,
      fetchMarketingOverview,
      runMarketingResearch,
      fetchMarketingEconomicAnalyses,
      runMarketingEconomicFrameworkResearch,
      generateMarketingAiVisual,
      scanMarketingTriggers,
      verifyMarketingSourceUrl,
      decideMarketingRecommendation,
      upsertMarketingCampaign,
      upsertMarketingExperiment,
      updateMarketingSettings,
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
      offlineSyncStatus,
      stageAndUploadWorkPhoto,
      stageAndUploadOrderPhotos,
      retryMediaUploads,
      cancelQueuedMediaUpload,
      deletePhoto,
      clearLocalMediaCache,
      triggerDeltaSync,
      fetchSyncDashboard,
      fetchHrisKasOverview,
      hrisUpdateSettings,
      hrisUpsertWorkSchedule,
      hrisAssignWorkSchedule,
      hrisUpsertHoliday,
      hrisDeleteHoliday,
      hrisCheckIn,
      hrisCheckOut,
      hrisVerifyAttendance,
      hrisSubmitLeave,
      hrisReviewLeave,
      hrisSubmitCorrection,
      hrisReviewCorrection,
      hrisDisputePenalty,
      hrisReviewPenalty,
      hrisCollectPenaltyToKasDapur,
      hrisScanEodAbsences,
      hrisLockMonth,
      kasDapurUpdateSettings,
      kasDapurUpsertCategory,
      kasDapurRecordIncome,
      kasDapurRecordExpense,
      kasDapurSubmitExpenseRequest,
      kasDapurReviewExpenseRequest,
      kasDapurReverseTransaction,
      kasDapurReconcileMonth,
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
      cloudRestoreMode,
      isResumingSession,
      cloudRestoringBoot,
      cloudPreview,
      syncNowToFirestore,
      restoreFromFirestoreCloud,
      refreshFirestoreSummary,
      driveStagingStatus,
      setAutoPushDriveEnabled,
      connectGoogleDriveForSync,
      pushIndexedDbStagingToDrive,
      syncIndexedDbWithDrive,
      refreshDriveStagingStatus,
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
      unclaimAssignment,
      uploadWorkPhoto,
      submitToQc,
      reassignAssignment,
      processQcInspection,
      supervisorOverrideQueue,
      supervisorHoldRelease,
      ownerUnlockQueueTask,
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
      deleteServiceTemplate,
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
      upsertCashAccount,
      recordCashTransaction,
      createFinancialBudget,
      approveFinancialBudget,
      reviseFinancialBudget,
      updateTechScoreWeights,
      updateCapacityConfig,
      upsertBomRecipe,
      deleteBomRecipe,
      reverseMaterialConsumption,
      adjustMaterialConsumptionActual,
      upsertSopTemplate,
      recordSopExecution,
      verifySopExecutionQc,
      saveSopDocument,
      deleteSopDocument,
      createDeliveryJob,
      updateDeliveryJobStatus,
      updateLoyaltyConfig,
      adjustOrRedeemLoyaltyPoints,
      createCustomerFeedback,
      moderateCustomerFeedback,
      createReferralRecord,
      rewardOrRejectReferral,
      scanBiAnomalies,
      updateAnomalyStatus,
      runOwnerCopilot,
      runAiShoeAssessment,
      approveAiShoeAssessment,
      fetchMarketingOverview,
      runMarketingResearch,
      fetchMarketingEconomicAnalyses,
      runMarketingEconomicFrameworkResearch,
      generateMarketingAiVisual,
      scanMarketingTriggers,
      verifyMarketingSourceUrl,
      decideMarketingRecommendation,
      upsertMarketingCampaign,
      upsertMarketingExperiment,
      updateMarketingSettings,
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
      offlineSyncStatus,
      stageAndUploadWorkPhoto,
      stageAndUploadOrderPhotos,
      retryMediaUploads,
      cancelQueuedMediaUpload,
      deletePhoto,
      clearLocalMediaCache,
      triggerDeltaSync,
      fetchSyncDashboard,
      fetchHrisKasOverview,
      hrisUpdateSettings,
      hrisUpsertWorkSchedule,
      hrisAssignWorkSchedule,
      hrisUpsertHoliday,
      hrisDeleteHoliday,
      hrisCheckIn,
      hrisCheckOut,
      hrisVerifyAttendance,
      hrisSubmitLeave,
      hrisReviewLeave,
      hrisSubmitCorrection,
      hrisReviewCorrection,
      hrisDisputePenalty,
      hrisReviewPenalty,
      hrisCollectPenaltyToKasDapur,
      hrisScanEodAbsences,
      hrisLockMonth,
      kasDapurUpdateSettings,
      kasDapurUpsertCategory,
      kasDapurRecordIncome,
      kasDapurRecordExpense,
      kasDapurSubmitExpenseRequest,
      kasDapurReviewExpenseRequest,
      kasDapurReverseTransaction,
      kasDapurReconcileMonth,
    ]
  );

  return <ReShoesContext.Provider value={value}>{children}</ReShoesContext.Provider>;
};

export function useReShoes(): ReShoesContextValue {
  const ctx = useContext(ReShoesContext);
  if (!ctx) throw new Error('useReShoes must be used inside ReShoesProvider');
  return ctx;
}
