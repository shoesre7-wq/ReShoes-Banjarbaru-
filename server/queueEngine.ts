import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  createDefaultBackupSettings,
  createDefaultOwnerTarget,
  createDefaultPrinterSettings,
  createDefaultServiceTemplates,
  createDefaultSystemSettings,
  createDefaultTechnicians,
  createDefaultWhatsAppTemplates,
  createDefaultWorkshopMembers,
  DEFAULT_INVENTORY_ITEMS,
  DEFAULT_TECHNICIAN_LEVEL_RATES_RP,
  hasCustomizedMemberDirectory,
  isPlaceholderStaffEmail,
  mergePreservingCustomMemberEmails,
  RESHOES_MASTER_CATALOG,
  WORKSHOP_CLOUD_CONSTANTS,
} from '../src/data/masterData.ts';
import { detectFinancialAnomalies } from '../src/domain/biFinancialServices.ts';
import { resolveLoyaltyTier } from '../src/domain/biCustomerAiServices.ts';
import { parseAndValidateGoogleDriveUrl } from '../src/utils/googleDriveSop.ts';
import { APP_ROLE_LABELS, OPEX_CATEGORIES } from '../src/types/models.ts';
import {
  EnterpriseSyncMediaEngine,
  type ClientDeltaMutation,
  type ClientDeltaPushResult,
  type MediaBinaryResult,
  type SaveMediaResult,
} from './syncAndMediaEngine.ts';
import { HrisAndKasDapurEngine, HrisKasError } from './hrisAndKasDapurEngine.ts';
import { MediaGovernanceEngine } from './mediaGovernanceEngine.ts';
import {
  buildOrderCompletedAgentMessage,
  createDefaultWhatsAppAgentConfig,
  normalizeE164Phone,
  type InboundOrderMatch,
  type WhatsAppWebhookStatusEvent,
} from './whatsappBusinessAgent.ts';
import type {
  AiShoeAssessment,
  AnomalyAlert,
  AnomalyAlertStatus,
  AppRole,
  AppScreenId,
  ArchiveBatch,
  AssignmentStatus,
  AttendanceCorrectionRequest,
  AttendanceCorrectionType,
  AttendanceLeaveRequest,
  AttendanceLocationLog,
  AttendanceMonthlySummary,
  AttendancePenalty,
  AttendancePenaltyPayment,
  AttendanceRateChangeLog,
  AttendanceRecord,
  AttendanceSettings,
  AttendanceStatus,
  AuditLog,
  BackupMediaPayloadEntry,
  BackupPhotoInventorySummary,
  BackupPhotoResolutionMode,
  BackupSettings,
  BiOutboxEvent,
  BomConsumptionPolicy,
  PortableBackupManifest,
  BudgetPeriodType,
  BudgetRevision,
  BudgetStatus,
  BudgetTargetType,
  CapacityConfig,
  CashAccount,
  CashAccountType,
  CashTransaction,
  CashTransactionCategory,
  CashTransactionDirection,
  Customer,
  CustomerFeedback,
  CustomerMembership,
  DeliveryCourierType,
  DeliveryJob,
  DeliveryJobStatus,
  DeliveryStatusHistoryItem,
  FeedbackComplaintCategory,
  FeedbackResolutionStatus,
  FinancialAdjustment,
  FinancialBudget,
  FinancialPeriodSnapshot,
  GoogleSyncLog,
  HoldRequest,
  HolidayCalendarItem,
  InventoryItem,
  InventoryMovement,
  KasDapurAttachment,
  KasDapurCategory,
  KasDapurDirection,
  KasDapurExpenseRequest,
  KasDapurReconciliation,
  KasDapurSettings,
  KasDapurTransaction,
  LeaveRequestType,
  LoyaltyConfig,
  LoyaltyTransaction,
  MarketingAgentLog,
  MarketingAgentSettings,
  MarketingCampaignDraft,
  MarketingCampaignStatus,
  MarketingChannelType,
  MarketingEconomicFrameworkReport,
  MarketingExperiment,
  MarketingExperimentStatus,
  MarketingInsight,
  MarketingRecommendation,
  MarketingRecommendationStatus,
  MarketingReport,
  MarketingResearchJob,
  MarketingResearchSource,
  MarketingSourceVerificationStatus,
  MasterServiceItem,
  MaterialConsumptionRecord,
  MediaAsset,
  NewShoeInput,
  OperatingExpense,
  OpexCategoryCode,
  OpexStatus,
  Order,
  OrderEntityType,
  OrderPaymentStatus,
  OrderPhoto,
  OrderPhotoDocType,
  OrderStatus,
  OrderUpdateInput,
  OtherFinancialEntry,
  OtherFinancialType,
  OwnerFinancialTarget,
  PairInventoryUsage,
  PairInventoryUsageStatus,
  Partner,
  PaymentTransaction,
  Payroll,
  PayrollPayment,
  PayrollStatus,
  PenaltyPaymentMethod,
  PhotoType,
  PosOrderBillingInput,
  PrinterReceiptSettings,
  ProductionAuditLog,
  ProductionNotification,
  ProductionNotificationType,
  ProductionQueueOverride,
  QcInspection,
  ReferralRecord,
  ReworkDefectCategory,
  ReworkRecord,
  ServiceCode,
  ServiceMaterialRecipe,
  ServiceTemplate,
  Shoe,
  ShoeQueueStatus,
  ShoeServiceLine,
  ShoeStageEditItem,
  ShoeStatus,
  SopDocumentCategory,
  SopExecutionCheckResult,
  SopExecutionRecord,
  SopLibraryDocument,
  SopLibraryDocumentInput,
  SopTemplate,
  StageProgressHistory,
  SystemSettings,
  TechScoreWeights,
  Technician,
  TechnicianEarning,
  TechnicianLevelCode,
  WagePolicyMethod,
  WhatsAppAgentConfig,
  WhatsAppAgentOrderItem,
  WhatsAppDeliveryStatus,
  WhatsAppMessageLog,
  WhatsAppTemplate,
  WhatsAppTemplateKey,
  WorkAssignment,
  WorkPhoto,
  WorkSchedule,
  WorkScheduleAssignment,
  WorkshopInvite,
  WorkshopMember,
} from '../src/types/models.ts';
export { HrisKasError };
import {
  computeSnapshotFreshness,
  computeStageWagesForTemplateLine,
  currentPeriodMonth,
  generateId,
  resolveInventoryItemIdForShoe,
  resolveTemplateForService,
  scrubDummySimulationFromSnapshot,
  type ComputedStageWage,
  type SnapshotFreshnessMetrics,
} from '../src/utils/formatters.ts';

export interface ServerStateSnapshot {
  settings: SystemSettings;
  members: WorkshopMember[];
  invites: WorkshopInvite[];
  technicians: Technician[];
  templates: ServiceTemplate[];
  catalogItems: MasterServiceItem[];
  inventoryItems: InventoryItem[];
  inventoryMovements: InventoryMovement[];
  customers: Customer[];
  partners: Partner[];
  pairInventoryUsage: PairInventoryUsage[];
  paymentTransactions: PaymentTransaction[];
  holdRequests: HoldRequest[];
  reworkRecords: ReworkRecord[];
  googleSyncLogs: GoogleSyncLog[];
  orders: Order[];
  shoes: Shoe[];
  assignments: WorkAssignment[];
  workPhotos: WorkPhoto[];
  orderPhotos: OrderPhoto[];
  qcInspections: QcInspection[];
  earnings: TechnicianEarning[];
  payrolls: Payroll[];
  payrollPayments: PayrollPayment[];
  adjustments: FinancialAdjustment[];
  archiveBatches: ArchiveBatch[];
  auditLogs: AuditLog[];
  operatingExpenses: OperatingExpense[];
  otherFinancialEntries: OtherFinancialEntry[];
  ownerTarget: OwnerFinancialTarget;
  financialSnapshots: FinancialPeriodSnapshot[];
  printerSettings: PrinterReceiptSettings;
  whatsappTemplates: WhatsAppTemplate[];
  whatsappLogs: WhatsAppMessageLog[];
  whatsappAgentConfig?: WhatsAppAgentConfig;
  stageHistory: StageProgressHistory[];
  notifications: ProductionNotification[];
  queueOverrides: ProductionQueueOverride[];
  productionAuditLogs: ProductionAuditLog[];
  cashAccounts: CashAccount[];
  cashTransactions: CashTransaction[];
  financialBudgets: FinancialBudget[];
  budgetRevisions: BudgetRevision[];
  techScoreWeights: TechScoreWeights;
  capacityConfig: CapacityConfig;
  serviceMaterialRecipes: ServiceMaterialRecipe[];
  materialConsumptionRecords: MaterialConsumptionRecord[];
  sopTemplates: SopTemplate[];
  sopExecutionRecords: SopExecutionRecord[];
  deliveryJobs: DeliveryJob[];
  loyaltyConfig: LoyaltyConfig;
  customerMemberships: CustomerMembership[];
  loyaltyTransactions: LoyaltyTransaction[];
  customerFeedback: CustomerFeedback[];
  referralRecords: ReferralRecord[];
  anomalyAlerts: AnomalyAlert[];
  aiAssessments: AiShoeAssessment[];
  outboxEvents: BiOutboxEvent[];
  marketingResearchJobs: MarketingResearchJob[];
  marketingResearchSources: MarketingResearchSource[];
  marketingReports: MarketingReport[];
  marketingInsights: MarketingInsight[];
  marketingRecommendations: MarketingRecommendation[];
  marketingCampaigns: MarketingCampaignDraft[];
  marketingExperiments: MarketingExperiment[];
  marketingAgentSettings: MarketingAgentSettings;
  marketingAgentLogs: MarketingAgentLog[];
  marketingEconomicAnalyses: MarketingEconomicFrameworkReport[];
  sopDocuments: SopLibraryDocument[];
  // MODUL 1 & 2: HRIS & Kas Dapur
  attendanceSettings: AttendanceSettings;
  attendanceRateHistory: AttendanceRateChangeLog[];
  workSchedules: WorkSchedule[];
  workScheduleAssignments: WorkScheduleAssignment[];
  holidayCalendar: HolidayCalendarItem[];
  attendanceRecords: AttendanceRecord[];
  attendanceLocationLogs: AttendanceLocationLog[];
  attendanceLeaves: AttendanceLeaveRequest[];
  attendanceCorrections: AttendanceCorrectionRequest[];
  attendancePenalties: AttendancePenalty[];
  attendancePenaltyPayments: AttendancePenaltyPayment[];
  attendanceMonthlyLocks: AttendanceMonthlySummary[];
  kasDapurSettings: KasDapurSettings;
  kasDapurCategories: KasDapurCategory[];
  kasDapurTransactions: KasDapurTransaction[];
  kasDapurAttachments: KasDapurAttachment[];
  kasDapurExpenseRequests: KasDapurExpenseRequest[];
  kasDapurReconciliations: KasDapurReconciliation[];
  serverTimestamp: number;
  stateVersion?: number;
  storageEpoch?: string;
  cloudRevision?: number;
  explicitOperationalClearAt?: number;
}

export type PartialStateSnapshot = Partial<ServerStateSnapshot> & {
  serverTimestamp: number;
  stateVersion: number;
  storageEpoch?: string;
  cloudRevision?: number;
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

interface TxDeltaBucket {
  baseStateVersion: number;
  orders: Map<string, Order>;
  shoes: Map<string, Shoe>;
  assignments: Map<string, WorkAssignment>;
  notifications: Map<string, ProductionNotification>;
  stageHistory: StageProgressHistory[];
  queueOverrides: ProductionQueueOverride[];
  productionAuditLogs: ProductionAuditLog[];
  auditLogs: AuditLog[];
  qcInspections: QcInspection[];
  earnings: TechnicianEarning[];
  reworkRecords: ReworkRecord[];
  holdRequests: HoldRequest[];
}

export type SnapshotResponseMode = 'FULL' | 'QUEUE_DELTA';
export type CloudRestoreMode = 'NONE' | 'FULL_REQUIRED' | 'PARTIAL_TECH';

export class QueueEngineError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const MANAGER_ROLES = new Set(['OWNER', 'ADMIN', 'QC_INSPECTOR']);

export const MAX_OPEN_QUEUE_PAIRS = 5;

const CURRENT_APP_SCHEMA_VERSION = 5;
const CURRENT_APP_BUILD_TAG = '2026.12.08-bi';

export class ProductionQueueEngine {
  private db: DatabaseSync;
  private dbFilePath: string;
  private stateVersion = 1;
  private storageEpoch: string;
  private cloudRevision = 0;
  private cachedSessionLookup: { version: number; byId: Map<string, WorkshopMember> } | null = null;
  private kvCache = new Map<string, unknown>();
  private txDelta: TxDeltaBucket | null = null;
  public readonly syncMedia: EnterpriseSyncMediaEngine;
  public readonly mediaGovernance: MediaGovernanceEngine;
  public hrisKas!: HrisAndKasDapurEngine;
  public readonly freshDatabaseOnBoot: boolean;
  public readonly upgradedOnBoot: boolean;
  private needsCloudRestore: boolean;
  private cloudRestoreMode: CloudRestoreMode;

  constructor(dbFilePath?: string) {
    const rawEnvPath = process.env.RESHOES_DB_PATH?.trim();
    const envPath = rawEnvPath && !/^\d+$/.test(rawEnvPath) ? rawEnvPath : '';
    const targetPath =
      dbFilePath ??
      (envPath || path.join(process.cwd(), 'data', 'reshoes_production.db'));
    const fallbackPath = path.join(os.tmpdir(), 'reshoes_data', 'reshoes_production.db');
    let activePath = targetPath;

    const configureAndVerifyWritable = (candidatePath: string): DatabaseSync => {
      if (candidatePath !== ':memory:') {
        fs.mkdirSync(path.dirname(candidatePath), { recursive: true });
        if (!dbFilePath && !envPath && !fs.existsSync(candidatePath)) {
          this.adoptLegacyDatabaseIfPresent(candidatePath);
        }
      }
      let db = new DatabaseSync(candidatePath);
      try {
        if (candidatePath !== ':memory:' && !this.isDatabaseHealthy(db)) {
          this.db = db;
          this.recoverCorruptDatabase(candidatePath);
          db = this.db;
        }
        db.exec('PRAGMA journal_mode = WAL;');
        db.exec('PRAGMA synchronous = NORMAL;');
        db.exec('PRAGMA temp_store = MEMORY;');
        db.exec('PRAGMA cache_size = -16000;');
        db.exec('PRAGMA foreign_keys = ON;');
        this.db = db;
        this.initSchema();
        db.exec(
          "INSERT INTO app_kv (key, value_json, updated_at) VALUES ('__writable_probe__', '1', 0) ON CONFLICT(key) DO UPDATE SET updated_at = 0;"
        );
        return db;
      } catch (innerErr) {
        try {
          db.close();
        } catch {
          // Ignore close failure
        }
        throw innerErr;
      }
    };

    let openedDb: DatabaseSync;
    try {
      openedDb = configureAndVerifyWritable(activePath);
    } catch (err) {
      if (activePath === ':memory:' || dbFilePath) {
        throw err;
      }
      console.warn(
        `[ReShoes DB] Fallback ke ${fallbackPath} karena gagal menulis ke ${activePath}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
      const previousPath = activePath;
      activePath = fallbackPath;
      fs.mkdirSync(path.dirname(activePath), { recursive: true });
      try {
        if (previousPath !== activePath && fs.existsSync(previousPath) && !fs.existsSync(activePath)) {
          fs.copyFileSync(previousPath, activePath);
          fs.chmodSync(activePath, 0o666);
        }
      } catch {
        // Ignore copy error if source cannot be copied
      }
      openedDb = configureAndVerifyWritable(activePath);
    }
    this.dbFilePath = activePath;
    this.db = openedDb;
    this.syncMedia = new EnterpriseSyncMediaEngine(this.db, this.dbFilePath);
    this.mediaGovernance = new MediaGovernanceEngine(this.db, this.syncMedia);
    const persistedVersionRaw = Number(this.getKv<number>('state_version', 1));
    this.stateVersion = Number.isFinite(persistedVersionRaw) && persistedVersionRaw >= 1 ? Math.floor(persistedVersionRaw) : 1;
    const persistedEpoch = this.getKv<string>('storage_epoch', '');
    this.storageEpoch = typeof persistedEpoch === 'string' && persistedEpoch.trim().length > 0
      ? persistedEpoch.trim()
      : generateId('ssot_epoch');
    const persistedCloudRevRaw = Number(this.getKv<number>('cloud_revision', 0));
    this.cloudRevision = Number.isFinite(persistedCloudRevRaw) && persistedCloudRevRaw >= 0 ? Math.floor(persistedCloudRevRaw) : 0;
    const bootNow = Date.now();
    this.setKv('state_version', this.stateVersion, bootNow);
    this.setKv('storage_epoch', this.storageEpoch, bootNow);
    this.setKv('cloud_revision', this.cloudRevision, bootNow);
    const hasSettingsRow = Boolean(this.db.prepare("SELECT 1 FROM app_kv WHERE key = 'settings' LIMIT 1").get());
    const hasAnyOrders = (this.db.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number }).c > 0;
    const hasAnyPins = (this.db.prepare('SELECT COUNT(*) AS c FROM member_pins').get() as { c: number }).c > 0;
    this.freshDatabaseOnBoot = !hasSettingsRow && !hasAnyOrders && !hasAnyPins;
    this.needsCloudRestore = this.freshDatabaseOnBoot;
    this.cloudRestoreMode = this.freshDatabaseOnBoot ? 'FULL_REQUIRED' : 'NONE';
    this.upgradedOnBoot = this.createPreUpdateBackupIfNeeded();
    this.seedDefaultsIfEmpty();
    this.migrateLegacyPinsAndBootstrap();
    this.purgeDummySimulationRecordsOnBoot();
    this.migrateInlineBase64PhotosToMediaStore();
    this.compactDatabaseIfBloated(2 * 1024 * 1024);
  }

  private purgeDummySimulationRecordsOnBoot(): void {
    if (this.freshDatabaseOnBoot) return;
    try {
      const currentSnap = this.getFullSnapshot();
      const { scrubbed, hadDummyRecords } = scrubDummySimulationFromSnapshot(
        currentSnap as unknown as Record<string, unknown>
      );
      if (hadDummyRecords) {
        const pins = this.db
          .prepare('SELECT member_id AS memberId, pin_hash AS pinHash, updated_at AS updatedAt FROM member_pins')
          .all() as Array<{ memberId: string; pinHash: string; updatedAt: number }>;
        this.restoreBackupInternal(
          null,
          {
            snapshot: scrubbed as unknown as Partial<ServerStateSnapshot>,
            pinRecords: pins,
          },
          'Sistem membersihkan otomatis sisa data simulasi dummy'
        );
      }
    } catch {
      // Ignore boot scrub error
    }
  }

  getNeedsCloudRestore(): boolean {
    return this.needsCloudRestore;
  }

  getCloudRestoreMode(): CloudRestoreMode {
    return this.cloudRestoreMode;
  }

  markCloudRestoreResolved(actorId: string | undefined, cloudRevision?: number): void {
    this.requireActor(actorId);
    this.needsCloudRestore = false;
    this.cloudRestoreMode = 'NONE';
    if (typeof cloudRevision === 'number' && Number.isFinite(cloudRevision) && cloudRevision > this.cloudRevision) {
      this.cloudRevision = Math.floor(cloudRevision);
      this.setKv('cloud_revision', this.cloudRevision, Date.now());
    }
  }

  getStateVersion(): number {
    return this.stateVersion;
  }

  getStorageEpoch(): string {
    return this.storageEpoch;
  }

  getCloudRevision(): number {
    return this.cloudRevision;
  }

  getExplicitOperationalClearAt(): number {
    return this.getKv<number>('explicit_operational_clear_at', 0) || 0;
  }

  getSnapshotFreshness(): SnapshotFreshnessMetrics {
    const snap = this.getFullSnapshot();
    return computeSnapshotFreshness(snap as unknown as Record<string, unknown>, {
      stateVersion: this.stateVersion,
      cloudRevision: this.cloudRevision,
      savedAt: snap.serverTimestamp,
      explicitOperationalClearAt: this.getExplicitOperationalClearAt(),
    });
  }

  getActiveMemberForSession(memberId: string): { member: WorkshopMember | null; hasActiveOwner: (ownerId: string) => boolean } {
    if (!this.cachedSessionLookup || this.cachedSessionLookup.version !== this.stateVersion) {
      const members = this.getKv<WorkshopMember[]>('members', createDefaultWorkshopMembers());
      const byId = new Map<string, WorkshopMember>();
      for (const m of members) {
        if (m.active) {
          const { pinCode: _omit, ...rest } = m;
          void _omit;
          byId.set(m.id, rest as WorkshopMember);
        }
      }
      this.cachedSessionLookup = { version: this.stateVersion, byId };
    }
    const byId = this.cachedSessionLookup.byId;
    return {
      member: byId.get(memberId) ?? null,
      hasActiveOwner: (ownerId: string) => {
        const owner = byId.get(ownerId);
        return Boolean(owner && owner.role === 'OWNER' && owner.active);
      },
    };
  }

  getAppBuildTag(): string {
    return CURRENT_APP_BUILD_TAG;
  }

  private isDatabaseHealthy(db: DatabaseSync): boolean {
    try {
      const rows = db.prepare('PRAGMA integrity_check').all() as Array<{ integrity_check?: string }>;
      if (rows.length !== 1 || rows[0]?.integrity_check !== 'ok') {
        return false;
      }
      const tables = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as Array<{ name: string }>;
      const tableNames = new Set(tables.map((t) => t.name));
      if (tableNames.has('app_kv')) {
        db.prepare('SELECT key FROM app_kv LIMIT 1').get();
      }
      return true;
    } catch {
      return false;
    }
  }

  private findHealthyBackupFile(targetPath: string): string | null {
    const dirs = [
      path.join(path.dirname(targetPath), 'backups'),
      path.join(process.cwd(), 'backups'),
    ];
    const candidates: Array<{ full: string; mtime: number; isPreClear: boolean }> = [];
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) continue;
      try {
        for (const name of fs.readdirSync(dir)) {
          if (!name.endsWith('.db')) continue;
          const full = path.join(dir, name);
          const stat = fs.statSync(full);
          candidates.push({
            full,
            mtime: stat.mtimeMs,
            isPreClear: name.includes('pre_clear_operational'),
          });
        }
      } catch {
        // Ignore unreadable backup dir
      }
    }
    // Prefer non-pre_clear backups first (unless only pre_clear exists), newest first
    candidates.sort((a, b) => {
      if (a.isPreClear !== b.isPreClear) return a.isPreClear ? 1 : -1;
      return b.mtime - a.mtime;
    });

    for (const item of candidates) {
      try {
        const probe = new DatabaseSync(item.full, { readOnly: true });
        try {
          if (!this.isDatabaseHealthy(probe)) continue;
          const pinsCount = (probe.prepare('SELECT COUNT(*) AS c FROM member_pins').get() as { c: number }).c;
          const ordersCount = (probe.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number }).c;
          if (pinsCount > 0 || ordersCount > 0) {
            return item.full;
          }
        } finally {
          probe.close();
        }
      } catch {
        // Ignore unreadable candidate
      }
    }
    return null;
  }

  private recoverCorruptDatabase(targetPath: string): void {
    try {
      this.db.close();
    } catch {
      // Ignore close error
    }
    const stamp = Date.now();
    for (const suffix of ['', '-wal', '-shm']) {
      const f = `${targetPath}${suffix}`;
      if (fs.existsSync(f)) {
        try {
          fs.renameSync(f, `${f}.corrupt_${stamp}`);
        } catch {
          try {
            fs.unlinkSync(f);
          } catch {
            // Ignore cleanup failure
          }
        }
      }
    }
    const backup = this.findHealthyBackupFile(targetPath);
    if (backup) {
      fs.copyFileSync(backup, targetPath);
    }
    this.db = new DatabaseSync(targetPath);
  }

  private adoptLegacyDatabaseIfPresent(targetPath: string): void {
    const candidates = [
      path.join(process.cwd(), 'reshoes_production.db'),
      path.join(process.cwd(), '1111111'),
      path.join(process.cwd(), '11111'),
    ];
    for (const candidate of candidates) {
      if (candidate === targetPath || !fs.existsSync(candidate)) continue;
      try {
        const probe = new DatabaseSync(candidate, { readOnly: true });
        let canAdopt = false;
        try {
          if (this.isDatabaseHealthy(probe)) {
            const ordersCount = (probe.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number }).c;
            const pinsCount = (probe.prepare('SELECT COUNT(*) AS c FROM member_pins').get() as { c: number }).c;
            canAdopt = ordersCount > 0 || pinsCount > 0;
          }
        } finally {
          probe.close();
        }
        if (canAdopt) {
          fs.copyFileSync(candidate, targetPath);
          try {
            fs.chmodSync(targetPath, 0o666);
          } catch {
            // Ignore chmod warning
          }
          return;
        }
      } catch {
        // Ignore unreadable or corrupt legacy file
      }
    }
    const backup = this.findHealthyBackupFile(targetPath);
    if (backup) {
      fs.copyFileSync(backup, targetPath);
      try {
        fs.chmodSync(targetPath, 0o666);
      } catch {
        // Ignore chmod warning
      }
    }
  }

  close(): void {
    this.db.close();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS app_kv (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        order_number TEXT NOT NULL UNIQUE,
        created_at INTEGER NOT NULL,
        status TEXT NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS shoes (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        shoe_code TEXT NOT NULL UNIQUE,
        service_code TEXT NOT NULL,
        global_queue_seq INTEGER NOT NULL,
        queue_status TEXT NOT NULL DEFAULT 'ACTIVE',
        archived INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_shoes_global_seq ON shoes(global_queue_seq ASC, created_at ASC);

      CREATE TABLE IF NOT EXISTS work_assignments (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        shoe_id TEXT NOT NULL REFERENCES shoes(id) ON DELETE CASCADE,
        service_code TEXT NOT NULL,
        stage_code TEXT NOT NULL,
        stage_queue_key TEXT NOT NULL,
        stage_order INTEGER NOT NULL,
        queue_number INTEGER NOT NULL,
        status TEXT NOT NULL,
        technician_id TEXT,
        archived INTEGER NOT NULL DEFAULT 0,
        deadline_millis INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_assignments_stage_fifo
        ON work_assignments(stage_queue_key, status, queue_number ASC, created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_assignments_shoe_seq
        ON work_assignments(shoe_id, stage_order ASC);

      CREATE TABLE IF NOT EXISTS production_stage_history (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        shoe_id TEXT NOT NULL,
        assignment_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS production_queue_overrides (
        id TEXT PRIMARY KEY,
        work_order_id TEXT NOT NULL,
        stage_id TEXT NOT NULL,
        old_queue_number INTEGER NOT NULL,
        new_queue_number INTEGER NOT NULL,
        supervisor_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        work_order_id TEXT NOT NULL,
        notification_type TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        idempotency_key TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL,
        UNIQUE(user_id, idempotency_key)
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

      CREATE TABLE IF NOT EXISTS production_audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS qc_inspections (
        id TEXT PRIMARY KEY,
        assignment_id TEXT NOT NULL,
        shoe_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS technician_earnings (
        id TEXT PRIMARY KEY,
        assignment_id TEXT NOT NULL UNIQUE,
        technician_id TEXT NOT NULL,
        period_month TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS idempotency_keys (
        key TEXT PRIMARY KEY,
        action TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        response_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS member_pins (
        member_id TEXT PRIMARY KEY,
        pin_hash TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bi_outbox_events (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );
    `);

    this.hrisKas = new HrisAndKasDapurEngine(this.db, {
      getMembers: () => this.getKv<WorkshopMember[]>('members', []),
      notifyUser: (params) => this.emitNotification(params),
      notifyManagers: (params) => this.notifyManagers(params),
      insertAuditLog: (actor, action, entityType, entityId, details, extra) =>
        this.insertAuditLog(actor, action, entityType, entityId, details, extra),
    });
    this.hrisKas.initSchema();
  }

  private hashPin(pin: string): string {
    const salt = randomBytes(16).toString('hex');
    const derived = scryptSync(pin, salt, 32).toString('hex');
    return `${salt}:${derived}`;
  }

  private verifyPinHash(pin: string, storedHash: string): boolean {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return false;
    const [salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    try {
      const actualBuf = scryptSync(pin, salt, 32);
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (actualBuf.length !== expectedBuf.length) return false;
      return timingSafeEqual(actualBuf, expectedBuf);
    } catch {
      return false;
    }
  }

  private migrateLegacyPinsAndBootstrap(): void {
    const now = Date.now();
    const members = this.getKv<WorkshopMember[]>('members', []);
    let changed = false;
    const cleanedMembers = members.map((m) => {
      if (m.pinCode && m.pinCode.trim()) {
        const existing = this.db.prepare('SELECT member_id FROM member_pins WHERE member_id = ?').get(m.id);
        if (!existing) {
          this.db
            .prepare('INSERT INTO member_pins (member_id, pin_hash, updated_at) VALUES (?, ?, ?)')
            .run(m.id, this.hashPin(m.pinCode.trim()), now);
        }
        changed = true;
      }
      if ('pinCode' in m) {
        changed = true;
      }
      const { pinCode: _omit, ...rest } = m;
      void _omit;
      return rest as WorkshopMember;
    });

    const bootstrapPin = (process.env.RESHOES_OWNER_BOOTSTRAP_PIN ?? '').trim();
    if (/^\d{4,8}$/.test(bootstrapPin)) {
      const owner = cleanedMembers.find((m) => m.role === 'OWNER' && m.active);
      if (owner) {
        const existing = this.db.prepare('SELECT member_id FROM member_pins WHERE member_id = ?').get(owner.id);
        if (!existing) {
          this.db
            .prepare('INSERT INTO member_pins (member_id, pin_hash, updated_at) VALUES (?, ?, ?)')
            .run(owner.id, this.hashPin(bootstrapPin), now);
        }
      }
    }

    if (changed) {
      this.setKv('members', cleanedMembers, now);
    }
  }

  private sanitizeMembers(members: WorkshopMember[]): WorkshopMember[] {
    const pinRows = this.db.prepare('SELECT member_id, updated_at FROM member_pins').all() as Array<{
      member_id: string;
      updated_at: number;
    }>;
    const pinMap = new Map(pinRows.map((r) => [r.member_id, r.updated_at]));
    return members.map((m) => {
      const { pinCode: _omit, ...rest } = m;
      void _omit;
      const pinUpdatedAt = pinMap.get(m.id) ?? null;
      return {
        ...rest,
        hasPin: pinMap.has(m.id),
        pinUpdatedAt,
      };
    });
  }

  private getKv<T>(key: string, fallback: T): T {
    if (this.kvCache.has(key)) {
      const cached = this.kvCache.get(key);
      return (Array.isArray(cached) ? cached.slice() : cached) as T;
    }
    const row = this.db.prepare('SELECT value_json FROM app_kv WHERE key = ?').get(key) as
      | { value_json: string }
      | undefined;
    if (!row) return fallback;
    try {
      const parsed = JSON.parse(row.value_json) as T;
      this.kvCache.set(key, parsed);
      return (Array.isArray(parsed) ? parsed.slice() : parsed) as T;
    } catch {
      return fallback;
    }
  }

  private setKv(key: string, value: unknown, now = Date.now()): void {
    this.kvCache.set(key, value);
    this.db
      .prepare(
        `INSERT INTO app_kv (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(key, JSON.stringify(value), now);
  }

  private setKvIfMissing(key: string, value: unknown, now = Date.now()): void {
    if (this.kvCache.has(key)) return;
    this.db
      .prepare(
        `INSERT OR IGNORE INTO app_kv (key, value_json, updated_at)
         VALUES (?, ?, ?)`
      )
      .run(key, JSON.stringify(value), now);
    const row = this.db.prepare('SELECT value_json FROM app_kv WHERE key = ?').get(key) as
      | { value_json: string }
      | undefined;
    if (row) {
      try {
        this.kvCache.set(key, JSON.parse(row.value_json));
      } catch {
        // Ignore cache prime error
      }
    }
  }

  isAutoBackupSupabaseEnabled(): boolean {
    const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings());
    return settings.autoBackupSupabase !== false;
  }

  getResolvedBackupSettings(): BackupSettings {
    const now = Date.now();
    const defaults = createDefaultBackupSettings(now);
    const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
    const raw: Partial<BackupSettings> =
      settings.backupSettings && typeof settings.backupSettings === 'object' ? settings.backupSettings : {};
    const validModes: BackupPhotoResolutionMode[] = ['ALL_VARIANTS', 'ORIGINAL_ONLY', 'MEDIUM_COMPACT'];
    const photoResolutionMode: BackupPhotoResolutionMode = validModes.includes(
      raw.photoResolutionMode as BackupPhotoResolutionMode
    )
      ? (raw.photoResolutionMode as BackupPhotoResolutionMode)
      : defaults.photoResolutionMode;
    return {
      includeAllPhotos: raw.includeAllPhotos !== false,
      photoResolutionMode,
      includeOrderAndWorkPhotos: raw.includeOrderAndWorkPhotos !== false,
      includeFinanceReceipts: raw.includeFinanceReceipts !== false,
      includeKasDapurAttachments: raw.includeKasDapurAttachments !== false,
      includeHrisAttendancePhotos: raw.includeHrisAttendancePhotos !== false,
      includePhotosInCheckpoint: raw.includePhotosInCheckpoint !== false,
      includePhotosInDrive: raw.includePhotosInDrive !== false,
      includePhotosInSupabase: raw.includePhotosInSupabase !== false,
      retentionCheckpointCount: Math.max(
        2,
        Math.min(20, Math.round(Number(raw.retentionCheckpointCount ?? defaults.retentionCheckpointCount) || 5))
      ),
      autoBackupIntervalMinutes: Math.max(
        1,
        Math.min(1440, Math.round(Number(raw.autoBackupIntervalMinutes ?? defaults.autoBackupIntervalMinutes) || 5))
      ),
      updatedAt: Number.isFinite(raw.updatedAt) ? Number(raw.updatedAt) : now,
    };
  }

  getBackupPhotoInventory(): BackupPhotoInventorySummary {
    const mediaInv = this.syncMedia.getMediaBackupInventory();
    const orderPhotos = this.getKv<OrderPhoto[]>('orderPhotos', []);
    const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
    const payrollPayments = this.getKv<PayrollPayment[]>('payrollPayments', []);
    const opex = this.getKv<OperatingExpense[]>('operatingExpenses', []);
    const hrisSlice = this.hrisKas.readSnapshotSlice({ fullBackup: true });

    const isImg = (val: unknown): val is string =>
      typeof val === 'string' && val.trim().length > 0;
    const isInlineDataUrl = (val: unknown): val is string =>
      typeof val === 'string' && val.startsWith('data:image/');

    let inlineLegacyPhotosCount = 0;
    let inlineBytes = 0;
    const countInline = (val: unknown) => {
      if (isInlineDataUrl(val)) {
        inlineLegacyPhotosCount += 1;
        inlineBytes += val.length;
      }
    };

    for (const p of orderPhotos) countInline(p.imageDataUrl);
    for (const p of workPhotos) countInline(p.imageDataUrl);

    const payrollReceiptsCount = payrollPayments.filter((p) => {
      const has = isImg(p.receiptImageDataUrl);
      if (has) countInline(p.receiptImageDataUrl);
      return has;
    }).length;

    const opexReceiptsCount = opex.filter((e) => {
      const has = isImg(e.receiptImageDataUrl);
      if (has) countInline(e.receiptImageDataUrl);
      return has;
    }).length;

    const kasDapurAttachmentsCount = hrisSlice.kasDapurAttachments.filter((a) => {
      const has = isImg(a.dataUrl);
      if (has) countInline(a.dataUrl);
      return has;
    }).length;

    const kasDapurRequestAttachmentsCount = hrisSlice.kasDapurExpenseRequests.filter((r) => {
      const has = isImg(r.attachmentUrl);
      if (has) countInline(r.attachmentUrl);
      return has;
    }).length;

    const hrisSelfiesCount = hrisSlice.attendanceRecords.filter((r) => {
      const has = isImg(r.checkInPhotoDataUrl);
      if (has) countInline(r.checkInPhotoDataUrl);
      return has;
    }).length;

    const hrisLeaveAttachmentsCount = hrisSlice.attendanceLeaves.filter((l) => {
      const has = isImg(l.attachmentUrl);
      if (has) countInline(l.attachmentUrl);
      return has;
    }).length;

    const hrisCorrectionEvidencesCount = hrisSlice.attendanceCorrections.filter((c) => {
      const has = isImg(c.evidenceUrl);
      if (has) countInline(c.evidenceUrl);
      return has;
    }).length;

    const totalPhotosCount =
      orderPhotos.length +
      workPhotos.length +
      payrollReceiptsCount +
      opexReceiptsCount +
      kasDapurAttachmentsCount +
      kasDapurRequestAttachmentsCount +
      hrisSelfiesCount +
      hrisLeaveAttachmentsCount +
      hrisCorrectionEvidencesCount;

    return {
      totalPhotosCount,
      mediaAssetsCount: mediaInv.mediaAssetsCount,
      mediaAssetsBytes: mediaInv.mediaAssetsBytes,
      orderPhotosCount: orderPhotos.length,
      workPhotosCount: workPhotos.length,
      payrollReceiptsCount,
      opexReceiptsCount,
      kasDapurAttachmentsCount,
      kasDapurRequestAttachmentsCount,
      hrisSelfiesCount,
      hrisLeaveAttachmentsCount,
      hrisCorrectionEvidencesCount,
      inlineLegacyPhotosCount,
      estimatedTotalBytes: mediaInv.mediaAssetsBytes + inlineBytes,
      missingBinaryVariantsCount: mediaInv.missingBinaryVariantsCount,
    };
  }

  private getBackupDir(): string | null {
    if (this.dbFilePath === ':memory:') return null;
    return path.join(path.dirname(this.dbFilePath), 'backups');
  }

  private compactDatabaseIfBloated(minFreelistBytes = 1024 * 1024): void {
    if (this.dbFilePath === ':memory:') return;
    try {
      const freeRow = this.db.prepare('PRAGMA freelist_count').get() as { freelist_count?: number } | undefined;
      const pageRow = this.db.prepare('PRAGMA page_size').get() as { page_size?: number } | undefined;
      const freeBytes = Number(freeRow?.freelist_count ?? 0) * Number(pageRow?.page_size ?? 4096);
      if (freeBytes >= minFreelistBytes) {
        this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
        this.db.exec('VACUUM;');
      }
    } catch {
      // Best-effort compaction
    }
  }

  createSafetyBackup(label = 'manual'): string | null {
    if (this.dbFilePath === ':memory:' || !fs.existsSync(this.dbFilePath)) return null;
    const backupDir = this.getBackupDir();
    if (!backupDir) return null;
    fs.mkdirSync(backupDir, { recursive: true });
    this.compactDatabaseIfBloated(512 * 1024);
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Checkpoint best-effort
    }
    const backupSettings = this.getResolvedBackupSettings();
    const retention = backupSettings.retentionCheckpointCount;
    const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_');
    const stamp = Date.now();
    const backupFile = path.join(backupDir, `reshoes_${safeLabel}_${stamp}.db`);
    fs.copyFileSync(this.dbFilePath, backupFile);

    if (backupSettings.includeAllPhotos && backupSettings.includePhotosInCheckpoint) {
      try {
        const mediaBackupDir = path.join(backupDir, `reshoes_${safeLabel}_${stamp}_media`);
        this.syncMedia.snapshotMediaStoreToDirectory(mediaBackupDir);
      } catch {
        // Best-effort media store mirror; do not abort .db safety checkpoint
      }
    }

    // Keep latest `retention` backups (and matching _media directories)
    try {
      const files = fs
        .readdirSync(backupDir)
        .filter((f) => f.endsWith('.db'))
        .map((f) => ({ name: f, full: path.join(backupDir, f), mtime: fs.statSync(path.join(backupDir, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      const keepDbBases = new Set(files.slice(0, retention).map((f) => f.name.replace(/\.db$/, '')));
      files.slice(retention).forEach((old) => {
        try {
          fs.unlinkSync(old.full);
        } catch {
          // Ignore prune error
        }
        const mediaDir = path.join(backupDir, `${old.name.replace(/\.db$/, '')}_media`);
        if (fs.existsSync(mediaDir)) {
          try {
            fs.rmSync(mediaDir, { recursive: true, force: true });
          } catch {
            // Ignore prune error
          }
        }
      });
      // Clean orphaned *_media dirs
      for (const entry of fs.readdirSync(backupDir)) {
        if (entry.endsWith('_media')) {
          const base = entry.slice(0, -'_media'.length);
          if (!keepDbBases.has(base)) {
            try {
              fs.rmSync(path.join(backupDir, entry), { recursive: true, force: true });
            } catch {
              // Ignore prune error
            }
          }
        }
      }
    } catch {
      // Ignore cleanup error
    }
    return backupFile;
  }

  private createPreUpdateBackupIfNeeded(): boolean {
    const existingSchema = this.getKv<number>('schema_version', 0);
    const existingBuildTag = this.getKv<string>('app_build_tag', '');
    const hasPriorData = Boolean(this.db.prepare('SELECT 1 FROM app_kv LIMIT 1').get());
    const needsUpgradeBackup =
      hasPriorData &&
      (existingSchema < CURRENT_APP_SCHEMA_VERSION ||
        (existingBuildTag !== '' && existingBuildTag !== CURRENT_APP_BUILD_TAG));
    if (needsUpgradeBackup) {
      this.createSafetyBackup(`pre_v${CURRENT_APP_SCHEMA_VERSION}`);
    }
    if (existingSchema < CURRENT_APP_SCHEMA_VERSION) {
      this.setKv('schema_version', CURRENT_APP_SCHEMA_VERSION, Date.now());
    }
    if (existingBuildTag !== CURRENT_APP_BUILD_TAG) {
      this.setKv('app_build_tag', CURRENT_APP_BUILD_TAG, Date.now());
    }
    return needsUpgradeBackup;
  }

  private mergeObjectDefaults<T extends object>(key: string, defaults: T, now: number): void {
    const existing = this.getKv<Partial<T> | null>(key, null);
    if (!existing || typeof existing !== 'object') return;
    const missingKeys = Object.keys(defaults).filter((k) => !(k in existing));
    if (missingKeys.length > 0) {
      this.setKv(key, { ...defaults, ...existing }, now);
    }
  }

  private seedDefaultsIfEmpty(): void {
    const now = Date.now();
    this.runTx(() => {
      // Strictly additive: INSERT OR IGNORE preserves 100% of existing workshop records across app updates
      this.setKvIfMissing('settings', createDefaultSystemSettings(now), now);
      this.setKvIfMissing('members', createDefaultWorkshopMembers(now), now);
      this.setKvIfMissing('invites', [], now);
      this.setKvIfMissing('technicians', createDefaultTechnicians(now), now);
      this.setKvIfMissing('templates', createDefaultServiceTemplates(now), now);
      this.setKvIfMissing('catalogItems', [...RESHOES_MASTER_CATALOG], now);
      this.setKvIfMissing('inventoryItems', [...DEFAULT_INVENTORY_ITEMS], now);
      this.setKvIfMissing('inventoryMovements', [], now);
      this.setKvIfMissing('customers', [], now);
      this.setKvIfMissing('partners', [], now);
      this.setKvIfMissing('pairInventoryUsage', [], now);
      this.setKvIfMissing('paymentTransactions', [], now);
      this.setKvIfMissing('holdRequests', [], now);
      this.setKvIfMissing('reworkRecords', [], now);
      this.setKvIfMissing('googleSyncLogs', [], now);
      this.setKvIfMissing('workPhotos', [], now);
      this.setKvIfMissing('orderPhotos', [], now);
      this.setKvIfMissing('payrolls', [], now);
      this.setKvIfMissing('payrollPayments', [], now);
      this.setKvIfMissing('adjustments', [], now);
      this.setKvIfMissing('archiveBatches', [], now);
      this.setKvIfMissing('auditLogs', [], now);
      this.setKvIfMissing('operatingExpenses', [], now);
      this.setKvIfMissing('otherFinancialEntries', [], now);
      this.setKvIfMissing('ownerTarget', createDefaultOwnerTarget(now), now);
      this.setKvIfMissing('financialSnapshots', [], now);
      this.setKvIfMissing('printerSettings', createDefaultPrinterSettings(now), now);
      this.setKvIfMissing('whatsappTemplates', createDefaultWhatsAppTemplates(now), now);
      this.setKvIfMissing('whatsappLogs', [], now);
      this.setKvIfMissing('whatsappAgentConfig', createDefaultWhatsAppAgentConfig(now), now);

      // Additive property backfill for updated config schemas without overwriting customized fields
      this.mergeObjectDefaults('settings', createDefaultSystemSettings(now), now);
      this.mergeObjectDefaults('ownerTarget', createDefaultOwnerTarget(now), now);
      this.mergeObjectDefaults('printerSettings', createDefaultPrinterSettings(now), now);
      this.mergeObjectDefaults('whatsappAgentConfig', createDefaultWhatsAppAgentConfig(now), now);

      // One-time idempotent migration for flat Rp20.000 standard wages & 5-pair open queue window
      if (!this.getKv<boolean>('migrated_flat_20k_and_5pair_v1', false)) {
        const currentSettings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
        this.setKv(
          'settings',
          {
            ...currentSettings,
            levelRatesRp: { ...DEFAULT_TECHNICIAN_LEVEL_RATES_RP },
            updatedAt: now,
          },
          now
        );

        const legacyRates = new Set([0, 12_000, 18_000, 25_000, 35_000]);
        const currentTechs = this.getKv<Technician[]>('technicians', []);
        if (currentTechs.length > 0) {
          const migratedTechs = currentTechs.map((t) => ({
            ...t,
            baseWageRateRp:
              t.baseWageRateRp == null || legacyRates.has(t.baseWageRateRp)
                ? 20_000
                : t.baseWageRateRp,
            updatedAt: now,
          }));
          this.setKv('technicians', migratedTechs, now);
        }

        const currentPrinter = this.getKv<PrinterReceiptSettings>('printerSettings', createDefaultPrinterSettings(now));
        if (currentPrinter.connectionType === 'BROWSER_PRINT') {
          this.setKv(
            'printerSettings',
            { ...currentPrinter, connectionType: 'THERMAL_BRIDGE', updatedAt: now },
            now
          );
        }

        this.recomputeAllStageQueues();
        this.setKv('migrated_flat_20k_and_5pair_v1', true, now);
      }

      // Uniform Rp20.000 standard wages across all technician levels & default stage tariffs
      if (!this.getKv<boolean>('migrated_flat_20k_uniform_v2', false)) {
        const currentSettings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
        this.setKv(
          'settings',
          {
            ...currentSettings,
            wagePolicyMethod: 'TECHNICIAN_BASED',
            levelRatesRp: { ...DEFAULT_TECHNICIAN_LEVEL_RATES_RP },
            updatedAt: now,
          },
          now
        );

        const currentTechs = this.getKv<Technician[]>('technicians', []);
        if (currentTechs.length > 0) {
          const oldTechRates = new Set([0, 12_000, 15_000, 18_000, 25_000, 35_000]);
          const updatedTechs = currentTechs.map((t) => ({
            ...t,
            baseWageRateRp:
              t.baseWageRateRp == null || oldTechRates.has(t.baseWageRateRp) ? 20_000 : t.baseWageRateRp,
            updatedAt: now,
          }));
          this.setKv('technicians', updatedTechs, now);
        }

        const oldSeedStageTariffs = new Set([2_000, 3_000, 5_000, 8_000, 10_000, 12_000, 15_000]);
        const currentTemplates = this.getKv<ServiceTemplate[]>('templates', createDefaultServiceTemplates(now));
        const updatedTemplates = currentTemplates.map((tpl) => ({
          ...tpl,
          stageConfigs: tpl.stageConfigs.map((st) => ({
            ...st,
            tariffRp: oldSeedStageTariffs.has(st.tariffRp) ? 20_000 : st.tariffRp,
          })),
          updatedAt: now,
        }));
        this.setKv('templates', updatedTemplates, now);

        this.getAllAssignments().forEach((asg) => {
          if (!asg.archived && asg.status !== 'APPROVED' && oldSeedStageTariffs.has(asg.wageSnapshotRp)) {
            this.saveAssignment({ ...asg, wageSnapshotRp: 20_000, updatedAt: now });
          }
        });

        this.setKv('migrated_flat_20k_uniform_v2', true, now);
      }

      if (!this.getKv<boolean>('migrated_panca_restore_wage_v4', false)) {
        const currentSettings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
        const levelRates = currentSettings.levelRatesRp ?? DEFAULT_TECHNICIAN_LEVEL_RATES_RP;
        const currentTechs = this.getKv<Technician[]>('technicians', []);
        const members = this.getKv<WorkshopMember[]>('members', []);
        if (currentTechs.length > 0) {
          const updatedTechs = currentTechs.map((t) => {
            const linkedMember = members.find(
              (m) => m.id === t.linkedAccountId || (m.linkedTechnicianId && m.linkedTechnicianId === t.id)
            );
            const isPanca =
              /\bpanca\b/i.test(t.name) ||
              /\bpanca\b/i.test(linkedMember?.displayName ?? '') ||
              (linkedMember?.email ?? '').toLowerCase().includes('panca');
            if (isPanca && (t.baseWageRateRp === 0 || t.baseWageRateRp == null)) {
              const restoredRate = levelRates[t.level ?? 'INTERMEDIATE'] ?? 20_000;
              return { ...t, baseWageRateRp: restoredRate > 0 ? restoredRate : 20_000, updatedAt: now };
            }
            return t;
          });
          this.setKv('technicians', updatedTechs, now);
        }
        this.backfillMissingEarningsFromApprovedStagesInternal();
        this.setKv('migrated_panca_restore_wage_v4', true, now);
      }

      if (!this.getKv<boolean>('migrated_deadline_3days_v1', false)) {
        const currentSettings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
        const legacyCritical = currentSettings.deadlineCriticalHours ?? 6;
        const legacyWarning = currentSettings.deadlineWarningHours ?? 24;
        if (legacyCritical <= 12) {
          this.setKv(
            'settings',
            {
              ...currentSettings,
              deadlineCriticalHours: 72,
              deadlineWarningHours: Math.max(120, legacyWarning <= 24 ? 120 : legacyWarning),
              updatedAt: now,
            },
            now
          );
        }
        this.setKv('migrated_deadline_3days_v1', true, now);
      }

      if (!this.getKv<boolean>('migrated_deadline_5_3_1_days_v1', false)) {
        const currentSettings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
        this.setKv(
          'settings',
          {
            ...currentSettings,
            deadlineWarningHours: 120,
            deadlineNearHours: 72,
            deadlineCriticalHours: 24,
            updatedAt: now,
          },
          now
        );
        this.setKv('migrated_deadline_5_3_1_days_v1', true, now);
      }

      this.hrisKas.seedDefaultsIfEmpty(now);
    });
  }

  private runTx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    const prevVersion = this.stateVersion;
    const prevEpoch = this.storageEpoch;
    const prevCloudRevision = this.cloudRevision;
    this.stateVersion += 1;
    this.txDelta = {
      baseStateVersion: prevVersion,
      orders: new Map(),
      shoes: new Map(),
      assignments: new Map(),
      notifications: new Map(),
      stageHistory: [],
      queueOverrides: [],
      productionAuditLogs: [],
      auditLogs: [],
      qcInspections: [],
      earnings: [],
      reworkRecords: [],
      holdRequests: [],
    };
    try {
      const result = fn();
      const txNow = Date.now();
      this.setKv('state_version', this.stateVersion, txNow);
      this.setKv('storage_epoch', this.storageEpoch, txNow);
      this.setKv('cloud_revision', this.cloudRevision, txNow);
      this.db.exec('COMMIT');
      this.cachedSessionLookup = null;
      return result;
    } catch (err) {
      this.stateVersion = prevVersion;
      this.storageEpoch = prevEpoch;
      this.cloudRevision = prevCloudRevision;
      this.kvCache.clear();
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    } finally {
      this.txDelta = null;
    }
  }

  private requireActor(actorId?: string): WorkshopMember {
    if (!actorId) {
      throw new QueueEngineError(401, 'UNAUTHORIZED', 'Identitas pengguna aktif diperlukan.');
    }
    const members = this.getKv<WorkshopMember[]>('members', []);
    const actor = members.find((m) => m.id === actorId && m.active);
    if (!actor) {
      throw new QueueEngineError(403, 'FORBIDDEN', 'Akun tidak aktif atau tidak terdaftar di workshop.');
    }
    return actor;
  }

  private requireManager(actorId?: string): WorkshopMember {
    const actor = this.requireActor(actorId);
    if (!MANAGER_ROLES.has(actor.role)) {
      throw new QueueEngineError(403, 'FORBIDDEN_SUPERVISOR_ONLY', 'Aksi ini hanya diizinkan untuk Owner / Admin / QC Supervisor.');
    }
    return actor;
  }

  private requireAdminOrOwner(actorId?: string): WorkshopMember {
    const actor = this.requireActor(actorId);
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new QueueEngineError(403, 'FORBIDDEN_OWNER_ADMIN_ONLY', 'Aksi ini hanya diizinkan untuk Owner atau Admin.');
    }
    return actor;
  }

  private requireOwner(actorId?: string): WorkshopMember {
    const actor = this.requireActor(actorId);
    if (actor.role !== 'OWNER') {
      throw new QueueEngineError(403, 'FORBIDDEN_OWNER_ONLY', 'Akses dan aksi Business Intelligence ini khusus untuk Owner.');
    }
    return actor;
  }

  private defaultCashAccounts(now = Date.now()): CashAccount[] {
    return [
      {
        id: 'cash_acc_drawer',
        name: 'Kas Laci Kasir (Tunai)',
        accountType: 'CASH_DRAWER',
        openingBalanceRp: 0,
        currentBalanceRp: 0,
        active: true,
        notes: 'Akun kas operasional harian kasir',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cash_acc_bank',
        name: 'Rekening Bank Workshop',
        accountType: 'BANK_TRANSFER',
        openingBalanceRp: 0,
        currentBalanceRp: 0,
        active: true,
        notes: 'Rekening transfer bank & mitra',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cash_acc_qris',
        name: 'Dompet QRIS Settlement',
        accountType: 'QRIS_WALLET',
        openingBalanceRp: 0,
        currentBalanceRp: 0,
        active: true,
        notes: 'Penerimaan QRIS & non-tunai',
        createdAt: now,
        updatedAt: now,
      },
    ];
  }

  private defaultTechScoreWeights(now = Date.now()): TechScoreWeights {
    return {
      productivityWeight: 25,
      qualityWeight: 35,
      onTimeWeight: 20,
      reworkControlWeight: 20,
      excludeHoldTime: true,
      excludeExternalDefects: true,
      updatedAt: now,
    };
  }

  private defaultCapacityConfig(now = Date.now()): CapacityConfig {
    return {
      workHoursPerDay: 8,
      workDaysPerWeek: 6,
      utilizationTargetPct: 85,
      maxOvertimePct: 20,
      updatedAt: now,
    };
  }

  private defaultLoyaltyConfig(now = Date.now()): LoyaltyConfig {
    return {
      enabled: true,
      pointsPerRp: 10000,
      rpValuePerPoint: 500,
      minSpendForPointsRp: 50000,
      pointExpiryDays: 365,
      silverMinPoints: 30,
      goldMinPoints: 100,
      vipMinPoints: 250,
      excludeDiscountedOrders: false,
      updatedAt: now,
    };
  }

  private defaultSopTemplates(now = Date.now()): SopTemplate[] {
    return [
      {
        id: 'sop_deep_clean_v1',
        serviceCode: 'DEEP_CLEAN',
        stageCode: 'CLEANING',
        title: 'SOP Standar Deep Cleaning & Sterilisasi',
        version: 1,
        items: [
          { id: 'sop_dc_1', label: 'Cek kondisi awal material & lepas tali/insole', mandatory: true, requiresPhoto: true, requiresNote: false },
          { id: 'sop_dc_2', label: 'Gunakan cleaner sesuai material (soft brush untuk suede/knit)', mandatory: true, requiresPhoto: false, requiresNote: false },
          { id: 'sop_dc_3', label: 'Pengeringan suhu ruang + deodorizer & cek bau sisa', mandatory: true, requiresPhoto: true, requiresNote: true },
        ],
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'sop_reglue_v1',
        serviceCode: 'REGLUE',
        stageCode: 'REGLUE',
        title: 'SOP Reglue & Pressing Sol Struktural',
        version: 1,
        items: [
          { id: 'sop_rg_1', label: 'Amplaskan & bersihkan residu lem lama hingga bersih', mandatory: true, requiresPhoto: true, requiresNote: false },
          { id: 'sop_rg_2', label: 'Aplikasi primer + lem PU 2 lapis & curing press', mandatory: true, requiresPhoto: false, requiresNote: true },
          { id: 'sop_rg_3', label: 'Uji tarik tepi sol keliling bebas celah', mandatory: true, requiresPhoto: true, requiresNote: false },
        ],
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ];
  }

  private getAllShoes(): Shoe[] {
    const rows = this.db
      .prepare('SELECT data_json FROM shoes ORDER BY global_queue_seq ASC, created_at ASC')
      .all() as Array<{ data_json: string }>;
    return rows.map((r) => JSON.parse(r.data_json) as Shoe);
  }

  private getAllAssignments(): WorkAssignment[] {
    const rows = this.db
      .prepare('SELECT data_json FROM work_assignments ORDER BY queue_number ASC, stage_order ASC, created_at ASC')
      .all() as Array<{ data_json: string }>;
    return rows.map((r) => JSON.parse(r.data_json) as WorkAssignment);
  }

  private saveOrder(order: Order): void {
    const existing = this.db.prepare('SELECT version FROM orders WHERE id = ?').get(order.id) as
      | { version: number }
      | undefined;
    const nextVersion = existing ? Number(existing.version || 1) + 1 : Math.max(1, Number(order.version ?? 1));
    const now = order.updatedAt || Date.now();
    const enriched: Order = {
      ...order,
      updatedAt: now,
      version: nextVersion,
      syncStatus: 'SYNCED',
    };
    this.db
      .prepare(
        `INSERT INTO orders (id, order_number, created_at, status, archived, updated_at, version, updated_by, sync_status, data_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED', ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           archived = excluded.archived,
           updated_at = excluded.updated_at,
           version = excluded.version,
           updated_by = excluded.updated_by,
           sync_status = 'SYNCED',
           data_json = excluded.data_json`
      )
      .run(
        enriched.id,
        enriched.orderNumber,
        enriched.createdAt,
        enriched.status,
        enriched.archived ? 1 : 0,
        now,
        nextVersion,
        enriched.updatedBy ?? null,
        JSON.stringify(enriched)
      );
    this.txDelta?.orders.set(enriched.id, enriched);
    this.syncMedia.recordSyncChange({
      entityType: 'ORDER',
      recordId: enriched.id,
      operation: existing ? 'UPDATE' : 'INSERT',
      version: nextVersion,
      updatedBy: enriched.updatedBy ?? null,
      payload: enriched as unknown as Record<string, unknown>,
      createdAt: now,
    });
  }

  private saveShoe(shoe: Shoe): void {
    const existing = this.db.prepare('SELECT version FROM shoes WHERE id = ?').get(shoe.id) as
      | { version: number }
      | undefined;
    const nextVersion = existing ? Number(existing.version || 1) + 1 : Math.max(1, Number(shoe.version ?? 1));
    const now = shoe.updatedAt || Date.now();
    const enriched: Shoe = {
      ...shoe,
      updatedAt: now,
      version: nextVersion,
      syncStatus: 'SYNCED',
    };
    this.db
      .prepare(
        `INSERT INTO shoes (id, order_id, shoe_code, service_code, global_queue_seq, queue_status, archived, created_at, updated_at, version, updated_by, sync_status, data_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED', ?)
         ON CONFLICT(id) DO UPDATE SET
           global_queue_seq = excluded.global_queue_seq,
           queue_status = excluded.queue_status,
           archived = excluded.archived,
           updated_at = excluded.updated_at,
           version = excluded.version,
           updated_by = excluded.updated_by,
           sync_status = 'SYNCED',
           data_json = excluded.data_json`
      )
      .run(
        enriched.id,
        enriched.orderId,
        enriched.shoeCode,
        enriched.serviceCode,
        enriched.globalQueueSeq ?? 1,
        enriched.queueStatus ?? 'ACTIVE',
        enriched.archived ? 1 : 0,
        enriched.createdAt,
        now,
        nextVersion,
        enriched.updatedBy ?? null,
        JSON.stringify(enriched)
      );
    this.txDelta?.shoes.set(enriched.id, enriched);
    this.syncMedia.recordSyncChange({
      entityType: 'SHOE',
      recordId: enriched.id,
      operation: existing ? 'UPDATE' : 'INSERT',
      version: nextVersion,
      updatedBy: enriched.updatedBy ?? null,
      payload: enriched as unknown as Record<string, unknown>,
      createdAt: now,
    });
  }

  private saveAssignment(asg: WorkAssignment): void {
    const existing = this.db.prepare('SELECT version FROM work_assignments WHERE id = ?').get(asg.id) as
      | { version: number }
      | undefined;
    const nextVersion = existing ? Number(existing.version || 1) + 1 : Math.max(1, Number(asg.version ?? 1));
    const stageQueueKey = asg.stageQueueKey ?? `${asg.serviceCode}:${asg.stageCode}`;
    const now = asg.updatedAt || Date.now();
    const enriched: WorkAssignment = {
      ...asg,
      stageQueueKey,
      queueNumber: asg.queueNumber ?? 1,
      updatedAt: now,
      version: nextVersion,
      syncStatus: 'SYNCED',
    };
    this.db
      .prepare(
        `INSERT INTO work_assignments (
           id, order_id, shoe_id, service_code, stage_code, stage_queue_key,
           stage_order, queue_number, status, technician_id, archived, deadline_millis, created_at,
           updated_at, version, updated_by, sync_status, data_json
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED', ?)
         ON CONFLICT(id) DO UPDATE SET
           queue_number = excluded.queue_number,
           status = excluded.status,
           technician_id = excluded.technician_id,
           archived = excluded.archived,
           updated_at = excluded.updated_at,
           version = excluded.version,
           updated_by = excluded.updated_by,
           sync_status = 'SYNCED',
           data_json = excluded.data_json`
      )
      .run(
        enriched.id,
        enriched.orderId,
        enriched.shoeId,
        enriched.serviceCode,
        enriched.stageCode,
        stageQueueKey,
        enriched.stageOrder,
        enriched.queueNumber ?? 1,
        enriched.status,
        enriched.technicianId ?? null,
        enriched.archived ? 1 : 0,
        enriched.deadlineMillis,
        enriched.createdAt,
        now,
        nextVersion,
        enriched.updatedBy ?? null,
        JSON.stringify(enriched)
      );
    this.txDelta?.assignments.set(enriched.id, enriched);
    this.syncMedia.recordSyncChange({
      entityType: 'ASSIGNMENT',
      recordId: enriched.id,
      operation: existing ? 'UPDATE' : 'INSERT',
      version: nextVersion,
      updatedBy: enriched.updatedBy ?? null,
      payload: enriched as unknown as Record<string, unknown>,
      createdAt: now,
    });
  }

  private insertStageHistory(entry: StageProgressHistory): void {
    this.db
      .prepare(
        `INSERT INTO production_stage_history (id, order_id, shoe_id, assignment_id, created_at, data_json)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(entry.id, entry.orderId, entry.shoeId, entry.assignmentId, entry.createdAt, JSON.stringify(entry));
    this.txDelta?.stageHistory.unshift(entry);
  }

  private insertAuditLog(actor: WorkshopMember, action: string, entityType: string, entityId: string, details: string, extra?: {
    workOrderCode?: string | null;
    stageName?: string | null;
    oldValue?: string | null;
    newValue?: string | null;
    reason?: string | null;
  }): void {
    const now = Date.now();
    const pLog: ProductionAuditLog = {
      id: generateId('paud'),
      actorId: actor.id,
      actorName: actor.displayName,
      actorRole: actor.role,
      action,
      entityType,
      entityId,
      workOrderCode: extra?.workOrderCode ?? null,
      stageName: extra?.stageName ?? null,
      oldValue: extra?.oldValue ?? null,
      newValue: extra?.newValue ?? null,
      reason: extra?.reason ?? details,
      createdAt: now,
    };
    this.db
      .prepare(
        `INSERT INTO production_audit_logs (id, actor_id, action, entity_id, created_at, data_json)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(pLog.id, pLog.actorId, pLog.action, pLog.entityId, pLog.createdAt, JSON.stringify(pLog));
    this.txDelta?.productionAuditLogs.unshift(pLog);

    const existing = this.getKv<AuditLog[]>('auditLogs', []);
    const legacyLog: AuditLog = {
      id: generateId('audit'),
      actorId: actor.id,
      actorName: actor.displayName,
      actorRole: actor.role,
      action,
      entityType,
      entityId,
      details,
      createdAt: now,
    };
    this.setKv('auditLogs', [legacyLog, ...existing].slice(0, 500), now);
    this.txDelta?.auditLogs.unshift(legacyLog);
  }

  private compactText(raw: string, maxLen = 64): string {
    const clean = (raw || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLen) return clean;
    return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
  }

  private emitNotification(params: {
    userId: string;
    workOrderId: string;
    shoeCode: string;
    type: ProductionNotificationType;
    title: string;
    message: string;
    idempotencyKey: string;
    deepLinkScreen?: AppScreenId;
  }): void {
    const now = Date.now();
    const notif: ProductionNotification = {
      id: generateId('notif'),
      userId: params.userId,
      workOrderId: params.workOrderId,
      shoeCode: params.shoeCode,
      notificationType: params.type,
      title: params.title,
      message: params.message,
      isRead: false,
      idempotencyKey: params.idempotencyKey,
      deepLinkScreen: params.deepLinkScreen ?? 'production_queue',
      createdAt: now,
    };
    const res = this.db
      .prepare(
        `INSERT OR IGNORE INTO notifications (id, user_id, work_order_id, notification_type, is_read, idempotency_key, created_at, data_json)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
      )
      .run(notif.id, notif.userId, notif.workOrderId, notif.notificationType, notif.idempotencyKey, notif.createdAt, JSON.stringify(notif));
    if (Number(res.changes) > 0) {
      this.txDelta?.notifications.set(notif.id, notif);
    }
  }

  private notifyManagers(params: Omit<Parameters<ProductionQueueEngine['emitNotification']>[0], 'userId' | 'idempotencyKey'> & { keyPrefix: string }): void {
    const members = this.getKv<WorkshopMember[]>('members', []);
    members
      .filter((m) => m.active && MANAGER_ROLES.has(m.role))
      .forEach((m) => {
        this.emitNotification({
          ...params,
          userId: m.id,
          idempotencyKey: `${params.keyPrefix}:${m.id}`,
        });
      });
  }

  private notifyEligibleTechnicians(
    requiredSkill: string,
    params: Omit<Parameters<ProductionQueueEngine['emitNotification']>[0], 'userId' | 'idempotencyKey'> & { keyPrefix: string }
  ): void {
    const members = this.getKv<WorkshopMember[]>('members', []);
    const technicians = this.getKv<Technician[]>('technicians', []);
    const eligibleTechIds = new Set(
      technicians.filter((t) => t.active && t.skills.includes(requiredSkill as Technician['skills'][number])).map((t) => t.id)
    );
    members
      .filter((m) => m.active && m.role === 'TECHNICIAN' && (!m.linkedTechnicianId || eligibleTechIds.has(m.linkedTechnicianId)))
      .forEach((m) => {
        this.emitNotification({
          ...params,
          userId: m.id,
          idempotencyKey: `${params.keyPrefix}:${m.id}`,
        });
      });
  }

  /**
   * Core server-side FIFO Stage Queue recomputation.
   * For each independent Stage Queue (serviceCode:stageCode):
   * - Orders all unassigned tasks whose prior stage is APPROVED (status WAITING or READY)
   *   and whose parent Shoe is ACTIVE (not HOLD or BLOCKED) by (queueNumber ASC, createdAt ASC, shoeCode ASC).
   * - Opens up to MAX_OPEN_QUEUE_PAIRS (5) distinct shoe pairs as READY ("AMBIL ANTREAN")
   *   and marks subsequent eligible items behind the 5-pair window as WAITING ("Menunggu Giliran").
   * - Sends an idempotent TECHNICIAN_TURN notification when a task newly becomes READY.
   */
  private recomputeAllStageQueues(targetStageQueueKey?: string): void {
    const now = Date.now();
    const shoeRows = targetStageQueueKey
      ? (this.db
          .prepare(
            `SELECT DISTINCT s.data_json FROM shoes s
             JOIN work_assignments a ON a.shoe_id = s.id
             WHERE a.archived = 0 AND a.stage_queue_key = ? AND s.archived = 0`
          )
          .all(targetStageQueueKey) as Array<{ data_json: string }>)
      : (this.db
          .prepare('SELECT data_json FROM shoes WHERE archived = 0 ORDER BY global_queue_seq ASC, created_at ASC')
          .all() as Array<{ data_json: string }>);
    const shoes = shoeRows.map((r) => JSON.parse(r.data_json) as Shoe);
    const shoeMap = new Map(shoes.map((s) => [s.id, s]));

    const assignmentRows = targetStageQueueKey
      ? (this.db
          .prepare(
            `SELECT data_json FROM work_assignments
             WHERE archived = 0 AND stage_queue_key = ?
             ORDER BY queue_number ASC, stage_order ASC, created_at ASC`
          )
          .all(targetStageQueueKey) as Array<{ data_json: string }>)
      : (this.db
          .prepare(
            `SELECT data_json FROM work_assignments
             WHERE archived = 0
             ORDER BY queue_number ASC, stage_order ASC, created_at ASC`
          )
          .all() as Array<{ data_json: string }>);
    const assignments = assignmentRows.map((r) => JSON.parse(r.data_json) as WorkAssignment);

    const byShoe = targetStageQueueKey
      ? null
      : (() => {
          const map = new Map<string, WorkAssignment[]>();
          assignments.forEach((a) => {
            const list = map.get(a.shoeId) ?? [];
            list.push(a);
            map.set(a.shoeId, list);
          });
          return map;
        })();

    const priorStmt = targetStageQueueKey
      ? this.db.prepare(
          `SELECT 1 FROM work_assignments
           WHERE shoe_id = ? AND stage_order < ? AND status != 'APPROVED' AND archived = 0
           LIMIT 1`
        )
      : null;

    const stageGroups = new Map<string, WorkAssignment[]>();
    assignments.forEach((a) => {
      if (a.archived) return;
      const key = a.stageQueueKey ?? `${a.serviceCode}:${a.stageCode}`;
      if (targetStageQueueKey && key !== targetStageQueueKey) return;
      const list = stageGroups.get(key) ?? [];
      list.push(a);
      stageGroups.set(key, list);
    });

    stageGroups.forEach((groupTasks, queueKey) => {
      const eligibleUnassigned: WorkAssignment[] = [];

      for (const task of groupTasks) {
        if (task.status !== 'WAITING' && task.status !== 'READY' && !(task.ownerForceUnlocked && task.status === 'LOCKED')) {
          continue;
        }
        const shoe = shoeMap.get(task.shoeId);
        if (!shoe || shoe.archived) continue;
        const qStatus: ShoeQueueStatus = shoe.queueStatus ?? 'ACTIVE';
        if (qStatus !== 'ACTIVE') {
          if (task.status === 'READY') {
            this.saveAssignment({ ...task, status: 'WAITING', updatedAt: now });
          }
          continue;
        }
        if (task.ownerForceUnlocked) {
          if (task.status !== 'READY') {
            this.saveAssignment({ ...task, status: 'READY', updatedAt: now });
          }
          continue;
        }
        const priorIncomplete = priorStmt
          ? Boolean(priorStmt.get(task.shoeId, task.stageOrder))
          : (byShoe?.get(task.shoeId) ?? []).some((p) => p.stageOrder < task.stageOrder && p.status !== 'APPROVED');
        if (priorIncomplete) {
          this.saveAssignment({ ...task, status: 'LOCKED', updatedAt: now });
          continue;
        }
        eligibleUnassigned.push(task);
      }

      eligibleUnassigned.sort((a, b) => {
        const qa = a.queueNumber ?? 999999;
        const qb = b.queueNumber ?? 999999;
        if (qa !== qb) return qa - qb;
        const sa = shoeMap.get(a.shoeId)?.globalQueueSeq ?? 999999;
        const sb = shoeMap.get(b.shoeId)?.globalQueueSeq ?? 999999;
        if (sa !== sb) return sa - sb;
        if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
        return a.shoeCode.localeCompare(b.shoeCode);
      });

      const openShoeIds = new Set<string>();
      eligibleUnassigned.forEach((task) => {
        let desiredStatus: AssignmentStatus = 'WAITING';
        if (openShoeIds.has(task.shoeId) || openShoeIds.size < MAX_OPEN_QUEUE_PAIRS) {
          openShoeIds.add(task.shoeId);
          desiredStatus = 'READY';
        }
        if (task.status !== desiredStatus) {
          const updated: WorkAssignment = { ...task, status: desiredStatus, updatedAt: now };
          this.saveAssignment(updated);
          if (desiredStatus === 'READY') {
            this.notifyEligibleTechnicians(task.requiredSkill, {
              workOrderId: task.shoeId,
              shoeCode: task.shoeCode,
              type: 'TECHNICIAN_TURN',
              title: 'Giliran Antrean Siap',
              message: `${task.shoeCode} · ${task.stageName} (${task.serviceName}) siap diambil.`,
              keyPrefix: `turn:${queueKey}:${task.id}:${task.queueNumber ?? 1}`,
              deepLinkScreen: 'production_queue',
            });
          }
        }
      });
    });
  }

  getQueueSyncSnapshot(options?: {
    includeQcAndEarnings?: boolean;
    includeRework?: boolean;
    includeHoldRequests?: boolean;
    includeInventory?: boolean;
    notificationsOnly?: boolean;
    forceFullQueueTables?: boolean;
    addedWorkPhoto?: WorkPhoto;
    addedOrderPhotos?: OrderPhoto[];
  }): PartialStateSnapshot {
    const now = Date.now();
    if (this.txDelta && !options?.forceFullQueueTables) {
      const tx = this.txDelta;
      if (options?.notificationsOnly) {
        return {
          isPartialSnapshot: true,
          isRowPatchSnapshot: true,
          baseStateVersion: tx.baseStateVersion,
          notificationsPatch: Array.from(tx.notifications.values()),
          serverTimestamp: now,
          stateVersion: this.stateVersion,
          storageEpoch: this.storageEpoch,
          cloudRevision: this.cloudRevision,
        };
      }
      const patch: PartialStateSnapshot = {
        isPartialSnapshot: true,
        isRowPatchSnapshot: true,
        baseStateVersion: tx.baseStateVersion,
        ordersPatch: Array.from(tx.orders.values()),
        shoesPatch: Array.from(tx.shoes.values()),
        assignmentsPatch: Array.from(tx.assignments.values()),
        notificationsPatch: Array.from(tx.notifications.values()),
        stageHistoryPatch: tx.stageHistory,
        queueOverridesPatch: tx.queueOverrides,
        productionAuditLogsPatch: tx.productionAuditLogs,
        auditLogsPatch: tx.auditLogs,
        serverTimestamp: now,
        stateVersion: this.stateVersion,
        storageEpoch: this.storageEpoch,
        cloudRevision: this.cloudRevision,
      };
      if (options?.includeQcAndEarnings) {
        patch.qcInspectionsPatch = tx.qcInspections;
        patch.earningsPatch = tx.earnings;
      }
      if (options?.includeRework) {
        patch.reworkRecordsPatch = tx.reworkRecords;
      }
      if (options?.includeHoldRequests) {
        patch.holdRequestsPatch = tx.holdRequests;
      }
      if (options?.includeInventory) {
        patch.pairInventoryUsage = this.getKv<PairInventoryUsage[]>('pairInventoryUsage', []);
        patch.inventoryItems = this.getKv<InventoryItem[]>('inventoryItems', []);
        patch.inventoryMovements = this.getKv<InventoryMovement[]>('inventoryMovements', []).slice(0, 250);
      }
      if (options?.addedWorkPhoto) {
        patch.addedWorkPhoto = options.addedWorkPhoto;
      }
      if (options?.addedOrderPhotos && options.addedOrderPhotos.length > 0) {
        patch.addedOrderPhotos = options.addedOrderPhotos;
      }
      return patch;
    }

    const notifications = (
      this.db.prepare('SELECT data_json FROM notifications ORDER BY created_at DESC LIMIT 300').all() as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as ProductionNotification);

    if (options?.notificationsOnly) {
      return {
        isPartialSnapshot: true,
        notifications,
        serverTimestamp: now,
        stateVersion: this.stateVersion,
        storageEpoch: this.storageEpoch,
        cloudRevision: this.cloudRevision,
      };
    }

    const orders = (this.db.prepare('SELECT data_json FROM orders ORDER BY created_at DESC').all() as Array<{ data_json: string }>).map(
      (r) => JSON.parse(r.data_json) as Order
    );
    const shoes = this.getAllShoes();
    const assignments = this.getAllAssignments();
    const stageHistory = (
      this.db.prepare('SELECT data_json FROM production_stage_history ORDER BY created_at DESC LIMIT 400').all() as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as StageProgressHistory);
    const queueOverrides = (
      this.db.prepare('SELECT data_json FROM production_queue_overrides ORDER BY created_at DESC LIMIT 200').all() as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as ProductionQueueOverride);
    const productionAuditLogs = (
      this.db.prepare('SELECT data_json FROM production_audit_logs ORDER BY created_at DESC LIMIT 300').all() as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as ProductionAuditLog);

    const delta: PartialStateSnapshot = {
      isPartialSnapshot: true,
      orders,
      shoes,
      assignments,
      stageHistory,
      notifications,
      queueOverrides,
      productionAuditLogs,
      auditLogs: this.getKv<AuditLog[]>('auditLogs', []).slice(0, 150),
      serverTimestamp: now,
      stateVersion: this.stateVersion,
      storageEpoch: this.storageEpoch,
      cloudRevision: this.cloudRevision,
    };

    if (options?.includeQcAndEarnings) {
      delta.qcInspections = (
        this.db.prepare('SELECT data_json FROM qc_inspections ORDER BY created_at DESC LIMIT 400').all() as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as QcInspection);
      delta.earnings = (
        this.db.prepare('SELECT data_json FROM technician_earnings ORDER BY created_at DESC').all() as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as TechnicianEarning);
    }
    if (options?.includeRework) {
      delta.reworkRecords = this.getKv<ReworkRecord[]>('reworkRecords', []);
    }
    if (options?.includeHoldRequests) {
      delta.holdRequests = this.getKv<HoldRequest[]>('holdRequests', []);
    }
    if (options?.includeInventory) {
      delta.pairInventoryUsage = this.getKv<PairInventoryUsage[]>('pairInventoryUsage', []);
      delta.inventoryItems = this.getKv<InventoryItem[]>('inventoryItems', []);
      delta.inventoryMovements = this.getKv<InventoryMovement[]>('inventoryMovements', []).slice(0, 250);
    }
    if (options?.addedWorkPhoto) {
      delta.addedWorkPhoto = options.addedWorkPhoto;
    }
    if (options?.addedOrderPhotos && options.addedOrderPhotos.length > 0) {
      delta.addedOrderPhotos = options.addedOrderPhotos;
    }
    return delta;
  }

  private resolveSnapshotForMode(
    mode: SnapshotResponseMode | undefined,
    deltaOptions?: Parameters<ProductionQueueEngine['getQueueSyncSnapshot']>[0]
  ): ServerStateSnapshot {
    if (mode === 'QUEUE_DELTA') {
      return this.getQueueSyncSnapshot(deltaOptions) as unknown as ServerStateSnapshot;
    }
    return this.getFullSnapshot();
  }

  getFullSnapshot(): ServerStateSnapshot {
    const orders = (this.db.prepare('SELECT data_json FROM orders ORDER BY created_at DESC').all() as Array<{ data_json: string }>).map(
      (r) => JSON.parse(r.data_json) as Order
    );
    const shoes = this.getAllShoes();
    const assignments = this.getAllAssignments();
    const stageHistory = (
      this.db.prepare('SELECT data_json FROM production_stage_history ORDER BY created_at DESC LIMIT 400').all() as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as StageProgressHistory);
    const queueOverrides = (
      this.db.prepare('SELECT data_json FROM production_queue_overrides ORDER BY created_at DESC LIMIT 200').all() as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as ProductionQueueOverride);
    const notifications = (
      this.db.prepare('SELECT data_json FROM notifications ORDER BY created_at DESC LIMIT 300').all() as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as ProductionNotification);
    const productionAuditLogs = (
      this.db.prepare('SELECT data_json FROM production_audit_logs ORDER BY created_at DESC LIMIT 300').all() as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as ProductionAuditLog);
    const qcInspections = (
      this.db.prepare('SELECT data_json FROM qc_inspections ORDER BY created_at DESC LIMIT 400').all() as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as QcInspection);
    const earnings = (
      this.db.prepare('SELECT data_json FROM technician_earnings ORDER BY created_at DESC').all() as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as TechnicianEarning);

    const now = Date.now();
    const rawMembers = this.getKv('members', createDefaultWorkshopMembers(now));
    return {
      settings: this.getKv('settings', createDefaultSystemSettings(now)),
      members: this.sanitizeMembers(rawMembers),
      invites: this.getKv('invites', []),
      technicians: this.getKv('technicians', createDefaultTechnicians(now)),
      templates: this.getKv('templates', createDefaultServiceTemplates(now)),
      catalogItems: this.getKv('catalogItems', [...RESHOES_MASTER_CATALOG]),
      inventoryItems: this.getKv('inventoryItems', [...DEFAULT_INVENTORY_ITEMS]),
      inventoryMovements: this.getKv('inventoryMovements', []),
      customers: this.getKv('customers', []),
      partners: this.getKv('partners', []),
      pairInventoryUsage: this.getKv('pairInventoryUsage', []),
      paymentTransactions: this.getKv('paymentTransactions', []),
      holdRequests: this.getKv('holdRequests', []),
      reworkRecords: this.getKv('reworkRecords', []),
      googleSyncLogs: this.getKv('googleSyncLogs', []),
      orders,
      shoes,
      assignments,
      workPhotos: this.getKv('workPhotos', []),
      orderPhotos: this.getKv('orderPhotos', []),
      qcInspections,
      earnings,
      payrolls: this.getKv('payrolls', []),
      payrollPayments: this.getKv('payrollPayments', []),
      adjustments: this.getKv('adjustments', []),
      archiveBatches: this.getKv('archiveBatches', []),
      auditLogs: this.getKv('auditLogs', []),
      operatingExpenses: this.getKv('operatingExpenses', []),
      otherFinancialEntries: this.getKv('otherFinancialEntries', []),
      ownerTarget: this.getKv('ownerTarget', createDefaultOwnerTarget(now)),
      financialSnapshots: this.getKv('financialSnapshots', []),
      printerSettings: this.getKv('printerSettings', createDefaultPrinterSettings(now)),
      whatsappTemplates: this.getKv('whatsappTemplates', createDefaultWhatsAppTemplates(now)),
      whatsappLogs: this.getKv('whatsappLogs', []),
      whatsappAgentConfig: this.getKv('whatsappAgentConfig', createDefaultWhatsAppAgentConfig(now)),
      stageHistory,
      notifications,
      queueOverrides,
      productionAuditLogs,
      cashAccounts: this.getKv('cashAccounts', this.defaultCashAccounts(now)),
      cashTransactions: this.getKv('cashTransactions', []),
      financialBudgets: this.getKv('financialBudgets', []),
      budgetRevisions: this.getKv('budgetRevisions', []),
      techScoreWeights: this.getKv('techScoreWeights', this.defaultTechScoreWeights(now)),
      capacityConfig: this.getKv('capacityConfig', this.defaultCapacityConfig(now)),
      serviceMaterialRecipes: this.getKv('serviceMaterialRecipes', []),
      materialConsumptionRecords: this.getKv('materialConsumptionRecords', []),
      sopTemplates: this.getKv('sopTemplates', this.defaultSopTemplates(now)),
      sopExecutionRecords: this.getKv('sopExecutionRecords', []),
      deliveryJobs: this.getKv('deliveryJobs', []),
      loyaltyConfig: this.getKv('loyaltyConfig', this.defaultLoyaltyConfig(now)),
      customerMemberships: this.getKv('customerMemberships', []),
      loyaltyTransactions: this.getKv('loyaltyTransactions', []),
      customerFeedback: this.getKv('customerFeedback', []),
      referralRecords: this.getKv('referralRecords', []),
      anomalyAlerts: this.getKv('anomalyAlerts', []),
      aiAssessments: this.getKv('aiAssessments', []),
      outboxEvents: this.getKv('outboxEvents', []),
      marketingResearchJobs: this.getKv('marketingResearchJobs', []),
      marketingResearchSources: this.getKv('marketingResearchSources', []),
      marketingReports: this.getKv('marketingReports', []),
      marketingInsights: this.getKv('marketingInsights', []),
      marketingRecommendations: this.getKv('marketingRecommendations', []),
      marketingCampaigns: this.getKv('marketingCampaigns', []),
      marketingExperiments: this.getKv('marketingExperiments', []),
      marketingAgentSettings: this.getKv('marketingAgentSettings', this.defaultMarketingAgentSettings(now)),
      marketingAgentLogs: this.getKv('marketingAgentLogs', []),
      marketingEconomicAnalyses: this.getKv('marketingEconomicAnalyses', []),
      sopDocuments: this.getKv('sopDocuments', []),
      ...this.hrisKas.readSnapshotSlice(),
      serverTimestamp: now,
      stateVersion: this.stateVersion,
      storageEpoch: this.storageEpoch,
      cloudRevision: this.cloudRevision,
      explicitOperationalClearAt: this.getKv<number>('explicit_operational_clear_at', 0) || 0,
    };
  }

  getPublicAccounts(): {
    accounts: WorkshopMember[];
    pendingInvites: WorkshopInvite[];
    ownerInitialized: boolean;
    invitesCount: number;
    ownerEmail: string;
    needsCloudRestore: boolean;
    cloudRestoreMode: CloudRestoreMode;
  } {
    const members = this.sanitizeMembers(this.getKv<WorkshopMember[]>('members', createDefaultWorkshopMembers()));
    const invites = this.getKv<WorkshopInvite[]>('invites', []);
    const pendingInvites = invites.filter((inv) => inv.active && !inv.claimedByUid);
    const owner = members.find((m) => m.role === 'OWNER' && m.active) ?? members.find((m) => m.role === 'OWNER');
    return {
      accounts: members,
      pendingInvites,
      ownerInitialized: Boolean(owner?.hasPin),
      invitesCount: pendingInvites.length,
      ownerEmail: owner?.email || WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL,
      needsCloudRestore: this.needsCloudRestore,
      cloudRestoreMode: this.cloudRestoreMode,
    };
  }

  getPublicOrderTracking(rawOrderNumber: string): {
    orderNumber: string;
    shopName: string;
    status: Order['status'];
    createdAt: number;
    deadlineMillis: number;
    totalShoes: number;
    completedShoes: number;
    shoes: Array<{
      shoeCode: string;
      brand: string;
      model: string | null;
      color: string | null;
      serviceName: string;
      status: Shoe['status'];
      queueStatus: string;
      currentStageName: string;
      completedStages: number;
      totalStages: number;
      progressPct: number;
      deadlineMillis: number;
      stages: Array<{
        stageName: string;
        status: string;
      }>;
    }>;
  } | null {
    const cleaned = String(rawOrderNumber ?? '')
      .trim()
      .replace(/^#+/, '')
      .trim()
      .toUpperCase();
    if (!cleaned || cleaned.length > 64) return null;

    const orderRow = this.db
      .prepare(
        'SELECT data_json FROM orders WHERE archived = 0 AND UPPER(TRIM(order_number)) = ? ORDER BY created_at DESC LIMIT 1'
      )
      .get(cleaned) as { data_json: string } | undefined;
    if (!orderRow) return null;

    let order: Order;
    try {
      order = JSON.parse(orderRow.data_json) as Order;
    } catch {
      return null;
    }
    if (!order || order.archived) return null;

    const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings());
    const shoeRows = this.db
      .prepare(
        'SELECT data_json FROM shoes WHERE order_id = ? AND archived = 0 ORDER BY global_queue_seq ASC, created_at ASC'
      )
      .all(order.id) as Array<{ data_json: string }>;
    const assignmentRows = this.db
      .prepare(
        'SELECT data_json FROM work_assignments WHERE order_id = ? AND archived = 0 ORDER BY stage_order ASC, created_at ASC'
      )
      .all(order.id) as Array<{ data_json: string }>;

    const orderShoes: Shoe[] = [];
    for (const row of shoeRows) {
      try {
        const parsed = JSON.parse(row.data_json) as Shoe;
        if (parsed && !parsed.archived) orderShoes.push(parsed);
      } catch {
        // skip corrupted row
      }
    }

    const assignmentsByShoe = new Map<string, WorkAssignment[]>();
    for (const row of assignmentRows) {
      try {
        const parsed = JSON.parse(row.data_json) as WorkAssignment;
        if (!parsed || parsed.archived) continue;
        const list = assignmentsByShoe.get(parsed.shoeId) ?? [];
        list.push(parsed);
        assignmentsByShoe.set(parsed.shoeId, list);
      } catch {
        // skip corrupted row
      }
    }

    const shoes = orderShoes.map((s) => {
      const stages = (assignmentsByShoe.get(s.id) ?? []).slice().sort((a, b) => a.stageOrder - b.stageOrder);
      const totalStages = Math.max(1, stages.length || s.totalStages || 1);
      const completedStages = stages.filter((a) => a.status === 'APPROVED').length;
      const activeStage =
        stages.find((a) => a.status === 'IN_PROGRESS' || a.status === 'REWORK' || a.status === 'CLAIMED') ??
        stages.find((a) => a.status === 'PENDING_QC') ??
        stages.find((a) => a.status === 'READY') ??
        stages.find((a) => a.status === 'WAITING') ??
        stages[stages.length - 1] ??
        null;
      const isDone = s.status === 'COMPLETED' || completedStages >= totalStages;
      const progressPct = isDone ? 100 : Math.min(95, Math.round((completedStages / totalStages) * 100));

      return {
        shoeCode: s.shoeCode,
        brand: s.brand,
        model: s.model ?? null,
        color: s.color ?? null,
        serviceName: s.serviceName,
        status: s.status,
        queueStatus: s.queueStatus ?? 'ACTIVE',
        currentStageName: isDone ? 'Selesai & Siap Diambil' : activeStage?.stageName || 'Antrean Workshop',
        completedStages,
        totalStages,
        progressPct,
        deadlineMillis: s.deadlineMillis || order.deadlineMillis,
        stages: stages.map((a) => ({
          stageName: a.stageName,
          status: a.status,
        })),
      };
    });

    const completedShoes = shoes.filter((s) => s.status === 'COMPLETED' || s.progressPct === 100).length;
    return {
      orderNumber: order.orderNumber,
      shopName: settings.shopName || 'ReShoes Banjarbaru',
      status: order.status,
      createdAt: order.createdAt,
      deadlineMillis: order.deadlineMillis,
      totalShoes: shoes.length || order.totalShoes || 0,
      completedShoes,
      shoes,
    };
  }

  upsertVerifiedCloudMember(profile: {
    id: string;
    firebaseUid?: string | null;
    email: string;
    displayName: string;
    role: AppRole;
    slotCode?: string;
    linkedTechnicianId?: string | null;
    hasPin?: boolean;
    pinUpdatedAt?: number | null;
    active?: boolean;
    createdAt?: number;
    updatedAt?: number;
  }): WorkshopMember {
    const cleanedEmail = (profile.email ?? '').trim().toLowerCase();
    const cleanedId = (profile.id ?? '').trim();
    if (!cleanedEmail || !cleanedEmail.includes('@') || !cleanedId) {
      throw new QueueEngineError(400, 'INVALID_CLOUD_MEMBER', 'Data akun cloud tidak valid.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const members = this.getKv<WorkshopMember[]>('members', createDefaultWorkshopMembers(now));
      const invites = this.getKv<WorkshopInvite[]>('invites', []);
      const existing = members.find(
        (m) => m.email.trim().toLowerCase() === cleanedEmail || m.id === cleanedId
      );
      const memberId = existing?.id ?? cleanedId;
      const role = profile.role;
      const defaultSlot =
        role === 'OWNER' ? 'OWNER' : role === 'ADMIN' ? 'ADMIN' : role === 'QC_INSPECTOR' ? 'QC' : 'TEK';
      const nextMember: WorkshopMember = {
        id: memberId,
        uid: existing?.uid ?? memberId,
        firebaseUid: (profile.firebaseUid ?? existing?.firebaseUid) || null,
        email: cleanedEmail,
        displayName: (profile.displayName || existing?.displayName || cleanedEmail.split('@')[0]).trim(),
        role,
        slotCode: (profile.slotCode || existing?.slotCode || defaultSlot).trim(),
        linkedTechnicianId:
          profile.linkedTechnicianId !== undefined
            ? profile.linkedTechnicianId
            : (existing?.linkedTechnicianId ?? null),
        hasPin: existing?.hasPin ?? Boolean(profile.hasPin),
        pinUpdatedAt: existing?.pinUpdatedAt ?? profile.pinUpdatedAt ?? null,
        active: profile.active !== false,
        createdAt: existing?.createdAt ?? profile.createdAt ?? now,
        updatedAt: now,
      };
      const nextMembers = existing
        ? members.map((m) => (m.id === memberId ? nextMember : m))
        : [...members, nextMember];
      const nextInvites = invites.map((inv) =>
        inv.email.trim().toLowerCase() === cleanedEmail && inv.active && !inv.claimedByUid
          ? { ...inv, active: false, claimedByUid: memberId }
          : inv
      );
      this.setKv('members', nextMembers, now);
      this.setKv('invites', nextInvites, now);
      this.insertAuditLog(
        nextMember,
        'SYNC_CLOUD_MEMBER',
        'WorkshopMember',
        memberId,
        `Sinkronisasi akses cloud staff ${nextMember.displayName} (${cleanedEmail}) sebagai ${APP_ROLE_LABELS[role]}`
      );
      return nextMember;
    });
  }

  syncVerifiedClientDirectory(params: {
    verifiedEmail?: string;
    verifiedUid?: string;
    clientMembers?: Partial<WorkshopMember>[];
    clientInvites?: Partial<WorkshopInvite>[];
    clientPinRecords?: Array<{ memberId: string; pinHash: string; updatedAt?: number }>;
  }): boolean {
    const cleanEmail = (params.verifiedEmail ?? '').trim().toLowerCase();
    const rawMembers = Array.isArray(params.clientMembers) ? params.clientMembers : [];
    const rawInvites = Array.isArray(params.clientInvites) ? params.clientInvites : [];
    const rawPins = Array.isArray(params.clientPinRecords) ? params.clientPinRecords : [];
    if (rawMembers.length === 0 && rawInvites.length === 0 && rawPins.length === 0) {
      return false;
    }

    return this.runTx(() => {
      const now = Date.now();
      const currentMembers = this.getKv<WorkshopMember[]>('members', createDefaultWorkshopMembers(now));
      const currentInvites = this.getKv<WorkshopInvite[]>('invites', []);
      let changed = false;

      const mergedMembers = [...currentMembers];
      for (const candidate of rawMembers) {
        if (!candidate || typeof candidate !== 'object') continue;
        const candEmail = typeof candidate.email === 'string' ? candidate.email.trim().toLowerCase() : '';
        const candId = typeof candidate.id === 'string' ? candidate.id.trim() : '';
        if (!candEmail || !candEmail.includes('@') || !candId) continue;

        const validRoles: AppRole[] = ['OWNER', 'ADMIN', 'QC_INSPECTOR', 'TECHNICIAN'];
        const role: AppRole = validRoles.includes(candidate.role as AppRole)
          ? (candidate.role as AppRole)
          : 'TECHNICIAN';

        // Never allow non-bootstrap email to claim OWNER role via client directory sync
        if (
          role === 'OWNER' &&
          candEmail !== WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL.toLowerCase()
        ) {
          continue;
        }

        const existingById = mergedMembers.findIndex((m) => m.id === candId);
        const existingByEmail = mergedMembers.findIndex(
          (m) => m.email.trim().toLowerCase() === candEmail
        );
        const existingIdx = existingByEmail >= 0 ? existingByEmail : existingById;
        const existing = existingIdx >= 0 ? mergedMembers[existingIdx] : undefined;

        // CRITICAL EMAIL-PRESERVATION GUARD:
        // Never allow factory placeholder emails (@reshoes.id / legacy seeds) from fresh tabs
        // to overwrite or insert over existing real user emails.
        if (isPlaceholderStaffEmail(candEmail)) {
          continue;
        }

        // Protect active Owner record from being overwritten with a different email
        if (existing && existing.role === 'OWNER' && candEmail !== existing.email.trim().toLowerCase()) {
          continue;
        }

        // Never allow an unauthenticated login payload to overwrite an existing REAL custom email
        // with a different email just because member.id matched (e.g. acc_admin / acc_tek_01).
        if (existing) {
          const existingEmailLower = existing.email.trim().toLowerCase();
          const existingIsReal = existingEmailLower.length > 0 && !isPlaceholderStaffEmail(existingEmailLower);
          if (existingIsReal && existingEmailLower !== candEmail) {
            continue;
          }
        }

        const defaultSlot =
          role === 'OWNER' ? 'OWNER' : role === 'ADMIN' ? 'ADMIN' : role === 'QC_INSPECTOR' ? 'QC' : 'TEK';
        const nextMember: WorkshopMember = {
          id: existing?.id ?? candId,
          uid: existing?.uid ?? candId,
          firebaseUid:
            (cleanEmail && candEmail === cleanEmail && params.verifiedUid
              ? params.verifiedUid
              : candidate.firebaseUid ?? existing?.firebaseUid) || null,
          email: candEmail,
          displayName: String(candidate.displayName || existing?.displayName || candEmail.split('@')[0]).trim(),
          role,
          slotCode: String(candidate.slotCode || existing?.slotCode || defaultSlot).trim(),
          linkedTechnicianId:
            candidate.linkedTechnicianId !== undefined
              ? candidate.linkedTechnicianId
              : (existing?.linkedTechnicianId ?? null),
          hasPin: existing?.hasPin ?? Boolean(candidate.hasPin),
          pinUpdatedAt: existing?.pinUpdatedAt ?? candidate.pinUpdatedAt ?? null,
          active: candidate.active !== false,
          createdAt: existing?.createdAt ?? candidate.createdAt ?? now,
          updatedAt: Math.max(existing?.updatedAt ?? 0, candidate.updatedAt ?? now),
        };

        if (existingIdx >= 0) {
          const prev = mergedMembers[existingIdx];
          if (
            prev.email.trim().toLowerCase() !== nextMember.email ||
            prev.displayName !== nextMember.displayName ||
            prev.role !== nextMember.role ||
            prev.active !== nextMember.active ||
            prev.linkedTechnicianId !== nextMember.linkedTechnicianId ||
            prev.firebaseUid !== nextMember.firebaseUid
          ) {
            mergedMembers[existingIdx] = nextMember;
            changed = true;
          }
        } else {
          mergedMembers.push(nextMember);
          changed = true;
        }
      }

      const mergedInvites = [...currentInvites];
      for (const inv of rawInvites) {
        if (!inv || typeof inv !== 'object') continue;
        const invEmail = typeof inv.email === 'string' ? inv.email.trim().toLowerCase() : '';
        const invId = typeof inv.id === 'string' && inv.id.trim() ? inv.id.trim() : generateId('inv');
        if (!invEmail || !invEmail.includes('@')) continue;

        const validRoles: AppRole[] = ['OWNER', 'ADMIN', 'QC_INSPECTOR', 'TECHNICIAN'];
        const role: AppRole = validRoles.includes(inv.role as AppRole)
          ? (inv.role as AppRole)
          : 'TECHNICIAN';
        if (role === 'OWNER') continue;

        const exists = mergedInvites.some(
          (curr) => curr.id === invId || (curr.email.trim().toLowerCase() === invEmail && curr.active)
        );
        if (!exists) {
          const defaultSlot = role === 'ADMIN' ? 'ADMIN' : role === 'QC_INSPECTOR' ? 'QC' : 'TEK';
          mergedInvites.push({
            id: invId,
            email: invEmail,
            displayName: String(inv.displayName || invEmail.split('@')[0]).trim(),
            role,
            slotCode: String(inv.slotCode || defaultSlot).trim(),
            linkedTechnicianId: inv.linkedTechnicianId ?? null,
            active: inv.active !== false,
            claimedByUid: inv.claimedByUid ?? null,
            createdByUid: String(inv.createdByUid || 'acc_owner'),
            createdAt: typeof inv.createdAt === 'number' ? inv.createdAt : now,
          });
          changed = true;
        }
      }

      for (const pinRec of rawPins) {
        if (!pinRec || typeof pinRec.memberId !== 'string' || typeof pinRec.pinHash !== 'string') continue;
        const mId = pinRec.memberId.trim();
        const pHash = pinRec.pinHash.trim();
        if (!mId || !pHash.includes(':')) continue;
        const existingPin = this.db.prepare('SELECT member_id FROM member_pins WHERE member_id = ?').get(mId);
        if (!existingPin) {
          this.db
            .prepare('INSERT INTO member_pins (member_id, pin_hash, updated_at) VALUES (?, ?, ?)')
            .run(mId, pHash, typeof pinRec.updatedAt === 'number' ? pinRec.updatedAt : now);
          changed = true;
        }
      }

      if (changed) {
        this.setKv('members', mergedMembers, now);
        this.setKv('invites', mergedInvites, now);
        this.stateVersion += 1;
        this.setKv('state_version', this.stateVersion, now);
        this.cachedSessionLookup = null;
      }
      return changed;
    });
  }

  authenticateWithEmail(rawEmail: string, firebaseUid?: string): {
    member: WorkshopMember;
    isOwnerSession: boolean;
    ownerMemberId: string | null;
    snapshot: ServerStateSnapshot;
  } {
    const cleanedEmail = (rawEmail ?? '').trim().toLowerCase();
    const cleanUid = (firebaseUid ?? '').trim() || null;
    if (!cleanedEmail || !cleanedEmail.includes('@')) {
      throw new QueueEngineError(400, 'INVALID_EMAIL', 'Alamat email yang valid wajib diisi untuk masuk.');
    }

    return this.runTx(() => {
      const now = Date.now();
      const members = this.getKv<WorkshopMember[]>('members', createDefaultWorkshopMembers(now));
      const existingMember = members.find((m) => m.email.trim().toLowerCase() === cleanedEmail);

      if (existingMember) {
        if (!existingMember.active && existingMember.role !== 'OWNER') {
          throw new QueueEngineError(
            403,
            'ACCOUNT_INACTIVE',
            'Akun email ini sedang dinonaktifkan. Hubungi Owner untuk mengaktifkan kembali.'
          );
        }
        const shouldReactivate = !existingMember.active && existingMember.role === 'OWNER';
        const shouldBindUid = Boolean(cleanUid && existingMember.firebaseUid !== cleanUid);
        if (shouldReactivate || shouldBindUid) {
          const updatedMembers = members.map((m) =>
            m.id === existingMember.id
              ? {
                  ...m,
                  active: shouldReactivate ? true : m.active,
                  firebaseUid: cleanUid ?? m.firebaseUid ?? null,
                  updatedAt: now,
                }
              : m
          );
          this.setKv('members', updatedMembers, now);
        }
        const snapshot = this.getFullSnapshot();
        const sanitized = snapshot.members.find((m) => m.id === existingMember.id)!;
        const isOwner = sanitized.role === 'OWNER';
        this.insertAuditLog(
          sanitized,
          'LOGIN_EMAIL',
          'WorkshopMember',
          sanitized.id,
          `${sanitized.displayName} (${sanitized.email}) masuk via email`
        );
        return {
          member: sanitized,
          isOwnerSession: isOwner,
          ownerMemberId: isOwner ? sanitized.id : null,
          snapshot: this.getFullSnapshot(),
        };
      }

      const invites = this.getKv<WorkshopInvite[]>('invites', []);
      const invite = invites.find(
        (inv) => inv.active && !inv.claimedByUid && inv.email.trim().toLowerCase() === cleanedEmail
      );

      if (!invite) {
        throw new QueueEngineError(
          403,
          'EMAIL_NOT_INVITED',
          'Email belum terdaftar atau belum diundang oleh Owner. Minta Owner mengundang email Anda terlebih dahulu.'
        );
      }

      const activePool = members.filter((m) => m.active);
      if (activePool.length >= WORKSHOP_CLOUD_CONSTANTS.MAX_ACTIVE_ACCOUNTS) {
        throw new QueueEngineError(
          400,
          'MAX_ACCOUNTS_REACHED',
          `Maksimum ${WORKSHOP_CLOUD_CONSTANTS.MAX_ACTIVE_ACCOUNTS} akun workshop aktif tercapai.`
        );
      }

      const newMemberId = generateId('acc');
      const newMember: WorkshopMember = {
        id: newMemberId,
        uid: newMemberId,
        firebaseUid: cleanUid,
        email: cleanedEmail,
        displayName: invite.displayName,
        role: invite.role,
        slotCode: invite.slotCode,
        linkedTechnicianId: invite.linkedTechnicianId ?? null,
        hasPin: false,
        pinUpdatedAt: null,
        active: true,
        createdAt: now,
        updatedAt: now,
      };

      const nextMembers = [...members, newMember];
      const nextInvites = invites.map((inv) =>
        inv.id === invite.id ? { ...inv, active: false, claimedByUid: newMemberId } : inv
      );

      this.setKv('members', nextMembers, now);
      this.setKv('invites', nextInvites, now);
      this.insertAuditLog(
        newMember,
        'CLAIM_EMAIL_INVITE',
        'WorkshopInvite',
        invite.id,
        `${newMember.displayName} (${cleanedEmail}) menerima undangan & masuk sebagai ${APP_ROLE_LABELS[newMember.role]}`
      );

      const snapshot = this.getFullSnapshot();
      const sanitized = snapshot.members.find((m) => m.id === newMemberId)!;
      const isOwner = sanitized.role === 'OWNER';
      return {
        member: sanitized,
        isOwnerSession: isOwner,
        ownerMemberId: isOwner ? sanitized.id : null,
        snapshot,
      };
    });
  }

  switchMemberAsOwner(
    ownerMemberId: string | undefined,
    targetMemberId: string
  ): {
    member: WorkshopMember;
    ownerMember: WorkshopMember;
    snapshot: ServerStateSnapshot;
  } {
    const owner = this.requireActor(ownerMemberId);
    if (owner.role !== 'OWNER') {
      throw new QueueEngineError(
        403,
        'FORBIDDEN_OWNER_ONLY',
        'Hanya Owner yang dapat berpindah masuk ke semua akun tanpa hambatan.'
      );
    }
    const cleanedTargetId = (targetMemberId ?? '').trim();
    if (!cleanedTargetId) {
      throw new QueueEngineError(400, 'TARGET_MEMBER_REQUIRED', 'ID akun tujuan wajib dipilih.');
    }

    return this.runTx(() => {
      const now = Date.now();
      const members = this.getKv<WorkshopMember[]>('members', []);
      const target = members.find((m) => m.id === cleanedTargetId);
      if (!target) {
        throw new QueueEngineError(404, 'MEMBER_NOT_FOUND', 'Akun workshop tujuan tidak ditemukan.');
      }

      if (!target.active) {
        const reactivated = members.map((m) =>
          m.id === target.id ? { ...m, active: true, updatedAt: now } : m
        );
        this.setKv('members', reactivated, now);
      }

      this.insertAuditLog(
        owner,
        'OWNER_SWITCH_ACCOUNT',
        'WorkshopMember',
        target.id,
        `Owner (${owner.displayName}) masuk ke akun ${target.displayName} (${APP_ROLE_LABELS[target.role]})`
      );

      const snapshot = this.getFullSnapshot();
      const sanitizedTarget = snapshot.members.find((m) => m.id === target.id)!;
      const sanitizedOwner = snapshot.members.find((m) => m.id === owner.id)!;
      return {
        member: sanitizedTarget,
        ownerMember: sanitizedOwner,
        snapshot,
      };
    });
  }

  createEmailInvite(
    actorId: string | undefined,
    input: {
      email: string;
      displayName: string;
      role: AppRole;
      slotCode?: string;
      linkedTechnicianId?: string | null;
      activateImmediately?: boolean;
    }
  ): ServerStateSnapshot {
    const actor = this.requireActor(actorId);
    if (actor.role !== 'OWNER') {
      throw new QueueEngineError(403, 'FORBIDDEN_OWNER_ONLY', 'Hanya Owner yang dapat mengundang akun via email.');
    }

    const email = (input.email ?? '').trim().toLowerCase();
    const displayName = (input.displayName ?? '').trim();
    if (!email || !email.includes('@') || !displayName) {
      throw new QueueEngineError(400, 'INVALID_INVITE', 'Nama lengkap dan alamat email yang valid wajib diisi.');
    }

    const role = input.role;
    const slotCode =
      (input.slotCode ?? '').trim().toUpperCase() ||
      (role === 'ADMIN' ? 'ADMIN' : role === 'QC_INSPECTOR' ? 'QC' : role === 'OWNER' ? 'OWNER' : 'TEK');

    return this.runTx(() => {
      const now = Date.now();
      const members = this.getKv<WorkshopMember[]>('members', []);
      const invites = this.getKv<WorkshopInvite[]>('invites', []);
      const existingMember = members.find((m) => m.email.trim().toLowerCase() === email);

      if (input.activateImmediately) {
        const activePool = members.filter((m) => m.active && m.id !== existingMember?.id);
        if (activePool.length >= WORKSHOP_CLOUD_CONSTANTS.MAX_ACTIVE_ACCOUNTS) {
          throw new QueueEngineError(
            400,
            'MAX_ACCOUNTS_REACHED',
            `Maksimum ${WORKSHOP_CLOUD_CONSTANTS.MAX_ACTIVE_ACCOUNTS} akun workshop aktif tercapai.`
          );
        }
        if (
          role === 'ADMIN' &&
          activePool.filter((m) => m.role === 'ADMIN').length >= WORKSHOP_CLOUD_CONSTANTS.MAX_ADMIN_ACCOUNTS
        ) {
          throw new QueueEngineError(
            400,
            'MAX_ADMIN_REACHED',
            `Maksimal ${WORKSHOP_CLOUD_CONSTANTS.MAX_ADMIN_ACCOUNTS} akun Admin Workshop aktif.`
          );
        }
        if (
          role === 'TECHNICIAN' &&
          activePool.filter((m) => m.role === 'TECHNICIAN').length >= WORKSHOP_CLOUD_CONSTANTS.MAX_TECHNICIAN_ACCOUNTS
        ) {
          throw new QueueEngineError(
            400,
            'MAX_TECH_REACHED',
            `Maksimal ${WORKSHOP_CLOUD_CONSTANTS.MAX_TECHNICIAN_ACCOUNTS} akun Teknisi aktif.`
          );
        }

        const memberId = existingMember?.id ?? generateId('acc');
        const nextMember: WorkshopMember = {
          id: memberId,
          uid: existingMember?.uid ?? memberId,
          email,
          displayName,
          role,
          slotCode,
          linkedTechnicianId: input.linkedTechnicianId ?? null,
          hasPin: existingMember?.hasPin ?? false,
          pinUpdatedAt: existingMember?.pinUpdatedAt ?? null,
          active: true,
          createdAt: existingMember?.createdAt ?? now,
          updatedAt: now,
        };
        const nextMembers = existingMember
          ? members.map((m) => (m.id === memberId ? nextMember : m))
          : [...members, nextMember];
        const nextInvites = invites.map((inv) =>
          inv.email.trim().toLowerCase() === email && inv.active && !inv.claimedByUid
            ? { ...inv, active: false, claimedByUid: memberId }
            : inv
        );
        this.setKv('members', nextMembers, now);
        this.setKv('invites', nextInvites, now);
        this.insertAuditLog(
          actor,
          existingMember ? 'UPDATE_WORKSHOP_MEMBER' : 'ADD_WORKSHOP_MEMBER',
          'WorkshopMember',
          memberId,
          `Owner mengaktifkan langsung akun ${displayName} (${email}) sebagai ${APP_ROLE_LABELS[role]}`
        );
        return this.getFullSnapshot();
      }

      if (existingMember && existingMember.active) {
        throw new QueueEngineError(
          409,
          'EMAIL_ALREADY_REGISTERED',
          `Email ${email} sudah terdaftar atas nama ${existingMember.displayName}.`
        );
      }

      const existingInvite = invites.find(
        (inv) => inv.active && !inv.claimedByUid && inv.email.trim().toLowerCase() === email
      );
      const inviteId = existingInvite?.id ?? generateId('inv');
      const inviteRecord: WorkshopInvite = {
        id: inviteId,
        email,
        displayName,
        role,
        slotCode,
        linkedTechnicianId: input.linkedTechnicianId ?? null,
        active: true,
        claimedByUid: null,
        createdByUid: actor.id,
        createdAt: existingInvite?.createdAt ?? now,
      };

      const nextInvites = existingInvite
        ? invites.map((inv) => (inv.id === inviteId ? inviteRecord : inv))
        : [inviteRecord, ...invites];

      this.setKv('invites', nextInvites, now);
      this.insertAuditLog(
        actor,
        'CREATE_EMAIL_INVITE',
        'WorkshopInvite',
        inviteId,
        `Owner mengundang ${displayName} (${email}) sebagai ${APP_ROLE_LABELS[role]}`
      );
      return this.getFullSnapshot();
    });
  }

  revokeEmailInvite(actorId: string | undefined, inviteId: string): ServerStateSnapshot {
    const actor = this.requireActor(actorId);
    if (actor.role !== 'OWNER') {
      throw new QueueEngineError(403, 'FORBIDDEN_OWNER_ONLY', 'Hanya Owner yang dapat membatalkan undangan email.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const invites = this.getKv<WorkshopInvite[]>('invites', []);
      const target = invites.find((inv) => inv.id === inviteId);
      if (!target) {
        throw new QueueEngineError(404, 'INVITE_NOT_FOUND', 'Undangan email tidak ditemukan.');
      }
      const nextInvites = invites.filter((inv) => inv.id !== inviteId);
      this.setKv('invites', nextInvites, now);
      this.insertAuditLog(
        actor,
        'REVOKE_EMAIL_INVITE',
        'WorkshopInvite',
        inviteId,
        `Owner membatalkan undangan email ${target.displayName} (${target.email})`
      );
      return this.getFullSnapshot();
    });
  }

  setupInitialOwnerPin(pin: string): { member: WorkshopMember; snapshot: ServerStateSnapshot } {
    const cleanedPin = (pin ?? '').trim();
    if (!/^\d{4,8}$/.test(cleanedPin)) {
      throw new QueueEngineError(400, 'INVALID_PIN_FORMAT', 'PIN wajib terdiri dari 4 sampai 8 digit angka.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const members = this.getKv<WorkshopMember[]>('members', createDefaultWorkshopMembers(now));
      const owner = members.find((m) => m.role === 'OWNER' && m.active) ?? members.find((m) => m.role === 'OWNER');
      if (!owner) {
        throw new QueueEngineError(404, 'OWNER_NOT_FOUND', 'Akun Owner tidak ditemukan.');
      }
      const existingPin = this.db.prepare('SELECT member_id FROM member_pins WHERE member_id = ?').get(owner.id);
      if (existingPin) {
        throw new QueueEngineError(
          409,
          'PIN_ALREADY_INITIALIZED',
          'PIN Owner sudah aktif. Masuk menggunakan PIN Owner saat ini untuk mengubahnya.'
        );
      }
      this.db
        .prepare('INSERT INTO member_pins (member_id, pin_hash, updated_at) VALUES (?, ?, ?)')
        .run(owner.id, this.hashPin(cleanedPin), now);
      const nextMembers = members.map((m) => {
        const { pinCode: _omit, ...rest } = m;
        void _omit;
        return m.id === owner.id ? { ...rest, hasPin: true, pinUpdatedAt: now, updatedAt: now } : rest;
      });
      this.setKv('members', nextMembers, now);
      this.insertAuditLog(owner, 'OWNER_PIN_INITIALIZED', 'WorkshopMember', owner.id, `PIN awal Owner ${owner.displayName} diaktifkan`);
      const snapshot = this.getFullSnapshot();
      const updatedOwner = snapshot.members.find((m) => m.id === owner.id)!;
      return { member: updatedOwner, snapshot };
    });
  }

  authenticateWithPin(memberId: string, pin: string): { member: WorkshopMember; snapshot: ServerStateSnapshot } {
    const cleanedId = (memberId ?? '').trim();
    const cleanedPin = (pin ?? '').trim();
    if (!cleanedId || !cleanedPin) {
      throw new QueueEngineError(400, 'PIN_REQUIRED', 'Akun dan PIN wajib diisi.');
    }
    const members = this.getKv<WorkshopMember[]>('members', []);
    const target = members.find((m) => m.id === cleanedId && m.active);
    if (!target) {
      throw new QueueEngineError(403, 'ACCOUNT_INACTIVE', 'Akun tidak ditemukan atau sedang nonaktif.');
    }
    const pinRow = this.db
      .prepare('SELECT pin_hash FROM member_pins WHERE member_id = ?')
      .get(target.id) as { pin_hash: string } | undefined;
    if (!pinRow) {
      throw new QueueEngineError(
        403,
        'PIN_NOT_CONFIGURED',
        target.role === 'OWNER'
          ? 'PIN Owner belum dibuat. Silakan buat PIN Owner terlebih dahulu.'
          : 'PIN akun ini belum diatur oleh Owner. Hubungi Owner untuk mengatur PIN.'
      );
    }
    if (!this.verifyPinHash(cleanedPin, pinRow.pin_hash)) {
      throw new QueueEngineError(401, 'INVALID_PIN', 'PIN salah. Periksa kembali PIN akun Anda.');
    }
    const snapshot = this.getFullSnapshot();
    const sanitized = snapshot.members.find((m) => m.id === target.id)!;
    return { member: sanitized, snapshot };
  }

  setMemberPin(actorId: string | undefined, targetMemberId: string, pin: string): ServerStateSnapshot {
    const actor = this.requireActor(actorId);
    if (actor.role !== 'OWNER') {
      throw new QueueEngineError(403, 'FORBIDDEN_OWNER_ONLY', 'Hanya Owner yang dapat mengatur atau mengubah PIN akun.');
    }
    const cleanedPin = (pin ?? '').trim();
    if (!/^\d{4,8}$/.test(cleanedPin)) {
      throw new QueueEngineError(400, 'INVALID_PIN_FORMAT', 'PIN wajib terdiri dari 4 sampai 8 digit angka.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const members = this.getKv<WorkshopMember[]>('members', []);
      const target = members.find((m) => m.id === targetMemberId);
      if (!target) {
        throw new QueueEngineError(404, 'MEMBER_NOT_FOUND', 'Akun workshop tidak ditemukan.');
      }
      this.db
        .prepare(
          `INSERT INTO member_pins (member_id, pin_hash, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(member_id) DO UPDATE SET pin_hash = excluded.pin_hash, updated_at = excluded.updated_at`
        )
        .run(target.id, this.hashPin(cleanedPin), now);
      const nextMembers = members.map((m) => {
        const { pinCode: _omit, ...rest } = m;
        void _omit;
        return m.id === target.id ? { ...rest, hasPin: true, pinUpdatedAt: now, updatedAt: now } : rest;
      });
      this.setKv('members', nextMembers, now);
      this.insertAuditLog(
        actor,
        'SET_MEMBER_PIN',
        'WorkshopMember',
        target.id,
        `Owner memperbarui PIN akses untuk ${target.displayName} (${target.slotCode})`
      );
      return this.getFullSnapshot();
    });
  }

  upsertWorkshopMember(
    actorId: string | undefined,
    input: {
      id?: string;
      email: string;
      displayName: string;
      role: AppRole;
      slotCode: string;
      linkedTechnicianId?: string | null;
      pin?: string;
      active?: boolean;
    }
  ): ServerStateSnapshot {
    const actor = this.requireActor(actorId);
    if (actor.role !== 'OWNER') {
      throw new QueueEngineError(403, 'FORBIDDEN_OWNER_ONLY', 'Hanya Owner yang dapat menambah atau mengubah slot akun workshop.');
    }
    const email = (input.email ?? '').trim().toLowerCase();
    const displayName = (input.displayName ?? '').trim();
    if (!email || !displayName) {
      throw new QueueEngineError(400, 'INVALID_MEMBER', 'Nama tampilan dan email akun wajib diisi.');
    }
    const cleanedPin = (input.pin ?? '').trim();
    if (cleanedPin && !/^\d{4,8}$/.test(cleanedPin)) {
      throw new QueueEngineError(400, 'INVALID_PIN_FORMAT', 'PIN opsional wajib terdiri dari 4 sampai 8 digit angka.');
    }

    return this.runTx(() => {
      const now = Date.now();
      const members = this.getKv<WorkshopMember[]>('members', []);
      const existing = input.id ? members.find((m) => m.id === input.id) : undefined;
      const emailConflict = members.find(
        (m) => m.id !== existing?.id && m.email.trim().toLowerCase() === email
      );
      if (emailConflict) {
        throw new QueueEngineError(
          409,
          'EMAIL_ALREADY_REGISTERED',
          `Email ${email} sudah digunakan oleh akun ${emailConflict.displayName}.`
        );
      }
      const desiredActive = input.active ?? existing?.active ?? true;

      const activePool = members.filter((m) => m.active && m.id !== existing?.id);
      if (desiredActive) {
        if (activePool.length >= WORKSHOP_CLOUD_CONSTANTS.MAX_ACTIVE_ACCOUNTS) {
          throw new QueueEngineError(400, 'MAX_ACCOUNTS_REACHED', `Maksimum ${WORKSHOP_CLOUD_CONSTANTS.MAX_ACTIVE_ACCOUNTS} akun workshop aktif tercapai.`);
        }
        if (input.role === 'ADMIN' && activePool.filter((m) => m.role === 'ADMIN').length >= WORKSHOP_CLOUD_CONSTANTS.MAX_ADMIN_ACCOUNTS) {
          throw new QueueEngineError(400, 'MAX_ADMIN_REACHED', `Maksimal ${WORKSHOP_CLOUD_CONSTANTS.MAX_ADMIN_ACCOUNTS} akun Admin Workshop aktif.`);
        }
        if (input.role === 'TECHNICIAN' && activePool.filter((m) => m.role === 'TECHNICIAN').length >= WORKSHOP_CLOUD_CONSTANTS.MAX_TECHNICIAN_ACCOUNTS) {
          throw new QueueEngineError(400, 'MAX_TECH_REACHED', `Maksimal ${WORKSHOP_CLOUD_CONSTANTS.MAX_TECHNICIAN_ACCOUNTS} akun Teknisi aktif.`);
        }
      }

      const memberId = existing?.id ?? generateId('acc');
      if (cleanedPin) {
        this.db
          .prepare(
            `INSERT INTO member_pins (member_id, pin_hash, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(member_id) DO UPDATE SET pin_hash = excluded.pin_hash, updated_at = excluded.updated_at`
          )
          .run(memberId, this.hashPin(cleanedPin), now);
      }

      const hasPinRow = Boolean(this.db.prepare('SELECT member_id FROM member_pins WHERE member_id = ?').get(memberId));
      const nextMember: WorkshopMember = {
        id: memberId,
        uid: existing?.uid ?? memberId,
        firebaseUid: existing?.firebaseUid ?? null,
        email,
        displayName,
        role: input.role,
        slotCode: (input.slotCode ?? '').trim().toUpperCase() || (input.role === 'ADMIN' ? 'ADMIN' : 'TEK'),
        linkedTechnicianId: input.linkedTechnicianId ?? null,
        hasPin: hasPinRow,
        pinUpdatedAt: cleanedPin ? now : (existing?.pinUpdatedAt ?? null),
        active: desiredActive,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      const nextMembers = existing
        ? members.map((m) => (m.id === memberId ? nextMember : m))
        : [...members, nextMember];

      this.setKv('members', nextMembers, now);
      this.insertAuditLog(
        actor,
        existing ? 'UPDATE_WORKSHOP_MEMBER' : 'ADD_WORKSHOP_MEMBER',
        'WorkshopMember',
        memberId,
        `${existing ? 'Perbarui' : 'Tambah'} akun ${displayName} (${APP_ROLE_LABELS[input.role]})`
      );
      return this.getFullSnapshot();
    });
  }

  /**
   * Synchronizes non-queue KV collections (inventory, payrolls, opex, templates, catalog, settings, members)
   * without overwriting server-authoritative queue/production tables.
   */
  syncNonQueueCollections(
    actorId: string | undefined,
    patch: Partial<ServerStateSnapshot>,
    auditEntry?: { action: string; entityType: string; entityId: string; details: string }
  ): ServerStateSnapshot {
    const actor = this.requireActor(actorId);
    if ((patch.members !== undefined || patch.invites !== undefined) && actor.role !== 'OWNER') {
      throw new QueueEngineError(403, 'FORBIDDEN_OWNER_ONLY', 'Hanya Owner yang dapat mengelola akun workshop.');
    }
    if (
      (patch.settings !== undefined || patch.templates !== undefined || patch.technicians !== undefined || patch.catalogItems !== undefined) &&
      !MANAGER_ROLES.has(actor.role)
    ) {
      throw new QueueEngineError(403, 'FORBIDDEN_SUPERVISOR_ONLY', 'Pengaturan master hanya diizinkan untuk Owner / Admin / QC.');
    }
    const kvKeys: Array<keyof ServerStateSnapshot> = [
      'settings',
      'members',
      'invites',
      'technicians',
      'templates',
      'catalogItems',
      'inventoryItems',
      'inventoryMovements',
      'customers',
      'partners',
      'pairInventoryUsage',
      'paymentTransactions',
      'holdRequests',
      'reworkRecords',
      'googleSyncLogs',
      'workPhotos',
      'orderPhotos',
      'payrolls',
      'payrollPayments',
      'adjustments',
      'archiveBatches',
      'auditLogs',
      'operatingExpenses',
      'otherFinancialEntries',
      'ownerTarget',
      'financialSnapshots',
      'printerSettings',
      'whatsappTemplates',
      'whatsappLogs',
      'whatsappAgentConfig',
      'cashAccounts',
      'cashTransactions',
      'financialBudgets',
      'budgetRevisions',
      'techScoreWeights',
      'capacityConfig',
      'serviceMaterialRecipes',
      'materialConsumptionRecords',
      'sopTemplates',
      'sopExecutionRecords',
      'deliveryJobs',
      'loyaltyConfig',
      'customerMemberships',
      'loyaltyTransactions',
      'customerFeedback',
      'referralRecords',
      'anomalyAlerts',
      'aiAssessments',
      'outboxEvents',
      'marketingResearchJobs',
      'marketingResearchSources',
      'marketingReports',
      'marketingInsights',
      'marketingRecommendations',
      'marketingCampaigns',
      'marketingExperiments',
      'marketingAgentSettings',
      'marketingAgentLogs',
      'sopDocuments',
      'marketingEconomicAnalyses',
    ];
    this.runTx(() => {
      const now = Date.now();
      kvKeys.forEach((k) => {
        if (patch[k] !== undefined) {
          if (k === 'members' && Array.isArray(patch.members)) {
            const sanitizedList = patch.members.map((m) => {
              const { pinCode: maybePin, ...rest } = m;
              if (actor.role === 'OWNER' && maybePin && /^\d{4,8}$/.test(maybePin.trim())) {
                const exists = this.db.prepare('SELECT member_id FROM member_pins WHERE member_id = ?').get(m.id);
                if (!exists) {
                  this.db
                    .prepare('INSERT INTO member_pins (member_id, pin_hash, updated_at) VALUES (?, ?, ?)')
                    .run(m.id, this.hashPin(maybePin.trim()), now);
                }
              }
              return rest as WorkshopMember;
            });
            const activeIds = new Set(sanitizedList.map((m) => m.id));
            const pinRows = this.db.prepare('SELECT member_id FROM member_pins').all() as Array<{ member_id: string }>;
            pinRows.forEach((row) => {
              if (!activeIds.has(row.member_id)) {
                this.db.prepare('DELETE FROM member_pins WHERE member_id = ?').run(row.member_id);
              }
            });
            this.setKv('members', sanitizedList, now);
          } else if (k === 'settings' && patch.settings && typeof patch.settings === 'object') {
            const existingSettings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
            const incomingBackup: Partial<BackupSettings> =
              patch.settings.backupSettings && typeof patch.settings.backupSettings === 'object'
                ? patch.settings.backupSettings
                : {};
            const existingBackup: Partial<BackupSettings> =
              existingSettings.backupSettings && typeof existingSettings.backupSettings === 'object'
                ? existingSettings.backupSettings
                : {};
            const defaultBackup = createDefaultBackupSettings(now);
            const validModes: BackupPhotoResolutionMode[] = ['ALL_VARIANTS', 'ORIGINAL_ONLY', 'MEDIUM_COMPACT'];
            const resolvedMode: BackupPhotoResolutionMode = validModes.includes(
              (incomingBackup.photoResolutionMode ?? existingBackup.photoResolutionMode) as BackupPhotoResolutionMode
            )
              ? ((incomingBackup.photoResolutionMode ?? existingBackup.photoResolutionMode) as BackupPhotoResolutionMode)
              : defaultBackup.photoResolutionMode;
            const mergedBackup: BackupSettings = {
              includeAllPhotos:
                incomingBackup.includeAllPhotos ?? existingBackup.includeAllPhotos ?? defaultBackup.includeAllPhotos,
              photoResolutionMode: resolvedMode,
              includeOrderAndWorkPhotos:
                incomingBackup.includeOrderAndWorkPhotos ??
                existingBackup.includeOrderAndWorkPhotos ??
                defaultBackup.includeOrderAndWorkPhotos,
              includeFinanceReceipts:
                incomingBackup.includeFinanceReceipts ??
                existingBackup.includeFinanceReceipts ??
                defaultBackup.includeFinanceReceipts,
              includeKasDapurAttachments:
                incomingBackup.includeKasDapurAttachments ??
                existingBackup.includeKasDapurAttachments ??
                defaultBackup.includeKasDapurAttachments,
              includeHrisAttendancePhotos:
                incomingBackup.includeHrisAttendancePhotos ??
                existingBackup.includeHrisAttendancePhotos ??
                defaultBackup.includeHrisAttendancePhotos,
              includePhotosInCheckpoint:
                incomingBackup.includePhotosInCheckpoint ??
                existingBackup.includePhotosInCheckpoint ??
                defaultBackup.includePhotosInCheckpoint,
              includePhotosInDrive:
                incomingBackup.includePhotosInDrive ??
                existingBackup.includePhotosInDrive ??
                defaultBackup.includePhotosInDrive,
              includePhotosInSupabase:
                incomingBackup.includePhotosInSupabase ??
                existingBackup.includePhotosInSupabase ??
                defaultBackup.includePhotosInSupabase,
              retentionCheckpointCount: Math.max(
                2,
                Math.min(
                  20,
                  Math.round(
                    Number(
                      incomingBackup.retentionCheckpointCount ??
                        existingBackup.retentionCheckpointCount ??
                        defaultBackup.retentionCheckpointCount
                    ) || 5
                  )
                )
              ),
              autoBackupIntervalMinutes: Math.max(
                1,
                Math.min(
                  1440,
                  Math.round(
                    Number(
                      incomingBackup.autoBackupIntervalMinutes ??
                        existingBackup.autoBackupIntervalMinutes ??
                        defaultBackup.autoBackupIntervalMinutes
                    ) || 5
                  )
                )
              ),
              updatedAt: now,
            };
            this.setKv(
              'settings',
              {
                ...createDefaultSystemSettings(now),
                ...existingSettings,
                ...patch.settings,
                backupSettings: mergedBackup,
                updatedAt: now,
              },
              now
            );
          } else {
            this.setKv(k, patch[k], now);
          }
        }
      });
      if (auditEntry && auditEntry.action && auditEntry.entityType) {
        this.insertAuditLog(actor, auditEntry.action, auditEntry.entityType, auditEntry.entityId, auditEntry.details);
      }
    });
    return this.getFullSnapshot();
  }

  createOrderWithShoes(
    actorId: string | undefined,
    params: {
      idempotencyKey?: string;
      customerName: string;
      customerPhone?: string;
      notes?: string;
      deadlineHours?: number;
      deadlineDays?: number;
      deadlineMillis?: number;
      createdAtOverride?: number;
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
    }
  ): { order: Order; shoes: Shoe[]; snapshot: ServerStateSnapshot; deduplicated?: boolean } {
    const actor = this.requireManager(actorId);
    const idempotencyKey = params.idempotencyKey?.trim() || undefined;
    if (!params.customerName.trim() || params.shoes.length === 0) {
      throw new QueueEngineError(400, 'INVALID_ORDER', 'Nama pelanggan / mitra dan minimal 1 pasang sepatu wajib diisi.');
    }

    const normalizedShoeLines = (shoeInput: NewShoeInput, catalogItems: MasterServiceItem[]): ShoeServiceLine[] =>
      this.normalizeNewShoeLines(shoeInput, catalogItems);

    return this.runTx(() => {
      if (idempotencyKey) {
        const dup = this.db
          .prepare('SELECT response_json FROM idempotency_keys WHERE key = ?')
          .get(idempotencyKey) as { response_json: string } | undefined;
        if (dup) {
          const parsed = JSON.parse(dup.response_json) as { orderId?: string; order?: Order };
          const existingOrderId = parsed.orderId ?? parsed.order?.id;
          const existingOrderRow = existingOrderId
            ? (this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(existingOrderId) as
                | { data_json: string }
                | undefined)
            : undefined;
          if (existingOrderRow) {
            const existingOrder = JSON.parse(existingOrderRow.data_json) as Order;
            const existingShoes = (
              this.db.prepare('SELECT data_json FROM shoes WHERE order_id = ?').all(existingOrder.id) as Array<{
                data_json: string;
              }>
            ).map((r) => JSON.parse(r.data_json) as Shoe);
            return {
              order: existingOrder,
              shoes: existingShoes,
              snapshot: this.getFullSnapshot(),
              deduplicated: true,
            };
          }
        }
      }

      const now = params.createdAtOverride ?? Date.now();
      const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
      const templates = this.getKv<ServiceTemplate[]>('templates', createDefaultServiceTemplates(now));
      const catalogItems = this.getKv<MasterServiceItem[]>('catalogItems', [...RESHOES_MASTER_CATALOG]);
      const inventoryItems = this.getKv<InventoryItem[]>('inventoryItems', [...DEFAULT_INVENTORY_ITEMS]);
      const inventoryMovements = this.getKv<InventoryMovement[]>('inventoryMovements', []);
      const orderPhotos = this.getKv<OrderPhoto[]>('orderPhotos', []);
      const customers = this.getKv<Customer[]>('customers', []);
      const partners = this.getKv<Partner[]>('partners', []);
      const pairUsages = this.getKv<PairInventoryUsage[]>('pairInventoryUsage', []);
      const paymentTxs = this.getKv<PaymentTransaction[]>('paymentTransactions', []);

      const entityType: OrderEntityType = params.billing.entityType === 'PARTNER' ? 'PARTNER' : 'CUSTOMER';
      let resolvedPartner: Partner | undefined;
      let resolvedCustomerId: string | null = params.billing.customerId ?? null;
      let resolvedPartnerId: string | null = params.billing.partnerId ?? null;

      if (entityType === 'PARTNER') {
        resolvedPartner =
          partners.find((p) => p.id === resolvedPartnerId) ??
          partners.find((p) => p.partnerName.toLowerCase() === params.customerName.trim().toLowerCase());
        resolvedPartnerId = resolvedPartner?.id ?? resolvedPartnerId;
        resolvedCustomerId = null; // Strict Customer vs Partner isolation
      }

      const nextSeq = settings.orderSequence + 1;
      const orderNumber = `ORD-${String(nextSeq).padStart(4, '0')}`;
      const orderId = generateId('ord');
      const effectiveHours =
        params.deadlineDays && params.deadlineDays > 0
          ? params.deadlineDays * 24
          : Math.max(1, params.deadlineHours ?? 48);
      const deadlineMillis = params.deadlineMillis ?? now + effectiveHours * 3_600_000;

      const pricePending = entityType === 'PARTNER' && Boolean(params.billing.pricePending);
      const rawPaid = Math.max(0, params.billing.amountPaidRp);
      if (pricePending && rawPaid > 0) {
        throw new QueueEngineError(
          400,
          'PRICE_PENDING_NO_PAYMENT',
          'Order mitra dengan harga belum ditentukan belum dapat menerima pembayaran/DP.'
        );
      }

      const subtotal = pricePending
        ? 0
        : params.shoes.reduce(
            (a, s) => a + normalizedShoeLines(s, catalogItems).reduce((sum, l) => sum + Math.max(0, l.posPriceRp), 0),
            0
          );
      const totalBill = pricePending
        ? 0
        : Math.max(
            0,
            subtotal + Math.max(0, params.billing.expressFeeRp) + Math.max(0, params.billing.deliveryFeeRp) - Math.max(0, params.billing.discountRp)
          );
      const paid = pricePending ? 0 : rawPaid;
      if (paid > totalBill && totalBill > 0) {
        throw new QueueEngineError(400, 'PAYMENT_EXCEEDS_BALANCE', 'Nominal DP / pembayaran tidak boleh melebihi total tagihan.');
      }
      const paymentStatus: OrderPaymentStatus = pricePending ? 'UNPAID' : paid <= 0 ? 'UNPAID' : paid >= totalBill ? 'PAID' : 'DP';
      const displayName = resolvedPartner?.partnerName ?? params.customerName.trim();
      const displayPhone = params.customerPhone?.trim() || resolvedPartner?.phone || null;

      // Update Customer DB (only when entityType === 'CUSTOMER')
      let nextCustomers = [...customers];
      if (entityType === 'CUSTOMER') {
        const cleanPhone = (params.customerPhone ?? '').trim();
        const existingIdx = nextCustomers.findIndex(
          (c) =>
            (resolvedCustomerId && c.id === resolvedCustomerId) ||
            (cleanPhone && c.phone === cleanPhone && c.name.toLowerCase() === displayName.toLowerCase()) ||
            (!cleanPhone && c.name.toLowerCase() === displayName.toLowerCase())
        );
        if (existingIdx >= 0) {
          const cur = nextCustomers[existingIdx];
          const totalOrders = cur.totalOrders + 1;
          const totalPairs = cur.totalPairs + params.shoes.length;
          const totalSpentRp = cur.totalSpentRp + totalBill;
          const nextSeg =
            cur.segment === 'VIP' || totalSpentRp >= 1_500_000 ? 'VIP' : totalOrders >= 2 ? 'REPEAT' : cur.segment;
          nextCustomers[existingIdx] = {
            ...cur,
            phone: cleanPhone || cur.phone,
            firstTxAt: cur.firstTxAt ?? now,
            lastTxAt: now,
            totalOrders,
            totalPairs,
            totalSpentRp,
            segment: nextSeg,
            updatedAt: now,
          };
          resolvedCustomerId = cur.id;
        } else {
          const newCustId = resolvedCustomerId || generateId('cust');
          const custCode = `CUST-${String(nextCustomers.length + 1).padStart(4, '0')}`;
          nextCustomers = [
            {
              id: newCustId,
              customerCode: custCode,
              name: displayName,
              phone: cleanPhone,
              address: null,
              firstTxAt: now,
              lastTxAt: now,
              totalOrders: 1,
              totalPairs: params.shoes.length,
              totalSpentRp: totalBill,
              segment: totalBill >= 1_500_000 ? 'VIP' : 'NEW',
              notes: null,
              createdAt: now,
              updatedAt: now,
            },
            ...nextCustomers,
          ];
          resolvedCustomerId = newCustId;
        }
      }

      const newOrder: Order = {
        id: orderId,
        orderNumber,
        entityType,
        customerId: resolvedCustomerId,
        partnerId: resolvedPartnerId,
        partnerName: resolvedPartner?.partnerName ?? (entityType === 'PARTNER' ? displayName : null),
        partnerOrderNumber: params.billing.partnerOrderNumber?.trim() || (entityType === 'PARTNER' ? `MTR-${orderNumber}` : null),
        customerName: displayName,
        customerPhone: displayPhone,
        notes: params.notes?.trim() || null,
        status: 'OPEN',
        totalShoes: params.shoes.length,
        archived: false,
        archiveBatchId: null,
        deadlineMillis,
        createdAt: now,
        updatedAt: now,
        posSubtotalRp: subtotal,
        expressFeeRp: Math.max(0, params.billing.expressFeeRp),
        deliveryFeeRp: Math.max(0, params.billing.deliveryFeeRp),
        discountRp: Math.max(0, params.billing.discountRp),
        otherDirectCostRp: Math.max(0, params.billing.otherDirectCostRp ?? 0),
        totalBillRp: totalBill,
        downPaymentRp: paid,
        amountPaidRp: paid,
        paymentStatus,
        ...(pricePending ? { pricePending: true } : {}),
        paymentMethod: params.billing.paymentMethod,
        orderSource:
          entityType === 'PARTNER' && params.billing.orderSource === 'POS_COUNTER'
            ? 'B2B'
            : params.billing.orderSource,
        recognizedAtMillis: null,
      };
      this.saveOrder(newOrder);

      const nextPaymentTxs = [...paymentTxs];
      let initialPaymentTx: PaymentTransaction | null = null;
      if (paid > 0) {
        initialPaymentTx = {
          id: generateId('ptx'),
          orderId,
          orderNumber,
          entityType,
          customerId: resolvedCustomerId,
          partnerId: resolvedPartnerId,
          transactionType: paid >= totalBill ? 'PAYMENT' : 'DP',
          amountRp: paid,
          method: params.billing.paymentMethod || 'Tunai',
          paymentDateMillis: now,
          notes: params.billing.paymentNotes?.trim() || (paid >= totalBill ? 'Pelunasan saat order masuk' : 'DP awal manual'),
          reversedTransactionId: null,
          actorId: actor.id,
          actorName: actor.displayName,
          createdAt: now,
        };
        nextPaymentTxs.unshift(initialPaymentTx);
      }

      const maxGlobalRow = this.db.prepare('SELECT COALESCE(MAX(global_queue_seq), 0) AS max_seq FROM shoes').get() as {
        max_seq: number;
      };
      let nextGlobalSeq = maxGlobalRow.max_seq;
      let nextQueueCounter = Math.max(settings.queueSequenceCounter ?? 0, nextGlobalSeq);

      const createdShoes: Shoe[] = [];
      const newMovements: InventoryMovement[] = [];
      const newPairUsages: PairInventoryUsage[] = [];
      const updatedInventory = [...inventoryItems];
      const stageQueueKeysToRecompute = new Set<string>();

      params.shoes.forEach((shoeInput, idx) => {
        nextGlobalSeq += 1;
        nextQueueCounter += 1;
        const shoeId = generateId('shoe');
        const shoeCode = `SH-${String(nextSeq).padStart(4, '0')}-${String(idx + 1).padStart(2, '0')}`;
        const queueCode = `RSQ-${String(nextQueueCounter).padStart(3, '0')}`;
        const shoeDeadlineMillis =
          shoeInput.deadlineMillis ??
          (shoeInput.deadlineDays && shoeInput.deadlineDays > 0
            ? now + shoeInput.deadlineDays * 86_400_000
            : deadlineMillis);

        const rawServiceLines = normalizedShoeLines(shoeInput, catalogItems);
        const serviceLines = pricePending ? rawServiceLines.map((l) => ({ ...l, posPriceRp: 0 })) : rawServiceLines;
        const primaryLine = serviceLines[0];
        const primaryTpl =
          resolveTemplateForService({
            templates,
            templateId: primaryLine.templateId,
            serviceCode: primaryLine.serviceCode,
            serviceCatalogCode: primaryLine.serviceCatalogCode,
            catalogItems,
          }) ?? templates[0];

        const flattenedStages: Array<{
          line: ShoeServiceLine;
          tpl: ServiceTemplate;
          displayServiceName: string;
          stg: ServiceTemplate['stageConfigs'][number];
          computedWage: ComputedStageWage;
        }> = [];
        const lineNames: string[] = [];

        serviceLines.forEach((line) => {
          const tpl =
            resolveTemplateForService({
              templates,
              templateId: line.templateId,
              serviceCode: line.serviceCode,
              serviceCatalogCode: line.serviceCatalogCode,
              catalogItems,
            }) ?? templates[0];
          const displayServiceName = line.catalogDisplayName?.trim() || tpl.name;
          lineNames.push(displayServiceName);
          const activeStages = [...tpl.stageConfigs]
            .filter((s) => s.active)
            .sort((a, b) => a.orderIndex - b.orderIndex);
          const stageWages = computeStageWagesForTemplateLine({
            template: tpl,
            stages: activeStages,
            linePosPriceRp: line.posPriceRp,
            settings,
          });
          activeStages.forEach((stg, stgIdx) => {
            flattenedStages.push({
              line,
              tpl,
              displayServiceName,
              stg,
              computedWage: stageWages[stgIdx] ?? {
                stageCode: stg.stageCode,
                wageRp: stg.tariffRp,
                wageSourceMode: 'POLICY',
                wagePercentSnapshot: null,
                serviceLinePriceRp: line.posPriceRp,
              },
            });
          });
        });

        const combinedServiceName = lineNames.join(' + ');
        const shoePosPriceRp = pricePending ? 0 : serviceLines.reduce((sum, l) => sum + Math.max(0, l.posPriceRp), 0);
        const shoeMaterialCostRp = serviceLines.reduce((sum, l) => sum + Math.max(0, l.directMaterialCostRp), 0);
        const shoeOtherCostRp = serviceLines.reduce((sum, l) => sum + Math.max(0, l.otherDirectCostRp ?? 0), 0);

        const shoe: Shoe = {
          id: shoeId,
          orderId,
          orderNumber,
          shoeCode,
          queueCode,
          entityType,
          customerId: resolvedCustomerId,
          partnerId: resolvedPartnerId,
          partnerName: newOrder.partnerName ?? null,
          customerName: newOrder.customerName,
          brand: shoeInput.brand.trim(),
          model: shoeInput.model.trim() || null,
          color: shoeInput.color.trim() || null,
          material: shoeInput.material.trim() || null,
          serviceCode: primaryLine.serviceCode,
          serviceName: combinedServiceName,
          serviceLines,
          templateId: primaryTpl.id,
          templateVersion: primaryTpl.version,
          initialConditionNotes: shoeInput.initialConditionNotes.trim() || null,
          qrPayload: `RESHOES|${orderNumber}|${shoeCode}|${queueCode}|${shoeId}`,
          status: 'WAITING',
          currentStageIndex: 0,
          totalStages: Math.max(1, flattenedStages.length),
          archived: false,
          archiveBatchId: null,
          deadlineMillis: shoeDeadlineMillis,
          createdAt: now,
          updatedAt: now,
          serviceCatalogCode: primaryLine.serviceCatalogCode,
          financialCategory: primaryLine.financialCategory,
          posPriceRp: shoePosPriceRp,
          ...(pricePending ? { pricePending: true } : {}),
          directMaterialCostRp: shoeMaterialCostRp,
          otherDirectCostRp: shoeOtherCostRp,
          recognizedRevenueAtMillis: null,
          globalQueueSeq: nextGlobalSeq,
          queueStatus: 'ACTIVE',
          holdReason: null,
          heldById: null,
          heldAtMillis: null,
          stageTransitionFlag: false,
          lastStageTransitionAtMillis: null,
          isExpressPriority: params.billing.expressFeeRp > 0,
          priorityReason: params.billing.expressFeeRp > 0 ? 'Express Order' : null,
        };
        this.saveShoe(shoe);
        createdShoes.push(shoe);

        flattenedStages.forEach(({ line, tpl, displayServiceName, stg, computedWage }, flatIdx) => {
          const stageQueueKey = `${line.serviceCode}:${stg.stageCode}`;
          stageQueueKeysToRecompute.add(stageQueueKey);

          const maxQRow = this.db
            .prepare('SELECT COALESCE(MAX(queue_number), 0) AS max_q FROM work_assignments WHERE stage_queue_key = ? AND archived = 0')
            .get(stageQueueKey) as { max_q: number };
          const queueNumber = maxQRow.max_q + 1;

          const asg: WorkAssignment = {
            id: generateId('asg'),
            orderId,
            orderNumber,
            shoeId,
            shoeCode,
            shoeSummary: `${shoe.brand}${shoe.model ? ` ${shoe.model}` : ''} (${shoe.color || '-'})`,
            serviceCode: line.serviceCode,
            serviceName: displayServiceName,
            templateId: tpl.id,
            stageCode: stg.stageCode,
            stageName: serviceLines.length > 1 ? `${stg.name} (${displayServiceName})` : stg.name,
            stageOrder: flatIdx,
            requiredSkill: stg.requiredSkill,
            estimatedMinutes: stg.estimatedMinutes,
            wageSnapshotRp: computedWage.wageRp,
            wageSourceMode: computedWage.wageSourceMode,
            wagePercentSnapshot: computedWage.wagePercentSnapshot,
            serviceLinePriceRp: computedWage.serviceLinePriceRp,
            requireQc: stg.requireQc,
            requirePhotoBefore: stg.requirePhotoBefore,
            requirePhotoProcess: stg.requirePhotoProcess,
            requirePhotoAfter: stg.requirePhotoAfter,
            status: flatIdx === 0 ? 'WAITING' : 'LOCKED',
            technicianId: null,
            technicianName: null,
            assignedToAccountId: null,
            workNotes: null,
            qcRejectionReason: null,
            reworkCount: 0,
            photoCount: 0,
            archived: false,
            archiveBatchId: null,
            deadlineMillis: shoeDeadlineMillis,
            queueNumber,
            stageQueueKey,
            claimedAtMillis: null,
            startedAtMillis: null,
            completedAtMillis: null,
            approvedAtMillis: null,
            createdAt: now,
            updatedAt: now,
          };
          this.saveAssignment(asg);
        });

        this.notifyManagers({
          workOrderId: shoe.id,
          shoeCode: shoe.shoeCode,
          type: 'NEW_ORDER',
          title: 'Order Baru Masuk',
          message: `${queueCode} · ${shoe.shoeCode} (${shoe.serviceName})`,
          keyPrefix: `new_order:${shoe.id}`,
          deepLinkScreen: 'production_control_center',
        });

        serviceLines.forEach((line) => {
          const invId = resolveInventoryItemIdForShoe(line, catalogItems);
          if (invId) {
            const qty = Math.max(1, line.inventoryUsageQty || 1);
            const itemIdx = updatedInventory.findIndex((i) => i.id === invId);
            if (itemIdx >= 0) {
              const target = updatedInventory[itemIdx];
              const before = target.currentStock;
              const after = before - qty;
              updatedInventory[itemIdx] = { ...target, currentStock: after, updatedAt: now };
              newMovements.push({
                id: generateId('mov'),
                itemId: target.id,
                itemName: target.name,
                movementType: 'STOCK_OUT_ORDER',
                quantityDelta: -qty,
                stockBefore: before,
                stockAfter: after,
                unitCostRp: target.unitCostRp,
                referenceOrderId: orderId,
                referenceOrderNumber: orderNumber,
                referenceShoeCode: shoeCode,
                notes: `Pemakaian otomatis order ${orderNumber} (${shoeCode} - ${line.catalogDisplayName})`,
                actorUid: actor.id,
                actorName: actor.displayName,
                createdAt: now,
              });
              newPairUsages.push({
                id: generateId('piu'),
                orderId,
                orderNumber,
                shoeId,
                shoeCode,
                inventoryItemId: target.id,
                inventoryItemName: target.name,
                unit: target.unit,
                quantityUsed: qty,
                unitCostRp: target.unitCostRp,
                totalCostRp: qty * target.unitCostRp,
                stockBefore: before,
                stockAfter: after,
                status: 'CONSUMED',
                notes: `Otomatis dari layanan ${line.catalogDisplayName}`,
                actorId: actor.id,
                actorName: actor.displayName,
                createdAt: now,
                updatedAt: now,
              });
            }
          }
        });
      });

      const createdOrderPhotos: OrderPhoto[] = [];
      if (params.initialPhotos?.length) {
        params.initialPhotos.forEach((p, idx) => {
          const targetShoe =
            p.targetShoeIndex !== null && p.targetShoeIndex !== undefined ? createdShoes[p.targetShoeIndex] : createdShoes[0];
          const photoId = generateId('oph');
          let resolvedPhotoId = photoId;
          let refUrl = p.dataUrl;
          let thumbnailUrl: string | null = null;
          let mediumUrl: string | null = null;
          let originalUrl: string | null = null;
          let checksumSha256: string | null = null;
          let uploadStatus: OrderPhoto['uploadStatus'] = 'COMPLETED';

          if (p.dataUrl && p.dataUrl.startsWith('data:image/')) {
            try {
              const savedMedia = this.syncMedia.saveMediaUpload({
                photoId,
                actor,
                transactionId: orderNumber,
                orderId,
                shoeId: targetShoe?.id ?? null,
                entityKind: 'ORDER_PHOTO',
                stageType: p.docType,
                originalDataUrl: p.dataUrl,
                idempotencyKey: `${orderId}:${photoId}`,
              });
              resolvedPhotoId = savedMedia.asset.photoId;
              refUrl = savedMedia.asset.mediumUrl;
              thumbnailUrl = savedMedia.asset.thumbnailUrl;
              mediumUrl = savedMedia.asset.mediumUrl;
              originalUrl = savedMedia.asset.originalUrl;
              checksumSha256 = savedMedia.asset.checksumSha256;
              uploadStatus = savedMedia.asset.uploadStatus;
            } catch {
              // Fallback safely if payload is non-standard
            }
          }
          createdOrderPhotos.push({
            id: photoId,
            photoId: resolvedPhotoId,
            orderId,
            shoeId: targetShoe?.id ?? null,
            docType: p.docType,
            imageDataUrl: refUrl,
            thumbnailUrl,
            mediumUrl,
            originalUrl,
            checksumSha256,
            uploadStatus,
            isPrimary: p.isPrimary ?? idx === 0,
            caption: p.caption ?? 'Kondisi Awal Sepatu',
            uploadedById: actor.id,
            uploadedByName: actor.displayName,
            fileSizeBytes: p.sizeBytes,
            version: 1,
            updatedAt: now,
            createdAt: now,
          });
        });
      }

      this.setKv(
        'settings',
        { ...settings, orderSequence: nextSeq, queueSequenceCounter: nextQueueCounter, updatedAt: now },
        now
      );
      this.setKv('customers', nextCustomers, now);
      this.setKv('inventoryItems', updatedInventory, now);
      this.setKv('inventoryMovements', [...newMovements, ...inventoryMovements], now);
      this.setKv('pairInventoryUsage', [...newPairUsages, ...pairUsages], now);
      this.setKv('paymentTransactions', nextPaymentTxs, now);
      this.setKv('orderPhotos', [...createdOrderPhotos, ...orderPhotos], now);
      createdOrderPhotos.forEach((op) => {
        this.syncMedia.recordSyncChange({
          entityType: 'ORDER_PHOTO',
          recordId: op.id,
          operation: 'INSERT',
          version: op.version ?? 1,
          updatedBy: actor.id,
          actorName: actor.displayName,
          payload: op as unknown as Record<string, unknown>,
          createdAt: now,
        });
      });

      stageQueueKeysToRecompute.forEach((k) => this.recomputeAllStageQueues(k));
      this.insertAuditLog(
        actor,
        'CREATE_ORDER',
        'Order',
        orderId,
        `Order ${orderNumber} [${entityType}] masuk antrean (${createdShoes.length} pair, total Rp${totalBill.toLocaleString('id-ID')})`
      );

      if (initialPaymentTx) {
        this.processLoyaltyAndReferralOnPayment(newOrder, initialPaymentTx, actor, now);
      }

      if (idempotencyKey) {
        this.db
          .prepare(
            'INSERT OR IGNORE INTO idempotency_keys (key, action, actor_id, response_json, created_at) VALUES (?, ?, ?, ?, ?)'
          )
          .run(idempotencyKey, 'CREATE_ORDER', actor.id, JSON.stringify({ orderId: newOrder.id, orderNumber }), now);
      }

      this.setKv('explicit_operational_clear_at', 0, now);
      this.needsCloudRestore = false;
      this.cloudRestoreMode = 'NONE';
      return { order: newOrder, shoes: createdShoes, snapshot: this.getFullSnapshot(), deduplicated: false };
    });
  }

  findOrderByIdempotencyKey(
    actorId: string | undefined,
    idempotencyKey: string
  ): { found: boolean; order?: Order; shoes?: Shoe[]; snapshot?: ServerStateSnapshot } {
    this.requireActor(actorId);
    const cleanKey = idempotencyKey.trim();
    if (!cleanKey) return { found: false };
    const row = this.db
      .prepare('SELECT response_json FROM idempotency_keys WHERE key = ? AND action = ?')
      .get(cleanKey, 'CREATE_ORDER') as { response_json: string } | undefined;
    if (!row) return { found: false };
    try {
      const parsed = JSON.parse(row.response_json) as { orderId?: string; order?: Order };
      const orderId = parsed.orderId ?? parsed.order?.id;
      if (!orderId) return { found: false };
      const orderRow = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(orderId) as
        | { data_json: string }
        | undefined;
      if (!orderRow) return { found: false };
      const order = JSON.parse(orderRow.data_json) as Order;
      const shoes = (
        this.db.prepare('SELECT data_json FROM shoes WHERE order_id = ?').all(order.id) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as Shoe);
      return {
        found: true,
        order,
        shoes,
        snapshot: this.getFullSnapshot(),
      };
    } catch {
      return { found: false };
    }
  }

  /**
   * Atomic server-side claim with strict FIFO, skill, concurrency & idempotency enforcement.
   */
  claimStageTask(params: {
    actorId: string;
    assignmentId: string;
    technicianId?: string;
    idempotencyKey?: string;
    snapshotMode?: SnapshotResponseMode;
  }): { assignment: WorkAssignment; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(params.actorId);
    const technicians = this.getKv<Technician[]>('technicians', []);
    const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings());

    return this.runTx(() => {
      if (params.idempotencyKey) {
        const dup = this.db
          .prepare('SELECT response_json FROM idempotency_keys WHERE key = ?')
          .get(params.idempotencyKey) as { response_json: string } | undefined;
        if (dup) {
          const prevAsg = JSON.parse(dup.response_json) as WorkAssignment;
          return {
            assignment: prevAsg,
            snapshot: this.resolveSnapshotForMode(params.snapshotMode, { forceFullQueueTables: true }),
          };
        }
      }

      const row = this.db.prepare('SELECT data_json FROM work_assignments WHERE id = ?').get(params.assignmentId) as
        | { data_json: string }
        | undefined;
      if (!row) {
        throw new QueueEngineError(404, 'TASK_NOT_FOUND', 'Tahapan pekerjaan tidak ditemukan.');
      }
      const target = JSON.parse(row.data_json) as WorkAssignment;

      const shoeRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(target.shoeId) as
        | { data_json: string }
        | undefined;
      if (!shoeRow) {
        throw new QueueEngineError(404, 'WORK_ORDER_NOT_FOUND', 'Work Order sepatu tidak ditemukan.');
      }
      const shoe = JSON.parse(shoeRow.data_json) as Shoe;

      if ((shoe.queueStatus ?? 'ACTIVE') !== 'ACTIVE') {
        throw new QueueEngineError(
          409,
          'ORDER_HELD_OR_BLOCKED',
          `Work Order ${shoe.shoeCode} berstatus ${shoe.queueStatus} (${shoe.holdReason || 'ditahan supervisor'}).`
        );
      }

      if (target.status === 'CLAIMED' || target.status === 'IN_PROGRESS' || target.status === 'PENDING_QC' || target.status === 'APPROVED') {
        throw new QueueEngineError(
          409,
          'ALREADY_CLAIMED',
          `Pekerjaan sudah diambil oleh ${target.technicianName || 'teknisi lain'}.`
        );
      }

      if (target.status === 'LOCKED') {
        throw new QueueEngineError(
          409,
          'PREVIOUS_STAGE_INCOMPLETE',
          `Tahapan ${target.stageName} untuk ${target.shoeCode} belum dapat dimulai karena tahap sebelumnya belum selesai/disetujui.`
        );
      }

      // Always recompute FIFO right inside the write lock before evaluating eligibility
      const stageQueueKey = target.stageQueueKey ?? `${target.serviceCode}:${target.stageCode}`;
      this.recomputeAllStageQueues(stageQueueKey);

      const refreshedRow = this.db.prepare('SELECT data_json FROM work_assignments WHERE id = ?').get(params.assignmentId) as {
        data_json: string;
      };
      const refreshed = JSON.parse(refreshedRow.data_json) as WorkAssignment;

      if (refreshed.status !== 'READY') {
        // Find exact head-of-line blocker for informative error
        const headRow = this.db
          .prepare(
            `SELECT a.data_json FROM work_assignments a
             JOIN shoes s ON s.id = a.shoe_id
             WHERE a.stage_queue_key = ? AND a.status = 'READY' AND s.queue_status = 'ACTIVE' AND a.archived = 0
             ORDER BY a.queue_number ASC LIMIT 1`
          )
          .get(stageQueueKey) as { data_json: string } | undefined;
        const head = headRow ? (JSON.parse(headRow.data_json) as WorkAssignment) : null;
        throw new QueueEngineError(
          409,
          'FIFO_VIOLATION',
          head
            ? `Batas ${MAX_OPEN_QUEUE_PAIRS} pasang antrean terbuka pada tahap ${target.stageName} sedang penuh (dimulai dari ${head.shoeCode} #${head.queueNumber ?? 1}).`
            : `Tahapan ${target.stageName} belum masuk batas ${MAX_OPEN_QUEUE_PAIRS} pasang antrean terbuka.`
        );
      }

      const actorLinkedTech = actor.linkedTechnicianId
        ? technicians.find((t) => t.id === actor.linkedTechnicianId && t.active)
        : technicians.find((t) => t.linkedAccountId === actor.id && t.active);

      let assignee: Technician | undefined;
      if (MANAGER_ROLES.has(actor.role) && params.technicianId) {
        assignee = technicians.find((t) => t.id === params.technicianId && t.active);
      } else if (actorLinkedTech) {
        assignee = actorLinkedTech;
      } else if (MANAGER_ROLES.has(actor.role)) {
        assignee = technicians.find((t) => t.active && t.skills.includes(refreshed.requiredSkill)) ?? technicians.find((t) => t.active);
      }

      if (!assignee) {
        throw new QueueEngineError(400, 'NO_TECHNICIAN_PROFILE', 'Akun ini belum tertaut ke profil teknisi aktif.');
      }
      if (!MANAGER_ROLES.has(actor.role) && !assignee.skills.includes(refreshed.requiredSkill)) {
        throw new QueueEngineError(403, 'SKILL_MISMATCH', `Tahap ${refreshed.stageName} memerlukan keahlian ${refreshed.requiredSkill}.`);
      }

      const activeLoadRow = this.db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM work_assignments
           WHERE technician_id = ? AND archived = 0 AND status IN ('CLAIMED', 'IN_PROGRESS', 'REWORK')`
        )
        .get(assignee.id) as { cnt: number };
      const maxCap = Math.max(1, assignee.maxActiveTasks || settings.maxActiveTasksPerTech);
      if (activeLoadRow.cnt >= maxCap) {
        throw new QueueEngineError(
          409,
          'TECH_CAPACITY_FULL',
          `Kapasitas teknisi ${assignee.name} penuh (${activeLoadRow.cnt}/${maxCap} tugas aktif).`
        );
      }

      const now = Date.now();
      const claimed: WorkAssignment = {
        ...refreshed,
        status: 'CLAIMED',
        technicianId: assignee.id,
        technicianName: assignee.name,
        assignedToAccountId: actor.id,
        claimedAtMillis: now,
        updatedAt: now,
      };
      this.saveAssignment(claimed);

      if (shoe.status === 'WAITING' || shoe.stageTransitionFlag) {
        this.saveShoe({
          ...shoe,
          status: shoe.status === 'WAITING' ? 'IN_PROGRESS' : shoe.status,
          stageTransitionFlag: false,
          updatedAt: now,
        });
      }
      const orderRow = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(shoe.orderId) as { data_json: string } | undefined;
      if (orderRow) {
        const order = JSON.parse(orderRow.data_json) as Order;
        if (order.status === 'OPEN') {
          this.saveOrder({ ...order, status: 'IN_PROGRESS', updatedAt: now });
        }
      }

      this.insertStageHistory({
        id: generateId('hist'),
        orderId: claimed.orderId,
        orderNumber: claimed.orderNumber,
        shoeId: claimed.shoeId,
        shoeCode: claimed.shoeCode,
        assignmentId: claimed.id,
        stageCode: claimed.stageCode,
        stageName: claimed.stageName,
        previousStatus: 'READY',
        newStatus: 'CLAIMED',
        actorId: actor.id,
        actorName: actor.displayName,
        notes: `Antrean #${claimed.queueNumber ?? 1} diambil oleh ${assignee.name}`,
        createdAt: now,
      });

      this.insertAuditLog(
        actor,
        'CLAIM_STAGE',
        'WorkAssignment',
        claimed.id,
        `${assignee.name} mengambil antrean ${claimed.shoeCode} - ${claimed.stageName}`,
        {
          workOrderCode: claimed.shoeCode,
          stageName: claimed.stageName,
          oldValue: 'READY',
          newValue: 'CLAIMED',
        }
      );

      this.recomputeAllStageQueues(stageQueueKey);

      if (params.idempotencyKey) {
        this.db
          .prepare('INSERT OR IGNORE INTO idempotency_keys (key, action, actor_id, response_json, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(params.idempotencyKey, 'CLAIM', actor.id, JSON.stringify(claimed), now);
      }

      return { assignment: claimed, snapshot: this.resolveSnapshotForMode(params.snapshotMode) };
    });
  }

  startStageTask(params: {
    actorId: string;
    assignmentId: string;
    snapshotMode?: SnapshotResponseMode;
  }): { assignment: WorkAssignment; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(params.actorId);
    return this.runTx(() => {
      const row = this.db.prepare('SELECT data_json FROM work_assignments WHERE id = ?').get(params.assignmentId) as
        | { data_json: string }
        | undefined;
      if (!row) throw new QueueEngineError(404, 'TASK_NOT_FOUND', 'Tahapan tidak ditemukan.');
      const task = JSON.parse(row.data_json) as WorkAssignment;

      if (task.status !== 'CLAIMED' && task.status !== 'REWORK') {
        throw new QueueEngineError(409, 'INVALID_TRANSITION', `Status tahap (${task.status}) harus CLAIMED atau REWORK untuk memulai.`);
      }
      if (!MANAGER_ROLES.has(actor.role) && actor.linkedTechnicianId && task.technicianId !== actor.linkedTechnicianId) {
        throw new QueueEngineError(403, 'NOT_ASSIGNED_TECH', 'Pekerjaan ini sedang diklaim oleh teknisi lain.');
      }

      const now = Date.now();
      const prevStatus = task.status;
      const started: WorkAssignment = {
        ...task,
        status: 'IN_PROGRESS',
        startedAtMillis: task.startedAtMillis ?? now,
        updatedAt: now,
      };
      this.saveAssignment(started);

      const shoeRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(task.shoeId) as { data_json: string } | undefined;
      if (shoeRow) {
        const shoe = JSON.parse(shoeRow.data_json) as Shoe;
        if ((shoe.queueStatus ?? 'ACTIVE') !== 'ACTIVE') {
          throw new QueueEngineError(
            409,
            'ORDER_HELD_OR_BLOCKED',
            `Work Order ${shoe.shoeCode} berstatus ${shoe.queueStatus} (${shoe.holdReason || 'ditahan supervisor'}).`
          );
        }
        this.saveShoe({ ...shoe, status: 'IN_PROGRESS', updatedAt: now });
      }

      this.insertStageHistory({
        id: generateId('hist'),
        orderId: started.orderId,
        orderNumber: started.orderNumber,
        shoeId: started.shoeId,
        shoeCode: started.shoeCode,
        assignmentId: started.id,
        stageCode: started.stageCode,
        stageName: started.stageName,
        previousStatus: prevStatus,
        newStatus: 'IN_PROGRESS',
        actorId: actor.id,
        actorName: actor.displayName,
        notes: 'Pengerjaan dimulai teknisi',
        createdAt: now,
      });

      this.processBomConsumptionForTrigger(started, 'ON_STAGE_START', actor, now);

      return { assignment: started, snapshot: this.resolveSnapshotForMode(params.snapshotMode) };
    });
  }

  unclaimStageTask(params: {
    actorId: string;
    assignmentId: string;
    reason?: string;
    idempotencyKey?: string;
    snapshotMode?: SnapshotResponseMode;
  }): { assignment: WorkAssignment; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(params.actorId);
    return this.runTx(() => {
      if (params.idempotencyKey) {
        const dup = this.db
          .prepare('SELECT response_json FROM idempotency_keys WHERE key = ?')
          .get(params.idempotencyKey) as { response_json: string } | undefined;
        if (dup) {
          const parsed = JSON.parse(dup.response_json) as WorkAssignment;
          return { assignment: parsed, snapshot: this.resolveSnapshotForMode(params.snapshotMode) };
        }
      }

      const row = this.db.prepare('SELECT data_json FROM work_assignments WHERE id = ?').get(params.assignmentId) as
        | { data_json: string }
        | undefined;
      if (!row) throw new QueueEngineError(404, 'TASK_NOT_FOUND', 'Tahapan tidak ditemukan.');
      const task = JSON.parse(row.data_json) as WorkAssignment;

      if (task.archived) {
        throw new QueueEngineError(409, 'TASK_ARCHIVED', 'Tahapan sudah diarsipkan dan tidak dapat dibatalkan.');
      }
      if (task.status !== 'CLAIMED' && task.status !== 'IN_PROGRESS') {
        throw new QueueEngineError(
          409,
          'INVALID_TRANSITION',
          `Tahap berstatus ${task.status} tidak dapat dibatalkan klaimnya. Hanya tahap yang baru diklaim atau sedang dikerjakan (belum kirim QC) yang bisa dilepas.`
        );
      }

      const isManager = MANAGER_ROLES.has(actor.role);
      const isAssignedTech =
        (actor.linkedTechnicianId && task.technicianId === actor.linkedTechnicianId) ||
        (task.assignedToAccountId && task.assignedToAccountId === actor.id);
      if (!isManager && !isAssignedTech) {
        throw new QueueEngineError(
          403,
          'NOT_ASSIGNED_TECH',
          'Hanya teknisi yang mengklaim tahap ini atau supervisor/owner yang dapat membatalkan klaim.'
        );
      }

      const now = Date.now();
      const prevStatus = task.status;
      const prevTechName = task.technicianName || actor.displayName;
      const reasonText = params.reason?.trim() || 'Dibatalkan oleh teknisi (salah klaim)';
      const stageQueueKey = task.stageQueueKey ?? `${task.serviceCode}:${task.stageCode}`;

      const released: WorkAssignment = {
        ...task,
        status: 'READY',
        technicianId: null,
        technicianName: null,
        assignedToAccountId: null,
        claimedAtMillis: null,
        startedAtMillis: null,
        updatedAt: now,
      };
      this.saveAssignment(released);

      // Return shoe to WAITING only if no other stage on the same shoe is actively worked or waiting QC
      const siblingRows = this.db
        .prepare('SELECT data_json FROM work_assignments WHERE shoe_id = ? AND id != ? AND archived = 0')
        .all(task.shoeId, task.id) as Array<{ data_json: string }>;
      const hasOtherActiveStage = siblingRows.some((r) => {
        const sib = JSON.parse(r.data_json) as WorkAssignment;
        return (
          sib.status === 'CLAIMED' ||
          sib.status === 'IN_PROGRESS' ||
          sib.status === 'PENDING_QC' ||
          sib.status === 'REWORK'
        );
      });

      const shoeRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(task.shoeId) as
        | { data_json: string }
        | undefined;
      if (shoeRow && !hasOtherActiveStage) {
        const shoe = JSON.parse(shoeRow.data_json) as Shoe;
        if (shoe.status === 'IN_PROGRESS') {
          this.saveShoe({
            ...shoe,
            status: 'WAITING',
            updatedAt: now,
          });
        }
      }

      const orderShoeRows = this.db
        .prepare('SELECT data_json FROM shoes WHERE order_id = ? AND archived = 0')
        .all(task.orderId) as Array<{ data_json: string }>;
      const orderHasActiveShoe = orderShoeRows.some((r) => {
        const sh = JSON.parse(r.data_json) as Shoe;
        return sh.status !== 'WAITING';
      });
      if (!orderHasActiveShoe) {
        const orderRow = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(task.orderId) as
          | { data_json: string }
          | undefined;
        if (orderRow) {
          const order = JSON.parse(orderRow.data_json) as Order;
          if (order.status === 'IN_PROGRESS') {
            this.saveOrder({ ...order, status: 'OPEN', updatedAt: now });
          }
        }
      }

      this.insertStageHistory({
        id: generateId('hist'),
        orderId: released.orderId,
        orderNumber: released.orderNumber,
        shoeId: released.shoeId,
        shoeCode: released.shoeCode,
        assignmentId: released.id,
        stageCode: released.stageCode,
        stageName: released.stageName,
        previousStatus: prevStatus,
        newStatus: 'READY',
        actorId: actor.id,
        actorName: actor.displayName,
        notes: `Klaim dilepas (${prevTechName}): ${reasonText}`,
        createdAt: now,
      });

      this.insertAuditLog(
        actor,
        'UNCLAIM_STAGE',
        'WorkAssignment',
        released.id,
        `${actor.displayName} membatalkan klaim ${released.shoeCode} - ${released.stageName} (${reasonText})`,
        {
          workOrderCode: released.shoeCode,
          stageName: released.stageName,
          oldValue: prevStatus,
          newValue: 'READY',
          reason: reasonText,
        }
      );

      this.recomputeAllStageQueues(stageQueueKey);

      const finalRow = this.db
        .prepare('SELECT data_json FROM work_assignments WHERE id = ?')
        .get(released.id) as { data_json: string } | undefined;
      const finalTask = finalRow ? (JSON.parse(finalRow.data_json) as WorkAssignment) : released;

      if (params.idempotencyKey) {
        this.db
          .prepare('INSERT OR IGNORE INTO idempotency_keys (key, action, actor_id, response_json, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(params.idempotencyKey, 'UNCLAIM', actor.id, JSON.stringify(finalTask), now);
      }

      return { assignment: finalTask, snapshot: this.resolveSnapshotForMode(params.snapshotMode) };
    });
  }

  uploadWorkPhoto(params: {
    actorId: string;
    assignmentId: string;
    photoId?: string;
    photoType: PhotoType;
    imageDataUrl: string;
    fileSizeBytes: number;
    caption?: string;
    storageProvider?: WorkPhoto['storageProvider'];
    storageBucket?: string | null;
    thumbnailPath?: string | null;
    mediumPath?: string | null;
    originalPath?: string | null;
    thumbnailUrl?: string | null;
    mediumUrl?: string | null;
    originalUrl?: string | null;
    checksumSha256?: string | null;
    mimeType?: string | null;
    imageWidth?: number | null;
    imageHeight?: number | null;
    sourcePlatform?: WorkPhoto['sourcePlatform'];
    verifiedAt?: number | null;
    snapshotMode?: SnapshotResponseMode;
  }): ServerStateSnapshot {
    const actor = this.requireActor(params.actorId);
    return this.runTx(() => {
      const row = this.db.prepare('SELECT data_json FROM work_assignments WHERE id = ?').get(params.assignmentId) as
        | { data_json: string }
        | undefined;
      if (!row) throw new QueueEngineError(404, 'TASK_NOT_FOUND', 'Tahapan tidak ditemukan.');
      const task = JSON.parse(row.data_json) as WorkAssignment;
      const now = Date.now();
      const photoId = (params.photoId || '').trim() || generateId('wph');
      let resolvedPhotoId = photoId;
      let refUrl = params.mediumUrl || params.originalUrl || params.imageDataUrl;
      let thumbnailUrl: string | null = params.thumbnailUrl ?? null;
      let mediumUrl: string | null = params.mediumUrl ?? null;
      let originalUrl: string | null = params.originalUrl ?? null;
      let thumbnailPath: string | null = params.thumbnailPath ?? null;
      let mediumPath: string | null = params.mediumPath ?? null;
      let originalPath: string | null = params.originalPath ?? null;
      let storageProvider: WorkPhoto['storageProvider'] = params.storageProvider ?? null;
      let storageBucket: string | null = params.storageBucket ?? null;
      let checksumSha256: string | null = params.checksumSha256 ?? null;
      let uploadStatus: WorkPhoto['uploadStatus'] = 'COMPLETED';

      const hasHttpsUrl = Boolean(refUrl && /^https:\/\//i.test(refUrl.trim()));
      if (hasHttpsUrl) {
        try {
          const savedMedia = this.syncMedia.saveMediaUpload({
            photoId,
            actor,
            transactionId: task.orderNumber || task.orderId,
            orderId: task.orderId,
            shoeId: task.shoeId,
            assignmentId: task.id,
            entityKind: 'WORK_PHOTO',
            stageType: params.photoType,
            mimeType: params.mimeType ?? undefined,
            imageWidth: params.imageWidth ?? undefined,
            imageHeight: params.imageHeight ?? undefined,
            fileSize: Number(params.fileSizeBytes) || undefined,
            checksumSha256: params.checksumSha256 ?? undefined,
            storageProvider: params.storageProvider ?? 'FIREBASE_STORAGE',
            storageBucket: params.storageBucket ?? null,
            thumbnailPath: params.thumbnailPath ?? null,
            mediumPath: params.mediumPath ?? null,
            originalPath: params.originalPath ?? null,
            thumbnailUrl: params.thumbnailUrl ?? refUrl,
            mediumUrl: params.mediumUrl ?? refUrl,
            originalUrl: params.originalUrl ?? refUrl,
            sourcePlatform: params.sourcePlatform ?? undefined,
            verifiedAt: params.verifiedAt ?? now,
            idempotencyKey: `${task.id}:${params.photoType}:${photoId}`,
          });
          resolvedPhotoId = savedMedia.asset.photoId;
          refUrl = savedMedia.asset.mediumUrl;
          thumbnailUrl = savedMedia.asset.thumbnailUrl;
          mediumUrl = savedMedia.asset.mediumUrl;
          originalUrl = savedMedia.asset.originalUrl;
          thumbnailPath = savedMedia.asset.thumbnailPath ?? thumbnailPath;
          mediumPath = savedMedia.asset.mediumPath ?? mediumPath;
          originalPath = savedMedia.asset.originalPath ?? originalPath;
          storageProvider = savedMedia.asset.storageProvider ?? storageProvider ?? 'FIREBASE_STORAGE';
          storageBucket = savedMedia.asset.storageBucket ?? storageBucket;
          checksumSha256 = savedMedia.asset.checksumSha256;
          uploadStatus = savedMedia.asset.uploadStatus;
        } catch {
          storageProvider = storageProvider ?? 'FIREBASE_STORAGE';
        }
      } else if (params.imageDataUrl && params.imageDataUrl.startsWith('data:image/')) {
        try {
          const savedMedia = this.syncMedia.saveMediaUpload({
            photoId,
            actor,
            transactionId: task.orderNumber || task.orderId,
            orderId: task.orderId,
            shoeId: task.shoeId,
            assignmentId: task.id,
            entityKind: 'WORK_PHOTO',
            stageType: params.photoType,
            originalDataUrl: params.imageDataUrl,
            idempotencyKey: `${task.id}:${params.photoType}:${photoId}`,
          });
          resolvedPhotoId = savedMedia.asset.photoId;
          refUrl = savedMedia.asset.mediumUrl;
          thumbnailUrl = savedMedia.asset.thumbnailUrl;
          mediumUrl = savedMedia.asset.mediumUrl;
          originalUrl = savedMedia.asset.originalUrl;
          checksumSha256 = savedMedia.asset.checksumSha256;
          uploadStatus = savedMedia.asset.uploadStatus;
        } catch {
          // Keep original fallback if non-standard string
        }
      }

      const photo: WorkPhoto = {
        id: photoId,
        photoId: resolvedPhotoId,
        assignmentId: task.id,
        shoeId: task.shoeId,
        shoeCode: task.shoeCode,
        photoType: params.photoType,
        imageDataUrl: refUrl,
        thumbnailUrl,
        mediumUrl,
        originalUrl,
        thumbnailPath,
        mediumPath,
        originalPath,
        storageProvider,
        storageBucket,
        checksumSha256,
        mimeType: params.mimeType ?? null,
        imageWidth: params.imageWidth ?? null,
        imageHeight: params.imageHeight ?? null,
        sourcePlatform: params.sourcePlatform ?? null,
        verifiedAt: params.verifiedAt ?? (hasHttpsUrl ? now : null),
        uploadStatus,
        caption: params.caption ?? null,
        uploadedById: actor.id,
        uploadedByName: actor.displayName,
        fileSizeBytes: params.fileSizeBytes,
        version: 1,
        updatedAt: now,
        createdAt: now,
      };
      const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
      this.setKv('workPhotos', [photo, ...workPhotos], now);
      this.saveAssignment({ ...task, photoCount: task.photoCount + 1, updatedAt: now });
      this.syncMedia.recordSyncChange({
        entityType: 'WORK_PHOTO',
        recordId: photo.id,
        operation: 'INSERT',
        version: 1,
        updatedBy: actor.id,
        actorName: actor.displayName,
        payload: photo as unknown as Record<string, unknown>,
        createdAt: now,
      });

      return this.resolveSnapshotForMode(params.snapshotMode, { addedWorkPhoto: photo });
    });
  }

  completeStageTask(params: {
    actorId: string;
    assignmentId: string;
    workNotes: string;
    idempotencyKey?: string;
    snapshotMode?: SnapshotResponseMode;
  }): { autoApproved: boolean; assignment: WorkAssignment; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(params.actorId);

    return this.runTx(() => {
      if (params.idempotencyKey) {
        const dup = this.db
          .prepare('SELECT response_json FROM idempotency_keys WHERE key = ?')
          .get(params.idempotencyKey) as { response_json: string } | undefined;
        if (dup) {
          const parsed = JSON.parse(dup.response_json) as { autoApproved: boolean; assignment: WorkAssignment };
          return {
            ...parsed,
            snapshot: this.resolveSnapshotForMode(params.snapshotMode, {
              includeQcAndEarnings: parsed.autoApproved,
              forceFullQueueTables: true,
            }),
          };
        }
      }

      const row = this.db.prepare('SELECT data_json FROM work_assignments WHERE id = ?').get(params.assignmentId) as
        | { data_json: string }
        | undefined;
      if (!row) throw new QueueEngineError(404, 'TASK_NOT_FOUND', 'Tahapan tidak ditemukan.');
      const task = JSON.parse(row.data_json) as WorkAssignment;

      const shoeCheckRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(task.shoeId) as { data_json: string } | undefined;
      if (shoeCheckRow) {
        const shoeCheck = JSON.parse(shoeCheckRow.data_json) as Shoe;
        if ((shoeCheck.queueStatus ?? 'ACTIVE') !== 'ACTIVE') {
          throw new QueueEngineError(
            409,
            'ORDER_HELD_OR_BLOCKED',
            `Work Order ${shoeCheck.shoeCode} berstatus ${shoeCheck.queueStatus} (${shoeCheck.holdReason || 'ditahan supervisor'}).`
          );
        }
      }

      if (task.status !== 'IN_PROGRESS' && task.status !== 'REWORK') {
        throw new QueueEngineError(
          409,
          'MUST_START_FIRST',
          'Klik "MULAI PENGERJAAN" terlebih dahulu sebelum menyelesaikan tahapan.'
        );
      }
      if (!MANAGER_ROLES.has(actor.role) && actor.linkedTechnicianId && task.technicianId !== actor.linkedTechnicianId) {
        throw new QueueEngineError(403, 'NOT_ASSIGNED_TECH', 'Anda bukan teknisi yang ditugaskan pada tahap ini.');
      }

      const cleanedNotes = (params.workNotes || '').trim();
      if (!cleanedNotes) {
        throw new QueueEngineError(400, 'WORK_NOTES_REQUIRED', 'Hasil pekerjaan / catatan teknis wajib diisi sebelum menyelesaikan tahapan.');
      }

      const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []).filter((p) => p.assignmentId === task.id);
      if (task.requirePhotoBefore && !workPhotos.some((p) => p.photoType === 'BEFORE')) {
        throw new QueueEngineError(400, 'PHOTO_BEFORE_REQUIRED', 'Foto BEFORE wajib diunggah sesuai SOP sebelum menyelesaikan tahapan.');
      }
      if (task.requirePhotoProcess && !workPhotos.some((p) => p.photoType === 'PROCESS')) {
        throw new QueueEngineError(400, 'PHOTO_PROCESS_REQUIRED', 'Foto PROSES wajib diunggah sesuai SOP sebelum menyelesaikan tahapan.');
      }
      if (task.requirePhotoAfter && !workPhotos.some((p) => p.photoType === 'AFTER')) {
        throw new QueueEngineError(400, 'PHOTO_AFTER_REQUIRED', 'Foto AFTER wajib diunggah sesuai SOP sebelum menyelesaikan tahapan.');
      }

      const now = Date.now();
      const updatedTask: WorkAssignment = {
        ...task,
        workNotes: cleanedNotes,
        completedAtMillis: now,
        status: task.requireQc ? 'PENDING_QC' : 'IN_PROGRESS',
        updatedAt: now,
      };
      this.saveAssignment(updatedTask);

      let finalAsg = updatedTask;
      let autoApproved = false;

      if (task.requireQc) {
        const shoeRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(task.shoeId) as { data_json: string } | undefined;
        if (shoeRow) {
          const shoe = JSON.parse(shoeRow.data_json) as Shoe;
          this.saveShoe({ ...shoe, status: 'PENDING_QC', updatedAt: now });
        }

        this.insertStageHistory({
          id: generateId('hist'),
          orderId: task.orderId,
          orderNumber: task.orderNumber,
          shoeId: task.shoeId,
          shoeCode: task.shoeCode,
          assignmentId: task.id,
          stageCode: task.stageCode,
          stageName: task.stageName,
          previousStatus: task.status,
          newStatus: 'PENDING_QC',
          actorId: actor.id,
          actorName: actor.displayName,
          notes: cleanedNotes,
          createdAt: now,
        });

        this.processBomConsumptionForTrigger(updatedTask, 'ON_STAGE_COMPLETE', actor, now);

        this.notifyManagers({
          workOrderId: task.shoeId,
          shoeCode: task.shoeCode,
          type: 'STAGE_COMPLETED',
          title: 'Menunggu QC',
          message: `${task.shoeCode} · ${task.stageName} (${task.technicianName || actor.displayName})`,
          keyPrefix: `submitted:${task.id}:${now}`,
          deepLinkScreen: 'qc',
        });
      } else {
        this.processBomConsumptionForTrigger(updatedTask, 'ON_STAGE_COMPLETE', actor, now);
        finalAsg = this.applyApprovalInternal(updatedTask, actor, cleanedNotes, true, now);
        autoApproved = true;
      }

      if (params.idempotencyKey) {
        this.db
          .prepare('INSERT OR IGNORE INTO idempotency_keys (key, action, actor_id, response_json, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(params.idempotencyKey, 'COMPLETE', actor.id, JSON.stringify({ autoApproved, assignment: finalAsg }), now);
      }

      return {
        autoApproved,
        assignment: finalAsg,
        snapshot: this.resolveSnapshotForMode(params.snapshotMode, { includeQcAndEarnings: autoApproved }),
      };
    });
  }

  private computeTaskWage(asg: WorkAssignment, technician?: Technician): {
    amountRp: number;
    level: TechnicianLevelCode;
    method: WagePolicyMethod;
    rateSnapshotRp: number;
  } {
    const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings());
    const method: WagePolicyMethod = settings.wagePolicyMethod ?? 'TECHNICIAN_BASED';
    const level: TechnicianLevelCode = technician?.level ?? 'INTERMEDIATE';
    const levelRates = settings.levelRatesRp ?? DEFAULT_TECHNICIAN_LEVEL_RATES_RP;
    const techRate = technician?.baseWageRateRp ?? levelRates[level] ?? DEFAULT_TECHNICIAN_LEVEL_RATES_RP[level];
    const stageRate = Math.max(0, asg.wageSnapshotRp);

    if (asg.wageSourceMode === 'FIXED_AMOUNT') {
      return { amountRp: stageRate, level, method: 'STAGE_BASED', rateSnapshotRp: stageRate };
    }

    if (asg.wageSourceMode === 'PERCENT_OF_PRICE' || method === 'PERCENTAGE_OF_PRICE') {
      if (asg.wageSourceMode === 'PERCENT_OF_PRICE') {
        return { amountRp: stageRate, level, method: 'PERCENTAGE_OF_PRICE', rateSnapshotRp: stageRate };
      }
      // Fallback for legacy assignments created before global policy switched to PERCENTAGE_OF_PRICE
      const sRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(asg.shoeId) as
        | { data_json: string }
        | undefined;
      if (sRow) {
        const shoe = JSON.parse(sRow.data_json) as Shoe;
        const templates = this.getKv<ServiceTemplate[]>('templates', createDefaultServiceTemplates());
        const catalogItems = this.getKv<MasterServiceItem[]>('catalogItems', [...RESHOES_MASTER_CATALOG]);
        const tpl = resolveTemplateForService({
          templates,
          templateId: asg.templateId ?? shoe.templateId,
          serviceCode: asg.serviceCode,
          serviceCatalogCode: shoe.serviceCatalogCode,
          catalogItems,
        });
        if (tpl) {
          const activeStages = [...tpl.stageConfigs].filter((s) => s.active).sort((a, b) => a.orderIndex - b.orderIndex);
          const lineMatch = shoe.serviceLines?.find(
            (l) => l.serviceCode === asg.serviceCode && (!asg.templateId || !l.templateId || l.templateId === asg.templateId)
          );
          const linePrice = asg.serviceLinePriceRp ?? lineMatch?.posPriceRp ?? shoe.posPriceRp;
          const computed = computeStageWagesForTemplateLine({
            template: tpl,
            stages: activeStages,
            linePosPriceRp: linePrice,
            settings,
          });
          const hit = computed.find((c) => c.stageCode === asg.stageCode);
          if (hit) {
            return { amountRp: hit.wageRp, level, method: 'PERCENTAGE_OF_PRICE', rateSnapshotRp: hit.wageRp };
          }
        }
      }
      return { amountRp: stageRate, level, method: 'PERCENTAGE_OF_PRICE', rateSnapshotRp: stageRate };
    }

    if (method === 'TECHNICIAN_BASED') {
      return { amountRp: techRate, level, method, rateSnapshotRp: techRate };
    }
    if (method === 'HYBRID') {
      const share = Math.max(0, Math.min(100, settings.hybridStageSharePct ?? 50)) / 100;
      const blended = Math.round(stageRate * share + techRate * (1 - share));
      return { amountRp: blended, level, method, rateSnapshotRp: blended };
    }
    return { amountRp: stageRate, level, method: 'STAGE_BASED', rateSnapshotRp: stageRate };
  }

  private applyApprovalInternal(
    asg: WorkAssignment,
    inspector: WorkshopMember,
    notes: string,
    isAuto: boolean,
    now = Date.now()
  ): WorkAssignment {
    const technicians = this.getKv<Technician[]>('technicians', []);
    const techId = asg.technicianId ?? technicians[0]?.id ?? 'tech_01';
    const techObj = technicians.find((t) => t.id === techId);
    const techName = asg.technicianName ?? techObj?.name ?? 'Teknisi';
    const wageInfo = this.computeTaskWage(asg, techObj);

    const qcRecord: QcInspection = {
      id: generateId('qc'),
      assignmentId: asg.id,
      shoeId: asg.shoeId,
      shoeCode: asg.shoeCode,
      serviceName: asg.serviceName,
      stageName: asg.stageName,
      technicianId: techId,
      technicianName: techName,
      inspectorId: inspector.id,
      inspectorName: isAuto ? 'Auto QC SOP' : inspector.displayName,
      result: 'APPROVED',
      notes: notes.trim() || (isAuto ? 'Auto-approved (tahap non-QC)' : 'QC disetujui sesuai standar ReShoes Banjarbaru'),
      rejectionReason: null,
      createdAt: now,
    };
    this.db
      .prepare('INSERT INTO qc_inspections (id, assignment_id, shoe_id, created_at, data_json) VALUES (?, ?, ?, ?, ?)')
      .run(qcRecord.id, qcRecord.assignmentId, qcRecord.shoeId, qcRecord.createdAt, JSON.stringify(qcRecord));
    this.txDelta?.qcInspections.unshift(qcRecord);

    // TEST 11: Single earning per assignment_id enforced by UNIQUE constraint (zero double counting)
    const earningRecord: TechnicianEarning = {
      id: generateId('earn'),
      technicianId: techId,
      technicianName: techName,
      technicianLevel: wageInfo.level,
      wageMethod: wageInfo.method,
      wageRateSnapshotRp: wageInfo.rateSnapshotRp,
      wagePercentSnapshot: asg.wagePercentSnapshot ?? null,
      serviceLinePriceRp: asg.serviceLinePriceRp ?? null,
      approvalStatus: 'APPROVED',
      assignmentId: asg.id,
      shoeId: asg.shoeId,
      shoeCode: asg.shoeCode,
      serviceName: asg.serviceName,
      stageName: asg.stageName,
      amountRp: wageInfo.amountRp,
      periodMonth: currentPeriodMonth(now),
      payrollId: null,
      paidStatus: 'UNPAID',
      earnedAtMillis: now,
      createdAt: now,
    };
    const earnRes = this.db
      .prepare(
        `INSERT OR IGNORE INTO technician_earnings (id, assignment_id, technician_id, period_month, created_at, data_json)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        earningRecord.id,
        earningRecord.assignmentId,
        earningRecord.technicianId,
        earningRecord.periodMonth,
        earningRecord.createdAt,
        JSON.stringify(earningRecord)
      );
    if (Number(earnRes.changes) > 0) {
      this.txDelta?.earnings.unshift(earningRecord);
    }

    const approvedAsg: WorkAssignment = {
      ...asg,
      status: 'APPROVED',
      wageSnapshotRp: wageInfo.amountRp,
      completedAtMillis: asg.completedAtMillis ?? now,
      approvedAtMillis: now,
      qcRejectionReason: null,
      updatedAt: now,
    };
    this.saveAssignment(approvedAsg);

    const shoeAssignments = (
      this.db
        .prepare('SELECT data_json FROM work_assignments WHERE shoe_id = ? ORDER BY stage_order ASC')
        .all(asg.shoeId) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as WorkAssignment);

    const nextStage = shoeAssignments.find((s) => s.stageOrder > asg.stageOrder && s.status === 'LOCKED');
    if (nextStage) {
      this.saveAssignment({ ...nextStage, status: 'WAITING', updatedAt: now });
      this.recomputeAllStageQueues(nextStage.stageQueueKey ?? `${nextStage.serviceCode}:${nextStage.stageCode}`);
    }

    const allStagesApproved = shoeAssignments.every((s) => (s.id === approvedAsg.id ? true : s.status === 'APPROVED'));
    const shoeRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(asg.shoeId) as { data_json: string } | undefined;
    if (shoeRow) {
      const shoe = JSON.parse(shoeRow.data_json) as Shoe;
      const updatedShoe: Shoe = {
        ...shoe,
        status: (allStagesApproved ? 'COMPLETED' : 'WAITING') as ShoeStatus,
        queueStatus: allStagesApproved ? 'COMPLETED' : shoe.queueStatus ?? 'ACTIVE',
        currentStageIndex: allStagesApproved ? shoe.totalStages : asg.stageOrder + 1,
        recognizedRevenueAtMillis: allStagesApproved ? (shoe.recognizedRevenueAtMillis ?? now) : shoe.recognizedRevenueAtMillis,
        stageTransitionFlag: !allStagesApproved && Boolean(nextStage),
        lastStageTransitionAtMillis: !allStagesApproved && Boolean(nextStage) ? now : shoe.lastStageTransitionAtMillis,
        updatedAt: now,
      };
      this.saveShoe(updatedShoe);
    }

    const orderShoes = (
      this.db.prepare('SELECT data_json FROM shoes WHERE order_id = ?').all(asg.orderId) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as Shoe);
    const isOrderCompleted = orderShoes.length > 0 && orderShoes.every((s) => s.status === 'COMPLETED' || s.status === 'ARCHIVED');

    const orderRow = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(asg.orderId) as { data_json: string } | undefined;
    if (orderRow) {
      const order = JSON.parse(orderRow.data_json) as Order;
      const nextOrder: Order = {
        ...order,
        status: (isOrderCompleted ? 'COMPLETED' : 'IN_PROGRESS') as OrderStatus,
        recognizedAtMillis: isOrderCompleted ? (order.recognizedAtMillis ?? now) : order.recognizedAtMillis,
        updatedAt: now,
      };
      this.saveOrder(nextOrder);
      if (isOrderCompleted && order.status !== 'COMPLETED') {
        this.maybeEnqueueOrderCompletedWhatsApp(nextOrder, orderShoes, now);
      }
    }

    this.insertStageHistory({
      id: generateId('hist'),
      orderId: asg.orderId,
      orderNumber: asg.orderNumber,
      shoeId: asg.shoeId,
      shoeCode: asg.shoeCode,
      assignmentId: asg.id,
      stageCode: asg.stageCode,
      stageName: asg.stageName,
      previousStageName: asg.stageName,
      nextStageName: nextStage?.stageName ?? null,
      previousStatus: asg.status,
      newStatus: 'APPROVED',
      actorId: inspector.id,
      actorName: isAuto ? 'Auto QC SOP' : inspector.displayName,
      notes: qcRecord.notes,
      createdAt: now,
    });

    this.insertAuditLog(
      inspector,
      isAuto ? 'STAGE_AUTO_APPROVE' : 'QC_APPROVE',
      'WorkAssignment',
      asg.id,
      `${asg.shoeCode} ${asg.stageName} disetujui -> Upah ${wageInfo.method} Rp${wageInfo.amountRp.toLocaleString('id-ID')} (${techName})`,
      {
        workOrderCode: asg.shoeCode,
        stageName: asg.stageName,
        oldValue: asg.status,
        newValue: 'APPROVED',
      }
    );

    if (asg.assignedToAccountId) {
      this.emitNotification({
        userId: asg.assignedToAccountId,
        workOrderId: asg.shoeId,
        shoeCode: asg.shoeCode,
        type: 'QC_APPROVED',
        title: 'QC Lolos',
        message: `${asg.shoeCode} · ${asg.stageName} (+Rp${wageInfo.amountRp.toLocaleString('id-ID')})`,
        idempotencyKey: `qc_approved:${asg.id}`,
        deepLinkScreen: 'production_queue',
      });
    }

    this.processBomConsumptionForTrigger(approvedAsg, 'ON_QC_APPROVED', inspector, now);
    this.recomputeAllStageQueues(asg.stageQueueKey ?? `${asg.serviceCode}:${asg.stageCode}`);
    return approvedAsg;
  }

  qcDecision(params: {
    actorId: string;
    assignmentId: string;
    approved: boolean;
    notes?: string;
    rejectionReason?: string;
    targetStageId?: string;
    defectCategory?: ReworkDefectCategory;
    additionalMaterialCostRp?: number;
    additionalLaborCostRp?: number;
    snapshotMode?: SnapshotResponseMode;
  }): ServerStateSnapshot {
    const inspector = this.requireManager(params.actorId);
    return this.runTx(() => {
      const row = this.db.prepare('SELECT data_json FROM work_assignments WHERE id = ?').get(params.assignmentId) as
        | { data_json: string }
        | undefined;
      if (!row) throw new QueueEngineError(404, 'TASK_NOT_FOUND', 'Tahapan tidak ditemukan.');
      const target = JSON.parse(row.data_json) as WorkAssignment;
      const now = Date.now();

      if (params.approved) {
        if (target.status === 'APPROVED') {
          return this.resolveSnapshotForMode(params.snapshotMode, {
            includeQcAndEarnings: true,
            forceFullQueueTables: true,
          });
        }
        this.applyApprovalInternal(target, inspector, params.notes ?? '', false, now);
        return this.resolveSnapshotForMode(params.snapshotMode, { includeQcAndEarnings: true });
      }

      const reason = params.rejectionReason?.trim() || 'Hasil belum memenuhi standar QC ReShoes Banjarbaru.';
      const qcRecord: QcInspection = {
        id: generateId('qc'),
        assignmentId: target.id,
        shoeId: target.shoeId,
        shoeCode: target.shoeCode,
        serviceName: target.serviceName,
        stageName: target.stageName,
        technicianId: target.technicianId ?? 'tech_01',
        technicianName: target.technicianName ?? 'Teknisi',
        inspectorId: inspector.id,
        inspectorName: inspector.displayName,
        result: 'REJECTED',
        notes: params.notes?.trim() || null,
        rejectionReason: reason,
        createdAt: now,
      };
      this.db
        .prepare('INSERT INTO qc_inspections (id, assignment_id, shoe_id, created_at, data_json) VALUES (?, ?, ?, ?, ?)')
        .run(qcRecord.id, qcRecord.assignmentId, qcRecord.shoeId, qcRecord.createdAt, JSON.stringify(qcRecord));
      this.txDelta?.qcInspections.unshift(qcRecord);

      const reworkTargetId = params.targetStageId || target.id;
      const shoeAssignments = (
        this.db.prepare('SELECT data_json FROM work_assignments WHERE shoe_id = ? ORDER BY stage_order ASC').all(target.shoeId) as Array<{
          data_json: string;
        }>
      ).map((r) => JSON.parse(r.data_json) as WorkAssignment);

      const reworkTarget = shoeAssignments.find((s) => s.id === reworkTargetId) ?? target;

      shoeAssignments.forEach((s) => {
        if (s.id === reworkTarget.id) {
          this.saveAssignment({
            ...s,
            status: 'REWORK',
            qcRejectionReason: reason,
            reworkCount: s.reworkCount + 1,
            updatedAt: now,
          });
        } else if (s.stageOrder > reworkTarget.stageOrder) {
          this.saveAssignment({ ...s, status: 'LOCKED', updatedAt: now });
        }
      });

      const shoeRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(target.shoeId) as { data_json: string } | undefined;
      if (shoeRow) {
        const shoe = JSON.parse(shoeRow.data_json) as Shoe;
        this.saveShoe({
          ...shoe,
          status: 'REWORK',
          queueStatus: 'ACTIVE',
          currentStageIndex: reworkTarget.stageOrder,
          stageTransitionFlag: false,
          updatedAt: now,
        });
      }

      const reworkRecords = this.getKv<ReworkRecord[]>('reworkRecords', []);
      const newRework: ReworkRecord = {
        id: generateId('rwk'),
        shoeId: target.shoeId,
        shoeCode: target.shoeCode,
        orderId: target.orderId,
        originalServiceName: target.serviceName,
        originalTechnicianId: reworkTarget.technicianId ?? target.technicianId ?? null,
        originalTechnicianName: reworkTarget.technicianName ?? target.technicianName ?? null,
        reworkReason: reason,
        defectCategory: params.defectCategory ?? 'WORKMANSHIP',
        responsibleTechnicianId: reworkTarget.technicianId ?? target.technicianId ?? null,
        responsibleTechnicianName: reworkTarget.technicianName ?? target.technicianName ?? null,
        additionalMaterialCostRp: Math.max(0, Number(params.additionalMaterialCostRp) || 0),
        additionalLaborCostRp: Math.max(0, Number(params.additionalLaborCostRp) || 0),
        reworkDateMillis: now,
        inspectorId: inspector.id,
        inspectorName: inspector.displayName,
        createdAt: now,
      };
      this.setKv('reworkRecords', [newRework, ...reworkRecords], now);
      this.txDelta?.reworkRecords.unshift(newRework);

      this.insertStageHistory({
        id: generateId('hist'),
        orderId: reworkTarget.orderId,
        orderNumber: reworkTarget.orderNumber,
        shoeId: reworkTarget.shoeId,
        shoeCode: reworkTarget.shoeCode,
        assignmentId: reworkTarget.id,
        stageCode: reworkTarget.stageCode,
        stageName: reworkTarget.stageName,
        previousStatus: target.status,
        newStatus: 'REWORK',
        actorId: inspector.id,
        actorName: inspector.displayName,
        notes: reason,
        createdAt: now,
      });

      this.insertAuditLog(
        inspector,
        'QC_REJECT_REWORK',
        'WorkAssignment',
        reworkTarget.id,
        `Rework ${reworkTarget.shoeCode} (${reworkTarget.stageName}): ${reason}`,
        {
          workOrderCode: reworkTarget.shoeCode,
          stageName: reworkTarget.stageName,
          oldValue: target.status,
          newValue: 'REWORK',
          reason,
        }
      );

      if (reworkTarget.assignedToAccountId) {
        this.emitNotification({
          userId: reworkTarget.assignedToAccountId,
          workOrderId: reworkTarget.shoeId,
          shoeCode: reworkTarget.shoeCode,
          type: 'REWORK',
          title: 'Rework QC',
          message: `${reworkTarget.shoeCode} · ${reworkTarget.stageName}: ${this.compactText(reason)}`,
          idempotencyKey: `rework:${reworkTarget.id}:${reworkTarget.reworkCount + 1}`,
          deepLinkScreen: 'production_queue',
        });
      }

      return this.resolveSnapshotForMode(params.snapshotMode, { includeQcAndEarnings: true, includeRework: true });
    });
  }

  supervisorOverrideQueue(params: {
    actorId: string;
    assignmentId: string;
    newQueueNumber: number;
    reason: string;
    snapshotMode?: SnapshotResponseMode;
  }): ServerStateSnapshot {
    const supervisor = this.requireManager(params.actorId);
    const reason = (params.reason || '').trim();
    if (!reason) {
      throw new QueueEngineError(400, 'REASON_REQUIRED', 'Alasan override antrean wajib diisi oleh supervisor.');
    }

    return this.runTx(() => {
      const row = this.db.prepare('SELECT data_json FROM work_assignments WHERE id = ?').get(params.assignmentId) as
        | { data_json: string }
        | undefined;
      if (!row) throw new QueueEngineError(404, 'TASK_NOT_FOUND', 'Tahapan tidak ditemukan.');
      const target = JSON.parse(row.data_json) as WorkAssignment;
      const oldNum = target.queueNumber ?? 1;
      const desired = Math.max(1, Math.round(params.newQueueNumber));
      const stageQueueKey = target.stageQueueKey ?? `${target.serviceCode}:${target.stageCode}`;
      const now = Date.now();

      // Re-index stage queue cleanly so moving an item to #1 shifts others deterministically
      const peerRows = (
        this.db
          .prepare('SELECT data_json FROM work_assignments WHERE stage_queue_key = ? AND archived = 0 ORDER BY queue_number ASC, created_at ASC')
          .all(stageQueueKey) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as WorkAssignment);

      const others = peerRows.filter((p) => p.id !== target.id);
      const insertAt = Math.min(others.length, Math.max(0, desired - 1));
      others.splice(insertAt, 0, target);
      others.forEach((item, idx) => {
        this.saveAssignment({ ...item, queueNumber: idx + 1, updatedAt: now });
      });

      const overrideRecord: ProductionQueueOverride = {
        id: generateId('ovr'),
        workOrderId: target.shoeId,
        shoeCode: target.shoeCode,
        stageId: target.stageCode,
        stageName: target.stageName,
        oldQueueNumber: oldNum,
        newQueueNumber: desired,
        supervisorId: supervisor.id,
        supervisorName: supervisor.displayName,
        reason,
        createdAt: now,
      };
      this.db
        .prepare(
          `INSERT INTO production_queue_overrides (id, work_order_id, stage_id, old_queue_number, new_queue_number, supervisor_id, reason, created_at, data_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          overrideRecord.id,
          overrideRecord.workOrderId,
          overrideRecord.stageId,
          overrideRecord.oldQueueNumber,
          overrideRecord.newQueueNumber,
          overrideRecord.supervisorId,
          overrideRecord.reason,
          overrideRecord.createdAt,
          JSON.stringify(overrideRecord)
        );
      this.txDelta?.queueOverrides.unshift(overrideRecord);

      this.insertAuditLog(
        supervisor,
        'SUPERVISOR_QUEUE_OVERRIDE',
        'WorkAssignment',
        target.id,
        `Override antrean ${target.shoeCode} (${target.stageName}): #${oldNum} -> #${desired} (${reason})`,
        {
          workOrderCode: target.shoeCode,
          stageName: target.stageName,
          oldValue: `Antrean #${oldNum}`,
          newValue: `Antrean #${desired}`,
          reason,
        }
      );

      this.recomputeAllStageQueues(stageQueueKey);
      return this.resolveSnapshotForMode(params.snapshotMode);
    });
  }

  supervisorHoldRelease(params: {
    actorId: string;
    shoeId: string;
    queueStatus: ShoeQueueStatus;
    reason: string;
    snapshotMode?: SnapshotResponseMode;
  }): ServerStateSnapshot {
    const supervisor = this.requireManager(params.actorId);
    const reason = (params.reason || '').trim();
    if (!reason) {
      throw new QueueEngineError(400, 'REASON_REQUIRED', 'Alasan HOLD / RELEASE wajib diisi.');
    }

    return this.runTx(() => {
      const shoeRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(params.shoeId) as { data_json: string } | undefined;
      if (!shoeRow) throw new QueueEngineError(404, 'WORK_ORDER_NOT_FOUND', 'Work Order tidak ditemukan.');
      const shoe = JSON.parse(shoeRow.data_json) as Shoe;
      const now = Date.now();
      const oldStatus = shoe.queueStatus ?? 'ACTIVE';

      const updated: Shoe = {
        ...shoe,
        queueStatus: params.queueStatus,
        holdReason: params.queueStatus === 'ACTIVE' ? null : reason,
        heldById: params.queueStatus === 'ACTIVE' ? null : supervisor.id,
        heldAtMillis: params.queueStatus === 'ACTIVE' ? null : now,
        updatedAt: now,
      };
      this.saveShoe(updated);

      this.insertAuditLog(
        supervisor,
        params.queueStatus === 'ACTIVE' ? 'SUPERVISOR_RELEASE_HOLD' : 'SUPERVISOR_HOLD_ORDER',
        'Shoe',
        shoe.id,
        `${shoe.shoeCode}: ${oldStatus} -> ${params.queueStatus} (${reason})`,
        {
          workOrderCode: shoe.shoeCode,
          oldValue: oldStatus,
          newValue: params.queueStatus,
          reason,
        }
      );

      if (params.queueStatus === 'HOLD' || params.queueStatus === 'BLOCKED') {
        this.notifyManagers({
          workOrderId: shoe.id,
          shoeCode: shoe.shoeCode,
          type: 'HOLD',
          title: `Status ${params.queueStatus}`,
          message: `${shoe.shoeCode}: ${this.compactText(reason)}`,
          keyPrefix: `hold:${shoe.id}:${now}`,
          deepLinkScreen: 'production_control_center',
        });
      }

      this.recomputeAllStageQueues();
      return this.resolveSnapshotForMode(params.snapshotMode, { includeHoldRequests: true });
    });
  }

  ownerUnlockQueueLock(params: {
    actorId: string;
    assignmentId: string;
    reason?: string;
    snapshotMode?: SnapshotResponseMode;
  }): ServerStateSnapshot {
    const owner = this.requireOwner(params.actorId);
    const reason = (params.reason || '').trim() || 'Dibuka kembali langsung oleh Owner';

    return this.runTx(() => {
      const row = this.db.prepare('SELECT data_json FROM work_assignments WHERE id = ?').get(params.assignmentId) as
        | { data_json: string }
        | undefined;
      if (!row) {
        throw new QueueEngineError(404, 'TASK_NOT_FOUND', 'Tahapan pekerjaan tidak ditemukan.');
      }
      const target = JSON.parse(row.data_json) as WorkAssignment;
      if (target.archived) {
        throw new QueueEngineError(409, 'ARCHIVED_TASK', 'Tahapan yang sudah diarsipkan tidak dapat dibuka kuncinya.');
      }

      const shoeRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(target.shoeId) as
        | { data_json: string }
        | undefined;
      if (!shoeRow) {
        throw new QueueEngineError(404, 'WORK_ORDER_NOT_FOUND', 'Work Order sepatu tidak ditemukan.');
      }
      const shoe = JSON.parse(shoeRow.data_json) as Shoe;
      const oldShoeQueueStatus: ShoeQueueStatus = shoe.queueStatus ?? 'ACTIVE';
      const oldAssignmentStatus = target.status;

      if (target.status === 'APPROVED') {
        throw new QueueEngineError(
          409,
          'ALREADY_APPROVED',
          `Tahapan ${target.stageName} untuk ${target.shoeCode} sudah disetujui QC dan tidak terkunci.`
        );
      }

      const isActiveInProgress =
        target.status === 'CLAIMED' || target.status === 'IN_PROGRESS' || target.status === 'PENDING_QC';
      if (isActiveInProgress && oldShoeQueueStatus === 'ACTIVE') {
        throw new QueueEngineError(
          409,
          'NOT_LOCKED',
          `Tahapan ${target.stageName} (${target.shoeCode}) sedang berstatus ${target.status} dan tidak terkunci.`
        );
      }

      const now = Date.now();
      if (oldShoeQueueStatus !== 'ACTIVE' || shoe.status === 'ARCHIVED') {
        const updatedShoe: Shoe = {
          ...shoe,
          queueStatus: 'ACTIVE',
          status: shoe.status === 'COMPLETED' ? 'WAITING' : shoe.status,
          holdReason: null,
          heldById: null,
          heldAtMillis: null,
          updatedAt: now,
        };
        this.saveShoe(updatedShoe);
      }

      const nextStatus: AssignmentStatus = target.status === 'REWORK' ? 'REWORK' : 'READY';
      const unlockedTask: WorkAssignment = {
        ...target,
        status: nextStatus,
        ownerForceUnlocked: true,
        ownerUnlockedById: owner.id,
        ownerUnlockedByName: owner.displayName,
        ownerUnlockedAtMillis: now,
        ownerUnlockReason: reason,
        updatedAt: now,
      };
      this.saveAssignment(unlockedTask);

      this.insertAuditLog(
        owner,
        'OWNER_UNLOCK_QUEUE_LOCK',
        'WorkAssignment',
        target.id,
        `Owner membuka kembali kunci antrean ${target.shoeCode} (${target.stageName}): ${oldAssignmentStatus} -> ${nextStatus} (${reason})`,
        {
          workOrderCode: target.shoeCode,
          stageName: target.stageName,
          oldValue: `${oldAssignmentStatus}${oldShoeQueueStatus !== 'ACTIVE' ? ` / ${oldShoeQueueStatus}` : ''}`,
          newValue: `${nextStatus} / ACTIVE`,
          reason,
        }
      );

      this.insertStageHistory({
        id: generateId('hist'),
        orderId: target.orderId,
        orderNumber: target.orderNumber,
        shoeId: target.shoeId,
        shoeCode: target.shoeCode,
        assignmentId: target.id,
        stageCode: target.stageCode,
        stageName: target.stageName,
        previousStageName: target.stageName,
        nextStageName: target.stageName,
        previousStatus: oldAssignmentStatus,
        newStatus: nextStatus,
        actorId: owner.id,
        actorName: owner.displayName,
        notes: `Owner membuka kunci antrean: ${reason}`,
        createdAt: now,
      });

      if (nextStatus === 'READY') {
        this.notifyEligibleTechnicians(target.requiredSkill, {
          workOrderId: target.shoeId,
          shoeCode: target.shoeCode,
          type: 'TECHNICIAN_TURN',
          title: 'Kunci Antrean Dibuka Owner',
          message: `${target.shoeCode} · ${target.stageName} siap dikerjakan (${reason})`,
          keyPrefix: `owner-unlock:${target.id}:${now}`,
          deepLinkScreen: 'production_queue',
        });
      }

      const stageQueueKey = target.stageQueueKey ?? `${target.serviceCode}:${target.stageCode}`;
      this.recomputeAllStageQueues(stageQueueKey);
      return this.resolveSnapshotForMode(params.snapshotMode, {
        forceFullQueueTables: true,
        includeHoldRequests: true,
      });
    });
  }

  supervisorReassign(params: {
    actorId: string;
    assignmentId: string;
    technicianId: string;
    reason?: string;
    snapshotMode?: SnapshotResponseMode;
  }): ServerStateSnapshot {
    const supervisor = this.requireManager(params.actorId);
    const technicians = this.getKv<Technician[]>('technicians', []);
    const tech = technicians.find((t) => t.id === params.technicianId && t.active);
    if (!tech) throw new QueueEngineError(404, 'TECH_NOT_FOUND', 'Teknisi aktif tidak ditemukan.');

    return this.runTx(() => {
      const row = this.db.prepare('SELECT data_json FROM work_assignments WHERE id = ?').get(params.assignmentId) as
        | { data_json: string }
        | undefined;
      if (!row) throw new QueueEngineError(404, 'TASK_NOT_FOUND', 'Tahapan tidak ditemukan.');
      const task = JSON.parse(row.data_json) as WorkAssignment;
      const now = Date.now();
      const oldTech = task.technicianName || 'Belum ditugaskan';
      const prevStatus = task.status;
      const nextStatus: AssignmentStatus = task.status === 'WAITING' || task.status === 'READY' ? 'CLAIMED' : task.status;

      const updated: WorkAssignment = {
        ...task,
        technicianId: tech.id,
        technicianName: tech.name,
        assignedToAccountId: tech.linkedAccountId ?? null,
        status: nextStatus,
        claimedAtMillis: task.claimedAtMillis ?? now,
        updatedAt: now,
      };
      this.saveAssignment(updated);

      this.insertAuditLog(
        supervisor,
        'SUPERVISOR_REASSIGN',
        'WorkAssignment',
        task.id,
        `PIC ${task.shoeCode} (${task.stageName}) dialihkan: ${oldTech} -> ${tech.name}`,
        {
          workOrderCode: task.shoeCode,
          stageName: task.stageName,
          oldValue: `${oldTech} (${prevStatus})`,
          newValue: `${tech.name} (${nextStatus})`,
          reason: params.reason ?? 'Pengalihan PIC oleh supervisor',
        }
      );

      this.recomputeAllStageQueues(task.stageQueueKey ?? `${task.serviceCode}:${task.stageCode}`);
      return this.resolveSnapshotForMode(params.snapshotMode);
    });
  }

  markNotificationsRead(
    actorId: string | undefined,
    notificationIds?: string[],
    snapshotMode?: SnapshotResponseMode
  ): ServerStateSnapshot {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      if (notificationIds && notificationIds.length > 0) {
        const placeholders = notificationIds.map(() => '?').join(',');
        const rows = this.db
          .prepare(`SELECT id, data_json FROM notifications WHERE user_id = ? AND id IN (${placeholders})`)
          .all(actor.id, ...notificationIds) as Array<{ id: string; data_json: string }>;
        rows.forEach((r) => {
          const n = JSON.parse(r.data_json) as ProductionNotification;
          const updatedNotif = { ...n, isRead: true };
          this.db
            .prepare('UPDATE notifications SET is_read = 1, data_json = ? WHERE id = ?')
            .run(JSON.stringify(updatedNotif), r.id);
          this.txDelta?.notifications.set(r.id, updatedNotif);
        });
      } else {
        const rows = this.db
          .prepare('SELECT id, data_json FROM notifications WHERE user_id = ? AND is_read = 0')
          .all(actor.id) as Array<{ id: string; data_json: string }>;
        rows.forEach((r) => {
          const n = JSON.parse(r.data_json) as ProductionNotification;
          const updatedNotif = { ...n, isRead: true };
          this.db
            .prepare('UPDATE notifications SET is_read = 1, data_json = ? WHERE id = ?')
            .run(JSON.stringify(updatedNotif), r.id);
          this.txDelta?.notifications.set(r.id, updatedNotif);
        });
      }
      return this.resolveSnapshotForMode(snapshotMode, { notificationsOnly: true });
    });
  }

  scanOverdueAndReminders(snapshotMode?: SnapshotResponseMode): { createdCount: number; snapshot: ServerStateSnapshot } {
    const now = Date.now();
    return this.runTx(() => {
      const beforeCount = this.txDelta?.notifications.size ?? 0;
      const assignments = (
        this.db
          .prepare("SELECT data_json FROM work_assignments WHERE archived = 0 AND status NOT IN ('APPROVED', 'LOCKED')")
          .all() as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as WorkAssignment);
      const hourBucket = Math.floor(now / 3_600_000);
      assignments.forEach((asg) => {
        // D. PENGINGAT: Claimed >= 30 minutes without pressing Start
        if (asg.status === 'CLAIMED' && asg.claimedAtMillis && now - asg.claimedAtMillis >= 30 * 60_000 && asg.assignedToAccountId) {
          this.emitNotification({
            userId: asg.assignedToAccountId,
            workOrderId: asg.shoeId,
            shoeCode: asg.shoeCode,
            type: 'REMINDER',
            title: 'Belum Dimulai',
            message: `${asg.shoeCode} · ${asg.stageName} menunggu dimulai.`,
            idempotencyKey: `reminder:${asg.id}:${hourBucket}`,
            deepLinkScreen: 'production_queue',
          });
        }

        // E. KETERLAMBATAN: Passed estimated deadline
        if (asg.deadlineMillis > 0 && now > asg.deadlineMillis) {
          this.notifyManagers({
            workOrderId: asg.shoeId,
            shoeCode: asg.shoeCode,
            type: 'OVERDUE',
            title: 'Lewat Tenggat',
            message: `${asg.shoeCode} · ${asg.stageName} melewati batas waktu.`,
            keyPrefix: `overdue:${asg.shoeId}:${hourBucket}`,
            deepLinkScreen: 'production_control_center',
          });
        }
      });
      // Auto-scan EOD potential absent entries when configured EOD time is passed
      try {
        const hrisSlice = this.hrisKas.readSnapshotSlice();
        const eodTime = hrisSlice.attendanceSettings.eodAbsentScanTime || '18:30';
        const [eH = '18', eM = '30'] = eodTime.split(':');
        const nowD = new Date(now);
        const nowMin = nowD.getHours() * 60 + nowD.getMinutes();
        const eodMin = Number(eH) * 60 + Number(eM);
        if (Number.isFinite(eodMin) && nowMin >= eodMin) {
          this.hrisKas.scanEndOfDayAbsences();
        }
      } catch {
        // Non-blocking EOD attendance scan
      }
      const createdCount = (this.txDelta?.notifications.size ?? 0) - beforeCount;
      return {
        createdCount,
        snapshot: this.resolveSnapshotForMode(snapshotMode, { notificationsOnly: true }),
      };
    });
  }

  recordPosPayment(
    actorId: string | undefined,
    orderId: string,
    additionalPaidRp: number,
    method: string,
    notes?: string
  ): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    const amount = Math.max(0, Number(additionalPaidRp) || 0);
    if (amount <= 0) return this.getFullSnapshot();
    return this.runTx(() => {
      const row = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(orderId) as { data_json: string } | undefined;
      if (!row) throw new QueueEngineError(404, 'ORDER_NOT_FOUND', 'Order tidak ditemukan.');
      const order = JSON.parse(row.data_json) as Order;
      if (order.pricePending) {
        throw new QueueEngineError(
          400,
          'PRICE_PENDING',
          'Harga order mitra ini belum ditentukan. Tentukan harga terlebih dahulu melalui Edit Order sebelum mencatat pembayaran.'
        );
      }
      const remaining = Math.max(0, order.totalBillRp - order.amountPaidRp);
      if (amount > remaining) {
        throw new QueueEngineError(
          400,
          'PAYMENT_EXCEEDS_BALANCE',
          `Nominal pembayaran (Rp${amount.toLocaleString('id-ID')}) melebihi sisa tagihan (Rp${remaining.toLocaleString('id-ID')}).`
        );
      }
      const now = Date.now();
      const nextPaid = order.amountPaidRp + amount;
      const nextStatus: OrderPaymentStatus =
        nextPaid <= 0 ? 'UNPAID' : nextPaid >= order.totalBillRp ? 'PAID' : order.amountPaidRp > 0 ? 'PARTIAL' : 'DP';
      this.saveOrder({ ...order, amountPaidRp: nextPaid, paymentStatus: nextStatus, paymentMethod: method, updatedAt: now });

      const txs = this.getKv<PaymentTransaction[]>('paymentTransactions', []);
      const newTx: PaymentTransaction = {
        id: generateId('ptx'),
        orderId: order.id,
        orderNumber: order.orderNumber,
        entityType: order.entityType ?? 'CUSTOMER',
        customerId: order.customerId ?? null,
        partnerId: order.partnerId ?? null,
        transactionType: order.amountPaidRp <= 0 && nextPaid < order.totalBillRp ? 'DP' : 'PAYMENT',
        amountRp: amount,
        method: method || 'Tunai',
        paymentDateMillis: now,
        notes: notes?.trim() || 'Pembayaran bertahap / pelunasan',
        reversedTransactionId: null,
        actorId: actor.id,
        actorName: actor.displayName,
        createdAt: now,
      };
      this.setKv('paymentTransactions', [newTx, ...txs], now);

      const updatedOrder: Order = {
        ...order,
        amountPaidRp: nextPaid,
        paymentStatus: nextStatus,
        paymentMethod: method,
        updatedAt: now,
      };
      this.processLoyaltyAndReferralOnPayment(updatedOrder, newTx, actor, now);

      this.insertAuditLog(
        actor,
        'RECORD_POS_PAYMENT',
        'Order',
        order.id,
        `Pembayaran ${order.orderNumber} +Rp${amount.toLocaleString('id-ID')} (${method})`
      );
      return this.getFullSnapshot();
    });
  }

  reverseOrderPayment(params: {
    actorId?: string;
    orderId: string;
    transactionId: string;
    reason: string;
    mode?: 'REFUND' | 'REVERSAL';
  }): ServerStateSnapshot {
    const actor = this.requireAdminOrOwner(params.actorId);
    const reason = (params.reason || '').trim();
    if (!reason) {
      throw new QueueEngineError(400, 'REASON_REQUIRED', 'Alasan reversal / refund wajib diisi.');
    }
    return this.runTx(() => {
      const row = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(params.orderId) as { data_json: string } | undefined;
      if (!row) throw new QueueEngineError(404, 'ORDER_NOT_FOUND', 'Order tidak ditemukan.');
      const order = JSON.parse(row.data_json) as Order;

      const txs = this.getKv<PaymentTransaction[]>('paymentTransactions', []);
      const orig = txs.find((t) => t.id === params.transactionId && t.orderId === order.id);
      if (!orig || orig.amountRp <= 0) {
        throw new QueueEngineError(404, 'PAYMENT_TX_NOT_FOUND', 'Transaksi pembayaran sumber tidak ditemukan.');
      }
      const alreadyReversed = txs.some((t) => t.reversedTransactionId === orig.id);
      if (alreadyReversed) {
        throw new QueueEngineError(409, 'ALREADY_REVERSED', 'Transaksi pembayaran ini sudah di-reversal sebelumnya.');
      }

      const now = Date.now();
      const reversalTx: PaymentTransaction = {
        id: generateId('ptx'),
        orderId: order.id,
        orderNumber: order.orderNumber,
        entityType: order.entityType ?? 'CUSTOMER',
        customerId: order.customerId ?? null,
        partnerId: order.partnerId ?? null,
        transactionType: params.mode === 'REFUND' ? 'REFUND' : 'REVERSAL',
        amountRp: -Math.abs(orig.amountRp),
        method: orig.method,
        paymentDateMillis: now,
        notes: `${params.mode === 'REFUND' ? 'Refund' : 'Reversal'}: ${reason}`,
        reversedTransactionId: orig.id,
        actorId: actor.id,
        actorName: actor.displayName,
        createdAt: now,
      };
      this.setKv('paymentTransactions', [reversalTx, ...txs], now);

      const nextPaid = Math.max(0, order.amountPaidRp - Math.abs(orig.amountRp));
      const nextStatus: OrderPaymentStatus =
        params.mode === 'REFUND' && nextPaid === 0
          ? 'REFUNDED'
          : nextPaid <= 0
            ? 'UNPAID'
            : nextPaid >= order.totalBillRp
              ? 'PAID'
              : 'PARTIAL';

      this.saveOrder({
        ...order,
        amountPaidRp: nextPaid,
        downPaymentRp: Math.min(order.downPaymentRp, nextPaid),
        paymentStatus: nextStatus,
        updatedAt: now,
      });

      this.reverseLoyaltyOnPaymentReversal(order, orig, reversalTx, actor, now);

      this.insertAuditLog(
        actor,
        'REVERSE_PAYMENT',
        'Order',
        order.id,
        `Reversal pembayaran ${order.orderNumber} -Rp${Math.abs(orig.amountRp).toLocaleString('id-ID')} (${reason})`
      );
      return this.getFullSnapshot();
    });
  }

  updateShoeDeadline(params: {
    actorId?: string;
    shoeId: string;
    deadlineMillis: number;
    reason?: string;
  }): ServerStateSnapshot {
    const actor = this.requireAdminOrOwner(params.actorId);
    return this.runTx(() => {
      const sRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(params.shoeId) as { data_json: string } | undefined;
      if (!sRow) throw new QueueEngineError(404, 'SHOE_NOT_FOUND', 'Sepatu tidak ditemukan.');
      const shoe = JSON.parse(sRow.data_json) as Shoe;
      const now = Date.now();
      const oldDeadline = shoe.deadlineMillis;
      const nextDeadline = Number(params.deadlineMillis);
      if (!Number.isFinite(nextDeadline) || nextDeadline <= 0) {
        throw new QueueEngineError(400, 'INVALID_DEADLINE', 'Timestamp deadline tidak valid.');
      }

      this.saveShoe({ ...shoe, deadlineMillis: nextDeadline, updatedAt: now });
      const shoeAssignments = (
        this.db.prepare('SELECT data_json FROM work_assignments WHERE shoe_id = ?').all(shoe.id) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as WorkAssignment);
      shoeAssignments.forEach((a) => {
        if (a.status !== 'APPROVED' && a.status !== 'ARCHIVED') {
          this.saveAssignment({ ...a, deadlineMillis: nextDeadline, updatedAt: now });
        }
      });

      this.insertAuditLog(
        actor,
        'UPDATE_SHOE_DEADLINE',
        'Shoe',
        shoe.id,
        `Deadline ${shoe.queueCode || shoe.shoeCode} diubah (${new Date(oldDeadline).toISOString()} -> ${new Date(nextDeadline).toISOString()})`,
        {
          workOrderCode: shoe.shoeCode,
          oldValue: String(oldDeadline),
          newValue: String(nextDeadline),
          reason: params.reason?.trim() || 'Penyesuaian deadline operasional',
        }
      );
      return this.getFullSnapshot();
    });
  }

  upsertCustomer(actorId: string | undefined, input: Partial<Customer> & { name: string }): { customer: Customer; snapshot: ServerStateSnapshot } {
    const actor = this.requireManager(actorId);
    if (!input.name || !input.name.trim()) {
      throw new QueueEngineError(400, 'INVALID_CUSTOMER', 'Nama customer wajib diisi.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const customers = this.getKv<Customer[]>('customers', []);
      const idx = input.id ? customers.findIndex((c) => c.id === input.id) : -1;
      let saved: Customer;
      let nextCustomers: Customer[];

      if (idx >= 0) {
        saved = {
          ...customers[idx],
          name: input.name.trim(),
          phone: (input.phone ?? customers[idx].phone).trim(),
          address: input.address !== undefined ? input.address : customers[idx].address,
          notes: input.notes !== undefined ? input.notes : customers[idx].notes,
          segment: input.segment ?? customers[idx].segment,
          updatedAt: now,
        };
        nextCustomers = customers.map((c, i) => (i === idx ? saved : c));
      } else {
        const id = input.id || generateId('cust');
        const customerCode = input.customerCode || `CUST-${String(customers.length + 1).padStart(4, '0')}`;
        saved = {
          id,
          customerCode,
          name: input.name.trim(),
          phone: (input.phone ?? '').trim(),
          address: input.address ?? null,
          firstTxAt: null,
          lastTxAt: null,
          totalOrders: 0,
          totalPairs: 0,
          totalSpentRp: 0,
          segment: input.segment ?? 'NEW',
          notes: input.notes ?? null,
          createdAt: now,
          updatedAt: now,
        };
        nextCustomers = [saved, ...customers];
      }
      this.setKv('customers', nextCustomers, now);
      this.insertAuditLog(actor, idx >= 0 ? 'UPDATE_CUSTOMER' : 'CREATE_CUSTOMER', 'Customer', saved.id, `${saved.customerCode} • ${saved.name}`);
      return { customer: saved, snapshot: this.getFullSnapshot() };
    });
  }

  deleteCustomer(actorId: string | undefined, customerId: string): ServerStateSnapshot {
    const actor = this.requireAdminOrOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const customers = this.getKv<Customer[]>('customers', []);
      const target = customers.find((c) => c.id === customerId);
      if (!target) throw new QueueEngineError(404, 'CUSTOMER_NOT_FOUND', 'Customer tidak ditemukan.');
      this.setKv('customers', customers.filter((c) => c.id !== customerId), now);
      this.insertAuditLog(actor, 'DELETE_CUSTOMER', 'Customer', customerId, `Hapus customer ${target.name}`);
      return this.getFullSnapshot();
    });
  }

  upsertPartner(actorId: string | undefined, input: Partial<Partner> & { partnerName: string }): { partner: Partner; snapshot: ServerStateSnapshot } {
    const actor = this.requireManager(actorId);
    if (!input.partnerName || !input.partnerName.trim()) {
      throw new QueueEngineError(400, 'INVALID_PARTNER', 'Nama mitra wajib diisi.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const partners = this.getKv<Partner[]>('partners', []);
      const idx = input.id ? partners.findIndex((p) => p.id === input.id) : -1;
      let saved: Partner;
      let nextPartners: Partner[];

      if (idx >= 0) {
        const cur = partners[idx];
        saved = {
          ...cur,
          partnerName: input.partnerName.trim(),
          contactPerson: (input.contactPerson ?? cur.contactPerson).trim(),
          phone: (input.phone ?? cur.phone).trim(),
          address: input.address !== undefined ? input.address : cur.address,
          partnerType: input.partnerType ?? cur.partnerType,
          paymentTerms: (input.paymentTerms ?? cur.paymentTerms).trim() || 'Tempo 7 Hari',
          status: input.status ?? cur.status,
          notes: input.notes !== undefined ? input.notes : cur.notes,
          pricingRules: input.pricingRules ?? cur.pricingRules,
          updatedAt: now,
        };
        nextPartners = partners.map((p, i) => (i === idx ? saved : p));
      } else {
        const id = input.id || generateId('mtr');
        const partnerCode = input.partnerCode || `MTR-${String(partners.length + 1).padStart(3, '0')}`;
        saved = {
          id,
          partnerCode,
          partnerName: input.partnerName.trim(),
          contactPerson: (input.contactPerson ?? '').trim(),
          phone: (input.phone ?? '').trim(),
          address: input.address ?? null,
          partnerType: input.partnerType ?? 'RESELLER',
          paymentTerms: (input.paymentTerms ?? 'Tempo 7 Hari').trim(),
          status: input.status ?? 'ACTIVE',
          notes: input.notes ?? null,
          pricingRules: input.pricingRules ?? [],
          createdAt: now,
          updatedAt: now,
        };
        nextPartners = [saved, ...partners];
      }
      this.setKv('partners', nextPartners, now);
      this.insertAuditLog(actor, idx >= 0 ? 'UPDATE_PARTNER' : 'CREATE_PARTNER', 'Partner', saved.id, `${saved.partnerCode} • ${saved.partnerName}`);
      return { partner: saved, snapshot: this.getFullSnapshot() };
    });
  }

  deletePartner(actorId: string | undefined, partnerId: string): ServerStateSnapshot {
    const actor = this.requireAdminOrOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const partners = this.getKv<Partner[]>('partners', []);
      const target = partners.find((p) => p.id === partnerId);
      if (!target) throw new QueueEngineError(404, 'PARTNER_NOT_FOUND', 'Mitra tidak ditemukan.');
      this.setKv('partners', partners.filter((p) => p.id !== partnerId), now);
      this.insertAuditLog(actor, 'DELETE_PARTNER', 'Partner', partnerId, `Hapus mitra ${target.partnerName}`);
      return this.getFullSnapshot();
    });
  }

  addPairInventoryUsage(params: {
    actorId?: string;
    shoeId: string;
    inventoryItemId: string;
    quantityUsed: number;
    unit?: string;
    status?: PairInventoryUsageStatus;
    notes?: string;
    snapshotMode?: SnapshotResponseMode;
  }): ServerStateSnapshot {
    const actor = this.requireActor(params.actorId);
    const qty = Number(params.quantityUsed) || 0;
    if (qty <= 0) {
      throw new QueueEngineError(400, 'INVALID_QUANTITY', 'Jumlah pemakaian barang harus lebih dari 0.');
    }

    return this.runTx(() => {
      const sRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(params.shoeId) as { data_json: string } | undefined;
      if (!sRow) throw new QueueEngineError(404, 'SHOE_NOT_FOUND', 'Pair sepatu tidak ditemukan.');
      const shoe = JSON.parse(sRow.data_json) as Shoe;

      const items = this.getKv<InventoryItem[]>('inventoryItems', []);
      const itemIdx = items.findIndex((i) => i.id === params.inventoryItemId);
      if (itemIdx < 0) throw new QueueEngineError(404, 'INVENTORY_NOT_FOUND', 'Barang inventory tidak ditemukan.');
      const item = items[itemIdx];

      const status: PairInventoryUsageStatus = params.status ?? 'CONSUMED';
      const deductsStock = status === 'ISSUED' || status === 'CONSUMED';
      const countsAsHpp = status === 'CONSUMED';

      const now = Date.now();
      const stockBefore = item.currentStock;
      if (deductsStock && stockBefore < qty) {
        throw new QueueEngineError(
          409,
          'INSUFFICIENT_STOCK',
          `Stok ${item.name} tidak mencukupi (tersedia ${stockBefore} ${item.unit}, diminta ${qty}).`
        );
      }

      const stockAfter = deductsStock ? stockBefore - qty : stockBefore;
      const totalCostRp = Math.round(qty * item.unitCostRp);
      const updatedItems = [...items];
      if (deductsStock) {
        updatedItems[itemIdx] = { ...item, currentStock: stockAfter, updatedAt: now };
        this.setKv('inventoryItems', updatedItems, now);

        const movements = this.getKv<InventoryMovement[]>('inventoryMovements', []);
        this.setKv(
          'inventoryMovements',
          [
            {
              id: generateId('mov'),
              itemId: item.id,
              itemName: item.name,
              movementType: 'STOCK_OUT_ORDER',
              quantityDelta: -qty,
              stockBefore,
              stockAfter,
              unitCostRp: item.unitCostRp,
              referenceOrderId: shoe.orderId,
              referenceOrderNumber: shoe.orderNumber,
              referenceShoeCode: shoe.shoeCode,
              notes: params.notes?.trim() || `Pemakaian ${status} pada pair ${shoe.queueCode || shoe.shoeCode}`,
              actorUid: actor.id,
              actorName: actor.displayName,
              createdAt: now,
            },
            ...movements,
          ],
          now
        );
      }

      const usage: PairInventoryUsage = {
        id: generateId('piu'),
        orderId: shoe.orderId,
        orderNumber: shoe.orderNumber,
        shoeId: shoe.id,
        shoeCode: shoe.shoeCode,
        inventoryItemId: item.id,
        inventoryItemName: item.name,
        unit: params.unit?.trim() || item.unit,
        quantityUsed: qty,
        unitCostRp: item.unitCostRp,
        totalCostRp,
        stockBefore,
        stockAfter,
        status,
        notes: params.notes?.trim() || null,
        actorId: actor.id,
        actorName: actor.displayName,
        createdAt: now,
        updatedAt: now,
      };
      const usages = this.getKv<PairInventoryUsage[]>('pairInventoryUsage', []);
      this.setKv('pairInventoryUsage', [usage, ...usages], now);

      if (countsAsHpp) {
        this.saveShoe({
          ...shoe,
          directMaterialCostRp: Math.max(0, shoe.directMaterialCostRp + totalCostRp),
          updatedAt: now,
        });
      }

      this.insertAuditLog(
        actor,
        'PAIR_INVENTORY_USAGE',
        'Shoe',
        shoe.id,
        `Pair ${shoe.shoeCode} memakai ${qty} ${usage.unit} ${item.name} (${status}) -> ${totalCostRp.toLocaleString('id-ID')}`
      );
      return this.resolveSnapshotForMode(params.snapshotMode, { includeInventory: true });
    });
  }

  updatePairInventoryUsageStatus(params: {
    actorId?: string;
    usageId: string;
    status: PairInventoryUsageStatus;
    notes?: string;
    snapshotMode?: SnapshotResponseMode;
  }): ServerStateSnapshot {
    const actor = this.requireActor(params.actorId);
    return this.runTx(() => {
      const usages = this.getKv<PairInventoryUsage[]>('pairInventoryUsage', []);
      const uIdx = usages.findIndex((u) => u.id === params.usageId);
      if (uIdx < 0) throw new QueueEngineError(404, 'USAGE_NOT_FOUND', 'Catatan pemakaian bahan tidak ditemukan.');
      const cur = usages[uIdx];
      if (cur.status === params.status) return this.resolveSnapshotForMode(params.snapshotMode, { includeInventory: true });

      const wasDeducted = cur.status === 'ISSUED' || cur.status === 'CONSUMED';
      const willDeduct = params.status === 'ISSUED' || params.status === 'CONSUMED';
      const wasConsumed = cur.status === 'CONSUMED';
      const willConsume = params.status === 'CONSUMED';

      const now = Date.now();
      const items = this.getKv<InventoryItem[]>('inventoryItems', []);
      const itemIdx = items.findIndex((i) => i.id === cur.inventoryItemId);
      let stockBefore = cur.stockBefore;
      let stockAfter = cur.stockAfter;

      if (itemIdx >= 0) {
        const item = items[itemIdx];
        if (!wasDeducted && willDeduct) {
          if (item.currentStock < cur.quantityUsed) {
            throw new QueueEngineError(409, 'INSUFFICIENT_STOCK', `Stok ${item.name} tidak mencukupi.`);
          }
          stockBefore = item.currentStock;
          stockAfter = stockBefore - cur.quantityUsed;
          const nextItems = [...items];
          nextItems[itemIdx] = { ...item, currentStock: stockAfter, updatedAt: now };
          this.setKv('inventoryItems', nextItems, now);
          const movements = this.getKv<InventoryMovement[]>('inventoryMovements', []);
          this.setKv(
            'inventoryMovements',
            [
              {
                id: generateId('mov'),
                itemId: item.id,
                itemName: item.name,
                movementType: 'STOCK_OUT_ORDER',
                quantityDelta: -cur.quantityUsed,
                stockBefore,
                stockAfter,
                unitCostRp: cur.unitCostRp,
                referenceOrderId: cur.orderId,
                referenceOrderNumber: cur.orderNumber,
                referenceShoeCode: cur.shoeCode,
                notes: params.notes?.trim() || `Konfirmasi ${params.status} pada ${cur.shoeCode}`,
                actorUid: actor.id,
                actorName: actor.displayName,
                createdAt: now,
              },
              ...movements,
            ],
            now
          );
        } else if (wasDeducted && !willDeduct) {
          stockBefore = item.currentStock;
          stockAfter = stockBefore + cur.quantityUsed;
          const nextItems = [...items];
          nextItems[itemIdx] = { ...item, currentStock: stockAfter, updatedAt: now };
          this.setKv('inventoryItems', nextItems, now);
          const movements = this.getKv<InventoryMovement[]>('inventoryMovements', []);
          this.setKv(
            'inventoryMovements',
            [
              {
                id: generateId('mov'),
                itemId: item.id,
                itemName: item.name,
                movementType: 'ADJUSTMENT',
                quantityDelta: cur.quantityUsed,
                stockBefore,
                stockAfter,
                unitCostRp: cur.unitCostRp,
                referenceOrderId: cur.orderId,
                referenceOrderNumber: cur.orderNumber,
                referenceShoeCode: cur.shoeCode,
                notes: params.notes?.trim() || `Reversal / pengembalian stok (${params.status}) dari ${cur.shoeCode}`,
                actorUid: actor.id,
                actorName: actor.displayName,
                createdAt: now,
              },
              ...movements,
            ],
            now
          );
        }
      }

      const sRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(cur.shoeId) as { data_json: string } | undefined;
      if (sRow) {
        const shoe = JSON.parse(sRow.data_json) as Shoe;
        let nextMatCost = shoe.directMaterialCostRp;
        if (!wasConsumed && willConsume) nextMatCost += cur.totalCostRp;
        if (wasConsumed && !willConsume) nextMatCost = Math.max(0, nextMatCost - cur.totalCostRp);
        if (nextMatCost !== shoe.directMaterialCostRp) {
          this.saveShoe({ ...shoe, directMaterialCostRp: nextMatCost, updatedAt: now });
        }
      }

      const nextUsages = usages.map((u, i) =>
        i === uIdx
          ? {
              ...u,
              status: params.status,
              stockBefore,
              stockAfter,
              notes: params.notes?.trim() || u.notes,
              updatedAt: now,
            }
          : u
      );
      this.setKv('pairInventoryUsage', nextUsages, now);
      this.insertAuditLog(
        actor,
        'UPDATE_PAIR_INVENTORY_STATUS',
        'Shoe',
        cur.shoeId,
        `${cur.shoeCode} ${cur.inventoryItemName}: ${cur.status} -> ${params.status}`
      );
      return this.resolveSnapshotForMode(params.snapshotMode, { includeInventory: true });
    });
  }

  requestHold(params: {
    actorId?: string;
    shoeId: string;
    reason: string;
    requestedDurationMinutes: number;
    snapshotMode?: SnapshotResponseMode;
  }): { request: HoldRequest; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(params.actorId);
    const reason = (params.reason || '').trim();
    if (!reason) {
      throw new QueueEngineError(400, 'REASON_REQUIRED', 'Alasan pengajuan Hold wajib diisi.');
    }
    const duration = Math.max(15, Number(params.requestedDurationMinutes) || 60);

    return this.runTx(() => {
      const sRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(params.shoeId) as { data_json: string } | undefined;
      if (!sRow) throw new QueueEngineError(404, 'SHOE_NOT_FOUND', 'Pair sepatu tidak ditemukan.');
      const shoe = JSON.parse(sRow.data_json) as Shoe;

      const technicians = this.getKv<Technician[]>('technicians', []);
      const tech = technicians.find((t) => t.id === actor.linkedTechnicianId || t.linkedAccountId === actor.id);

      const now = Date.now();
      const reqRecord: HoldRequest = {
        id: generateId('hreq'),
        shoeId: shoe.id,
        shoeCode: shoe.shoeCode,
        orderId: shoe.orderId,
        orderNumber: shoe.orderNumber,
        technicianId: tech?.id ?? actor.id,
        technicianName: tech?.name ?? actor.displayName,
        requestedByAccountId: actor.id,
        reason,
        requestedDurationMinutes: duration,
        status: 'PENDING',
        reviewedById: null,
        reviewedByName: null,
        reviewNotes: null,
        reviewedAt: null,
        releasedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const existing = this.getKv<HoldRequest[]>('holdRequests', []);
      this.setKv('holdRequests', [reqRecord, ...existing], now);
      this.txDelta?.holdRequests.unshift(reqRecord);

      this.notifyManagers({
        workOrderId: shoe.id,
        shoeCode: shoe.shoeCode,
        type: 'HOLD',
        title: 'Pengajuan Hold',
        message: `${reqRecord.technicianName} · ${shoe.queueCode || shoe.shoeCode} (${duration}m): ${this.compactText(reason, 54)}`,
        keyPrefix: `hold_req:${reqRecord.id}`,
        deepLinkScreen: 'production_control_center',
      });

      this.insertAuditLog(
        actor,
        'REQUEST_HOLD',
        'HoldRequest',
        reqRecord.id,
        `${reqRecord.technicianName} mengajukan Hold ${shoe.shoeCode} (${duration} mnt): ${reason}`
      );
      return { request: reqRecord, snapshot: this.resolveSnapshotForMode(params.snapshotMode, { includeHoldRequests: true }) };
    });
  }

  reviewHoldRequest(params: {
    actorId?: string;
    requestId: string;
    decision: 'APPROVED' | 'REJECTED';
    reviewNotes?: string;
    snapshotMode?: SnapshotResponseMode;
  }): ServerStateSnapshot {
    const reviewer = this.requireAdminOrOwner(params.actorId);
    return this.runTx(() => {
      const requests = this.getKv<HoldRequest[]>('holdRequests', []);
      const idx = requests.findIndex((r) => r.id === params.requestId);
      if (idx < 0) throw new QueueEngineError(404, 'HOLD_REQUEST_NOT_FOUND', 'Pengajuan Hold tidak ditemukan.');
      const req = requests[idx];

      if (req.requestedByAccountId === reviewer.id) {
        throw new QueueEngineError(403, 'FORBIDDEN_SELF_APPROVAL', 'Pengaju Hold tidak diizinkan menyetujui pengajuannya sendiri.');
      }
      if (req.status !== 'PENDING') {
        throw new QueueEngineError(409, 'HOLD_REQUEST_ALREADY_REVIEWED', 'Pengajuan Hold ini sudah ditinjau.');
      }

      const now = Date.now();
      const notes = params.reviewNotes?.trim() || req.reason;
      const updatedReq: HoldRequest = {
        ...req,
        status: params.decision,
        reviewedById: reviewer.id,
        reviewedByName: reviewer.displayName,
        reviewNotes: notes,
        reviewedAt: now,
        updatedAt: now,
      };
      this.setKv(
        'holdRequests',
        requests.map((r, i) => (i === idx ? updatedReq : r)),
        now
      );
      this.txDelta?.holdRequests.unshift(updatedReq);

      if (params.decision === 'APPROVED') {
        const sRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(req.shoeId) as { data_json: string } | undefined;
        if (sRow) {
          const shoe = JSON.parse(sRow.data_json) as Shoe;
          this.saveShoe({
            ...shoe,
            queueStatus: 'HOLD',
            holdReason: req.reason,
            heldById: reviewer.id,
            heldAtMillis: now,
            updatedAt: now,
          });
        }
        this.recomputeAllStageQueues();
      }

      this.emitNotification({
        userId: req.requestedByAccountId,
        workOrderId: req.shoeId,
        shoeCode: req.shoeCode,
        type: params.decision === 'APPROVED' ? 'HOLD_APPROVED' : 'HOLD_REJECTED',
        title: params.decision === 'APPROVED' ? 'Hold Disetujui' : 'Hold Ditolak',
        message: `${req.shoeCode} · ${reviewer.displayName}: ${this.compactText(notes, 54)}`,
        idempotencyKey: `hold_decision:${req.id}:${params.decision}`,
        deepLinkScreen: 'production_queue',
      });

      this.insertAuditLog(
        reviewer,
        params.decision === 'APPROVED' ? 'APPROVE_HOLD_REQUEST' : 'REJECT_HOLD_REQUEST',
        'HoldRequest',
        req.id,
        `${reviewer.displayName} ${params.decision} Hold ${req.shoeCode}: ${notes}`
      );
      return this.resolveSnapshotForMode(params.snapshotMode, { includeHoldRequests: true });
    });
  }

  addGoogleSyncLog(
    actorId: string | undefined,
    entry: Omit<GoogleSyncLog, 'id' | 'actorId' | 'actorName' | 'createdAt'>
  ): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const logs = this.getKv<GoogleSyncLog[]>('googleSyncLogs', []);
      const nextLog: GoogleSyncLog = {
        ...entry,
        id: generateId('gsync'),
        actorId: actor.id,
        actorName: actor.displayName,
        createdAt: now,
      };
      this.setKv('googleSyncLogs', [nextLog, ...logs].slice(0, 100), now);
      this.insertAuditLog(actor, 'GOOGLE_WORKSPACE_SYNC', 'GoogleSyncLog', nextLog.id, `${nextLog.syncType}: ${nextLog.message}`);
      return this.getFullSnapshot();
    });
  }

  private syncShoePercentageAssignments(shoe: Shoe, now: number): void {
    const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
    const templates = this.getKv<ServiceTemplate[]>('templates', createDefaultServiceTemplates(now));
    const catalogItems = this.getKv<MasterServiceItem[]>('catalogItems', [...RESHOES_MASTER_CATALOG]);
    const shoeAssignments = (
      this.db.prepare('SELECT data_json FROM work_assignments WHERE shoe_id = ? ORDER BY stage_order ASC').all(shoe.id) as Array<{
        data_json: string;
      }>
    ).map((r) => JSON.parse(r.data_json) as WorkAssignment);

    const lines = shoe.serviceLines && shoe.serviceLines.length > 0
      ? shoe.serviceLines
      : [
          {
            serviceCatalogCode: shoe.serviceCatalogCode,
            catalogDisplayName: shoe.serviceName,
            serviceCode: shoe.serviceCode,
            templateId: shoe.templateId,
            financialCategory: shoe.financialCategory,
            posPriceRp: shoe.posPriceRp,
            directMaterialCostRp: shoe.directMaterialCostRp,
            inventoryUsageQty: 0,
          },
        ];

    lines.forEach((line) => {
      const tpl = resolveTemplateForService({
        templates,
        templateId: line.templateId ?? shoe.templateId,
        serviceCode: line.serviceCode,
        serviceCatalogCode: line.serviceCatalogCode,
        catalogItems,
      });
      if (!tpl) return;
      const isPct = tpl.wageCalculationMode === 'PERCENT_OF_PRICE' || settings.wagePolicyMethod === 'PERCENTAGE_OF_PRICE';
      if (!isPct) return;
      const activeStages = [...tpl.stageConfigs].filter((s) => s.active).sort((a, b) => a.orderIndex - b.orderIndex);
      const linePrice = line.posPriceRp > 0 || lines.length > 1 ? line.posPriceRp : shoe.posPriceRp;
      const computed = computeStageWagesForTemplateLine({
        template: tpl,
        stages: activeStages,
        linePosPriceRp: linePrice,
        settings,
      });
      const wageByStage = new Map(computed.map((c) => [c.stageCode, c]));
      shoeAssignments.forEach((asg) => {
        if (asg.archived || asg.status === 'APPROVED') return;
        if (asg.templateId && asg.templateId !== tpl.id) return;
        if (!asg.templateId && asg.serviceCode !== line.serviceCode) return;
        const w = wageByStage.get(asg.stageCode);
        if (!w) return;
        this.saveAssignment({
          ...asg,
          templateId: tpl.id,
          wageSnapshotRp: w.wageRp,
          wageSourceMode: w.wageSourceMode,
          wagePercentSnapshot: w.wagePercentSnapshot,
          serviceLinePriceRp: w.serviceLinePriceRp,
          updatedAt: now,
        });
      });
    });
  }

  updateShoeFinancials(actorId: string | undefined, shoeId: string, posPriceRp: number, directMaterialCostRp: number): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const sRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(shoeId) as { data_json: string } | undefined;
      if (!sRow) throw new QueueEngineError(404, 'SHOE_NOT_FOUND', 'Sepatu tidak ditemukan.');
      const targetShoe = JSON.parse(sRow.data_json) as Shoe;
      const now = Date.now();
      const safePos = Math.max(0, posPriceRp);
      const safeMat = Math.max(0, directMaterialCostRp);
      const updatedLines =
        targetShoe.serviceLines && targetShoe.serviceLines.length === 1
          ? [{ ...targetShoe.serviceLines[0], posPriceRp: safePos, directMaterialCostRp: safeMat }]
          : targetShoe.serviceLines;
      const updatedShoe: Shoe = {
        ...targetShoe,
        posPriceRp: safePos,
        pricePending: targetShoe.pricePending && safePos > 0 ? false : targetShoe.pricePending,
        directMaterialCostRp: safeMat,
        serviceLines: updatedLines,
        updatedAt: now,
      };
      this.saveShoe(updatedShoe);
      this.syncShoePercentageAssignments(updatedShoe, now);

      const orderShoes = (
        this.db.prepare('SELECT data_json FROM shoes WHERE order_id = ?').all(targetShoe.orderId) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as Shoe);
      const newSubtotal = orderShoes.reduce((a, s) => a + s.posPriceRp, 0);
      const stillHasPendingShoe = orderShoes.some((s) => Boolean(s.pricePending));

      const oRow = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(targetShoe.orderId) as { data_json: string } | undefined;
      if (oRow) {
        const o = JSON.parse(oRow.data_json) as Order;
        const nextOrderPricePending = o.entityType === 'PARTNER' && Boolean(o.pricePending) && stillHasPendingShoe && newSubtotal <= 0;
        const totalBill = nextOrderPricePending ? 0 : Math.max(0, newSubtotal + o.expressFeeRp + o.deliveryFeeRp - o.discountRp);
        const paymentStatus: OrderPaymentStatus = o.amountPaidRp <= 0 ? 'UNPAID' : o.amountPaidRp >= totalBill ? 'PAID' : 'DP';
        this.saveOrder({
          ...o,
          posSubtotalRp: newSubtotal,
          totalBillRp: totalBill,
          paymentStatus,
          pricePending: nextOrderPricePending,
          updatedAt: now,
        });
      }
      this.insertAuditLog(actor, 'UPDATE_SHOE_FINANCIALS', 'Shoe', shoeId, `Update harga/HPP ${targetShoe.shoeCode}`);
      return this.getFullSnapshot();
    });
  }

  deleteOrder(actorId: string | undefined, orderId: string): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const oRow = this.db.prepare('SELECT data_json, version FROM orders WHERE id = ?').get(orderId) as
        | { data_json: string; version: number }
        | undefined;
      const order = oRow ? (JSON.parse(oRow.data_json) as Order) : null;
      const shoeRows = this.db.prepare('SELECT id, version FROM shoes WHERE order_id = ?').all(orderId) as Array<{
        id: string;
        version: number;
      }>;
      const asgRows = this.db.prepare('SELECT id, version FROM work_assignments WHERE order_id = ?').all(orderId) as Array<{
        id: string;
        version: number;
      }>;

      this.db.prepare('DELETE FROM orders WHERE id = ?').run(orderId);
      this.syncMedia.recordSyncChange({
        entityType: 'ORDER',
        recordId: orderId,
        operation: 'DELETE',
        version: (oRow?.version ?? 1) + 1,
        updatedBy: actor.id,
        actorName: actor.displayName,
        payload: { id: orderId, deletedAt: now },
        createdAt: now,
      });
      shoeRows.forEach((s) =>
        this.syncMedia.recordSyncChange({
          entityType: 'SHOE',
          recordId: s.id,
          operation: 'DELETE',
          version: (s.version ?? 1) + 1,
          updatedBy: actor.id,
          actorName: actor.displayName,
          payload: { id: s.id, orderId, deletedAt: now },
          createdAt: now,
        })
      );
      asgRows.forEach((a) =>
        this.syncMedia.recordSyncChange({
          entityType: 'ASSIGNMENT',
          recordId: a.id,
          operation: 'DELETE',
          version: (a.version ?? 1) + 1,
          updatedBy: actor.id,
          actorName: actor.displayName,
          payload: { id: a.id, orderId, deletedAt: now },
          createdAt: now,
        })
      );
      this.recomputeAllStageQueues();
      this.insertAuditLog(actor, 'DELETE_ORDER', 'Order', orderId, `Hapus order ${order?.orderNumber ?? orderId}`);
      return this.getFullSnapshot();
    });
  }

  updateOrderStatus(actorId: string | undefined, orderId: string, status: OrderStatus): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const row = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(orderId) as { data_json: string } | undefined;
      if (!row) throw new QueueEngineError(404, 'ORDER_NOT_FOUND', 'Order tidak ditemukan.');
      const order = JSON.parse(row.data_json) as Order;
      const now = Date.now();
      const nextOrder: Order = {
        ...order,
        status,
        recognizedAtMillis: status === 'COMPLETED' ? (order.recognizedAtMillis ?? now) : order.recognizedAtMillis,
        updatedAt: now,
      };
      this.saveOrder(nextOrder);
      if (status === 'COMPLETED' && order.status !== 'COMPLETED') {
        const orderShoes = (
          this.db.prepare('SELECT data_json FROM shoes WHERE order_id = ?').all(orderId) as Array<{ data_json: string }>
        ).map((r) => JSON.parse(r.data_json) as Shoe);
        const allShoesDone =
          orderShoes.length === 0 || orderShoes.every((s) => s.status === 'COMPLETED' || s.status === 'ARCHIVED');
        if (allShoesDone) {
          this.maybeEnqueueOrderCompletedWhatsApp(nextOrder, orderShoes, now);
        }
      }
      this.insertAuditLog(actor, 'UPDATE_ORDER_STATUS', 'Order', orderId, `${order.orderNumber}: ${order.status} -> ${status}`);
      return this.getFullSnapshot();
    });
  }

  private normalizeNewShoeLines(shoeInput: NewShoeInput, catalogItems: MasterServiceItem[]): ShoeServiceLine[] {
    if (shoeInput.services && shoeInput.services.length > 0) {
      return shoeInput.services.map((line) => {
        const matchedCat = catalogItems.find((c) => c.catalogCode === line.serviceCatalogCode);
        return {
          id: line.id,
          serviceCatalogCode: line.serviceCatalogCode,
          catalogDisplayName: line.catalogDisplayName,
          serviceCode: line.serviceCode,
          templateId: line.templateId ?? matchedCat?.templateId ?? shoeInput.templateId ?? null,
          financialCategory: line.financialCategory,
          posPriceRp: Math.max(0, Number(line.posPriceRp) || 0),
          directMaterialCostRp: Math.max(0, Number(line.directMaterialCostRp) || 0),
          otherDirectCostRp: Math.max(0, Number(line.otherDirectCostRp) || 0),
          linkedInventoryItemId: line.linkedInventoryItemId ?? null,
          inventoryUsageQty: Math.max(0, Number(line.inventoryUsageQty) || 0),
        };
      });
    }
    const matchedCat = catalogItems.find((c) => c.catalogCode === shoeInput.serviceCatalogCode);
    return [
      {
        serviceCatalogCode: shoeInput.serviceCatalogCode,
        catalogDisplayName: shoeInput.catalogDisplayName,
        serviceCode: shoeInput.serviceCode,
        templateId: shoeInput.templateId ?? matchedCat?.templateId ?? null,
        financialCategory: shoeInput.financialCategory,
        posPriceRp: Math.max(0, Number(shoeInput.posPriceRp) || 0),
        directMaterialCostRp: Math.max(0, Number(shoeInput.directMaterialCostRp) || 0),
        otherDirectCostRp: Math.max(0, Number(shoeInput.otherDirectCostRp) || 0),
        linkedInventoryItemId: shoeInput.linkedInventoryItemId ?? null,
        inventoryUsageQty: Math.max(0, Number(shoeInput.inventoryUsageQty) || 0),
      },
    ];
  }

  updateOrderDetails(actorId: string | undefined, orderId: string, input: OrderUpdateInput): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    if (!input.customerName || !input.customerName.trim()) {
      throw new QueueEngineError(400, 'INVALID_ORDER', 'Nama pelanggan / mitra wajib diisi.');
    }
    const newShoesInput = Array.isArray(input.newShoes) ? input.newShoes : [];
    for (const s of newShoesInput) {
      if (!s.brand || !s.brand.trim()) {
        throw new QueueEngineError(400, 'INVALID_SHOE', 'Merk sepatu tambahan wajib diisi.');
      }
    }

    return this.runTx(() => {
      const row = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(orderId) as { data_json: string } | undefined;
      if (!row) throw new QueueEngineError(404, 'ORDER_NOT_FOUND', 'Order tidak ditemukan.');
      const order = JSON.parse(row.data_json) as Order;
      if (order.archived) {
        throw new QueueEngineError(409, 'ORDER_ARCHIVED', 'Order yang sudah diarsipkan tidak dapat diubah.');
      }

      const now = Date.now();
      const partners = this.getKv<Partner[]>('partners', []);
      let customers = this.getKv<Customer[]>('customers', []);

      const nextEntityType: OrderEntityType = input.entityType === 'PARTNER' ? 'PARTNER' : input.entityType === 'CUSTOMER' ? 'CUSTOMER' : (order.entityType ?? 'CUSTOMER');
      let resolvedPartner: Partner | undefined;
      let resolvedPartnerId = input.partnerId !== undefined ? input.partnerId : order.partnerId ?? null;
      let resolvedCustomerId = input.customerId !== undefined ? input.customerId : order.customerId ?? null;
      if (nextEntityType === 'PARTNER') {
        resolvedPartner =
          partners.find((p) => p.id === resolvedPartnerId) ??
          partners.find((p) => p.partnerName.toLowerCase() === input.customerName.trim().toLowerCase());
        resolvedPartnerId = resolvedPartner?.id ?? resolvedPartnerId;
        resolvedCustomerId = null;
      } else {
        resolvedPartnerId = null;
        if (!resolvedCustomerId && input.customerPhone) {
          const matchedCust = customers.find((c) => c.phone === input.customerPhone?.trim());
          resolvedCustomerId = matchedCust?.id ?? null;
        }
      }

      const nextPricePending =
        nextEntityType === 'PARTNER'
          ? input.pricePending !== undefined
            ? Boolean(input.pricePending)
            : Boolean(order.pricePending)
          : false;
      if (nextPricePending && order.amountPaidRp > 0) {
        throw new QueueEngineError(
          400,
          'PRICE_PENDING_HAS_PAYMENT',
          'Order yang sudah memiliki pembayaran tidak dapat diubah menjadi harga belum ditentukan.'
        );
      }

      const displayName = resolvedPartner?.partnerName ?? input.customerName.trim();
      const displayPhone = input.customerPhone !== undefined ? (input.customerPhone?.trim() || null) : (order.customerPhone ?? null);
      const nextDeadline =
        input.deadlineMillis && Number.isFinite(input.deadlineMillis) && input.deadlineMillis > 0
          ? Number(input.deadlineMillis)
          : order.deadlineMillis;

      const expressFeeRp = Math.max(0, Number(input.expressFeeRp ?? order.expressFeeRp) || 0);
      const deliveryFeeRp = Math.max(0, Number(input.deliveryFeeRp ?? order.deliveryFeeRp) || 0);
      const discountRp = Math.max(0, Number(input.discountRp ?? order.discountRp) || 0);
      const otherDirectCostRp = Math.max(0, Number(input.otherDirectCostRp ?? order.otherDirectCostRp ?? 0) || 0);

      const orderShoes = (
        this.db.prepare('SELECT data_json FROM shoes WHERE order_id = ? ORDER BY global_queue_seq ASC').all(order.id) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as Shoe);

      const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
      const templates = this.getKv<ServiceTemplate[]>('templates', createDefaultServiceTemplates(now));
      const catalogItems = this.getKv<MasterServiceItem[]>('catalogItems', [...RESHOES_MASTER_CATALOG]);
      const shoePatchMap = new Map((input.shoes ?? []).map((s) => [s.id, s]));
      const affectedQueueKeys = new Set<string>();

      const updatedShoes: Shoe[] = orderShoes.map((shoe) => {
        const patch = shoePatchMap.get(shoe.id);
        const nextBrand = patch?.brand?.trim() || shoe.brand;
        const nextModel = patch && patch.model !== undefined ? (patch.model?.trim() || null) : shoe.model ?? null;
        const nextColor = patch && patch.color !== undefined ? (patch.color?.trim() || null) : shoe.color ?? null;
        const nextMaterial = patch && patch.material !== undefined ? (patch.material?.trim() || null) : shoe.material ?? null;
        const nextNotes =
          patch && patch.initialConditionNotes !== undefined
            ? (patch.initialConditionNotes?.trim() || null)
            : shoe.initialConditionNotes ?? null;

        // Check if service catalog lines were edited on this POS order
        const hasEditedServiceLines = Array.isArray(patch?.serviceLines) && patch.serviceLines.length > 0;
        const nextServiceLinesRaw: ShoeServiceLine[] = hasEditedServiceLines
          ? patch!.serviceLines!.map((l) => {
              const matchedCat = catalogItems.find((c) => c.catalogCode === l.serviceCatalogCode);
              return {
                ...l,
                templateId: l.templateId ?? matchedCat?.templateId ?? null,
                posPriceRp: Math.max(0, Number(l.posPriceRp) || 0),
                directMaterialCostRp: Math.max(0, Number(l.directMaterialCostRp) || 0),
                otherDirectCostRp: Math.max(0, Number(l.otherDirectCostRp) || 0),
                inventoryUsageQty: Math.max(0, Number(l.inventoryUsageQty) || 0),
              };
            })
          : (shoe.serviceLines ?? []);
        const nextServiceLines: ShoeServiceLine[] = nextPricePending
          ? nextServiceLinesRaw.map((l) => ({ ...l, posPriceRp: 0 }))
          : nextServiceLinesRaw;

        const nextPrimaryLine = nextServiceLines[0];
        const nextServiceCode: ServiceCode =
          patch?.serviceCode ?? nextPrimaryLine?.serviceCode ?? shoe.serviceCode;
        const nextServiceCatalogCode =
          patch?.serviceCatalogCode ?? nextPrimaryLine?.serviceCatalogCode ?? shoe.serviceCatalogCode;
        const nextFinancialCategory =
          patch?.financialCategory ?? nextPrimaryLine?.financialCategory ?? shoe.financialCategory;
        const nextPrimaryTpl =
          resolveTemplateForService({
            templates,
            templateId: nextPrimaryLine?.templateId ?? shoe.templateId,
            serviceCode: nextServiceCode,
            serviceCatalogCode: nextServiceCatalogCode,
            catalogItems,
          }) ?? templates[0];
        const nextServiceName =
          patch?.serviceName?.trim() ||
          (hasEditedServiceLines
            ? nextServiceLines.map((l) => l.catalogDisplayName).filter(Boolean).join(' + ')
            : shoe.serviceName);

        const nextPrice = nextPricePending
          ? 0
          : hasEditedServiceLines
            ? nextServiceLines.reduce((sum, l) => sum + Math.max(0, l.posPriceRp), 0)
            : patch
              ? Math.max(0, Number(patch.posPriceRp) || 0)
              : shoe.posPriceRp;
        const nextMatCost = hasEditedServiceLines
          ? nextServiceLines.reduce((sum, l) => sum + Math.max(0, l.directMaterialCostRp), 0)
          : patch
            ? Math.max(0, Number(patch.directMaterialCostRp) || 0)
            : shoe.directMaterialCostRp;
        const nextShoeDeadline =
          patch?.deadlineMillis && Number.isFinite(patch.deadlineMillis) && patch.deadlineMillis > 0
            ? Number(patch.deadlineMillis)
            : input.deadlineMillis
              ? nextDeadline
              : shoe.deadlineMillis;

        const nextSummary = `${nextBrand}${nextModel ? ` ${nextModel}` : ''} (${nextColor || '-'})`;
        const shoeAssignments = (
          this.db.prepare('SELECT data_json FROM work_assignments WHERE shoe_id = ? ORDER BY stage_order ASC').all(shoe.id) as Array<{
            data_json: string;
          }>
        ).map((r) => JSON.parse(r.data_json) as WorkAssignment);

        let nextTotalStages = shoe.totalStages;
        let nextCurrentStageIdx = shoe.currentStageIndex;
        let nextShoeStatus: ShoeStatus = shoe.status;

        const servicesChanged =
          hasEditedServiceLines &&
          JSON.stringify(nextServiceLines.map((l) => `${l.serviceCatalogCode}:${l.serviceCode}:${l.templateId ?? ''}`)) !==
            JSON.stringify((shoe.serviceLines ?? []).map((l) => `${l.serviceCatalogCode}:${l.serviceCode}:${l.templateId ?? ''}`));

        const shouldRegenerateStages =
          Boolean(patch?.regenerateStages) || (servicesChanged && patch?.regenerateStages !== false);

        if (shouldRegenerateStages && hasEditedServiceLines) {
          const approvedStages = shoeAssignments.filter((a) => a.status === 'APPROVED');
          shoeAssignments.forEach((old) => {
            if (old.status !== 'APPROVED') {
              affectedQueueKeys.add(old.stageQueueKey ?? `${old.serviceCode}:${old.stageCode}`);
              this.db.prepare('DELETE FROM work_assignments WHERE id = ?').run(old.id);
            }
          });

          const flattened: Array<{
            line: ShoeServiceLine;
            tpl: ServiceTemplate;
            displayName: string;
            stg: ServiceTemplate['stageConfigs'][number];
            computedWage: ComputedStageWage;
          }> = [];
          nextServiceLines.forEach((line) => {
            const tpl =
              resolveTemplateForService({
                templates,
                templateId: line.templateId,
                serviceCode: line.serviceCode,
                serviceCatalogCode: line.serviceCatalogCode,
                catalogItems,
              }) ?? templates[0];
            const displayName = line.catalogDisplayName?.trim() || tpl.name;
            const activeStages = [...tpl.stageConfigs].filter((st) => st.active).sort((a, b) => a.orderIndex - b.orderIndex);
            const stageWages = computeStageWagesForTemplateLine({
              template: tpl,
              stages: activeStages,
              linePosPriceRp: line.posPriceRp,
              settings,
            });
            activeStages.forEach((stg, stgIdx) =>
              flattened.push({
                line,
                tpl,
                displayName,
                stg,
                computedWage: stageWages[stgIdx] ?? {
                  stageCode: stg.stageCode,
                  wageRp: stg.tariffRp,
                  wageSourceMode: 'POLICY',
                  wagePercentSnapshot: null,
                  serviceLinePriceRp: line.posPriceRp,
                },
              })
            );
          });

          const existingApprovedSig = new Set(approvedStages.map((a) => `${a.serviceCode}:${a.stageCode}`));
          const remainingToSchedule = flattened.filter((f) => !existingApprovedSig.has(`${f.line.serviceCode}:${f.stg.stageCode}`));
          const finalSchedule = remainingToSchedule.length > 0 ? remainingToSchedule : approvedStages.length === 0 ? flattened : [];

          approvedStages.forEach((asg, idx) => {
            this.saveAssignment({
              ...asg,
              shoeSummary: nextSummary,
              stageOrder: idx,
              updatedAt: now,
            });
          });

          finalSchedule.forEach((item, idx) => {
            const stageOrder = approvedStages.length + idx;
            const stageQueueKey = `${item.line.serviceCode}:${item.stg.stageCode}`;
            affectedQueueKeys.add(stageQueueKey);
            const maxQRow = this.db
              .prepare('SELECT COALESCE(MAX(queue_number), 0) AS max_q FROM work_assignments WHERE stage_queue_key = ? AND archived = 0')
              .get(stageQueueKey) as { max_q: number };

            this.saveAssignment({
              id: generateId('asg'),
              orderId: order.id,
              orderNumber: order.orderNumber,
              shoeId: shoe.id,
              shoeCode: shoe.shoeCode,
              shoeSummary: nextSummary,
              serviceCode: item.line.serviceCode,
              serviceName: item.displayName,
              templateId: item.tpl.id,
              stageCode: item.stg.stageCode,
              stageName: nextServiceLines.length > 1 ? `${item.stg.name} (${item.displayName})` : item.stg.name,
              stageOrder,
              requiredSkill: item.stg.requiredSkill,
              estimatedMinutes: item.stg.estimatedMinutes,
              wageSnapshotRp: item.computedWage.wageRp,
              wageSourceMode: item.computedWage.wageSourceMode,
              wagePercentSnapshot: item.computedWage.wagePercentSnapshot,
              serviceLinePriceRp: item.computedWage.serviceLinePriceRp,
              requireQc: item.stg.requireQc,
              requirePhotoBefore: item.stg.requirePhotoBefore,
              requirePhotoProcess: item.stg.requirePhotoProcess,
              requirePhotoAfter: item.stg.requirePhotoAfter,
              status: idx === 0 ? 'WAITING' : 'LOCKED',
              technicianId: null,
              technicianName: null,
              assignedToAccountId: null,
              workNotes: null,
              qcRejectionReason: null,
              reworkCount: 0,
              photoCount: 0,
              archived: false,
              archiveBatchId: null,
              deadlineMillis: nextShoeDeadline,
              queueNumber: maxQRow.max_q + 1,
              stageQueueKey,
              claimedAtMillis: null,
              startedAtMillis: null,
              completedAtMillis: null,
              approvedAtMillis: null,
              createdAt: now,
              updatedAt: now,
            });
          });

          nextTotalStages = Math.max(1, approvedStages.length + finalSchedule.length);
          nextCurrentStageIdx = Math.min(approvedStages.length, nextTotalStages);
          nextShoeStatus = finalSchedule.length === 0 && approvedStages.length > 0 ? 'COMPLETED' : approvedStages.length > 0 ? 'WAITING' : 'WAITING';
        } else {
          shoeAssignments.forEach((asg) => {
            if (!asg.archived) {
              this.saveAssignment({
                ...asg,
                shoeSummary: nextSummary,
                deadlineMillis: asg.status === 'APPROVED' ? asg.deadlineMillis : nextShoeDeadline,
                updatedAt: now,
              });
            }
          });
        }

        const nextShoe: Shoe = {
          ...shoe,
          entityType: nextEntityType,
          customerId: resolvedCustomerId,
          partnerId: resolvedPartnerId,
          partnerName: nextEntityType === 'PARTNER' ? displayName : null,
          customerName: displayName,
          brand: nextBrand,
          model: nextModel,
          color: nextColor,
          material: nextMaterial,
          serviceCode: nextServiceCode,
          serviceName: nextServiceName,
          templateId: nextPrimaryTpl?.id ?? shoe.templateId,
          templateVersion: nextPrimaryTpl?.version ?? shoe.templateVersion,
          serviceCatalogCode: nextServiceCatalogCode,
          financialCategory: nextFinancialCategory,
          serviceLines: nextServiceLines,
          totalStages: nextTotalStages,
          currentStageIndex: nextCurrentStageIdx,
          status: nextShoeStatus,
          initialConditionNotes: nextNotes,
          posPriceRp: nextPrice,
          pricePending: nextPricePending,
          directMaterialCostRp: nextMatCost,
          deadlineMillis: nextShoeDeadline,
          updatedAt: now,
        };
        this.saveShoe(nextShoe);
        if (!shouldRegenerateStages || !hasEditedServiceLines) {
          this.syncShoePercentageAssignments(nextShoe, now);
        }
        return nextShoe;
      });

      // Add brand-new pairs directly inside this existing order when provided
      const newlyAddedShoes: Shoe[] = [];
      if (newShoesInput.length > 0) {
        const inventoryItems = this.getKv<InventoryItem[]>('inventoryItems', [...DEFAULT_INVENTORY_ITEMS]);
        const inventoryMovements = this.getKv<InventoryMovement[]>('inventoryMovements', []);
        const pairUsages = this.getKv<PairInventoryUsage[]>('pairInventoryUsage', []);
        const updatedInventory = [...inventoryItems];
        const newMovements: InventoryMovement[] = [];
        const newPairUsages: PairInventoryUsage[] = [];

        const maxGlobalRow = this.db.prepare('SELECT COALESCE(MAX(global_queue_seq), 0) AS max_seq FROM shoes').get() as {
          max_seq: number;
        };
        let nextGlobalSeq = maxGlobalRow.max_seq;
        let nextQueueCounter = Math.max(settings.queueSequenceCounter ?? 0, nextGlobalSeq);

        const existingShoeCodes = new Set(updatedShoes.map((s) => s.shoeCode));
        let maxPairSuffix = updatedShoes.reduce((maxVal, s) => {
          const match = /-(\d+)$/.exec(s.shoeCode);
          return match ? Math.max(maxVal, Number(match[1]) || 0) : maxVal;
        }, updatedShoes.length);
        const orderDigits = order.orderNumber.replace(/[^0-9]/g, '').padStart(4, '0').slice(-4) || '0000';

        newShoesInput.forEach((shoeInput) => {
          nextGlobalSeq += 1;
          nextQueueCounter += 1;
          maxPairSuffix += 1;
          let shoeCode = `SH-${orderDigits}-${String(maxPairSuffix).padStart(2, '0')}`;
          while (existingShoeCodes.has(shoeCode)) {
            maxPairSuffix += 1;
            shoeCode = `SH-${orderDigits}-${String(maxPairSuffix).padStart(2, '0')}`;
          }
          existingShoeCodes.add(shoeCode);

          const shoeId = generateId('shoe');
          const queueCode = `RSQ-${String(nextQueueCounter).padStart(3, '0')}`;
          const shoeDeadlineMillis =
            shoeInput.deadlineMillis ??
            (shoeInput.deadlineDays && shoeInput.deadlineDays > 0
              ? now + shoeInput.deadlineDays * 86_400_000
              : nextDeadline);

          const rawNewServiceLines = this.normalizeNewShoeLines(shoeInput, catalogItems);
          const serviceLines = nextPricePending ? rawNewServiceLines.map((l) => ({ ...l, posPriceRp: 0 })) : rawNewServiceLines;
          const primaryLine = serviceLines[0];
          const primaryTpl =
            resolveTemplateForService({
              templates,
              templateId: primaryLine.templateId,
              serviceCode: primaryLine.serviceCode,
              serviceCatalogCode: primaryLine.serviceCatalogCode,
              catalogItems,
            }) ?? templates[0];

          const flattenedStages: Array<{
            line: ShoeServiceLine;
            tpl: ServiceTemplate;
            displayServiceName: string;
            stg: ServiceTemplate['stageConfigs'][number];
            computedWage: ComputedStageWage;
          }> = [];
          const lineNames: string[] = [];

          serviceLines.forEach((line) => {
            const tpl =
              resolveTemplateForService({
                templates,
                templateId: line.templateId,
                serviceCode: line.serviceCode,
                serviceCatalogCode: line.serviceCatalogCode,
                catalogItems,
              }) ?? templates[0];
            const displayServiceName = line.catalogDisplayName?.trim() || tpl.name;
            lineNames.push(displayServiceName);
            const activeStages = [...tpl.stageConfigs]
              .filter((st) => st.active)
              .sort((a, b) => a.orderIndex - b.orderIndex);
            const stageWages = computeStageWagesForTemplateLine({
              template: tpl,
              stages: activeStages,
              linePosPriceRp: line.posPriceRp,
              settings,
            });
            activeStages.forEach((stg, stgIdx) => {
              flattenedStages.push({
                line,
                tpl,
                displayServiceName,
                stg,
                computedWage: stageWages[stgIdx] ?? {
                  stageCode: stg.stageCode,
                  wageRp: stg.tariffRp,
                  wageSourceMode: 'POLICY',
                  wagePercentSnapshot: null,
                  serviceLinePriceRp: line.posPriceRp,
                },
              });
            });
          });

          const combinedServiceName = lineNames.join(' + ');
          const shoePosPriceRp = nextPricePending ? 0 : serviceLines.reduce((sum, l) => sum + Math.max(0, l.posPriceRp), 0);
          const shoeMaterialCostRp = serviceLines.reduce((sum, l) => sum + Math.max(0, l.directMaterialCostRp), 0);
          const shoeOtherCostRp = serviceLines.reduce((sum, l) => sum + Math.max(0, l.otherDirectCostRp ?? 0), 0);

          const addedShoe: Shoe = {
            id: shoeId,
            orderId: order.id,
            orderNumber: order.orderNumber,
            shoeCode,
            queueCode,
            entityType: nextEntityType,
            customerId: resolvedCustomerId,
            partnerId: resolvedPartnerId,
            partnerName: nextEntityType === 'PARTNER' ? displayName : null,
            customerName: displayName,
            brand: shoeInput.brand.trim(),
            model: shoeInput.model?.trim() || null,
            color: shoeInput.color?.trim() || null,
            material: shoeInput.material?.trim() || null,
            serviceCode: primaryLine.serviceCode,
            serviceName: combinedServiceName,
            serviceLines,
            templateId: primaryTpl.id,
            templateVersion: primaryTpl.version,
            initialConditionNotes: shoeInput.initialConditionNotes?.trim() || null,
            qrPayload: `RESHOES|${order.orderNumber}|${shoeCode}|${queueCode}|${shoeId}`,
            status: 'WAITING',
            currentStageIndex: 0,
            totalStages: Math.max(1, flattenedStages.length),
            archived: false,
            archiveBatchId: null,
            deadlineMillis: shoeDeadlineMillis,
            createdAt: now,
            updatedAt: now,
            serviceCatalogCode: primaryLine.serviceCatalogCode,
            financialCategory: primaryLine.financialCategory,
            posPriceRp: shoePosPriceRp,
            pricePending: nextPricePending,
            directMaterialCostRp: shoeMaterialCostRp,
            otherDirectCostRp: shoeOtherCostRp,
            recognizedRevenueAtMillis: null,
            globalQueueSeq: nextGlobalSeq,
            queueStatus: 'ACTIVE',
            holdReason: null,
            heldById: null,
            heldAtMillis: null,
            stageTransitionFlag: false,
            lastStageTransitionAtMillis: null,
            isExpressPriority: expressFeeRp > 0,
            priorityReason: expressFeeRp > 0 ? 'Express Order' : null,
          };
          this.saveShoe(addedShoe);
          newlyAddedShoes.push(addedShoe);

          flattenedStages.forEach(({ line, tpl, displayServiceName, stg, computedWage }, flatIdx) => {
            const stageQueueKey = `${line.serviceCode}:${stg.stageCode}`;
            affectedQueueKeys.add(stageQueueKey);
            const maxQRow = this.db
              .prepare('SELECT COALESCE(MAX(queue_number), 0) AS max_q FROM work_assignments WHERE stage_queue_key = ? AND archived = 0')
              .get(stageQueueKey) as { max_q: number };

            this.saveAssignment({
              id: generateId('asg'),
              orderId: order.id,
              orderNumber: order.orderNumber,
              shoeId,
              shoeCode,
              shoeSummary: `${addedShoe.brand}${addedShoe.model ? ` ${addedShoe.model}` : ''} (${addedShoe.color || '-'})`,
              serviceCode: line.serviceCode,
              serviceName: displayServiceName,
              templateId: tpl.id,
              stageCode: stg.stageCode,
              stageName: serviceLines.length > 1 ? `${stg.name} (${displayServiceName})` : stg.name,
              stageOrder: flatIdx,
              requiredSkill: stg.requiredSkill,
              estimatedMinutes: stg.estimatedMinutes,
              wageSnapshotRp: computedWage.wageRp,
              wageSourceMode: computedWage.wageSourceMode,
              wagePercentSnapshot: computedWage.wagePercentSnapshot,
              serviceLinePriceRp: computedWage.serviceLinePriceRp,
              requireQc: stg.requireQc,
              requirePhotoBefore: stg.requirePhotoBefore,
              requirePhotoProcess: stg.requirePhotoProcess,
              requirePhotoAfter: stg.requirePhotoAfter,
              status: flatIdx === 0 ? 'WAITING' : 'LOCKED',
              technicianId: null,
              technicianName: null,
              assignedToAccountId: null,
              workNotes: null,
              qcRejectionReason: null,
              reworkCount: 0,
              photoCount: 0,
              archived: false,
              archiveBatchId: null,
              deadlineMillis: shoeDeadlineMillis,
              queueNumber: maxQRow.max_q + 1,
              stageQueueKey,
              claimedAtMillis: null,
              startedAtMillis: null,
              completedAtMillis: null,
              approvedAtMillis: null,
              createdAt: now,
              updatedAt: now,
            });
          });

          this.notifyManagers({
            workOrderId: addedShoe.id,
            shoeCode: addedShoe.shoeCode,
            type: 'NEW_ORDER',
            title: 'Sepatu Tambahan Masuk Order',
            message: `${queueCode} · ${addedShoe.shoeCode} (${addedShoe.serviceName}) ditambahkan ke ${order.orderNumber}`,
            keyPrefix: `add_shoe_edit:${addedShoe.id}`,
            deepLinkScreen: 'production_control_center',
          });

          serviceLines.forEach((line) => {
            const invId = resolveInventoryItemIdForShoe(line, catalogItems);
            if (invId) {
              const qty = Math.max(1, line.inventoryUsageQty || 1);
              const itemIdx = updatedInventory.findIndex((i) => i.id === invId);
              if (itemIdx >= 0) {
                const target = updatedInventory[itemIdx];
                const before = target.currentStock;
                const after = before - qty;
                updatedInventory[itemIdx] = { ...target, currentStock: after, updatedAt: now };
                newMovements.push({
                  id: generateId('mov'),
                  itemId: target.id,
                  itemName: target.name,
                  movementType: 'STOCK_OUT_ORDER',
                  quantityDelta: -qty,
                  stockBefore: before,
                  stockAfter: after,
                  unitCostRp: target.unitCostRp,
                  referenceOrderId: order.id,
                  referenceOrderNumber: order.orderNumber,
                  referenceShoeCode: shoeCode,
                  notes: `Pemakaian otomatis tambah sepatu ${order.orderNumber} (${shoeCode} - ${line.catalogDisplayName})`,
                  actorUid: actor.id,
                  actorName: actor.displayName,
                  createdAt: now,
                });
                newPairUsages.push({
                  id: generateId('piu'),
                  orderId: order.id,
                  orderNumber: order.orderNumber,
                  shoeId,
                  shoeCode,
                  inventoryItemId: target.id,
                  inventoryItemName: target.name,
                  unit: target.unit,
                  quantityUsed: qty,
                  unitCostRp: target.unitCostRp,
                  totalCostRp: qty * target.unitCostRp,
                  stockBefore: before,
                  stockAfter: after,
                  status: 'CONSUMED',
                  notes: `Otomatis dari layanan tambahan ${line.catalogDisplayName}`,
                  actorId: actor.id,
                  actorName: actor.displayName,
                  createdAt: now,
                  updatedAt: now,
                });
              }
            }
          });
        });

        this.setKv(
          'settings',
          { ...settings, queueSequenceCounter: nextQueueCounter, updatedAt: now },
          now
        );
        this.setKv('inventoryItems', updatedInventory, now);
        this.setKv('inventoryMovements', [...newMovements, ...inventoryMovements], now);
        this.setKv('pairInventoryUsage', [...newPairUsages, ...pairUsages], now);
      }

      affectedQueueKeys.forEach((k) => this.recomputeAllStageQueues(k));

      const allOrderShoes = [...updatedShoes, ...newlyAddedShoes];
      const posSubtotalRp = nextPricePending ? 0 : allOrderShoes.reduce((sum, s) => sum + Math.max(0, s.posPriceRp), 0);
      const totalBillRp = nextPricePending ? 0 : Math.max(0, posSubtotalRp + expressFeeRp + deliveryFeeRp - discountRp);

      if (!nextPricePending && order.amountPaidRp > totalBillRp && totalBillRp > 0) {
        throw new QueueEngineError(
          400,
          'BILL_BELOW_PAID',
          `Total tagihan baru (Rp${totalBillRp.toLocaleString('id-ID')}) lebih kecil dari pembayaran yang sudah masuk (Rp${order.amountPaidRp.toLocaleString('id-ID')}). Lakukan reversal pembayaran terlebih dahulu.`
        );
      }

      const paymentStatus: OrderPaymentStatus =
        order.amountPaidRp <= 0
          ? 'UNPAID'
          : order.amountPaidRp >= totalBillRp
            ? 'PAID'
            : order.amountPaidRp > order.downPaymentRp
              ? 'PARTIAL'
              : 'DP';

      const nextOrderStatus: OrderStatus =
        newlyAddedShoes.length > 0 && order.status === 'COMPLETED' ? 'IN_PROGRESS' : order.status;

      const updatedOrder: Order = {
        ...order,
        entityType: nextEntityType,
        customerId: resolvedCustomerId,
        partnerId: resolvedPartnerId,
        partnerName: nextEntityType === 'PARTNER' ? displayName : null,
        partnerOrderNumber:
          input.partnerOrderNumber !== undefined
            ? (input.partnerOrderNumber?.trim() || null)
            : (nextEntityType === 'PARTNER' ? (order.partnerOrderNumber ?? `MTR-${order.orderNumber}`) : null),
        customerName: displayName,
        customerPhone: displayPhone,
        notes: input.notes !== undefined ? (input.notes?.trim() || null) : order.notes,
        orderSource: input.orderSource ?? order.orderSource,
        status: nextOrderStatus,
        totalShoes: allOrderShoes.length,
        deadlineMillis: nextDeadline,
        expressFeeRp,
        deliveryFeeRp,
        discountRp,
        otherDirectCostRp,
        posSubtotalRp,
        totalBillRp,
        paymentStatus,
        pricePending: nextPricePending,
        updatedAt: now,
      };
      this.saveOrder(updatedOrder);

      if (nextEntityType === 'CUSTOMER' && resolvedCustomerId && (newlyAddedShoes.length > 0 || totalBillRp !== order.totalBillRp)) {
        const custIdx = customers.findIndex((c) => c.id === resolvedCustomerId);
        if (custIdx >= 0) {
          const cur = customers[custIdx];
          const deltaBill = totalBillRp - order.totalBillRp;
          const nextSpent = Math.max(0, cur.totalSpentRp + deltaBill);
          const nextPairs = Math.max(0, cur.totalPairs + newlyAddedShoes.length);
          customers = customers.map((c, idx) =>
            idx === custIdx
              ? {
                  ...cur,
                  phone: displayPhone || cur.phone,
                  lastTxAt: now,
                  totalPairs: nextPairs,
                  totalSpentRp: nextSpent,
                  segment: cur.segment === 'VIP' || nextSpent >= 1_500_000 ? 'VIP' : cur.segment,
                  updatedAt: now,
                }
              : c
          );
          this.setKv('customers', customers, now);
        }
      }

      this.recordOutboxEvent(
        'ORDER_UPDATED',
        order.id,
        `order_upd:${order.id}:${now}`,
        `Update order ${order.orderNumber} (${allOrderShoes.length} psg) total Rp${totalBillRp}`,
        now
      );
      this.insertAuditLog(
        actor,
        'UPDATE_ORDER_DETAILS',
        'Order',
        order.id,
        `Order ${order.orderNumber} diperbarui (${displayName} • ${allOrderShoes.length} pasang${
          newlyAddedShoes.length > 0 ? `, +${newlyAddedShoes.length} sepatu baru` : ''
        } • Total Rp${totalBillRp.toLocaleString('id-ID')})`
      );
      return this.getFullSnapshot();
    });
  }

  updateShoeStages(
    actorId: string | undefined,
    shoeId: string,
    stages: ShoeStageEditItem[]
  ): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    if (!Array.isArray(stages) || stages.length === 0) {
      throw new QueueEngineError(400, 'STAGES_REQUIRED', 'Sepatu wajib memiliki minimal 1 tahapan pengerjaan.');
    }
    return this.runTx(() => {
      const sRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(shoeId) as { data_json: string } | undefined;
      if (!sRow) throw new QueueEngineError(404, 'SHOE_NOT_FOUND', 'Sepatu tidak ditemukan.');
      const shoe = JSON.parse(sRow.data_json) as Shoe;
      if (shoe.archived) {
        throw new QueueEngineError(409, 'SHOE_ARCHIVED', 'Sepatu yang sudah diarsipkan tidak dapat diubah tahapannya.');
      }

      const now = Date.now();
      const existingAssignments = (
        this.db.prepare('SELECT data_json FROM work_assignments WHERE shoe_id = ? ORDER BY stage_order ASC').all(shoe.id) as Array<{
          data_json: string;
        }>
      ).map((r) => JSON.parse(r.data_json) as WorkAssignment);

      const existingMap = new Map(existingAssignments.map((a) => [a.id, a]));
      const approvedStages = existingAssignments.filter((a) => a.status === 'APPROVED');
      const approvedIds = new Set(approvedStages.map((a) => a.id));

      const editableInputs = stages.filter((st) => !(st.id && approvedIds.has(st.id)));
      const totalStageCount = approvedStages.length + editableInputs.length;
      if (totalStageCount === 0) {
        throw new QueueEngineError(400, 'STAGES_REQUIRED', 'Sepatu wajib memiliki minimal 1 tahapan pengerjaan.');
      }

      const keptEditableIds = new Set(editableInputs.map((st) => st.id).filter((id): id is string => Boolean(id)));
      const affectedQueueKeys = new Set<string>();

      // Delete removed non-approved stages
      existingAssignments.forEach((old) => {
        if (old.status !== 'APPROVED' && !keptEditableIds.has(old.id)) {
          affectedQueueKeys.add(old.stageQueueKey ?? `${old.serviceCode}:${old.stageCode}`);
          this.db.prepare('DELETE FROM work_assignments WHERE id = ?').run(old.id);
        }
      });

      const shoeSummary = `${shoe.brand}${shoe.model ? ` ${shoe.model}` : ''} (${shoe.color || '-'})`;
      const finalAssignments: WorkAssignment[] = [];
      const approvedInputMap = new Map<string, ShoeStageEditItem>();
      stages.forEach((st) => {
        if (st.id && approvedIds.has(st.id)) {
          approvedInputMap.set(st.id, st);
        }
      });

      const resolveStageWageConfig = (
        item: ShoeStageEditItem,
        prev?: WorkAssignment
      ): {
        wageSnapshotRp: number;
        wageSourceMode: WorkAssignment['wageSourceMode'];
        wagePercentSnapshot: number | null;
        serviceLinePriceRp: number | null;
      } => {
        const lineMatch = shoe.serviceLines?.find(
          (l) =>
            l.serviceCode === (item.serviceCode || prev?.serviceCode || shoe.serviceCode) &&
            (!prev?.templateId || !l.templateId || l.templateId === prev.templateId)
        );
        const rawLinePrice =
          item.serviceLinePriceRp !== undefined && item.serviceLinePriceRp !== null
            ? Number(item.serviceLinePriceRp)
            : (prev?.serviceLinePriceRp ?? lineMatch?.posPriceRp ?? shoe.posPriceRp ?? 0);
        const basePriceRp = Math.max(0, Math.round(Number.isFinite(rawLinePrice) ? rawLinePrice : 0));

        const mode = item.wageSourceMode ?? prev?.wageSourceMode ?? 'POLICY';
        if (mode === 'PERCENT_OF_PRICE') {
          const rawPct =
            item.wagePercentSnapshot !== undefined && item.wagePercentSnapshot !== null
              ? Number(item.wagePercentSnapshot)
              : Number(prev?.wagePercentSnapshot ?? 0);
          const clampedPct = Math.max(0, Math.min(100, Number.isFinite(rawPct) ? Math.round(rawPct * 100) / 100 : 0));
          const computedRp = Math.max(0, Math.round((basePriceRp * clampedPct) / 100));
          return {
            wageSnapshotRp: computedRp,
            wageSourceMode: 'PERCENT_OF_PRICE',
            wagePercentSnapshot: clampedPct,
            serviceLinePriceRp: basePriceRp,
          };
        }

        if (mode === 'FIXED_AMOUNT') {
          return {
            wageSnapshotRp: Math.max(0, Math.round(Number(item.wageSnapshotRp) || 0)),
            wageSourceMode: 'FIXED_AMOUNT',
            wagePercentSnapshot: null,
            serviceLinePriceRp: basePriceRp > 0 ? basePriceRp : (prev?.serviceLinePriceRp ?? null),
          };
        }

        return {
          wageSnapshotRp: Math.max(0, Math.round(Number(item.wageSnapshotRp) || 0)),
          wageSourceMode: 'POLICY',
          wagePercentSnapshot: null,
          serviceLinePriceRp: basePriceRp > 0 ? basePriceRp : (prev?.serviceLinePriceRp ?? null),
        };
      };

      const payrollRecalcTargets = new Map<string, { technicianId: string; periodMonth: string; payrollId?: string | null }>();
      const approvedWageAuditNotes: string[] = [];

      // Keep approved stages in front with clean stageOrder; allow reconfiguring wage (nominal / % of price) & estimate
      approvedStages.forEach((asg, idx) => {
        const edited = approvedInputMap.get(asg.id);
        let updatedApproved: WorkAssignment = {
          ...asg,
          stageOrder: idx,
          updatedAt: now,
        };

        if (edited) {
          const nextMinutes = Math.max(5, Math.round(Number(edited.estimatedMinutes) || asg.estimatedMinutes || 15));
          const wageEdited = edited.wageSourceMode !== undefined;
          if (wageEdited) {
            const nextWage = resolveStageWageConfig(edited, asg);
            const wageChanged =
              nextWage.wageSnapshotRp !== asg.wageSnapshotRp ||
              (nextWage.wageSourceMode ?? 'POLICY') !== (asg.wageSourceMode ?? 'POLICY') ||
              (nextWage.wagePercentSnapshot ?? null) !== (asg.wagePercentSnapshot ?? null) ||
              (nextWage.serviceLinePriceRp ?? null) !== (asg.serviceLinePriceRp ?? null);

            updatedApproved = {
              ...updatedApproved,
              estimatedMinutes: nextMinutes,
              wageSnapshotRp: nextWage.wageSnapshotRp,
              wageSourceMode: nextWage.wageSourceMode,
              wagePercentSnapshot: nextWage.wagePercentSnapshot,
              serviceLinePriceRp: nextWage.serviceLinePriceRp,
            };

            if (wageChanged) {
              const earningRow = this.db
                .prepare('SELECT id, data_json FROM technician_earnings WHERE assignment_id = ?')
                .get(asg.id) as { id: string; data_json: string } | undefined;
              if (earningRow) {
                const earning = JSON.parse(earningRow.data_json) as TechnicianEarning;
                const oldAmount = earning.amountRp;
                const nextMethod: WagePolicyMethod =
                  nextWage.wageSourceMode === 'PERCENT_OF_PRICE'
                    ? 'PERCENTAGE_OF_PRICE'
                    : nextWage.wageSourceMode === 'FIXED_AMOUNT'
                      ? 'STAGE_BASED'
                      : (earning.wageMethod ?? 'STAGE_BASED');
                const updatedEarning: TechnicianEarning = {
                  ...earning,
                  amountRp: nextWage.wageSnapshotRp,
                  wageRateSnapshotRp: nextWage.wageSnapshotRp,
                  wageMethod: nextMethod,
                  wagePercentSnapshot: nextWage.wagePercentSnapshot,
                  serviceLinePriceRp: nextWage.serviceLinePriceRp,
                };
                this.db
                  .prepare('UPDATE technician_earnings SET data_json = ? WHERE id = ?')
                  .run(JSON.stringify(updatedEarning), earningRow.id);
                payrollRecalcTargets.set(`${earning.technicianId}:${earning.periodMonth}`, {
                  technicianId: earning.technicianId,
                  periodMonth: earning.periodMonth,
                  payrollId: earning.payrollId,
                });
                const modeDesc =
                  nextWage.wageSourceMode === 'PERCENT_OF_PRICE'
                    ? `${nextWage.wagePercentSnapshot ?? 0}% dari Rp${(nextWage.serviceLinePriceRp ?? 0).toLocaleString('id-ID')}`
                    : 'Nominal';
                approvedWageAuditNotes.push(
                  `${asg.stageName}: Rp${oldAmount.toLocaleString('id-ID')} -> Rp${nextWage.wageSnapshotRp.toLocaleString('id-ID')} (${modeDesc})`
                );
              }
            }
          } else if (nextMinutes !== asg.estimatedMinutes) {
            updatedApproved = { ...updatedApproved, estimatedMinutes: nextMinutes };
          }
        }

        this.saveAssignment(updatedApproved);
        finalAssignments.push(updatedApproved);
      });

      payrollRecalcTargets.forEach((target) => {
        this.recalculatePayrollForPeriod(target.technicianId, target.periodMonth, target.payrollId, now);
      });

      editableInputs.forEach((item, idx) => {
        const stageOrder = approvedStages.length + idx;
        const serviceCode: ServiceCode = item.serviceCode || shoe.serviceCode;
        const stageName = (item.stageName || '').trim() || `Tahap ${stageOrder + 1}`;
        const rawCode = (item.stageCode || stageName)
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 48);
        const stageCode = rawCode || `STG_${stageOrder + 1}`;
        const stageQueueKey = `${serviceCode}:${stageCode}`;
        affectedQueueKeys.add(stageQueueKey);

        const prev = item.id ? existingMap.get(item.id) : undefined;
        const nextWage = resolveStageWageConfig(item, prev);
        if (prev && prev.status !== 'APPROVED') {
          if (prev.stageQueueKey) affectedQueueKeys.add(prev.stageQueueKey);
          const isFirstPending = idx === 0;
          let nextStatus: AssignmentStatus = prev.status;
          if (isFirstPending) {
            if (nextStatus === 'LOCKED') nextStatus = 'WAITING';
          } else if (nextStatus === 'WAITING' || nextStatus === 'READY') {
            nextStatus = 'LOCKED';
          }

          const updatedAsg: WorkAssignment = {
            ...prev,
            serviceCode,
            serviceName: (item.serviceName || prev.serviceName).trim() || shoe.serviceName,
            stageCode,
            stageName,
            stageOrder,
            requiredSkill: item.requiredSkill || serviceCode,
            estimatedMinutes: Math.max(5, Number(item.estimatedMinutes) || 15),
            wageSnapshotRp: nextWage.wageSnapshotRp,
            wageSourceMode: nextWage.wageSourceMode,
            wagePercentSnapshot: nextWage.wagePercentSnapshot,
            serviceLinePriceRp: nextWage.serviceLinePriceRp,
            requireQc: Boolean(item.requireQc),
            requirePhotoBefore: Boolean(item.requirePhotoBefore),
            requirePhotoProcess: Boolean(item.requirePhotoProcess),
            requirePhotoAfter: Boolean(item.requirePhotoAfter),
            stageQueueKey,
            status: nextStatus,
            shoeSummary,
            updatedAt: now,
          };
          this.saveAssignment(updatedAsg);
          finalAssignments.push(updatedAsg);
        } else {
          const maxQRow = this.db
            .prepare('SELECT COALESCE(MAX(queue_number), 0) AS max_q FROM work_assignments WHERE stage_queue_key = ? AND archived = 0')
            .get(stageQueueKey) as { max_q: number };
          const queueNumber = maxQRow.max_q + 1;
          const isFirstPending = idx === 0;

          const newAsg: WorkAssignment = {
            id: generateId('asg'),
            orderId: shoe.orderId,
            orderNumber: shoe.orderNumber,
            shoeId: shoe.id,
            shoeCode: shoe.shoeCode,
            shoeSummary,
            serviceCode,
            serviceName: (item.serviceName || shoe.serviceName).trim() || shoe.serviceName,
            stageCode,
            stageName,
            stageOrder,
            requiredSkill: item.requiredSkill || serviceCode,
            estimatedMinutes: Math.max(5, Number(item.estimatedMinutes) || 15),
            wageSnapshotRp: nextWage.wageSnapshotRp,
            wageSourceMode: nextWage.wageSourceMode,
            wagePercentSnapshot: nextWage.wagePercentSnapshot,
            serviceLinePriceRp: nextWage.serviceLinePriceRp,
            requireQc: Boolean(item.requireQc),
            requirePhotoBefore: Boolean(item.requirePhotoBefore),
            requirePhotoProcess: Boolean(item.requirePhotoProcess),
            requirePhotoAfter: Boolean(item.requirePhotoAfter),
            status: isFirstPending ? 'WAITING' : 'LOCKED',
            technicianId: null,
            technicianName: null,
            assignedToAccountId: null,
            workNotes: null,
            qcRejectionReason: null,
            reworkCount: 0,
            photoCount: 0,
            archived: false,
            archiveBatchId: null,
            deadlineMillis: shoe.deadlineMillis,
            queueNumber,
            stageQueueKey,
            claimedAtMillis: null,
            startedAtMillis: null,
            completedAtMillis: null,
            approvedAtMillis: null,
            createdAt: now,
            updatedAt: now,
          };
          this.saveAssignment(newAsg);
          finalAssignments.push(newAsg);
        }
      });

      const firstPending = finalAssignments.find((a) => a.status !== 'APPROVED');
      const allDone = !firstPending;
      let nextShoeStatus: ShoeStatus = 'COMPLETED';
      if (firstPending) {
        if (firstPending.status === 'PENDING_QC') nextShoeStatus = 'PENDING_QC';
        else if (firstPending.status === 'REWORK') nextShoeStatus = 'REWORK';
        else if (firstPending.status === 'CLAIMED' || firstPending.status === 'IN_PROGRESS') nextShoeStatus = 'IN_PROGRESS';
        else nextShoeStatus = 'WAITING';
      }

      const updatedShoe: Shoe = {
        ...shoe,
        status: nextShoeStatus,
        queueStatus: allDone ? 'COMPLETED' : (shoe.queueStatus === 'COMPLETED' ? 'ACTIVE' : shoe.queueStatus ?? 'ACTIVE'),
        currentStageIndex: approvedStages.length,
        totalStages: finalAssignments.length,
        recognizedRevenueAtMillis: allDone ? (shoe.recognizedRevenueAtMillis ?? now) : null,
        updatedAt: now,
      };
      this.saveShoe(updatedShoe);

      const orderShoes = (
        this.db.prepare('SELECT data_json FROM shoes WHERE order_id = ?').all(shoe.orderId) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as Shoe);
      const isOrderCompleted = orderShoes.length > 0 && orderShoes.every((s) => s.status === 'COMPLETED' || s.status === 'ARCHIVED');
      const hasInProgress = orderShoes.some((s) => s.status === 'IN_PROGRESS' || s.status === 'PENDING_QC' || s.status === 'REWORK' || s.currentStageIndex > 0);
      const oRow = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(shoe.orderId) as { data_json: string } | undefined;
      if (oRow) {
        const ord = JSON.parse(oRow.data_json) as Order;
        const nextOrder: Order = {
          ...ord,
          status: isOrderCompleted ? 'COMPLETED' : hasInProgress ? 'IN_PROGRESS' : 'OPEN',
          recognizedAtMillis: isOrderCompleted ? (ord.recognizedAtMillis ?? now) : null,
          updatedAt: now,
        };
        this.saveOrder(nextOrder);
        if (isOrderCompleted && ord.status !== 'COMPLETED') {
          this.maybeEnqueueOrderCompletedWhatsApp(nextOrder, orderShoes, now);
        }
      }

      affectedQueueKeys.forEach((key) => this.recomputeAllStageQueues(key));

      this.insertAuditLog(
        actor,
        'UPDATE_SHOE_STAGES',
        'Shoe',
        shoe.id,
        `Tahapan ${shoe.queueCode || shoe.shoeCode} diperbarui (${finalAssignments.length} tahap)${
          approvedWageAuditNotes.length > 0 ? ` • Update upah payroll: ${approvedWageAuditNotes.join('; ')}` : ''
        }`,
        { workOrderCode: shoe.shoeCode }
      );
      return this.getFullSnapshot();
    });
  }

  saveServiceTemplate(
    actorId: string | undefined,
    template: ServiceTemplate,
    syncActiveRates = true
  ): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    const activeStages = (template.stageConfigs ?? []).filter((s) => s.active);
    if (!template.stageConfigs?.length || activeStages.length === 0) {
      throw new QueueEngineError(400, 'INVALID_TEMPLATE', 'Template wajib memiliki minimal 1 tahapan aktif.');
    }
    const cleanName = (template.name ?? '').trim();
    if (!cleanName) {
      throw new QueueEngineError(400, 'INVALID_TEMPLATE', 'Nama template alur kerja wajib diisi.');
    }

    return this.runTx(() => {
      const now = Date.now();
      const templates = this.getKv<ServiceTemplate[]>('templates', createDefaultServiceTemplates(now));
      const cleanId =
        (template.id ?? '')
          .trim()
          .replace(/[^a-zA-Z0-9_-]+/g, '_')
          .slice(0, 64) || `tpl_custom_${now.toString(36)}`;
      const existingTpl = templates.find((t) => t.id === cleanId);
      const seenCodes = new Set<string>();
      const normalizedStages = template.stageConfigs.map((st, idx) => {
        const rawBase = (st.stageCode || st.name)
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 48);
        let baseCode = rawBase || `STAGE_${idx + 1}`;
        while (seenCodes.has(baseCode)) {
          baseCode = `${baseCode}_${idx + 1}`;
        }
        seenCodes.add(baseCode);
        return {
          ...st,
          stageCode: baseCode,
          name: st.name.trim() || `Tahap ${idx + 1}`,
          description: st.description?.trim() ?? '',
          orderIndex: idx,
          tariffRp: Math.max(0, Number(st.tariffRp) || 0),
          tariffPct: Math.max(0, Math.min(100, Number(st.tariffPct) || 0)),
          estimatedMinutes: Math.max(5, Number(st.estimatedMinutes) || 15),
          requiredSkill: st.requiredSkill || template.code,
        };
      });

      const wageMode = template.wageCalculationMode === 'PERCENT_OF_PRICE' ? 'PERCENT_OF_PRICE' : 'FIXED_RP';
      const splitMode = template.wagePctSplitMode === 'CUSTOM_STAGE_PCT' ? 'CUSTOM_STAGE_PCT' : 'EQUAL';
      const rawStagePctSum = normalizedStages
        .filter((s) => s.active)
        .reduce((acc, s) => acc + Math.max(0, Number(s.tariffPct ?? 0)), 0);
      const resolvedWagePricePct =
        splitMode === 'CUSTOM_STAGE_PCT' && rawStagePctSum > 0
          ? Math.round(rawStagePctSum * 100) / 100
          : Math.max(0, Math.min(100, Number(template.wagePricePct ?? 0) || 0));

      const nextTpl: ServiceTemplate = {
        ...template,
        id: cleanId,
        categoryName: template.categoryName?.trim() || null,
        name: cleanName,
        description: template.description?.trim() ?? '',
        wageCalculationMode: wageMode,
        wagePricePct: resolvedWagePricePct,
        wagePctSplitMode: splitMode,
        version: existingTpl ? (existingTpl.version ?? 1) + 1 : 1,
        stageConfigs: normalizedStages,
        createdAt: existingTpl?.createdAt ?? template.createdAt ?? now,
        updatedAt: now,
      };
      const nextTemplates = existingTpl
        ? templates.map((t) => (t.id === nextTpl.id ? nextTpl : t))
        : [...templates, nextTpl];
      this.setKv('templates', nextTemplates, now);

      let syncedCount = 0;
      if (syncActiveRates && nextTpl.active) {
        const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
        const technicians = this.getKv<Technician[]>('technicians', []);
        const shoesById = new Map(this.getAllShoes().map((s) => [s.id, s]));
        const stageMap = new Map(normalizedStages.map((s) => [s.stageCode, s]));
        const activeNormalizedStages = normalizedStages.filter((s) => s.active);
        const isFirstForCode = nextTemplates.find((t) => t.code === nextTpl.code && t.active)?.id === nextTpl.id;
        const usePctMode =
          nextTpl.wageCalculationMode === 'PERCENT_OF_PRICE' || settings.wagePolicyMethod === 'PERCENTAGE_OF_PRICE';

        this.getAllAssignments().forEach((asg) => {
          if (asg.archived || asg.status === 'APPROVED') return;
          const belongsByTemplate = asg.templateId ? asg.templateId === nextTpl.id : isFirstForCode && asg.serviceCode === nextTpl.code;
          if (!belongsByTemplate) return;
          const matchedStage = stageMap.get(asg.stageCode);
          if (!matchedStage) return;

          const shoe = shoesById.get(asg.shoeId);
          const matchedLine = shoe?.serviceLines?.find(
            (l) => l.serviceCode === asg.serviceCode && (!l.templateId || l.templateId === nextTpl.id)
          );
          const linePrice = asg.serviceLinePriceRp ?? matchedLine?.posPriceRp ?? shoe?.posPriceRp ?? 0;

          let effectiveWage: number;
          let nextWageSourceMode: WorkAssignment['wageSourceMode'] = 'POLICY';
          let nextWagePctSnapshot: number | null = null;

          if (usePctMode) {
            const computedList = computeStageWagesForTemplateLine({
              template: nextTpl,
              stages: activeNormalizedStages,
              linePosPriceRp: linePrice,
              settings,
            });
            const hit = computedList.find((c) => c.stageCode === matchedStage.stageCode);
            effectiveWage = hit?.wageRp ?? 0;
            nextWageSourceMode = 'PERCENT_OF_PRICE';
            nextWagePctSnapshot = hit?.wagePercentSnapshot ?? null;
          } else {
            const techObj = asg.technicianId ? technicians.find((t) => t.id === asg.technicianId) : undefined;
            effectiveWage =
              techObj && (settings.wagePolicyMethod === 'TECHNICIAN_BASED' || settings.wagePolicyMethod === 'HYBRID')
                ? this.computeTaskWage({ ...asg, wageSourceMode: 'POLICY', wageSnapshotRp: matchedStage.tariffRp }, techObj).amountRp
                : matchedStage.tariffRp;
          }

          const hasMultiSuffix = asg.stageName.includes(` (${asg.serviceName})`);
          const nextStageName = hasMultiSuffix ? `${matchedStage.name} (${asg.serviceName})` : matchedStage.name;

          this.saveAssignment({
            ...asg,
            templateId: nextTpl.id,
            stageName: nextStageName,
            estimatedMinutes: matchedStage.estimatedMinutes,
            wageSnapshotRp: effectiveWage,
            wageSourceMode: nextWageSourceMode,
            wagePercentSnapshot: nextWagePctSnapshot,
            serviceLinePriceRp: linePrice,
            requireQc: matchedStage.requireQc,
            requirePhotoBefore: matchedStage.requirePhotoBefore,
            requirePhotoProcess: matchedStage.requirePhotoProcess,
            requirePhotoAfter: matchedStage.requirePhotoAfter,
            updatedAt: now,
          });
          syncedCount += 1;
        });
      }

      this.insertAuditLog(
        actor,
        'SAVE_SERVICE_TEMPLATE',
        'ServiceTemplate',
        nextTpl.id,
        `Template ${nextTpl.name} v${nextTpl.version} disimpan (${normalizedStages.length} tahap${nextTpl.wageCalculationMode === 'PERCENT_OF_PRICE' ? `, ${nextTpl.wagePricePct}% harga` : ''}${syncActiveRates ? `, ${syncedCount} tugas aktif tersinkron` : ''})`
      );
      return this.getFullSnapshot();
    });
  }

  deleteServiceTemplate(actorId: string | undefined, templateId: string): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const templates = this.getKv<ServiceTemplate[]>('templates', createDefaultServiceTemplates(now));
      const target = templates.find((t) => t.id === templateId);
      if (!target) {
        throw new QueueEngineError(404, 'TEMPLATE_NOT_FOUND', 'Template tidak ditemukan.');
      }
      if (templates.length <= 1) {
        throw new QueueEngineError(400, 'CANNOT_DELETE_LAST_TEMPLATE', 'Minimal harus ada 1 template alur kerja tersimpan.');
      }
      const remaining = templates.filter((t) => t.id !== templateId);
      this.setKv('templates', remaining, now);

      // Clear templateId on any catalog items referencing deleted template so they cleanly fall back to code
      const catalogItems = this.getKv<MasterServiceItem[]>('catalogItems', [...RESHOES_MASTER_CATALOG]);
      const updatedCatalog = catalogItems.map((c) => (c.templateId === templateId ? { ...c, templateId: null } : c));
      this.setKv('catalogItems', updatedCatalog, now);

      this.insertAuditLog(actor, 'DELETE_SERVICE_TEMPLATE', 'ServiceTemplate', templateId, `Template ${target.name} dihapus`);
      return this.getFullSnapshot();
    });
  }

  syncActiveAssignmentRates(
    actorId: string | undefined,
    opts?: { reason?: string }
  ): { updatedCount: number; snapshot: ServerStateSnapshot } {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
      const templates = this.getKv<ServiceTemplate[]>('templates', createDefaultServiceTemplates(now));
      const catalogItems = this.getKv<MasterServiceItem[]>('catalogItems', [...RESHOES_MASTER_CATALOG]);
      const technicians = this.getKv<Technician[]>('technicians', []);
      const shoesById = new Map(this.getAllShoes().map((s) => [s.id, s]));

      let updatedCount = 0;
      this.getAllAssignments().forEach((asg) => {
        if (asg.archived || asg.status === 'APPROVED') return;
        const shoe = shoesById.get(asg.shoeId);
        const tpl = resolveTemplateForService({
          templates,
          templateId: asg.templateId ?? shoe?.templateId,
          serviceCode: asg.serviceCode,
          serviceCatalogCode: shoe?.serviceCatalogCode,
          catalogItems,
        });
        const matchedStage = tpl?.stageConfigs.find((st) => st.stageCode === asg.stageCode);
        const matchedLine = shoe?.serviceLines?.find(
          (l) => l.serviceCode === asg.serviceCode && (!tpl || !l.templateId || l.templateId === tpl.id)
        );
        const linePrice = asg.serviceLinePriceRp ?? matchedLine?.posPriceRp ?? shoe?.posPriceRp ?? 0;

        let nextWage = asg.wageSnapshotRp;
        let nextWageSourceMode: WorkAssignment['wageSourceMode'] = 'POLICY';
        let nextWagePctSnapshot: number | null = null;

        if (tpl && (tpl.wageCalculationMode === 'PERCENT_OF_PRICE' || settings.wagePolicyMethod === 'PERCENTAGE_OF_PRICE')) {
          const activeStages = [...tpl.stageConfigs].filter((s) => s.active).sort((a, b) => a.orderIndex - b.orderIndex);
          const computedList = computeStageWagesForTemplateLine({
            template: tpl,
            stages: activeStages,
            linePosPriceRp: linePrice,
            settings,
          });
          const hit = computedList.find((c) => c.stageCode === asg.stageCode);
          if (hit) {
            nextWage = hit.wageRp;
            nextWageSourceMode = 'PERCENT_OF_PRICE';
            nextWagePctSnapshot = hit.wagePercentSnapshot;
          }
        } else {
          const baseStageTariff = matchedStage ? Math.max(0, matchedStage.tariffRp) : asg.wageSnapshotRp;
          const techObj = asg.technicianId ? technicians.find((t) => t.id === asg.technicianId) : undefined;
          nextWage = techObj
            ? this.computeTaskWage({ ...asg, wageSourceMode: 'POLICY', wageSnapshotRp: baseStageTariff }, techObj).amountRp
            : baseStageTariff;
        }

        if (
          nextWage !== asg.wageSnapshotRp ||
          nextWageSourceMode !== (asg.wageSourceMode ?? 'POLICY') ||
          nextWagePctSnapshot !== (asg.wagePercentSnapshot ?? null)
        ) {
          this.saveAssignment({
            ...asg,
            templateId: tpl?.id ?? asg.templateId ?? null,
            wageSnapshotRp: nextWage,
            wageSourceMode: nextWageSourceMode,
            wagePercentSnapshot: nextWagePctSnapshot,
            serviceLinePriceRp: linePrice,
            updatedAt: now,
          });
          updatedCount += 1;
        }
      });

      this.insertAuditLog(
        actor,
        'SYNC_ACTIVE_RATES',
        'WorkAssignment',
        'batch',
        `Sinkronisasi tarif upah ke ${updatedCount} tugas aktif (${opts?.reason?.trim() || (settings.wagePolicyMethod ?? 'TECHNICIAN_BASED')})`
      );
      return { updatedCount, snapshot: this.getFullSnapshot() };
    });
  }

  addOrderPhotos(
    actorId: string | undefined,
    orderId: string,
    photos: Array<{
      photoId?: string;
      dataUrl: string;
      sizeBytes: number;
      docType: OrderPhotoDocType;
      caption?: string;
      shoeId?: string | null;
      storageProvider?: OrderPhoto['storageProvider'];
      storageBucket?: string | null;
      thumbnailPath?: string | null;
      mediumPath?: string | null;
      originalPath?: string | null;
      thumbnailUrl?: string | null;
      mediumUrl?: string | null;
      originalUrl?: string | null;
      checksumSha256?: string | null;
      mimeType?: string | null;
      imageWidth?: number | null;
      imageHeight?: number | null;
      sourcePlatform?: OrderPhoto['sourcePlatform'];
      verifiedAt?: number | null;
    }>,
    snapshotMode?: SnapshotResponseMode
  ): ServerStateSnapshot {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const orderRow = this.db.prepare('SELECT order_number FROM orders WHERE id = ?').get(orderId) as
        | { order_number: string }
        | undefined;
      const txNumber = orderRow?.order_number || orderId;
      const existing = this.getKv<OrderPhoto[]>('orderPhotos', []);
      const items: OrderPhoto[] = photos.map((p, i) => {
        const photoId = (p.photoId || '').trim() || generateId('oph');
        let resolvedPhotoId = photoId;
        let refUrl = p.mediumUrl || p.originalUrl || p.dataUrl;
        let thumbnailUrl: string | null = p.thumbnailUrl ?? null;
        let mediumUrl: string | null = p.mediumUrl ?? null;
        let originalUrl: string | null = p.originalUrl ?? null;
        let thumbnailPath: string | null = p.thumbnailPath ?? null;
        let mediumPath: string | null = p.mediumPath ?? null;
        let originalPath: string | null = p.originalPath ?? null;
        let storageProvider: OrderPhoto['storageProvider'] = p.storageProvider ?? null;
        let storageBucket: string | null = p.storageBucket ?? null;
        let checksumSha256: string | null = p.checksumSha256 ?? null;
        let uploadStatus: OrderPhoto['uploadStatus'] = 'COMPLETED';

        const hasHttpsUrl = Boolean(refUrl && /^https:\/\//i.test(refUrl.trim()));
        if (hasHttpsUrl) {
          try {
            const savedMedia = this.syncMedia.saveMediaUpload({
              photoId,
              actor,
              transactionId: txNumber,
              orderId,
              shoeId: p.shoeId ?? null,
              entityKind: 'ORDER_PHOTO',
              stageType: p.docType,
              mimeType: p.mimeType ?? undefined,
              imageWidth: p.imageWidth ?? undefined,
              imageHeight: p.imageHeight ?? undefined,
              fileSize: Number(p.sizeBytes) || undefined,
              checksumSha256: p.checksumSha256 ?? undefined,
              storageProvider: p.storageProvider ?? 'FIREBASE_STORAGE',
              storageBucket: p.storageBucket ?? null,
              thumbnailPath: p.thumbnailPath ?? null,
              mediumPath: p.mediumPath ?? null,
              originalPath: p.originalPath ?? null,
              thumbnailUrl: p.thumbnailUrl ?? refUrl,
              mediumUrl: p.mediumUrl ?? refUrl,
              originalUrl: p.originalUrl ?? refUrl,
              sourcePlatform: p.sourcePlatform ?? undefined,
              verifiedAt: p.verifiedAt ?? now,
              idempotencyKey: `${orderId}:${photoId}`,
            });
            resolvedPhotoId = savedMedia.asset.photoId;
            refUrl = savedMedia.asset.mediumUrl;
            thumbnailUrl = savedMedia.asset.thumbnailUrl;
            mediumUrl = savedMedia.asset.mediumUrl;
            originalUrl = savedMedia.asset.originalUrl;
            thumbnailPath = savedMedia.asset.thumbnailPath ?? thumbnailPath;
            mediumPath = savedMedia.asset.mediumPath ?? mediumPath;
            originalPath = savedMedia.asset.originalPath ?? originalPath;
            storageProvider = savedMedia.asset.storageProvider ?? storageProvider ?? 'FIREBASE_STORAGE';
            storageBucket = savedMedia.asset.storageBucket ?? storageBucket;
            checksumSha256 = savedMedia.asset.checksumSha256;
            uploadStatus = savedMedia.asset.uploadStatus;
          } catch {
            storageProvider = storageProvider ?? 'FIREBASE_STORAGE';
          }
        } else if (p.dataUrl && p.dataUrl.startsWith('data:image/')) {
          try {
            const savedMedia = this.syncMedia.saveMediaUpload({
              photoId,
              actor,
              transactionId: txNumber,
              orderId,
              shoeId: p.shoeId ?? null,
              entityKind: 'ORDER_PHOTO',
              stageType: p.docType,
              originalDataUrl: p.dataUrl,
              idempotencyKey: `${orderId}:${photoId}`,
            });
            resolvedPhotoId = savedMedia.asset.photoId;
            refUrl = savedMedia.asset.mediumUrl;
            thumbnailUrl = savedMedia.asset.thumbnailUrl;
            mediumUrl = savedMedia.asset.mediumUrl;
            originalUrl = savedMedia.asset.originalUrl;
            checksumSha256 = savedMedia.asset.checksumSha256;
            uploadStatus = savedMedia.asset.uploadStatus;
          } catch {
            // Preserve legacy fallback
          }
        }
        return {
          id: photoId,
          photoId: resolvedPhotoId,
          orderId,
          shoeId: p.shoeId ?? null,
          docType: p.docType,
          imageDataUrl: refUrl,
          thumbnailUrl,
          mediumUrl,
          originalUrl,
          thumbnailPath,
          mediumPath,
          originalPath,
          storageProvider,
          storageBucket,
          checksumSha256,
          mimeType: p.mimeType ?? null,
          imageWidth: p.imageWidth ?? null,
          imageHeight: p.imageHeight ?? null,
          sourcePlatform: p.sourcePlatform ?? null,
          verifiedAt: p.verifiedAt ?? (hasHttpsUrl ? now : null),
          uploadStatus,
          isPrimary: i === 0,
          caption: p.caption ?? 'Dokumentasi Order',
          uploadedById: actor.id,
          uploadedByName: actor.displayName,
          fileSizeBytes: p.sizeBytes,
          version: 1,
          updatedAt: now,
          createdAt: now,
        };
      });
      this.setKv('orderPhotos', [...items, ...existing], now);
      items.forEach((item) => {
        this.syncMedia.recordSyncChange({
          entityType: 'ORDER_PHOTO',
          recordId: item.id,
          operation: 'INSERT',
          version: 1,
          updatedBy: actor.id,
          actorName: actor.displayName,
          payload: item as unknown as Record<string, unknown>,
          createdAt: now,
        });
      });
      return this.resolveSnapshotForMode(snapshotMode, { addedOrderPhotos: items });
    });
  }

  loadDemoWorkshopData(actorId: string | undefined, _forceOverwrite = false): ServerStateSnapshot {
    this.requireManager(actorId);
    throw new QueueEngineError(
      409,
      'EXISTING_DATABASE_PROTECTED',
      'Fitur simulasi data dummy telah dihapus secara permanen dari sistem produksi.'
    );
  }

  loadFullMonthSimulationData(
    actorId: string | undefined,
    _options?: boolean | { days?: number; forceOverwrite?: boolean }
  ): {
    snapshot: ServerStateSnapshot;
    summary: {
      daysSpan: number;
      ordersCount: number;
      shoesCount: number;
      completedShoesCount: number;
      activeQueueCount: number;
      earningsCount: number;
      opexCount: number;
    };
  } {
    this.requireManager(actorId);
    throw new QueueEngineError(
      409,
      'EXISTING_DATABASE_PROTECTED',
      'Fitur simulasi data dummy telah dihapus secara permanen dari sistem produksi.'
    );
  }

  clearAllOperationalData(actorId: string | undefined): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    if (actor.role !== 'OWNER') {
      throw new QueueEngineError(403, 'OWNER_ONLY', 'Hanya Owner yang dapat mereset seluruh data transaksi.');
    }
    this.createSafetyBackup('pre_clear_operational');
    return this.runTx(() => {
      this.kvCache.clear();
      this.db.exec(`
        DELETE FROM qc_inspections;
        DELETE FROM technician_earnings;
        DELETE FROM production_stage_history;
        DELETE FROM production_queue_overrides;
        DELETE FROM notifications;
        DELETE FROM production_audit_logs;
        DELETE FROM work_assignments;
        DELETE FROM shoes;
        DELETE FROM orders;
        DELETE FROM idempotency_keys;
      `);
      const now = Date.now();
      this.setKv('settings', createDefaultSystemSettings(now), now);
      this.setKv('inventoryMovements', [], now);
      this.setKv('pairInventoryUsage', [], now);
      this.setKv('paymentTransactions', [], now);
      this.setKv('holdRequests', [], now);
      this.setKv('reworkRecords', [], now);
      this.setKv('workPhotos', [], now);
      this.setKv('orderPhotos', [], now);
      this.setKv('payrolls', [], now);
      this.setKv('payrollPayments', [], now);
      this.setKv('adjustments', [], now);
      this.setKv('archiveBatches', [], now);
      this.setKv('auditLogs', [], now);
      this.setKv('operatingExpenses', [], now);
      this.setKv('otherFinancialEntries', [], now);
      this.setKv('financialSnapshots', [], now);
      this.setKv('whatsappLogs', [], now);
      this.setKv('explicit_operational_clear_at', now, now);
      this.needsCloudRestore = false;
      this.cloudRestoreMode = 'NONE';
      return this.getFullSnapshot();
    });
  }

  private backfillMissingEarningsFromApprovedStagesInternal(periodMonth?: string): void {
    const now = Date.now();
    const currentSettings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
    const levelRates = currentSettings.levelRatesRp ?? DEFAULT_TECHNICIAN_LEVEL_RATES_RP;
    let technicians = this.getKv<Technician[]>('technicians', []);
    const members = this.getKv<WorkshopMember[]>('members', []);
    let techUpdated = false;

    technicians = technicians.map((t) => {
      const linkedMember = members.find(
        (m) => m.id === t.linkedAccountId || (m.linkedTechnicianId && m.linkedTechnicianId === t.id)
      );
      const isPanca =
        /\bpanca\b/i.test(t.name) ||
        /\bpanca\b/i.test(linkedMember?.displayName ?? '') ||
        (linkedMember?.email ?? '').toLowerCase().includes('panca');
      if (isPanca && (t.baseWageRateRp === 0 || t.baseWageRateRp == null)) {
        const restoredRate = levelRates[t.level ?? 'INTERMEDIATE'] ?? 20_000;
        techUpdated = true;
        return { ...t, baseWageRateRp: restoredRate > 0 ? restoredRate : 20_000, updatedAt: now };
      }
      return t;
    });
    if (techUpdated) {
      this.setKv('technicians', technicians, now);
    }

    const resolveTech = (asg: {
      technicianId?: string | null;
      technicianName?: string | null;
      assignedToAccountId?: string | null;
    }): Technician | undefined => {
      if (asg.technicianId) {
        const byId = technicians.find((t) => t.id === asg.technicianId);
        if (byId) return byId;
      }
      if (asg.assignedToAccountId) {
        const byAcc = technicians.find((t) => t.linkedAccountId === asg.assignedToAccountId);
        if (byAcc) return byAcc;
        const member = members.find((m) => m.id === asg.assignedToAccountId);
        if (member?.linkedTechnicianId) {
          const byLinked = technicians.find((t) => t.id === member.linkedTechnicianId);
          if (byLinked) return byLinked;
        }
      }
      if (asg.technicianName) {
        const lower = asg.technicianName.trim().toLowerCase();
        return technicians.find((t) => t.name.trim().toLowerCase() === lower);
      }
      return undefined;
    };

    const approvedQcRows = this.db
      .prepare('SELECT data_json FROM qc_inspections')
      .all() as Array<{ data_json: string }>;
    const approvedQcByAsgId = new Map<string, QcInspection>();
    approvedQcRows.forEach((r) => {
      const qc = JSON.parse(r.data_json) as QcInspection;
      if (qc?.assignmentId && qc.result === 'APPROVED') {
        approvedQcByAsgId.set(qc.assignmentId, qc);
      }
    });

    const existingEarningRows = this.db
      .prepare('SELECT id, assignment_id, data_json FROM technician_earnings')
      .all() as Array<{ id: string; assignment_id: string; data_json: string }>;
    const earningByAssignmentId = new Map<string, TechnicianEarning>();
    existingEarningRows.forEach((r) => {
      const e = JSON.parse(r.data_json) as TechnicianEarning;
      earningByAssignmentId.set(r.assignment_id, e);
    });

    const insertEarningStmt = this.db.prepare(
      `INSERT OR IGNORE INTO technician_earnings (id, assignment_id, technician_id, period_month, created_at, data_json)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    const updateEarningStmt = this.db.prepare(
      'UPDATE technician_earnings SET technician_id = ?, period_month = ?, data_json = ? WHERE id = ?'
    );

    const targetPeriod = (periodMonth ?? '').trim();

    this.getAllAssignments().forEach((asg) => {
      const qcApprove = approvedQcByAsgId.get(asg.id);
      if (asg.status !== 'APPROVED' && !qcApprove) return;

      const earnedAt = asg.approvedAtMillis ?? qcApprove?.createdAt ?? asg.completedAtMillis ?? asg.updatedAt ?? asg.createdAt;
      const pm = currentPeriodMonth(earnedAt);
      if (targetPeriod && pm !== targetPeriod) return;

      const techObj = resolveTech(asg) ?? technicians[0];
      const techId = asg.technicianId ?? techObj?.id ?? 'tech_01';
      const techName = asg.technicianName ?? techObj?.name ?? 'Teknisi';
      const wageInfo = this.computeTaskWage(asg, techObj);
      const effectiveAmount = wageInfo.amountRp > 0 ? wageInfo.amountRp : 20_000;
      const existingEarning = earningByAssignmentId.get(asg.id);

      if (asg.wageSnapshotRp === 0 && effectiveAmount > 0) {
        this.saveAssignment({ ...asg, wageSnapshotRp: effectiveAmount, updatedAt: now });
      }

      if (!existingEarning) {
        const newEarning: TechnicianEarning = {
          id: generateId('earn'),
          technicianId: techId,
          technicianName: techName,
          technicianLevel: wageInfo.level,
          wageMethod: wageInfo.method,
          wageRateSnapshotRp: effectiveAmount,
          approvalStatus: 'APPROVED',
          assignmentId: asg.id,
          shoeId: asg.shoeId,
          shoeCode: asg.shoeCode,
          serviceName: asg.serviceName,
          stageName: asg.stageName,
          amountRp: effectiveAmount,
          periodMonth: pm,
          payrollId: null,
          paidStatus: 'UNPAID',
          earnedAtMillis: earnedAt,
          createdAt: earnedAt,
        };
        insertEarningStmt.run(
          newEarning.id,
          newEarning.assignmentId,
          newEarning.technicianId,
          newEarning.periodMonth,
          newEarning.createdAt,
          JSON.stringify(newEarning)
        );
      } else if (existingEarning.amountRp === 0 && effectiveAmount > 0) {
        const updatedEarning: TechnicianEarning = {
          ...existingEarning,
          technicianId: techId,
          technicianName: techName,
          wageRateSnapshotRp: effectiveAmount,
          amountRp: effectiveAmount,
        };
        updateEarningStmt.run(
          updatedEarning.technicianId,
          updatedEarning.periodMonth,
          JSON.stringify(updatedEarning),
          updatedEarning.id
        );
      }
    });
  }

  generateMonthlyPayroll(
    actorId: string | undefined,
    periodMonth: string
  ): { generatedCount: number; snapshot: ServerStateSnapshot } {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const now = Date.now();
      // Recover any missing earnings (including Panca) from approved order stages in this period
      this.backfillMissingEarningsFromApprovedStagesInternal(periodMonth);

      const earningRows = this.db
        .prepare('SELECT id, data_json FROM technician_earnings WHERE period_month = ?')
        .all(periodMonth) as Array<{ id: string; data_json: string }>;
      const monthEarnings = earningRows.map((r) => JSON.parse(r.data_json) as TechnicianEarning);
      if (monthEarnings.length === 0) {
        return { generatedCount: 0, snapshot: this.getFullSnapshot() };
      }

      const byTech = new Map<string, TechnicianEarning[]>();
      monthEarnings.forEach((e) => {
        const list = byTech.get(e.technicianId) ?? [];
        list.push(e);
        byTech.set(e.technicianId, list);
      });

      const nextPayrolls = [...this.getKv<Payroll[]>('payrolls', [])];
      const earningPayrollMap = new Map<string, string>();

      byTech.forEach((list, techId) => {
        const existingIdx = nextPayrolls.findIndex((p) => p.technicianId === techId && p.periodMonth === periodMonth);
        const gross = list.reduce((a, b) => a + b.amountRp, 0);
        const techName = list[0].technicianName;

        if (existingIdx >= 0) {
          const existing = nextPayrolls[existingIdx];
          const net = Math.max(0, gross + existing.adjustmentTotalRp);
          const outstanding = Math.max(0, net - existing.totalPaidRp);
          nextPayrolls[existingIdx] = {
            ...existing,
            stageCount: list.length,
            grossEarningsRp: gross,
            outstandingRp: outstanding,
            updatedAt: now,
          };
          list.forEach((e) => earningPayrollMap.set(e.id, existing.id));
        } else {
          const pid = generateId('pay');
          nextPayrolls.unshift({
            id: pid,
            technicianId: techId,
            technicianName: techName,
            periodMonth,
            stageCount: list.length,
            grossEarningsRp: gross,
            adjustmentTotalRp: 0,
            totalPaidRp: 0,
            outstandingRp: gross,
            status: 'DRAFT',
            approvedById: null,
            createdAt: now,
            updatedAt: now,
          });
          list.forEach((e) => earningPayrollMap.set(e.id, pid));
        }
      });

      const updateStmt = this.db.prepare('UPDATE technician_earnings SET data_json = ? WHERE id = ?');
      monthEarnings.forEach((e) => {
        const mappedPayrollId = earningPayrollMap.get(e.id);
        if (mappedPayrollId) {
          updateStmt.run(JSON.stringify({ ...e, payrollId: mappedPayrollId }), e.id);
        }
      });

      this.setKv('payrolls', nextPayrolls, now);
      this.insertAuditLog(actor, 'GENERATE_PAYROLL', 'Payroll', periodMonth, `Generate payroll periode ${periodMonth}`);
      return { generatedCount: byTech.size, snapshot: this.getFullSnapshot() };
    });
  }

  recordPayrollPayment(
    actorId: string | undefined,
    params: {
      payrollId: string;
      amountRp: number;
      method: string;
      referenceNote?: string;
      receiptImageDataUrl?: string | null;
    }
  ): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const payrolls = this.getKv<Payroll[]>('payrolls', []);
      const payroll = payrolls.find((p) => p.id === params.payrollId);
      if (!payroll) {
        throw new QueueEngineError(404, 'PAYROLL_NOT_FOUND', 'Data payroll tidak ditemukan.');
      }

      const amount = Math.max(0, Number(params.amountRp) || 0);
      if (amount <= 0) {
        throw new QueueEngineError(400, 'INVALID_AMOUNT', 'Nominal pembayaran gaji harus lebih dari Rp0.');
      }

      const pay: PayrollPayment = {
        id: generateId('ppay'),
        payrollId: payroll.id,
        technicianId: payroll.technicianId,
        technicianName: payroll.technicianName,
        periodMonth: payroll.periodMonth,
        amountRp: amount,
        method: params.method || 'Transfer Bank',
        referenceNote: params.referenceNote?.trim() || null,
        receiptImageDataUrl: params.receiptImageDataUrl ?? null,
        recordedById: actor.id,
        recordedByName: actor.displayName,
        createdAt: now,
      };

      const nextPaid = payroll.totalPaidRp + amount;
      const net = Math.max(0, payroll.grossEarningsRp + payroll.adjustmentTotalRp);
      const nextOutstanding = Math.max(0, net - nextPaid);
      const nextStatus = nextOutstanding <= 0 ? ('PAID' as const) : ('PARTIALLY_PAID' as const);

      const nextPayrolls = payrolls.map((p) =>
        p.id === payroll.id
          ? { ...p, totalPaidRp: nextPaid, outstandingRp: nextOutstanding, status: nextStatus, updatedAt: now }
          : p
      );
      const existingPayments = this.getKv<PayrollPayment[]>('payrollPayments', []);
      const nextPayments = [pay, ...existingPayments];

      this.setKv('payrolls', nextPayrolls, now);
      this.setKv('payrollPayments', nextPayments, now);

      const earningRows = this.db
        .prepare('SELECT id, data_json FROM technician_earnings WHERE technician_id = ? AND period_month = ?')
        .all(payroll.technicianId, payroll.periodMonth) as Array<{ id: string; data_json: string }>;
      const updateStmt = this.db.prepare('UPDATE technician_earnings SET data_json = ? WHERE id = ?');
      earningRows.forEach((r) => {
        const e = JSON.parse(r.data_json) as TechnicianEarning;
        updateStmt.run(
          JSON.stringify({ ...e, paidStatus: nextOutstanding <= 0 ? 'PAID' : 'PARTIALLY_PAID' }),
          r.id
        );
      });

      this.insertAuditLog(
        actor,
        'PAYROLL_PAYMENT',
        'Payroll',
        payroll.id,
        `Bayar ${payroll.technicianName} Rp${amount.toLocaleString('id-ID')} (${pay.method})`
      );
      return this.getFullSnapshot();
    });
  }

  updatePayroll(
    actorId: string | undefined,
    payrollId: string,
    patch: {
      grossEarningsRp?: number;
      adjustmentTotalRp?: number;
      stageCount?: number;
      totalPaidRp?: number;
      status?: PayrollStatus;
      reason?: string;
    }
  ): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const payrolls = this.getKv<Payroll[]>('payrolls', []);
      const existing = payrolls.find((p) => p.id === payrollId);
      if (!existing) {
        throw new QueueEngineError(404, 'PAYROLL_NOT_FOUND', 'Data payroll tidak ditemukan.');
      }

      const nextGross =
        patch.grossEarningsRp !== undefined
          ? Math.max(0, Math.round(Number(patch.grossEarningsRp) || 0))
          : existing.grossEarningsRp;
      const nextAdj =
        patch.adjustmentTotalRp !== undefined
          ? Math.round(Number(patch.adjustmentTotalRp) || 0)
          : existing.adjustmentTotalRp;
      const nextStageCount =
        patch.stageCount !== undefined
          ? Math.max(0, Math.round(Number(patch.stageCount) || 0))
          : existing.stageCount;
      const nextPaid =
        patch.totalPaidRp !== undefined
          ? Math.max(0, Math.round(Number(patch.totalPaidRp) || 0))
          : existing.totalPaidRp;

      const net = Math.max(0, nextGross + nextAdj);
      const nextOutstanding = Math.max(0, net - nextPaid);
      const nextStatus: PayrollStatus =
        patch.status ??
        (nextOutstanding <= 0 && net > 0
          ? 'PAID'
          : nextPaid > 0
            ? 'PARTIALLY_PAID'
            : existing.status === 'PAID' || existing.status === 'PARTIALLY_PAID'
              ? 'DRAFT'
              : existing.status);

      const nextPayrolls = payrolls.map((p) =>
        p.id === payrollId
          ? {
              ...p,
              grossEarningsRp: nextGross,
              adjustmentTotalRp: nextAdj,
              stageCount: nextStageCount,
              totalPaidRp: nextPaid,
              outstandingRp: nextOutstanding,
              status: nextStatus,
              approvedById:
                nextStatus === 'APPROVED' || nextStatus === 'PAID'
                  ? (p.approvedById ?? actor.id)
                  : p.approvedById,
              updatedAt: now,
            }
          : p
      );
      this.setKv('payrolls', nextPayrolls, now);

      const earningPaidStatus =
        nextStatus === 'PAID' || (nextOutstanding <= 0 && net > 0)
          ? 'PAID'
          : nextPaid > 0
            ? 'PARTIALLY_PAID'
            : 'UNPAID';
      const earningRows = this.db
        .prepare('SELECT id, data_json FROM technician_earnings WHERE technician_id = ? AND period_month = ?')
        .all(existing.technicianId, existing.periodMonth) as Array<{ id: string; data_json: string }>;
      const updateStmt = this.db.prepare('UPDATE technician_earnings SET data_json = ? WHERE id = ?');
      earningRows.forEach((r) => {
        const e = JSON.parse(r.data_json) as TechnicianEarning;
        updateStmt.run(JSON.stringify({ ...e, paidStatus: earningPaidStatus }), r.id);
      });

      this.insertAuditLog(
        actor,
        'EDIT_PAYROLL',
        'Payroll',
        payrollId,
        `Edit payroll ${existing.technicianName} (${existing.periodMonth}): Gross Rp${nextGross.toLocaleString('id-ID')}, Adj Rp${nextAdj.toLocaleString('id-ID')}, Dibayar Rp${nextPaid.toLocaleString('id-ID')}, Status ${nextStatus}${patch.reason ? ` — ${patch.reason.trim()}` : ''}`
      );
      return this.getFullSnapshot();
    });
  }

  private recalculatePayrollForPeriod(
    technicianId: string,
    periodMonth: string,
    payrollId: string | null | undefined,
    now: number
  ): void {
    const payrolls = this.getKv<Payroll[]>('payrolls', []);
    const matchingPayroll = payrolls.find(
      (p) => (payrollId && p.id === payrollId) || (p.technicianId === technicianId && p.periodMonth === periodMonth)
    );
    if (!matchingPayroll) return;

    const periodRows = this.db
      .prepare('SELECT data_json FROM technician_earnings WHERE technician_id = ? AND period_month = ?')
      .all(technicianId, periodMonth) as Array<{ data_json: string }>;
    const periodList = periodRows.map((r) => JSON.parse(r.data_json) as TechnicianEarning);
    const nextGross = periodList.reduce((sum, item) => sum + item.amountRp, 0);
    const net = Math.max(0, nextGross + matchingPayroll.adjustmentTotalRp);
    const nextOutstanding = Math.max(0, net - matchingPayroll.totalPaidRp);
    const nextStatus: PayrollStatus =
      nextOutstanding <= 0 && net > 0
        ? 'PAID'
        : matchingPayroll.totalPaidRp > 0
          ? 'PARTIALLY_PAID'
          : matchingPayroll.status === 'PAID' || matchingPayroll.status === 'PARTIALLY_PAID'
            ? 'DRAFT'
            : matchingPayroll.status;

    const nextPayrolls = payrolls.map((p) =>
      p.id === matchingPayroll.id
        ? {
            ...p,
            stageCount: periodList.length,
            grossEarningsRp: nextGross,
            outstandingRp: nextOutstanding,
            status: nextStatus,
            updatedAt: now,
          }
        : p
    );
    this.setKv('payrolls', nextPayrolls, now);
  }

  updateTechnicianEarning(
    actorId: string | undefined,
    earningId: string,
    amountRp: number,
    reason?: string
  ): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    const nextAmount = Math.max(0, Math.round(Number(amountRp) || 0));
    return this.runTx(() => {
      const now = Date.now();
      const row = this.db
        .prepare('SELECT id, data_json FROM technician_earnings WHERE id = ?')
        .get(earningId) as { id: string; data_json: string } | undefined;
      if (!row) {
        throw new QueueEngineError(404, 'EARNING_NOT_FOUND', 'Data upah tahapan tidak ditemukan.');
      }
      const earning = JSON.parse(row.data_json) as TechnicianEarning;
      const oldAmount = earning.amountRp;
      const updatedEarning: TechnicianEarning = {
        ...earning,
        amountRp: nextAmount,
        wageRateSnapshotRp: nextAmount,
      };
      this.db
        .prepare('UPDATE technician_earnings SET data_json = ? WHERE id = ?')
        .run(JSON.stringify(updatedEarning), earningId);

      // Recalculate matching payroll summary if it exists
      this.recalculatePayrollForPeriod(earning.technicianId, earning.periodMonth, earning.payrollId, now);

      this.insertAuditLog(
        actor,
        'EDIT_TECHNICIAN_EARNING',
        'TechnicianEarning',
        earningId,
        `Edit upah ${earning.technicianName} (${earning.shoeCode} · ${earning.stageName}): Rp${oldAmount.toLocaleString('id-ID')} -> Rp${nextAmount.toLocaleString('id-ID')}${reason?.trim() ? ` (${reason.trim()})` : ''}`
      );
      return this.getFullSnapshot();
    });
  }

  resetPayroll(
    actorId: string | undefined,
    payrollId: string,
    mode: 'RECALCULATE' | 'DELETE' = 'RECALCULATE'
  ): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const payrolls = this.getKv<Payroll[]>('payrolls', []);
      const target = payrolls.find((p) => p.id === payrollId);
      if (!target) {
        throw new QueueEngineError(404, 'PAYROLL_NOT_FOUND', 'Data payroll tidak ditemukan.');
      }

      const payments = this.getKv<PayrollPayment[]>('payrollPayments', []);
      const adjustments = this.getKv<FinancialAdjustment[]>('adjustments', []);
      this.setKv(
        'payrollPayments',
        payments.filter((pp) => pp.payrollId !== payrollId),
        now
      );
      this.setKv(
        'adjustments',
        adjustments.filter((adj) => adj.payrollId !== payrollId),
        now
      );

      const earningRows = this.db
        .prepare('SELECT id, data_json FROM technician_earnings WHERE technician_id = ? AND period_month = ?')
        .all(target.technicianId, target.periodMonth) as Array<{ id: string; data_json: string }>;
      const updateStmt = this.db.prepare('UPDATE technician_earnings SET data_json = ? WHERE id = ?');
      const earningsList = earningRows.map((r) => JSON.parse(r.data_json) as TechnicianEarning);

      earningsList.forEach((e) => {
        updateStmt.run(
          JSON.stringify({
            ...e,
            paidStatus: 'UNPAID',
            payrollId: mode === 'RECALCULATE' ? target.id : null,
          }),
          e.id
        );
      });

      if (mode === 'DELETE') {
        this.setKv(
          'payrolls',
          payrolls.filter((p) => p.id !== payrollId),
          now
        );
      } else {
        const gross = earningsList.reduce((sum, item) => sum + item.amountRp, 0);
        const nextPayrolls = payrolls.map((p) =>
          p.id === payrollId
            ? {
                ...p,
                stageCount: earningsList.length,
                grossEarningsRp: gross,
                adjustmentTotalRp: 0,
                totalPaidRp: 0,
                outstandingRp: gross,
                status: 'DRAFT' as const,
                approvedById: null,
                updatedAt: now,
              }
            : p
        );
        this.setKv('payrolls', nextPayrolls, now);
      }

      this.insertAuditLog(
        actor,
        mode === 'DELETE' ? 'DELETE_PAYROLL' : 'RESET_PAYROLL',
        'Payroll',
        payrollId,
        `${mode === 'DELETE' ? 'Hapus' : 'Reset'} payroll ${target.technicianName} (${target.periodMonth})`
      );
      return this.getFullSnapshot();
    });
  }

  resetPeriodPayroll(actorId: string | undefined, periodMonth: string): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    const cleanedPeriod = (periodMonth ?? '').trim();
    if (!cleanedPeriod) {
      throw new QueueEngineError(400, 'INVALID_PERIOD', 'Periode bulan payroll wajib diisi.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const payrolls = this.getKv<Payroll[]>('payrolls', []);
      const removedPayrollIds = new Set(
        payrolls.filter((p) => p.periodMonth === cleanedPeriod).map((p) => p.id)
      );
      const nextPayrolls = payrolls.filter((p) => p.periodMonth !== cleanedPeriod);

      const payments = this.getKv<PayrollPayment[]>('payrollPayments', []);
      const adjustments = this.getKv<FinancialAdjustment[]>('adjustments', []);
      this.setKv(
        'payrollPayments',
        payments.filter((pp) => pp.periodMonth !== cleanedPeriod && !removedPayrollIds.has(pp.payrollId)),
        now
      );
      this.setKv(
        'adjustments',
        adjustments.filter((adj) => adj.periodMonth !== cleanedPeriod && !removedPayrollIds.has(adj.payrollId)),
        now
      );
      this.setKv('payrolls', nextPayrolls, now);

      const earningRows = this.db
        .prepare('SELECT id, data_json FROM technician_earnings WHERE period_month = ?')
        .all(cleanedPeriod) as Array<{ id: string; data_json: string }>;
      const updateStmt = this.db.prepare('UPDATE technician_earnings SET data_json = ? WHERE id = ?');
      earningRows.forEach((r) => {
        const e = JSON.parse(r.data_json) as TechnicianEarning;
        updateStmt.run(JSON.stringify({ ...e, paidStatus: 'UNPAID', payrollId: null }), r.id);
      });

      this.insertAuditLog(
        actor,
        'RESET_PERIOD_PAYROLL',
        'Payroll',
        cleanedPeriod,
        `Reset seluruh payroll periode ${cleanedPeriod} (${removedPayrollIds.size} dokumen dibersihkan)`
      );
      return this.getFullSnapshot();
    });
  }

  executeArchiveReset(actorId: string | undefined, batchId: string): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    if (actor.role !== 'OWNER') {
      throw new QueueEngineError(403, 'OWNER_ONLY', 'Hanya Owner yang dapat mengeksekusi reset arsip.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const batches = this.getKv<ArchiveBatch[]>('archiveBatches', []);
      const targetBatch = batches.find((b) => b.id === batchId);
      if (!targetBatch) {
        throw new QueueEngineError(404, 'BATCH_NOT_FOUND', 'Batch arsip tidak ditemukan.');
      }

      const orders = (
        this.db.prepare('SELECT data_json FROM orders').all() as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as Order);
      const completedOrders = orders.filter((o) => !o.archived && o.status === 'COMPLETED');
      const completedOrderIds = new Set(completedOrders.map((o) => o.id));

      completedOrders.forEach((o) => {
        this.saveOrder({
          ...o,
          archived: true,
          status: 'ARCHIVED',
          archiveBatchId: batchId,
          updatedAt: now,
        });
      });

      this.getAllShoes().forEach((s) => {
        if (completedOrderIds.has(s.orderId) && !s.archived) {
          this.saveShoe({
            ...s,
            archived: true,
            status: 'ARCHIVED',
            archiveBatchId: batchId,
            updatedAt: now,
          });
        }
      });

      this.getAllAssignments().forEach((a) => {
        if (completedOrderIds.has(a.orderId) && !a.archived) {
          this.saveAssignment({
            ...a,
            archived: true,
            status: 'ARCHIVED',
            archiveBatchId: batchId,
            updatedAt: now,
          });
        }
      });

      const nextBatches = batches.map((b) =>
        b.id === batchId ? { ...b, status: 'RESET_EXECUTED' as const, updatedAt: now } : b
      );
      this.setKv('archiveBatches', nextBatches, now);

      const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
      this.setKv(
        'settings',
        {
          ...settings,
          lastArchivePeriod: targetBatch.periodLabel ?? settings.lastArchivePeriod,
          updatedAt: now,
        },
        now
      );

      this.insertAuditLog(
        actor,
        'EXECUTE_ARCHIVE_RESET',
        'ArchiveBatch',
        batchId,
        `Reset operasional ${completedOrderIds.size} order selesai (data keuangan tetap utuh)`
      );
      return this.getFullSnapshot();
    });
  }

  getDatabasePersistenceInfo(actorId: string | undefined): {
    engine: string;
    schemaVersion: number;
    persistentFile: boolean;
    needsCloudRestore: boolean;
    cloudRestoreMode: CloudRestoreMode;
    backupsCount: number;
    mediaBackupsCount: number;
    lastBackupAt: number | null;
    backupSettings: BackupSettings;
    photoInventory: BackupPhotoInventorySummary;
    counts: {
      orders: number;
      shoes: number;
      assignments: number;
      customers: number;
      earnings: number;
    };
  } {
    this.requireActor(actorId);
    const backupDir = this.getBackupDir();
    let backupsCount = 0;
    let mediaBackupsCount = 0;
    let lastBackupAt: number | null = null;
    if (backupDir && fs.existsSync(backupDir)) {
      const entries = fs.readdirSync(backupDir);
      const files = entries
        .filter((f) => f.endsWith('.db'))
        .map((f) => fs.statSync(path.join(backupDir, f)).mtimeMs)
        .sort((a, b) => b - a);
      backupsCount = files.length;
      mediaBackupsCount = entries.filter((f) => f.endsWith('_media')).length;
      lastBackupAt = files[0] ?? null;
    }
    const countOf = (table: string) =>
      (this.db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c;
    return {
      engine: 'SQLite WAL (Non-Destructive Additive Migration)',
      schemaVersion: this.getKv<number>('schema_version', CURRENT_APP_SCHEMA_VERSION),
      persistentFile: this.dbFilePath !== ':memory:',
      needsCloudRestore: this.needsCloudRestore,
      cloudRestoreMode: this.cloudRestoreMode,
      backupsCount,
      mediaBackupsCount,
      lastBackupAt,
      backupSettings: this.getResolvedBackupSettings(),
      photoInventory: this.getBackupPhotoInventory(),
      counts: {
        orders: countOf('orders'),
        shoes: countOf('shoes'),
        assignments: countOf('work_assignments'),
        customers: this.getKv<Customer[]>('customers', []).length,
        earnings: countOf('technician_earnings'),
      },
    };
  }

  createManualBackupCheckpoint(actorId: string | undefined): {
    backupFile: string | null;
    info: ReturnType<ProductionQueueEngine['getDatabasePersistenceInfo']>;
  } {
    const actor = this.requireActor(actorId);
    const backupFile = this.createSafetyBackup('manual_checkpoint');
    const bs = this.getResolvedBackupSettings();
    this.insertAuditLog(
      actor,
      'MANUAL_DB_BACKUP',
      'System',
      'backup',
      `${APP_ROLE_LABELS[actor.role]} (${actor.displayName}) membuat backup pengaman database (.db)${
        bs.includeAllPhotos && bs.includePhotosInCheckpoint ? ' beserta seluruh folder foto media_store' : ''
      }`
    );
    return {
      backupFile: backupFile ? path.basename(backupFile) : null,
      info: this.getDatabasePersistenceInfo(actorId),
    };
  }

  exportSystemBackupPayload(options?: {
    includePhotos?: boolean;
    photoResolutionMode?: BackupPhotoResolutionMode;
    forceAll?: boolean;
  }): {
    exportedAt: number;
    schemaVersion: number;
    snapshot: ServerStateSnapshot;
    pinRecords: Array<{ memberId: string; pinHash: string; updatedAt: number }>;
    mediaPayloads?: BackupMediaPayloadEntry[];
    backupManifest: PortableBackupManifest;
  } {
    const backupSettings = this.getResolvedBackupSettings();
    const forceAll = Boolean(options?.forceAll);
    const includePhotos = forceAll ? true : (options?.includePhotos ?? backupSettings.includeAllPhotos);
    const mode: BackupPhotoResolutionMode = forceAll
      ? 'ALL_VARIANTS'
      : (options?.photoResolutionMode ?? backupSettings.photoResolutionMode);

    const includeOrderAndWork = forceAll || (includePhotos && backupSettings.includeOrderAndWorkPhotos);
    const includeFinance = forceAll || (includePhotos && backupSettings.includeFinanceReceipts);
    const includeKasDapur = forceAll || (includePhotos && backupSettings.includeKasDapurAttachments);
    const includeHris = forceAll || (includePhotos && backupSettings.includeHrisAttendancePhotos);

    // Migrate any inline order/work base64 photos to media_store only when exporting photos cleanly
    if (includeOrderAndWork) {
      this.migrateInlineBase64PhotosToMediaStore();
    }

    const baseSnapshot = this.getFullSnapshot();
    const hrisFull = this.hrisKas.readSnapshotSlice({ fullBackup: true });

    const snapshot: ServerStateSnapshot = {
      ...baseSnapshot,
      ...hrisFull,
      orderPhotos: includeOrderAndWork ? baseSnapshot.orderPhotos : [],
      workPhotos: includeOrderAndWork ? baseSnapshot.workPhotos : [],
      payrollPayments: includeFinance
        ? baseSnapshot.payrollPayments
        : baseSnapshot.payrollPayments.map((p) => ({ ...p, receiptImageDataUrl: null })),
      operatingExpenses: includeFinance
        ? baseSnapshot.operatingExpenses
        : baseSnapshot.operatingExpenses.map((e) => ({ ...e, receiptImageDataUrl: null })),
      kasDapurAttachments: includeKasDapur ? hrisFull.kasDapurAttachments : [],
      kasDapurExpenseRequests: includeKasDapur
        ? hrisFull.kasDapurExpenseRequests
        : hrisFull.kasDapurExpenseRequests.map((r) => ({ ...r, attachmentUrl: null })),
      attendanceRecords: includeHris
        ? hrisFull.attendanceRecords
        : hrisFull.attendanceRecords.map((r) => ({ ...r, checkInPhotoDataUrl: null })),
      attendanceLeaves: includeHris
        ? hrisFull.attendanceLeaves
        : hrisFull.attendanceLeaves.map((l) => ({ ...l, attachmentUrl: null })),
      attendanceCorrections: includeHris
        ? hrisFull.attendanceCorrections
        : hrisFull.attendanceCorrections.map((c) => ({ ...c, evidenceUrl: null })),
    };

    const pinRecords = (
      this.db.prepare('SELECT member_id, pin_hash, updated_at FROM member_pins').all() as Array<{
        member_id: string;
        pin_hash: string;
        updated_at: number;
      }>
    ).map((r) => ({ memberId: r.member_id, pinHash: r.pin_hash, updatedAt: r.updated_at }));

    const photoInventory = this.getBackupPhotoInventory();
    let mediaPayloads: BackupMediaPayloadEntry[] | undefined;
    let mediaPayloadsBytes = 0;
    if (includeOrderAndWork) {
      const exportedMedia = this.syncMedia.exportMediaPayloads(mode);
      mediaPayloads = exportedMedia.entries;
      mediaPayloadsBytes = exportedMedia.totalBytes;
    }

    const backupManifest: PortableBackupManifest = {
      includePhotos,
      forceAll,
      photoResolutionMode: includePhotos ? mode : 'NONE',
      mediaPayloadsCount: mediaPayloads?.length ?? 0,
      mediaPayloadsBytes,
      photoInventory,
      categoriesIncluded: {
        orderAndWorkPhotos: includeOrderAndWork,
        financeReceipts: includeFinance,
        kasDapurAttachments: includeKasDapur,
        hrisAttendancePhotos: includeHris,
      },
      dataCounts: {
        orders: snapshot.orders.length,
        shoes: snapshot.shoes.length,
        assignments: snapshot.assignments.length,
        customers: snapshot.customers.length,
        partners: snapshot.partners.length,
        members: snapshot.members.length,
        invites: snapshot.invites.length,
        pinRecords: pinRecords.length,
        templates: snapshot.templates.length,
        catalogItems: snapshot.catalogItems.length,
        inventoryItems: snapshot.inventoryItems.length,
        operatingExpenses: snapshot.operatingExpenses.length,
        payrollPayments: snapshot.payrollPayments.length,
        kasDapurTransactions: hrisFull.kasDapurTransactions?.length ?? 0,
        attendanceRecords: hrisFull.attendanceRecords.length,
        sopDocuments: snapshot.sopDocuments?.length ?? 0,
        whatsappTemplates: snapshot.whatsappTemplates.length,
        settingsIncluded: Boolean(snapshot.settings),
      },
    };

    return {
      exportedAt: Date.now(),
      schemaVersion: CURRENT_APP_SCHEMA_VERSION,
      snapshot,
      pinRecords,
      ...(mediaPayloads ? { mediaPayloads } : {}),
      backupManifest,
    };
  }

  exportPortableBackup(
    actorId: string | undefined,
    options?: {
      includePhotos?: boolean;
      photoResolutionMode?: BackupPhotoResolutionMode;
      forceAll?: boolean;
    }
  ): {
    exportedAt: number;
    schemaVersion: number;
    snapshot: ServerStateSnapshot;
    pinRecords: Array<{ memberId: string; pinHash: string; updatedAt: number }>;
    mediaPayloads?: BackupMediaPayloadEntry[];
    backupManifest: PortableBackupManifest;
  } {
    this.requireActor(actorId);
    this.createSafetyBackup('portable_export');
    return this.exportSystemBackupPayload(options);
  }

  normalizePortablePayload(rawPayload: unknown): {
    snapshot: Partial<ServerStateSnapshot>;
    pinRecords?: Array<{ memberId: string; pinHash: string; updatedAt?: number }>;
    mediaPayloads?: BackupMediaPayloadEntry[];
    backupManifest?: PortableBackupManifest;
  } {
    return this.normalizeBackupPayload(rawPayload);
  }

  private normalizeBackupPayload(rawPayload: unknown): {
    snapshot: Partial<ServerStateSnapshot>;
    pinRecords?: Array<{ memberId: string; pinHash: string; updatedAt?: number }>;
    mediaPayloads?: BackupMediaPayloadEntry[];
    backupManifest?: PortableBackupManifest;
  } {
    let candidate: unknown = rawPayload;
    if (Array.isArray(candidate) && candidate.length > 0) {
      candidate = candidate[0];
    }
    for (let depth = 0; depth < 4 && candidate && typeof candidate === 'object'; depth++) {
      const obj = candidate as Record<string, unknown>;
      if (obj.snapshot && typeof obj.snapshot === 'object' && !Array.isArray(obj.snapshot)) {
        const snap = obj.snapshot as Partial<ServerStateSnapshot>;
        if (Array.isArray(snap.orders)) {
          const { scrubbed } = scrubDummySimulationFromSnapshot(
            snap as unknown as Record<string, unknown>
          );
          const rawMediaPayloads = Array.isArray(obj.mediaPayloads)
            ? (obj.mediaPayloads as BackupMediaPayloadEntry[])
            : Array.isArray((snap as Record<string, unknown>).mediaPayloads)
              ? ((snap as Record<string, unknown>).mediaPayloads as BackupMediaPayloadEntry[])
              : undefined;
          const rawManifest =
            obj.backupManifest && typeof obj.backupManifest === 'object'
              ? (obj.backupManifest as PortableBackupManifest)
              : undefined;
          return {
            snapshot: scrubbed as Partial<ServerStateSnapshot>,
            pinRecords: Array.isArray(obj.pinRecords)
              ? (obj.pinRecords as Array<{ memberId: string; pinHash: string; updatedAt?: number }>)
              : undefined,
            ...(rawMediaPayloads ? { mediaPayloads: rawMediaPayloads } : {}),
            ...(rawManifest ? { backupManifest: rawManifest } : {}),
          };
        }
      }
      if (Array.isArray(obj.orders)) {
        const { scrubbed } = scrubDummySimulationFromSnapshot(obj);
        const rawMediaPayloads = Array.isArray(obj.mediaPayloads)
          ? (obj.mediaPayloads as BackupMediaPayloadEntry[])
          : undefined;
        const rawManifest =
          obj.backupManifest && typeof obj.backupManifest === 'object'
            ? (obj.backupManifest as PortableBackupManifest)
            : undefined;
        return {
          snapshot: scrubbed as Partial<ServerStateSnapshot>,
          pinRecords: Array.isArray(obj.pinRecords)
            ? (obj.pinRecords as Array<{ memberId: string; pinHash: string; updatedAt?: number }>)
            : undefined,
          ...(rawMediaPayloads ? { mediaPayloads: rawMediaPayloads } : {}),
          ...(rawManifest ? { backupManifest: rawManifest } : {}),
        };
      }
      if (obj.payload_json && typeof obj.payload_json === 'object') {
        candidate = obj.payload_json;
        continue;
      }
      if (obj.backup && typeof obj.backup === 'object') {
        candidate = obj.backup;
        continue;
      }
      if (obj.data && typeof obj.data === 'object') {
        candidate = obj.data;
        continue;
      }
      break;
    }
    throw new QueueEngineError(
      400,
      'INVALID_BACKUP_FILE',
      'Format file backup JSON tidak valid: struktur snapshot/orders tidak ditemukan.'
    );
  }

  restoreSystemBackupPayload(
    payload: {
      snapshot: Partial<ServerStateSnapshot>;
      pinRecords?: Array<{ memberId: string; pinHash: string; updatedAt?: number }>;
      mediaPayloads?: BackupMediaPayloadEntry[];
      backupManifest?: PortableBackupManifest;
    },
    sourceLabel = 'Supabase Auto-Restore'
  ): ServerStateSnapshot {
    return this.restoreBackupInternal(null, payload, sourceLabel).snapshot;
  }

  hydrateProductionSliceFromCloud(
    actorId: string | undefined,
    rawPayload: unknown
  ): {
    hydrated: boolean;
    cloudRestoreMode: CloudRestoreMode;
    snapshot: ServerStateSnapshot;
  } {
    const actor = this.requireActor(actorId);
    const payload = this.normalizeBackupPayload(rawPayload);
    const s = payload.snapshot;
    if (!s || !Array.isArray(s.orders)) {
      throw new QueueEngineError(400, 'INVALID_BACKUP_FILE', 'Payload sinkronisasi produksi tidak valid.');
    }

    return this.runTx(() => {
      const existingOrderCount = (this.db.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number }).c;
      if (this.cloudRestoreMode !== 'FULL_REQUIRED' || existingOrderCount > 0) {
        return {
          hydrated: false,
          cloudRestoreMode: this.cloudRestoreMode,
          snapshot: this.getFullSnapshot(),
        };
      }

      const now = Date.now();
      const defaultSettings = createDefaultSystemSettings(now);
      if (s.settings && typeof s.settings === 'object') {
        this.setKv('settings', { ...defaultSettings, ...s.settings, updatedAt: s.settings.updatedAt ?? now }, now);
      }
      const defaultPrinter = createDefaultPrinterSettings(now);
      if (s.printerSettings && typeof s.printerSettings === 'object') {
        this.setKv('printerSettings', { ...defaultPrinter, ...s.printerSettings }, now);
      }
      const defaultTarget = createDefaultOwnerTarget(now);
      if (s.ownerTarget && typeof s.ownerTarget === 'object') {
        this.setKv('ownerTarget', { ...defaultTarget, ...s.ownerTarget }, now);
      }
      const defaultWaAgent = createDefaultWhatsAppAgentConfig(now);
      if (s.whatsappAgentConfig && typeof s.whatsappAgentConfig === 'object') {
        this.setKv('whatsappAgentConfig', { ...defaultWaAgent, ...s.whatsappAgentConfig }, now);
      }

      const techAllowedArrayKeys: Array<keyof ServerStateSnapshot> = [
        'technicians',
        'templates',
        'catalogItems',
        'inventoryItems',
        'inventoryMovements',
        'pairInventoryUsage',
        'holdRequests',
        'reworkRecords',
        'googleSyncLogs',
        'workPhotos',
        'orderPhotos',
        'archiveBatches',
        'auditLogs',
        'whatsappTemplates',
      ];
      techAllowedArrayKeys.forEach((k) => {
        const val = s[k];
        if (Array.isArray(val) && val.length > 0) {
          this.setKv(k, val, now);
        }
      });

      const seenOrderIds = new Set<string>();
      const seenOrderNumbers = new Set<string>();
      let restoredOrdersCount = 0;
      const ordersList = Array.isArray(s.orders) ? s.orders : [];
      for (let i = 0; i < ordersList.length; i++) {
        const rawOrder = ordersList[i];
        if (!rawOrder || typeof rawOrder !== 'object') continue;
        const orderId = String(rawOrder.id || generateId('ord'));
        if (seenOrderIds.has(orderId)) continue;
        let orderNumber = String(rawOrder.orderNumber || `ORD-${orderId.slice(-6)}`).trim();
        if (seenOrderNumbers.has(orderNumber)) {
          orderNumber = `${orderNumber}-DUP${i + 1}`;
        }
        seenOrderIds.add(orderId);
        seenOrderNumbers.add(orderNumber);
        this.saveOrder({
          ...rawOrder,
          id: orderId,
          orderNumber,
          createdAt: Number.isFinite(rawOrder.createdAt) ? rawOrder.createdAt : now,
          updatedAt: Number.isFinite(rawOrder.updatedAt) ? rawOrder.updatedAt : now,
          status: rawOrder.status || 'OPEN',
          archived: Boolean(rawOrder.archived),
        });
        restoredOrdersCount += 1;
      }

      const seenShoeIds = new Set<string>();
      const seenShoeCodes = new Set<string>();
      let restoredShoesCount = 0;
      const shoesList = Array.isArray(s.shoes) ? s.shoes : [];
      for (let i = 0; i < shoesList.length; i++) {
        const rawShoe = shoesList[i];
        if (!rawShoe || typeof rawShoe !== 'object') continue;
        const orderId = String(rawShoe.orderId || '');
        if (!seenOrderIds.has(orderId)) continue;
        const shoeId = String(rawShoe.id || generateId('shoe'));
        if (seenShoeIds.has(shoeId)) continue;
        let shoeCode = String(rawShoe.shoeCode || `WO-${shoeId.slice(-6)}`).trim();
        if (seenShoeCodes.has(shoeCode)) {
          shoeCode = `${shoeCode}-DUP${i + 1}`;
        }
        seenShoeIds.add(shoeId);
        seenShoeCodes.add(shoeCode);
        this.saveShoe({
          ...rawShoe,
          id: shoeId,
          orderId,
          shoeCode,
          serviceCode: rawShoe.serviceCode || 'DEEP_CLEAN',
          globalQueueSeq: Number.isFinite(rawShoe.globalQueueSeq) ? rawShoe.globalQueueSeq : i + 1,
          queueStatus: rawShoe.queueStatus || 'ACTIVE',
          archived: Boolean(rawShoe.archived),
          createdAt: Number.isFinite(rawShoe.createdAt) ? rawShoe.createdAt : now,
          updatedAt: Number.isFinite(rawShoe.updatedAt) ? rawShoe.updatedAt : now,
        });
        restoredShoesCount += 1;
      }

      const seenAssignmentIds = new Set<string>();
      const assignmentsList = Array.isArray(s.assignments) ? s.assignments : [];
      for (let i = 0; i < assignmentsList.length; i++) {
        const rawAsg = assignmentsList[i];
        if (!rawAsg || typeof rawAsg !== 'object') continue;
        const orderId = String(rawAsg.orderId || '');
        const shoeId = String(rawAsg.shoeId || '');
        if (!seenOrderIds.has(orderId) || !seenShoeIds.has(shoeId)) continue;
        const asgId = String(rawAsg.id || generateId('asg'));
        if (seenAssignmentIds.has(asgId)) continue;
        seenAssignmentIds.add(asgId);
        const serviceCode = rawAsg.serviceCode || 'DEEP_CLEAN';
        const stageCode = rawAsg.stageCode || 'STAGE_1';
        this.saveAssignment({
          ...rawAsg,
          id: asgId,
          orderId,
          shoeId,
          serviceCode,
          stageCode,
          stageQueueKey: rawAsg.stageQueueKey || `${serviceCode}:${stageCode}`,
          stageOrder: Number.isFinite(rawAsg.stageOrder) ? rawAsg.stageOrder : 1,
          queueNumber: Number.isFinite(rawAsg.queueNumber) ? rawAsg.queueNumber : i + 1,
          status: rawAsg.status || 'READY',
          archived: Boolean(rawAsg.archived),
          deadlineMillis: Number.isFinite(rawAsg.deadlineMillis) ? rawAsg.deadlineMillis : now + 3 * 86_400_000,
          createdAt: Number.isFinite(rawAsg.createdAt) ? rawAsg.createdAt : now,
          updatedAt: Number.isFinite(rawAsg.updatedAt) ? rawAsg.updatedAt : now,
        });
      }

      (Array.isArray(s.stageHistory) ? s.stageHistory : []).forEach((h) => {
        if (!h || !h.id) return;
        const entry: StageProgressHistory = {
          ...h,
          orderId: String(h.orderId || ''),
          shoeId: String(h.shoeId || ''),
          assignmentId: String(h.assignmentId || ''),
          createdAt: Number.isFinite(h.createdAt) ? h.createdAt : now,
        };
        this.db
          .prepare(
            'INSERT OR REPLACE INTO production_stage_history (id, order_id, shoe_id, assignment_id, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(entry.id, entry.orderId, entry.shoeId, entry.assignmentId, entry.createdAt, JSON.stringify(entry));
      });

      (Array.isArray(s.qcInspections) ? s.qcInspections : []).forEach((q) => {
        if (!q || !q.id) return;
        const qc: QcInspection = {
          ...q,
          assignmentId: String(q.assignmentId || ''),
          shoeId: String(q.shoeId || ''),
          createdAt: Number.isFinite(q.createdAt) ? q.createdAt : now,
        };
        this.db
          .prepare('INSERT OR REPLACE INTO qc_inspections (id, assignment_id, shoe_id, created_at, data_json) VALUES (?, ?, ?, ?, ?)')
          .run(qc.id, qc.assignmentId, qc.shoeId, qc.createdAt, JSON.stringify(qc));
      });

      const seenEarningAsgIds = new Set<string>();
      (Array.isArray(s.earnings) ? s.earnings : []).forEach((e) => {
        if (!e || !e.id || !e.assignmentId || seenEarningAsgIds.has(e.assignmentId)) return;
        seenEarningAsgIds.add(e.assignmentId);
        const earning: TechnicianEarning = {
          ...e,
          technicianId: String(e.technicianId || ''),
          periodMonth: String(e.periodMonth || currentPeriodMonth(now)),
          createdAt: Number.isFinite(e.createdAt) ? e.createdAt : now,
        };
        this.db
          .prepare(
            'INSERT OR REPLACE INTO technician_earnings (id, assignment_id, technician_id, period_month, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(earning.id, earning.assignmentId, earning.technicianId, earning.periodMonth, earning.createdAt, JSON.stringify(earning));
      });

      (Array.isArray(s.queueOverrides) ? s.queueOverrides : []).forEach((ov) => {
        if (!ov || !ov.id) return;
        const cleanOv: ProductionQueueOverride = {
          ...ov,
          workOrderId: String(ov.workOrderId || ''),
          stageId: String(ov.stageId || ''),
          oldQueueNumber: Number.isFinite(ov.oldQueueNumber) ? ov.oldQueueNumber : 1,
          newQueueNumber: Number.isFinite(ov.newQueueNumber) ? ov.newQueueNumber : 1,
          supervisorId: String(ov.supervisorId || actor.id),
          reason: String(ov.reason || 'Override'),
          createdAt: Number.isFinite(ov.createdAt) ? ov.createdAt : now,
        };
        this.db
          .prepare(
            'INSERT OR REPLACE INTO production_queue_overrides (id, work_order_id, stage_id, old_queue_number, new_queue_number, supervisor_id, reason, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(
            cleanOv.id,
            cleanOv.workOrderId,
            cleanOv.stageId,
            cleanOv.oldQueueNumber,
            cleanOv.newQueueNumber,
            cleanOv.supervisorId,
            cleanOv.reason,
            cleanOv.createdAt,
            JSON.stringify(cleanOv)
          );
      });

      (Array.isArray(s.notifications) ? s.notifications : []).forEach((n, idx) => {
        if (!n || !n.id) return;
        const cleanNotif: ProductionNotification = {
          ...n,
          userId: String(n.userId || actor.id),
          workOrderId: String(n.workOrderId || ''),
          notificationType: n.notificationType || 'QUEUE_TURN_READY',
          idempotencyKey: String(n.idempotencyKey || `${n.id}_${idx}`),
          createdAt: Number.isFinite(n.createdAt) ? n.createdAt : now,
        };
        this.db
          .prepare(
            'INSERT OR IGNORE INTO notifications (id, user_id, work_order_id, notification_type, is_read, idempotency_key, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(
            cleanNotif.id,
            cleanNotif.userId,
            cleanNotif.workOrderId,
            cleanNotif.notificationType,
            cleanNotif.isRead ? 1 : 0,
            cleanNotif.idempotencyKey,
            cleanNotif.createdAt,
            JSON.stringify(cleanNotif)
          );
      });

      (Array.isArray(s.productionAuditLogs) ? s.productionAuditLogs : []).forEach((pal) => {
        if (!pal || !pal.id) return;
        const cleanPal: ProductionAuditLog = {
          ...pal,
          actorId: String(pal.actorId || 'system'),
          action: String(pal.action || 'LOG'),
          entityId: String(pal.entityId || 'system'),
          createdAt: Number.isFinite(pal.createdAt) ? pal.createdAt : now,
        };
        this.db
          .prepare('INSERT OR REPLACE INTO production_audit_logs (id, actor_id, action, entity_id, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)')
          .run(cleanPal.id, cleanPal.actorId, cleanPal.action, cleanPal.entityId, cleanPal.createdAt, JSON.stringify(cleanPal));
      });

      if (restoredOrdersCount > 0) {
        this.setKv('explicit_operational_clear_at', 0, now);
      }
      this.cloudRestoreMode = 'PARTIAL_TECH';
      this.insertAuditLog(
        actor,
        'CLOUD_TECH_HYDRATE',
        'System',
        'cloud',
        `${actor.displayName} memuat antrean produksi dari Cloud Firestore (${restoredOrdersCount} order, ${restoredShoesCount} sepatu)`
      );

      return {
        hydrated: true,
        cloudRestoreMode: this.cloudRestoreMode,
        snapshot: this.getFullSnapshot(),
      };
    });
  }

  restorePortableBackup(
    actorId: string | undefined,
    payload: unknown
  ): ServerStateSnapshot {
    return this.restorePortableBackupWithSession(actorId, payload).snapshot;
  }

  restorePortableBackupWithSession(
    actorId: string | undefined,
    payload: unknown
  ): {
    snapshot: ServerStateSnapshot;
    sessionMember: WorkshopMember;
  } {
    const actor = this.requireActor(actorId);
    return this.restoreBackupInternal(
      actor,
      payload,
      actor.role === 'OWNER'
        ? 'Owner memulihkan database dari backup'
        : `${APP_ROLE_LABELS[actor.role]} (${actor.displayName}) menyinkronkan & memulihkan database`
    );
  }

  private restoreBackupInternal(
    actor: WorkshopMember | null,
    rawPayload: unknown,
    auditPrefix: string
  ): {
    snapshot: ServerStateSnapshot;
    sessionMember: WorkshopMember;
  } {
    const payload = this.normalizeBackupPayload(rawPayload);
    const s = payload.snapshot;
    if (!s || !Array.isArray(s.orders)) {
      throw new QueueEngineError(400, 'INVALID_BACKUP_FILE', 'Format file backup database tidak valid.');
    }

    try {
      this.createSafetyBackup('pre_restore');
    } catch {
      // Best-effort safety checkpoint; do not block restore if checkpoint directory is restricted
    }

    const mergeWithPartialTech = this.cloudRestoreMode === 'PARTIAL_TECH';

    const result = this.runTx(() => {
      const now = Date.now();
      const localOrdersMap = new Map<string, Order>();
      const localShoesMap = new Map<string, Shoe>();
      const localAsgsMap = new Map<string, WorkAssignment>();
      let localWorkPhotos: WorkPhoto[] = [];
      let localOrderPhotos: OrderPhoto[] = [];
      let localStageHistory: StageProgressHistory[] = [];
      let localQcInspections: QcInspection[] = [];
      let localEarnings: TechnicianEarning[] = [];
      let localHoldRequests: HoldRequest[] = [];
      let localNotifications: ProductionNotification[] = [];
      let localProdAuditLogs: ProductionAuditLog[] = [];
      let localAuditLogs: AuditLog[] = [];

      if (mergeWithPartialTech) {
        (this.db.prepare('SELECT data_json FROM orders').all() as Array<{ data_json: string }>).forEach((r) => {
          const o = JSON.parse(r.data_json) as Order;
          localOrdersMap.set(o.id, o);
        });
        this.getAllShoes().forEach((sh) => localShoesMap.set(sh.id, sh));
        this.getAllAssignments().forEach((asg) => localAsgsMap.set(asg.id, asg));
        localWorkPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
        localOrderPhotos = this.getKv<OrderPhoto[]>('orderPhotos', []);
        localHoldRequests = this.getKv<HoldRequest[]>('holdRequests', []);
        localAuditLogs = this.getKv<AuditLog[]>('auditLogs', []);
        localStageHistory = (
          this.db.prepare('SELECT data_json FROM production_stage_history').all() as Array<{ data_json: string }>
        ).map((r) => JSON.parse(r.data_json) as StageProgressHistory);
        localQcInspections = (
          this.db.prepare('SELECT data_json FROM qc_inspections').all() as Array<{ data_json: string }>
        ).map((r) => JSON.parse(r.data_json) as QcInspection);
        localEarnings = (
          this.db.prepare('SELECT data_json FROM technician_earnings').all() as Array<{ data_json: string }>
        ).map((r) => JSON.parse(r.data_json) as TechnicianEarning);
        localNotifications = (
          this.db.prepare('SELECT data_json FROM notifications').all() as Array<{ data_json: string }>
        ).map((r) => JSON.parse(r.data_json) as ProductionNotification);
        localProdAuditLogs = (
          this.db.prepare('SELECT data_json FROM production_audit_logs').all() as Array<{ data_json: string }>
        ).map((r) => JSON.parse(r.data_json) as ProductionAuditLog);
      }

      const preExistingMembers = this.getKv<WorkshopMember[]>('members', createDefaultWorkshopMembers(now));
      const preExistingInvites = this.getKv<WorkshopInvite[]>('invites', []);
      const preservableFinancialKeys: Array<keyof ServerStateSnapshot> = [
        'operatingExpenses',
        'otherFinancialEntries',
        'financialSnapshots',
        'cashAccounts',
        'cashTransactions',
        'financialBudgets',
        'budgetRevisions',
        'materialConsumptionRecords',
        'payrolls',
        'payrollPayments',
        'adjustments',
        'paymentTransactions',
        'pairInventoryUsage',
        'inventoryMovements',
      ];
      const preExistingFinancialMap = new Map<keyof ServerStateSnapshot, unknown[]>();
      for (const fk of preservableFinancialKeys) {
        const curArr = this.getKv<unknown[]>(fk, []);
        if (Array.isArray(curArr) && curArr.length > 0) {
          preExistingFinancialMap.set(fk, curArr);
        }
      }
      const isDataOnlyRestore = payload.backupManifest?.includePhotos === false;
      const preExistingOrderPhotos = isDataOnlyRestore ? this.getKv<OrderPhoto[]>('orderPhotos', []) : [];
      const preExistingWorkPhotos = isDataOnlyRestore ? this.getKv<WorkPhoto[]>('workPhotos', []) : [];
      const preExistingHris = isDataOnlyRestore ? this.hrisKas.readSnapshotSlice({ fullBackup: true }) : null;
      const prePayrollReceiptById = new Map<string, string>();
      const preOpexReceiptById = new Map<string, string>();
      if (isDataOnlyRestore) {
        (preExistingFinancialMap.get('payrollPayments') as Array<{ id?: string; receiptImageDataUrl?: string | null }> | undefined)?.forEach((p) => {
          if (p?.id && p.receiptImageDataUrl) prePayrollReceiptById.set(p.id, p.receiptImageDataUrl);
        });
        (preExistingFinancialMap.get('operatingExpenses') as Array<{ id?: string; receiptImageDataUrl?: string | null }> | undefined)?.forEach((e) => {
          if (e?.id && e.receiptImageDataUrl) preOpexReceiptById.set(e.id, e.receiptImageDataUrl);
        });
      }
      this.kvCache.clear();
      this.storageEpoch = generateId('ssot_epoch');
      this.db.exec(`
        DELETE FROM qc_inspections;
        DELETE FROM technician_earnings;
        DELETE FROM production_stage_history;
        DELETE FROM production_queue_overrides;
        DELETE FROM notifications;
        DELETE FROM production_audit_logs;
        DELETE FROM work_assignments;
        DELETE FROM shoes;
        DELETE FROM orders;
        DELETE FROM idempotency_keys;
      `);

      const defaultSettings = createDefaultSystemSettings(now);
      if (s.settings && typeof s.settings === 'object') {
        this.setKv('settings', { ...defaultSettings, ...s.settings, updatedAt: s.settings.updatedAt ?? now }, now);
      } else {
        this.setKv('settings', defaultSettings, now);
      }

      const defaultPrinter = createDefaultPrinterSettings(now);
      if (s.printerSettings && typeof s.printerSettings === 'object') {
        this.setKv('printerSettings', { ...defaultPrinter, ...s.printerSettings }, now);
      }

      const defaultTarget = createDefaultOwnerTarget(now);
      if (s.ownerTarget && typeof s.ownerTarget === 'object') {
        this.setKv('ownerTarget', { ...defaultTarget, ...s.ownerTarget }, now);
      }
      const defaultWaAgent = createDefaultWhatsAppAgentConfig(now);
      if (s.whatsappAgentConfig && typeof s.whatsappAgentConfig === 'object') {
        this.setKv('whatsappAgentConfig', { ...defaultWaAgent, ...s.whatsappAgentConfig }, now);
      }

      const arrayKvKeys: Array<keyof ServerStateSnapshot> = [
        'invites',
        'technicians',
        'templates',
        'catalogItems',
        'inventoryItems',
        'inventoryMovements',
        'customers',
        'partners',
        'pairInventoryUsage',
        'paymentTransactions',
        'holdRequests',
        'reworkRecords',
        'googleSyncLogs',
        'workPhotos',
        'orderPhotos',
        'payrolls',
        'payrollPayments',
        'adjustments',
        'archiveBatches',
        'auditLogs',
        'operatingExpenses',
        'otherFinancialEntries',
        'financialSnapshots',
        'whatsappTemplates',
        'whatsappLogs',
        'cashAccounts',
        'cashTransactions',
        'financialBudgets',
        'budgetRevisions',
        'serviceMaterialRecipes',
        'materialConsumptionRecords',
        'sopTemplates',
        'sopExecutionRecords',
        'deliveryJobs',
        'customerMemberships',
        'loyaltyTransactions',
        'customerFeedback',
        'referralRecords',
        'anomalyAlerts',
        'aiAssessments',
        'outboxEvents',
        'marketingResearchJobs',
        'marketingResearchSources',
        'marketingReports',
        'marketingInsights',
        'marketingRecommendations',
        'marketingCampaigns',
        'marketingExperiments',
        'marketingAgentLogs',
        'marketingEconomicAnalyses',
        'sopDocuments',
      ];
      arrayKvKeys.forEach((k) => {
        const val = s[k];
        if (Array.isArray(val)) {
          this.setKv(k, val, now);
        }
      });
      // Protect Owner-only & financial/cost tables if incoming snapshot omitted them (e.g. non-Owner partial Firestore backup)
      for (const [fk, preservedRows] of preExistingFinancialMap.entries()) {
        if (!Array.isArray(s[fk]) && preservedRows.length > 0) {
          this.setKv(fk, preservedRows, now);
        }
      }
      if (isDataOnlyRestore) {
        if ((!Array.isArray(s.orderPhotos) || s.orderPhotos.length === 0) && preExistingOrderPhotos.length > 0) {
          this.setKv('orderPhotos', preExistingOrderPhotos, now);
        }
        if ((!Array.isArray(s.workPhotos) || s.workPhotos.length === 0) && preExistingWorkPhotos.length > 0) {
          this.setKv('workPhotos', preExistingWorkPhotos, now);
        }
        if (prePayrollReceiptById.size > 0) {
          const curPay = this.getKv<Array<Record<string, unknown>>>('payrollPayments', []);
          this.setKv(
            'payrollPayments',
            curPay.map((p) => {
              const id = String(p.id ?? '');
              if (!p.receiptImageDataUrl && prePayrollReceiptById.has(id)) {
                return { ...p, receiptImageDataUrl: prePayrollReceiptById.get(id)! };
              }
              return p;
            }),
            now
          );
        }
        if (preOpexReceiptById.size > 0) {
          const curOpex = this.getKv<Array<Record<string, unknown>>>('operatingExpenses', []);
          this.setKv(
            'operatingExpenses',
            curOpex.map((e) => {
              const id = String(e.id ?? '');
              if (!e.receiptImageDataUrl && preOpexReceiptById.has(id)) {
                return { ...e, receiptImageDataUrl: preOpexReceiptById.get(id)! };
              }
              return e;
            }),
            now
          );
        }
      }
      if (s.techScoreWeights && typeof s.techScoreWeights === 'object') {
        this.setKv('techScoreWeights', { ...this.defaultTechScoreWeights(now), ...s.techScoreWeights }, now);
      }
      if (s.capacityConfig && typeof s.capacityConfig === 'object') {
        this.setKv('capacityConfig', { ...this.defaultCapacityConfig(now), ...s.capacityConfig }, now);
      }
      if (s.loyaltyConfig && typeof s.loyaltyConfig === 'object') {
        this.setKv('loyaltyConfig', { ...this.defaultLoyaltyConfig(now), ...s.loyaltyConfig }, now);
      }
      if (s.marketingAgentSettings && typeof s.marketingAgentSettings === 'object') {
        this.setKv('marketingAgentSettings', { ...this.defaultMarketingAgentSettings(now), ...s.marketingAgentSettings }, now);
      }

      if (mergeWithPartialTech) {
        const mergeUniqueById = <T extends { id: string }>(incoming: T[], localRows: T[]): T[] => {
          if (localRows.length === 0) return incoming;
          const ids = new Set(incoming.map((r) => r.id));
          const extra = localRows.filter((r) => r?.id && !ids.has(r.id));
          return extra.length > 0 ? [...extra, ...incoming] : incoming;
        };
        this.setKv('workPhotos', mergeUniqueById(this.getKv<WorkPhoto[]>('workPhotos', []), localWorkPhotos), now);
        this.setKv('orderPhotos', mergeUniqueById(this.getKv<OrderPhoto[]>('orderPhotos', []), localOrderPhotos), now);
        this.setKv('holdRequests', mergeUniqueById(this.getKv<HoldRequest[]>('holdRequests', []), localHoldRequests), now);
        this.setKv('auditLogs', mergeUniqueById(this.getKv<AuditLog[]>('auditLogs', []), localAuditLogs).slice(0, 500), now);
      }

      // Preserve/restore members cleanly: NEVER let factory placeholder emails overwrite real custom user emails
      let nextMembers: WorkshopMember[] =
        Array.isArray(s.members) && s.members.length > 0
          ? mergePreservingCustomMemberEmails([...s.members], preExistingMembers)
          : [...preExistingMembers];

      // Preserve existing invites if incoming backup omitted invites while containing only default placeholder members
      const restoredInvites = this.getKv<WorkshopInvite[]>('invites', []);
      if (
        restoredInvites.length === 0 &&
        preExistingInvites.length > 0 &&
        !hasCustomizedMemberDirectory(s.members)
      ) {
        this.setKv('invites', preExistingInvites, now);
      }

      let sessionMember: WorkshopMember =
        actor ?? nextMembers.find((m) => m.role === 'OWNER' && m.active) ?? createDefaultWorkshopMembers(now)[0];

      if (actor) {
        const actorEmail = (actor.email ?? '').trim().toLowerCase();
        const byId = nextMembers.find((m) => m.id === actor.id && m.active);
        const byEmail = actorEmail
          ? nextMembers.find((m) => (m.email ?? '').trim().toLowerCase() === actorEmail && m.active)
          : undefined;
        const anyActiveOwner = nextMembers.find((m) => m.role === 'OWNER' && m.active);

        if (byId) {
          sessionMember = byId;
        } else if (byEmail) {
          sessionMember = byEmail;
        } else if (actor.role === 'OWNER' && anyActiveOwner) {
          sessionMember = anyActiveOwner;
        } else {
          // Keep current actor active so access is not locked out (Owner or Admin cold recovery)
          const preservedActor: WorkshopMember = { ...actor, active: true, updatedAt: now };
          nextMembers = [preservedActor, ...nextMembers.filter((m) => m.id !== preservedActor.id)];
          sessionMember = preservedActor;
        }
      }
      this.setKv('members', nextMembers, now);

      // Sanitize & deduplicate orders before insertion
      const seenOrderIds = new Set<string>();
      const seenOrderNumbers = new Set<string>();
      let restoredOrdersCount = 0;
      const ordersList = Array.isArray(s.orders) ? s.orders : [];
      for (let i = 0; i < ordersList.length; i++) {
        const rawOrder = ordersList[i];
        if (!rawOrder || typeof rawOrder !== 'object') continue;
        const orderId = String(rawOrder.id || generateId('ord'));
        if (seenOrderIds.has(orderId)) continue;
        let orderNumber = String(rawOrder.orderNumber || `ORD-${orderId.slice(-6)}`).trim();
        if (seenOrderNumbers.has(orderNumber)) {
          orderNumber = `${orderNumber}-DUP${i + 1}`;
        }
        seenOrderIds.add(orderId);
        seenOrderNumbers.add(orderNumber);
        const incomingOrder: Order = {
          ...rawOrder,
          id: orderId,
          orderNumber,
          createdAt: Number.isFinite(rawOrder.createdAt) ? rawOrder.createdAt : now,
          updatedAt: Number.isFinite(rawOrder.updatedAt) ? rawOrder.updatedAt : now,
          status: rawOrder.status || 'OPEN',
          archived: Boolean(rawOrder.archived),
        };
        const localNewer = mergeWithPartialTech ? localOrdersMap.get(orderId) : undefined;
        const chosenOrder =
          localNewer && (localNewer.updatedAt ?? 0) > (incomingOrder.updatedAt ?? 0)
            ? localNewer
            : incomingOrder;
        this.saveOrder(chosenOrder);
        restoredOrdersCount += 1;
      }

      // Sanitize & deduplicate shoes; skip orphaned shoes without valid orderId so FK stays intact
      const seenShoeIds = new Set<string>();
      const seenShoeCodes = new Set<string>();
      let restoredShoesCount = 0;
      const shoesList = Array.isArray(s.shoes) ? s.shoes : [];
      for (let i = 0; i < shoesList.length; i++) {
        const rawShoe = shoesList[i];
        if (!rawShoe || typeof rawShoe !== 'object') continue;
        const orderId = String(rawShoe.orderId || '');
        if (!seenOrderIds.has(orderId)) continue;
        const shoeId = String(rawShoe.id || generateId('shoe'));
        if (seenShoeIds.has(shoeId)) continue;
        let shoeCode = String(rawShoe.shoeCode || `WO-${shoeId.slice(-6)}`).trim();
        if (seenShoeCodes.has(shoeCode)) {
          shoeCode = `${shoeCode}-DUP${i + 1}`;
        }
        seenShoeIds.add(shoeId);
        seenShoeCodes.add(shoeCode);
        const incomingShoe: Shoe = {
          ...rawShoe,
          id: shoeId,
          orderId,
          shoeCode,
          serviceCode: rawShoe.serviceCode || 'DEEP_CLEAN',
          globalQueueSeq: Number.isFinite(rawShoe.globalQueueSeq) ? rawShoe.globalQueueSeq : i + 1,
          queueStatus: rawShoe.queueStatus || 'ACTIVE',
          archived: Boolean(rawShoe.archived),
          createdAt: Number.isFinite(rawShoe.createdAt) ? rawShoe.createdAt : now,
          updatedAt: Number.isFinite(rawShoe.updatedAt) ? rawShoe.updatedAt : now,
        };
        const localNewer = mergeWithPartialTech ? localShoesMap.get(shoeId) : undefined;
        const chosenShoe =
          localNewer && (localNewer.updatedAt ?? 0) > (incomingShoe.updatedAt ?? 0)
            ? localNewer
            : incomingShoe;
        this.saveShoe(chosenShoe);
        restoredShoesCount += 1;
      }

      // Sanitize assignments; skip orphaned assignments referencing non-existent order/shoe
      const seenAssignmentIds = new Set<string>();
      const assignmentsList = Array.isArray(s.assignments) ? s.assignments : [];
      for (let i = 0; i < assignmentsList.length; i++) {
        const rawAsg = assignmentsList[i];
        if (!rawAsg || typeof rawAsg !== 'object') continue;
        const orderId = String(rawAsg.orderId || '');
        const shoeId = String(rawAsg.shoeId || '');
        if (!seenOrderIds.has(orderId) || !seenShoeIds.has(shoeId)) continue;
        const asgId = String(rawAsg.id || generateId('asg'));
        if (seenAssignmentIds.has(asgId)) continue;
        seenAssignmentIds.add(asgId);
        const serviceCode = rawAsg.serviceCode || 'DEEP_CLEAN';
        const stageCode = rawAsg.stageCode || 'STAGE_1';
        const incomingAsg: WorkAssignment = {
          ...rawAsg,
          id: asgId,
          orderId,
          shoeId,
          serviceCode,
          stageCode,
          stageQueueKey: rawAsg.stageQueueKey || `${serviceCode}:${stageCode}`,
          stageOrder: Number.isFinite(rawAsg.stageOrder) ? rawAsg.stageOrder : 1,
          queueNumber: Number.isFinite(rawAsg.queueNumber) ? rawAsg.queueNumber : i + 1,
          status: rawAsg.status || 'AVAILABLE',
          archived: Boolean(rawAsg.archived),
          deadlineMillis: Number.isFinite(rawAsg.deadlineMillis) ? rawAsg.deadlineMillis : now + 3 * 86_400_000,
          createdAt: Number.isFinite(rawAsg.createdAt) ? rawAsg.createdAt : now,
          updatedAt: Number.isFinite(rawAsg.updatedAt) ? rawAsg.updatedAt : now,
        };
        const localNewer = mergeWithPartialTech ? localAsgsMap.get(asgId) : undefined;
        const chosenAsg =
          localNewer && (localNewer.updatedAt ?? 0) > (incomingAsg.updatedAt ?? 0)
            ? localNewer
            : incomingAsg;
        this.saveAssignment(chosenAsg);
      }

      const combinedStageHistory = mergeWithPartialTech
        ? [...(Array.isArray(s.stageHistory) ? s.stageHistory : []), ...localStageHistory]
        : Array.isArray(s.stageHistory)
          ? s.stageHistory
          : [];
      combinedStageHistory.forEach((h) => {
        if (!h || !h.id) return;
        const entry: StageProgressHistory = {
          ...h,
          orderId: String(h.orderId || ''),
          shoeId: String(h.shoeId || ''),
          assignmentId: String(h.assignmentId || ''),
          createdAt: Number.isFinite(h.createdAt) ? h.createdAt : now,
        };
        this.db
          .prepare(
            `INSERT OR IGNORE INTO production_stage_history (id, order_id, shoe_id, assignment_id, created_at, data_json)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(entry.id, entry.orderId, entry.shoeId, entry.assignmentId, entry.createdAt, JSON.stringify(entry));
      });

      const combinedQc = mergeWithPartialTech
        ? [...(Array.isArray(s.qcInspections) ? s.qcInspections : []), ...localQcInspections]
        : Array.isArray(s.qcInspections)
          ? s.qcInspections
          : [];
      combinedQc.forEach((q) => {
        if (!q || !q.id) return;
        const qc: QcInspection = {
          ...q,
          assignmentId: String(q.assignmentId || ''),
          shoeId: String(q.shoeId || ''),
          createdAt: Number.isFinite(q.createdAt) ? q.createdAt : now,
        };
        this.db
          .prepare('INSERT OR IGNORE INTO qc_inspections (id, assignment_id, shoe_id, created_at, data_json) VALUES (?, ?, ?, ?, ?)')
          .run(qc.id, qc.assignmentId, qc.shoeId, qc.createdAt, JSON.stringify(qc));
      });

      const seenEarningAssignmentIds = new Set<string>();
      const combinedEarnings = mergeWithPartialTech
        ? [...(Array.isArray(s.earnings) ? s.earnings : []), ...localEarnings]
        : Array.isArray(s.earnings)
          ? s.earnings
          : [];
      combinedEarnings.forEach((e) => {
        if (!e || !e.id || !e.assignmentId) return;
        if (seenEarningAssignmentIds.has(e.assignmentId)) return;
        seenEarningAssignmentIds.add(e.assignmentId);
        const earning: TechnicianEarning = {
          ...e,
          technicianId: String(e.technicianId || ''),
          periodMonth: String(e.periodMonth || currentPeriodMonth(now)),
          createdAt: Number.isFinite(e.createdAt) ? e.createdAt : now,
        };
        this.db
          .prepare(
            'INSERT OR REPLACE INTO technician_earnings (id, assignment_id, technician_id, period_month, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(earning.id, earning.assignmentId, earning.technicianId, earning.periodMonth, earning.createdAt, JSON.stringify(earning));
      });

      (Array.isArray(s.queueOverrides) ? s.queueOverrides : []).forEach((ov) => {
        if (!ov || !ov.id) return;
        const cleanOv: ProductionQueueOverride = {
          ...ov,
          workOrderId: String(ov.workOrderId || ''),
          stageId: String(ov.stageId || ''),
          oldQueueNumber: Number.isFinite(ov.oldQueueNumber) ? ov.oldQueueNumber : 1,
          newQueueNumber: Number.isFinite(ov.newQueueNumber) ? ov.newQueueNumber : 1,
          supervisorId: String(ov.supervisorId || actor?.id || 'system'),
          reason: String(ov.reason || 'Override'),
          createdAt: Number.isFinite(ov.createdAt) ? ov.createdAt : now,
        };
        this.db
          .prepare(
            'INSERT OR REPLACE INTO production_queue_overrides (id, work_order_id, stage_id, old_queue_number, new_queue_number, supervisor_id, reason, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(
            cleanOv.id,
            cleanOv.workOrderId,
            cleanOv.stageId,
            cleanOv.oldQueueNumber,
            cleanOv.newQueueNumber,
            cleanOv.supervisorId,
            cleanOv.reason,
            cleanOv.createdAt,
            JSON.stringify(cleanOv)
          );
      });

      const combinedNotifs = mergeWithPartialTech
        ? [...(Array.isArray(s.notifications) ? s.notifications : []), ...localNotifications]
        : Array.isArray(s.notifications)
          ? s.notifications
          : [];
      combinedNotifs.forEach((n, idx) => {
        if (!n || !n.id) return;
        const cleanNotif: ProductionNotification = {
          ...n,
          userId: String(n.userId || sessionMember.id),
          workOrderId: String(n.workOrderId || ''),
          notificationType: n.notificationType || 'QUEUE_TURN_READY',
          idempotencyKey: String(n.idempotencyKey || `${n.id}_${idx}`),
          createdAt: Number.isFinite(n.createdAt) ? n.createdAt : now,
        };
        this.db
          .prepare(
            'INSERT OR IGNORE INTO notifications (id, user_id, work_order_id, notification_type, is_read, idempotency_key, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(
            cleanNotif.id,
            cleanNotif.userId,
            cleanNotif.workOrderId,
            cleanNotif.notificationType,
            cleanNotif.isRead ? 1 : 0,
            cleanNotif.idempotencyKey,
            cleanNotif.createdAt,
            JSON.stringify(cleanNotif)
          );
      });

      const combinedProdAudits = mergeWithPartialTech
        ? [...(Array.isArray(s.productionAuditLogs) ? s.productionAuditLogs : []), ...localProdAuditLogs]
        : Array.isArray(s.productionAuditLogs)
          ? s.productionAuditLogs
          : [];
      combinedProdAudits.forEach((pal) => {
        if (!pal || !pal.id) return;
        const cleanPal: ProductionAuditLog = {
          ...pal,
          actorId: String(pal.actorId || 'system'),
          action: String(pal.action || 'LOG'),
          entityId: String(pal.entityId || 'system'),
          createdAt: Number.isFinite(pal.createdAt) ? pal.createdAt : now,
        };
        this.db
          .prepare('INSERT OR IGNORE INTO production_audit_logs (id, actor_id, action, entity_id, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)')
          .run(cleanPal.id, cleanPal.actorId, cleanPal.action, cleanPal.entityId, cleanPal.createdAt, JSON.stringify(cleanPal));
      });

      if (Array.isArray(payload.pinRecords) && payload.pinRecords.length > 0) {
        payload.pinRecords.forEach((pr) => {
          if (pr && pr.memberId && pr.pinHash && pr.pinHash.includes(':')) {
            this.db
              .prepare(
                `INSERT INTO member_pins (member_id, pin_hash, updated_at)
                 VALUES (?, ?, ?)
                 ON CONFLICT(member_id) DO UPDATE SET pin_hash = excluded.pin_hash, updated_at = excluded.updated_at`
              )
              .run(pr.memberId, pr.pinHash, pr.updatedAt ?? now);
          }
        });
      }

      this.migrateLegacyPinsAndBootstrap();

      // Backfill any missing technician earnings (including Panca) from approved order stages after backup/partial restore
      this.backfillMissingEarningsFromApprovedStagesInternal();

      // Restore or preserve HRIS & Kas Dapur records atomically (preserve attachments/selfies on data-only restores)
      if (isDataOnlyRestore && preExistingHris) {
        const preKasAtts = preExistingHris.kasDapurAttachments || [];
        const preReqUrl = new Map<string, string>();
        (preExistingHris.kasDapurExpenseRequests || []).forEach((r) => {
          if (r.id && r.attachmentUrl) preReqUrl.set(r.id, r.attachmentUrl);
        });
        const preSelfie = new Map<string, string>();
        (preExistingHris.attendanceRecords || []).forEach((r) => {
          if (r.id && r.checkInPhotoDataUrl) preSelfie.set(r.id, r.checkInPhotoDataUrl);
        });
        const preLeaveUrl = new Map<string, string>();
        (preExistingHris.attendanceLeaves || []).forEach((l) => {
          if (l.id && l.attachmentUrl) preLeaveUrl.set(l.id, l.attachmentUrl);
        });
        const preCorrUrl = new Map<string, string>();
        (preExistingHris.attendanceCorrections || []).forEach((c) => {
          if (c.id && c.evidenceUrl) preCorrUrl.set(c.id, c.evidenceUrl);
        });
        const mergedHrisSlice = {
          ...s,
          kasDapurAttachments:
            Array.isArray(s.kasDapurAttachments) && s.kasDapurAttachments.length > 0
              ? s.kasDapurAttachments
              : preKasAtts,
          kasDapurExpenseRequests: Array.isArray(s.kasDapurExpenseRequests)
            ? s.kasDapurExpenseRequests.map((r) =>
                !r.attachmentUrl && preReqUrl.has(r.id) ? { ...r, attachmentUrl: preReqUrl.get(r.id)! } : r
              )
            : s.kasDapurExpenseRequests,
          attendanceRecords: Array.isArray(s.attendanceRecords)
            ? s.attendanceRecords.map((r) =>
                !r.checkInPhotoDataUrl && preSelfie.has(r.id)
                  ? { ...r, checkInPhotoDataUrl: preSelfie.get(r.id)! }
                  : r
              )
            : s.attendanceRecords,
          attendanceLeaves: Array.isArray(s.attendanceLeaves)
            ? s.attendanceLeaves.map((l) =>
                !l.attachmentUrl && preLeaveUrl.has(l.id) ? { ...l, attachmentUrl: preLeaveUrl.get(l.id)! } : l
              )
            : s.attendanceLeaves,
          attendanceCorrections: Array.isArray(s.attendanceCorrections)
            ? s.attendanceCorrections.map((c) =>
                !c.evidenceUrl && preCorrUrl.has(c.id) ? { ...c, evidenceUrl: preCorrUrl.get(c.id)! } : c
              )
            : s.attendanceCorrections,
        };
        this.hrisKas.restoreSnapshotSlice(mergedHrisSlice, now);
      } else {
        this.hrisKas.restoreSnapshotSlice(s, now);
      }

      // Restore full media_store binaries + media_assets table if provided in backup payload
      // Guard: never wipe existing media_assets if incoming backup was explicitly data-only (includePhotos: false)
      if (
        Array.isArray(payload.mediaPayloads) &&
        (payload.mediaPayloads.length > 0 || payload.backupManifest?.includePhotos !== false)
      ) {
        this.syncMedia.restoreMediaPayloads(payload.mediaPayloads, {
          replaceExisting: !mergeWithPartialTech,
        });
      }

      this.setKv('schema_version', CURRENT_APP_SCHEMA_VERSION, now);
      this.setKv('app_build_tag', CURRENT_APP_BUILD_TAG, now);
      if (restoredOrdersCount > 0) {
        this.setKv('explicit_operational_clear_at', 0, now);
      } else if (typeof s.explicitOperationalClearAt === 'number' && s.explicitOperationalClearAt > 0) {
        this.setKv('explicit_operational_clear_at', s.explicitOperationalClearAt, now);
      }
      const summaryText = `${auditPrefix} (${restoredOrdersCount} order, ${restoredShoesCount} sepatu)`;
      if (actor) {
        this.insertAuditLog(sessionMember, 'RESTORE_BACKUP', 'System', 'backup', summaryText);
      } else {
        const systemActor: WorkshopMember = {
          id: 'system_recovery',
          uid: 'system_recovery',
          email: 'system@reshoes.id',
          displayName: 'System Auto-Recovery',
          role: 'OWNER',
          slotCode: 'SYSTEM',
          active: true,
          createdAt: now,
          updatedAt: now,
        };
        this.insertAuditLog(systemActor, 'SUPABASE_AUTO_RESTORE', 'System', 'backup', summaryText);
      }

      const refreshedMembers = this.sanitizeMembers(this.getKv<WorkshopMember[]>('members', []));
      const finalSessionMember =
        refreshedMembers.find((m) => m.id === sessionMember.id && m.active) ??
        (actor?.role === 'OWNER' ? refreshedMembers.find((m) => m.role === 'OWNER' && m.active) : undefined) ??
        sessionMember;

      return {
        snapshot: this.getFullSnapshot(),
        sessionMember: finalSessionMember,
      };
    });

    this.needsCloudRestore = false;
    this.cloudRestoreMode = 'NONE';
    this.compactDatabaseIfBloated(1024 * 1024);
    return result;
  }

  appendBackupPayloadSlice(
    actorId: string | undefined,
    rawSlice: unknown
  ): ServerStateSnapshot {
    const actor = this.requireActor(actorId);
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN' && actor.role !== 'QC_INSPECTOR' && actor.role !== 'TECHNICIAN') {
      throw new QueueEngineError(403, 'FORBIDDEN', 'Akses ditolak untuk menambahkan slice backup.');
    }
    const rootObj = (rawSlice && typeof rawSlice === 'object' ? rawSlice : {}) as Record<string, unknown>;
    const s = (
      rootObj.snapshot && typeof rootObj.snapshot === 'object' && !Array.isArray(rootObj.snapshot)
        ? rootObj.snapshot
        : rootObj
    ) as Partial<ServerStateSnapshot>;
    const incomingMediaPayloads = Array.isArray(rootObj.mediaPayloads)
      ? (rootObj.mediaPayloads as BackupMediaPayloadEntry[])
      : Array.isArray((s as Record<string, unknown>).mediaPayloads)
        ? ((s as Record<string, unknown>).mediaPayloads as BackupMediaPayloadEntry[])
        : undefined;

    const snapshot = this.runTx(() => {
      const now = Date.now();

      const arrayKvKeys: Array<keyof ServerStateSnapshot> = [
        'invites',
        'technicians',
        'templates',
        'catalogItems',
        'inventoryItems',
        'inventoryMovements',
        'customers',
        'partners',
        'pairInventoryUsage',
        'paymentTransactions',
        'holdRequests',
        'reworkRecords',
        'googleSyncLogs',
        'workPhotos',
        'orderPhotos',
        'payrolls',
        'payrollPayments',
        'adjustments',
        'archiveBatches',
        'auditLogs',
        'operatingExpenses',
        'otherFinancialEntries',
        'financialSnapshots',
        'whatsappTemplates',
        'whatsappLogs',
        'cashAccounts',
        'cashTransactions',
        'financialBudgets',
        'budgetRevisions',
        'serviceMaterialRecipes',
        'materialConsumptionRecords',
        'sopTemplates',
        'sopExecutionRecords',
        'deliveryJobs',
        'customerMemberships',
        'loyaltyTransactions',
        'customerFeedback',
        'referralRecords',
        'anomalyAlerts',
        'aiAssessments',
        'outboxEvents',
        'marketingResearchJobs',
        'marketingResearchSources',
        'marketingReports',
        'marketingInsights',
        'marketingRecommendations',
        'marketingCampaigns',
        'marketingExperiments',
        'marketingAgentLogs',
        'marketingEconomicAnalyses',
        'sopDocuments',
      ];

      for (const k of arrayKvKeys) {
        const incoming = s[k];
        if (!Array.isArray(incoming) || incoming.length === 0) continue;
        const existing = this.getKv<Array<Record<string, unknown>>>(k as string, []);
        const byKey = new Map<string, Record<string, unknown>>();
        for (let i = 0; i < existing.length; i++) {
          const item = existing[i];
          if (!item || typeof item !== 'object') continue;
          const idKey = String(item.id ?? item.customerId ?? `existing_${i}`);
          byKey.set(idKey, item);
        }
        for (let i = 0; i < incoming.length; i++) {
          const item = incoming[i] as unknown as Record<string, unknown>;
          if (!item || typeof item !== 'object') continue;
          const idKey = String(item.id ?? item.customerId ?? `incoming_${now}_${i}`);
          byKey.set(idKey, item);
        }
        this.setKv(k as string, Array.from(byKey.values()), now);
      }

      const existingOrderRows = this.db
        .prepare('SELECT id, order_number FROM orders')
        .all() as Array<{ id: string; order_number: string }>;
      const seenOrderIds = new Set<string>(existingOrderRows.map((r) => r.id));
      const seenOrderNumbers = new Set<string>(existingOrderRows.map((r) => r.order_number));

      const ordersList = Array.isArray(s.orders) ? s.orders : [];
      for (let i = 0; i < ordersList.length; i++) {
        const rawOrder = ordersList[i];
        if (!rawOrder || typeof rawOrder !== 'object') continue;
        const orderId = String(rawOrder.id || generateId('ord'));
        if (seenOrderIds.has(orderId)) continue;
        let orderNumber = String(rawOrder.orderNumber || `ORD-${orderId.slice(-6)}`).trim();
        if (seenOrderNumbers.has(orderNumber)) {
          orderNumber = `${orderNumber}-DUP${seenOrderNumbers.size + i + 1}`;
        }
        seenOrderIds.add(orderId);
        seenOrderNumbers.add(orderNumber);
        this.saveOrder({
          ...rawOrder,
          id: orderId,
          orderNumber,
          createdAt: Number.isFinite(rawOrder.createdAt) ? rawOrder.createdAt : now,
          updatedAt: Number.isFinite(rawOrder.updatedAt) ? rawOrder.updatedAt : now,
          status: rawOrder.status || 'OPEN',
          archived: Boolean(rawOrder.archived),
        });
      }

      const existingShoeRows = this.db
        .prepare('SELECT id, shoe_code FROM shoes')
        .all() as Array<{ id: string; shoe_code: string }>;
      const seenShoeIds = new Set<string>(existingShoeRows.map((r) => r.id));
      const seenShoeCodes = new Set<string>(existingShoeRows.map((r) => r.shoe_code));

      const shoesList = Array.isArray(s.shoes) ? s.shoes : [];
      for (let i = 0; i < shoesList.length; i++) {
        const rawShoe = shoesList[i];
        if (!rawShoe || typeof rawShoe !== 'object') continue;
        const orderId = String(rawShoe.orderId || '');
        if (!seenOrderIds.has(orderId)) continue;
        const shoeId = String(rawShoe.id || generateId('shoe'));
        if (seenShoeIds.has(shoeId)) continue;
        let shoeCode = String(rawShoe.shoeCode || `WO-${shoeId.slice(-6)}`).trim();
        if (seenShoeCodes.has(shoeCode)) {
          shoeCode = `${shoeCode}-DUP${seenShoeCodes.size + i + 1}`;
        }
        seenShoeIds.add(shoeId);
        seenShoeCodes.add(shoeCode);
        this.saveShoe({
          ...rawShoe,
          id: shoeId,
          orderId,
          shoeCode,
          serviceCode: rawShoe.serviceCode || 'DEEP_CLEAN',
          globalQueueSeq: Number.isFinite(rawShoe.globalQueueSeq) ? rawShoe.globalQueueSeq : seenShoeIds.size,
          queueStatus: rawShoe.queueStatus || 'ACTIVE',
          archived: Boolean(rawShoe.archived),
          createdAt: Number.isFinite(rawShoe.createdAt) ? rawShoe.createdAt : now,
          updatedAt: Number.isFinite(rawShoe.updatedAt) ? rawShoe.updatedAt : now,
        });
      }

      const existingAsgRows = this.db
        .prepare('SELECT id FROM work_assignments')
        .all() as Array<{ id: string }>;
      const seenAssignmentIds = new Set<string>(existingAsgRows.map((r) => r.id));

      const assignmentsList = Array.isArray(s.assignments) ? s.assignments : [];
      for (let i = 0; i < assignmentsList.length; i++) {
        const rawAsg = assignmentsList[i];
        if (!rawAsg || typeof rawAsg !== 'object') continue;
        const orderId = String(rawAsg.orderId || '');
        const shoeId = String(rawAsg.shoeId || '');
        if (!seenOrderIds.has(orderId) || !seenShoeIds.has(shoeId)) continue;
        const asgId = String(rawAsg.id || generateId('asg'));
        if (seenAssignmentIds.has(asgId)) continue;
        seenAssignmentIds.add(asgId);
        const serviceCode = rawAsg.serviceCode || 'DEEP_CLEAN';
        const stageCode = rawAsg.stageCode || 'STAGE_1';
        this.saveAssignment({
          ...rawAsg,
          id: asgId,
          orderId,
          shoeId,
          serviceCode,
          stageCode,
          stageQueueKey: rawAsg.stageQueueKey || `${serviceCode}:${stageCode}`,
          stageOrder: Number.isFinite(rawAsg.stageOrder) ? rawAsg.stageOrder : 1,
          queueNumber: Number.isFinite(rawAsg.queueNumber) ? rawAsg.queueNumber : seenAssignmentIds.size,
          status: rawAsg.status || 'AVAILABLE',
          archived: Boolean(rawAsg.archived),
          deadlineMillis: Number.isFinite(rawAsg.deadlineMillis) ? rawAsg.deadlineMillis : now + 3 * 86_400_000,
          createdAt: Number.isFinite(rawAsg.createdAt) ? rawAsg.createdAt : now,
          updatedAt: Number.isFinite(rawAsg.updatedAt) ? rawAsg.updatedAt : now,
        });
      }

      (Array.isArray(s.stageHistory) ? s.stageHistory : []).forEach((h) => {
        if (!h || !h.id) return;
        const entry: StageProgressHistory = {
          ...h,
          orderId: String(h.orderId || ''),
          shoeId: String(h.shoeId || ''),
          assignmentId: String(h.assignmentId || ''),
          createdAt: Number.isFinite(h.createdAt) ? h.createdAt : now,
        };
        this.db
          .prepare(
            `INSERT OR IGNORE INTO production_stage_history (id, order_id, shoe_id, assignment_id, created_at, data_json)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(entry.id, entry.orderId, entry.shoeId, entry.assignmentId, entry.createdAt, JSON.stringify(entry));
      });

      (Array.isArray(s.qcInspections) ? s.qcInspections : []).forEach((q) => {
        if (!q || !q.id) return;
        const qc: QcInspection = {
          ...q,
          assignmentId: String(q.assignmentId || ''),
          shoeId: String(q.shoeId || ''),
          createdAt: Number.isFinite(q.createdAt) ? q.createdAt : now,
        };
        this.db
          .prepare('INSERT OR IGNORE INTO qc_inspections (id, assignment_id, shoe_id, created_at, data_json) VALUES (?, ?, ?, ?, ?)')
          .run(qc.id, qc.assignmentId, qc.shoeId, qc.createdAt, JSON.stringify(qc));
      });

      (Array.isArray(s.earnings) ? s.earnings : []).forEach((e) => {
        if (!e || !e.id || !e.assignmentId) return;
        const earning: TechnicianEarning = {
          ...e,
          technicianId: String(e.technicianId || ''),
          periodMonth: String(e.periodMonth || currentPeriodMonth(now)),
          createdAt: Number.isFinite(e.createdAt) ? e.createdAt : now,
        };
        this.db
          .prepare(
            'INSERT OR IGNORE INTO technician_earnings (id, assignment_id, technician_id, period_month, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(earning.id, earning.assignmentId, earning.technicianId, earning.periodMonth, earning.createdAt, JSON.stringify(earning));
      });

      (Array.isArray(s.queueOverrides) ? s.queueOverrides : []).forEach((ov) => {
        if (!ov || !ov.id) return;
        const cleanOv: ProductionQueueOverride = {
          ...ov,
          workOrderId: String(ov.workOrderId || ''),
          stageId: String(ov.stageId || ''),
          oldQueueNumber: Number.isFinite(ov.oldQueueNumber) ? ov.oldQueueNumber : 1,
          newQueueNumber: Number.isFinite(ov.newQueueNumber) ? ov.newQueueNumber : 1,
          supervisorId: String(ov.supervisorId || actor.id),
          reason: String(ov.reason || 'Override'),
          createdAt: Number.isFinite(ov.createdAt) ? ov.createdAt : now,
        };
        this.db
          .prepare(
            'INSERT OR REPLACE INTO production_queue_overrides (id, work_order_id, stage_id, old_queue_number, new_queue_number, supervisor_id, reason, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(
            cleanOv.id,
            cleanOv.workOrderId,
            cleanOv.stageId,
            cleanOv.oldQueueNumber,
            cleanOv.newQueueNumber,
            cleanOv.supervisorId,
            cleanOv.reason,
            cleanOv.createdAt,
            JSON.stringify(cleanOv)
          );
      });

      (Array.isArray(s.notifications) ? s.notifications : []).forEach((n, idx) => {
        if (!n || !n.id) return;
        const cleanNotif: ProductionNotification = {
          ...n,
          userId: String(n.userId || actor.id),
          workOrderId: String(n.workOrderId || ''),
          notificationType: n.notificationType || 'QUEUE_TURN_READY',
          idempotencyKey: String(n.idempotencyKey || `${n.id}_${idx}`),
          createdAt: Number.isFinite(n.createdAt) ? n.createdAt : now,
        };
        this.db
          .prepare(
            'INSERT OR IGNORE INTO notifications (id, user_id, work_order_id, notification_type, is_read, idempotency_key, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(
            cleanNotif.id,
            cleanNotif.userId,
            cleanNotif.workOrderId,
            cleanNotif.notificationType,
            cleanNotif.isRead ? 1 : 0,
            cleanNotif.idempotencyKey,
            cleanNotif.createdAt,
            JSON.stringify(cleanNotif)
          );
      });

      (Array.isArray(s.productionAuditLogs) ? s.productionAuditLogs : []).forEach((pal) => {
        if (!pal || !pal.id) return;
        const cleanPal: ProductionAuditLog = {
          ...pal,
          actorId: String(pal.actorId || 'system'),
          action: String(pal.action || 'LOG'),
          entityId: String(pal.entityId || 'system'),
          createdAt: Number.isFinite(pal.createdAt) ? pal.createdAt : now,
        };
        this.db
          .prepare('INSERT OR IGNORE INTO production_audit_logs (id, actor_id, action, entity_id, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)')
          .run(cleanPal.id, cleanPal.actorId, cleanPal.action, cleanPal.entityId, cleanPal.createdAt, JSON.stringify(cleanPal));
      });

      this.hrisKas.appendSnapshotSlice(s, now);

      if (incomingMediaPayloads && incomingMediaPayloads.length > 0) {
        this.syncMedia.restoreMediaPayloads(incomingMediaPayloads, { replaceExisting: false });
      }

      return this.getFullSnapshot();
    });
    return snapshot;
  }

  getHealthProbe(): { ok: boolean; queryMs: number; ordersCount: number; stateVersion: number } {
    const start = performance.now();
    const row = this.db.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number } | undefined;
    const queryMs = Math.round((performance.now() - start) * 100) / 100;
    return {
      ok: true,
      queryMs,
      ordersCount: Number(row?.c ?? 0),
      stateVersion: this.stateVersion,
    };
  }

  hasDurableWorkshopData(): boolean {
    try {
      const ordersCount = (this.db.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number }).c;
      if (ordersCount > 0) return true;
      const pinsCount = (this.db.prepare('SELECT COUNT(*) AS c FROM member_pins').get() as { c: number }).c;
      if (pinsCount > 0) return true;
      const invites = this.getKv<WorkshopInvite[]>('invites', []);
      if (invites.length > 0) return true;
      const members = this.getKv<WorkshopMember[]>('members', []);
      if (hasCustomizedMemberDirectory(members)) return true;
      const customers = this.getKv<Customer[]>('customers', []);
      const opex = this.getKv<OperatingExpense[]>('operatingExpenses', []);
      const otherFin = this.getKv<OtherFinancialEntry[]>('otherFinancialEntries', []);
      const cashTx = this.getKv<CashTransaction[]>('cashTransactions', []);
      const budgets = this.getKv<FinancialBudget[]>('financialBudgets', []);
      const budgetRevs = this.getKv<BudgetRevision[]>('budgetRevisions', []);
      const finSnapshots = this.getKv<FinancialPeriodSnapshot[]>('financialSnapshots', []);
      const invMovements = this.getKv<InventoryMovement[]>('inventoryMovements', []);
      const pairUsage = this.getKv<PairInventoryUsage[]>('pairInventoryUsage', []);
      const matConsumption = this.getKv<MaterialConsumptionRecord[]>('materialConsumptionRecords', []);
      const payrolls = this.getKv<Payroll[]>('payrolls', []);
      const payrollPayments = this.getKv<PayrollPayment[]>('payrollPayments', []);
      const adjustments = this.getKv<FinancialAdjustment[]>('adjustments', []);
      const paymentTxs = this.getKv<PaymentTransaction[]>('paymentTransactions', []);
      const cashAccounts = this.getKv<CashAccount[]>('cashAccounts', []);
      const defaultCashAccountIds = new Set(['cash_acc_drawer', 'cash_acc_bank', 'cash_acc_qris']);
      const hasCustomCashAcc =
        cashAccounts.length > 3 ||
        cashAccounts.some(
          (acc) =>
            Boolean(acc?.id && !defaultCashAccountIds.has(acc.id)) ||
            Math.round(Number(acc?.openingBalanceRp ?? 0)) > 0
        );
      const sopDocs = this.getKv<SopLibraryDocument[]>('sopDocuments', []);
      return (
        customers.length > 0 ||
        opex.length > 0 ||
        otherFin.length > 0 ||
        cashTx.length > 0 ||
        budgets.length > 0 ||
        budgetRevs.length > 0 ||
        finSnapshots.length > 0 ||
        invMovements.length > 0 ||
        pairUsage.length > 0 ||
        matConsumption.length > 0 ||
        payrolls.length > 0 ||
        payrollPayments.length > 0 ||
        adjustments.length > 0 ||
        paymentTxs.length > 0 ||
        hasCustomCashAcc ||
        sopDocs.length > 0
      );
    } catch {
      return false;
    }
  }

  checkpointDatabase(): { ok: boolean; busy: number; log: number; checkpointed: number } {
    if (this.dbFilePath === ':memory:') {
      return { ok: true, busy: 0, log: 0, checkpointed: 0 };
    }
    try {
      const row = this.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get() as
        | { busy?: number; log?: number; checkpointed?: number }
        | undefined;
      return {
        ok: true,
        busy: Number(row?.busy ?? 0),
        log: Number(row?.log ?? 0),
        checkpointed: Number(row?.checkpointed ?? 0),
      };
    } catch {
      return { ok: false, busy: -1, log: -1, checkpointed: -1 };
    }
  }

  closeGracefully(): void {
    try {
      this.checkpointDatabase();
    } catch {
      // Ignore checkpoint errors during shutdown
    }
    try {
      this.db.close();
    } catch {
      // Ignore already-closed database
    }
  }

  // =========================================================================
  // OWNER BUSINESS INTELLIGENCE & IDEMPOTENT OUTBOX OPERATIONS
  // =========================================================================

  private recordOutboxEvent(
    eventType: BiOutboxEvent['eventType'],
    aggregateId: string,
    idempotencyKey: string,
    payloadSummary: string,
    now = Date.now()
  ): boolean {
    const ev: BiOutboxEvent = {
      id: generateId('outbox'),
      eventType,
      aggregateId,
      idempotencyKey,
      payloadSummary,
      status: 'PROCESSED',
      processedAt: now,
      createdAt: now,
    };
    const res = this.db
      .prepare(
        'INSERT OR IGNORE INTO bi_outbox_events (id, event_type, aggregate_id, idempotency_key, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(ev.id, ev.eventType, ev.aggregateId, ev.idempotencyKey, now, JSON.stringify(ev));
    if (Number(res.changes) === 0) return false;
    const list = this.getKv<BiOutboxEvent[]>('outboxEvents', []);
    this.setKv('outboxEvents', [ev, ...list].slice(0, 500), now);
    return true;
  }

  private processBomConsumptionForTrigger(
    asg: WorkAssignment,
    policy: BomConsumptionPolicy,
    actor: WorkshopMember,
    now = Date.now()
  ): void {
    const recipes = this.getKv<ServiceMaterialRecipe[]>('serviceMaterialRecipes', []).filter(
      (r) => r.active && r.consumptionPolicy === policy
    );
    if (recipes.length === 0) return;

    const shoeRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(asg.shoeId) as { data_json: string } | undefined;
    if (!shoeRow) return;
    const shoe = JSON.parse(shoeRow.data_json) as Shoe;
    const catalogCodes = new Set(
      (shoe.serviceLines ?? []).map((l) => l.serviceCatalogCode).filter(Boolean)
    );
    if (shoe.serviceCatalogCode) catalogCodes.add(shoe.serviceCatalogCode);

    const matchingRecipes = recipes.filter(
      (r) =>
        catalogCodes.has(r.serviceCatalogCode) &&
        (!r.stageCode || r.stageCode === asg.stageCode)
    );
    if (matchingRecipes.length === 0) return;

    const existingRecords = this.getKv<MaterialConsumptionRecord[]>('materialConsumptionRecords', []);
    const inventoryItems = this.getKv<InventoryItem[]>('inventoryItems', []);
    const movements = this.getKv<InventoryMovement[]>('inventoryMovements', []);
    const nextRecords = [...existingRecords];
    const nextInv = [...inventoryItems];
    const nextMovements = [...movements];
    let changed = false;

    for (const recipe of matchingRecipes) {
      const idemKey = `bom:${asg.id}:${recipe.id}:${asg.reworkCount}`;
      if (nextRecords.some((rec) => rec.idempotencyKey === idemKey)) continue;
      const outboxEventType: BiOutboxEvent['eventType'] =
        policy === 'ON_STAGE_START'
          ? 'PRODUCTION_STARTED'
          : policy === 'ON_QC_APPROVED'
            ? 'QC_APPROVED'
            : 'STAGE_COMPLETED';
      if (!this.recordOutboxEvent(outboxEventType, asg.id, idemKey, `BOM ${recipe.inventoryItemName}`, now)) {
        continue;
      }

      const itemIdx = nextInv.findIndex((i) => i.id === recipe.inventoryItemId);
      const item = itemIdx >= 0 ? nextInv[itemIdx] : undefined;
      const qty = Math.max(0.01, Number(recipe.standardQtyPerPair) || 1);
      const unitCost = item ? item.unitCostRp : 0;
      const totalCost = Math.round(qty * unitCost);

      if (item && itemIdx >= 0) {
        const before = item.currentStock;
        const after = Number((before - qty).toFixed(3));
        nextInv[itemIdx] = { ...item, currentStock: after, updatedAt: now };
        nextMovements.unshift({
          id: generateId('mov'),
          itemId: item.id,
          itemName: item.name,
          movementType: 'STOCK_OUT_ORDER',
          quantityDelta: -qty,
          stockBefore: before,
          stockAfter: after,
          unitCostRp: unitCost,
          referenceOrderId: asg.orderId,
          referenceOrderNumber: asg.orderNumber,
          referenceShoeCode: asg.shoeCode,
          notes: `Auto BOM (${policy}) tahap ${asg.stageName}`,
          actorUid: actor.id,
          actorName: actor.displayName,
          createdAt: now,
        });
      }

      nextRecords.unshift({
        id: generateId('matc'),
        recipeId: recipe.id,
        orderId: asg.orderId,
        orderNumber: asg.orderNumber,
        shoeId: asg.shoeId,
        shoeCode: asg.shoeCode,
        assignmentId: asg.id,
        stageCode: asg.stageCode,
        inventoryItemId: recipe.inventoryItemId,
        inventoryItemName: recipe.inventoryItemName,
        standardQty: qty,
        actualQty: qty,
        varianceQty: 0,
        unitCostRp: unitCost,
        totalCostRp: totalCost,
        isRework: asg.reworkCount > 0,
        status: 'CONSUMED',
        idempotencyKey: idemKey,
        createdAt: now,
      });
      changed = true;
    }

    if (changed) {
      this.setKv('materialConsumptionRecords', nextRecords, now);
      this.setKv('inventoryItems', nextInv, now);
      this.setKv('inventoryMovements', nextMovements, now);
    }
  }

  private processLoyaltyAndReferralOnPayment(
    order: Order,
    paymentTx: PaymentTransaction,
    actor: WorkshopMember,
    now = Date.now()
  ): void {
    if (order.entityType !== 'CUSTOMER' || !order.customerId) return;
    if (paymentTx.amountRp <= 0) return;
    const loyCfg = this.getKv<LoyaltyConfig>('loyaltyConfig', this.defaultLoyaltyConfig(now));

    if (loyCfg.enabled && paymentTx.amountRp > 0) {
      const eligible = !(loyCfg.excludeDiscountedOrders && order.discountRp > 0) && order.totalBillRp >= loyCfg.minSpendForPointsRp;
      const pts = eligible ? Math.floor(paymentTx.amountRp / Math.max(1, loyCfg.pointsPerRp)) : 0;
      const idemKey = `loy_earn:${paymentTx.id}`;
      const txs = this.getKv<LoyaltyTransaction[]>('loyaltyTransactions', []);
      if (pts > 0 && !txs.some((t) => t.idempotencyKey === idemKey) && this.recordOutboxEvent('PAYMENT_RECEIVED', paymentTx.id, idemKey, `Loyalty +${pts} pts (${order.orderNumber})`, now)) {
        const memberships = this.getKv<CustomerMembership[]>('customerMemberships', []);
        const idx = memberships.findIndex((m) => m.customerId === order.customerId);
        const cur: CustomerMembership =
          idx >= 0
            ? memberships[idx]
            : {
                customerId: order.customerId,
                customerName: order.customerName,
                tier: 'REGULAR',
                pointsBalance: 0,
                lifetimePointsEarned: 0,
                lifetimePointsRedeemed: 0,
                updatedAt: now,
              };
        const nextBalance = cur.pointsBalance + pts;
        const nextLifetime = cur.lifetimePointsEarned + pts;
        const nextMember: CustomerMembership = {
          ...cur,
          pointsBalance: nextBalance,
          lifetimePointsEarned: nextLifetime,
          tier: resolveLoyaltyTier(nextLifetime, loyCfg),
          lastEarnedAt: now,
          expiresAt: now + loyCfg.pointExpiryDays * 86_400_000,
          updatedAt: now,
        };
        const nextMemberships = idx >= 0 ? memberships.map((m, i) => (i === idx ? nextMember : m)) : [nextMember, ...memberships];
        this.setKv('customerMemberships', nextMemberships, now);
        this.setKv(
          'loyaltyTransactions',
          [
            {
              id: generateId('ltx'),
              customerId: order.customerId,
              orderId: order.id,
              paymentTransactionId: paymentTx.id,
              txType: 'EARN_PAID_ORDER',
              pointsDelta: pts,
              balanceAfter: nextBalance,
              notes: `Poin pembayaran ${order.orderNumber} (Rp${paymentTx.amountRp.toLocaleString('id-ID')})`,
              idempotencyKey: idemKey,
              actorName: actor.displayName,
              createdAt: now,
            },
            ...txs,
          ],
          now
        );
      }
    }

    // Auto-qualify matching Referral if order is PAID and meets min threshold
    if (order.paymentStatus === 'PAID') {
      const referrals = this.getKv<ReferralRecord[]>('referralRecords', []);
      const refIdx = referrals.findIndex(
        (r) =>
          (r.status === 'CREATED' || r.status === 'REGISTERED') &&
          ((r.referredCustomerId && r.referredCustomerId === order.customerId) ||
            (r.referredPhone && order.customerPhone && r.referredPhone === order.customerPhone))
      );
      if (refIdx >= 0) {
        const ref = referrals[refIdx];
        const isSelfReferral =
          ref.referrerCustomerId === order.customerId ||
          (order.customerPhone && ref.referrerPhone && ref.referrerPhone === order.customerPhone);
        if (isSelfReferral) {
          referrals[refIdx] = {
            ...ref,
            status: 'REJECTED',
            rejectionReason: 'Terdeteksi self-referral (pelanggan pengajak & terajak sama).',
            updatedAt: now,
          };
          this.setKv('referralRecords', referrals, now);
        } else if (order.totalBillRp >= ref.minQualifyingOrderRp) {
          referrals[refIdx] = {
            ...ref,
            referredCustomerId: order.customerId,
            referredName: order.customerName,
            qualifyingOrderId: order.id,
            qualifyingOrderNumber: order.orderNumber,
            status: 'QUALIFIED',
            qualifiedAt: now,
            updatedAt: now,
          };
          this.setKv('referralRecords', referrals, now);
        }
      }
    }
  }

  private reverseLoyaltyOnPaymentReversal(
    order: Order,
    origTx: PaymentTransaction,
    reversalTx: PaymentTransaction,
    actor: WorkshopMember,
    now = Date.now()
  ): void {
    if (!order.customerId) return;
    const idemKey = `loy_rev:${origTx.id}`;
    const txs = this.getKv<LoyaltyTransaction[]>('loyaltyTransactions', []);
    if (txs.some((t) => t.idempotencyKey === idemKey)) return;

    const origEarn = txs.find((t) => t.paymentTransactionId === origTx.id && t.txType === 'EARN_PAID_ORDER');
    if (origEarn && origEarn.pointsDelta > 0) {
      this.recordOutboxEvent('PAYMENT_REVERSED', reversalTx.id, idemKey, `Reverse loyalty ${order.orderNumber}`, now);
      const loyCfg = this.getKv<LoyaltyConfig>('loyaltyConfig', this.defaultLoyaltyConfig(now));
      const memberships = this.getKv<CustomerMembership[]>('customerMemberships', []);
      const idx = memberships.findIndex((m) => m.customerId === order.customerId);
      if (idx >= 0) {
        const cur = memberships[idx];
        const nextBalance = Math.max(0, cur.pointsBalance - origEarn.pointsDelta);
        const nextLifetime = Math.max(0, cur.lifetimePointsEarned - origEarn.pointsDelta);
        memberships[idx] = {
          ...cur,
          pointsBalance: nextBalance,
          lifetimePointsEarned: nextLifetime,
          tier: resolveLoyaltyTier(nextLifetime, loyCfg),
          updatedAt: now,
        };
        this.setKv('customerMemberships', memberships, now);
        this.setKv(
          'loyaltyTransactions',
          [
            {
              id: generateId('ltx'),
              customerId: order.customerId,
              orderId: order.id,
              paymentTransactionId: reversalTx.id,
              txType: 'REVERSAL_DEDUCT',
              pointsDelta: -origEarn.pointsDelta,
              balanceAfter: nextBalance,
              notes: `Reversal poin karena ${reversalTx.transactionType} transaksi ${origTx.id}`,
              idempotencyKey: idemKey,
              actorName: actor.displayName,
              createdAt: now,
            },
            ...txs,
          ],
          now
        );
      }
    }
  }

  upsertCashAccount(
    actorId: string | undefined,
    input: { id?: string; name: string; accountType: CashAccountType; openingBalanceRp: number; notes?: string }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    if (!input.name?.trim()) throw new QueueEngineError(400, 'INVALID_ACCOUNT', 'Nama akun kas wajib diisi.');
    return this.runTx(() => {
      const now = Date.now();
      const accounts = this.getKv<CashAccount[]>('cashAccounts', this.defaultCashAccounts(now));
      const idx = input.id ? accounts.findIndex((a) => a.id === input.id) : -1;
      const saved: CashAccount =
        idx >= 0
          ? {
              ...accounts[idx],
              name: input.name.trim(),
              accountType: input.accountType,
              openingBalanceRp: Math.round(input.openingBalanceRp || 0),
              currentBalanceRp: Math.round(input.openingBalanceRp || 0),
              notes: input.notes?.trim() || null,
              updatedAt: now,
            }
          : {
              id: generateId('cacc'),
              name: input.name.trim(),
              accountType: input.accountType,
              openingBalanceRp: Math.round(input.openingBalanceRp || 0),
              currentBalanceRp: Math.round(input.openingBalanceRp || 0),
              active: true,
              notes: input.notes?.trim() || null,
              createdAt: now,
              updatedAt: now,
            };
      const next = idx >= 0 ? accounts.map((a, i) => (i === idx ? saved : a)) : [...accounts, saved];
      this.setKv('cashAccounts', next, now);
      this.insertAuditLog(actor, 'UPSERT_CASH_ACCOUNT', 'CashAccount', saved.id, `Akun kas ${saved.name} diperbarui`);
      return this.getFullSnapshot();
    });
  }

  recordCashTransaction(
    actorId: string | undefined,
    input: {
      accountId: string;
      direction: CashTransactionDirection;
      category: CashTransactionCategory;
      amountRp: number;
      transactionDateMillis?: number;
      notes: string;
    }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    const amt = Math.round(Number(input.amountRp) || 0);
    if (amt <= 0) throw new QueueEngineError(400, 'INVALID_AMOUNT', 'Nominal arus kas harus lebih besar dari Rp0.');
    return this.runTx(() => {
      const now = Date.now();
      const accounts = this.getKv<CashAccount[]>('cashAccounts', this.defaultCashAccounts(now));
      const acc = accounts.find((a) => a.id === input.accountId) ?? accounts[0];
      if (!acc) throw new QueueEngineError(404, 'CASH_ACCOUNT_NOT_FOUND', 'Akun kas tidak ditemukan.');
      const txs = this.getKv<CashTransaction[]>('cashTransactions', []);
      const entry: CashTransaction = {
        id: generateId('ctx'),
        accountId: acc.id,
        accountName: acc.name,
        direction: input.direction,
        category: input.category,
        amountRp: amt,
        transactionDateMillis: input.transactionDateMillis || now,
        notes: input.notes?.trim() || input.category,
        actorId: actor.id,
        actorName: actor.displayName,
        createdAt: now,
      };
      this.setKv('cashTransactions', [entry, ...txs], now);
      this.insertAuditLog(actor, 'RECORD_CASH_TX', 'CashTransaction', entry.id, `${entry.direction} Rp${amt.toLocaleString('id-ID')} (${entry.notes})`);
      return this.getFullSnapshot();
    });
  }

  createFinancialBudget(
    actorId: string | undefined,
    input: {
      title: string;
      periodKey: string;
      periodType: BudgetPeriodType;
      targetType: BudgetTargetType;
      categoryCode: string;
      costCenter: string;
      budgetAmountRp: number;
      notes?: string;
    }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    if (!input.title?.trim() || !input.periodKey?.trim()) {
      throw new QueueEngineError(400, 'INVALID_BUDGET', 'Judul dan periode anggaran wajib diisi.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const budgets = this.getKv<FinancialBudget[]>('financialBudgets', []);
      const budget: FinancialBudget = {
        id: generateId('bdg'),
        title: input.title.trim(),
        periodKey: input.periodKey.trim(),
        periodType: input.periodType,
        targetType: input.targetType,
        categoryCode: input.categoryCode,
        costCenter: input.costCenter || 'WORKSHOP',
        budgetAmountRp: Math.max(0, Math.round(Number(input.budgetAmountRp) || 0)),
        status: 'DRAFT',
        notes: input.notes?.trim() || null,
        createdAt: now,
        updatedAt: now,
      };
      this.setKv('financialBudgets', [budget, ...budgets], now);
      this.insertAuditLog(actor, 'CREATE_BUDGET', 'FinancialBudget', budget.id, `Budget ${budget.title} (${budget.periodKey}) dibuat`);
      return this.getFullSnapshot();
    });
  }

  approveFinancialBudget(actorId: string | undefined, budgetId: string, lock = true): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const budgets = this.getKv<FinancialBudget[]>('financialBudgets', []);
      const idx = budgets.findIndex((b) => b.id === budgetId);
      if (idx < 0) throw new QueueEngineError(404, 'BUDGET_NOT_FOUND', 'Budget tidak ditemukan.');
      const nextStatus: BudgetStatus = lock ? 'LOCKED' : 'APPROVED';
      budgets[idx] = {
        ...budgets[idx],
        status: nextStatus,
        approvedById: actor.id,
        approvedByName: actor.displayName,
        approvedAt: now,
        updatedAt: now,
      };
      this.setKv('financialBudgets', budgets, now);
      this.insertAuditLog(actor, 'APPROVE_BUDGET', 'FinancialBudget', budgetId, `Budget ${budgets[idx].title} disetujui (${nextStatus})`);
      return this.getFullSnapshot();
    });
  }

  reviseFinancialBudget(
    actorId: string | undefined,
    budgetId: string,
    input: { newAmountRp: number; reason: string; forceOverride?: boolean }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    const reason = (input.reason || '').trim();
    if (!reason) throw new QueueEngineError(400, 'REVISION_REASON_REQUIRED', 'Alasan revisi anggaran wajib diisi untuk audit trail.');
    return this.runTx(() => {
      const now = Date.now();
      const budgets = this.getKv<FinancialBudget[]>('financialBudgets', []);
      const idx = budgets.findIndex((b) => b.id === budgetId);
      if (idx < 0) throw new QueueEngineError(404, 'BUDGET_NOT_FOUND', 'Budget tidak ditemukan.');
      const target = budgets[idx];
      if ((target.status === 'APPROVED' || target.status === 'LOCKED') && !input.forceOverride) {
        throw new QueueEngineError(
          409,
          'BUDGET_LOCKED',
          'Anggaran berstatus APPROVED/LOCKED tidak dapat diubah langsung. Gunakan alur Revisi Resmi dengan alasan tertulis.'
        );
      }
      const nextAmt = Math.max(0, Math.round(Number(input.newAmountRp) || 0));
      const rev: BudgetRevision = {
        id: generateId('brevs'),
        budgetId: target.id,
        previousAmountRp: target.budgetAmountRp,
        newAmountRp: nextAmt,
        reason,
        revisedById: actor.id,
        revisedByName: actor.displayName,
        createdAt: now,
      };
      const revs = this.getKv<BudgetRevision[]>('budgetRevisions', []);
      this.setKv('budgetRevisions', [rev, ...revs], now);
      budgets[idx] = { ...target, budgetAmountRp: nextAmt, updatedAt: now };
      this.setKv('financialBudgets', budgets, now);
      this.insertAuditLog(actor, 'REVISE_BUDGET', 'FinancialBudget', target.id, `Revisi budget ${target.title}: Rp${target.budgetAmountRp} -> Rp${nextAmt} (${reason})`);
      return this.getFullSnapshot();
    });
  }

  updateTechScoreWeights(actorId: string | undefined, weights: Partial<TechScoreWeights>): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const cur = this.getKv<TechScoreWeights>('techScoreWeights', this.defaultTechScoreWeights(now));
      const next: TechScoreWeights = { ...cur, ...weights, updatedAt: now };
      this.setKv('techScoreWeights', next, now);
      this.insertAuditLog(actor, 'UPDATE_TECH_WEIGHTS', 'TechScoreWeights', 'weights', 'Bobot KPI performa teknisi diperbarui');
      return this.getFullSnapshot();
    });
  }

  updateCapacityConfig(actorId: string | undefined, cfg: Partial<CapacityConfig>): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const cur = this.getKv<CapacityConfig>('capacityConfig', this.defaultCapacityConfig(now));
      const next: CapacityConfig = { ...cur, ...cfg, updatedAt: now };
      this.setKv('capacityConfig', next, now);
      this.insertAuditLog(actor, 'UPDATE_CAPACITY_CONFIG', 'CapacityConfig', 'capacity', 'Konfigurasi kapasitas workshop diperbarui');
      return this.getFullSnapshot();
    });
  }

  upsertBomRecipe(
    actorId: string | undefined,
    input: {
      id?: string;
      serviceCatalogCode: string;
      serviceName: string;
      stageCode?: string | null;
      inventoryItemId: string;
      standardQtyPerPair: number;
      consumptionPolicy: BomConsumptionPolicy;
    }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const recipes = this.getKv<ServiceMaterialRecipe[]>('serviceMaterialRecipes', []);
      const inv = this.getKv<InventoryItem[]>('inventoryItems', []).find((i) => i.id === input.inventoryItemId);
      if (!inv) throw new QueueEngineError(404, 'INVENTORY_NOT_FOUND', 'Item inventaris tidak ditemukan.');
      const idx = input.id ? recipes.findIndex((r) => r.id === input.id) : -1;
      const saved: ServiceMaterialRecipe = {
        id: idx >= 0 ? recipes[idx].id : generateId('bom'),
        serviceCatalogCode: input.serviceCatalogCode,
        serviceName: input.serviceName,
        stageCode: input.stageCode || null,
        inventoryItemId: inv.id,
        inventoryItemName: inv.name,
        standardQtyPerPair: Math.max(0.01, Number(input.standardQtyPerPair) || 1),
        unit: inv.unit,
        consumptionPolicy: input.consumptionPolicy,
        active: true,
        updatedAt: now,
      };
      const next = idx >= 0 ? recipes.map((r, i) => (i === idx ? saved : r)) : [saved, ...recipes];
      this.setKv('serviceMaterialRecipes', next, now);
      this.insertAuditLog(actor, 'UPSERT_BOM_RECIPE', 'ServiceMaterialRecipe', saved.id, `Resep BOM ${saved.serviceName} -> ${saved.inventoryItemName}`);
      return this.getFullSnapshot();
    });
  }

  deleteBomRecipe(actorId: string | undefined, recipeId: string): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const recipes = this.getKv<ServiceMaterialRecipe[]>('serviceMaterialRecipes', []);
      this.setKv('serviceMaterialRecipes', recipes.filter((r) => r.id !== recipeId), now);
      this.insertAuditLog(actor, 'DELETE_BOM_RECIPE', 'ServiceMaterialRecipe', recipeId, 'Resep BOM dihapus');
      return this.getFullSnapshot();
    });
  }

  reverseMaterialConsumption(actorId: string | undefined, consumptionId: string, reason: string): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    const cleaned = (reason || '').trim();
    if (!cleaned) throw new QueueEngineError(400, 'REASON_REQUIRED', 'Alasan reversal pemakaian material wajib diisi.');
    return this.runTx(() => {
      const now = Date.now();
      const records = this.getKv<MaterialConsumptionRecord[]>('materialConsumptionRecords', []);
      const idx = records.findIndex((r) => r.id === consumptionId);
      if (idx < 0) throw new QueueEngineError(404, 'CONSUMPTION_NOT_FOUND', 'Catatan pemakaian material tidak ditemukan.');
      const target = records[idx];
      if (target.status === 'REVERSED') {
        throw new QueueEngineError(409, 'ALREADY_REVERSED', 'Pemakaian material ini sudah di-reversal.');
      }

      records[idx] = {
        ...target,
        status: 'REVERSED',
        reversedById: actor.id,
        reverseReason: cleaned,
        reversedAt: now,
      };
      this.setKv('materialConsumptionRecords', records, now);

      const inv = this.getKv<InventoryItem[]>('inventoryItems', []);
      const itemIdx = inv.findIndex((i) => i.id === target.inventoryItemId);
      if (itemIdx >= 0) {
        const before = inv[itemIdx].currentStock;
        const after = Number((before + target.actualQty).toFixed(3));
        inv[itemIdx] = { ...inv[itemIdx], currentStock: after, updatedAt: now };
        this.setKv('inventoryItems', inv, now);
        const movs = this.getKv<InventoryMovement[]>('inventoryMovements', []);
        this.setKv(
          'inventoryMovements',
          [
            {
              id: generateId('mov'),
              itemId: inv[itemIdx].id,
              itemName: inv[itemIdx].name,
              movementType: 'ADJUSTMENT',
              quantityDelta: target.actualQty,
              stockBefore: before,
              stockAfter: after,
              unitCostRp: target.unitCostRp,
              referenceOrderId: target.orderId,
              referenceOrderNumber: target.orderNumber,
              referenceShoeCode: target.shoeCode,
              notes: `Reversal BOM (${cleaned})`,
              actorUid: actor.id,
              actorName: actor.displayName,
              createdAt: now,
            },
            ...movs,
          ],
          now
        );
      }

      this.insertAuditLog(actor, 'REVERSE_MATERIAL_CONSUMPTION', 'MaterialConsumptionRecord', consumptionId, `Reversal BOM ${target.inventoryItemName}: ${cleaned}`);
      return this.getFullSnapshot();
    });
  }

  adjustMaterialConsumptionActual(
    actorId: string | undefined,
    consumptionId: string,
    input: { actualQty: number; notes?: string }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    const nextQtyRaw = Number(input.actualQty);
    if (!Number.isFinite(nextQtyRaw) || nextQtyRaw < 0) {
      throw new QueueEngineError(400, 'INVALID_ACTUAL_QTY', 'Jumlah pemakaian aktual wajib bernilai 0 atau lebih.');
    }
    const nextActual = Number(nextQtyRaw.toFixed(3));
    const cleanedNotes = input.notes?.trim() || 'Penyesuaian pemakaian aktual material di workshop';

    return this.runTx(() => {
      const now = Date.now();
      const records = this.getKv<MaterialConsumptionRecord[]>('materialConsumptionRecords', []);
      const idx = records.findIndex((r) => r.id === consumptionId);
      if (idx < 0) {
        throw new QueueEngineError(404, 'CONSUMPTION_NOT_FOUND', 'Catatan pemakaian material tidak ditemukan.');
      }
      const target = records[idx];
      if (target.status === 'REVERSED') {
        throw new QueueEngineError(409, 'ALREADY_REVERSED', 'Catatan pemakaian yang sudah di-reversal tidak dapat disesuaikan.');
      }

      const deltaActual = Number((nextActual - target.actualQty).toFixed(3));
      const varianceQty = Number((nextActual - target.standardQty).toFixed(3));
      const totalCostRp = Math.round(nextActual * target.unitCostRp);

      records[idx] = {
        ...target,
        actualQty: nextActual,
        varianceQty,
        totalCostRp,
        adjustmentNotes: cleanedNotes,
        adjustedAt: now,
      };
      this.setKv('materialConsumptionRecords', records, now);

      if (deltaActual !== 0) {
        const inv = this.getKv<InventoryItem[]>('inventoryItems', []);
        const itemIdx = inv.findIndex((i) => i.id === target.inventoryItemId);
        if (itemIdx >= 0) {
          const before = inv[itemIdx].currentStock;
          const after = Number((before - deltaActual).toFixed(3));
          inv[itemIdx] = { ...inv[itemIdx], currentStock: after, updatedAt: now };
          this.setKv('inventoryItems', inv, now);

          const movs = this.getKv<InventoryMovement[]>('inventoryMovements', []);
          this.setKv(
            'inventoryMovements',
            [
              {
                id: generateId('mov'),
                itemId: inv[itemIdx].id,
                itemName: inv[itemIdx].name,
                movementType: 'ADJUSTMENT',
                quantityDelta: -deltaActual,
                stockBefore: before,
                stockAfter: after,
                unitCostRp: target.unitCostRp,
                referenceOrderId: target.orderId,
                referenceOrderNumber: target.orderNumber,
                referenceShoeCode: target.shoeCode,
                notes: `Penyesuaian Aktual BOM (${target.actualQty} -> ${nextActual}): ${cleanedNotes}`,
                actorUid: actor.id,
                actorName: actor.displayName,
                createdAt: now,
              },
              ...movs,
            ],
            now
          );
        }
      }

      this.insertAuditLog(
        actor,
        'ADJUST_MATERIAL_CONSUMPTION',
        'MaterialConsumptionRecord',
        consumptionId,
        `Aktual BOM ${target.inventoryItemName} (${target.shoeCode}): ${target.actualQty} -> ${nextActual} (var ${varianceQty >= 0 ? '+' : ''}${varianceQty})`
      );
      return this.getFullSnapshot();
    });
  }

  upsertSopTemplate(
    actorId: string | undefined,
    input: { id?: string; serviceCode: ServiceCode; stageCode: string; title: string; items: SopTemplate['items'] }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    if (!input.title?.trim() || !input.items?.length) {
      throw new QueueEngineError(400, 'INVALID_SOP', 'Judul SOP dan minimal 1 item checklist wajib diisi.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const tpls = this.getKv<SopTemplate[]>('sopTemplates', this.defaultSopTemplates(now));
      const existing = input.id ? tpls.find((t) => t.id === input.id) : undefined;
      const saved: SopTemplate = {
        id: existing ? existing.id : generateId('sop'),
        serviceCode: input.serviceCode,
        stageCode: input.stageCode.trim().toUpperCase(),
        title: input.title.trim(),
        version: existing ? existing.version + 1 : 1,
        items: input.items,
        active: true,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
      };
      const next = existing ? tpls.map((t) => (t.id === existing.id ? saved : t)) : [saved, ...tpls];
      this.setKv('sopTemplates', next, now);
      this.insertAuditLog(actor, 'UPSERT_SOP_TEMPLATE', 'SopTemplate', saved.id, `SOP ${saved.title} v${saved.version}`);
      return this.getFullSnapshot();
    });
  }

  recordSopExecution(
    actorId: string | undefined,
    input: {
      templateId: string;
      assignmentId: string;
      checks: SopExecutionCheckResult[];
      completed: boolean;
    }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const tpl = this.getKv<SopTemplate[]>('sopTemplates', this.defaultSopTemplates(now)).find((t) => t.id === input.templateId);
      if (!tpl) throw new QueueEngineError(404, 'SOP_NOT_FOUND', 'Template SOP tidak ditemukan.');

      const asgRow = this.db.prepare('SELECT data_json FROM work_assignments WHERE id = ?').get(input.assignmentId) as { data_json: string } | undefined;
      if (!asgRow) throw new QueueEngineError(404, 'TASK_NOT_FOUND', 'Tahapan produksi tidak ditemukan.');
      const asg = JSON.parse(asgRow.data_json) as WorkAssignment;

      const records = this.getKv<SopExecutionRecord[]>('sopExecutionRecords', []);
      const existingIdx = records.findIndex((r) => r.assignmentId === asg.id && r.templateId === tpl.id);
      if (existingIdx >= 0 && records[existingIdx].snapshotLocked) {
        throw new QueueEngineError(409, 'SOP_SNAPSHOT_LOCKED', 'SOP yang telah selesai & dikunci tidak dapat diubah.');
      }

      const missingMandatory = input.completed && input.checks.some((c) => c.mandatory && !c.checked);
      if (missingMandatory) {
        throw new QueueEngineError(400, 'SOP_MANDATORY_INCOMPLETE', 'Semua poin wajib checklist SOP harus dicentang sebelum diselesaikan.');
      }

      const exec: SopExecutionRecord = {
        id: existingIdx >= 0 ? records[existingIdx].id : generateId('sopexec'),
        templateId: tpl.id,
        templateVersion: tpl.version,
        orderId: asg.orderId,
        shoeId: asg.shoeId,
        shoeCode: asg.shoeCode,
        assignmentId: asg.id,
        stageCode: asg.stageCode,
        technicianId: asg.technicianId || actor.id,
        technicianName: asg.technicianName || actor.displayName,
        checks: input.checks,
        completed: input.completed,
        completedAt: input.completed ? now : null,
        qcVerified: existingIdx >= 0 ? records[existingIdx].qcVerified : false,
        snapshotLocked: input.completed,
        createdAt: existingIdx >= 0 ? records[existingIdx].createdAt : now,
      };
      const next = existingIdx >= 0 ? records.map((r, i) => (i === existingIdx ? exec : r)) : [exec, ...records];
      this.setKv('sopExecutionRecords', next, now);
      return this.getFullSnapshot();
    });
  }

  verifySopExecutionQc(actorId: string | undefined, executionId: string): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const records = this.getKv<SopExecutionRecord[]>('sopExecutionRecords', []);
      const idx = records.findIndex((r) => r.id === executionId);
      if (idx < 0) throw new QueueEngineError(404, 'SOP_EXEC_NOT_FOUND', 'Eksekusi SOP tidak ditemukan.');
      records[idx] = {
        ...records[idx],
        qcVerified: true,
        qcVerifiedById: actor.id,
        qcVerifiedByName: actor.displayName,
        qcVerifiedAt: now,
        snapshotLocked: true,
      };
      this.setKv('sopExecutionRecords', records, now);
      return this.getFullSnapshot();
    });
  }

  createDeliveryJob(
    actorId: string | undefined,
    input: {
      orderId: string;
      pickupAddress: string;
      deliveryAddress: string;
      zoneLabel?: string;
      courierType: DeliveryCourierType;
      courierName: string;
      courierPhone?: string;
      deliveryFeeRp: number;
      scheduledAtMillis?: number;
    }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const orderRow = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(input.orderId) as { data_json: string } | undefined;
      if (!orderRow) throw new QueueEngineError(404, 'ORDER_NOT_FOUND', 'Order tidak ditemukan.');
      const order = JSON.parse(orderRow.data_json) as Order;
      const now = Date.now();
      const jobs = this.getKv<DeliveryJob[]>('deliveryJobs', []);
      const initialStatus: DeliveryJobStatus = input.scheduledAtMillis ? 'SCHEDULED' : 'REQUESTED';
      const initialHistory: DeliveryStatusHistoryItem[] = [
        {
          status: initialStatus,
          timestamp: now,
          actorName: actor.displayName,
          notes: input.zoneLabel?.trim() ? `Zona ${input.zoneLabel.trim()}` : 'Jadwal pickup/delivery dibuat',
        },
      ];
      const job: DeliveryJob = {
        id: generateId('dlv'),
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId ?? null,
        customerName: order.customerName,
        pickupAddress: input.pickupAddress.trim() || '-',
        deliveryAddress: input.deliveryAddress.trim() || '-',
        zoneLabel: input.zoneLabel?.trim() || null,
        courierType: input.courierType,
        courierName: input.courierName.trim() || 'Kurir Internal',
        courierPhone: input.courierPhone?.trim() || null,
        trackingCode: `TRK-${order.orderNumber}-${String(jobs.length + 1).padStart(3, '0')}`,
        deliveryFeeRp: Math.max(0, Math.round(Number(input.deliveryFeeRp) || 0)),
        status: initialStatus,
        statusHistory: initialHistory,
        scheduledAtMillis: input.scheduledAtMillis ?? null,
        updatedByName: actor.displayName,
        createdAt: now,
        updatedAt: now,
      };
      this.setKv('deliveryJobs', [job, ...jobs], now);
      this.insertAuditLog(actor, 'CREATE_DELIVERY_JOB', 'DeliveryJob', job.id, `Pengiriman ${job.trackingCode} (${order.orderNumber})`);
      return this.getFullSnapshot();
    });
  }

  updateDeliveryJobStatus(
    actorId: string | undefined,
    jobId: string,
    input: { status: DeliveryJobStatus; proofNotes?: string; failureReason?: string }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const jobs = this.getKv<DeliveryJob[]>('deliveryJobs', []);
      const idx = jobs.findIndex((j) => j.id === jobId);
      if (idx < 0) throw new QueueEngineError(404, 'DELIVERY_NOT_FOUND', 'Jadwal antar-jemput tidak ditemukan.');
      const cur = jobs[idx];
      if (cur.status === 'DELIVERED' || cur.status === 'CANCELLED') {
        throw new QueueEngineError(409, 'DELIVERY_TERMINAL', `Pengiriman sudah berstatus final (${cur.status}).`);
      }
      const existingHistory = cur.statusHistory ?? [
        {
          status: cur.status,
          timestamp: cur.createdAt,
          actorName: cur.updatedByName || 'System',
          notes: 'Status awal',
        },
      ];
      const nextHistory: DeliveryStatusHistoryItem[] = [
        ...existingHistory,
        {
          status: input.status,
          timestamp: now,
          actorName: actor.displayName,
          notes: input.failureReason?.trim() || input.proofNotes?.trim() || null,
        },
      ];
      const next: DeliveryJob = {
        ...cur,
        status: input.status,
        statusHistory: nextHistory,
        pickedUpAtMillis: input.status === 'PICKED_UP' ? (cur.pickedUpAtMillis ?? now) : cur.pickedUpAtMillis,
        deliveredAtMillis: input.status === 'DELIVERED' ? now : cur.deliveredAtMillis,
        proofNotes: input.proofNotes?.trim() || cur.proofNotes || null,
        failureReason: input.status === 'FAILED' ? (input.failureReason?.trim() || cur.failureReason || 'Gagal antar') : (input.failureReason?.trim() || cur.failureReason || null),
        updatedByName: actor.displayName,
        updatedAt: now,
      };
      jobs[idx] = next;
      this.setKv('deliveryJobs', jobs, now);
      if (next.status === 'DELIVERED') {
        this.recordOutboxEvent('DELIVERY_COMPLETED', next.id, `dlv_done:${next.id}`, `Delivered ${next.orderNumber}`, now);
      }
      this.insertAuditLog(actor, 'UPDATE_DELIVERY_STATUS', 'DeliveryJob', next.id, `${next.trackingCode} -> ${next.status}`);
      return this.getFullSnapshot();
    });
  }

  updateLoyaltyConfig(actorId: string | undefined, patch: Partial<LoyaltyConfig>): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const cur = this.getKv<LoyaltyConfig>('loyaltyConfig', this.defaultLoyaltyConfig(now));
      const next: LoyaltyConfig = { ...cur, ...patch, updatedAt: now };
      this.setKv('loyaltyConfig', next, now);
      this.insertAuditLog(actor, 'UPDATE_LOYALTY_CONFIG', 'LoyaltyConfig', 'loyalty', 'Konfigurasi loyalty & membership diperbarui');
      return this.getFullSnapshot();
    });
  }

  adjustOrRedeemLoyaltyPoints(
    actorId: string | undefined,
    input: { customerId: string; mode: 'OWNER_ADJUST' | 'REDEEM'; pointsDelta: number; notes: string }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const loyCfg = this.getKv<LoyaltyConfig>('loyaltyConfig', this.defaultLoyaltyConfig(now));
      const customers = this.getKv<Customer[]>('customers', []);
      const cust = customers.find((c) => c.id === input.customerId);
      if (!cust) throw new QueueEngineError(404, 'CUSTOMER_NOT_FOUND', 'Pelanggan tidak ditemukan.');

      const memberships = this.getKv<CustomerMembership[]>('customerMemberships', []);
      const idx = memberships.findIndex((m) => m.customerId === cust.id);
      const cur: CustomerMembership =
        idx >= 0
          ? memberships[idx]
          : {
              customerId: cust.id,
              customerName: cust.name,
              tier: 'REGULAR',
              pointsBalance: 0,
              lifetimePointsEarned: 0,
              lifetimePointsRedeemed: 0,
              updatedAt: now,
            };

      const rawDelta = Math.round(Number(input.pointsDelta) || 0);
      const effectiveDelta = input.mode === 'REDEEM' ? -Math.abs(rawDelta) : rawDelta;
      if (effectiveDelta === 0) throw new QueueEngineError(400, 'INVALID_POINTS', 'Jumlah poin tidak boleh 0.');
      if (cur.pointsBalance + effectiveDelta < 0) {
        throw new QueueEngineError(400, 'INSUFFICIENT_POINTS', `Saldo poin (${cur.pointsBalance}) tidak cukup untuk pengurangan/penukaran.`);
      }

      const nextBalance = cur.pointsBalance + effectiveDelta;
      const nextLifetimeEarned = effectiveDelta > 0 ? cur.lifetimePointsEarned + effectiveDelta : cur.lifetimePointsEarned;
      const nextLifetimeRedeemed = input.mode === 'REDEEM' ? cur.lifetimePointsRedeemed + Math.abs(effectiveDelta) : cur.lifetimePointsRedeemed;

      const nextMember: CustomerMembership = {
        ...cur,
        pointsBalance: nextBalance,
        lifetimePointsEarned: nextLifetimeEarned,
        lifetimePointsRedeemed: nextLifetimeRedeemed,
        tier: resolveLoyaltyTier(nextLifetimeEarned, loyCfg),
        updatedAt: now,
      };
      this.setKv('customerMemberships', idx >= 0 ? memberships.map((m, i) => (i === idx ? nextMember : m)) : [nextMember, ...memberships], now);

      const txs = this.getKv<LoyaltyTransaction[]>('loyaltyTransactions', []);
      this.setKv(
        'loyaltyTransactions',
        [
          {
            id: generateId('ltx'),
            customerId: cust.id,
            txType: input.mode,
            pointsDelta: effectiveDelta,
            balanceAfter: nextBalance,
            notes: input.notes?.trim() || input.mode,
            idempotencyKey: generateId('loy_manual'),
            actorName: actor.displayName,
            createdAt: now,
          },
          ...txs,
        ],
        now
      );
      this.insertAuditLog(actor, input.mode, 'CustomerMembership', cust.id, `${cust.name}: ${effectiveDelta > 0 ? '+' : ''}${effectiveDelta} poin`);
      return this.getFullSnapshot();
    });
  }

  createCustomerFeedback(
    actorId: string | undefined,
    input: {
      orderId: string;
      rating: number;
      reviewText: string;
      complaintCategory: FeedbackComplaintCategory;
    }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    const rating = Math.min(5, Math.max(1, Math.round(Number(input.rating) || 5)));
    return this.runTx(() => {
      const orderRow = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(input.orderId) as { data_json: string } | undefined;
      if (!orderRow) throw new QueueEngineError(404, 'ORDER_NOT_FOUND', 'Order tidak ditemukan.');
      const order = JSON.parse(orderRow.data_json) as Order;
      const now = Date.now();
      const list = this.getKv<CustomerFeedback[]>('customerFeedback', []);
      const fb: CustomerFeedback = {
        id: generateId('fb'),
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId ?? null,
        customerName: order.customerName,
        rating,
        reviewText: input.reviewText?.trim() || '-',
        complaintCategory: input.complaintCategory || 'NONE',
        status: rating <= 2 ? 'ESCALATED' : 'NEW',
        createdAt: now,
        updatedAt: now,
      };
      this.setKv('customerFeedback', [fb, ...list], now);
      this.insertAuditLog(actor, 'CREATE_FEEDBACK', 'CustomerFeedback', fb.id, `Rating ${rating}/5 untuk ${order.orderNumber}`);
      return this.getFullSnapshot();
    });
  }

  moderateCustomerFeedback(
    actorId: string | undefined,
    feedbackId: string,
    input: { status: FeedbackResolutionStatus; adminResponse?: string; internalNotes?: string }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const list = this.getKv<CustomerFeedback[]>('customerFeedback', []);
      const idx = list.findIndex((f) => f.id === feedbackId);
      if (idx < 0) throw new QueueEngineError(404, 'FEEDBACK_NOT_FOUND', 'Feedback tidak ditemukan.');
      list[idx] = {
        ...list[idx],
        status: input.status,
        adminResponse: input.adminResponse !== undefined ? (input.adminResponse.trim() || null) : list[idx].adminResponse,
        internalNotes: input.internalNotes !== undefined ? (input.internalNotes.trim() || null) : list[idx].internalNotes,
        moderatedByName: actor.displayName,
        moderatedAt: now,
        updatedAt: now,
      };
      this.setKv('customerFeedback', list, now);
      this.insertAuditLog(actor, 'MODERATE_FEEDBACK', 'CustomerFeedback', feedbackId, `Status ulasan ${list[idx].orderNumber} -> ${input.status}`);
      return this.getFullSnapshot();
    });
  }

  createReferralRecord(
    actorId: string | undefined,
    input: {
      referrerCustomerId: string;
      referredPhone?: string;
      referredName?: string;
      minQualifyingOrderRp?: number;
      referrerRewardRp?: number;
      referredRewardRp?: number;
    }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const customers = this.getKv<Customer[]>('customers', []);
      const referrer = customers.find((c) => c.id === input.referrerCustomerId);
      if (!referrer) throw new QueueEngineError(404, 'CUSTOMER_NOT_FOUND', 'Pelanggan pengajak (referrer) tidak ditemukan.');
      const cleanRefPhone = (input.referredPhone || '').trim();
      if (cleanRefPhone && referrer.phone && cleanRefPhone === referrer.phone.trim()) {
        throw new QueueEngineError(400, 'SELF_REFERRAL_FORBIDDEN', 'Self-referral (nomor HP sama dengan pengajak) tidak diperbolehkan.');
      }

      const list = this.getKv<ReferralRecord[]>('referralRecords', []);
      const code = `REF-${referrer.customerCode.replace(/[^A-Z0-9]/gi, '').slice(-4)}-${String(list.length + 101)}`;
      const rec: ReferralRecord = {
        id: generateId('ref'),
        referralCode: code,
        referrerCustomerId: referrer.id,
        referrerName: referrer.name,
        referrerPhone: referrer.phone,
        referredPhone: cleanRefPhone || null,
        referredName: input.referredName?.trim() || null,
        minQualifyingOrderRp: Math.max(0, Math.round(input.minQualifyingOrderRp ?? 75_000)),
        referrerRewardRp: Math.max(0, Math.round(input.referrerRewardRp ?? 15_000)),
        referredRewardRp: Math.max(0, Math.round(input.referredRewardRp ?? 15_000)),
        status: cleanRefPhone ? 'REGISTERED' : 'CREATED',
        createdAt: now,
        updatedAt: now,
      };
      this.setKv('referralRecords', [rec, ...list], now);
      this.insertAuditLog(actor, 'CREATE_REFERRAL', 'ReferralRecord', rec.id, `Kode referral ${rec.referralCode} dibuat untuk ${referrer.name}`);
      return this.getFullSnapshot();
    });
  }

  rewardOrRejectReferral(
    actorId: string | undefined,
    referralId: string,
    action: 'REWARD' | 'REJECT',
    reason?: string
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const list = this.getKv<ReferralRecord[]>('referralRecords', []);
      const idx = list.findIndex((r) => r.id === referralId);
      if (idx < 0) throw new QueueEngineError(404, 'REFERRAL_NOT_FOUND', 'Data referral tidak ditemukan.');
      const cur = list[idx];
      if (action === 'REWARD') {
        if (cur.status === 'REWARDED') {
          throw new QueueEngineError(409, 'DUPLICATE_REWARD_BLOCKED', 'Reward referral ini sudah pernah diberikan sebelumnya.');
        }
        if (cur.status !== 'QUALIFIED') {
          throw new QueueEngineError(400, 'REFERRAL_NOT_QUALIFIED', 'Reward hanya dapat dicairkan setelah referral berstatus QUALIFIED (order lunas).');
        }
        list[idx] = {
          ...cur,
          status: 'REWARDED',
          rewardIdempotencyKey: `ref_rwd:${cur.id}`,
          rewardedAt: now,
          updatedAt: now,
        };
      } else {
        list[idx] = {
          ...cur,
          status: 'REJECTED',
          rejectionReason: reason?.trim() || 'Ditolak oleh Owner',
          updatedAt: now,
        };
      }
      this.setKv('referralRecords', list, now);
      this.insertAuditLog(actor, `REFERRAL_${action}`, 'ReferralRecord', referralId, `${cur.referralCode} -> ${list[idx].status}`);
      return this.getFullSnapshot();
    });
  }

  scanAndStoreAnomalies(actorId: string | undefined): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const existing = this.getKv<AnomalyAlert[]>('anomalyAlerts', []);
      const detected = detectFinancialAnomalies({
        orders: (this.db.prepare('SELECT data_json FROM orders').all() as Array<{ data_json: string }>).map((r) => JSON.parse(r.data_json) as Order),
        paymentTransactions: this.getKv('paymentTransactions', []),
        operatingExpenses: this.getKv('operatingExpenses', []),
        payrolls: this.getKv('payrolls', []),
        materialConsumption: this.getKv('materialConsumptionRecords', []),
        existingAlerts: existing,
        now,
      });
      this.setKv('anomalyAlerts', detected, now);
      this.insertAuditLog(actor, 'SCAN_ANOMALIES', 'AnomalyAlert', 'scan', `Pemindaian anomali keuangan selesai (${detected.length} temuan total)`);
      return this.getFullSnapshot();
    });
  }

  updateAnomalyStatus(
    actorId: string | undefined,
    anomalyId: string,
    input: { status: AnomalyAlertStatus; investigationNotes?: string }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const list = this.getKv<AnomalyAlert[]>('anomalyAlerts', []);
      const idx = list.findIndex((a) => a.id === anomalyId);
      if (idx < 0) throw new QueueEngineError(404, 'ANOMALY_NOT_FOUND', 'Alert anomali tidak ditemukan.');
      list[idx] = {
        ...list[idx],
        status: input.status,
        investigationNotes: input.investigationNotes?.trim() || list[idx].investigationNotes || null,
        reviewedByName: actor.displayName,
        reviewedAt: now,
      };
      this.setKv('anomalyAlerts', list, now);
      this.insertAuditLog(actor, 'UPDATE_ANOMALY_STATUS', 'AnomalyAlert', anomalyId, `${list[idx].title} -> ${input.status}`);
      return this.getFullSnapshot();
    });
  }

  saveAiShoeAssessment(actorId: string | undefined, assessment: AiShoeAssessment): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const list = this.getKv<AiShoeAssessment[]>('aiAssessments', []);
      this.setKv('aiAssessments', [assessment, ...list].slice(0, 100), now);
      this.insertAuditLog(actor, 'AI_SHOE_ASSESSMENT', 'AiShoeAssessment', assessment.id, `AI Assessment ${assessment.brandHint} (menunggu verifikasi manusia)`);
      return this.getFullSnapshot();
    });
  }

  approveAiShoeAssessment(
    actorId: string | undefined,
    assessmentId: string,
    input: { humanVerified: boolean; pricingApproved: boolean; humanNotes?: string }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const list = this.getKv<AiShoeAssessment[]>('aiAssessments', []);
      const idx = list.findIndex((a) => a.id === assessmentId);
      if (idx < 0) throw new QueueEngineError(404, 'ASSESSMENT_NOT_FOUND', 'Data assessment AI tidak ditemukan.');
      if (input.pricingApproved && !input.humanVerified) {
        throw new QueueEngineError(400, 'HUMAN_VERIFICATION_REQUIRED', 'Verifikasi kondisi fisik wajib dicentang sebelum menyetujui estimasi harga.');
      }
      list[idx] = {
        ...list[idx],
        humanVerified: Boolean(input.humanVerified),
        pricingApproved: Boolean(input.pricingApproved),
        humanNotes: input.humanNotes?.trim() || list[idx].humanNotes || null,
        verifiedByName: actor.displayName,
        verifiedAt: now,
      };
      this.setKv('aiAssessments', list, now);
      this.insertAuditLog(actor, 'APPROVE_AI_ASSESSMENT', 'AiShoeAssessment', assessmentId, `Verifikasi Owner (${list[idx].brandHint})`);
      return this.getFullSnapshot();
    });
  }

  // =========================================================================
  // RESHOES AI MARKETING INTELLIGENCE AGENT (STRICTLY OWNER-ONLY)
  // =========================================================================

  defaultMarketingAgentSettings(now = Date.now()): MarketingAgentSettings {
    return {
      webResearchEnabled: true,
      searchProvider: 'GEMINI_GOOGLE_SEARCH',
      allowedSourceDomains: [],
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
    };
  }

  getMarketingAgentSettings(actorId: string | undefined): MarketingAgentSettings {
    this.requireOwner(actorId);
    return this.getKv('marketingAgentSettings', this.defaultMarketingAgentSettings());
  }

  updateMarketingAgentSettings(
    actorId: string | undefined,
    patch: Partial<MarketingAgentSettings>
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const current = this.getKv('marketingAgentSettings', this.defaultMarketingAgentSettings(now));
      const allowedDomains = Array.isArray(patch.allowedSourceDomains)
        ? patch.allowedSourceDomains
            .map((d) => String(d ?? '').trim().toLowerCase())
            .filter((d) => d.length > 2 && /^[a-z0-9.-]+$/.test(d))
            .slice(0, 40)
        : current.allowedSourceDomains;
      const webEnabled = typeof patch.webResearchEnabled === 'boolean' ? patch.webResearchEnabled : current.webResearchEnabled;
      const next: MarketingAgentSettings = {
        ...current,
        webResearchEnabled: webEnabled,
        searchProvider: webEnabled
          ? patch.searchProvider === 'DISABLED'
            ? 'GEMINI_GOOGLE_SEARCH'
            : (patch.searchProvider ?? current.searchProvider)
          : 'DISABLED',
        allowedSourceDomains: allowedDomains,
        marketRegion: patch.marketRegion?.trim() || current.marketRegion || 'Banjarbaru & Kalimantan Selatan',
        scheduleDailyEnabled:
          typeof patch.scheduleDailyEnabled === 'boolean' ? patch.scheduleDailyEnabled : current.scheduleDailyEnabled,
        scheduleWeeklyEnabled:
          typeof patch.scheduleWeeklyEnabled === 'boolean' ? patch.scheduleWeeklyEnabled : current.scheduleWeeklyEnabled,
        scheduleMonthlyEnabled:
          typeof patch.scheduleMonthlyEnabled === 'boolean'
            ? patch.scheduleMonthlyEnabled
            : current.scheduleMonthlyEnabled,
        autoTriggerScansEnabled:
          typeof patch.autoTriggerScansEnabled === 'boolean'
            ? patch.autoTriggerScansEnabled
            : current.autoTriggerScansEnabled,
        minPredictiveDaysCoverage: Math.max(
          7,
          Math.min(90, Math.round(Number(patch.minPredictiveDaysCoverage ?? current.minPredictiveDaysCoverage) || 14))
        ),
        minPredictiveOrdersCount: Math.max(
          5,
          Math.min(200, Math.round(Number(patch.minPredictiveOrdersCount ?? current.minPredictiveOrdersCount) || 10))
        ),
        piiMaskingEnabled:
          typeof patch.piiMaskingEnabled === 'boolean' ? patch.piiMaskingEnabled : current.piiMaskingEnabled,
        dataRetentionDays: Math.max(
          30,
          Math.min(730, Math.round(Number(patch.dataRetentionDays ?? current.dataRetentionDays) || 180))
        ),
        updatedById: actor.id,
        updatedAt: now,
      };
      this.setKv('marketingAgentSettings', next, now);
      const logs = this.getKv<MarketingAgentLog[]>('marketingAgentLogs', []);
      this.setKv(
        'marketingAgentLogs',
        [
          {
            id: generateId('mlog'),
            jobId: null,
            actorId: actor.id,
            actorName: actor.displayName,
            action: 'MKT_UPDATE_SETTINGS',
            status: 'SUCCESS',
            message: `Pengaturan Marketing Agent diperbarui (Web=${next.webResearchEnabled ? 'ON' : 'OFF'}, Region=${next.marketRegion})`,
            createdAt: now,
          },
          ...logs,
        ].slice(0, 120),
        now
      );
      this.insertAuditLog(actor, 'MKT_UPDATE_SETTINGS', 'MarketingAgentSettings', 'default', `Region=${next.marketRegion}, Web=${next.webResearchEnabled}`);
      return this.getFullSnapshot();
    });
  }

  saveMarketingResearchBundle(
    actorId: string | undefined,
    bundle: {
      job: MarketingResearchJob;
      sources: MarketingResearchSource[];
      report: MarketingReport;
      insights: MarketingInsight[];
      recommendations: MarketingRecommendation[];
      starterCampaigns?: MarketingCampaignDraft[];
      log: MarketingAgentLog;
    }
  ): { snapshot: ServerStateSnapshot; deduplicated: boolean; existingReportId?: string } {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const jobs = this.getKv<MarketingResearchJob[]>('marketingResearchJobs', []);
      const existingDup = jobs.find(
        (j) => j.idempotencyKey === bundle.job.idempotencyKey && now - j.createdAt < 120_000
      );
      const reports = this.getKv<MarketingReport[]>('marketingReports', []);
      if (existingDup) {
        const existingReport = reports.find((r) => r.jobId === existingDup.id);
        return {
          snapshot: this.getFullSnapshot(),
          deduplicated: true,
          existingReportId: existingReport?.id,
        };
      }

      const sources = this.getKv<MarketingResearchSource[]>('marketingResearchSources', []);
      const insights = this.getKv<MarketingInsight[]>('marketingInsights', []);
      const recommendations = this.getKv<MarketingRecommendation[]>('marketingRecommendations', []);
      const campaigns = this.getKv<MarketingCampaignDraft[]>('marketingCampaigns', []);
      const logs = this.getKv<MarketingAgentLog[]>('marketingAgentLogs', []);

      const settings = this.getKv('marketingAgentSettings', this.defaultMarketingAgentSettings(now));
      const cutoff = now - settings.dataRetentionDays * 86_400_000;
      const keepRecent = <T extends { createdAt: number }>(rows: T[], maxItems: number) =>
        rows.filter((r) => r.createdAt >= cutoff).slice(0, maxItems);

      this.setKv('marketingResearchJobs', keepRecent([bundle.job, ...jobs], 60), now);
      this.setKv('marketingResearchSources', [...bundle.sources, ...sources].slice(0, 180), now);
      this.setKv('marketingReports', keepRecent([bundle.report, ...reports], 50), now);
      this.setKv('marketingInsights', keepRecent([...bundle.insights, ...insights], 200), now);

      // Deduplicate recommendations with identical normalized title when still pending
      const existingPendingTitles = new Set(
        recommendations
          .filter((r) => r.status === 'NEED_OWNER_APPROVAL' || r.status === 'PROPOSED' || r.status === 'APPROVED')
          .map((r) => r.title.trim().toLowerCase())
      );
      const freshRecs = bundle.recommendations.filter(
        (r) => !existingPendingTitles.has(r.title.trim().toLowerCase())
      );
      this.setKv('marketingRecommendations', [...freshRecs, ...recommendations].slice(0, 120), now);

      if (bundle.starterCampaigns && bundle.starterCampaigns.length > 0) {
        const existingCampTitles = new Set(campaigns.map((c) => c.title.trim().toLowerCase()));
        const freshCamps = bundle.starterCampaigns.filter(
          (c) => !existingCampTitles.has(c.title.trim().toLowerCase())
        );
        if (freshCamps.length > 0) {
          this.setKv('marketingCampaigns', [...freshCamps, ...campaigns].slice(0, 80), now);
        }
      }

      this.setKv('marketingAgentLogs', [bundle.log, ...logs].slice(0, 150), now);
      this.insertAuditLog(
        actor,
        'MKT_RESEARCH_RUN',
        'MarketingResearchJob',
        bundle.job.id,
        `Riset "${bundle.job.focusTopic}" (${bundle.job.status}, ${freshRecs.length} rekomendasi baru)`
      );
      return {
        snapshot: this.getFullSnapshot(),
        deduplicated: false,
        existingReportId: bundle.report.id,
      };
    });
  }

  decideMarketingRecommendation(
    actorId: string | undefined,
    recId: string,
    input: { status: MarketingRecommendationStatus; ownerNotes?: string }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    const allowed: MarketingRecommendationStatus[] = [
      'PROPOSED',
      'NEED_OWNER_APPROVAL',
      'APPROVED',
      'REJECTED',
      'IN_PROGRESS',
      'IMPLEMENTED',
    ];
    if (!allowed.includes(input.status)) {
      throw new QueueEngineError(400, 'INVALID_STATUS', 'Status rekomendasi tidak valid.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const recs = this.getKv<MarketingRecommendation[]>('marketingRecommendations', []);
      const idx = recs.findIndex((r) => r.id === recId);
      if (idx < 0) throw new QueueEngineError(404, 'REC_NOT_FOUND', 'Rekomendasi marketing tidak ditemukan.');

      const current = recs[idx];
      const next: MarketingRecommendation = {
        ...current,
        status: input.status,
        ownerNotes: input.ownerNotes !== undefined ? input.ownerNotes.trim() || null : current.ownerNotes ?? null,
        decidedById: actor.id,
        decidedByName: actor.displayName,
        decidedAt: now,
        implementedAt: input.status === 'IMPLEMENTED' ? now : current.implementedAt ?? null,
        updatedAt: now,
      };
      const updated = recs.map((r, i) => (i === idx ? next : r));
      this.setKv('marketingRecommendations', updated, now);

      const logs = this.getKv<MarketingAgentLog[]>('marketingAgentLogs', []);
      this.setKv(
        'marketingAgentLogs',
        [
          {
            id: generateId('mlog'),
            jobId: null,
            actorId: actor.id,
            actorName: actor.displayName,
            action: 'MKT_DECIDE_RECOMMENDATION',
            status: 'SUCCESS',
            message: `${next.title} -> ${input.status}`,
            createdAt: now,
          },
          ...logs,
        ].slice(0, 150),
        now
      );
      this.insertAuditLog(actor, 'MKT_DECIDE_REC', 'MarketingRecommendation', recId, `${next.title} -> ${input.status}`);
      return this.getFullSnapshot();
    });
  }

  upsertMarketingCampaign(
    actorId: string | undefined,
    input: {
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
    }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    if (!input.title?.trim() || !input.copyText?.trim()) {
      throw new QueueEngineError(400, 'INVALID_CAMPAIGN', 'Judul dan materi pesan campaign wajib diisi.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const list = this.getKv<MarketingCampaignDraft[]>('marketingCampaigns', []);
      const idx = input.id ? list.findIndex((c) => c.id === input.id) : -1;
      const requestedStatus: MarketingCampaignStatus = input.status ?? (idx >= 0 ? list[idx].status : 'PENDING_OWNER_APPROVAL');
      const isApprovalStep = requestedStatus === 'APPROVED' || requestedStatus === 'ACTIVE';

      const saved: MarketingCampaignDraft =
        idx >= 0
          ? {
              ...list[idx],
              recommendationId:
                input.recommendationId !== undefined ? input.recommendationId : list[idx].recommendationId ?? null,
              title: input.title.trim(),
              channel: input.channel,
              targetSegment: input.targetSegment.trim() || list[idx].targetSegment,
              objective: input.objective.trim() || list[idx].objective,
              headline: input.headline.trim() || input.title.trim(),
              copyText: input.copyText.trim(),
              ctaText: input.ctaText.trim() || 'Hubungi Admin via WhatsApp',
              promoOffer: input.promoOffer !== undefined ? input.promoOffer?.trim() || null : list[idx].promoOffer ?? null,
              budgetRp: Math.max(0, Math.round(Number(input.budgetRp ?? list[idx].budgetRp ?? 0))),
              status: requestedStatus,
              ownerApprovedBy: isApprovalStep ? actor.displayName : list[idx].ownerApprovedBy ?? null,
              ownerApprovedAt: isApprovalStep ? list[idx].ownerApprovedAt ?? now : list[idx].ownerApprovedAt ?? null,
              notes: input.notes !== undefined ? input.notes?.trim() || null : list[idx].notes ?? null,
              updatedAt: now,
            }
          : {
              id: generateId('mcamp'),
              recommendationId: input.recommendationId ?? null,
              title: input.title.trim(),
              channel: input.channel,
              targetSegment: input.targetSegment.trim() || 'Repeat & Lokal Banjarbaru',
              objective: input.objective.trim() || 'Meningkatkan repeat order',
              headline: input.headline.trim() || input.title.trim(),
              copyText: input.copyText.trim(),
              ctaText: input.ctaText.trim() || 'Chat WhatsApp ReShoes Banjarbaru',
              promoOffer: input.promoOffer?.trim() || null,
              budgetRp: Math.max(0, Math.round(Number(input.budgetRp ?? 0))),
              status: requestedStatus,
              ownerApprovedBy: isApprovalStep ? actor.displayName : null,
              ownerApprovedAt: isApprovalStep ? now : null,
              notes: input.notes?.trim() || null,
              createdAt: now,
              updatedAt: now,
            };

      const next = idx >= 0 ? list.map((c, i) => (i === idx ? saved : c)) : [saved, ...list];
      this.setKv('marketingCampaigns', next.slice(0, 80), now);
      this.insertAuditLog(actor, 'MKT_UPSERT_CAMPAIGN', 'MarketingCampaign', saved.id, `${saved.title} [${saved.status}]`);
      return this.getFullSnapshot();
    });
  }

  upsertMarketingExperiment(
    actorId: string | undefined,
    input: {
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
    }
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    if (!input.title?.trim() || !input.hypothesis?.trim()) {
      throw new QueueEngineError(400, 'INVALID_EXPERIMENT', 'Judul dan hipotesis eksperimen wajib diisi.');
    }
    return this.runTx(() => {
      const now = Date.now();
      const list = this.getKv<MarketingExperiment[]>('marketingExperiments', []);
      const idx = input.id ? list.findIndex((e) => e.id === input.id) : -1;
      const nextStatus: MarketingExperimentStatus = input.status ?? (idx >= 0 ? list[idx].status : 'PLANNED');

      const saved: MarketingExperiment =
        idx >= 0
          ? {
              ...list[idx],
              campaignId: input.campaignId !== undefined ? input.campaignId : list[idx].campaignId ?? null,
              recommendationId:
                input.recommendationId !== undefined ? input.recommendationId : list[idx].recommendationId ?? null,
              title: input.title.trim(),
              hypothesis: input.hypothesis.trim(),
              metricTarget: input.metricTarget.trim() || list[idx].metricTarget,
              baselineValue: input.baselineValue.trim() || list[idx].baselineValue,
              targetValue: input.targetValue.trim() || list[idx].targetValue,
              actualValue: input.actualValue !== undefined ? input.actualValue?.trim() || null : list[idx].actualValue ?? null,
              sampleSize: Math.max(0, Math.round(Number(input.sampleSize ?? list[idx].sampleSize ?? 0))),
              status: nextStatus,
              startDateMillis:
                nextStatus === 'RUNNING' && !list[idx].startDateMillis ? now : list[idx].startDateMillis ?? null,
              endDateMillis:
                nextStatus === 'WON' || nextStatus === 'LOST' || nextStatus === 'INCONCLUSIVE'
                  ? list[idx].endDateMillis ?? now
                  : list[idx].endDateMillis ?? null,
              learnings: input.learnings !== undefined ? input.learnings?.trim() || null : list[idx].learnings ?? null,
              updatedAt: now,
            }
          : {
              id: generateId('mexp'),
              campaignId: input.campaignId ?? null,
              recommendationId: input.recommendationId ?? null,
              title: input.title.trim(),
              hypothesis: input.hypothesis.trim(),
              metricTarget: input.metricTarget.trim() || 'Repeat Order Rate (%)',
              baselineValue: input.baselineValue.trim() || '-',
              targetValue: input.targetValue.trim() || '-',
              actualValue: input.actualValue?.trim() || null,
              sampleSize: Math.max(0, Math.round(Number(input.sampleSize ?? 0))),
              startDateMillis: nextStatus === 'RUNNING' ? now : null,
              endDateMillis: null,
              status: nextStatus,
              learnings: input.learnings?.trim() || null,
              createdAt: now,
              updatedAt: now,
            };

      const next = idx >= 0 ? list.map((e, i) => (i === idx ? saved : e)) : [saved, ...list];
      this.setKv('marketingExperiments', next.slice(0, 80), now);
      this.insertAuditLog(actor, 'MKT_UPSERT_EXPERIMENT', 'MarketingExperiment', saved.id, `${saved.title} [${saved.status}]`);
      return this.getFullSnapshot();
    });
  }

  recordMarketingSourceVerification(
    actorId: string | undefined,
    source: MarketingResearchSource,
    verificationStatus: MarketingSourceVerificationStatus,
    notes?: string | null
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const sources = this.getKv<MarketingResearchSource[]>('marketingResearchSources', []);
      const idx = sources.findIndex((s) => s.id === source.id || (source.url && s.url === source.url));
      const updatedSource: MarketingResearchSource = {
        ...source,
        verificationStatus,
        accessedAt: now,
        relevanceNotes: notes !== undefined ? notes : source.relevanceNotes ?? null,
      };
      const next =
        idx >= 0
          ? sources.map((s, i) => (i === idx ? updatedSource : s))
          : [updatedSource, ...sources].slice(0, 180);
      this.setKv('marketingResearchSources', next, now);
      this.insertAuditLog(actor, 'MKT_VERIFY_SOURCE', 'MarketingResearchSource', updatedSource.id, `${updatedSource.url ?? updatedSource.title} -> ${verificationStatus}`);
      return this.getFullSnapshot();
    });
  }

  appendMarketingLog(
    actorId: string | undefined,
    entry: Omit<MarketingAgentLog, 'id' | 'actorId' | 'actorName' | 'createdAt'>
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const logs = this.getKv<MarketingAgentLog[]>('marketingAgentLogs', []);
      const item: MarketingAgentLog = {
        id: generateId('mlog'),
        jobId: entry.jobId ?? null,
        actorId: actor.id,
        actorName: actor.displayName,
        action: entry.action,
        status: entry.status,
        message: entry.message,
        createdAt: now,
      };
      this.setKv('marketingAgentLogs', [item, ...logs].slice(0, 150), now);
      return this.getFullSnapshot();
    });
  }

  getMarketingEconomicAnalyses(actorId: string | undefined): MarketingEconomicFrameworkReport[] {
    this.requireOwner(actorId);
    return this.getKv<MarketingEconomicFrameworkReport[]>('marketingEconomicAnalyses', []);
  }

  saveMarketingEconomicAnalysis(
    actorId: string | undefined,
    report: MarketingEconomicFrameworkReport
  ): ServerStateSnapshot {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const existing = this.getKv<MarketingEconomicFrameworkReport[]>('marketingEconomicAnalyses', []);
      const idx = existing.findIndex((r) => r.id === report.id);
      const next =
        idx >= 0
          ? existing.map((r, i) => (i === idx ? report : r))
          : [report, ...existing].slice(0, 12);
      this.setKv('marketingEconomicAnalyses', next, now);

      const logs = this.getKv<MarketingAgentLog[]>('marketingAgentLogs', []);
      const logItem: MarketingAgentLog = {
        id: generateId('mlog'),
        jobId: report.id,
        actorId: actor.id,
        actorName: actor.displayName,
        action: 'MKT_ECONOMIC_FRAMEWORK_RUN',
        status: 'SUCCESS',
        message: `Riset Ekonomi & Framework 7P (${report.regionFocus} • ${report.periodLabel}) tersimpan dengan ${report.economicIndicators.length} indikator ekonomi dan ${report.strategicInsights.length} strategic insights.`,
        createdAt: now,
      };
      this.setKv('marketingAgentLogs', [logItem, ...logs].slice(0, 150), now);
      this.insertAuditLog(
        actor,
        'MKT_ECONOMIC_FRAMEWORK_RUN',
        'MarketingEconomicFrameworkReport',
        report.id,
        `${report.regionFocus} (${report.periodLabel})`
      );
      return this.getFullSnapshot();
    });
  }

  // =========================================================================
  // ALL-ROLE COMPANY SOP DOCUMENT LIBRARY (GOOGLE DRIVE BACKED)
  // =========================================================================

  listSopLibraryDocuments(actorId: string | undefined): SopLibraryDocument[] {
    this.requireActor(actorId);
    const docs = this.getKv<SopLibraryDocument[]>('sopDocuments', []);
    return [...docs].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  upsertSopLibraryDocument(
    actorId: string | undefined,
    input: SopLibraryDocumentInput
  ): { document: SopLibraryDocument; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    const title = String(input?.title ?? '').trim().slice(0, 180);
    if (!title) {
      throw new QueueEngineError(400, 'INVALID_SOP_TITLE', 'Judul SOP wajib diisi.');
    }

    const parsedDrive = parseAndValidateGoogleDriveUrl(String(input?.driveUrl ?? ''));
    if (!parsedDrive.valid) {
      throw new QueueEngineError(
        400,
        'INVALID_GDRIVE_URL',
        parsedDrive.error || 'Link Google Drive tidak valid.'
      );
    }

    const validCategories = new Set<SopDocumentCategory>([
      'OPERASIONAL',
      'QC_KUALITAS',
      'KASIR_POS',
      'LAYANAN_PELANGGAN',
      'KEUANGAN_ADMIN',
      'UMUM_K3',
    ]);
    const category: SopDocumentCategory = validCategories.has(input.category)
      ? input.category
      : 'OPERASIONAL';

    const validTargetRoles = new Set<string>([
      'ALL',
      'OWNER',
      'ADMIN',
      'QC_INSPECTOR',
      'TECHNICIAN',
    ]);
    const rawRoles: string[] = Array.isArray(input.targetRoles) ? input.targetRoles : ['ALL'];
    const filteredRoles = Array.from(
      new Set(rawRoles.filter((r): r is AppRole | 'ALL' => validTargetRoles.has(r)))
    );
    const targetRoles: Array<AppRole | 'ALL'> =
      filteredRoles.length === 0 || filteredRoles.includes('ALL') ? ['ALL'] : filteredRoles;

    const version = String(input.version ?? '').trim().slice(0, 32) || 'v1.0';
    const summary = String(input.summary ?? '').trim().slice(0, 1000);
    const fileName = input.fileName ? String(input.fileName).trim().slice(0, 180) : null;
    const mimeType = input.mimeType ? String(input.mimeType).trim().slice(0, 120) : null;

    return this.runTx(() => {
      const now = Date.now();
      const existingList = this.getKv<SopLibraryDocument[]>('sopDocuments', []);
      const existing = input.id ? existingList.find((d) => d.id === input.id) : undefined;

      const rawCode = String(input.code ?? '').trim().toUpperCase().slice(0, 40);
      const autoCodePrefix: Record<SopDocumentCategory, string> = {
        OPERASIONAL: 'SOP-OPS',
        QC_KUALITAS: 'SOP-QC',
        KASIR_POS: 'SOP-POS',
        LAYANAN_PELANGGAN: 'SOP-CS',
        KEUANGAN_ADMIN: 'SOP-ADM',
        UMUM_K3: 'SOP-UMUM',
      };
      const code =
        rawCode ||
        existing?.code ||
        `${autoCodePrefix[category]}-${String(existingList.length + 1).padStart(2, '0')}`;

      const saved: SopLibraryDocument = {
        id: existing ? existing.id : generateId('sopdoc'),
        code,
        title,
        category,
        targetRoles,
        version,
        summary,
        driveUrl: parsedDrive.canonicalUrl,
        driveFileId: parsedDrive.driveFileId,
        driveFileType: parsedDrive.driveFileType,
        previewUrl: parsedDrive.previewUrl,
        fileName: fileName ?? existing?.fileName ?? null,
        mimeType: mimeType ?? existing?.mimeType ?? null,
        createdById: existing ? existing.createdById : actor.id,
        createdByName: existing ? existing.createdByName : actor.displayName,
        createdByRole: existing ? existing.createdByRole : actor.role,
        updatedById: actor.id,
        updatedByName: actor.displayName,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
      };

      const nextList = existing
        ? existingList.map((d) => (d.id === existing.id ? saved : d))
        : [saved, ...existingList];

      this.setKv('sopDocuments', nextList, now);
      this.insertAuditLog(
        actor,
        existing ? 'UPDATE_SOP_LIBRARY_DOC' : 'CREATE_SOP_LIBRARY_DOC',
        'SopLibraryDocument',
        saved.id,
        `${saved.code} — ${saved.title} (${saved.version})`
      );
      return {
        document: saved,
        snapshot: this.getFullSnapshot(),
      };
    });
  }

  deleteSopLibraryDocument(
    actorId: string | undefined,
    docId: string
  ): { deletedId: string; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    const cleanId = String(docId ?? '').trim();
    if (!cleanId) {
      throw new QueueEngineError(400, 'INVALID_SOP_ID', 'ID dokumen SOP tidak valid.');
    }

    return this.runTx(() => {
      const now = Date.now();
      const existingList = this.getKv<SopLibraryDocument[]>('sopDocuments', []);
      const target = existingList.find((d) => d.id === cleanId);
      if (!target) {
        throw new QueueEngineError(404, 'SOP_DOC_NOT_FOUND', 'Dokumen SOP tidak ditemukan.');
      }
      const nextList = existingList.filter((d) => d.id !== cleanId);
      this.setKv('sopDocuments', nextList, now);
      this.insertAuditLog(
        actor,
        'DELETE_SOP_LIBRARY_DOC',
        'SopLibraryDocument',
        target.id,
        `Hapus SOP ${target.code} — ${target.title}`
      );
      return {
        deletedId: target.id,
        snapshot: this.getFullSnapshot(),
      };
    });
  }

  // =========================================================================
  // ATOMIC OPERATING EXPENSES (OPEX) & NON-OPERATIONAL FINANCIAL ENTRIES
  // =========================================================================

  upsertOperatingExpense(
    actorId: string | undefined,
    input: {
      id?: string;
      expenseDateMillis: number;
      categoryCode: OpexCategoryCode;
      categoryName?: string;
      title: string;
      description?: string | null;
      amountRp: number;
      paymentMethod?: string;
      vendorName?: string | null;
      paymentAccount?: string | null;
      receiptImageDataUrl?: string | null;
      status?: OpexStatus;
    }
  ): { expense: OperatingExpense; snapshot: ServerStateSnapshot } {
    const actor = this.requireManager(actorId);
    const title = String(input.title ?? '').trim().slice(0, 180);
    if (!title) {
      throw new QueueEngineError(400, 'OPEX_TITLE_REQUIRED', 'Judul biaya operasional (OPEX) wajib diisi.');
    }
    const amountRp = Math.round(Number(input.amountRp ?? 0));
    if (!Number.isFinite(amountRp) || amountRp <= 0) {
      throw new QueueEngineError(400, 'OPEX_AMOUNT_INVALID', 'Nominal OPEX wajib lebih besar dari Rp0.');
    }
    const validCat = OPEX_CATEGORIES.find((c) => c.code === input.categoryCode) ?? OPEX_CATEGORIES[0];
    const validStatus: OpexStatus =
      input.status === 'DRAFT' || input.status === 'REJECTED' ? input.status : 'APPROVED';
    const expenseDateMillis =
      Number.isFinite(Number(input.expenseDateMillis)) && Number(input.expenseDateMillis) > 0
        ? Math.round(Number(input.expenseDateMillis))
        : Date.now();

    return this.runTx(() => {
      const now = Date.now();
      const existingList = this.getKv<OperatingExpense[]>('operatingExpenses', []);
      const existing = input.id ? existingList.find((x) => x.id === input.id) : undefined;
      const saved: OperatingExpense = {
        id: existing ? existing.id : (input.id?.trim() || generateId('opex')),
        expenseDateMillis,
        categoryCode: validCat.code,
        categoryName: String(input.categoryName ?? '').trim() || validCat.label,
        title,
        description: input.description ? String(input.description).trim().slice(0, 800) || null : null,
        amountRp,
        paymentMethod: String(input.paymentMethod ?? '').trim() || 'Transfer Bank',
        vendorName: input.vendorName ? String(input.vendorName).trim().slice(0, 140) || null : null,
        paymentAccount: input.paymentAccount ? String(input.paymentAccount).trim().slice(0, 140) || null : null,
        receiptImageDataUrl:
          input.receiptImageDataUrl !== undefined
            ? input.receiptImageDataUrl ?? null
            : existing?.receiptImageDataUrl ?? null,
        status: validStatus,
        createdById: existing ? existing.createdById : actor.id,
        createdByName: existing ? existing.createdByName : actor.displayName,
        approvedById:
          validStatus === 'APPROVED'
            ? (existing?.approvedById ?? actor.id)
            : (existing?.approvedById ?? null),
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
      };
      const nextList = existing
        ? existingList.map((x) => (x.id === existing.id ? saved : x))
        : [saved, ...existingList];
      this.setKv('operatingExpenses', nextList, now);
      this.insertAuditLog(
        actor,
        existing ? 'UPDATE_OPEX' : 'SAVE_OPEX',
        'OperatingExpense',
        saved.id,
        `OPEX "${saved.title}" Rp${saved.amountRp.toLocaleString('id-ID')} (${saved.status})`
      );
      return {
        expense: saved,
        snapshot: this.getFullSnapshot(),
      };
    });
  }

  updateOperatingExpenseStatus(
    actorId: string | undefined,
    opexId: string,
    status: OpexStatus
  ): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    if (status !== 'DRAFT' && status !== 'APPROVED' && status !== 'REJECTED') {
      throw new QueueEngineError(400, 'OPEX_STATUS_INVALID', 'Status OPEX tidak valid.');
    }
    const cleanId = String(opexId ?? '').trim();
    return this.runTx(() => {
      const now = Date.now();
      const existingList = this.getKv<OperatingExpense[]>('operatingExpenses', []);
      const target = existingList.find((x) => x.id === cleanId);
      if (!target) {
        throw new QueueEngineError(404, 'OPEX_NOT_FOUND', 'Data OPEX tidak ditemukan.');
      }
      const nextList = existingList.map((x) =>
        x.id === cleanId
          ? {
              ...x,
              status,
              approvedById: status === 'APPROVED' ? actor.id : x.approvedById,
              updatedAt: now,
            }
          : x
      );
      this.setKv('operatingExpenses', nextList, now);
      this.insertAuditLog(
        actor,
        'UPDATE_OPEX_STATUS',
        'OperatingExpense',
        cleanId,
        `Status OPEX "${target.title}" -> ${status}`
      );
      return this.getFullSnapshot();
    });
  }

  deleteOperatingExpense(
    actorId: string | undefined,
    opexId: string
  ): { deletedId: string; snapshot: ServerStateSnapshot } {
    const actor = this.requireManager(actorId);
    const cleanId = String(opexId ?? '').trim();
    return this.runTx(() => {
      const now = Date.now();
      const existingList = this.getKv<OperatingExpense[]>('operatingExpenses', []);
      const target = existingList.find((x) => x.id === cleanId);
      if (!target) {
        throw new QueueEngineError(404, 'OPEX_NOT_FOUND', 'Catatan OPEX tidak ditemukan.');
      }
      const nextList = existingList.filter((x) => x.id !== cleanId);
      this.setKv('operatingExpenses', nextList, now);
      this.insertAuditLog(
        actor,
        'DELETE_OPEX',
        'OperatingExpense',
        cleanId,
        `Hapus OPEX "${target.title}" Rp${target.amountRp.toLocaleString('id-ID')}`
      );
      return {
        deletedId: cleanId,
        snapshot: this.getFullSnapshot(),
      };
    });
  }

  upsertOtherFinancialEntry(
    actorId: string | undefined,
    input: {
      id?: string;
      entryDateMillis: number;
      entryType: OtherFinancialType;
      title: string;
      notes?: string | null;
      amountRp: number;
    }
  ): { entry: OtherFinancialEntry; snapshot: ServerStateSnapshot } {
    const actor = this.requireManager(actorId);
    const title = String(input.title ?? '').trim().slice(0, 180);
    if (!title) {
      throw new QueueEngineError(400, 'OTHER_FIN_TITLE_REQUIRED', 'Keterangan/judul pos non-operasional wajib diisi.');
    }
    const amountRp = Math.round(Number(input.amountRp ?? 0));
    if (!Number.isFinite(amountRp) || amountRp <= 0) {
      throw new QueueEngineError(400, 'OTHER_FIN_AMOUNT_INVALID', 'Nominal pos non-operasional wajib > Rp0.');
    }
    const entryType: OtherFinancialType =
      input.entryType === 'OTHER_INCOME' || input.entryType === 'TAX_EXPENSE'
        ? input.entryType
        : 'OTHER_EXPENSE';
    const entryDateMillis =
      Number.isFinite(Number(input.entryDateMillis)) && Number(input.entryDateMillis) > 0
        ? Math.round(Number(input.entryDateMillis))
        : Date.now();

    return this.runTx(() => {
      const now = Date.now();
      const existingList = this.getKv<OtherFinancialEntry[]>('otherFinancialEntries', []);
      const existing = input.id ? existingList.find((x) => x.id === input.id) : undefined;
      const saved: OtherFinancialEntry = {
        id: existing ? existing.id : (input.id?.trim() || generateId('oth')),
        entryDateMillis,
        entryType,
        title,
        notes: input.notes ? String(input.notes).trim().slice(0, 800) || null : null,
        amountRp,
        createdById: existing ? existing.createdById : actor.id,
        createdByName: existing ? existing.createdByName : actor.displayName,
        createdAt: existing ? existing.createdAt : now,
      };
      const nextList = existing
        ? existingList.map((x) => (x.id === existing.id ? saved : x))
        : [saved, ...existingList];
      this.setKv('otherFinancialEntries', nextList, now);
      this.insertAuditLog(
        actor,
        existing ? 'UPDATE_OTHER_FINANCIAL' : 'SAVE_OTHER_FINANCIAL',
        'OtherFinancialEntry',
        saved.id,
        `${saved.entryType} "${saved.title}" Rp${saved.amountRp.toLocaleString('id-ID')}`
      );
      return {
        entry: saved,
        snapshot: this.getFullSnapshot(),
      };
    });
  }

  deleteOtherFinancialEntry(
    actorId: string | undefined,
    entryId: string
  ): { deletedId: string; snapshot: ServerStateSnapshot } {
    const actor = this.requireManager(actorId);
    const cleanId = String(entryId ?? '').trim();
    return this.runTx(() => {
      const now = Date.now();
      const existingList = this.getKv<OtherFinancialEntry[]>('otherFinancialEntries', []);
      const target = existingList.find((x) => x.id === cleanId);
      if (!target) {
        throw new QueueEngineError(404, 'OTHER_FIN_NOT_FOUND', 'Pos non-operasional tidak ditemukan.');
      }
      const nextList = existingList.filter((x) => x.id !== cleanId);
      this.setKv('otherFinancialEntries', nextList, now);
      this.insertAuditLog(
        actor,
        'DELETE_OTHER_FINANCIAL',
        'OtherFinancialEntry',
        cleanId,
        `Hapus pos non-operasional "${target.title}"`
      );
      return {
        deletedId: cleanId,
        snapshot: this.getFullSnapshot(),
      };
    });
  }

  // =========================================================================
  // ENTERPRISE SYNC, MEDIA STORAGE & PAGINATION METHODS (MODULES A - J)
  // =========================================================================

  private migrateInlineBase64PhotosToMediaStore(): void {
    const members = this.getKv<WorkshopMember[]>('members', []);
    const fallbackActor =
      members.find((m) => m.role === 'OWNER' && m.active) ??
      members.find((m) => m.active) ??
      createDefaultWorkshopMembers()[0];

    const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
    const orderPhotos = this.getKv<OrderPhoto[]>('orderPhotos', []);
    const hasInlineWork = workPhotos.some((p) => typeof p.imageDataUrl === 'string' && p.imageDataUrl.startsWith('data:image/'));
    const hasInlineOrder = orderPhotos.some((p) => typeof p.imageDataUrl === 'string' && p.imageDataUrl.startsWith('data:image/'));
    if (!hasInlineWork && !hasInlineOrder) return;

    this.runTx(() => {
      const now = Date.now();
      const ordersById = new Map(
        (this.db.prepare('SELECT id, order_number FROM orders').all() as Array<{ id: string; order_number: string }>).map(
          (o) => [o.id, o.order_number]
        )
      );
      const assignmentsById = new Map(
        (
          this.db.prepare('SELECT id, order_id, shoe_id FROM work_assignments').all() as Array<{
            id: string;
            order_id: string;
            shoe_id: string;
          }>
        ).map((a) => [a.id, a])
      );

      if (hasInlineWork) {
        const migratedWork = workPhotos.map((wp) => {
          if (!wp.imageDataUrl || !wp.imageDataUrl.startsWith('data:image/')) return wp;
          try {
            const asg = assignmentsById.get(wp.assignmentId);
            const orderId = asg?.order_id || wp.assignmentId;
            const txId = ordersById.get(orderId) || wp.shoeCode || orderId;
            const photoId = wp.photoId || wp.id;
            const saved = this.syncMedia.saveMediaUpload({
              photoId,
              actor: members.find((m) => m.id === wp.uploadedById) ?? fallbackActor,
              transactionId: txId,
              orderId,
              shoeId: wp.shoeId ?? asg?.shoe_id ?? null,
              assignmentId: wp.assignmentId,
              entityKind: 'WORK_PHOTO',
              stageType: wp.photoType,
              originalDataUrl: wp.imageDataUrl,
              idempotencyKey: `legacy_wp_${wp.id}`,
            });
            return {
              ...wp,
              photoId: saved.asset.photoId,
              imageDataUrl: saved.asset.mediumUrl,
              thumbnailUrl: saved.asset.thumbnailUrl,
              mediumUrl: saved.asset.mediumUrl,
              originalUrl: saved.asset.originalUrl,
              checksumSha256: saved.asset.checksumSha256,
              uploadStatus: saved.asset.uploadStatus,
              updatedAt: now,
            };
          } catch {
            return wp;
          }
        });
        this.setKv('workPhotos', migratedWork, now);
      }

      if (hasInlineOrder) {
        const migratedOrder = orderPhotos.map((op) => {
          if (!op.imageDataUrl || !op.imageDataUrl.startsWith('data:image/')) return op;
          try {
            const txId = ordersById.get(op.orderId) || op.orderId;
            const photoId = op.photoId || op.id;
            const saved = this.syncMedia.saveMediaUpload({
              photoId,
              actor: members.find((m) => m.id === op.uploadedById) ?? fallbackActor,
              transactionId: txId,
              orderId: op.orderId,
              shoeId: op.shoeId ?? null,
              entityKind: 'ORDER_PHOTO',
              stageType: op.docType,
              originalDataUrl: op.imageDataUrl,
              idempotencyKey: `legacy_op_${op.id}`,
            });
            return {
              ...op,
              photoId: saved.asset.photoId,
              imageDataUrl: saved.asset.mediumUrl,
              thumbnailUrl: saved.asset.thumbnailUrl,
              mediumUrl: saved.asset.mediumUrl,
              originalUrl: saved.asset.originalUrl,
              checksumSha256: saved.asset.checksumSha256,
              uploadStatus: saved.asset.uploadStatus,
              updatedAt: now,
            };
          } catch {
            return op;
          }
        });
        this.setKv('orderPhotos', migratedOrder, now);
      }
    });
  }

  getOrdersPaginated(
    actorId: string | undefined,
    opts?: { page?: number; pageSize?: number; status?: string; search?: string; archived?: boolean }
  ): { items: Order[]; page: number; pageSize: number; totalCount: number; hasMore: boolean } {
    this.requireActor(actorId);
    const page = Math.max(1, Math.floor(Number(opts?.page ?? 1) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(opts?.pageSize ?? 25) || 25)));
    const archivedVal = opts?.archived ? 1 : 0;
    const statusFilter = opts?.status && opts.status !== 'ALL' ? opts.status : '';
    const searchTrim = opts?.search ? opts.search.trim() : '';
    const searchLike = searchTrim ? `%${searchTrim}%` : '';

    const totalRow = this.db
      .prepare(
        'SELECT COUNT(*) AS c FROM orders WHERE archived = ? AND deleted_at IS NULL AND (? = \'\' OR status = ?) AND (? = \'\' OR order_number LIKE ? OR data_json LIKE ?)'
      )
      .get(archivedVal, statusFilter, statusFilter, searchTrim, searchLike, searchLike) as { c: number };
    const totalCount = Number(totalRow?.c ?? 0);
    const offset = (page - 1) * pageSize;
    const rows = this.db
      .prepare(
        'SELECT data_json FROM orders WHERE archived = ? AND deleted_at IS NULL AND (? = \'\' OR status = ?) AND (? = \'\' OR order_number LIKE ? OR data_json LIKE ?) ORDER BY created_at DESC LIMIT ? OFFSET ?'
      )
      .all(archivedVal, statusFilter, statusFilter, searchTrim, searchLike, searchLike, pageSize, offset) as Array<{
      data_json: string;
    }>;

    const items = rows.map((r) => JSON.parse(r.data_json) as Order);
    return {
      items,
      page,
      pageSize,
      totalCount,
      hasMore: offset + items.length < totalCount,
    };
  }

  getShoesPaginated(
    actorId: string | undefined,
    opts?: { page?: number; pageSize?: number; queueStatus?: string; serviceCode?: string; archived?: boolean }
  ): { items: Shoe[]; page: number; pageSize: number; totalCount: number; hasMore: boolean } {
    this.requireActor(actorId);
    const page = Math.max(1, Math.floor(Number(opts?.page ?? 1) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(opts?.pageSize ?? 25) || 25)));
    const archivedVal = opts?.archived ? 1 : 0;
    const queueStatusFilter = opts?.queueStatus && opts.queueStatus !== 'ALL' ? opts.queueStatus : '';
    const serviceCodeFilter = opts?.serviceCode && opts.serviceCode !== 'ALL' ? opts.serviceCode : '';

    const totalRow = this.db
      .prepare(
        'SELECT COUNT(*) AS c FROM shoes WHERE archived = ? AND deleted_at IS NULL AND (? = \'\' OR queue_status = ?) AND (? = \'\' OR service_code = ?)'
      )
      .get(archivedVal, queueStatusFilter, queueStatusFilter, serviceCodeFilter, serviceCodeFilter) as { c: number };
    const totalCount = Number(totalRow?.c ?? 0);
    const offset = (page - 1) * pageSize;
    const rows = this.db
      .prepare(
        'SELECT data_json FROM shoes WHERE archived = ? AND deleted_at IS NULL AND (? = \'\' OR queue_status = ?) AND (? = \'\' OR service_code = ?) ORDER BY global_queue_seq ASC, created_at ASC LIMIT ? OFFSET ?'
      )
      .all(archivedVal, queueStatusFilter, queueStatusFilter, serviceCodeFilter, serviceCodeFilter, pageSize, offset) as Array<{
      data_json: string;
    }>;

    const items = rows.map((r) => JSON.parse(r.data_json) as Shoe);
    return {
      items,
      page,
      pageSize,
      totalCount,
      hasMore: offset + items.length < totalCount,
    };
  }

  getSyncChangesForMember(params: {
    actorId?: string;
    cursor?: number;
    limit?: number;
    entityTypes?: Parameters<EnterpriseSyncMediaEngine['getSyncChanges']>[0]['entityTypes'];
    deviceId?: string;
  }) {
    const actor = this.requireActor(params.actorId);
    return this.syncMedia.getSyncChanges({
      cursor: params.cursor,
      limit: params.limit,
      entityTypes: params.entityTypes,
      deviceId: params.deviceId,
      member: actor,
    });
  }

  pushSyncMutations(params: {
    actorId?: string;
    deviceId: string;
    mutations: ClientDeltaMutation[];
  }): ClientDeltaPushResult {
    const actor = this.requireActor(params.actorId);
    const startedAt = Date.now();
    return this.runTx(() => {
      const applied: ClientDeltaPushResult['applied'] = [];
      const conflicts: ClientDeltaPushResult['conflicts'] = [];
      for (const mut of params.mutations ?? []) {
        const res = this.syncMedia.applyClientDeltaMutation({
          actor,
          deviceId: params.deviceId,
          mutation: mut,
        });
        if (res.ok) {
          applied.push({
            idempotencyKey: mut.idempotencyKey,
            entityType: mut.entityType,
            recordId: mut.recordId,
            newVersion: res.newVersion,
            changeId: res.changeId,
            deduplicated: res.deduplicated,
            mergedFields: res.mergedFields,
          });
        } else {
          conflicts.push({
            idempotencyKey: mut.idempotencyKey,
            entityType: mut.entityType,
            recordId: mut.recordId,
            expectedVersion: res.expectedVersion,
            serverVersion: res.serverVersion,
            conflictFields: res.conflictFields,
            serverRecord: res.serverRecord,
            resolution: res.resolution,
            message: res.message,
          });
        }
      }
      const latestCursor = this.syncMedia.getLatestCursor();
      this.syncMedia.upsertDeviceCursor({
        deviceId: params.deviceId,
        memberId: actor.id,
        memberName: actor.displayName,
        role: actor.role,
        lastCursor: latestCursor,
        durationMs: Math.max(1, Date.now() - startedAt),
        bytesTransferred: Buffer.byteLength(JSON.stringify(params.mutations ?? []), 'utf8'),
        connectionStatus: 'ONLINE',
      });
      this.syncMedia.recordSyncMetric({
        deviceId: params.deviceId,
        memberId: actor.id,
        syncType: 'PUSH',
        cursorFrom: latestCursor,
        cursorTo: latestCursor,
        changesCount: applied.length,
        bytesTransferred: Buffer.byteLength(JSON.stringify(params.mutations ?? []), 'utf8'),
        durationMs: Math.max(1, Date.now() - startedAt),
        status: conflicts.length > 0 ? 'PARTIAL' : 'SUCCESS',
        errorMessage: conflicts.length > 0 ? `${conflicts.length} conflict(s) rejected` : null,
      });
      return { applied, conflicts, latestCursor };
    });
  }

  acknowledgeSyncCursorForMember(params: {
    actorId?: string;
    deviceId: string;
    cursor: number;
    durationMs?: number;
    bytesTransferred?: number;
    connectionStatus?: 'ONLINE' | 'OFFLINE' | 'SYNCING' | 'ERROR';
    pendingLocalChanges?: number;
    pendingMediaUploads?: number;
    failedMediaUploads?: number;
    lastError?: string | null;
    syncType?: 'INITIAL' | 'INCREMENTAL' | 'BACKGROUND' | 'MANUAL' | 'AUTO' | 'PUSH' | 'RETRY';
    changesCount?: number;
  }) {
    const actor = this.requireActor(params.actorId);
    const updated = this.syncMedia.upsertDeviceCursor({
      deviceId: params.deviceId,
      memberId: actor.id,
      memberName: actor.displayName,
      role: actor.role,
      lastCursor: params.cursor,
      durationMs: params.durationMs,
      bytesTransferred: params.bytesTransferred,
      connectionStatus: params.connectionStatus ?? 'ONLINE',
      pendingLocalChanges: params.pendingLocalChanges,
      pendingMediaUploads: params.pendingMediaUploads,
      failedMediaUploads: params.failedMediaUploads,
      lastError: params.lastError,
    });
    this.syncMedia.recordSyncMetric({
      deviceId: params.deviceId,
      memberId: actor.id,
      syncType: params.syncType ?? 'INCREMENTAL',
      cursorFrom: Math.max(0, params.cursor - (params.changesCount ?? 0)),
      cursorTo: params.cursor,
      changesCount: params.changesCount ?? 0,
      bytesTransferred: params.bytesTransferred ?? 0,
      durationMs: params.durationMs ?? 1,
      status: params.lastError ? 'ERROR' : 'SUCCESS',
      errorMessage: params.lastError ?? null,
    });
    return {
      cursor: updated,
      latestCursor: this.syncMedia.getLatestCursor(),
    };
  }

  uploadAsyncMediaAndAttach(params: {
    actorId?: string;
    photoId?: string;
    workshopId?: string | null;
    entityKind: 'WORK_PHOTO' | 'ORDER_PHOTO';
    transactionId?: string;
    orderId: string;
    shoeId?: string | null;
    assignmentId?: string | null;
    stageType: string;
    caption?: string | null;
    fileName?: string;
    mimeType?: string;
    imageWidth?: number;
    imageHeight?: number;
    originalDataUrl?: string;
    thumbnailDataUrl?: string;
    mediumDataUrl?: string;
    fileSize?: number;
    thumbnailSize?: number;
    mediumSize?: number;
    checksumSha256?: string;
    checksumThumbSha256?: string | null;
    checksumMediumSha256?: string | null;
    idempotencyKey?: string;
    originalFileId?: string | null;
    thumbnailFileId?: string | null;
    mediumFileId?: string | null;
    driveWebViewLink?: string | null;
    storageBucket?: string | null;
    thumbnailPath?: string | null;
    mediumPath?: string | null;
    originalPath?: string | null;
    thumbnailUrl?: string | null;
    mediumUrl?: string | null;
    originalUrl?: string | null;
    storageProvider?: MediaAsset['storageProvider'];
    sourcePlatform?: MediaAsset['sourcePlatform'];
    deviceId?: string | null;
    uploadDurationMs?: number | null;
    verifiedAt?: number | null;
    snapshotMode?: SnapshotResponseMode;
  }): { media: SaveMediaResult; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(params.actorId);
    return this.runTx(() => {
      const now = Date.now();
      let resolvedOrderId = params.orderId;
      let resolvedTxId = params.transactionId || params.orderId;
      let resolvedShoeId = params.shoeId ?? null;
      let resolvedShoeCode: string | null = null;

      if (params.entityKind === 'WORK_PHOTO' && params.assignmentId) {
        const asgRow = this.db
          .prepare('SELECT data_json FROM work_assignments WHERE id = ?')
          .get(params.assignmentId) as { data_json: string } | undefined;
        if (!asgRow) {
          throw new QueueEngineError(404, 'TASK_NOT_FOUND', 'Tahapan tidak ditemukan.');
        }
        const task = JSON.parse(asgRow.data_json) as WorkAssignment;
        resolvedOrderId = task.orderId;
        resolvedTxId = task.orderNumber || task.orderId;
        resolvedShoeId = task.shoeId;
        resolvedShoeCode = task.shoeCode;
      } else {
        const orderRow = this.db
          .prepare('SELECT order_number FROM orders WHERE id = ?')
          .get(resolvedOrderId) as { order_number: string } | undefined;
        if (orderRow?.order_number) {
          resolvedTxId = orderRow.order_number;
        }
      }

      const mediaResult = this.syncMedia.saveMediaUpload({
        photoId: params.photoId,
        workshopId: params.workshopId ?? 'reshoes-banjarbaru',
        actor,
        transactionId: resolvedTxId,
        orderId: resolvedOrderId,
        shoeId: resolvedShoeId,
        assignmentId: params.assignmentId ?? null,
        entityKind: params.entityKind,
        stageType: params.stageType,
        fileName: params.fileName,
        mimeType: params.mimeType,
        imageWidth: params.imageWidth,
        imageHeight: params.imageHeight,
        originalDataUrl: params.originalDataUrl,
        thumbnailDataUrl: params.thumbnailDataUrl,
        mediumDataUrl: params.mediumDataUrl,
        fileSize: params.fileSize,
        thumbnailSize: params.thumbnailSize,
        mediumSize: params.mediumSize,
        checksumSha256: params.checksumSha256,
        checksumThumbSha256: params.checksumThumbSha256 ?? null,
        checksumMediumSha256: params.checksumMediumSha256 ?? null,
        idempotencyKey: params.idempotencyKey,
        originalFileId: params.originalFileId,
        thumbnailFileId: params.thumbnailFileId,
        mediumFileId: params.mediumFileId,
        driveWebViewLink: params.driveWebViewLink,
        storageBucket: params.storageBucket ?? null,
        thumbnailPath: params.thumbnailPath ?? null,
        mediumPath: params.mediumPath ?? null,
        originalPath: params.originalPath ?? null,
        thumbnailUrl: params.thumbnailUrl ?? null,
        mediumUrl: params.mediumUrl ?? null,
        originalUrl: params.originalUrl ?? null,
        storageProvider: params.storageProvider,
        sourcePlatform: params.sourcePlatform,
        deviceId: params.deviceId ?? null,
        uploadDurationMs: params.uploadDurationMs ?? null,
        verifiedAt: params.verifiedAt ?? null,
      });

      const asset = mediaResult.asset;
      if (params.entityKind === 'WORK_PHOTO' && params.assignmentId) {
        const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
        const existingIdx = workPhotos.findIndex(
          (w) => (w.photoId && w.photoId === asset.photoId) || w.id === asset.photoId
        );
        let addedWorkPhoto: WorkPhoto | undefined;
        if (existingIdx < 0) {
          addedWorkPhoto = {
            id: asset.photoId,
            photoId: asset.photoId,
            workshopId: asset.workshopId ?? 'reshoes-banjarbaru',
            assignmentId: params.assignmentId,
            orderId: resolvedOrderId,
            shoeId: resolvedShoeId,
            shoeCode: resolvedShoeCode,
            photoType: params.stageType as PhotoType,
            imageDataUrl: asset.mediumUrl,
            thumbnailPath: asset.thumbnailPath ?? null,
            mediumPath: asset.mediumPath ?? null,
            originalPath: asset.originalPath ?? null,
            thumbnailUrl: asset.thumbnailUrl,
            mediumUrl: asset.mediumUrl,
            originalUrl: asset.originalUrl,
            storageProvider: asset.storageProvider ?? 'FIREBASE_STORAGE',
            storageBucket: asset.storageBucket ?? null,
            sourcePlatform: asset.sourcePlatform ?? 'WEB',
            deviceId: asset.deviceId ?? null,
            uploadStatus: asset.uploadStatus,
            driveFileId: asset.originalFileId,
            checksumSha256: asset.checksumSha256,
            verifiedAt: asset.verifiedAt ?? null,
            caption: params.caption ?? null,
            uploadedById: actor.id,
            uploadedByName: actor.displayName,
            fileSizeBytes: asset.fileSize,
            version: 1,
            updatedAt: now,
            createdAt: now,
          };
          this.setKv('workPhotos', [addedWorkPhoto, ...workPhotos], now);
          this.syncMedia.recordSyncChange({
            entityType: 'WORK_PHOTO',
            recordId: addedWorkPhoto.id,
            operation: 'INSERT',
            version: 1,
            updatedBy: actor.id,
            actorName: actor.displayName,
            payload: addedWorkPhoto as unknown as Record<string, unknown>,
            createdAt: now,
          });
          const asgRow = this.db
            .prepare('SELECT data_json FROM work_assignments WHERE id = ?')
            .get(params.assignmentId) as { data_json: string } | undefined;
          if (asgRow) {
            const task = JSON.parse(asgRow.data_json) as WorkAssignment;
            this.saveAssignment({ ...task, photoCount: task.photoCount + 1, updatedAt: now });
          }
        } else {
          const prev = workPhotos[existingIdx];
          addedWorkPhoto = {
            ...prev,
            photoId: asset.photoId,
            orderId: resolvedOrderId,
            imageDataUrl: asset.mediumUrl,
            thumbnailPath: asset.thumbnailPath ?? prev.thumbnailPath ?? null,
            mediumPath: asset.mediumPath ?? prev.mediumPath ?? null,
            originalPath: asset.originalPath ?? prev.originalPath ?? null,
            thumbnailUrl: asset.thumbnailUrl,
            mediumUrl: asset.mediumUrl,
            originalUrl: asset.originalUrl,
            storageProvider: asset.storageProvider ?? prev.storageProvider ?? 'FIREBASE_STORAGE',
            storageBucket: asset.storageBucket ?? prev.storageBucket ?? null,
            sourcePlatform: asset.sourcePlatform ?? prev.sourcePlatform ?? 'WEB',
            uploadStatus: asset.uploadStatus,
            driveFileId: asset.originalFileId ?? prev.driveFileId,
            verifiedAt: asset.verifiedAt ?? prev.verifiedAt ?? null,
            version: (prev.version ?? 1) + 1,
            updatedAt: now,
          };
          const updatedList = [...workPhotos];
          updatedList[existingIdx] = addedWorkPhoto;
          this.setKv('workPhotos', updatedList, now);
          this.syncMedia.recordSyncChange({
            entityType: 'WORK_PHOTO',
            recordId: addedWorkPhoto.id,
            operation: 'UPDATE',
            version: addedWorkPhoto.version ?? 1,
            updatedBy: actor.id,
            actorName: actor.displayName,
            payload: addedWorkPhoto as unknown as Record<string, unknown>,
            createdAt: now,
          });
        }
        return {
          media: mediaResult,
          snapshot: this.resolveSnapshotForMode(params.snapshotMode, { addedWorkPhoto }),
        };
      }

      const orderPhotos = this.getKv<OrderPhoto[]>('orderPhotos', []);
      const existingOrderIdx = orderPhotos.findIndex(
        (o) => (o.photoId && o.photoId === asset.photoId) || o.id === asset.photoId
      );
      let addedOrderPhotos: OrderPhoto[] | undefined;
      if (existingOrderIdx < 0) {
        const orderPhoto: OrderPhoto = {
          id: asset.photoId,
          photoId: asset.photoId,
          workshopId: asset.workshopId ?? 'reshoes-banjarbaru',
          orderId: resolvedOrderId,
          shoeId: resolvedShoeId,
          assignmentId: params.assignmentId ?? null,
          docType: (params.stageType as OrderPhotoDocType) || 'INITIAL_CONDITION',
          imageDataUrl: asset.mediumUrl,
          thumbnailPath: asset.thumbnailPath ?? null,
          mediumPath: asset.mediumPath ?? null,
          originalPath: asset.originalPath ?? null,
          thumbnailUrl: asset.thumbnailUrl,
          mediumUrl: asset.mediumUrl,
          originalUrl: asset.originalUrl,
          storageProvider: asset.storageProvider ?? 'FIREBASE_STORAGE',
          storageBucket: asset.storageBucket ?? null,
          sourcePlatform: asset.sourcePlatform ?? 'WEB',
          deviceId: asset.deviceId ?? null,
          uploadStatus: asset.uploadStatus,
          driveFileId: asset.originalFileId,
          checksumSha256: asset.checksumSha256,
          verifiedAt: asset.verifiedAt ?? null,
          isPrimary: !orderPhotos.some((o) => o.orderId === resolvedOrderId),
          caption: params.caption ?? 'Dokumentasi Order',
          uploadedById: actor.id,
          uploadedByName: actor.displayName,
          fileSizeBytes: asset.fileSize,
          version: 1,
          updatedAt: now,
          createdAt: now,
        };
        this.setKv('orderPhotos', [orderPhoto, ...orderPhotos], now);
        this.syncMedia.recordSyncChange({
          entityType: 'ORDER_PHOTO',
          recordId: orderPhoto.id,
          operation: 'INSERT',
          version: 1,
          updatedBy: actor.id,
          actorName: actor.displayName,
          payload: orderPhoto as unknown as Record<string, unknown>,
          createdAt: now,
        });
        addedOrderPhotos = [orderPhoto];
      } else {
        const prev = orderPhotos[existingOrderIdx];
        const healed: OrderPhoto = {
          ...prev,
          photoId: asset.photoId,
          imageDataUrl: asset.mediumUrl,
          thumbnailPath: asset.thumbnailPath ?? prev.thumbnailPath ?? null,
          mediumPath: asset.mediumPath ?? prev.mediumPath ?? null,
          originalPath: asset.originalPath ?? prev.originalPath ?? null,
          thumbnailUrl: asset.thumbnailUrl,
          mediumUrl: asset.mediumUrl,
          originalUrl: asset.originalUrl,
          storageProvider: asset.storageProvider ?? prev.storageProvider ?? 'FIREBASE_STORAGE',
          storageBucket: asset.storageBucket ?? prev.storageBucket ?? null,
          sourcePlatform: asset.sourcePlatform ?? prev.sourcePlatform ?? 'WEB',
          uploadStatus: asset.uploadStatus,
          driveFileId: asset.originalFileId ?? prev.driveFileId,
          verifiedAt: asset.verifiedAt ?? prev.verifiedAt ?? null,
          version: (prev.version ?? 1) + 1,
          updatedAt: now,
        };
        const updatedList = [...orderPhotos];
        updatedList[existingOrderIdx] = healed;
        this.setKv('orderPhotos', updatedList, now);
        this.syncMedia.recordSyncChange({
          entityType: 'ORDER_PHOTO',
          recordId: healed.id,
          operation: 'UPDATE',
          version: healed.version ?? 1,
          updatedBy: actor.id,
          actorName: actor.displayName,
          payload: healed as unknown as Record<string, unknown>,
          createdAt: now,
        });
        addedOrderPhotos = [healed];
      }
      return {
        media: mediaResult,
        snapshot: this.resolveSnapshotForMode(params.snapshotMode, { addedOrderPhotos }),
      };
    });
  }

  private requireOwnerOrAdmin(actorId: string | undefined): WorkshopMember {
    const actor = this.requireActor(actorId);
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new QueueEngineError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang memiliki akses ke pusat kontrol media.');
    }
    return actor;
  }

  getMediaControlCenterForAdmin(actorId: string | undefined) {
    this.requireOwnerOrAdmin(actorId);
    return this.mediaGovernance.buildControlCenterSummary();
  }

  runMediaReconciliationForAdmin(actorId: string | undefined) {
    this.requireOwnerOrAdmin(actorId);
    return this.mediaGovernance.runReconciliation();
  }

  runMediaMigrationForAdmin(actorId: string | undefined, opts?: { dryRun?: boolean; batchSize?: number }) {
    const actor = this.requireOwnerOrAdmin(actorId);
    return this.mediaGovernance.runLegacyMigration({ actor, dryRun: opts?.dryRun, batchSize: opts?.batchSize });
  }

  repairMediaMetadataForAdmin(actorId: string | undefined) {
    this.requireOwnerOrAdmin(actorId);
    return this.mediaGovernance.repairMetadata();
  }

  verifyMediaAssetForAdmin(actorId: string | undefined, photoIds?: string[]) {
    this.requireActor(actorId);
    const ids =
      photoIds && photoIds.length > 0
        ? photoIds
        : (
            this.db.prepare('SELECT photo_id FROM media_assets WHERE deleted_at IS NULL LIMIT 250').all() as Array<{
              photo_id: string;
            }>
          ).map((r) => r.photo_id);
    return ids.map((photoId) => ({
      photoId,
      ...this.syncMedia.verifyMediaVariantPresence(photoId),
    }));
  }

  linkMediaDriveLinks(params: {
    actorId?: string;
    photoId: string;
    originalFileId?: string | null;
    thumbnailFileId?: string | null;
    mediumFileId?: string | null;
    driveWebViewLink?: string | null;
    uploadStatus?: MediaAsset['uploadStatus'];
    lastError?: string | null;
  }): { asset: MediaAsset; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(params.actorId);
    return this.runTx(() => {
      const now = Date.now();
      const asset = this.syncMedia.linkGoogleDriveFiles({
        photoId: params.photoId,
        actor,
        originalFileId: params.originalFileId,
        thumbnailFileId: params.thumbnailFileId,
        mediumFileId: params.mediumFileId,
        driveWebViewLink: params.driveWebViewLink,
        uploadStatus: params.uploadStatus,
        lastError: params.lastError,
      });

      const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
      let wpChanged = false;
      const nextWp = workPhotos.map((w) => {
        if (w.photoId === asset.photoId || w.id === asset.photoId) {
          wpChanged = true;
          return {
            ...w,
            driveFileId: asset.originalFileId ?? w.driveFileId,
            uploadStatus: asset.uploadStatus,
            updatedAt: now,
          };
        }
        return w;
      });
      if (wpChanged) this.setKv('workPhotos', nextWp, now);

      const orderPhotos = this.getKv<OrderPhoto[]>('orderPhotos', []);
      let opChanged = false;
      const nextOp = orderPhotos.map((o) => {
        if (o.photoId === asset.photoId || o.id === asset.photoId) {
          opChanged = true;
          return {
            ...o,
            driveFileId: asset.originalFileId ?? o.driveFileId,
            uploadStatus: asset.uploadStatus,
            updatedAt: now,
          };
        }
        return o;
      });
      if (opChanged) this.setKv('orderPhotos', nextOp, now);

      return { asset, snapshot: this.resolveSnapshotForMode('QUEUE_DELTA') };
    });
  }

  getMediaBinaryForMember(
    actorId: string | undefined,
    photoId: string,
    variant: 'THUMBNAIL' | 'MEDIUM' | 'ORIGINAL'
  ): MediaBinaryResult | null {
    this.requireActor(actorId);
    const direct = this.syncMedia.readMediaBinary(photoId, variant);
    if (direct) return direct;

    // Last-resort fallback: serve inline data:image/* if stored in workPhotos or orderPhotos
    const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
    const wp = workPhotos.find((w) => w.photoId === photoId || w.id === photoId);
    const orderPhotos = wp ? [] : this.getKv<OrderPhoto[]>('orderPhotos', []);
    const op = wp ? undefined : orderPhotos.find((o) => o.photoId === photoId || o.id === photoId);
    const inlineUrl = wp?.imageDataUrl ?? op?.imageDataUrl ?? '';
    if (inlineUrl.startsWith('data:image/')) {
      const m = inlineUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
      if (m) {
        const mimeType = m[1].toLowerCase();
        const buffer = Buffer.from(m[2], 'base64');
        if (buffer.length > 0) {
          const ext = mimeType.includes('webp') ? 'webp' : mimeType.includes('png') ? 'png' : 'jpg';
          return {
            buffer,
            mimeType,
            fileName: `${photoId}.${ext}`,
            variantUsed: variant,
            asset: {
              photoId,
              transactionId: op?.orderId ?? wp?.assignmentId ?? photoId,
              orderId: op?.orderId ?? wp?.assignmentId ?? photoId,
              shoeId: wp?.shoeId ?? op?.shoeId ?? null,
              assignmentId: wp?.assignmentId ?? null,
              entityKind: wp ? 'WORK_PHOTO' : 'ORDER_PHOTO',
              stageType: wp?.photoType ?? op?.docType ?? 'BEFORE',
              ownerId: wp?.uploadedById ?? op?.uploadedById ?? 'system',
              ownerName: wp?.uploadedByName ?? op?.uploadedByName ?? 'Workshop',
              fileName: `${photoId}.${ext}`,
              checksumSha256: wp?.checksumSha256 ?? op?.checksumSha256 ?? '',
              originalFileId: wp?.driveFileId ?? op?.driveFileId ?? null,
              thumbnailFileId: null,
              mediumFileId: null,
              thumbnailUrl: `/api/media/${encodeURIComponent(photoId)}/thumbnail`,
              mediumUrl: `/api/media/${encodeURIComponent(photoId)}/medium`,
              originalUrl: `/api/media/${encodeURIComponent(photoId)}/original`,
              mimeType,
              fileSize: buffer.length,
              thumbnailSize: buffer.length,
              mediumSize: buffer.length,
              imageWidth: 0,
              imageHeight: 0,
              uploadStatus: 'COMPLETED',
              retryCount: 0,
              createdBy: wp?.uploadedById ?? op?.uploadedById ?? 'system',
              createdAt: wp?.createdAt ?? op?.createdAt ?? Date.now(),
              updatedAt: wp?.updatedAt ?? op?.updatedAt ?? Date.now(),
              deletedAt: null,
            },
          };
        }
      }
    }
    return null;
  }

  restoreMediaAssetBinary(
    actorId: string | undefined,
    photoId: string,
    dataUrl: string
  ): { asset: MediaAsset; snapshot: ServerStateSnapshot } | null {
    const actor = this.requireActor(actorId);
    const cleanId = photoId.trim();
    if (!cleanId || !dataUrl.startsWith('data:image/')) return null;

    const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
    const wp = workPhotos.find((w) => w.photoId === cleanId || w.id === cleanId);
    const orderPhotos = wp ? [] : this.getKv<OrderPhoto[]>('orderPhotos', []);
    const op = wp ? undefined : orderPhotos.find((o) => o.photoId === cleanId || o.id === cleanId);

    const asset = this.syncMedia.restoreMediaFromDataUrl({
      photoId: cleanId,
      dataUrl,
      actor,
      orderId: op?.orderId ?? wp?.assignmentId ?? cleanId,
      shoeId: wp?.shoeId ?? op?.shoeId ?? null,
      assignmentId: wp?.assignmentId ?? null,
      entityKind: wp ? 'WORK_PHOTO' : 'ORDER_PHOTO',
      stageType: wp?.photoType ?? op?.docType ?? 'BEFORE',
      transactionId: op?.orderId ?? wp?.assignmentId ?? cleanId,
    });
    if (!asset) return null;
    const snapshot = this.resolveSnapshotForMode('QUEUE_DELTA', {
      addedWorkPhoto: wp,
      addedOrderPhotos: op ? [op] : undefined,
    });
    return { asset, snapshot };
  }

  deletePhotoForMember(
    actorId: string | undefined,
    params: { photoId?: string | null; recordId?: string | null; entityKind?: 'ORDER_PHOTO' | 'WORK_PHOTO' | null }
  ): {
    ok: boolean;
    deletedCount: number;
    deletedIds: string[];
    deletedPhotoIds: string[];
    orderId: string | null;
    entityKind: 'ORDER_PHOTO' | 'WORK_PHOTO' | null;
    snapshot: ServerStateSnapshot;
  } {
    const actor = this.requireActor(actorId);
    const cleanPhotoId = (params.photoId || '').trim();
    const cleanRecordId = (params.recordId || '').trim();
    if (!cleanPhotoId && !cleanRecordId) {
      throw new QueueEngineError(400, 'INVALID_REQUEST', 'ID foto wajib disertakan untuk menghapus foto.');
    }

    const isAdminOrOwner = actor.role === 'OWNER' || actor.role === 'ADMIN';
    const orderPhotos = this.getKv<OrderPhoto[]>('orderPhotos', []);
    const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);

    const matchOrder = (op: OrderPhoto) =>
      (cleanRecordId && op.id === cleanRecordId) ||
      (cleanPhotoId && (op.photoId === cleanPhotoId || op.id === cleanPhotoId));
    const matchWork = (wp: WorkPhoto) =>
      (cleanRecordId && wp.id === cleanRecordId) ||
      (cleanPhotoId && (wp.photoId === cleanPhotoId || wp.id === cleanPhotoId));

    const matchedOrderPhotos = params.entityKind === 'WORK_PHOTO' ? [] : orderPhotos.filter(matchOrder);
    const matchedWorkPhotos = params.entityKind === 'ORDER_PHOTO' ? [] : workPhotos.filter(matchWork);
    const existingAsset = cleanPhotoId ? this.syncMedia.getMediaAsset(cleanPhotoId) : null;

    if (matchedOrderPhotos.length === 0 && matchedWorkPhotos.length === 0 && !existingAsset) {
      throw new QueueEngineError(404, 'MEDIA_NOT_FOUND', 'Foto tidak ditemukan.');
    }

    const allowedToDelete =
      isAdminOrOwner ||
      matchedOrderPhotos.every((op) => !op.uploadedById || op.uploadedById === actor.id) &&
        matchedWorkPhotos.every((wp) => !wp.uploadedById || wp.uploadedById === actor.id) &&
        (!existingAsset || existingAsset.createdBy === actor.id);

    if (!allowedToDelete) {
      throw new QueueEngineError(
        403,
        'FORBIDDEN',
        'Hanya Owner, Admin, atau pengunggah foto yang dapat menghapus foto ini.'
      );
    }

    const now = Date.now();
    const deletedOrderIds = new Set(matchedOrderPhotos.map((p) => p.id));
    const deletedWorkIds = new Set(matchedWorkPhotos.map((p) => p.id));
    const deletedPhotoIds = Array.from(
      new Set(
        [
          cleanPhotoId,
          ...matchedOrderPhotos.map((p) => p.photoId ?? p.id),
          ...matchedWorkPhotos.map((p) => p.photoId ?? p.id),
          existingAsset?.photoId ?? '',
        ].filter(Boolean)
      )
    );
    const deletedIds = Array.from(new Set([...deletedOrderIds, ...deletedWorkIds, ...deletedPhotoIds]));

    const nextOrderPhotos = deletedOrderIds.size > 0 ? orderPhotos.filter((p) => !deletedOrderIds.has(p.id)) : orderPhotos;
    const nextWorkPhotos = deletedWorkIds.size > 0 ? workPhotos.filter((p) => !deletedWorkIds.has(p.id)) : workPhotos;

    if (deletedOrderIds.size > 0) {
      this.setKv('orderPhotos', nextOrderPhotos, now);
    }
    if (deletedWorkIds.size > 0) {
      this.setKv('workPhotos', nextWorkPhotos, now);
    }

    for (const pid of deletedPhotoIds) {
      this.syncMedia.softDeleteMediaAsset(pid, actor);
    }

    const primaryOrderId =
      matchedOrderPhotos[0]?.orderId ?? existingAsset?.orderId ?? null;
    const primaryKind: 'ORDER_PHOTO' | 'WORK_PHOTO' | null =
      matchedWorkPhotos.length > 0
        ? 'WORK_PHOTO'
        : matchedOrderPhotos.length > 0
          ? 'ORDER_PHOTO'
          : existingAsset?.entityKind === 'WORK_PHOTO' || existingAsset?.entityKind === 'ORDER_PHOTO'
            ? existingAsset.entityKind
            : null;

    this.insertAuditLog(
      actor,
      'PHOTO_DELETED',
      primaryKind === 'WORK_PHOTO' ? 'WorkPhoto' : 'OrderPhoto',
      deletedIds[0] || cleanPhotoId || cleanRecordId,
      `${actor.displayName} menghapus foto (${deletedIds[0] || cleanPhotoId || cleanRecordId}).`
    );

    const snapshot = this.getFullSnapshot();
    return {
      ok: true,
      deletedCount: deletedOrderIds.size + deletedWorkIds.size + (existingAsset && deletedOrderIds.size === 0 && deletedWorkIds.size === 0 ? 1 : 0),
      deletedIds,
      deletedPhotoIds,
      orderId: primaryOrderId,
      entityKind: primaryKind,
      snapshot,
    };
  }

  getSyncDashboardForOwner(actorId: string | undefined) {
    this.requireOwner(actorId);
    const ordersCount = (this.db.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number }).c;
    const shoesCount = (this.db.prepare('SELECT COUNT(*) AS c FROM shoes').get() as { c: number }).c;
    const assignmentsCount = (this.db.prepare('SELECT COUNT(*) AS c FROM work_assignments').get() as { c: number }).c;
    const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
    const orderPhotos = this.getKv<OrderPhoto[]>('orderPhotos', []);
    const inlineBase64PhotosRemaining =
      workPhotos.filter((p) => p.imageDataUrl?.startsWith('data:image/')).length +
      orderPhotos.filter((p) => p.imageDataUrl?.startsWith('data:image/')).length;

    return this.syncMedia.getSyncDashboardSummary({
      ordersCount,
      shoesCount,
      assignmentsCount,
      inlineBase64PhotosRemaining,
    });
  }

  // =========================================================================
  // MODUL 1 & 2 DELEGATES: HRIS ATTENDANCE & KAS DAPUR
  // =========================================================================

  getHrisKasOverview(actorId: string | undefined, monthKey?: string) {
    const actor = this.requireActor(actorId);
    return this.hrisKas.getOverviewForActor(actor, monthKey);
  }

  hrisUpdateSettings(
    actorId: string | undefined,
    patch: Partial<AttendanceSettings> & { changeReason?: string; effectiveFromDate?: string },
  ): { attendanceSettings: AttendanceSettings; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const attendanceSettings = this.hrisKas.updateAttendanceSettings(actor, patch);
      return { attendanceSettings, snapshot: this.getFullSnapshot() };
    });
  }

  hrisUpsertWorkSchedule(
    actorId: string | undefined,
    input: Partial<WorkSchedule> & { name: string },
  ): { schedule: WorkSchedule; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const schedule = this.hrisKas.upsertWorkSchedule(actor, input);
      return { schedule, snapshot: this.getFullSnapshot() };
    });
  }

  hrisAssignWorkSchedule(
    actorId: string | undefined,
    memberId: string,
    scheduleId: string,
    effectiveFrom?: string,
  ): { assignment: WorkScheduleAssignment; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const assignment = this.hrisKas.assignWorkSchedule(actor, memberId, scheduleId, effectiveFrom);
      return { assignment, snapshot: this.getFullSnapshot() };
    });
  }

  hrisUpsertHoliday(
    actorId: string | undefined,
    input: { holidayDate: string; title: string; isNationalHoliday?: boolean; isWorkshopClosed?: boolean },
  ): { holiday: HolidayCalendarItem; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const holiday = this.hrisKas.upsertHoliday(actor, input);
      return { holiday, snapshot: this.getFullSnapshot() };
    });
  }

  hrisDeleteHoliday(actorId: string | undefined, holidayId: string): ServerStateSnapshot {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      this.hrisKas.deleteHoliday(actor, holidayId);
      return this.getFullSnapshot();
    });
  }

  hrisCheckIn(
    actorId: string | undefined,
    input: {
      latitude?: number | null;
      longitude?: number | null;
      accuracyMeters?: number | null;
      isMockFlag?: boolean;
      notes?: string | null;
      photoDataUrl?: string | null;
      deviceId?: string | null;
      clientTimestampMs?: number | null;
    },
  ): { record: AttendanceRecord; penalty: AttendancePenalty | null; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const res = this.hrisKas.checkIn(actor, input);
      return { ...res, snapshot: this.getFullSnapshot() };
    });
  }

  hrisCheckOut(
    actorId: string | undefined,
    input: {
      latitude?: number | null;
      longitude?: number | null;
      accuracyMeters?: number | null;
      isMockFlag?: boolean;
      notes?: string | null;
      deviceId?: string | null;
    },
  ): { record: AttendanceRecord; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const record = this.hrisKas.checkOut(actor, input);
      return { record, snapshot: this.getFullSnapshot() };
    });
  }

  hrisVerifyAttendance(
    actorId: string | undefined,
    attendanceId: string,
    input: { decision: 'APPROVE_GPS' | 'OVERRIDE_STATUS'; newStatus?: AttendanceStatus; notes?: string },
  ): { record: AttendanceRecord; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const record = this.hrisKas.verifyAttendanceRecord(actor, attendanceId, input);
      return { record, snapshot: this.getFullSnapshot() };
    });
  }

  hrisSubmitLeave(
    actorId: string | undefined,
    input: {
      leaveType: LeaveRequestType;
      startDate: string;
      endDate: string;
      reason: string;
      attachmentUrl?: string | null;
      attachmentName?: string | null;
    },
  ): { leave: AttendanceLeaveRequest; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const leave = this.hrisKas.submitLeaveRequest(actor, input);
      return { leave, snapshot: this.getFullSnapshot() };
    });
  }

  hrisReviewLeave(
    actorId: string | undefined,
    leaveId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNotes?: string,
  ): { leave: AttendanceLeaveRequest; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const leave = this.hrisKas.reviewLeaveRequest(actor, leaveId, decision, reviewNotes);
      return { leave, snapshot: this.getFullSnapshot() };
    });
  }

  hrisSubmitCorrection(
    actorId: string | undefined,
    input: {
      attendanceId?: string | null;
      targetDate: string;
      correctionType: AttendanceCorrectionType;
      requestedCheckInTime?: string | null;
      requestedCheckOutTime?: string | null;
      requestedStatus?: AttendanceStatus | null;
      reason: string;
      evidenceUrl?: string | null;
    },
  ): { correction: AttendanceCorrectionRequest; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const correction = this.hrisKas.submitCorrectionRequest(actor, input);
      return { correction, snapshot: this.getFullSnapshot() };
    });
  }

  hrisReviewCorrection(
    actorId: string | undefined,
    correctionId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNotes?: string,
  ): { correction: AttendanceCorrectionRequest; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const correction = this.hrisKas.reviewCorrectionRequest(actor, correctionId, decision, reviewNotes);
      return { correction, snapshot: this.getFullSnapshot() };
    });
  }

  hrisDisputePenalty(
    actorId: string | undefined,
    penaltyId: string,
    disputeReason: string,
  ): { penalty: AttendancePenalty; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const penalty = this.hrisKas.disputePenalty(actor, penaltyId, disputeReason);
      return { penalty, snapshot: this.getFullSnapshot() };
    });
  }

  hrisReviewPenalty(
    actorId: string | undefined,
    penaltyId: string,
    input: { decision: 'APPROVE' | 'WAIVE' | 'ADJUST'; adjustedAmountRp?: number; notes?: string },
  ): { penalty: AttendancePenalty; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const penalty = this.hrisKas.reviewPenalty(actor, penaltyId, input);
      return { penalty, snapshot: this.getFullSnapshot() };
    });
  }

  hrisCollectPenaltyToKasDapur(
    actorId: string | undefined,
    penaltyId: string,
    input: { paymentMethod: PenaltyPaymentMethod; notes?: string; idempotencyKey?: string },
  ): {
    penalty: AttendancePenalty;
    payment: AttendancePenaltyPayment;
    kasTransaction: KasDapurTransaction;
    snapshot: ServerStateSnapshot;
  } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const res = this.hrisKas.collectPenaltyToKasDapur(actor, penaltyId, input);
      return { ...res, snapshot: this.getFullSnapshot() };
    });
  }

  hrisScanEodAbsences(actorId: string | undefined, targetDateYmd?: string): { flaggedCount: number; snapshot: ServerStateSnapshot } {
    this.requireManager(actorId);
    return this.runTx(() => {
      const res = this.hrisKas.scanEndOfDayAbsences(targetDateYmd);
      return { ...res, snapshot: this.getFullSnapshot() };
    });
  }

  hrisLockMonth(
    actorId: string | undefined,
    monthKey: string,
    notes?: string,
  ): { summary: AttendanceMonthlySummary; snapshot: ServerStateSnapshot } {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const summary = this.hrisKas.lockAttendanceMonth(actor, monthKey, notes);
      return { summary, snapshot: this.getFullSnapshot() };
    });
  }

  kasDapurUpdateSettings(
    actorId: string | undefined,
    patch: Partial<KasDapurSettings>,
  ): { settings: KasDapurSettings; snapshot: ServerStateSnapshot } {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const settings = this.hrisKas.updateKasDapurSettings(actor, patch);
      return { settings, snapshot: this.getFullSnapshot() };
    });
  }

  kasDapurUpsertCategory(
    actorId: string | undefined,
    input: Partial<KasDapurCategory> & { name: string; direction: KasDapurDirection; code?: string },
  ): { category: KasDapurCategory; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const category = this.hrisKas.upsertKasDapurCategory(actor, input);
      return { category, snapshot: this.getFullSnapshot() };
    });
  }

  kasDapurRecordIncome(
    actorId: string | undefined,
    input: {
      transactionType: 'OWNER_CASH_DEPOSIT' | 'OTHER_INCOME' | 'OPENING_BALANCE_ADJUSTMENT';
      categoryId?: string;
      amountRp: number;
      transactionDate?: string;
      description: string;
      notes?: string;
      attachmentDataUrl?: string | null;
      attachmentFileName?: string | null;
      idempotencyKey?: string;
    },
  ): { transaction: KasDapurTransaction; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const transaction = this.hrisKas.recordKasDapurIncome(actor, input);
      return { transaction, snapshot: this.getFullSnapshot() };
    });
  }

  kasDapurRecordExpense(
    actorId: string | undefined,
    input: {
      categoryId: string;
      amountRp: number;
      transactionDate?: string;
      description: string;
      notes?: string;
      attachmentDataUrl?: string | null;
      attachmentFileName?: string | null;
      idempotencyKey?: string;
    },
  ): { transaction: KasDapurTransaction; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const transaction = this.hrisKas.recordKasDapurExpense(actor, input);
      return { transaction, snapshot: this.getFullSnapshot() };
    });
  }

  kasDapurSubmitExpenseRequest(
    actorId: string | undefined,
    input: {
      categoryId: string;
      amountRp: number;
      title: string;
      description: string;
      urgency?: 'NORMAL' | 'URGENT';
      attachmentUrl?: string | null;
      attachmentName?: string | null;
    },
  ): { request: KasDapurExpenseRequest; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const request = this.hrisKas.submitKasDapurExpenseRequest(actor, input);
      return { request, snapshot: this.getFullSnapshot() };
    });
  }

  kasDapurReviewExpenseRequest(
    actorId: string | undefined,
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNotes?: string,
  ): { request: KasDapurExpenseRequest; transaction: KasDapurTransaction | null; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const res = this.hrisKas.reviewKasDapurExpenseRequest(actor, requestId, decision, reviewNotes);
      return { ...res, snapshot: this.getFullSnapshot() };
    });
  }

  kasDapurReverseTransaction(
    actorId: string | undefined,
    transactionId: string,
    reason: string,
  ): { reversal: KasDapurTransaction; snapshot: ServerStateSnapshot } {
    const actor = this.requireOwner(actorId);
    return this.runTx(() => {
      const reversal = this.hrisKas.reverseKasDapurTransaction(actor, transactionId, reason);
      return { reversal, snapshot: this.getFullSnapshot() };
    });
  }

  kasDapurReconcileMonth(
    actorId: string | undefined,
    input: { monthKey: string; physicalCashCountedRp: number; varianceNotes?: string; lockPeriod: boolean },
  ): { reconciliation: KasDapurReconciliation; snapshot: ServerStateSnapshot } {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const reconciliation = this.hrisKas.reconcileKasDapurMonth(actor, input);
      return { reconciliation, snapshot: this.getFullSnapshot() };
    });
  }

  // =========================================================================
  // WHATSAPP BUSINESS AUTO-AGENT (ORDER ALL-COMPLETED NOTIFICATIONS)
  // =========================================================================

  getWhatsAppAgentConfig(): WhatsAppAgentConfig {
    const now = Date.now();
    return {
      ...createDefaultWhatsAppAgentConfig(now),
      ...this.getKv<Partial<WhatsAppAgentConfig>>('whatsappAgentConfig', {}),
    };
  }

  private getActiveShopNameForAgent(): string {
    const cfg = this.getWhatsAppAgentConfig();
    if (cfg.shopNameOverride && cfg.shopNameOverride.trim()) return cfg.shopNameOverride.trim();
    const printer = this.getKv<PrinterReceiptSettings>('printerSettings', createDefaultPrinterSettings(Date.now()));
    return (printer.businessName || 'ReShoes Banjarbaru').trim();
  }

  private resolveRecipientPhoneForOrder(order: Order): string {
    const direct = (order.customerPhone || '').trim();
    if (direct) return direct;
    if (order.partnerId) {
      const partners = this.getKv<Partner[]>('partners', []);
      const partner = partners.find((p) => p.id === order.partnerId);
      if (partner?.phone) return partner.phone.trim();
    }
    if (order.customerId) {
      const customers = this.getKv<Customer[]>('customers', []);
      const customer = customers.find((c) => c.id === order.customerId);
      if (customer?.phone) return customer.phone.trim();
    }
    return '';
  }

  private getTemplateBodyForAgent(templateKey: WhatsAppTemplateKey): string | null {
    const templates = this.getKv<WhatsAppTemplate[]>('whatsappTemplates', createDefaultWhatsAppTemplates(Date.now()));
    const tpl = templates.find((t) => t.templateKey === templateKey && t.active);
    if (!tpl) return null;
    // Use structured default message builder for READY_FOR_PICKUP unless user customized it away from blank
    if (templateKey === 'READY_FOR_PICKUP' && !tpl.body.includes('{{link_lacak}}')) {
      return null;
    }
    return tpl.body;
  }

  private autoEventKeyForOrder(orderId: string): string {
    return `${orderId}_AUTO_ALL_COMPLETED`;
  }

  private maybeEnqueueOrderCompletedWhatsApp(order: Order, orderShoes: Shoe[], now: number): void {
    if (order.archived) return;
    const cfg = this.getWhatsAppAgentConfig();
    if (!cfg.enabled || !cfg.autoSendOnAllCompleted) return;
    if (order.partnerId && !cfg.sendToPartners) return;

    const activeShoes = orderShoes.filter((s) => s.status !== 'ARCHIVED');
    if (activeShoes.length > 0 && !activeShoes.every((s) => s.status === 'COMPLETED')) return;

    const rawPhone = this.resolveRecipientPhoneForOrder(order);
    const normalizedPhone = normalizeE164Phone(rawPhone);
    if (!normalizedPhone) return;

    const eventKey = this.autoEventKeyForOrder(order.id);
    const logs = this.getKv<WhatsAppMessageLog[]>('whatsappLogs', []);
    const existing = logs.find(
      (l) =>
        l.eventKey === eventKey &&
        (l.status === 'QUEUED_AGENT' ||
          l.status === 'SENT_AUTO' ||
          l.status === 'DELIVERED' ||
          l.status === 'READ')
    );
    if (existing) return;

    const { messageBody } = buildOrderCompletedAgentMessage({
      order,
      shoes: orderShoes,
      shopName: this.getActiveShopNameForAgent(),
      customTemplateBody: this.getTemplateBodyForAgent(cfg.templateKey),
    });

    const entry: WhatsAppMessageLog = {
      id: generateId('wa_auto'),
      eventKey,
      orderId: order.id,
      orderNumber: order.orderNumber,
      shoeId: null,
      stageCode: 'ORDER_COMPLETED',
      templateKey: cfg.templateKey || 'READY_FOR_PICKUP',
      recipientPhone: normalizedPhone,
      messageBody,
      status: 'QUEUED_AGENT',
      isResend: false,
      errorMessage: null,
      provider: 'META_CLOUD_API',
      providerMessageId: null,
      providerStatus: 'QUEUED',
      autoTriggered: true,
      deliveredAt: null,
      readAt: null,
      updatedAt: now,
      sentById: 'wa_business_agent',
      sentByName: 'Agent WA Business',
      createdAt: now,
    };
    this.setKv('whatsappLogs', [entry, ...logs], now);
  }

  updateWhatsAppAgentConfig(
    actorId: string | undefined,
    patch: Partial<WhatsAppAgentConfig>,
  ): { config: WhatsAppAgentConfig; snapshot: ServerStateSnapshot } {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const prev = this.getWhatsAppAgentConfig();
      const allowedTemplateKeys: WhatsAppTemplateKey[] = [
        'READY_FOR_PICKUP',
        'RECEIPT_POS',
        'ORDER_RECEIVED',
        'INSPECT',
        'IDENTIFY',
        'PREPARE',
        'TREAT',
        'BOND',
        'PRESS',
        'CURE',
      ];
      const nextTemplateKey =
        patch.templateKey && allowedTemplateKeys.includes(patch.templateKey)
          ? patch.templateKey
          : prev.templateKey;
      const cleanMetaTemplate =
        typeof patch.metaTemplateName === 'string'
          ? patch.metaTemplateName.trim().replace(/[^a-zA-Z0-9_]/g, '').slice(0, 128)
          : prev.metaTemplateName;
      const cleanLang =
        typeof patch.metaTemplateLanguage === 'string'
          ? patch.metaTemplateLanguage.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'id'
          : prev.metaTemplateLanguage;
      const cleanShop =
        typeof patch.shopNameOverride === 'string'
          ? patch.shopNameOverride.trim().slice(0, 80) || 'ReShoes Banjarbaru'
          : prev.shopNameOverride;

      const next: WhatsAppAgentConfig = {
        ...prev,
        enabled: typeof patch.enabled === 'boolean' ? patch.enabled : prev.enabled,
        autoSendOnAllCompleted:
          typeof patch.autoSendOnAllCompleted === 'boolean'
            ? patch.autoSendOnAllCompleted
            : prev.autoSendOnAllCompleted,
        autoReplyInbound:
          typeof patch.autoReplyInbound === 'boolean'
            ? patch.autoReplyInbound
            : prev.autoReplyInbound ?? true,
        sendToPartners:
          typeof patch.sendToPartners === 'boolean' ? patch.sendToPartners : prev.sendToPartners,
        templateKey: nextTemplateKey,
        useMetaTemplate:
          typeof patch.useMetaTemplate === 'boolean' ? patch.useMetaTemplate : prev.useMetaTemplate,
        metaTemplateName: cleanMetaTemplate,
        metaTemplateLanguage: cleanLang,
        shopNameOverride: cleanShop,
        updatedById: actor.id,
        updatedByName: actor.displayName,
        updatedAt: now,
      };
      this.setKv('whatsappAgentConfig', next, now);
      this.insertAuditLog(
        actor,
        'UPDATE_WA_AGENT_CONFIG',
        'WhatsAppAgent',
        'config',
        `Agent WA Business ${next.enabled ? 'AKTIF' : 'NONAKTIF'} (auto=${next.autoSendOnAllCompleted}, mitra=${next.sendToPartners}, mode=${next.useMetaTemplate ? 'template' : 'text'})`,
      );
      return { config: next, snapshot: this.getFullSnapshot() };
    });
  }

  getWhatsAppAgentCandidateOrderIds(includeUnsentCompleted = true): string[] {
    const cfg = this.getWhatsAppAgentConfig();
    const logs = this.getKv<WhatsAppMessageLog[]>('whatsappLogs', []);
    const queuedIds = new Set<string>();
    const sentIds = new Set<string>();
    for (const l of logs) {
      if (!l.autoTriggered && !l.eventKey.endsWith('_AUTO_ALL_COMPLETED')) continue;
      if (l.status === 'QUEUED_AGENT') queuedIds.add(l.orderId);
      if (l.status === 'SENT_AUTO' || l.status === 'DELIVERED' || l.status === 'READ') {
        sentIds.add(l.orderId);
      }
    }
    if (!includeUnsentCompleted) {
      return [...queuedIds].filter((id) => !sentIds.has(id));
    }

    const orders = (
      this.db.prepare('SELECT data_json FROM orders WHERE archived = 0').all() as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as Order);
    const out = new Set<string>([...queuedIds].filter((id) => !sentIds.has(id)));
    for (const o of orders) {
      if (o.status !== 'COMPLETED') continue;
      if (o.partnerId && !cfg.sendToPartners) continue;
      if (sentIds.has(o.id)) continue;
      const shoes = (
        this.db.prepare('SELECT data_json FROM shoes WHERE order_id = ?').all(o.id) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as Shoe);
      const active = shoes.filter((s) => s.status !== 'ARCHIVED');
      if (active.length === 0 || active.every((s) => s.status === 'COMPLETED')) {
        out.add(o.id);
      }
    }
    return [...out];
  }

  buildOrderWhatsAppPayload(orderId: string, trackingBaseUrl?: string | null): {
    order: Order;
    shoes: Shoe[];
    recipientPhone: string;
    normalizedPhone: string | null;
    customerName: string;
    messageBody: string;
    trackingUrl: string;
    billingSummary: string;
    config: WhatsAppAgentConfig;
    alreadySent: boolean;
  } | null {
    const oRow = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(orderId) as
      | { data_json: string }
      | undefined;
    if (!oRow) return null;
    const order = JSON.parse(oRow.data_json) as Order;
    const shoes = (
      this.db.prepare('SELECT data_json FROM shoes WHERE order_id = ?').all(orderId) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as Shoe);
    const config = this.getWhatsAppAgentConfig();
    const recipientPhone = this.resolveRecipientPhoneForOrder(order);
    const normalizedPhone = normalizeE164Phone(recipientPhone);
    const built = buildOrderCompletedAgentMessage({
      order,
      shoes,
      shopName: this.getActiveShopNameForAgent(),
      customTemplateBody: this.getTemplateBodyForAgent(config.templateKey),
      trackingBaseUrl,
    });
    const logs = this.getKv<WhatsAppMessageLog[]>('whatsappLogs', []);
    const eventKey = this.autoEventKeyForOrder(order.id);
    const alreadySent = logs.some(
      (l) =>
        l.eventKey === eventKey &&
        (l.status === 'SENT_AUTO' || l.status === 'DELIVERED' || l.status === 'READ')
    );
    return {
      order,
      shoes,
      recipientPhone,
      normalizedPhone,
      customerName: (order.partnerName || order.customerName || 'Pelanggan').trim(),
      messageBody: built.messageBody,
      trackingUrl: built.trackingUrl,
      billingSummary: built.billingSummary,
      config,
      alreadySent,
    };
  }

  recordAutoWhatsAppAttempt(params: {
    orderId: string;
    orderNumber: string;
    recipientPhone: string;
    messageBody: string;
    status: WhatsAppDeliveryStatus;
    providerMessageId?: string | null;
    providerStatus?: string | null;
    errorMessage?: string | null;
    isResend?: boolean;
    actorId?: string | null;
    actorName?: string | null;
  }): { log: WhatsAppMessageLog; snapshot: ServerStateSnapshot } {
    return this.runTx(() => {
      const now = Date.now();
      const cfg = this.getWhatsAppAgentConfig();
      const eventKey = this.autoEventKeyForOrder(params.orderId);
      const logs = this.getKv<WhatsAppMessageLog[]>('whatsappLogs', []);
      const existingQueuedIdx = !params.isResend
        ? logs.findIndex((l) => l.eventKey === eventKey && l.status === 'QUEUED_AGENT')
        : -1;

      if (existingQueuedIdx >= 0) {
        const updated: WhatsAppMessageLog = {
          ...logs[existingQueuedIdx],
          recipientPhone: params.recipientPhone,
          messageBody: params.messageBody,
          status: params.status,
          provider: 'META_CLOUD_API',
          providerMessageId: params.providerMessageId ?? null,
          providerStatus: params.providerStatus ?? null,
          errorMessage: params.errorMessage ?? null,
          updatedAt: now,
          sentById: params.actorId || 'wa_business_agent',
          sentByName: params.actorName || 'Agent WA Business',
        };
        const nextLogs = [...logs];
        nextLogs[existingQueuedIdx] = updated;
        this.setKv('whatsappLogs', nextLogs, now);
        return { log: updated, snapshot: this.getFullSnapshot() };
      }

      const newLog: WhatsAppMessageLog = {
        id: generateId('wa_auto'),
        eventKey,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        shoeId: null,
        stageCode: 'ORDER_COMPLETED',
        templateKey: cfg.templateKey || 'READY_FOR_PICKUP',
        recipientPhone: params.recipientPhone,
        messageBody: params.messageBody,
        status: params.status,
        isResend: Boolean(params.isResend),
        errorMessage: params.errorMessage ?? null,
        provider: 'META_CLOUD_API',
        providerMessageId: params.providerMessageId ?? null,
        providerStatus: params.providerStatus ?? null,
        autoTriggered: true,
        deliveredAt: null,
        readAt: null,
        updatedAt: now,
        sentById: params.actorId || 'wa_business_agent',
        sentByName: params.actorName || 'Agent WA Business',
        createdAt: now,
      };
      // Also replace older skipped/failed duplicate queue placeholder so log stays tidy while keeping history for real sends
      const pruned =
        params.status === 'SKIPPED_UNCONFIGURED'
          ? logs.filter((l) => !(l.eventKey === eventKey && l.status === 'SKIPPED_UNCONFIGURED'))
          : logs;
      this.setKv('whatsappLogs', [newLog, ...pruned].slice(0, 500), now);
      return { log: newLog, snapshot: this.getFullSnapshot() };
    });
  }

  applyWhatsAppWebhookStatuses(events: WhatsAppWebhookStatusEvent[]): { updatedCount: number } {
    if (events.length === 0) return { updatedCount: 0 };
    return this.runTx(() => {
      const now = Date.now();
      const logs = this.getKv<WhatsAppMessageLog[]>('whatsappLogs', []);
      let updatedCount = 0;
      const rank: Partial<Record<WhatsAppDeliveryStatus, number>> = {
        QUEUED_AGENT: 0,
        SENT_AUTO: 1,
        DELIVERED: 2,
        READ: 3,
      };
      const nextLogs = logs.map((log) => {
        if (!log.providerMessageId) return log;
        const matching = events.filter((e) => e.providerMessageId === log.providerMessageId);
        if (matching.length === 0) return log;
        let current = { ...log };
        for (const ev of matching) {
          if (ev.status === 'failed') {
            current = {
              ...current,
              status: 'FAILED_AUTO',
              providerStatus: 'failed',
              errorMessage: ev.errorMessage || 'Gagal dikirim oleh WhatsApp.',
              updatedAt: now,
            };
            updatedCount += 1;
          } else {
            const target: WhatsAppDeliveryStatus =
              ev.status === 'read' ? 'READ' : ev.status === 'delivered' ? 'DELIVERED' : 'SENT_AUTO';
            const prevRank = rank[current.status] ?? 0;
            const nextRank = rank[target] ?? 0;
            if (nextRank >= prevRank) {
              current = {
                ...current,
                status: target,
                providerStatus: ev.status,
                deliveredAt:
                  ev.status === 'delivered' || ev.status === 'read'
                    ? (current.deliveredAt ?? ev.timestampMillis)
                    : current.deliveredAt,
                readAt: ev.status === 'read' ? (current.readAt ?? ev.timestampMillis) : current.readAt,
                updatedAt: now,
              };
              updatedCount += 1;
            }
          }
        }
        return current;
      });
      if (updatedCount > 0) {
        this.setKv('whatsappLogs', nextLogs, now);
      }
      return { updatedCount };
    });
  }

  getWhatsAppAgentOverview(
    actorId: string | undefined,
    trackingBaseUrl?: string | null,
  ): {
    config: WhatsAppAgentConfig;
    counts: {
      completedOrders: number;
      queued: number;
      sent: number;
      delivered: number;
      read: number;
      failed: number;
      skippedUnconfigured: number;
      readyToSend: number;
    };
    orders: WhatsAppAgentOrderItem[];
    recentLogs: WhatsAppMessageLog[];
  } {
    this.requireManager(actorId);
    const config = this.getWhatsAppAgentConfig();
    const shopName = this.getActiveShopNameForAgent();
    const customTpl = this.getTemplateBodyForAgent(config.templateKey);
    const logs = this.getKv<WhatsAppMessageLog[]>('whatsappLogs', []);
    const ordersRaw = (
      this.db
        .prepare('SELECT data_json FROM orders WHERE archived = 0 ORDER BY updated_at DESC LIMIT 200')
        .all() as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as Order);

    const autoLogsByOrder = new Map<string, WhatsAppMessageLog>();
    for (const l of logs) {
      if (!l.autoTriggered && !l.eventKey.endsWith('_AUTO_ALL_COMPLETED')) continue;
      if (!autoLogsByOrder.has(l.orderId)) {
        autoLogsByOrder.set(l.orderId, l);
      }
    }

    const completedItems: WhatsAppAgentOrderItem[] = [];
    const counts = {
      completedOrders: 0,
      queued: 0,
      sent: 0,
      delivered: 0,
      read: 0,
      failed: 0,
      skippedUnconfigured: 0,
      readyToSend: 0,
    };

    for (const ord of ordersRaw) {
      const shoes = (
        this.db.prepare('SELECT data_json FROM shoes WHERE order_id = ?').all(ord.id) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as Shoe);
      const activeShoes = shoes.filter((s) => s.status !== 'ARCHIVED');
      const completedShoes = activeShoes.filter((s) => s.status === 'COMPLETED').length;
      const allShoesDone = activeShoes.length > 0 && completedShoes === activeShoes.length;
      if (ord.status !== 'COMPLETED' && !allShoesDone) continue;

      counts.completedOrders += 1;
      const lastLog = autoLogsByOrder.get(ord.id) ?? null;
      const autoStatus: WhatsAppDeliveryStatus | 'READY_TO_SEND' = lastLog ? lastLog.status : 'READY_TO_SEND';
      if (autoStatus === 'QUEUED_AGENT') counts.queued += 1;
      else if (autoStatus === 'SENT_AUTO') counts.sent += 1;
      else if (autoStatus === 'DELIVERED') counts.delivered += 1;
      else if (autoStatus === 'READ') counts.read += 1;
      else if (autoStatus === 'FAILED_AUTO' || autoStatus === 'FAILED') counts.failed += 1;
      else if (autoStatus === 'SKIPPED_UNCONFIGURED') counts.skippedUnconfigured += 1;
      else counts.readyToSend += 1;

      const built = buildOrderCompletedAgentMessage({
        order: ord,
        shoes,
        shopName,
        customTemplateBody: customTpl,
        trackingBaseUrl,
      });

      completedItems.push({
        orderId: ord.id,
        orderNumber: ord.orderNumber,
        customerName: ord.customerName,
        partnerName: ord.partnerName ?? null,
        recipientPhone: this.resolveRecipientPhoneForOrder(ord),
        totalShoes: activeShoes.length || ord.totalShoes || 0,
        completedShoes,
        pricePending: Boolean(ord.pricePending),
        orderStatus: ord.status,
        autoStatus,
        lastLogId: lastLog?.id ?? null,
        lastError: lastLog?.errorMessage ?? null,
        lastUpdatedAt: lastLog?.updatedAt ?? lastLog?.createdAt ?? ord.updatedAt,
        providerMessageId: lastLog?.providerMessageId ?? null,
        previewMessage: built.messageBody,
      });
    }

    const recentLogs = logs
      .filter((l) => l.autoTriggered || l.eventKey.endsWith('_AUTO_ALL_COMPLETED'))
      .slice(0, 60);

    return { config, counts, orders: completedItems, recentLogs };
  }

  hasProcessedInboundWhatsAppMessage(inboundMessageId: string): boolean {
    const key = `INBOUND_${inboundMessageId.trim()}`;
    const logs = this.getKv<WhatsAppMessageLog[]>('whatsappLogs', []);
    return logs.some((l) => l.eventKey === key);
  }

  recordInboundAutoReplyLog(params: {
    inboundMessageId: string;
    senderPhone: string;
    orderNumber?: string | null;
    replyBody: string;
    status: WhatsAppDeliveryStatus;
    providerMessageId?: string | null;
    errorMessage?: string | null;
  }): void {
    this.runTx(() => {
      const now = Date.now();
      const key = `INBOUND_${params.inboundMessageId.trim()}`;
      const logs = this.getKv<WhatsAppMessageLog[]>('whatsappLogs', []);
      if (logs.some((l) => l.eventKey === key)) return;
      const entry: WhatsAppMessageLog = {
        id: generateId('wa_bot'),
        eventKey: key,
        orderId: '',
        orderNumber: params.orderNumber || 'BOT-CEK-STATUS',
        shoeId: null,
        stageCode: 'INBOUND_AUTO_REPLY',
        templateKey: 'READY_FOR_PICKUP',
        recipientPhone: params.senderPhone,
        messageBody: params.replyBody,
        status: params.status,
        isResend: false,
        errorMessage: params.errorMessage ?? null,
        provider: 'META_CLOUD_API',
        providerMessageId: params.providerMessageId ?? null,
        providerStatus: params.status === 'SENT_AUTO' ? 'accepted' : params.status,
        autoTriggered: true,
        deliveredAt: null,
        readAt: null,
        updatedAt: now,
        sentById: 'wa_business_agent',
        sentByName: 'Bot Cek Status WA',
        createdAt: now,
      };
      this.setKv('whatsappLogs', [entry, ...logs].slice(0, 500), now);
    });
  }

  private buildInboundMatchForOrder(order: Order): InboundOrderMatch {
    const shoes = (
      this.db
        .prepare('SELECT data_json FROM shoes WHERE order_id = ? AND archived = 0 ORDER BY created_at ASC')
        .all(order.id) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as Shoe);
    const assignments = (
      this.db
        .prepare('SELECT data_json FROM work_assignments WHERE order_id = ? AND archived = 0 ORDER BY stage_order ASC')
        .all(order.id) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as WorkAssignment);

    const byShoe = new Map<string, WorkAssignment[]>();
    for (const a of assignments) {
      const list = byShoe.get(a.shoeId) ?? [];
      list.push(a);
      byShoe.set(a.shoeId, list);
    }

    const completedShoes = shoes.filter((s) => s.status === 'COMPLETED').length;
    const shoeSummaries = shoes.map((s) => {
      const stages = byShoe.get(s.id) ?? [];
      const done = stages.filter((a) => a.status === 'APPROVED').length;
      const total = stages.length || s.totalStages || 1;
      const current = stages.find((a) => a.status !== 'APPROVED');
      const stageLabel =
        s.status === 'COMPLETED'
          ? 'Selesai'
          : current
            ? `${current.stageName} (${done}/${total})`
            : `Menunggu (${done}/${total})`;
      return {
        label: `${s.brand}${s.model ? ` ${s.model}` : ''}`.trim(),
        stageLabel,
        status: s.status,
      };
    });

    return {
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      partnerName: order.partnerName ?? null,
      status: order.status,
      pricePending: Boolean(order.pricePending),
      totalBillRp: order.totalBillRp || 0,
      amountPaidRp: order.amountPaidRp || 0,
      completedShoes,
      totalShoes: shoes.length || order.totalShoes || 0,
      shoeSummaries,
    };
  }

  getOrdersForInboundWhatsAppBot(params: {
    senderPhone: string;
    requestedOrderNumber: string | null;
  }): { matches: InboundOrderMatch[]; shopName: string } {
    const shopName = this.getActiveShopNameForAgent();
    if (params.requestedOrderNumber) {
      const cleaned = params.requestedOrderNumber.trim().toUpperCase();
      const row = this.db
        .prepare(
          'SELECT data_json FROM orders WHERE archived = 0 AND UPPER(TRIM(order_number)) = ? ORDER BY created_at DESC LIMIT 1',
        )
        .get(cleaned) as { data_json: string } | undefined;
      if (!row) return { matches: [], shopName };
      const order = JSON.parse(row.data_json) as Order;
      return { matches: [this.buildInboundMatchForOrder(order)], shopName };
    }

    const senderNorm = normalizeE164Phone(params.senderPhone);
    if (!senderNorm) return { matches: [], shopName };
    const partners = this.getKv<Partner[]>('partners', []);
    const partnerIdsByPhone = new Set<string>(
      partners
        .filter((p) => normalizeE164Phone(p.phone) === senderNorm)
        .map((p) => p.id),
    );
    const customers = this.getKv<Customer[]>('customers', []);
    const customerIdsByPhone = new Set<string>(
      customers
        .filter((c) => normalizeE164Phone(c.phone) === senderNorm)
        .map((c) => c.id),
    );

    const rows = this.db
      .prepare('SELECT data_json FROM orders WHERE archived = 0 ORDER BY updated_at DESC LIMIT 200')
      .all() as Array<{ data_json: string }>;

    const matchedOrders: Order[] = [];
    for (const row of rows) {
      const o = JSON.parse(row.data_json) as Order;
      const phoneMatch = normalizeE164Phone(o.customerPhone) === senderNorm;
      const partnerMatch = Boolean(o.partnerId && partnerIdsByPhone.has(o.partnerId));
      const customerMatch = Boolean(o.customerId && customerIdsByPhone.has(o.customerId));
      if (phoneMatch || partnerMatch || customerMatch) {
        matchedOrders.push(o);
      }
      if (matchedOrders.length >= 5) break;
    }

    return {
      matches: matchedOrders.map((o) => this.buildInboundMatchForOrder(o)),
      shopName,
    };
  }

  getPublicPartnerPortal(partnerId: string): {
    partnerName: string;
    partnerCode: string;
    partnerType: string;
    paymentTerms: string;
    shopName: string;
    updatedAt: number;
    summary: {
      totalOrders: number;
      inProgressOrders: number;
      completedOrders: number;
      pricePendingOrders: number;
      totalShoes: number;
      completedShoes: number;
      totalUnpaidRp: number;
    };
    orders: Array<{
      orderNumber: string;
      status: Order['status'];
      createdAt: number;
      deadlineMillis: number;
      totalShoes: number;
      completedShoes: number;
      pricePending: boolean;
      totalBillRp: number | null;
      amountPaidRp: number | null;
      remainingRp: number | null;
      paymentStatus: string;
      shoes: Array<{
        shoeCode: string;
        brand: string;
        model: string | null;
        color: string | null;
        serviceName: string;
        status: Shoe['status'];
        currentStageName: string;
        completedStages: number;
        totalStages: number;
        progressPct: number;
        stages: Array<{ stageName: string; status: string }>;
      }>;
    }>;
  } | null {
    const partners = this.getKv<Partner[]>('partners', []);
    const partner = partners.find((p) => p.id === partnerId);
    if (!partner) return null;

    const shopName = this.getActiveShopNameForAgent();
    const orderRows = this.db
      .prepare('SELECT data_json FROM orders WHERE archived = 0 ORDER BY created_at DESC LIMIT 300')
      .all() as Array<{ data_json: string }>;

    const partnerOrders: Order[] = [];
    for (const row of orderRows) {
      try {
        const ord = JSON.parse(row.data_json) as Order;
        if (!ord || ord.archived) continue;
        if (ord.partnerId === partner.id) {
          partnerOrders.push(ord);
        }
      } catch {
        // skip corrupted row
      }
    }

    let inProgressOrders = 0;
    let completedOrders = 0;
    let pricePendingOrders = 0;
    let totalShoes = 0;
    let completedShoes = 0;
    let totalUnpaidRp = 0;

    const formattedOrders = partnerOrders.map((ord) => {
      const shoes = (
        this.db
          .prepare('SELECT data_json FROM shoes WHERE order_id = ? AND archived = 0 ORDER BY global_queue_seq ASC, created_at ASC')
          .all(ord.id) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as Shoe);

      const assignments = (
        this.db
          .prepare('SELECT data_json FROM work_assignments WHERE order_id = ? AND archived = 0 ORDER BY stage_order ASC, created_at ASC')
          .all(ord.id) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as WorkAssignment);

      const byShoe = new Map<string, WorkAssignment[]>();
      for (const a of assignments) {
        const list = byShoe.get(a.shoeId) ?? [];
        list.push(a);
        byShoe.set(a.shoeId, list);
      }

      const doneInOrder = shoes.filter((s) => s.status === 'COMPLETED').length;
      totalShoes += shoes.length;
      completedShoes += doneInOrder;
      if (ord.status === 'COMPLETED') completedOrders += 1;
      else if (ord.status !== 'ARCHIVED') inProgressOrders += 1;

      const isPricePending = Boolean(ord.pricePending);
      if (isPricePending) pricePendingOrders += 1;
      const remainingRp = isPricePending
        ? null
        : Math.max(0, (ord.totalBillRp || 0) - (ord.amountPaidRp || 0));
      if (remainingRp && remainingRp > 0) totalUnpaidRp += remainingRp;

      return {
        orderNumber: ord.orderNumber,
        status: ord.status,
        createdAt: ord.createdAt,
        deadlineMillis: ord.deadlineMillis,
        totalShoes: shoes.length || ord.totalShoes || 0,
        completedShoes: doneInOrder,
        pricePending: isPricePending,
        totalBillRp: isPricePending ? null : ord.totalBillRp || 0,
        amountPaidRp: isPricePending ? null : ord.amountPaidRp || 0,
        remainingRp,
        paymentStatus: isPricePending ? 'PRICE_PENDING' : ord.paymentStatus,
        shoes: shoes.map((s) => {
          const stages = byShoe.get(s.id) ?? [];
          const doneStages = stages.filter((a) => a.status === 'APPROVED').length;
          const totalStages = stages.length || s.totalStages || 1;
          const progressPct =
            s.status === 'COMPLETED' ? 100 : Math.min(99, Math.round((doneStages / totalStages) * 100));
          const current = stages.find((a) => a.status !== 'APPROVED');
          return {
            shoeCode: s.shoeCode,
            brand: s.brand,
            model: s.model ?? null,
            color: s.color ?? null,
            serviceName: s.serviceName,
            status: s.status,
            currentStageName:
              s.status === 'COMPLETED'
                ? 'Selesai & Siap Diambil'
                : current?.stageName || 'Menunggu Antrean',
            completedStages: s.status === 'COMPLETED' ? totalStages : doneStages,
            totalStages,
            progressPct,
            stages: stages.map((a) => ({ stageName: a.stageName, status: a.status })),
          };
        }),
      };
    });

    return {
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      partnerType: partner.partnerType,
      paymentTerms: partner.paymentTerms,
      shopName,
      updatedAt: Date.now(),
      summary: {
        totalOrders: partnerOrders.length,
        inProgressOrders,
        completedOrders,
        pricePendingOrders,
        totalShoes,
        completedShoes,
        totalUnpaidRp,
      },
      orders: formattedOrders,
    };
  }
}
