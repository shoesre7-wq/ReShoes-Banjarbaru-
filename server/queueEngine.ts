import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  createDefaultOwnerTarget,
  createDefaultPrinterSettings,
  createDefaultServiceTemplates,
  createDefaultSystemSettings,
  createDefaultTechnicians,
  createDefaultWhatsAppTemplates,
  createDefaultWorkshopMembers,
  DEFAULT_INVENTORY_ITEMS,
  DEFAULT_TECHNICIAN_LEVEL_RATES_RP,
  RESHOES_MASTER_CATALOG,
  WORKSHOP_CLOUD_CONSTANTS,
} from '../src/data/masterData.ts';
import { APP_ROLE_LABELS } from '../src/types/models.ts';
import type {
  AppRole,
  ArchiveBatch,
  AssignmentStatus,
  AuditLog,
  Customer,
  FinancialAdjustment,
  FinancialPeriodSnapshot,
  GoogleSyncLog,
  HoldRequest,
  InventoryItem,
  InventoryMovement,
  MasterServiceItem,
  NewShoeInput,
  OperatingExpense,
  Order,
  OrderEntityType,
  OrderPaymentStatus,
  OrderPhoto,
  OrderPhotoDocType,
  OrderStatus,
  OrderUpdateInput,
  OtherFinancialEntry,
  OwnerFinancialTarget,
  PairInventoryUsage,
  PairInventoryUsageStatus,
  Partner,
  PaymentTransaction,
  Payroll,
  PayrollPayment,
  PayrollStatus,
  PhotoType,
  PosOrderBillingInput,
  PrinterReceiptSettings,
  ProductionAuditLog,
  ProductionNotification,
  ProductionNotificationType,
  ProductionQueueOverride,
  QcInspection,
  ReworkDefectCategory,
  ReworkRecord,
  ServiceCode,
  ServiceTemplate,
  Shoe,
  ShoeQueueStatus,
  ShoeServiceLine,
  ShoeStageEditItem,
  ShoeStatus,
  StageProgressHistory,
  SystemSettings,
  Technician,
  TechnicianEarning,
  TechnicianLevelCode,
  WagePolicyMethod,
  WhatsAppMessageLog,
  WhatsAppTemplate,
  WorkAssignment,
  WorkPhoto,
  WorkshopInvite,
  WorkshopMember,
} from '../src/types/models.ts';
import {
  currentPeriodMonth,
  generateId,
  resolveInventoryItemIdForShoe,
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
  stageHistory: StageProgressHistory[];
  notifications: ProductionNotification[];
  queueOverrides: ProductionQueueOverride[];
  productionAuditLogs: ProductionAuditLog[];
  serverTimestamp: number;
  stateVersion?: number;
}

export type PartialStateSnapshot = Partial<ServerStateSnapshot> & {
  serverTimestamp: number;
  stateVersion: number;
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

const CURRENT_APP_SCHEMA_VERSION = 4;
const CURRENT_APP_BUILD_TAG = '2026.12.04-r1';

export class ProductionQueueEngine {
  private db: DatabaseSync;
  private dbFilePath: string;
  private stateVersion = 1;
  private cachedSessionLookup: { version: number; byId: Map<string, WorkshopMember> } | null = null;
  private kvCache = new Map<string, unknown>();
  private txDelta: TxDeltaBucket | null = null;
  public readonly freshDatabaseOnBoot: boolean;
  public readonly upgradedOnBoot: boolean;
  private needsCloudRestore: boolean;

  constructor(dbFilePath?: string) {
    const envPath = process.env.RESHOES_DB_PATH?.trim();
    const targetPath =
      dbFilePath ??
      (envPath || path.join(process.cwd(), 'data', 'reshoes_production.db'));
    const fallbackPath = path.join(os.tmpdir(), 'reshoes_data', 'reshoes_production.db');
    let activePath = targetPath;
    let openedDb: DatabaseSync;
    try {
      if (activePath !== ':memory:') {
        fs.mkdirSync(path.dirname(activePath), { recursive: true });
        if (!dbFilePath && !envPath && !fs.existsSync(activePath)) {
          this.adoptLegacyDatabaseIfPresent(activePath);
        }
      }
      openedDb = new DatabaseSync(activePath);
    } catch (err) {
      if (activePath === ':memory:' || dbFilePath) {
        throw err;
      }
      console.warn(
        `[ReShoes DB] Fallback ke ${fallbackPath} karena gagal membuka ${activePath}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
      activePath = fallbackPath;
      fs.mkdirSync(path.dirname(activePath), { recursive: true });
      openedDb = new DatabaseSync(activePath);
    }
    this.dbFilePath = activePath;
    this.db = openedDb;
    if (activePath !== ':memory:' && !this.isDatabaseHealthy(this.db)) {
      this.recoverCorruptDatabase(activePath);
    }
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA temp_store = MEMORY;');
    this.db.exec('PRAGMA cache_size = -16000;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
    const hasSettingsRow = Boolean(this.db.prepare("SELECT 1 FROM app_kv WHERE key = 'settings' LIMIT 1").get());
    const hasAnyOrders = (this.db.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number }).c > 0;
    const hasAnyPins = (this.db.prepare('SELECT COUNT(*) AS c FROM member_pins').get() as { c: number }).c > 0;
    this.freshDatabaseOnBoot = !hasSettingsRow && !hasAnyOrders && !hasAnyPins;
    this.needsCloudRestore = this.freshDatabaseOnBoot;
    this.upgradedOnBoot = this.createPreUpdateBackupIfNeeded();
    this.seedDefaultsIfEmpty();
    this.migrateLegacyPinsAndBootstrap();
  }

  getNeedsCloudRestore(): boolean {
    return this.needsCloudRestore;
  }

  markCloudRestoreResolved(actorId: string | undefined): void {
    this.requireManager(actorId);
    this.needsCloudRestore = false;
  }

  getStateVersion(): number {
    return this.stateVersion;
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
    ];
    for (const candidate of candidates) {
      if (candidate === targetPath || !fs.existsSync(candidate)) continue;
      try {
        const probe = new DatabaseSync(candidate);
        let canAdopt = false;
        try {
          if (this.isDatabaseHealthy(probe)) {
            const ordersCount = (probe.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number }).c;
            const pinsCount = (probe.prepare('SELECT COUNT(*) AS c FROM member_pins').get() as { c: number }).c;
            canAdopt = ordersCount > 0 || pinsCount > 0;
            if (canAdopt) {
              try {
                probe.exec('PRAGMA wal_checkpoint(TRUNCATE);');
              } catch {
                // Ignore checkpoint warning
              }
            }
          }
        } finally {
          probe.close();
        }
        if (canAdopt) {
          fs.copyFileSync(candidate, targetPath);
          return;
        }
      } catch {
        // Ignore unreadable or corrupt legacy file
      }
    }
    const backup = this.findHealthyBackupFile(targetPath);
    if (backup) {
      fs.copyFileSync(backup, targetPath);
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
    `);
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

  private getBackupDir(): string | null {
    if (this.dbFilePath === ':memory:') return null;
    return path.join(path.dirname(this.dbFilePath), 'backups');
  }

  createSafetyBackup(label = 'manual'): string | null {
    if (this.dbFilePath === ':memory:' || !fs.existsSync(this.dbFilePath)) return null;
    const backupDir = this.getBackupDir();
    if (!backupDir) return null;
    fs.mkdirSync(backupDir, { recursive: true });
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Checkpoint best-effort
    }
    const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_');
    const backupFile = path.join(backupDir, `reshoes_${safeLabel}_${Date.now()}.db`);
    fs.copyFileSync(this.dbFilePath, backupFile);

    // Keep last 10 backups to avoid unbounded disk growth
    try {
      const files = fs
        .readdirSync(backupDir)
        .filter((f) => f.endsWith('.db'))
        .map((f) => ({ name: f, full: path.join(backupDir, f), mtime: fs.statSync(path.join(backupDir, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      files.slice(10).forEach((old) => {
        try {
          fs.unlinkSync(old.full);
        } catch {
          // Ignore prune error
        }
      });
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

      // Additive property backfill for updated config schemas without overwriting customized fields
      this.mergeObjectDefaults('settings', createDefaultSystemSettings(now), now);
      this.mergeObjectDefaults('ownerTarget', createDefaultOwnerTarget(now), now);
      this.mergeObjectDefaults('printerSettings', createDefaultPrinterSettings(now), now);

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
    });
  }

  private runTx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    const prevVersion = this.stateVersion;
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
      this.db.exec('COMMIT');
      this.cachedSessionLookup = null;
      return result;
    } catch (err) {
      this.stateVersion = prevVersion;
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
    this.db
      .prepare(
        `INSERT INTO orders (id, order_number, created_at, status, archived, data_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           archived = excluded.archived,
           data_json = excluded.data_json`
      )
      .run(order.id, order.orderNumber, order.createdAt, order.status, order.archived ? 1 : 0, JSON.stringify(order));
    this.txDelta?.orders.set(order.id, order);
  }

  private saveShoe(shoe: Shoe): void {
    this.db
      .prepare(
        `INSERT INTO shoes (id, order_id, shoe_code, service_code, global_queue_seq, queue_status, archived, created_at, data_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           global_queue_seq = excluded.global_queue_seq,
           queue_status = excluded.queue_status,
           archived = excluded.archived,
           data_json = excluded.data_json`
      )
      .run(
        shoe.id,
        shoe.orderId,
        shoe.shoeCode,
        shoe.serviceCode,
        shoe.globalQueueSeq ?? 1,
        shoe.queueStatus ?? 'ACTIVE',
        shoe.archived ? 1 : 0,
        shoe.createdAt,
        JSON.stringify(shoe)
      );
    this.txDelta?.shoes.set(shoe.id, shoe);
  }

  private saveAssignment(asg: WorkAssignment): void {
    const stageQueueKey = asg.stageQueueKey ?? `${asg.serviceCode}:${asg.stageCode}`;
    const enriched: WorkAssignment = {
      ...asg,
      stageQueueKey,
      queueNumber: asg.queueNumber ?? 1,
    };
    this.db
      .prepare(
        `INSERT INTO work_assignments (
           id, order_id, shoe_id, service_code, stage_code, stage_queue_key,
           stage_order, queue_number, status, technician_id, archived, deadline_millis, created_at, data_json
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           queue_number = excluded.queue_number,
           status = excluded.status,
           technician_id = excluded.technician_id,
           archived = excluded.archived,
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
        JSON.stringify(enriched)
      );
    this.txDelta?.assignments.set(enriched.id, enriched);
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
    deepLinkScreen?: 'production_queue' | 'production_control_center' | 'qc' | 'tasks';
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
        if (task.status !== 'WAITING' && task.status !== 'READY') continue;
        const shoe = shoeMap.get(task.shoeId);
        if (!shoe || shoe.archived) continue;
        const qStatus: ShoeQueueStatus = shoe.queueStatus ?? 'ACTIVE';
        if (qStatus !== 'ACTIVE') {
          if (task.status === 'READY') {
            this.saveAssignment({ ...task, status: 'WAITING', updatedAt: now });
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
      stageHistory,
      notifications,
      queueOverrides,
      productionAuditLogs,
      serverTimestamp: now,
      stateVersion: this.stateVersion,
    };
  }

  getPublicAccounts(): {
    accounts: WorkshopMember[];
    pendingInvites: WorkshopInvite[];
    ownerInitialized: boolean;
    invitesCount: number;
    ownerEmail: string;
    needsCloudRestore: boolean;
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
    };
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

    const normalizedShoeLines = (shoeInput: NewShoeInput): ShoeServiceLine[] => {
      if (shoeInput.services && shoeInput.services.length > 0) {
        return shoeInput.services.map((line) => ({
          id: line.id,
          serviceCatalogCode: line.serviceCatalogCode,
          catalogDisplayName: line.catalogDisplayName,
          serviceCode: line.serviceCode,
          financialCategory: line.financialCategory,
          posPriceRp: Math.max(0, Number(line.posPriceRp) || 0),
          directMaterialCostRp: Math.max(0, Number(line.directMaterialCostRp) || 0),
          otherDirectCostRp: Math.max(0, Number(line.otherDirectCostRp) || 0),
          linkedInventoryItemId: line.linkedInventoryItemId ?? null,
          inventoryUsageQty: Math.max(0, Number(line.inventoryUsageQty) || 0),
        }));
      }
      return [
        {
          serviceCatalogCode: shoeInput.serviceCatalogCode,
          catalogDisplayName: shoeInput.catalogDisplayName,
          serviceCode: shoeInput.serviceCode,
          financialCategory: shoeInput.financialCategory,
          posPriceRp: Math.max(0, Number(shoeInput.posPriceRp) || 0),
          directMaterialCostRp: Math.max(0, Number(shoeInput.directMaterialCostRp) || 0),
          otherDirectCostRp: Math.max(0, Number(shoeInput.otherDirectCostRp) || 0),
          linkedInventoryItemId: shoeInput.linkedInventoryItemId ?? null,
          inventoryUsageQty: Math.max(0, Number(shoeInput.inventoryUsageQty) || 0),
        },
      ];
    };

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

      const subtotal = params.shoes.reduce(
        (a, s) => a + normalizedShoeLines(s).reduce((sum, l) => sum + Math.max(0, l.posPriceRp), 0),
        0
      );
      const totalBill = Math.max(
        0,
        subtotal + Math.max(0, params.billing.expressFeeRp) + Math.max(0, params.billing.deliveryFeeRp) - Math.max(0, params.billing.discountRp)
      );
      const paid = Math.max(0, params.billing.amountPaidRp);
      if (paid > totalBill && totalBill > 0) {
        throw new QueueEngineError(400, 'PAYMENT_EXCEEDS_BALANCE', 'Nominal DP / pembayaran tidak boleh melebihi total tagihan.');
      }
      const paymentStatus: OrderPaymentStatus = paid <= 0 ? 'UNPAID' : paid >= totalBill ? 'PAID' : 'DP';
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
        paymentMethod: params.billing.paymentMethod,
        orderSource:
          entityType === 'PARTNER' && params.billing.orderSource === 'POS_COUNTER'
            ? 'B2B'
            : params.billing.orderSource,
        recognizedAtMillis: null,
      };
      this.saveOrder(newOrder);

      const nextPaymentTxs = [...paymentTxs];
      if (paid > 0) {
        nextPaymentTxs.unshift({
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
        });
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

        const serviceLines = normalizedShoeLines(shoeInput);
        const primaryLine = serviceLines[0];
        const primaryTpl =
          templates.find((t) => t.code === primaryLine.serviceCode && t.active) ??
          templates.find((t) => t.code === primaryLine.serviceCode) ??
          templates[0];

        const flattenedStages: Array<{
          line: ShoeServiceLine;
          displayServiceName: string;
          stg: ServiceTemplate['stageConfigs'][number];
        }> = [];
        const lineNames: string[] = [];

        serviceLines.forEach((line) => {
          const tpl =
            templates.find((t) => t.code === line.serviceCode && t.active) ??
            templates.find((t) => t.code === line.serviceCode) ??
            templates[0];
          const displayServiceName = line.catalogDisplayName?.trim() || tpl.name;
          lineNames.push(displayServiceName);
          const activeStages = [...tpl.stageConfigs]
            .filter((s) => s.active)
            .sort((a, b) => a.orderIndex - b.orderIndex);
          activeStages.forEach((stg) => {
            flattenedStages.push({ line, displayServiceName, stg });
          });
        });

        const combinedServiceName = lineNames.join(' + ');
        const shoePosPriceRp = serviceLines.reduce((sum, l) => sum + Math.max(0, l.posPriceRp), 0);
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

        flattenedStages.forEach(({ line, displayServiceName, stg }, flatIdx) => {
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
            stageCode: stg.stageCode,
            stageName: serviceLines.length > 1 ? `${stg.name} (${displayServiceName})` : stg.name,
            stageOrder: flatIdx,
            requiredSkill: stg.requiredSkill,
            estimatedMinutes: stg.estimatedMinutes,
            wageSnapshotRp: stg.tariffRp,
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
          createdOrderPhotos.push({
            id: generateId('oph'),
            orderId,
            shoeId: targetShoe?.id ?? null,
            docType: p.docType,
            imageDataUrl: p.dataUrl,
            isPrimary: p.isPrimary ?? idx === 0,
            caption: p.caption ?? 'Kondisi Awal Sepatu',
            uploadedById: actor.id,
            uploadedByName: actor.displayName,
            fileSizeBytes: p.sizeBytes,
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

      stageQueueKeysToRecompute.forEach((k) => this.recomputeAllStageQueues(k));
      this.insertAuditLog(
        actor,
        'CREATE_ORDER',
        'Order',
        orderId,
        `Order ${orderNumber} [${entityType}] masuk antrean (${createdShoes.length} pair, total Rp${totalBill.toLocaleString('id-ID')})`
      );

      if (idempotencyKey) {
        this.db
          .prepare(
            'INSERT OR IGNORE INTO idempotency_keys (key, action, actor_id, response_json, created_at) VALUES (?, ?, ?, ?, ?)'
          )
          .run(idempotencyKey, 'CREATE_ORDER', actor.id, JSON.stringify({ orderId: newOrder.id, orderNumber }), now);
      }

      this.needsCloudRestore = false;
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

      return { assignment: started, snapshot: this.resolveSnapshotForMode(params.snapshotMode) };
    });
  }

  uploadWorkPhoto(params: {
    actorId: string;
    assignmentId: string;
    photoType: PhotoType;
    imageDataUrl: string;
    fileSizeBytes: number;
    caption?: string;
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

      const photo: WorkPhoto = {
        id: generateId('wph'),
        assignmentId: task.id,
        shoeId: task.shoeId,
        shoeCode: task.shoeCode,
        photoType: params.photoType,
        imageDataUrl: params.imageDataUrl,
        caption: params.caption ?? null,
        uploadedById: actor.id,
        uploadedByName: actor.displayName,
        fileSizeBytes: params.fileSizeBytes,
        createdAt: now,
      };
      const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
      this.setKv('workPhotos', [photo, ...workPhotos], now);
      this.saveAssignment({ ...task, photoCount: task.photoCount + 1, updatedAt: now });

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
      this.saveOrder({
        ...order,
        status: (isOrderCompleted ? 'COMPLETED' : 'IN_PROGRESS') as OrderStatus,
        recognizedAtMillis: isOrderCompleted ? (order.recognizedAtMillis ?? now) : order.recognizedAtMillis,
        updatedAt: now,
      });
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

  updateShoeFinancials(actorId: string | undefined, shoeId: string, posPriceRp: number, directMaterialCostRp: number): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const sRow = this.db.prepare('SELECT data_json FROM shoes WHERE id = ?').get(shoeId) as { data_json: string } | undefined;
      if (!sRow) throw new QueueEngineError(404, 'SHOE_NOT_FOUND', 'Sepatu tidak ditemukan.');
      const targetShoe = JSON.parse(sRow.data_json) as Shoe;
      const now = Date.now();
      const updatedShoe: Shoe = {
        ...targetShoe,
        posPriceRp: Math.max(0, posPriceRp),
        directMaterialCostRp: Math.max(0, directMaterialCostRp),
        updatedAt: now,
      };
      this.saveShoe(updatedShoe);

      const orderShoes = (
        this.db.prepare('SELECT data_json FROM shoes WHERE order_id = ?').all(targetShoe.orderId) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as Shoe);
      const newSubtotal = orderShoes.reduce((a, s) => a + s.posPriceRp, 0);

      const oRow = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(targetShoe.orderId) as { data_json: string } | undefined;
      if (oRow) {
        const o = JSON.parse(oRow.data_json) as Order;
        const totalBill = Math.max(0, newSubtotal + o.expressFeeRp + o.deliveryFeeRp - o.discountRp);
        const paymentStatus: OrderPaymentStatus = o.amountPaidRp <= 0 ? 'UNPAID' : o.amountPaidRp >= totalBill ? 'PAID' : 'DP';
        this.saveOrder({ ...o, posSubtotalRp: newSubtotal, totalBillRp: totalBill, paymentStatus, updatedAt: now });
      }
      this.insertAuditLog(actor, 'UPDATE_SHOE_FINANCIALS', 'Shoe', shoeId, `Update harga/HPP ${targetShoe.shoeCode}`);
      return this.getFullSnapshot();
    });
  }

  deleteOrder(actorId: string | undefined, orderId: string): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const oRow = this.db.prepare('SELECT data_json FROM orders WHERE id = ?').get(orderId) as { data_json: string } | undefined;
      const order = oRow ? (JSON.parse(oRow.data_json) as Order) : null;
      this.db.prepare('DELETE FROM orders WHERE id = ?').run(orderId);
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
      this.saveOrder({ ...order, status, updatedAt: now });
      this.insertAuditLog(actor, 'UPDATE_ORDER_STATUS', 'Order', orderId, `${order.orderNumber}: ${order.status} -> ${status}`);
      return this.getFullSnapshot();
    });
  }

  updateOrderDetails(actorId: string | undefined, orderId: string, input: OrderUpdateInput): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    if (!input.customerName || !input.customerName.trim()) {
      throw new QueueEngineError(400, 'INVALID_ORDER', 'Nama pelanggan / mitra wajib diisi.');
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
      const customers = this.getKv<Customer[]>('customers', []);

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

      const displayName = resolvedPartner?.partnerName ?? input.customerName.trim();
      const displayPhone = input.customerPhone !== undefined ? (input.customerPhone?.trim() || null) : (order.customerPhone ?? null);
      const nextDeadline =
        input.deadlineMillis && Number.isFinite(input.deadlineMillis) && input.deadlineMillis > 0
          ? Number(input.deadlineMillis)
          : order.deadlineMillis;

      const orderShoes = (
        this.db.prepare('SELECT data_json FROM shoes WHERE order_id = ? ORDER BY global_queue_seq ASC').all(order.id) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as Shoe);

      const shoePatchMap = new Map((input.shoes ?? []).map((s) => [s.id, s]));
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
        const nextPrice = patch ? Math.max(0, Number(patch.posPriceRp) || 0) : shoe.posPriceRp;
        const nextMatCost = patch ? Math.max(0, Number(patch.directMaterialCostRp) || 0) : shoe.directMaterialCostRp;
        const nextShoeDeadline =
          patch?.deadlineMillis && Number.isFinite(patch.deadlineMillis) && patch.deadlineMillis > 0
            ? Number(patch.deadlineMillis)
            : input.deadlineMillis
              ? nextDeadline
              : shoe.deadlineMillis;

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
          initialConditionNotes: nextNotes,
          posPriceRp: nextPrice,
          directMaterialCostRp: nextMatCost,
          deadlineMillis: nextShoeDeadline,
          updatedAt: now,
        };
        this.saveShoe(nextShoe);

        const nextSummary = `${nextShoe.brand}${nextShoe.model ? ` ${nextShoe.model}` : ''} (${nextShoe.color || '-'})`;
        const shoeAssignments = (
          this.db.prepare('SELECT data_json FROM work_assignments WHERE shoe_id = ?').all(shoe.id) as Array<{ data_json: string }>
        ).map((r) => JSON.parse(r.data_json) as WorkAssignment);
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
        return nextShoe;
      });

      const expressFeeRp = Math.max(0, Number(input.expressFeeRp ?? order.expressFeeRp) || 0);
      const deliveryFeeRp = Math.max(0, Number(input.deliveryFeeRp ?? order.deliveryFeeRp) || 0);
      const discountRp = Math.max(0, Number(input.discountRp ?? order.discountRp) || 0);
      const otherDirectCostRp = Math.max(0, Number(input.otherDirectCostRp ?? order.otherDirectCostRp ?? 0) || 0);
      const posSubtotalRp = updatedShoes.reduce((sum, s) => sum + Math.max(0, s.posPriceRp), 0);
      const totalBillRp = Math.max(0, posSubtotalRp + expressFeeRp + deliveryFeeRp - discountRp);

      if (order.amountPaidRp > totalBillRp && totalBillRp > 0) {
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
        deadlineMillis: nextDeadline,
        expressFeeRp,
        deliveryFeeRp,
        discountRp,
        otherDirectCostRp,
        posSubtotalRp,
        totalBillRp,
        paymentStatus,
        updatedAt: now,
      };
      this.saveOrder(updatedOrder);

      this.insertAuditLog(
        actor,
        'UPDATE_ORDER_DETAILS',
        'Order',
        order.id,
        `Order ${order.orderNumber} diperbarui (${displayName} • Total Rp${totalBillRp.toLocaleString('id-ID')})`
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

      // Keep approved stages in front with clean stageOrder
      approvedStages.forEach((asg, idx) => {
        const updatedApproved: WorkAssignment = {
          ...asg,
          stageOrder: idx,
          updatedAt: now,
        };
        this.saveAssignment(updatedApproved);
        finalAssignments.push(updatedApproved);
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
            wageSnapshotRp: Math.max(0, Number(item.wageSnapshotRp) || 0),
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
            wageSnapshotRp: Math.max(0, Number(item.wageSnapshotRp) || 0),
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
        this.saveOrder({
          ...ord,
          status: isOrderCompleted ? 'COMPLETED' : hasInProgress ? 'IN_PROGRESS' : 'OPEN',
          recognizedAtMillis: isOrderCompleted ? (ord.recognizedAtMillis ?? now) : null,
          updatedAt: now,
        });
      }

      affectedQueueKeys.forEach((key) => this.recomputeAllStageQueues(key));

      this.insertAuditLog(
        actor,
        'UPDATE_SHOE_STAGES',
        'Shoe',
        shoe.id,
        `Tahapan ${shoe.queueCode || shoe.shoeCode} diperbarui (${finalAssignments.length} tahap)`,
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
          estimatedMinutes: Math.max(5, Number(st.estimatedMinutes) || 15),
          requiredSkill: st.requiredSkill || template.code,
        };
      });

      const nextTpl: ServiceTemplate = {
        ...template,
        id: cleanId,
        name: cleanName,
        description: template.description?.trim() ?? '',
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
        const stageMap = new Map(normalizedStages.map((s) => [s.stageCode, s]));
        this.getAllAssignments().forEach((asg) => {
          if (asg.archived || asg.status === 'APPROVED' || asg.serviceCode !== nextTpl.code) return;
          const matchedStage = stageMap.get(asg.stageCode);
          if (!matchedStage) return;
          const techObj = asg.technicianId ? technicians.find((t) => t.id === asg.technicianId) : undefined;
          const effectiveWage =
            techObj && (settings.wagePolicyMethod === 'TECHNICIAN_BASED' || settings.wagePolicyMethod === 'HYBRID')
              ? this.computeTaskWage({ ...asg, wageSnapshotRp: matchedStage.tariffRp }, techObj).amountRp
              : matchedStage.tariffRp;
          const hasMultiSuffix = asg.stageName.includes(` (${asg.serviceName})`);
          const nextStageName = hasMultiSuffix ? `${matchedStage.name} (${asg.serviceName})` : matchedStage.name;

          this.saveAssignment({
            ...asg,
            stageName: nextStageName,
            estimatedMinutes: matchedStage.estimatedMinutes,
            wageSnapshotRp: effectiveWage,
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
        `Template ${nextTpl.name} v${nextTpl.version} disimpan (${normalizedStages.length} tahap${syncActiveRates ? `, ${syncedCount} tugas aktif tersinkron` : ''})`
      );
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
      const technicians = this.getKv<Technician[]>('technicians', []);
      const stageTariffByKey = new Map<string, number>();
      templates.forEach((tpl) => {
        tpl.stageConfigs.forEach((st) => {
          stageTariffByKey.set(`${tpl.code}:${st.stageCode}`, Math.max(0, st.tariffRp));
        });
      });

      let updatedCount = 0;
      this.getAllAssignments().forEach((asg) => {
        if (asg.archived || asg.status === 'APPROVED') return;
        const baseStageTariff = stageTariffByKey.get(`${asg.serviceCode}:${asg.stageCode}`) ?? asg.wageSnapshotRp;
        const techObj = asg.technicianId ? technicians.find((t) => t.id === asg.technicianId) : undefined;
        let nextWage = baseStageTariff;
        if (techObj) {
          nextWage = this.computeTaskWage({ ...asg, wageSnapshotRp: baseStageTariff }, techObj).amountRp;
        }
        if (nextWage !== asg.wageSnapshotRp) {
          this.saveAssignment({ ...asg, wageSnapshotRp: nextWage, updatedAt: now });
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
    photos: Array<{ dataUrl: string; sizeBytes: number; docType: OrderPhotoDocType; caption?: string; shoeId?: string | null }>,
    snapshotMode?: SnapshotResponseMode
  ): ServerStateSnapshot {
    const actor = this.requireActor(actorId);
    return this.runTx(() => {
      const now = Date.now();
      const existing = this.getKv<OrderPhoto[]>('orderPhotos', []);
      const items: OrderPhoto[] = photos.map((p, i) => ({
        id: generateId('oph'),
        orderId,
        shoeId: p.shoeId ?? null,
        docType: p.docType,
        imageDataUrl: p.dataUrl,
        isPrimary: i === 0,
        caption: p.caption ?? 'Dokumentasi Order',
        uploadedById: actor.id,
        uploadedByName: actor.displayName,
        fileSizeBytes: p.sizeBytes,
        createdAt: now,
      }));
      this.setKv('orderPhotos', [...items, ...existing], now);
      return this.resolveSnapshotForMode(snapshotMode, { addedOrderPhotos: items });
    });
  }

  loadDemoWorkshopData(actorId: string | undefined, forceOverwrite = false): ServerStateSnapshot {
    const actor = this.requireManager(actorId);
    const existingOrderCount = (this.db.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number }).c;
    if (existingOrderCount > 0) {
      if (actor.role !== 'OWNER' || !forceOverwrite) {
        throw new QueueEngineError(
          409,
          'EXISTING_DATABASE_PROTECTED',
          `Database sudah memiliki ${existingOrderCount} order aktif. Pembuatan data simulasi diblokir agar data produksi Anda tidak terhapus.`
        );
      }
    }
    this.createSafetyBackup('pre_demo_load');
    this.runTx(() => {
      this.db.exec(`
        DELETE FROM qc_inspections;
        DELETE FROM technician_earnings;
        DELETE FROM production_stage_history;
        DELETE FROM production_queue_overrides;
        DELETE FROM notifications;
        DELETE FROM work_assignments;
        DELETE FROM shoes;
        DELETE FROM orders;
        DELETE FROM idempotency_keys;
      `);
      const now = Date.now();
      const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(now));
      this.setKv('settings', { ...settings, orderSequence: 0, updatedAt: now }, now);
      this.setKv('workPhotos', [], now);
      this.setKv('orderPhotos', [], now);
    });

    const now = Date.now();
    const hour = 3_600_000;
    const day = 86_400_000;

    // 1. Order pertama (ORD-0001): 2 pasang Reglue + Deep Clean (masuk lebih awal -> Antrean #1)
    const o1 = this.createOrderWithShoes(actor.id, {
      customerName: 'Raka Pratama',
      customerPhone: '081234509876',
      notes: 'Sepatu lari & sneaker harian, sol depan renggang',
      deadlineHours: 36,
      createdAtOverride: now - 5 * hour,
      shoes: [
        {
          brand: 'Adidas',
          model: 'Samba OG',
          color: 'Hitam/Gum',
          material: 'Suede & Leather',
          serviceCode: 'REGLUE',
          initialConditionNotes: 'Outsole depan renggang perlu buffing & bonding',
          serviceCatalogCode: 'REGLUE_TOTAL',
          catalogDisplayName: 'Reglue Total',
          financialCategory: 'REPAIR_STRUCTURAL',
          posPriceRp: 125_000,
          directMaterialCostRp: 26_000,
          inventoryUsageQty: 0,
        },
        {
          brand: 'Nike',
          model: 'Pegasus 40',
          color: 'Putih/Biru',
          material: 'Mesh',
          serviceCode: 'DEEP_CLEAN',
          initialConditionNotes: 'Noda lumpur di toebox & midsole',
          serviceCatalogCode: 'DEEP_CLEAN_WHITE_MESH',
          catalogDisplayName: 'Deep Clean - White Mesh',
          financialCategory: 'DEEP_CLEANING',
          posPriceRp: 80_000,
          directMaterialCostRp: 14_000,
          inventoryUsageQty: 0,
        },
      ],
      billing: {
        expressFeeRp: 0,
        deliveryFeeRp: 0,
        discountRp: 0,
        amountPaidRp: 205_000,
        paymentMethod: 'QRIS',
        orderSource: 'POS_COUNTER',
      },
    });

    // 2. Order kedua (ORD-0002): 1 pasang Reglue masuk belakangan -> Antrean #2 (terkunci FIFO di Buffing sampai RS-001 claim/selesai)
    this.createOrderWithShoes(actor.id, {
      customerName: 'Nadia Kusuma',
      customerPhone: '081998877665',
      notes: 'Reglue minor sisi kanan & kiri',
      deadlineHours: 48,
      createdAtOverride: now - 3 * hour,
      shoes: [
        {
          brand: 'Vans',
          model: 'Old Skool',
          color: 'Hitam/Putih',
          material: 'Canvas & Suede',
          serviceCode: 'REGLUE',
          initialConditionNotes: 'Foxing tape samping terlepas',
          serviceCatalogCode: 'REGLUE_VULCANIZED',
          catalogDisplayName: 'Reglue Vulcanized',
          financialCategory: 'REPAIR_STRUCTURAL',
          posPriceRp: 110_000,
          directMaterialCostRp: 22_000,
          inventoryUsageQty: 0,
        },
      ],
      billing: {
        expressFeeRp: 0,
        deliveryFeeRp: 20_000,
        discountRp: 0,
        amountPaidRp: 100_000,
        paymentMethod: 'Transfer Bank',
        orderSource: 'WHATSAPP',
      },
    });

    // 3. Order ketiga (ORD-0003): Swap Sole Vibram & Unyellowing untuk menunjukkan workflow paralel independen
    const o3 = this.createOrderWithShoes(actor.id, {
      customerName: 'Bagas Wijaya',
      customerPhone: '085611223344',
      notes: 'Swap sole Vibram + unyellowing midsole Jordan',
      deadlineHours: 60,
      createdAtOverride: now - 2 * hour,
      shoes: [
        {
          brand: 'Salomon',
          model: 'XT-6',
          color: 'Olive',
          material: 'Synthetics',
          serviceCode: 'SWAP_SOLE',
          initialConditionNotes: 'Ganti tapak Vibram full',
          serviceCatalogCode: 'CUSTOM_SOLE_VIBRAM',
          catalogDisplayName: 'Custom Sole - Vibram',
          financialCategory: 'REPAIR_STRUCTURAL',
          posPriceRp: 450_000,
          directMaterialCostRp: 210_000,
          inventoryUsageQty: 1,
        },
        {
          brand: 'Jordan',
          model: '1 Low',
          color: 'Putih/Merah',
          material: 'Leather',
          serviceCode: 'UNYELLOWING',
          initialConditionNotes: 'Midsole menguning perlu UV box',
          serviceCatalogCode: 'UNYELLOWING',
          catalogDisplayName: 'Unyellowing',
          financialCategory: 'RESTORATION_RECOLORING',
          posPriceRp: 90_000,
          directMaterialCostRp: 22_000,
          inventoryUsageQty: 0,
        },
      ],
      billing: {
        expressFeeRp: 35_000,
        deliveryFeeRp: 0,
        discountRp: 25_000,
        amountPaidRp: 300_000,
        paymentMethod: 'QRIS',
        orderSource: 'POS_COUNTER',
      },
    });

    // Simulasikan progres nyata untuk ORD-0001 Deep Clean (Nike Pegasus) selesai 2 tahap awal agar terlihat variasi status
    const snap1 = this.getFullSnapshot();
    const deepCleanFirstStage = snap1.assignments.find(
      (a) => a.orderId === o1.order.id && a.serviceCode === 'DEEP_CLEAN' && a.stageCode === 'INSPECTION'
    );
    if (deepCleanFirstStage) {
      const placeholderImg =
        'data:image/svg+xml;utf8,' +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="100%" height="100%" fill="#101C28"/><text x="50%" y="50%" fill="#E5B339" font-family="sans-serif" font-size="16" text-anchor="middle">ReShoes SOP Photo</text></svg>'
        );
      this.claimStageTask({ actorId: 'acc_tek_02', assignmentId: deepCleanFirstStage.id, technicianId: 'tech_02' });
      this.startStageTask({ actorId: 'acc_tek_02', assignmentId: deepCleanFirstStage.id });
      this.uploadWorkPhoto({
        actorId: 'acc_tek_02',
        assignmentId: deepCleanFirstStage.id,
        photoType: 'BEFORE',
        imageDataUrl: placeholderImg,
        fileSizeBytes: 512,
        caption: 'Kondisi awal sebelum cleaning',
      });
      this.completeStageTask({
        actorId: 'acc_tek_02',
        assignmentId: deepCleanFirstStage.id,
        workNotes: 'Material mesh aman, noda lumpur siap masuk dry cleaning.',
      });
    }

    // Klaim tahap 1 Swap Sole (Inspection) oleh Andi agar terlihat status IN_PROGRESS pada dashboard
    const swapInspection = snap1.assignments.find(
      (a) => a.orderId === o3.order.id && a.serviceCode === 'SWAP_SOLE' && a.stageCode === 'INSPECTION'
    );
    if (swapInspection) {
      this.claimStageTask({ actorId: 'acc_tek_01', assignmentId: swapInspection.id, technicianId: 'tech_01' });
      this.startStageTask({ actorId: 'acc_tek_01', assignmentId: swapInspection.id });
    }

    // Seed 2 OPEX contoh jika belum ada
    const currentOpex = this.getKv<OperatingExpense[]>('operatingExpenses', []);
    if (currentOpex.length === 0) {
      this.setKv(
        'operatingExpenses',
        [
          {
            id: 'opex_d1',
            expenseDateMillis: now - 3 * day,
            categoryCode: 'RENT_UTILITIES',
            categoryName: 'Sewa & Utilitas',
            title: 'Listrik & Air Workshop',
            description: 'Tagihan utilitas bulanan workshop utama',
            amountRp: 120_000,
            paymentMethod: 'Transfer Bank',
            vendorName: 'PLN & PDAM',
            status: 'APPROVED',
            createdById: 'acc_owner',
            createdByName: 'Owner ReShoes',
            approvedById: 'acc_owner',
            createdAt: now - 3 * day,
            updatedAt: now - 3 * day,
          },
          {
            id: 'opex_d2',
            expenseDateMillis: now - day,
            categoryCode: 'PACKAGING_CONSUMABLES',
            categoryName: 'Packaging & Perlengkapan',
            title: 'Paper Bag & Silica Gel',
            description: 'Restock packaging serah terima order',
            amountRp: 45_000,
            paymentMethod: 'QRIS',
            vendorName: 'Toko Kemasan Jaya',
            status: 'APPROVED',
            createdById: 'acc_owner',
            createdByName: 'Owner ReShoes',
            approvedById: 'acc_owner',
            createdAt: now - day,
            updatedAt: now - day,
          },
        ],
        now
      );
    }

    this.needsCloudRestore = false;
    this.insertAuditLog(actor, 'LOAD_DEMO_DATA', 'System', 'demo', `${APP_ROLE_LABELS[actor.role]} memuat skenario antrean FIFO workshop`);
    return this.getFullSnapshot();
  }

  loadFullMonthSimulationData(
    actorId: string | undefined,
    opts?: { forceOverwrite?: boolean; days?: number }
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
    const actor = this.requireManager(actorId);
    const forceOverwrite = Boolean(opts?.forceOverwrite);
    const daysSpan = Math.min(60, Math.max(7, Math.round(opts?.days ?? 30)));
    const existingOrderCount = (this.db.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number }).c;
    if (existingOrderCount > 0) {
      if (actor.role !== 'OWNER' || !forceOverwrite) {
        throw new QueueEngineError(
          409,
          'EXISTING_DATABASE_PROTECTED',
          `Database sudah memiliki ${existingOrderCount} order aktif. Simulasi 1 bulan penuh diblokir agar data produksi Anda tidak terhapus.`
        );
      }
    }

    this.createSafetyBackup('pre_month_simulation');
    const baseNow = Date.now();
    const hour = 3_600_000;
    const day = 86_400_000;
    const dummyImg =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    // Reset only operational tables & operational KV (preserve accounts, member_pins, master templates/technicians/settings)
    this.runTx(() => {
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
      const settings = this.getKv<SystemSettings>('settings', createDefaultSystemSettings(baseNow));
      this.setKv('settings', { ...settings, orderSequence: 0, queueSequenceCounter: 0, updatedAt: baseNow }, baseNow);
      this.setKv('inventoryMovements', [], baseNow);
      this.setKv('pairInventoryUsage', [], baseNow);
      this.setKv('paymentTransactions', [], baseNow);
      this.setKv('holdRequests', [], baseNow);
      this.setKv('reworkRecords', [], baseNow);
      this.setKv('workPhotos', [], baseNow);
      this.setKv('orderPhotos', [], baseNow);
      this.setKv('payrolls', [], baseNow);
      this.setKv('payrollPayments', [], baseNow);
      this.setKv('adjustments', [], baseNow);
      this.setKv('operatingExpenses', [], baseNow);
      this.setKv('otherFinancialEntries', [], baseNow);
      this.setKv('customers', [], baseNow);

      const existingPartners = this.getKv<Partner[]>('partners', []);
      if (existingPartners.length === 0) {
        this.setKv(
          'partners',
          [
            {
              id: 'prt_sim_01',
              partnerCode: 'MTR-001',
              partnerName: 'SneakerHub Banjarbaru',
              contactPerson: 'Fajar Hidayat',
              phone: '081255001122',
              address: 'Jl. A. Yani KM 34, Banjarbaru',
              partnerType: 'RESELLER',
              paymentTerms: 'Termin 14 Hari',
              status: 'ACTIVE',
              notes: 'Mitra reseller rutin mingguan',
              pricingRules: [],
              createdAt: baseNow - daysSpan * day,
              updatedAt: baseNow - daysSpan * day,
            },
            {
              id: 'prt_sim_02',
              partnerCode: 'MTR-002',
              partnerName: 'Outlet Sepatu Martapura',
              contactPerson: 'Sari Wulandari',
              phone: '081344556677',
              address: 'Jl. Sekumpul Raya No. 18, Martapura',
              partnerType: 'LAUNDRY_PARTNER',
              paymentTerms: 'DP 50% + Pelunasan Ambil',
              status: 'ACTIVE',
              notes: 'Fokus deep clean & repaint',
              pricingRules: [],
              createdAt: baseNow - daysSpan * day,
              updatedAt: baseNow - daysSpan * day,
            },
            {
              id: 'prt_sim_03',
              partnerCode: 'MTR-003',
              partnerName: 'Komunitas Lari Kalsel',
              contactPerson: 'Hendro Susilo',
              phone: '085266778899',
              address: 'Lapangan Murjani, Banjarbaru',
              partnerType: 'COMMUNITY',
              paymentTerms: 'Cash / QRIS Kolektif',
              status: 'ACTIVE',
              notes: 'Order sepatu lari pasca event',
              pricingRules: [],
              createdAt: baseNow - daysSpan * day,
              updatedAt: baseNow - daysSpan * day,
            },
          ] satisfies Partner[],
          baseNow
        );
      }
    });

    const retailCustomers = [
      { name: 'Raka Pratama', phone: '081234509876' },
      { name: 'Nadia Kusuma', phone: '081998877665' },
      { name: 'Bagas Wijaya', phone: '085611223344' },
      { name: 'Dewi Anggraini', phone: '081277889900' },
      { name: 'Arif Rahman', phone: '085712345678' },
      { name: 'Sinta Permata', phone: '082198765432' },
      { name: 'Yoga Mahendra', phone: '081355667788' },
      { name: 'Lestari Putri', phone: '085233445566' },
      { name: 'Ilham Akbar', phone: '081290123456' },
      { name: 'Maya Sari', phone: '087811223344' },
      { name: 'Reza Pahlevi', phone: '081144556677' },
      { name: 'Farhan Nugroho', phone: '082211009988' },
    ];

    const shoeTemplates: Array<() => NewShoeInput> = [
      () => ({
        brand: 'Nike',
        model: 'Pegasus 40',
        color: 'Putih/Biru',
        material: 'Mesh',
        serviceCode: 'DEEP_CLEAN',
        initialConditionNotes: 'Noda lumpur di toebox & midsole',
        serviceCatalogCode: 'DEEP_CLEAN_WHITE_MESH',
        catalogDisplayName: 'Deep Clean - White Mesh',
        financialCategory: 'DEEP_CLEANING',
        posPriceRp: 80_000,
        directMaterialCostRp: 14_000,
        inventoryUsageQty: 0,
      }),
      () => ({
        brand: 'Adidas',
        model: 'Samba OG',
        color: 'Hitam/Gum',
        material: 'Suede & Leather',
        serviceCode: 'REGLUE',
        initialConditionNotes: 'Outsole depan renggang perlu buffing & bonding',
        serviceCatalogCode: 'REGLUE_TOTAL',
        catalogDisplayName: 'Reglue Total',
        financialCategory: 'REPAIR_STRUCTURAL',
        posPriceRp: 125_000,
        directMaterialCostRp: 26_000,
        inventoryUsageQty: 0,
      }),
      () => ({
        brand: 'Vans',
        model: 'Old Skool',
        color: 'Hitam/Putih',
        material: 'Canvas & Suede',
        serviceCode: 'REPAINT',
        initialConditionNotes: 'Warna canvas memudar perlu repaint ulang',
        serviceCatalogCode: 'REPAINT_CANVAS',
        catalogDisplayName: 'Repaint Canvas / Suede',
        financialCategory: 'RESTORATION_RECOLORING',
        posPriceRp: 150_000,
        directMaterialCostRp: 32_000,
        inventoryUsageQty: 0,
      }),
      () => ({
        brand: 'Jordan',
        model: '1 Low',
        color: 'Putih/Merah',
        material: 'Leather',
        serviceCode: 'UNYELLOWING',
        initialConditionNotes: 'Midsole menguning oksidasi',
        serviceCatalogCode: 'UNYELLOWING',
        catalogDisplayName: 'Unyellowing',
        financialCategory: 'RESTORATION_RECOLORING',
        posPriceRp: 90_000,
        directMaterialCostRp: 22_000,
        inventoryUsageQty: 0,
      }),
      () => ({
        brand: 'Salomon',
        model: 'XT-6',
        color: 'Olive',
        material: 'Synthetics',
        serviceCode: 'SWAP_SOLE',
        initialConditionNotes: 'Ganti tapak Vibram full',
        serviceCatalogCode: 'CUSTOM_SOLE_VIBRAM',
        catalogDisplayName: 'Custom Sole - Vibram',
        financialCategory: 'REPAIR_STRUCTURAL',
        posPriceRp: 450_000,
        directMaterialCostRp: 210_000,
        inventoryUsageQty: 1,
      }),
      () => ({
        brand: 'New Balance',
        model: '550',
        color: 'Putih/Hijau',
        material: 'Leather',
        serviceCode: 'DEEP_CLEAN',
        initialConditionNotes: 'Paket Deep Clean + Unyellowing midsole',
        serviceCatalogCode: 'DEEP_CLEAN_STANDARD',
        catalogDisplayName: 'Deep Clean + Unyellowing',
        financialCategory: 'DEEP_CLEANING',
        posPriceRp: 155_000,
        directMaterialCostRp: 34_000,
        inventoryUsageQty: 0,
        services: [
          {
            serviceCatalogCode: 'DEEP_CLEAN_STANDARD',
            catalogDisplayName: 'Deep Clean Standard',
            serviceCode: 'DEEP_CLEAN',
            financialCategory: 'DEEP_CLEANING',
            posPriceRp: 70_000,
            directMaterialCostRp: 12_000,
            inventoryUsageQty: 0,
          },
          {
            serviceCatalogCode: 'UNYELLOWING',
            catalogDisplayName: 'Unyellowing Midsole',
            serviceCode: 'UNYELLOWING',
            financialCategory: 'RESTORATION_RECOLORING',
            posPriceRp: 85_000,
            directMaterialCostRp: 22_000,
            inventoryUsageQty: 0,
          },
        ],
      }),
    ];

    const partnerSeeds = this.getKv<Partner[]>('partners', []);
    const techAccountMap: Record<ServiceCode, { accountId: string; techId: string }> = {
      REGLUE: { accountId: 'acc_tek_01', techId: 'tech_01' },
      SWAP_SOLE: { accountId: 'acc_tek_01', techId: 'tech_01' },
      DEEP_CLEAN: { accountId: 'acc_tek_02', techId: 'tech_02' },
      REPAINT: { accountId: 'acc_tek_03', techId: 'tech_03' },
      UNYELLOWING: { accountId: 'acc_tek_04', techId: 'tech_04' },
    };

    const paymentMethods = ['QRIS', 'Transfer Bank', 'Tunai'] as const;
    const sources = ['POS_COUNTER', 'WHATSAPP', 'RESELLER'] as const;

    const getAssignmentsForShoe = (shoeId: string): WorkAssignment[] =>
      (
        this.db
          .prepare('SELECT data_json FROM work_assignments WHERE shoe_id = ? ORDER BY stage_order ASC')
          .all(shoeId) as Array<{ data_json: string }>
      ).map((r) => JSON.parse(r.data_json) as WorkAssignment);

    const orderDateOverrideMap = new Map<string, number>();
    const shoeCompletionTimeMap = new Map<string, number>();
    const assignmentTimeMap = new Map<string, { claimed: number; started: number; completed: number; approved: number }>();

    const completeAssignmentFast = (asg: WorkAssignment, doneAtMillis: number, rejectOnce = false) => {
      const handler = techAccountMap[asg.serviceCode] ?? { accountId: 'acc_tek_01', techId: 'tech_01' };
      this.claimStageTask({ actorId: handler.accountId, assignmentId: asg.id, technicianId: handler.techId });
      this.startStageTask({ actorId: handler.accountId, assignmentId: asg.id });
      if (asg.requirePhotoBefore) {
        this.uploadWorkPhoto({
          actorId: handler.accountId,
          assignmentId: asg.id,
          photoType: 'BEFORE',
          imageDataUrl: dummyImg,
          fileSizeBytes: 128,
        });
      }
      if (asg.requirePhotoProcess) {
        this.uploadWorkPhoto({
          actorId: handler.accountId,
          assignmentId: asg.id,
          photoType: 'PROCESS',
          imageDataUrl: dummyImg,
          fileSizeBytes: 128,
        });
      }
      if (asg.requirePhotoAfter) {
        this.uploadWorkPhoto({
          actorId: handler.accountId,
          assignmentId: asg.id,
          photoType: 'AFTER',
          imageDataUrl: dummyImg,
          fileSizeBytes: 128,
        });
      }
      this.completeStageTask({
        actorId: handler.accountId,
        assignmentId: asg.id,
        workNotes: `Pengerjaan ${asg.stageName} selesai sesuai SOP.`,
      });
      if (rejectOnce) {
        this.qcDecision({
          actorId: actor.id,
          assignmentId: asg.id,
          approved: false,
          rejectionReason: 'Detail lem/finishing sisi samping perlu dirapikan ulang',
          defectCategory: 'WORKMANSHIP',
          additionalMaterialCostRp: 5_000,
          additionalLaborCostRp: 5_000,
        });
        this.startStageTask({ actorId: handler.accountId, assignmentId: asg.id });
        this.completeStageTask({
          actorId: handler.accountId,
          assignmentId: asg.id,
          workNotes: `Perbaikan rework ${asg.stageName} tuntas & rapi.`,
        });
      }
      if (asg.requireQc) {
        this.qcDecision({
          actorId: actor.id,
          assignmentId: asg.id,
          approved: true,
          notes: `QC ${asg.stageName} lolos standar ReShoes`,
        });
      }
      assignmentTimeMap.set(asg.id, {
        claimed: doneAtMillis - 45 * 60_000,
        started: doneAtMillis - 40 * 60_000,
        completed: doneAtMillis - 10 * 60_000,
        approved: doneAtMillis,
      });
    };

    const holdTargetShoeIds: string[] = [];
    const settlementPlan: Array<{ orderId: string; remainingRp: number; method: string; paidAtMillis: number }> = [];
    const historicalShoeJobs: Array<{
      orderId: string;
      shoe: Shoe;
      completionTime: number;
      rejectFirstStage: boolean;
    }> = [];

    const flushHistoricalCompletions = () => {
      if (historicalShoeJobs.length === 0) return;
      this.runTx(() => {
        const technicians = this.getKv<Technician[]>('technicians', []);
        const reworkList = this.getKv<ReworkRecord[]>('reworkRecords', []);
        const insertQcStmt = this.db.prepare(
          'INSERT INTO qc_inspections (id, assignment_id, shoe_id, created_at, data_json) VALUES (?, ?, ?, ?, ?)'
        );
        const insertEarnStmt = this.db.prepare(
          'INSERT OR IGNORE INTO technician_earnings (id, assignment_id, technician_id, period_month, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)'
        );

        const completedOrderIds = new Set<string>();
        historicalShoeJobs.forEach(({ orderId, shoe, completionTime, rejectFirstStage }) => {
          completedOrderIds.add(orderId);
          const stages = getAssignmentsForShoe(shoe.id);
          stages.forEach((asg, stIdx) => {
            const stageDoneTime = completionTime - (stages.length - 1 - stIdx) * 3 * hour;
            const handler = techAccountMap[asg.serviceCode] ?? { accountId: 'acc_tek_01', techId: 'tech_01' };
            const techObj = technicians.find((t) => t.id === handler.techId);
            const techName = techObj?.name ?? 'Teknisi';
            const wageInfo = this.computeTaskWage(asg, techObj);
            const rejectOnce = rejectFirstStage && stIdx === 0;

            if (rejectOnce) {
              const rejAt = stageDoneTime - 2 * hour;
              const rejQc: QcInspection = {
                id: generateId('qc'),
                assignmentId: asg.id,
                shoeId: asg.shoeId,
                shoeCode: asg.shoeCode,
                serviceName: asg.serviceName,
                stageName: asg.stageName,
                technicianId: handler.techId,
                technicianName: techName,
                inspectorId: actor.id,
                inspectorName: actor.displayName,
                result: 'REJECTED',
                notes: null,
                rejectionReason: 'Detail lem/finishing sisi samping perlu dirapikan ulang',
                createdAt: rejAt,
              };
              insertQcStmt.run(rejQc.id, rejQc.assignmentId, rejQc.shoeId, rejQc.createdAt, JSON.stringify(rejQc));
              reworkList.unshift({
                id: generateId('rwk'),
                shoeId: shoe.id,
                shoeCode: shoe.shoeCode,
                orderId: shoe.orderId,
                originalServiceName: asg.serviceName,
                originalTechnicianId: handler.techId,
                originalTechnicianName: techName,
                reworkReason: 'Detail lem/finishing sisi samping perlu dirapikan ulang',
                defectCategory: 'WORKMANSHIP',
                responsibleTechnicianId: handler.techId,
                responsibleTechnicianName: techName,
                additionalMaterialCostRp: 5_000,
                additionalLaborCostRp: 5_000,
                reworkDateMillis: rejAt,
                inspectorId: actor.id,
                inspectorName: actor.displayName,
                createdAt: rejAt,
              });
            }

            const qcRecord: QcInspection = {
              id: generateId('qc'),
              assignmentId: asg.id,
              shoeId: asg.shoeId,
              shoeCode: asg.shoeCode,
              serviceName: asg.serviceName,
              stageName: asg.stageName,
              technicianId: handler.techId,
              technicianName: techName,
              inspectorId: actor.id,
              inspectorName: asg.requireQc ? actor.displayName : 'Auto QC SOP',
              result: 'APPROVED',
              notes: asg.requireQc ? `QC ${asg.stageName} lolos standar ReShoes` : 'Auto-approved (tahap non-QC)',
              rejectionReason: null,
              createdAt: stageDoneTime,
            };
            insertQcStmt.run(qcRecord.id, qcRecord.assignmentId, qcRecord.shoeId, qcRecord.createdAt, JSON.stringify(qcRecord));

            const pm = currentPeriodMonth(stageDoneTime);
            const earningRecord: TechnicianEarning = {
              id: generateId('earn'),
              technicianId: handler.techId,
              technicianName: techName,
              technicianLevel: wageInfo.level,
              wageMethod: wageInfo.method,
              wageRateSnapshotRp: wageInfo.rateSnapshotRp,
              approvalStatus: 'APPROVED',
              assignmentId: asg.id,
              shoeId: asg.shoeId,
              shoeCode: asg.shoeCode,
              serviceName: asg.serviceName,
              stageName: asg.stageName,
              amountRp: wageInfo.amountRp,
              periodMonth: pm,
              payrollId: null,
              paidStatus: 'UNPAID',
              earnedAtMillis: stageDoneTime,
              createdAt: stageDoneTime,
            };
            insertEarnStmt.run(
              earningRecord.id,
              earningRecord.assignmentId,
              earningRecord.technicianId,
              earningRecord.periodMonth,
              earningRecord.createdAt,
              JSON.stringify(earningRecord)
            );

            const claimedAt = stageDoneTime - 45 * 60_000;
            const startedAt = stageDoneTime - 40 * 60_000;
            const completedAt = stageDoneTime - 10 * 60_000;
            this.saveAssignment({
              ...asg,
              status: 'APPROVED',
              technicianId: handler.techId,
              technicianName: techName,
              assignedToAccountId: handler.accountId,
              wageSnapshotRp: wageInfo.amountRp,
              workNotes: `Pengerjaan ${asg.stageName} selesai sesuai SOP.`,
              reworkCount: rejectOnce ? 1 : 0,
              claimedAtMillis: claimedAt,
              startedAtMillis: startedAt,
              completedAtMillis: completedAt,
              approvedAtMillis: stageDoneTime,
              updatedAt: stageDoneTime,
            });
            assignmentTimeMap.set(asg.id, {
              claimed: claimedAt,
              started: startedAt,
              completed: completedAt,
              approved: stageDoneTime,
            });
          });

          this.saveShoe({
            ...shoe,
            status: 'COMPLETED',
            queueStatus: 'COMPLETED',
            currentStageIndex: stages.length,
            totalStages: stages.length,
            recognizedRevenueAtMillis: completionTime,
            updatedAt: completionTime,
          });
        });

        this.setKv('reworkRecords', reworkList, baseNow);

        const allHistOrders = (this.db.prepare('SELECT data_json FROM orders').all() as Array<{ data_json: string }>).map(
          (r) => JSON.parse(r.data_json) as Order
        );
        allHistOrders.forEach((o) => {
          if (completedOrderIds.has(o.id)) {
            const cAt = orderDateOverrideMap.get(o.id) ?? o.createdAt;
            this.saveOrder({
              ...o,
              status: 'COMPLETED',
              recognizedAtMillis: cAt + 26 * hour,
              updatedAt: cAt + 26 * hour,
            });
          }
        });
      });
      this.recomputeAllStageQueues();
    };

    // Phase 1: Historical days (daysSpan - 1 down to 4) -> completed orders
    let orderIdx = 0;
    let flushedHistorical = false;
    for (let dayOffset = daysSpan - 1; dayOffset >= 0; dayOffset -= 1) {
      if (dayOffset <= 3 && !flushedHistorical) {
        flushHistoricalCompletions();
        flushedHistorical = true;
      }
      const dayTs = baseNow - dayOffset * day;
      const dayOfWeek = new Date(dayTs).getDay();
      // 1 order on slower weekdays, 2 orders on busy days / weekends / final days
      const ordersToday = dayOffset <= 2 ? 2 : dayOfWeek === 5 || dayOfWeek === 6 || dayOffset % 3 === 0 ? 2 : 1;

      for (let slot = 0; slot < ordersToday; slot += 1) {
        orderIdx += 1;
        const createdMillis = dayTs - (slot === 0 ? 5 * hour : 2 * hour);
        const isPartnerOrder = orderIdx % 5 === 0 && partnerSeeds.length > 0;
        const partner = isPartnerOrder ? partnerSeeds[(orderIdx / 5) % partnerSeeds.length] : undefined;
        const customer = retailCustomers[orderIdx % retailCustomers.length];

        const pairsCount = dayOffset <= 3 ? 1 : orderIdx % 4 === 0 ? 2 : 1;
        const shoes: NewShoeInput[] = [];
        if (dayOffset === 3 && slot === 0) {
          shoes.push(shoeTemplates[1]()); // REGLUE (stage 1 BONDING has requireQc: true -> PENDING_QC showcase)
        } else if (dayOffset === 3 && slot === 1) {
          shoes.push(shoeTemplates[2]()); // REPAINT (stage 0 PREPARATION has requireQc: true -> REWORK showcase)
        } else if (dayOffset === 2 && slot === 0) {
          shoes.push(shoeTemplates[4]()); // SWAP_SOLE (HOLD showcase)
        } else if (dayOffset === 2 && slot === 1) {
          shoes.push(shoeTemplates[3]()); // UNYELLOWING (IN_PROGRESS showcase)
        } else {
          for (let p = 0; p < pairsCount; p += 1) {
            const tplFn = shoeTemplates[(orderIdx + p) % shoeTemplates.length];
            shoes.push(tplFn());
          }
        }

        const subtotal = shoes.reduce(
          (s, sh) => s + (sh.services ? sh.services.reduce((a, l) => a + l.posPriceRp, 0) : sh.posPriceRp),
          0
        );
        const expressFeeRp = orderIdx % 7 === 0 ? 35_000 : 0;
        const deliveryFeeRp = orderIdx % 6 === 0 ? 15_000 : 0;
        const discountRp = isPartnerOrder ? Math.round(subtotal * 0.1) : orderIdx % 9 === 0 ? 15_000 : 0;
        const totalBill = Math.max(0, subtotal + expressFeeRp + deliveryFeeRp - discountRp);
        const method = paymentMethods[orderIdx % paymentMethods.length];

        // Leave ~3 unpaid/DP completed orders for realistic AR aging, rest DP 50% or 100% paid
        const leaveReceivable = (dayOffset === 24 || dayOffset === 14 || dayOffset === 5) && slot === 0;
        const initialPaid = leaveReceivable
          ? Math.round(totalBill * 0.5)
          : dayOffset >= 4
            ? Math.round(totalBill * 0.5)
            : orderIdx % 2 === 0
              ? totalBill
              : Math.round(totalBill * 0.5);

        const deadlineDays = expressFeeRp > 0 ? 1 : isPartnerOrder ? 4 : 3;
        const created = this.createOrderWithShoes(actor.id, {
          customerName: partner ? partner.partnerName : customer.name,
          customerPhone: partner ? partner.phone : customer.phone,
          notes: partner
            ? `Batch Mitra ${partner.partnerName} (${pairsCount} pasang)`
            : `Order simulasi harian ke-${orderIdx}`,
          deadlineDays,
          createdAtOverride: createdMillis,
          shoes,
          billing: {
            entityType: partner ? 'PARTNER' : 'CUSTOMER',
            partnerId: partner?.id ?? null,
            expressFeeRp,
            deliveryFeeRp,
            discountRp,
            amountPaidRp: initialPaid,
            paymentMethod: method,
            orderSource: partner ? 'B2B' : sources[orderIdx % sources.length],
          },
        });
        orderDateOverrideMap.set(created.order.id, createdMillis);

        const orderShoes = created.snapshot.shoes
          .filter((s) => s.orderId === created.order.id)
          .sort((a, b) => (a.globalQueueSeq ?? 0) - (b.globalQueueSeq ?? 0));

        if (dayOffset >= 4) {
          const completionTime = Math.min(baseNow - 2 * hour, createdMillis + 28 * hour);
          orderShoes.forEach((sh, shIdx) => {
            const shCompletion = completionTime + shIdx * 2 * hour;
            shoeCompletionTimeMap.set(sh.id, shCompletion);
            historicalShoeJobs.push({
              orderId: created.order.id,
              shoe: sh,
              completionTime: shCompletion,
              rejectFirstStage: (orderIdx === 12 || orderIdx === 21) && shIdx === 0,
            });
          });
          if (!leaveReceivable && totalBill > initialPaid) {
            settlementPlan.push({
              orderId: created.order.id,
              remainingRp: totalBill - initialPaid,
              method,
              paidAtMillis: completionTime + hour,
            });
          }
        } else if (dayOffset === 2 || dayOffset === 3) {
          // In-progress, PENDING_QC, REWORK, HOLD showcase
          orderShoes.forEach((sh, shIdx) => {
            const stages = getAssignmentsForShoe(sh.id);
            const firstStage = stages[0];
            if (!firstStage) return;
            const handler = techAccountMap[firstStage.serviceCode] ?? { accountId: 'acc_tek_01', techId: 'tech_01' };
            if (dayOffset === 3 && slot === 0 && shIdx === 0) {
              // Complete stage 0 + leave stage 1 PENDING_QC
              completeAssignmentFast(firstStage, createdMillis + 6 * hour, false);
              const refreshed = getAssignmentsForShoe(sh.id).find((a) => a.stageOrder === 1);
              if (refreshed) {
                this.claimStageTask({ actorId: handler.accountId, assignmentId: refreshed.id, technicianId: handler.techId });
                this.startStageTask({ actorId: handler.accountId, assignmentId: refreshed.id });
                if (refreshed.requirePhotoBefore) {
                  this.uploadWorkPhoto({
                    actorId: handler.accountId,
                    assignmentId: refreshed.id,
                    photoType: 'BEFORE',
                    imageDataUrl: dummyImg,
                    fileSizeBytes: 128,
                  });
                }
                if (refreshed.requirePhotoProcess) {
                  this.uploadWorkPhoto({
                    actorId: handler.accountId,
                    assignmentId: refreshed.id,
                    photoType: 'PROCESS',
                    imageDataUrl: dummyImg,
                    fileSizeBytes: 128,
                  });
                }
                if (refreshed.requirePhotoAfter) {
                  this.uploadWorkPhoto({
                    actorId: handler.accountId,
                    assignmentId: refreshed.id,
                    photoType: 'AFTER',
                    imageDataUrl: dummyImg,
                    fileSizeBytes: 128,
                  });
                }
                this.completeStageTask({
                  actorId: handler.accountId,
                  assignmentId: refreshed.id,
                  workNotes: 'Siap diperiksa QC Inspector.',
                });
              }
            } else if (dayOffset === 3 && slot === 1 && shIdx === 0) {
              // Active REWORK stage
              this.claimStageTask({ actorId: handler.accountId, assignmentId: firstStage.id, technicianId: handler.techId });
              this.startStageTask({ actorId: handler.accountId, assignmentId: firstStage.id });
              if (firstStage.requirePhotoBefore) {
                this.uploadWorkPhoto({
                  actorId: handler.accountId,
                  assignmentId: firstStage.id,
                  photoType: 'BEFORE',
                  imageDataUrl: dummyImg,
                  fileSizeBytes: 128,
                });
              }
              if (firstStage.requirePhotoProcess) {
                this.uploadWorkPhoto({
                  actorId: handler.accountId,
                  assignmentId: firstStage.id,
                  photoType: 'PROCESS',
                  imageDataUrl: dummyImg,
                  fileSizeBytes: 128,
                });
              }
              if (firstStage.requirePhotoAfter) {
                this.uploadWorkPhoto({
                  actorId: handler.accountId,
                  assignmentId: firstStage.id,
                  photoType: 'AFTER',
                  imageDataUrl: dummyImg,
                  fileSizeBytes: 128,
                });
              }
              this.completeStageTask({
                actorId: handler.accountId,
                assignmentId: firstStage.id,
                workNotes: 'Percobaan pertama sebelum pengecekan QC.',
              });
              this.qcDecision({
                actorId: actor.id,
                assignmentId: firstStage.id,
                approved: false,
                rejectionReason: 'Midsole bagian tumit masih perlu pembersihan ulang',
                defectCategory: 'WORKMANSHIP',
              });
            } else if (dayOffset === 2 && slot === 0 && shIdx === 0) {
              // Put on HOLD
              this.supervisorHoldRelease({
                actorId: actor.id,
                shoeId: sh.id,
                queueStatus: 'HOLD',
                reason: 'Menunggu konfirmasi customer penggantian insole',
              });
              holdTargetShoeIds.push(sh.id);
            } else if (dayOffset === 2 && slot === 1 && shIdx === 0) {
              // Actively IN_PROGRESS by technician + create 1 pending hold request on second pair if present
              this.claimStageTask({ actorId: handler.accountId, assignmentId: firstStage.id, technicianId: handler.techId });
              this.startStageTask({ actorId: handler.accountId, assignmentId: firstStage.id });
            }
          });
        }
        // dayOffset 1 & 0 remain READY/WAITING in active FIFO queue!
      }
    }

    if (!flushedHistorical) {
      flushHistoricalCompletions();
    }

    // Apply settlement payments for historical completed orders
    settlementPlan.forEach((p) => {
      this.recordPosPayment(actor.id, p.orderId, p.remainingRp, p.method, 'Pelunasan saat pengambilan sepatu');
    });

    // Backdate historical timestamps consistently so 30-day charts, AR aging & technician KPIs reflect the full month
    this.runTx(() => {
      const settlementTimeByOrder = new Map(settlementPlan.map((p) => [p.orderId, p.paidAtMillis]));
      const allOrders = (this.db.prepare('SELECT data_json FROM orders').all() as Array<{ data_json: string }>).map(
        (r) => JSON.parse(r.data_json) as Order
      );
      allOrders.forEach((o) => {
        const createdAt = orderDateOverrideMap.get(o.id) ?? o.createdAt;
        const settledAt = settlementTimeByOrder.get(o.id);
        this.saveOrder({
          ...o,
          createdAt,
          recognizedAtMillis: o.status === 'COMPLETED' ? (settledAt ?? createdAt + 26 * hour) : o.recognizedAtMillis,
          updatedAt: o.status === 'COMPLETED' ? (settledAt ?? createdAt + 26 * hour) : o.updatedAt,
        });
      });

      const allShoes = this.getAllShoes();
      allShoes.forEach((sh) => {
        const doneAt = shoeCompletionTimeMap.get(sh.id);
        if (doneAt) {
          this.saveShoe({
            ...sh,
            recognizedRevenueAtMillis: doneAt,
            updatedAt: doneAt,
          });
        }
      });

      const asgToTime = new Map<string, number>();
      this.getAllAssignments().forEach((asg) => {
        const tm = assignmentTimeMap.get(asg.id);
        if (tm) {
          asgToTime.set(asg.id, tm.approved);
          this.saveAssignment({
            ...asg,
            claimedAtMillis: tm.claimed,
            startedAtMillis: tm.started,
            completedAtMillis: tm.completed,
            approvedAtMillis: tm.approved,
            updatedAt: tm.approved,
          });
        }
      });

      const earningRows = this.db.prepare('SELECT id, data_json FROM technician_earnings').all() as Array<{
        id: string;
        data_json: string;
      }>;
      const updateEarningStmt = this.db.prepare(
        'UPDATE technician_earnings SET period_month = ?, created_at = ?, data_json = ? WHERE id = ?'
      );
      earningRows.forEach((r) => {
        const e = JSON.parse(r.data_json) as TechnicianEarning;
        const t = asgToTime.get(e.assignmentId) ?? e.earnedAtMillis;
        const pm = currentPeriodMonth(t);
        updateEarningStmt.run(pm, t, JSON.stringify({ ...e, earnedAtMillis: t, createdAt: t, periodMonth: pm }), r.id);
      });

      const qcRows = this.db.prepare('SELECT id, data_json FROM qc_inspections').all() as Array<{
        id: string;
        data_json: string;
      }>;
      const updateQcStmt = this.db.prepare('UPDATE qc_inspections SET created_at = ?, data_json = ? WHERE id = ?');
      qcRows.forEach((r) => {
        const q = JSON.parse(r.data_json) as QcInspection;
        const t = asgToTime.get(q.assignmentId) ?? q.createdAt;
        updateQcStmt.run(t, JSON.stringify({ ...q, createdAt: t }), r.id);
      });

      const ptx = this.getKv<PaymentTransaction[]>('paymentTransactions', []).map((tx) => {
        const orderCreated = orderDateOverrideMap.get(tx.orderId);
        const settledAt = settlementTimeByOrder.get(tx.orderId);
        const targetTs = tx.transactionType === 'PAYMENT' && settledAt ? settledAt : (orderCreated ?? tx.paymentDateMillis);
        return {
          ...tx,
          paymentDateMillis: targetTs,
          createdAt: targetTs,
        };
      });
      this.setKv('paymentTransactions', ptx, baseNow);

      // Seed 8 realistic OPEX records spread across the 30-day window
      const opexSeed: OperatingExpense[] = [
        {
          id: 'opex_m1',
          expenseDateMillis: baseNow - 28 * day,
          categoryCode: 'RENT_UTILITIES',
          categoryName: 'Sewa & Utilitas',
          title: 'Sewa Tempat Workshop Bulanan',
          description: 'Sewa ruko operasional ReShoes Banjarbaru',
          amountRp: 2_250_000,
          paymentMethod: 'Transfer Bank',
          vendorName: 'Bpk. Ahmad (Pemilik Ruko)',
          status: 'APPROVED',
          createdById: actor.id,
          createdByName: actor.displayName,
          approvedById: actor.id,
          createdAt: baseNow - 28 * day,
          updatedAt: baseNow - 28 * day,
        },
        {
          id: 'opex_m2',
          expenseDateMillis: baseNow - 24 * day,
          categoryCode: 'RENT_UTILITIES',
          categoryName: 'Sewa & Utilitas',
          title: 'Listrik, Air & Internet Fiber',
          description: 'Tagihan utilitas workshop & WiFi kasir',
          amountRp: 485_000,
          paymentMethod: 'Transfer Bank',
          vendorName: 'PLN, PDAM & IndiHome',
          status: 'APPROVED',
          createdById: actor.id,
          createdByName: actor.displayName,
          approvedById: actor.id,
          createdAt: baseNow - 24 * day,
          updatedAt: baseNow - 24 * day,
        },
        {
          id: 'opex_m3',
          expenseDateMillis: baseNow - 20 * day,
          categoryCode: 'PACKAGING_CONSUMABLES',
          categoryName: 'Packaging & Perlengkapan',
          title: 'Restock Paper Bag, Silica Gel & Wrap',
          description: 'Perlengkapan serah terima 1 bulan',
          amountRp: 240_000,
          paymentMethod: 'QRIS',
          vendorName: 'Toko Kemasan Borneo',
          status: 'APPROVED',
          createdById: actor.id,
          createdByName: actor.displayName,
          approvedById: actor.id,
          createdAt: baseNow - 20 * day,
          updatedAt: baseNow - 20 * day,
        },
        {
          id: 'opex_m4',
          expenseDateMillis: baseNow - 16 * day,
          categoryCode: 'MARKETING_PROMO',
          categoryName: 'Marketing & Promosi',
          title: 'Iklan Instagram & Promo Banjarbaru',
          description: 'Kampanye Ads area Banjarbaru & Martapura',
          amountRp: 350_000,
          paymentMethod: 'Transfer Bank',
          vendorName: 'Meta Ads',
          status: 'APPROVED',
          createdById: actor.id,
          createdByName: actor.displayName,
          approvedById: actor.id,
          createdAt: baseNow - 16 * day,
          updatedAt: baseNow - 16 * day,
        },
        {
          id: 'opex_m5',
          expenseDateMillis: baseNow - 12 * day,
          categoryCode: 'EQUIPMENT_MAINTENANCE',
          categoryName: 'Pemeliharaan Peralatan',
          title: 'Servis Mesin Press & Pengering UV',
          description: 'Kalibrasi suhu UV box & karet press sol',
          amountRp: 175_000,
          paymentMethod: 'Tunai',
          vendorName: 'Teknisi Mesin Banua',
          status: 'APPROVED',
          createdById: actor.id,
          createdByName: actor.displayName,
          approvedById: actor.id,
          createdAt: baseNow - 12 * day,
          updatedAt: baseNow - 12 * day,
        },
        {
          id: 'opex_m6',
          expenseDateMillis: baseNow - 8 * day,
          categoryCode: 'DELIVERY_TRANSPORT',
          categoryName: 'Transportasi & Antar-Jemput',
          title: 'BBM & Kurir Antar-Jemput Pelanggan',
          description: 'Operasional pickup & delivery radius kota',
          amountRp: 160_000,
          paymentMethod: 'Tunai',
          vendorName: 'Operasional Kurir',
          status: 'APPROVED',
          createdById: actor.id,
          createdByName: actor.displayName,
          approvedById: actor.id,
          createdAt: baseNow - 8 * day,
          updatedAt: baseNow - 8 * day,
        },
        {
          id: 'opex_m7',
          expenseDateMillis: baseNow - 3 * day,
          categoryCode: 'PACKAGING_CONSUMABLES',
          categoryName: 'Packaging & Perlengkapan',
          title: 'Sikat Suede, Lap Microfiber & Primer',
          description: 'Penambahan consumable workshop tengah bulan',
          amountRp: 195_000,
          paymentMethod: 'QRIS',
          vendorName: 'Supplier Care Jaya',
          status: 'APPROVED',
          createdById: actor.id,
          createdByName: actor.displayName,
          approvedById: actor.id,
          createdAt: baseNow - 3 * day,
          updatedAt: baseNow - 3 * day,
        },
        {
          id: 'opex_m8',
          expenseDateMillis: baseNow - day,
          categoryCode: 'ADMIN_OFFICE',
          categoryName: 'Administrasi & Kantor',
          title: 'Kertas Thermal & Tinta Nota POS',
          description: 'Menunggu approval Owner',
          amountRp: 85_000,
          paymentMethod: 'Tunai',
          vendorName: 'ATK Martapura',
          status: 'DRAFT',
          createdById: 'acc_admin',
          createdByName: 'Admin Workshop & QC',
          approvedById: null,
          createdAt: baseNow - day,
          updatedAt: baseNow - day,
        },
      ];
      this.setKv('operatingExpenses', opexSeed, baseNow);

      const otherEntries: OtherFinancialEntry[] = [
        {
          id: 'oth_m1',
          entryDateMillis: baseNow - 15 * day,
          entryType: 'OTHER_INCOME',
          title: 'Penjualan Tali Sepatu & Foam Cleaner Botol',
          notes: 'Penjualan aksesoris retail di konter kasir',
          amountRp: 275_000,
          createdById: actor.id,
          createdByName: actor.displayName,
          createdAt: baseNow - 15 * day,
        },
        {
          id: 'oth_m2',
          entryDateMillis: baseNow - 5 * day,
          entryType: 'TAX_EXPENSE',
          title: 'PPh Final UMKM 0.5% (Simulasi Bulanan)',
          notes: 'Estimasi pajak bulanan',
          amountRp: 45_000,
          createdById: actor.id,
          createdByName: actor.displayName,
          createdAt: baseNow - 5 * day,
        },
      ];
      this.setKv('otherFinancialEntries', otherEntries, baseNow);

      if (holdTargetShoeIds.length > 0) {
        const heldShoe = allShoes.find((s) => s.id === holdTargetShoeIds[0]);
        if (heldShoe) {
          this.setKv(
            'holdRequests',
            [
              {
                id: 'hreq_sim_01',
                shoeId: heldShoe.id,
                shoeCode: heldShoe.shoeCode,
                orderId: heldShoe.orderId,
                orderNumber: heldShoe.orderNumber,
                technicianId: 'tech_01',
                technicianName: 'Andi',
                requestedByAccountId: 'acc_tek_01',
                reason: 'Menunggu konfirmasi customer penggantian insole',
                requestedDurationMinutes: 120,
                status: 'APPROVED',
                reviewedById: actor.id,
                reviewedByName: actor.displayName,
                reviewNotes: 'Disetujui sampai customer balas WA',
                reviewedAt: baseNow - day,
                releasedAt: null,
                createdAt: baseNow - 2 * day,
                updatedAt: baseNow - day,
              } as HoldRequest,
            ],
            baseNow
          );
        }
      }
    });

    // Generate payroll slips for each period month that has earnings & record 1 sample payment
    const distinctMonths = Array.from(
      new Set(
        (
          this.db.prepare('SELECT DISTINCT period_month FROM technician_earnings').all() as Array<{ period_month: string }>
        ).map((r) => r.period_month)
      )
    ).sort();
    distinctMonths.forEach((pm) => {
      this.generateMonthlyPayroll(actor.id, pm);
    });
    const generatedPayrolls = this.getKv<Payroll[]>('payrolls', []);
    if (generatedPayrolls.length > 0) {
      const firstPay = generatedPayrolls[0];
      if (firstPay.outstandingRp > 0) {
        this.recordPayrollPayment(actor.id, {
          payrollId: firstPay.id,
          amountRp: Math.round(firstPay.outstandingRp * 0.5),
          method: 'Transfer Bank',
          referenceNote: 'Pembayaran bertahap gaji teknisi (simulasi)',
        });
      }
    }

    this.recomputeAllStageQueues();
    this.insertAuditLog(
      actor,
      'LOAD_MONTH_SIMULATION',
      'System',
      'simulation_30d',
      `${APP_ROLE_LABELS[actor.role]} memuat simulasi penuh ${daysSpan} hari`
    );

    const snapshot = this.getFullSnapshot();
    const completedShoesCount = snapshot.shoes.filter((s) => s.status === 'COMPLETED').length;
    const activeQueueCount = snapshot.shoes.filter(
      (s) => !s.archived && s.status !== 'COMPLETED' && s.status !== 'ARCHIVED'
    ).length;

    return {
      snapshot,
      summary: {
        daysSpan,
        ordersCount: snapshot.orders.length,
        shoesCount: snapshot.shoes.length,
        completedShoesCount,
        activeQueueCount,
        earningsCount: snapshot.earnings.length,
        opexCount: snapshot.operatingExpenses.length,
      },
    };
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
      return this.getFullSnapshot();
    });
  }

  generateMonthlyPayroll(
    actorId: string | undefined,
    periodMonth: string
  ): { generatedCount: number; snapshot: ServerStateSnapshot } {
    const actor = this.requireManager(actorId);
    return this.runTx(() => {
      const now = Date.now();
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
      const payrolls = this.getKv<Payroll[]>('payrolls', []);
      const matchingPayroll = payrolls.find(
        (p) => p.id === earning.payrollId || (p.technicianId === earning.technicianId && p.periodMonth === earning.periodMonth)
      );
      if (matchingPayroll) {
        const periodRows = this.db
          .prepare('SELECT data_json FROM technician_earnings WHERE technician_id = ? AND period_month = ?')
          .all(earning.technicianId, earning.periodMonth) as Array<{ data_json: string }>;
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
    backupsCount: number;
    lastBackupAt: number | null;
    counts: {
      orders: number;
      shoes: number;
      assignments: number;
      customers: number;
      earnings: number;
    };
  } {
    this.requireManager(actorId);
    const backupDir = this.getBackupDir();
    let backupsCount = 0;
    let lastBackupAt: number | null = null;
    if (backupDir && fs.existsSync(backupDir)) {
      const files = fs
        .readdirSync(backupDir)
        .filter((f) => f.endsWith('.db'))
        .map((f) => fs.statSync(path.join(backupDir, f)).mtimeMs)
        .sort((a, b) => b - a);
      backupsCount = files.length;
      lastBackupAt = files[0] ?? null;
    }
    const countOf = (table: string) =>
      (this.db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c;
    return {
      engine: 'SQLite WAL (Non-Destructive Additive Migration)',
      schemaVersion: this.getKv<number>('schema_version', CURRENT_APP_SCHEMA_VERSION),
      persistentFile: this.dbFilePath !== ':memory:',
      needsCloudRestore: this.needsCloudRestore,
      backupsCount,
      lastBackupAt,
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
    if (actor.role !== 'OWNER') {
      throw new QueueEngineError(403, 'FORBIDDEN_OWNER_ONLY', 'Hanya Owner yang dapat membuat checkpoint backup database.');
    }
    const backupFile = this.createSafetyBackup('manual_checkpoint');
    this.insertAuditLog(actor, 'MANUAL_DB_BACKUP', 'System', 'backup', 'Owner membuat backup pengaman database (.db)');
    return {
      backupFile: backupFile ? path.basename(backupFile) : null,
      info: this.getDatabasePersistenceInfo(actorId),
    };
  }

  exportSystemBackupPayload(): {
    exportedAt: number;
    schemaVersion: number;
    snapshot: ServerStateSnapshot;
    pinRecords: Array<{ memberId: string; pinHash: string; updatedAt: number }>;
  } {
    const pinRecords = (
      this.db.prepare('SELECT member_id, pin_hash, updated_at FROM member_pins').all() as Array<{
        member_id: string;
        pin_hash: string;
        updated_at: number;
      }>
    ).map((r) => ({ memberId: r.member_id, pinHash: r.pin_hash, updatedAt: r.updated_at }));
    return {
      exportedAt: Date.now(),
      schemaVersion: CURRENT_APP_SCHEMA_VERSION,
      snapshot: this.getFullSnapshot(),
      pinRecords,
    };
  }

  exportPortableBackup(actorId: string | undefined): {
    exportedAt: number;
    schemaVersion: number;
    snapshot: ServerStateSnapshot;
    pinRecords: Array<{ memberId: string; pinHash: string; updatedAt: number }>;
  } {
    const actor = this.requireActor(actorId);
    if (actor.role !== 'OWNER') {
      throw new QueueEngineError(403, 'FORBIDDEN_OWNER_ONLY', 'Hanya Owner yang dapat mengekspor backup penuh database.');
    }
    this.createSafetyBackup('owner_export');
    return this.exportSystemBackupPayload();
  }

  private normalizeBackupPayload(rawPayload: unknown): {
    snapshot: Partial<ServerStateSnapshot>;
    pinRecords?: Array<{ memberId: string; pinHash: string; updatedAt?: number }>;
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
          return {
            snapshot: snap,
            pinRecords: Array.isArray(obj.pinRecords)
              ? (obj.pinRecords as Array<{ memberId: string; pinHash: string; updatedAt?: number }>)
              : undefined,
          };
        }
      }
      if (Array.isArray(obj.orders)) {
        return {
          snapshot: obj as Partial<ServerStateSnapshot>,
          pinRecords: Array.isArray(obj.pinRecords)
            ? (obj.pinRecords as Array<{ memberId: string; pinHash: string; updatedAt?: number }>)
            : undefined,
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
    },
    sourceLabel = 'Supabase Auto-Restore'
  ): ServerStateSnapshot {
    return this.restoreBackupInternal(null, payload, sourceLabel).snapshot;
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
    if (actor.role !== 'OWNER') {
      throw new QueueEngineError(403, 'FORBIDDEN_OWNER_ONLY', 'Hanya Owner yang dapat memulihkan backup database.');
    }
    return this.restoreBackupInternal(actor, payload, 'Owner memulihkan database dari backup');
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

    const result = this.runTx(() => {
      const now = Date.now();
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
      ];
      arrayKvKeys.forEach((k) => {
        const val = s[k];
        if (Array.isArray(val)) {
          this.setKv(k, val, now);
        }
      });

      // Preserve/restore members cleanly and guarantee active Owner continuity
      const existingMembers = this.getKv<WorkshopMember[]>('members', createDefaultWorkshopMembers(now));
      let nextMembers: WorkshopMember[] = Array.isArray(s.members) && s.members.length > 0 ? [...s.members] : [...existingMembers];
      let sessionMember: WorkshopMember = actor ?? nextMembers.find((m) => m.role === 'OWNER' && m.active) ?? createDefaultWorkshopMembers(now)[0];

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
        } else if (anyActiveOwner) {
          sessionMember = anyActiveOwner;
        } else {
          // Backup has no active OWNER at all -> keep current Owner active so access is not locked out
          const preservedOwner: WorkshopMember = { ...actor, active: true, updatedAt: now };
          nextMembers = [preservedOwner, ...nextMembers.filter((m) => m.id !== preservedOwner.id)];
          sessionMember = preservedOwner;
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
        const sanitizedOrder: Order = {
          ...rawOrder,
          id: orderId,
          orderNumber,
          createdAt: Number.isFinite(rawOrder.createdAt) ? rawOrder.createdAt : now,
          updatedAt: Number.isFinite(rawOrder.updatedAt) ? rawOrder.updatedAt : now,
          status: rawOrder.status || 'OPEN',
          archived: Boolean(rawOrder.archived),
        };
        this.saveOrder(sanitizedOrder);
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
        const sanitizedShoe: Shoe = {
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
        this.saveShoe(sanitizedShoe);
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
        const sanitizedAsg: WorkAssignment = {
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
        this.saveAssignment(sanitizedAsg);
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
            `INSERT OR REPLACE INTO production_stage_history (id, order_id, shoe_id, assignment_id, created_at, data_json)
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
          .prepare('INSERT OR REPLACE INTO qc_inspections (id, assignment_id, shoe_id, created_at, data_json) VALUES (?, ?, ?, ?, ?)')
          .run(qc.id, qc.assignmentId, qc.shoeId, qc.createdAt, JSON.stringify(qc));
      });

      const seenEarningAssignmentIds = new Set<string>();
      (Array.isArray(s.earnings) ? s.earnings : []).forEach((e) => {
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

      (Array.isArray(s.notifications) ? s.notifications : []).forEach((n, idx) => {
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

      this.setKv('schema_version', CURRENT_APP_SCHEMA_VERSION, now);
      this.setKv('app_build_tag', CURRENT_APP_BUILD_TAG, now);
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
        refreshedMembers.find((m) => m.role === 'OWNER' && m.active) ??
        sessionMember;

      return {
        snapshot: this.getFullSnapshot(),
        sessionMember: finalSessionMember,
      };
    });

    this.needsCloudRestore = false;
    return result;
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
}
