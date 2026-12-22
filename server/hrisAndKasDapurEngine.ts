import type { DatabaseSync } from 'node:sqlite';
import {
  buildMonthlyLockSummary,
  calculateLateAndPenalty,
  canLockAttendanceMonth,
  createDefaultAttendanceSettings,
  createDefaultWorkSchedule,
  createInitialRateLog,
  evaluateGpsVerification,
  formatDateYmd,
  formatMonthKey,
  resolveScheduleForMemberOnDate,
} from '../src/domain/hrisAttendanceEngine.ts';
import {
  buildKasDapurReconciliationSnapshot,
  computeKasDapurLedgerState,
  createDefaultKasDapurCategories,
  createDefaultKasDapurSettings,
} from '../src/domain/kasDapurEngine.ts';
import type {
  AppRole,
  AppScreenId,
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
  HolidayCalendarItem,
  KasDapurAttachment,
  KasDapurCategory,
  KasDapurDirection,
  KasDapurExpenseRequest,
  KasDapurReconciliation,
  KasDapurSettings,
  KasDapurTransaction,
  KasDapurTransactionType,
  LeaveRequestType,
  PenaltyPaymentMethod,
  ProductionNotificationType,
  WorkSchedule,
  WorkScheduleAssignment,
  WorkshopMember,
} from '../src/types/models.ts';
import { generateId } from '../src/utils/formatters.ts';

export class HrisKasError extends Error {
  statusCode: number;
  code: string;
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface EngineCallbacks {
  getMembers: () => WorkshopMember[];
  notifyUser: (params: {
    userId: string;
    workOrderId: string;
    shoeCode: string;
    type: ProductionNotificationType;
    title: string;
    message: string;
    idempotencyKey: string;
    deepLinkScreen: AppScreenId;
  }) => void;
  notifyManagers: (params: {
    workOrderId: string;
    shoeCode: string;
    type: ProductionNotificationType;
    title: string;
    message: string;
    keyPrefix: string;
    deepLinkScreen: AppScreenId;
  }) => void;
  insertAuditLog: (
    actor: WorkshopMember,
    action: string,
    entityType: string,
    entityId: string,
    details: string,
    extra?: { oldValue?: string | null; newValue?: string | null; reason?: string | null }
  ) => void;
}

export interface HrisKasSnapshotSlice {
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
}

export class HrisAndKasDapurEngine {
  private db: DatabaseSync;
  private cb: EngineCallbacks;

  constructor(db: DatabaseSync, callbacks: EngineCallbacks) {
    this.db = db;
    this.cb = callbacks;
  }

  initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS attendance_settings (
        id TEXT PRIMARY KEY,
        updated_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS attendance_rate_history (
        id TEXT PRIMARY KEY,
        rate_version INTEGER NOT NULL,
        effective_from TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS work_schedules (
        id TEXT PRIMARY KEY,
        is_default INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        updated_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS work_schedule_assignments (
        id TEXT PRIMARY KEY,
        member_id TEXT NOT NULL,
        schedule_id TEXT NOT NULL REFERENCES work_schedules(id) ON DELETE CASCADE,
        effective_from TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_wsa_member ON work_schedule_assignments(member_id, effective_from DESC);

      CREATE TABLE IF NOT EXISTS holiday_calendar (
        id TEXT PRIMARY KEY,
        holiday_date TEXT NOT NULL UNIQUE,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS attendance_records (
        id TEXT PRIMARY KEY,
        member_id TEXT NOT NULL,
        attendance_date TEXT NOT NULL,
        attendance_status TEXT NOT NULL,
        approval_status TEXT NOT NULL,
        is_period_locked INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        data_json TEXT NOT NULL,
        UNIQUE(member_id, attendance_date)
      );
      CREATE INDEX IF NOT EXISTS idx_att_date ON attendance_records(attendance_date DESC);
      CREATE INDEX IF NOT EXISTS idx_att_member_date ON attendance_records(member_id, attendance_date DESC);

      CREATE TABLE IF NOT EXISTS attendance_location_logs (
        id TEXT PRIMARY KEY,
        attendance_id TEXT NOT NULL,
        member_id TEXT NOT NULL,
        gps_status TEXT NOT NULL,
        captured_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_att_loc_att ON attendance_location_logs(attendance_id);

      CREATE TABLE IF NOT EXISTS attendance_leave_requests (
        id TEXT PRIMARY KEY,
        member_id TEXT NOT NULL,
        status TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_att_leave_member ON attendance_leave_requests(member_id, start_date DESC);

      CREATE TABLE IF NOT EXISTS attendance_correction_requests (
        id TEXT PRIMARY KEY,
        member_id TEXT NOT NULL,
        target_date TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS attendance_penalties (
        id TEXT PRIMARY KEY,
        attendance_id TEXT NOT NULL,
        member_id TEXT NOT NULL,
        attendance_date TEXT NOT NULL,
        status TEXT NOT NULL,
        final_amount_rp INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_att_pen_member ON attendance_penalties(member_id, attendance_date DESC);
      CREATE INDEX IF NOT EXISTS idx_att_pen_status ON attendance_penalties(status, attendance_date DESC);

      CREATE TABLE IF NOT EXISTS attendance_penalty_payments (
        id TEXT PRIMARY KEY,
        penalty_id TEXT NOT NULL UNIQUE REFERENCES attendance_penalties(id) ON DELETE RESTRICT,
        attendance_id TEXT NOT NULL,
        member_id TEXT NOT NULL,
        kas_dapur_transaction_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        paid_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS attendance_monthly_summaries (
        id TEXT PRIMARY KEY,
        month_key TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS kas_dapur_settings (
        id TEXT PRIMARY KEY,
        updated_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS kas_dapur_categories (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        direction TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS kas_dapur_transactions (
        id TEXT PRIMARY KEY,
        transaction_code TEXT NOT NULL UNIQUE,
        transaction_date TEXT NOT NULL,
        transaction_time INTEGER NOT NULL,
        direction TEXT NOT NULL,
        transaction_type TEXT NOT NULL,
        category_id TEXT NOT NULL,
        amount_rp INTEGER NOT NULL CHECK(amount_rp > 0),
        balance_before_rp INTEGER NOT NULL,
        balance_after_rp INTEGER NOT NULL,
        linked_penalty_payment_id TEXT UNIQUE,
        reversed_transaction_id TEXT,
        status TEXT NOT NULL,
        is_period_locked INTEGER NOT NULL DEFAULT 0,
        idempotency_key TEXT UNIQUE,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_kd_txn_date ON kas_dapur_transactions(transaction_date DESC, transaction_time DESC);
      CREATE INDEX IF NOT EXISTS idx_kd_txn_cat ON kas_dapur_transactions(category_id);

      CREATE TRIGGER IF NOT EXISTS trg_kd_txn_prevent_delete
      BEFORE DELETE ON kas_dapur_transactions
      BEGIN
        SELECT RAISE(ABORT, 'Transaksi Kas Dapur bersifat immutable dan tidak dapat dihapus. Gunakan jurnal reversal.');
      END;

      CREATE TABLE IF NOT EXISTS kas_dapur_attachments (
        id TEXT PRIMARY KEY,
        transaction_id TEXT,
        expense_request_id TEXT,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS kas_dapur_expense_requests (
        id TEXT PRIMARY KEY,
        request_code TEXT NOT NULL UNIQUE,
        request_date TEXT NOT NULL,
        requested_by_id TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_kd_req_status ON kas_dapur_expense_requests(status, request_date DESC);

      CREATE TABLE IF NOT EXISTS kas_dapur_reconciliations (
        id TEXT PRIMARY KEY,
        month_key TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        data_json TEXT NOT NULL
      );
    `);
  }

  seedDefaultsIfEmpty(now = Date.now()): void {
    const attRow = this.db.prepare("SELECT id FROM attendance_settings WHERE id = 'default'").get();
    if (!attRow) {
      const def = createDefaultAttendanceSettings(now);
      this.db
        .prepare('INSERT INTO attendance_settings (id, updated_at, data_json) VALUES (?, ?, ?)')
        .run('default', now, JSON.stringify(def));
      const initialRate = createInitialRateLog(def, now);
      this.db
        .prepare(
          'INSERT OR IGNORE INTO attendance_rate_history (id, rate_version, effective_from, created_at, data_json) VALUES (?, ?, ?, ?, ?)'
        )
        .run(initialRate.id, initialRate.rateVersion, initialRate.effectiveFromDate, now, JSON.stringify(initialRate));
    }

    const schedCount = (this.db.prepare('SELECT COUNT(*) AS c FROM work_schedules').get() as { c: number }).c;
    if (schedCount === 0) {
      const defSched = createDefaultWorkSchedule(now);
      this.db
        .prepare('INSERT INTO work_schedules (id, is_default, is_active, updated_at, data_json) VALUES (?, 1, 1, ?, ?)')
        .run(defSched.id, now, JSON.stringify(defSched));
    }

    const kdSetRow = this.db.prepare("SELECT id FROM kas_dapur_settings WHERE id = 'default'").get();
    if (!kdSetRow) {
      const defKd = createDefaultKasDapurSettings(now);
      this.db
        .prepare('INSERT INTO kas_dapur_settings (id, updated_at, data_json) VALUES (?, ?, ?)')
        .run('default', now, JSON.stringify(defKd));
    }

    const kdCatCount = (this.db.prepare('SELECT COUNT(*) AS c FROM kas_dapur_categories').get() as { c: number }).c;
    if (kdCatCount === 0) {
      const cats = createDefaultKasDapurCategories(now);
      const stmt = this.db.prepare(
        'INSERT OR IGNORE INTO kas_dapur_categories (id, code, direction, sort_order, is_active, data_json) VALUES (?, ?, ?, ?, 1, ?)'
      );
      for (const c of cats) {
        stmt.run(c.id, c.code, c.direction, c.sortOrder, JSON.stringify(c));
      }
    }
  }

  private getAttendanceSettings(): AttendanceSettings {
    const row = this.db.prepare("SELECT data_json FROM attendance_settings WHERE id = 'default'").get() as
      | { data_json: string }
      | undefined;
    if (!row) return createDefaultAttendanceSettings();
    return { ...createDefaultAttendanceSettings(), ...(JSON.parse(row.data_json) as AttendanceSettings) };
  }

  private getKasDapurSettings(): KasDapurSettings {
    const row = this.db.prepare("SELECT data_json FROM kas_dapur_settings WHERE id = 'default'").get() as
      | { data_json: string }
      | undefined;
    if (!row) return createDefaultKasDapurSettings();
    return { ...createDefaultKasDapurSettings(), ...(JSON.parse(row.data_json) as KasDapurSettings) };
  }

  private getAll<T>(sql: string, ...params: Array<string | number | null>): T[] {
    return (this.db.prepare(sql).all(...params) as Array<{ data_json: string }>).map((r) => JSON.parse(r.data_json) as T);
  }

  readSnapshotSlice(opts?: { fullBackup?: boolean }): HrisKasSnapshotSlice {
    const full = Boolean(opts?.fullBackup);
    const lim = (n: number) => (full ? -1 : n);
    return {
      attendanceSettings: this.getAttendanceSettings(),
      attendanceRateHistory: this.getAll<AttendanceRateChangeLog>('SELECT data_json FROM attendance_rate_history ORDER BY rate_version DESC'),
      workSchedules: this.getAll<WorkSchedule>('SELECT data_json FROM work_schedules ORDER BY is_default DESC, updated_at DESC'),
      workScheduleAssignments: this.getAll<WorkScheduleAssignment>('SELECT data_json FROM work_schedule_assignments ORDER BY effective_from DESC'),
      holidayCalendar: this.getAll<HolidayCalendarItem>('SELECT data_json FROM holiday_calendar ORDER BY holiday_date ASC'),
      attendanceRecords: this.getAll<AttendanceRecord>('SELECT data_json FROM attendance_records ORDER BY attendance_date DESC, created_at DESC LIMIT ?', lim(1500)),
      attendanceLocationLogs: this.getAll<AttendanceLocationLog>('SELECT data_json FROM attendance_location_logs ORDER BY captured_at DESC LIMIT ?', lim(1500)),
      attendanceLeaves: this.getAll<AttendanceLeaveRequest>('SELECT data_json FROM attendance_leave_requests ORDER BY created_at DESC LIMIT ?', lim(600)),
      attendanceCorrections: this.getAll<AttendanceCorrectionRequest>('SELECT data_json FROM attendance_correction_requests ORDER BY created_at DESC LIMIT ?', lim(600)),
      attendancePenalties: this.getAll<AttendancePenalty>('SELECT data_json FROM attendance_penalties ORDER BY attendance_date DESC, created_at DESC LIMIT ?', lim(1200)),
      attendancePenaltyPayments: this.getAll<AttendancePenaltyPayment>('SELECT data_json FROM attendance_penalty_payments ORDER BY paid_at DESC LIMIT ?', lim(1200)),
      attendanceMonthlyLocks: this.getAll<AttendanceMonthlySummary>('SELECT data_json FROM attendance_monthly_summaries ORDER BY month_key DESC'),
      kasDapurSettings: this.getKasDapurSettings(),
      kasDapurCategories: this.getAll<KasDapurCategory>('SELECT data_json FROM kas_dapur_categories ORDER BY sort_order ASC, code ASC'),
      kasDapurTransactions: this.getAll<KasDapurTransaction>('SELECT data_json FROM kas_dapur_transactions ORDER BY transaction_time DESC, created_at DESC LIMIT ?', lim(2000)),
      kasDapurAttachments: this.getAll<KasDapurAttachment>('SELECT data_json FROM kas_dapur_attachments ORDER BY created_at DESC LIMIT ?', lim(500)),
      kasDapurExpenseRequests: this.getAll<KasDapurExpenseRequest>('SELECT data_json FROM kas_dapur_expense_requests ORDER BY created_at DESC LIMIT ?', lim(600)),
      kasDapurReconciliations: this.getAll<KasDapurReconciliation>('SELECT data_json FROM kas_dapur_reconciliations ORDER BY month_key DESC'),
    };
  }

  restoreSnapshotSlice(incoming: Partial<HrisKasSnapshotSlice>, now = Date.now()): void {
    const existing = this.readSnapshotSlice({ fullBackup: true });
    const shouldReplaceAttendance =
      Array.isArray(incoming.attendanceRecords) ||
      Array.isArray(incoming.attendancePenalties) ||
      Array.isArray(incoming.attendanceLeaves) ||
      Array.isArray(incoming.attendanceCorrections);
    const shouldReplaceKas =
      Array.isArray(incoming.kasDapurTransactions) ||
      Array.isArray(incoming.kasDapurExpenseRequests) ||
      Array.isArray(incoming.kasDapurAttachments);

    if (incoming.attendanceSettings && typeof incoming.attendanceSettings === 'object') {
      const merged = { ...createDefaultAttendanceSettings(now), ...incoming.attendanceSettings };
      this.db
        .prepare('INSERT OR REPLACE INTO attendance_settings (id, updated_at, data_json) VALUES (?, ?, ?)')
        .run('default', merged.updatedAt || now, JSON.stringify(merged));
    }

    if (Array.isArray(incoming.attendanceRateHistory) && incoming.attendanceRateHistory.length > 0) {
      this.db.exec('DELETE FROM attendance_rate_history;');
      for (const r of incoming.attendanceRateHistory) {
        this.db
          .prepare('INSERT OR REPLACE INTO attendance_rate_history (id, rate_version, effective_from, created_at, data_json) VALUES (?, ?, ?, ?, ?)')
          .run(r.id, r.rateVersion, r.effectiveFromDate, r.createdAt || now, JSON.stringify(r));
      }
    }

    if (Array.isArray(incoming.workSchedules) && incoming.workSchedules.length > 0) {
      this.db.exec('DELETE FROM work_schedule_assignments; DELETE FROM work_schedules;');
      for (const s of incoming.workSchedules) {
        this.db
          .prepare('INSERT OR REPLACE INTO work_schedules (id, is_default, is_active, updated_at, data_json) VALUES (?, ?, ?, ?, ?)')
          .run(s.id, s.isDefault ? 1 : 0, s.isActive ? 1 : 0, s.updatedAt || now, JSON.stringify(s));
      }
      for (const a of incoming.workScheduleAssignments || []) {
        this.db
          .prepare('INSERT OR REPLACE INTO work_schedule_assignments (id, member_id, schedule_id, effective_from, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)')
          .run(a.id, a.memberId, a.scheduleId, a.effectiveFrom, a.createdAt || now, JSON.stringify(a));
      }
    }

    if (Array.isArray(incoming.holidayCalendar)) {
      this.db.exec('DELETE FROM holiday_calendar;');
      for (const h of incoming.holidayCalendar) {
        this.db
          .prepare('INSERT OR REPLACE INTO holiday_calendar (id, holiday_date, created_at, data_json) VALUES (?, ?, ?, ?)')
          .run(h.id, h.holidayDate, h.createdAt || now, JSON.stringify(h));
      }
    }

    if (shouldReplaceAttendance) {
      this.db.exec(`
        DELETE FROM attendance_penalty_payments;
        DELETE FROM attendance_penalties;
        DELETE FROM attendance_location_logs;
        DELETE FROM attendance_correction_requests;
        DELETE FROM attendance_leave_requests;
        DELETE FROM attendance_records;
        DELETE FROM attendance_monthly_summaries;
      `);
      for (const r of incoming.attendanceRecords || []) {
        this.db
          .prepare(
            'INSERT OR REPLACE INTO attendance_records (id, member_id, attendance_date, attendance_status, approval_status, is_period_locked, created_at, updated_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(
            r.id,
            r.memberId,
            r.attendanceDate,
            r.attendanceStatus,
            r.approvalStatus,
            r.isPeriodLocked ? 1 : 0,
            r.createdAt || now,
            r.updatedAt || now,
            JSON.stringify(r),
          );
      }
      for (const l of incoming.attendanceLocationLogs || []) {
        this.db
          .prepare('INSERT OR REPLACE INTO attendance_location_logs (id, attendance_id, member_id, gps_status, captured_at, data_json) VALUES (?, ?, ?, ?, ?, ?)')
          .run(l.id, l.attendanceId, l.memberId, l.gpsStatus, l.capturedAt || now, JSON.stringify(l));
      }
      for (const lv of incoming.attendanceLeaves || []) {
        this.db
          .prepare('INSERT OR REPLACE INTO attendance_leave_requests (id, member_id, status, start_date, end_date, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(lv.id, lv.memberId, lv.status, lv.startDate, lv.endDate, lv.createdAt || now, JSON.stringify(lv));
      }
      for (const c of incoming.attendanceCorrections || []) {
        this.db
          .prepare('INSERT OR REPLACE INTO attendance_correction_requests (id, member_id, target_date, status, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)')
          .run(c.id, c.memberId, c.targetDate, c.status, c.createdAt || now, JSON.stringify(c));
      }
      for (const p of incoming.attendancePenalties || []) {
        this.db
          .prepare('INSERT OR REPLACE INTO attendance_penalties (id, attendance_id, member_id, attendance_date, status, final_amount_rp, created_at, updated_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .run(p.id, p.attendanceId, p.memberId, p.attendanceDate, p.status, p.finalAmountRp, p.createdAt || now, p.updatedAt || now, JSON.stringify(p));
      }
      for (const pp of incoming.attendancePenaltyPayments || []) {
        this.db
          .prepare('INSERT OR IGNORE INTO attendance_penalty_payments (id, penalty_id, attendance_id, member_id, kas_dapur_transaction_id, idempotency_key, paid_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(pp.id, pp.penaltyId, pp.attendanceId, pp.memberId, pp.kasDapurTransactionId, pp.idempotencyKey, pp.paidAt || now, JSON.stringify(pp));
      }
      for (const ml of incoming.attendanceMonthlyLocks || []) {
        this.db
          .prepare('INSERT OR REPLACE INTO attendance_monthly_summaries (id, month_key, status, updated_at, data_json) VALUES (?, ?, ?, ?, ?)')
          .run(ml.id, ml.monthKey, ml.status, ml.updatedAt || now, JSON.stringify(ml));
      }
    }

    if (incoming.kasDapurSettings && typeof incoming.kasDapurSettings === 'object') {
      const merged = { ...createDefaultKasDapurSettings(now), ...incoming.kasDapurSettings };
      this.db
        .prepare('INSERT OR REPLACE INTO kas_dapur_settings (id, updated_at, data_json) VALUES (?, ?, ?)')
        .run('default', merged.updatedAt || now, JSON.stringify(merged));
    }

    if (Array.isArray(incoming.kasDapurCategories) && incoming.kasDapurCategories.length > 0) {
      this.db.exec('DELETE FROM kas_dapur_categories;');
      for (const c of incoming.kasDapurCategories) {
        this.db
          .prepare('INSERT OR REPLACE INTO kas_dapur_categories (id, code, direction, sort_order, is_active, data_json) VALUES (?, ?, ?, ?, ?, ?)')
          .run(c.id, c.code, c.direction, c.sortOrder, c.isActive ? 1 : 0, JSON.stringify(c));
      }
    }

    if (shouldReplaceKas) {
      // Only restore if empty or explicitly restoring different dataset; trigger forbids delete, so insert missing rows safely
      const existingTxnIds = new Set(existing.kasDapurTransactions.map((t) => t.id));
      for (const t of incoming.kasDapurTransactions || []) {
        if (existingTxnIds.has(t.id)) continue;
        this.db
          .prepare(
            `INSERT OR IGNORE INTO kas_dapur_transactions (
              id, transaction_code, transaction_date, transaction_time, direction, transaction_type,
              category_id, amount_rp, balance_before_rp, balance_after_rp, linked_penalty_payment_id,
              reversed_transaction_id, status, is_period_locked, idempotency_key, created_at, data_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            t.id,
            t.transactionCode,
            t.transactionDate,
            t.transactionTime,
            t.direction,
            t.transactionType,
            t.categoryId,
            t.amountRp,
            t.balanceBeforeRp,
            t.balanceAfterRp,
            t.linkedPenaltyPaymentId || null,
            t.reversedTransactionId || null,
            t.status,
            t.isPeriodLocked ? 1 : 0,
            t.idempotencyKey || null,
            t.createdAt || now,
            JSON.stringify(t),
          );
      }
      for (const a of incoming.kasDapurAttachments || []) {
        this.db
          .prepare('INSERT OR IGNORE INTO kas_dapur_attachments (id, transaction_id, expense_request_id, created_at, data_json) VALUES (?, ?, ?, ?, ?)')
          .run(a.id, a.transactionId || null, a.expenseRequestId || null, a.createdAt || now, JSON.stringify(a));
      }
      for (const req of incoming.kasDapurExpenseRequests || []) {
        this.db
          .prepare('INSERT OR REPLACE INTO kas_dapur_expense_requests (id, request_code, request_date, requested_by_id, status, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(req.id, req.requestCode, req.requestDate, req.requestedById, req.status, req.createdAt || now, JSON.stringify(req));
      }
      for (const rec of incoming.kasDapurReconciliations || []) {
        this.db
          .prepare('INSERT OR REPLACE INTO kas_dapur_reconciliations (id, month_key, status, updated_at, data_json) VALUES (?, ?, ?, ?, ?)')
          .run(rec.id, rec.monthKey, rec.status, rec.updatedAt || now, JSON.stringify(rec));
      }
    }

    this.seedDefaultsIfEmpty(now);
  }

  appendSnapshotSlice(incoming: Partial<HrisKasSnapshotSlice>, now = Date.now()): void {
    if (Array.isArray(incoming.attendanceRecords)) {
      for (const r of incoming.attendanceRecords) {
        if (!r?.id) continue;
        this.db
          .prepare(
            'INSERT OR REPLACE INTO attendance_records (id, member_id, attendance_date, attendance_status, approval_status, is_period_locked, created_at, updated_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(
            r.id,
            r.memberId,
            r.attendanceDate,
            r.attendanceStatus,
            r.approvalStatus,
            r.isPeriodLocked ? 1 : 0,
            r.createdAt || now,
            r.updatedAt || now,
            JSON.stringify(r)
          );
      }
    }
    if (Array.isArray(incoming.attendanceLocationLogs)) {
      for (const l of incoming.attendanceLocationLogs) {
        if (!l?.id) continue;
        this.db
          .prepare('INSERT OR REPLACE INTO attendance_location_logs (id, member_id, attendance_id, captured_at, data_json) VALUES (?, ?, ?, ?, ?)')
          .run(l.id, l.memberId, l.attendanceId || null, l.capturedAt || now, JSON.stringify(l));
      }
    }
    if (Array.isArray(incoming.attendanceLeaves)) {
      for (const lv of incoming.attendanceLeaves) {
        if (!lv?.id) continue;
        this.db
          .prepare('INSERT OR REPLACE INTO attendance_leave_requests (id, member_id, status, start_date, end_date, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(lv.id, lv.memberId, lv.status, lv.startDate, lv.endDate, lv.createdAt || now, JSON.stringify(lv));
      }
    }
    if (Array.isArray(incoming.attendanceCorrections)) {
      for (const c of incoming.attendanceCorrections) {
        if (!c?.id) continue;
        this.db
          .prepare('INSERT OR REPLACE INTO attendance_correction_requests (id, member_id, target_date, status, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)')
          .run(c.id, c.memberId, c.targetDate, c.status, c.createdAt || now, JSON.stringify(c));
      }
    }
    if (Array.isArray(incoming.attendancePenalties)) {
      for (const p of incoming.attendancePenalties) {
        if (!p?.id) continue;
        this.db
          .prepare('INSERT OR REPLACE INTO attendance_penalties (id, member_id, attendance_id, attendance_date, status, final_amount_rp, created_at, updated_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .run(p.id, p.memberId, p.attendanceId || null, p.attendanceDate, p.status, p.finalAmountRp, p.createdAt || now, p.updatedAt || now, JSON.stringify(p));
      }
    }
    if (Array.isArray(incoming.attendancePenaltyPayments)) {
      for (const pay of incoming.attendancePenaltyPayments) {
        if (!pay?.id) continue;
        this.db
          .prepare('INSERT OR REPLACE INTO attendance_penalty_payments (id, penalty_id, member_id, kas_dapur_transaction_id, paid_at, data_json) VALUES (?, ?, ?, ?, ?, ?)')
          .run(pay.id, pay.penaltyId, pay.memberId, pay.kasDapurTransactionId || null, pay.paidAt || now, JSON.stringify(pay));
      }
    }
    if (Array.isArray(incoming.kasDapurTransactions)) {
      for (const t of incoming.kasDapurTransactions) {
        if (!t?.id) continue;
        this.db
          .prepare(
            `INSERT OR IGNORE INTO kas_dapur_transactions (
              id, transaction_code, transaction_date, transaction_time, direction, transaction_type,
              category_id, amount_rp, balance_before_rp, balance_after_rp, linked_penalty_payment_id,
              reversed_transaction_id, status, is_period_locked, idempotency_key, created_at, data_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            t.id,
            t.transactionCode,
            t.transactionDate,
            t.transactionTime,
            t.direction,
            t.transactionType,
            t.categoryId,
            t.amountRp,
            t.balanceBeforeRp,
            t.balanceAfterRp,
            t.linkedPenaltyPaymentId || null,
            t.reversedTransactionId || null,
            t.status,
            t.isPeriodLocked ? 1 : 0,
            t.idempotencyKey || null,
            t.createdAt || now,
            JSON.stringify(t)
          );
      }
    }
    if (Array.isArray(incoming.kasDapurAttachments)) {
      for (const a of incoming.kasDapurAttachments) {
        if (!a?.id) continue;
        this.db
          .prepare('INSERT OR REPLACE INTO kas_dapur_attachments (id, transaction_id, expense_request_id, created_at, data_json) VALUES (?, ?, ?, ?, ?)')
          .run(a.id, a.transactionId || null, a.expenseRequestId || null, a.createdAt || now, JSON.stringify(a));
      }
    }
    if (Array.isArray(incoming.kasDapurExpenseRequests)) {
      for (const req of incoming.kasDapurExpenseRequests) {
        if (!req?.id) continue;
        this.db
          .prepare('INSERT OR REPLACE INTO kas_dapur_expense_requests (id, request_code, request_date, requested_by_id, status, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(req.id, req.requestCode, req.requestDate, req.requestedById, req.status, req.createdAt || now, JSON.stringify(req));
      }
    }
    if (Array.isArray(incoming.kasDapurReconciliations)) {
      for (const rec of incoming.kasDapurReconciliations) {
        if (!rec?.id) continue;
        this.db
          .prepare('INSERT OR REPLACE INTO kas_dapur_reconciliations (id, month_key, status, updated_at, data_json) VALUES (?, ?, ?, ?, ?)')
          .run(rec.id, rec.monthKey, rec.status, rec.updatedAt || now, JSON.stringify(rec));
      }
    }
  }

  private assertMonthNotLockedForAttendance(dateYmd: string): void {
    const monthKey = dateYmd.slice(0, 7);
    const lock = this.db
      .prepare("SELECT status FROM attendance_monthly_summaries WHERE month_key = ? AND status = 'LOCKED'")
      .get(monthKey) as { status: string } | undefined;
    if (lock) {
      throw new HrisKasError(
        409,
        'ATTENDANCE_PERIOD_LOCKED',
        `Periode absensi ${monthKey} sudah dikunci (Tutup Bulan). Buka kunci atau gunakan bulan aktif.`,
      );
    }
  }

  private assertMonthNotLockedForKasDapur(dateYmd: string): void {
    const monthKey = dateYmd.slice(0, 7);
    const lock = this.db
      .prepare("SELECT status FROM kas_dapur_reconciliations WHERE month_key = ? AND status = 'LOCKED'")
      .get(monthKey) as { status: string } | undefined;
    if (lock) {
      throw new HrisKasError(
        409,
        'KAS_DAPUR_PERIOD_LOCKED',
        `Periode Kas Dapur ${monthKey} sudah terkunci/terekonsiliasi. Transaksi tidak dapat ditambahkan.`,
      );
    }
  }

  // =========================================================================
  // MODUL 1: HRIS ATTENDANCE METHODS
  // =========================================================================

  updateAttendanceSettings(
    actor: WorkshopMember,
    patch: Partial<AttendanceSettings> & { changeReason?: string; effectiveFromDate?: string },
  ): AttendanceSettings {
    if (actor.role !== 'OWNER') {
      throw new HrisKasError(403, 'OWNER_ONLY', 'Hanya Owner yang berwenang mengubah aturan denda & koordinat absensi.');
    }
    const now = Date.now();
    const current = this.getAttendanceSettings();
    const rateImpacted =
      (patch.penaltySchemeType && patch.penaltySchemeType !== current.penaltySchemeType) ||
      (patch.lateGraceMinutes !== undefined && patch.lateGraceMinutes !== current.lateGraceMinutes) ||
      (patch.latePenaltyPerMinuteRp !== undefined && patch.latePenaltyPerMinuteRp !== current.latePenaltyPerMinuteRp) ||
      (patch.latePenaltyFlatRp !== undefined && patch.latePenaltyFlatRp !== current.latePenaltyFlatRp) ||
      (patch.absentPenaltyPerDayRp !== undefined && patch.absentPenaltyPerDayRp !== current.absentPenaltyPerDayRp) ||
      (patch.maxDailyLatePenaltyRp !== undefined && patch.maxDailyLatePenaltyRp !== current.maxDailyLatePenaltyRp) ||
      (patch.maxMonthlyTotalPenaltyRp !== undefined && patch.maxMonthlyTotalPenaltyRp !== current.maxMonthlyTotalPenaltyRp) ||
      Array.isArray(patch.latePenaltyTiers);

    const nextRateVersion = rateImpacted ? current.activeRateVersion + 1 : current.activeRateVersion;
    const next: AttendanceSettings = {
      ...current,
      ...patch,
      id: 'default',
      allowedRadiusMeters: Math.max(20, Math.min(5000, Number(patch.allowedRadiusMeters ?? current.allowedRadiusMeters))),
      maxGpsAccuracyMeters: Math.max(15, Math.min(2000, Number(patch.maxGpsAccuracyMeters ?? current.maxGpsAccuracyMeters))),
      lateGraceMinutes: Math.max(0, Math.min(180, Number(patch.lateGraceMinutes ?? current.lateGraceMinutes))),
      latePenaltyPerMinuteRp: Math.max(0, Number(patch.latePenaltyPerMinuteRp ?? current.latePenaltyPerMinuteRp)),
      latePenaltyFlatRp: Math.max(0, Number(patch.latePenaltyFlatRp ?? current.latePenaltyFlatRp)),
      absentPenaltyPerDayRp: Math.max(0, Number(patch.absentPenaltyPerDayRp ?? current.absentPenaltyPerDayRp)),
      maxDailyLatePenaltyRp: Math.max(0, Number(patch.maxDailyLatePenaltyRp ?? current.maxDailyLatePenaltyRp)),
      maxMonthlyTotalPenaltyRp: Math.max(0, Number(patch.maxMonthlyTotalPenaltyRp ?? current.maxMonthlyTotalPenaltyRp)),
      activeRateVersion: nextRateVersion,
      updatedById: actor.id,
      updatedByName: actor.displayName,
      updatedAt: now,
    };

    this.db
      .prepare('INSERT OR REPLACE INTO attendance_settings (id, updated_at, data_json) VALUES (?, ?, ?)')
      .run('default', now, JSON.stringify(next));

    if (rateImpacted) {
      const log: AttendanceRateChangeLog = {
        id: generateId('hr_rate'),
        rateVersion: nextRateVersion,
        effectiveFromDate: patch.effectiveFromDate || formatDateYmd(now),
        penaltySchemeType: next.penaltySchemeType,
        lateGraceMinutes: next.lateGraceMinutes,
        latePenaltyPerMinuteRp: next.latePenaltyPerMinuteRp,
        latePenaltyFlatRp: next.latePenaltyFlatRp,
        absentPenaltyPerDayRp: next.absentPenaltyPerDayRp,
        latePenaltyTiers: next.latePenaltyTiers,
        maxDailyLatePenaltyRp: next.maxDailyLatePenaltyRp,
        maxMonthlyTotalPenaltyRp: next.maxMonthlyTotalPenaltyRp,
        changeReason: (patch.changeReason || 'Pembaruan tarif & kebijakan denda oleh Owner').trim(),
        changedById: actor.id,
        changedByName: actor.displayName,
        createdAt: now,
      };
      this.db
        .prepare('INSERT INTO attendance_rate_history (id, rate_version, effective_from, created_at, data_json) VALUES (?, ?, ?, ?, ?)')
        .run(log.id, log.rateVersion, log.effectiveFromDate, now, JSON.stringify(log));
    }

    this.cb.insertAuditLog(
      actor,
      'UPDATE_HRIS_ATTENDANCE_SETTINGS',
      'AttendanceSettings',
      'default',
      `Owner memperbarui konfigurasi absensi/GPS (Versi tarif v${nextRateVersion}).`,
      { oldValue: `v${current.activeRateVersion}`, newValue: `v${nextRateVersion}` },
    );

    return next;
  }

  upsertWorkSchedule(actor: WorkshopMember, input: Partial<WorkSchedule> & { name: string }): WorkSchedule {
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang dapat mengatur jadwal kerja.');
    }
    const now = Date.now();
    const id = input.id || generateId('sched');
    const existing = this.db.prepare('SELECT data_json FROM work_schedules WHERE id = ?').get(id) as
      | { data_json: string }
      | undefined;
    const prev = existing ? (JSON.parse(existing.data_json) as WorkSchedule) : null;

    if (input.isDefault) {
      const allScheds = this.getAll<WorkSchedule>('SELECT data_json FROM work_schedules');
      for (const s of allScheds) {
        if (s.id !== id && s.isDefault) {
          const updated = { ...s, isDefault: false, updatedAt: now };
          this.db
            .prepare('UPDATE work_schedules SET is_default = 0, updated_at = ?, data_json = ? WHERE id = ?')
            .run(now, JSON.stringify(updated), s.id);
        }
      }
    }

    const saved: WorkSchedule = {
      id,
      name: input.name.trim(),
      startTime: input.startTime || prev?.startTime || '09:00',
      endTime: input.endTime || prev?.endTime || '18:00',
      graceMinutes: Math.max(0, Number(input.graceMinutes ?? prev?.graceMinutes ?? 10)),
      workingDays: Array.isArray(input.workingDays) && input.workingDays.length > 0 ? input.workingDays : prev?.workingDays || [1, 2, 3, 4, 5, 6],
      isDefault: Boolean(input.isDefault ?? prev?.isDefault ?? false),
      isActive: input.isActive ?? prev?.isActive ?? true,
      createdBy: prev?.createdBy || actor.displayName,
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    };

    this.db
      .prepare('INSERT OR REPLACE INTO work_schedules (id, is_default, is_active, updated_at, data_json) VALUES (?, ?, ?, ?, ?)')
      .run(saved.id, saved.isDefault ? 1 : 0, saved.isActive ? 1 : 0, now, JSON.stringify(saved));

    this.cb.insertAuditLog(actor, 'UPSERT_WORK_SCHEDULE', 'WorkSchedule', saved.id, `Menyimpan jadwal kerja "${saved.name}" (${saved.startTime}-${saved.endTime}).`);
    return saved;
  }

  assignWorkSchedule(
    actor: WorkshopMember,
    memberId: string,
    scheduleId: string,
    effectiveFrom?: string,
  ): WorkScheduleAssignment {
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang dapat menetapkan shift karyawan.');
    }
    const sched = this.db.prepare('SELECT id FROM work_schedules WHERE id = ?').get(scheduleId);
    if (!sched) throw new HrisKasError(404, 'SCHEDULE_NOT_FOUND', 'Jadwal kerja tidak ditemukan.');

    const now = Date.now();
    const assignment: WorkScheduleAssignment = {
      id: generateId('wsa'),
      memberId,
      scheduleId,
      effectiveFrom: effectiveFrom || formatDateYmd(now),
      effectiveTo: null,
      createdAt: now,
    };
    this.db
      .prepare('INSERT INTO work_schedule_assignments (id, member_id, schedule_id, effective_from, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)')
      .run(assignment.id, memberId, scheduleId, assignment.effectiveFrom, now, JSON.stringify(assignment));
    this.cb.insertAuditLog(actor, 'ASSIGN_WORK_SCHEDULE', 'WorkScheduleAssignment', assignment.id, `Menetapkan jadwal ${scheduleId} untuk anggota ${memberId}.`);
    return assignment;
  }

  upsertHoliday(
    actor: WorkshopMember,
    input: { holidayDate: string; title: string; isNationalHoliday?: boolean; isWorkshopClosed?: boolean },
  ): HolidayCalendarItem {
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang dapat mengatur hari libur.');
    }
    const now = Date.now();
    const item: HolidayCalendarItem = {
      id: `hol_${input.holidayDate}`,
      holidayDate: input.holidayDate,
      title: input.title.trim(),
      isNationalHoliday: Boolean(input.isNationalHoliday ?? true),
      isWorkshopClosed: Boolean(input.isWorkshopClosed ?? true),
      createdBy: actor.displayName,
      createdAt: now,
    };
    this.db
      .prepare('INSERT OR REPLACE INTO holiday_calendar (id, holiday_date, created_at, data_json) VALUES (?, ?, ?, ?)')
      .run(item.id, item.holidayDate, now, JSON.stringify(item));
    this.cb.insertAuditLog(actor, 'UPSERT_HOLIDAY', 'HolidayCalendar', item.id, `Menetapkan hari libur ${item.holidayDate}: ${item.title}.`);
    return item;
  }

  deleteHoliday(actor: WorkshopMember, holidayId: string): void {
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang dapat menghapus hari libur.');
    }
    this.db.prepare('DELETE FROM holiday_calendar WHERE id = ?').run(holidayId);
  }

  checkIn(
    actor: WorkshopMember,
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
  ): { record: AttendanceRecord; penalty: AttendancePenalty | null } {
    const now = Date.now();
    const todayStr = formatDateYmd(now);
    const monthKey = formatMonthKey(now);
    this.assertMonthNotLockedForAttendance(todayStr);

    const existing = this.db
      .prepare('SELECT id, data_json FROM attendance_records WHERE member_id = ? AND attendance_date = ?')
      .get(actor.id, todayStr) as { id: string; data_json: string } | undefined;

    if (existing) {
      const parsed = JSON.parse(existing.data_json) as AttendanceRecord;
      if (parsed.checkInTime) {
        throw new HrisKasError(409, 'DUPLICATE_CHECK_IN', `Anda sudah melakukan Absen Masuk hari ini (${todayStr}).`);
      }
    }

    const settings = this.getAttendanceSettings();
    const schedules = this.getAll<WorkSchedule>('SELECT data_json FROM work_schedules');
    const assignments = this.getAll<WorkScheduleAssignment>('SELECT data_json FROM work_schedule_assignments');
    const schedule = resolveScheduleForMemberOnDate({
      memberId: actor.id,
      dateYmd: todayStr,
      schedules,
      assignments,
      settings,
    });

    const previousLogRow = this.db
      .prepare('SELECT data_json FROM attendance_location_logs WHERE member_id = ? ORDER BY captured_at DESC LIMIT 1')
      .get(actor.id) as { data_json: string } | undefined;
    const previousLog = previousLogRow ? (JSON.parse(previousLogRow.data_json) as AttendanceLocationLog) : null;

    const gpsEval = evaluateGpsVerification({
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyMeters: input.accuracyMeters,
      isMockFlag: Boolean(input.isMockFlag),
      capturedAtMs: now,
      settings,
      previousLog,
    });

    if (gpsEval.gpsStatus === 'GPS_OFF' && settings.gpsRequiredOnCheckIn && !settings.allowOutOfRadiusWithNote) {
      throw new HrisKasError(400, 'GPS_REQUIRED', 'GPS wajib aktif untuk melakukan Absen Masuk.');
    }

    if (gpsEval.isBlocked) {
      throw new HrisKasError(
        403,
        'GPS_OUT_OF_RADIUS_BLOCKED',
        `Check-in diblokir karena posisi Anda ${Math.round(gpsEval.distanceMeters || 0)}m dari bengkel (maks ${settings.allowedRadiusMeters}m).`,
      );
    }

    if (gpsEval.gpsStatus === 'OUT_OF_RADIUS' && settings.allowOutOfRadiusWithNote && !(input.notes || '').trim()) {
      throw new HrisKasError(
        400,
        'NOTE_REQUIRED_OUT_OF_RADIUS',
        `Anda berada ${Math.round(gpsEval.distanceMeters || 0)}m di luar radius bengkel. Wajib mengisi alasan pada catatan.`,
      );
    }

    const monthPenalties = this.getAll<AttendancePenalty>(
      'SELECT data_json FROM attendance_penalties WHERE member_id = ? AND attendance_date LIKE ?',
      actor.id,
      `${monthKey}%`,
    );
    const monthRecords = this.getAll<AttendanceRecord>(
      'SELECT data_json FROM attendance_records WHERE member_id = ? AND attendance_date LIKE ?',
      actor.id,
      `${monthKey}%`,
    );

    const priorLateCount = monthRecords.filter((r) => r.attendanceStatus === 'LATE').length;
    const existingPenaltyTotalRp = monthPenalties
      .filter((p) => p.status !== 'WAIVED')
      .reduce((s, p) => s + p.finalAmountRp, 0);

    const lateCalc = calculateLateAndPenalty({
      checkInEpochMs: now,
      scheduledStartTime: schedule.startTime || settings.defaultStartTime,
      graceMinutes: schedule.graceMinutes ?? settings.lateGraceMinutes,
      settings,
      priorLateCountThisMonth: priorLateCount,
      existingPenaltyTotalThisMonthRp: existingPenaltyTotalRp,
    });

    const attendanceStatus: AttendanceStatus = lateCalc.isLate ? 'LATE' : 'PRESENT';
    const needsManagerReview = gpsEval.requiresReview;
    const serverOffsetSec = input.clientTimestampMs
      ? Math.round((now - Number(input.clientTimestampMs)) / 1000)
      : 0;

    const recordId = existing?.id || generateId('att');
    const record: AttendanceRecord = {
      id: recordId,
      memberId: actor.id,
      memberName: actor.displayName,
      memberRole: actor.role,
      attendanceDate: todayStr,
      scheduleId: schedule.id,
      scheduleName: schedule.name,
      scheduledStartTime: schedule.startTime || settings.defaultStartTime,
      scheduledEndTime: schedule.endTime || settings.defaultEndTime,
      checkInTime: now,
      checkOutTime: null,
      checkInServerOffsetSec: serverOffsetSec,
      attendanceStatus,
      approvalStatus: needsManagerReview ? 'PENDING' : 'AUTO_RECORDED',
      lateMinutes: lateCalc.lateMinutes,
      graceMinutesApplied: schedule.graceMinutes ?? settings.lateGraceMinutes,
      penaltyRateVersion: settings.activeRateVersion,
      checkInLat: typeof input.latitude === 'number' ? input.latitude : null,
      checkInLng: typeof input.longitude === 'number' ? input.longitude : null,
      checkInAccuracyM: typeof input.accuracyMeters === 'number' ? Math.round(input.accuracyMeters) : null,
      checkInDistanceM: gpsEval.distanceMeters,
      checkInGpsStatus: gpsEval.gpsStatus,
      checkInSuspicionLevel: gpsEval.suspicionLevel,
      checkInSuspicionReasons: gpsEval.suspicionReasons,
      checkInMockFlag: Boolean(input.isMockFlag),
      checkInNotes: input.notes?.trim() || null,
      checkInPhotoDataUrl: input.photoDataUrl || null,
      checkOutLat: null,
      checkOutLng: null,
      checkOutAccuracyM: null,
      checkOutDistanceM: null,
      checkOutGpsStatus: null,
      checkOutNotes: null,
      missingCheckOutFlag: false,
      deviceId: input.deviceId || null,
      isPeriodLocked: false,
      verifiedById: null,
      verifiedByName: null,
      verifiedAt: null,
      verificationNotes: null,
      createdAt: existing ? (JSON.parse(existing.data_json) as AttendanceRecord).createdAt : now,
      updatedAt: now,
    };

    this.db
      .prepare(
        `INSERT OR REPLACE INTO attendance_records (
           id, member_id, attendance_date, attendance_status, approval_status, is_period_locked, created_at, updated_at, data_json
         ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`
      )
      .run(
        record.id,
        record.memberId,
        record.attendanceDate,
        record.attendanceStatus,
        record.approvalStatus,
        record.createdAt,
        now,
        JSON.stringify(record),
      );

    const locLog: AttendanceLocationLog = {
      id: generateId('loc'),
      attendanceId: record.id,
      memberId: actor.id,
      memberName: actor.displayName,
      eventType: 'CHECK_IN',
      latitude: record.checkInLat,
      longitude: record.checkInLng,
      accuracyMeters: record.checkInAccuracyM,
      distanceFromOfficeMeters: record.checkInDistanceM,
      gpsStatus: record.checkInGpsStatus,
      suspicionLevel: record.checkInSuspicionLevel,
      suspicionReasons: record.checkInSuspicionReasons,
      isMockFlag: record.checkInMockFlag,
      deviceId: input.deviceId || null,
      capturedAt: now,
    };
    this.db
      .prepare('INSERT INTO attendance_location_logs (id, attendance_id, member_id, gps_status, captured_at, data_json) VALUES (?, ?, ?, ?, ?, ?)')
      .run(locLog.id, locLog.attendanceId, locLog.memberId, locLog.gpsStatus, locLog.capturedAt, JSON.stringify(locLog));

    let createdPenalty: AttendancePenalty | null = null;
    if (lateCalc.isLate && settings.autoCreatePenaltyOnLate && lateCalc.calculatedAmountRp > 0) {
      const penId = generateId('pen');
      createdPenalty = {
        id: penId,
        attendanceId: record.id,
        memberId: actor.id,
        memberName: actor.displayName,
        memberRole: actor.role,
        attendanceDate: todayStr,
        penaltyReason: 'LATE',
        lateMinutes: lateCalc.lateMinutes,
        schemeUsed: settings.penaltySchemeType,
        rateVersion: settings.activeRateVersion,
        calculatedAmountRp: lateCalc.calculatedAmountRp,
        finalAmountRp: lateCalc.calculatedAmountRp,
        status: 'DETECTED',
        notes: lateCalc.cappedReason || `Terlambat ${lateCalc.lateMinutes} menit (jadwal ${record.scheduledStartTime}, toleransi ${record.graceMinutesApplied}m).`,
        createdAt: now,
        updatedAt: now,
      };
      this.db
        .prepare(
          'INSERT INTO attendance_penalties (id, attendance_id, member_id, attendance_date, status, final_amount_rp, created_at, updated_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          createdPenalty.id,
          createdPenalty.attendanceId,
          createdPenalty.memberId,
          createdPenalty.attendanceDate,
          createdPenalty.status,
          createdPenalty.finalAmountRp,
          now,
          now,
          JSON.stringify(createdPenalty),
        );

      this.cb.notifyUser({
        userId: actor.id,
        workOrderId: createdPenalty.id,
        shoeCode: todayStr,
        type: 'ATTENDANCE_PENALTY',
        title: 'Terlambat & Denda Terdeteksi',
        message: `Check-in terlambat ${lateCalc.lateMinutes} menit. Estimasi denda Rp${createdPenalty.finalAmountRp.toLocaleString('id-ID')} (dapat diajukan keberatan jika ada kendala darurat).`,
        idempotencyKey: `att_pen_${createdPenalty.id}`,
        deepLinkScreen: 'absensi_saya',
      });
    }

    if (gpsEval.requiresReview || lateCalc.isLate) {
      this.cb.notifyManagers({
        workOrderId: record.id,
        shoeCode: actor.displayName,
        type: gpsEval.gpsStatus === 'OUT_OF_RADIUS' || gpsEval.gpsStatus === 'MOCK_LOCATION' ? 'ATTENDANCE_GPS_ALERT' : 'ATTENDANCE_LATE',
        title: gpsEval.requiresReview ? 'Alert GPS Absensi Masuk' : 'Karyawan Terlambat Check-In',
        message: `${actor.displayName} absen masuk ${todayStr} (${gpsEval.gpsStatus}${lateCalc.isLate ? `, telat ${lateCalc.lateMinutes}m` : ''}).`,
        keyPrefix: `att_in_${record.id}`,
        deepLinkScreen: 'hr_management',
      });
    }

    this.cb.insertAuditLog(
      actor,
      'ATTENDANCE_CHECK_IN',
      'AttendanceRecord',
      record.id,
      `${actor.displayName} absen masuk (${attendanceStatus}, GPS: ${gpsEval.gpsStatus}, jarak: ${gpsEval.distanceMeters ?? '-'}m).`,
    );

    return { record, penalty: createdPenalty };
  }

  checkOut(
    actor: WorkshopMember,
    input: {
      latitude?: number | null;
      longitude?: number | null;
      accuracyMeters?: number | null;
      isMockFlag?: boolean;
      notes?: string | null;
      deviceId?: string | null;
    },
  ): AttendanceRecord {
    const now = Date.now();
    const todayStr = formatDateYmd(now);
    const settings = this.getAttendanceSettings();
    if (!settings.allowCheckOut) {
      throw new HrisKasError(400, 'CHECKOUT_DISABLED', 'Fitur Absen Pulang saat ini dinonaktifkan oleh Owner.');
    }

    const row = this.db
      .prepare('SELECT data_json FROM attendance_records WHERE member_id = ? AND attendance_date = ?')
      .get(actor.id, todayStr) as { data_json: string } | undefined;
    if (!row) {
      throw new HrisKasError(404, 'CHECKIN_REQUIRED', 'Anda belum melakukan Absen Masuk hari ini.');
    }

    const rec = JSON.parse(row.data_json) as AttendanceRecord;
    if (!rec.checkInTime) {
      throw new HrisKasError(400, 'CHECKIN_REQUIRED', 'Status hari ini tidak memiliki jam check-in.');
    }
    if (rec.checkOutTime) {
      throw new HrisKasError(409, 'DUPLICATE_CHECK_OUT', 'Anda sudah melakukan Absen Pulang hari ini.');
    }

    let outLat: number | null = null;
    let outLng: number | null = null;
    let outAcc: number | null = null;
    let outDist: number | null = null;
    let outGpsStatus: AttendanceRecord['checkOutGpsStatus'] = null;

    if (typeof input.latitude === 'number' && typeof input.longitude === 'number') {
      const gpsEval = evaluateGpsVerification({
        latitude: input.latitude,
        longitude: input.longitude,
        accuracyMeters: input.accuracyMeters,
        isMockFlag: Boolean(input.isMockFlag),
        capturedAtMs: now,
        settings,
      });
      outLat = input.latitude;
      outLng = input.longitude;
      outAcc = typeof input.accuracyMeters === 'number' ? Math.round(input.accuracyMeters) : null;
      outDist = gpsEval.distanceMeters;
      outGpsStatus = gpsEval.gpsStatus;

      const locLog: AttendanceLocationLog = {
        id: generateId('loc'),
        attendanceId: rec.id,
        memberId: actor.id,
        memberName: actor.displayName,
        eventType: 'CHECK_OUT',
        latitude: outLat,
        longitude: outLng,
        accuracyMeters: outAcc,
        distanceFromOfficeMeters: outDist,
        gpsStatus: gpsEval.gpsStatus,
        suspicionLevel: gpsEval.suspicionLevel,
        suspicionReasons: gpsEval.suspicionReasons,
        isMockFlag: Boolean(input.isMockFlag),
        deviceId: input.deviceId || null,
        capturedAt: now,
      };
      this.db
        .prepare('INSERT INTO attendance_location_logs (id, attendance_id, member_id, gps_status, captured_at, data_json) VALUES (?, ?, ?, ?, ?, ?)')
        .run(locLog.id, locLog.attendanceId, locLog.memberId, locLog.gpsStatus, locLog.capturedAt, JSON.stringify(locLog));
    }

    const updated: AttendanceRecord = {
      ...rec,
      checkOutTime: now,
      checkOutLat: outLat,
      checkOutLng: outLng,
      checkOutAccuracyM: outAcc,
      checkOutDistanceM: outDist,
      checkOutGpsStatus: outGpsStatus,
      checkOutNotes: input.notes?.trim() || null,
      missingCheckOutFlag: false,
      updatedAt: now,
    };

    this.db
      .prepare('UPDATE attendance_records SET updated_at = ?, data_json = ? WHERE id = ?')
      .run(now, JSON.stringify(updated), rec.id);

    this.cb.insertAuditLog(actor, 'ATTENDANCE_CHECK_OUT', 'AttendanceRecord', rec.id, `${actor.displayName} absen pulang.`);
    return updated;
  }

  verifyAttendanceRecord(
    actor: WorkshopMember,
    attendanceId: string,
    input: {
      decision: 'APPROVE_GPS' | 'OVERRIDE_STATUS';
      newStatus?: AttendanceStatus;
      notes?: string;
    },
  ): AttendanceRecord {
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang dapat memverifikasi absensi.');
    }
    const row = this.db.prepare('SELECT data_json FROM attendance_records WHERE id = ?').get(attendanceId) as
      | { data_json: string }
      | undefined;
    if (!row) throw new HrisKasError(404, 'ATTENDANCE_NOT_FOUND', 'Data absensi tidak ditemukan.');
    const rec = JSON.parse(row.data_json) as AttendanceRecord;
    this.assertMonthNotLockedForAttendance(rec.attendanceDate);

    if (input.decision === 'OVERRIDE_STATUS' && actor.role !== 'OWNER' && rec.attendanceStatus === 'ABSENT_WITHOUT_NOTICE') {
      // Allow admin or owner, but log clearly
    }

    const now = Date.now();
    const nextStatus = input.newStatus || rec.attendanceStatus;
    const nextApproval =
      actor.role === 'OWNER' && input.decision === 'OVERRIDE_STATUS' ? 'OVERRIDDEN_BY_OWNER' : 'APPROVED';

    const updated: AttendanceRecord = {
      ...rec,
      attendanceStatus: nextStatus,
      approvalStatus: nextApproval,
      verifiedById: actor.id,
      verifiedByName: actor.displayName,
      verifiedAt: now,
      verificationNotes: input.notes?.trim() || null,
      updatedAt: now,
    };

    this.db
      .prepare('UPDATE attendance_records SET attendance_status = ?, approval_status = ?, updated_at = ?, data_json = ? WHERE id = ?')
      .run(updated.attendanceStatus, updated.approvalStatus, now, JSON.stringify(updated), updated.id);

    // If newly confirmed ABSENT_WITHOUT_NOTICE and autoCreatePenaltyOnAbsent enabled, create penalty if missing
    const settings = this.getAttendanceSettings();
    if (updated.attendanceStatus === 'ABSENT_WITHOUT_NOTICE' && settings.autoCreatePenaltyOnAbsent && settings.absentPenaltyPerDayRp > 0) {
      const existingPen = this.db
        .prepare("SELECT id FROM attendance_penalties WHERE attendance_id = ? AND penalty_reason = 'ABSENT_WITHOUT_NOTICE'")
        .get(updated.id);
      if (!existingPen) {
        const pen: AttendancePenalty = {
          id: generateId('pen'),
          attendanceId: updated.id,
          memberId: updated.memberId,
          memberName: updated.memberName,
          memberRole: updated.memberRole,
          attendanceDate: updated.attendanceDate,
          penaltyReason: 'ABSENT_WITHOUT_NOTICE',
          lateMinutes: 0,
          schemeUsed: 'ABSENT_FLAT',
          rateVersion: settings.activeRateVersion,
          calculatedAmountRp: settings.absentPenaltyPerDayRp,
          finalAmountRp: settings.absentPenaltyPerDayRp,
          status: 'APPROVED',
          reviewedById: actor.id,
          reviewedByName: actor.displayName,
          reviewedAt: now,
          notes: `Denda alpa tanpa keterangan (${updated.attendanceDate}).`,
          createdAt: now,
          updatedAt: now,
        };
        this.db
          .prepare(
            'INSERT INTO attendance_penalties (id, attendance_id, member_id, attendance_date, status, final_amount_rp, created_at, updated_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(pen.id, pen.attendanceId, pen.memberId, pen.attendanceDate, pen.status, pen.finalAmountRp, now, now, JSON.stringify(pen));
      }
    }

    this.cb.insertAuditLog(
      actor,
      'VERIFY_ATTENDANCE',
      'AttendanceRecord',
      updated.id,
      `${actor.displayName} memverifikasi absensi ${updated.memberName} (${updated.attendanceDate}) -> ${updated.attendanceStatus} (${updated.approvalStatus}).`,
    );

    return updated;
  }

  submitLeaveRequest(
    actor: WorkshopMember,
    input: {
      leaveType: LeaveRequestType;
      startDate: string;
      endDate: string;
      reason: string;
      attachmentUrl?: string | null;
      attachmentName?: string | null;
    },
  ): AttendanceLeaveRequest {
    if (!input.startDate || !input.endDate || input.endDate < input.startDate) {
      throw new HrisKasError(400, 'INVALID_DATES', 'Rentang tanggal izin/cuti tidak valid.');
    }
    this.assertMonthNotLockedForAttendance(input.startDate);

    const startMs = new Date(`${input.startDate}T00:00:00`).getTime();
    const endMs = new Date(`${input.endDate}T00:00:00`).getTime();
    const totalDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
    const now = Date.now();

    const leave: AttendanceLeaveRequest = {
      id: generateId('leave'),
      memberId: actor.id,
      memberName: actor.displayName,
      memberRole: actor.role,
      leaveType: input.leaveType,
      startDate: input.startDate,
      endDate: input.endDate,
      totalDays,
      reason: input.reason.trim(),
      attachmentUrl: input.attachmentUrl || null,
      attachmentName: input.attachmentName || null,
      status: 'PENDING',
      createdAt: now,
      updatedAt: now,
    };

    this.db
      .prepare('INSERT INTO attendance_leave_requests (id, member_id, status, start_date, end_date, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(leave.id, leave.memberId, leave.status, leave.startDate, leave.endDate, now, JSON.stringify(leave));

    this.cb.notifyManagers({
      workOrderId: leave.id,
      shoeCode: `${leave.leaveType} · ${leave.memberName}`,
      type: 'ATTENDANCE_LEAVE',
      title: 'Pengajuan Izin / Cuti Baru',
      message: `${leave.memberName} mengajukan ${leave.leaveType} (${leave.startDate} s.d. ${leave.endDate}, ${leave.totalDays} hari).`,
      keyPrefix: `leave_${leave.id}`,
      deepLinkScreen: 'hr_management',
    });

    this.cb.insertAuditLog(actor, 'SUBMIT_LEAVE_REQUEST', 'AttendanceLeave', leave.id, `${actor.displayName} mengajukan ${leave.leaveType} (${leave.startDate}..${leave.endDate}).`);
    return leave;
  }

  reviewLeaveRequest(
    actor: WorkshopMember,
    leaveId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNotes?: string,
  ): AttendanceLeaveRequest {
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang dapat menyetujui izin/cuti.');
    }
    const row = this.db.prepare('SELECT data_json FROM attendance_leave_requests WHERE id = ?').get(leaveId) as
      | { data_json: string }
      | undefined;
    if (!row) throw new HrisKasError(404, 'LEAVE_NOT_FOUND', 'Pengajuan izin tidak ditemukan.');
    const leave = JSON.parse(row.data_json) as AttendanceLeaveRequest;
    this.assertMonthNotLockedForAttendance(leave.startDate);

    const now = Date.now();
    const updated: AttendanceLeaveRequest = {
      ...leave,
      status: decision,
      reviewedById: actor.id,
      reviewedByName: actor.displayName,
      reviewedAt: now,
      reviewNotes: reviewNotes?.trim() || null,
      updatedAt: now,
    };

    this.db
      .prepare('UPDATE attendance_leave_requests SET status = ?, data_json = ? WHERE id = ?')
      .run(updated.status, JSON.stringify(updated), updated.id);

    if (decision === 'APPROVED') {
      const targetStatus: AttendanceStatus =
        leave.leaveType === 'SAKIT'
          ? 'SICK'
          : leave.leaveType === 'CUTI_TAHUNAN'
            ? 'ANNUAL_LEAVE'
            : 'LEAVE_PERMIT';
      const settings = this.getAttendanceSettings();
      const schedules = this.getAll<WorkSchedule>('SELECT data_json FROM work_schedules');
      const assignments = this.getAll<WorkScheduleAssignment>('SELECT data_json FROM work_schedule_assignments');

      let cursor = new Date(`${leave.startDate}T00:00:00`).getTime();
      const endMs = new Date(`${leave.endDate}T00:00:00`).getTime();
      while (cursor <= endMs) {
        const dStr = formatDateYmd(cursor);
        const sched = resolveScheduleForMemberOnDate({
          memberId: leave.memberId,
          dateYmd: dStr,
          schedules,
          assignments,
          settings,
        });
        const existingRec = this.db
          .prepare('SELECT id, data_json FROM attendance_records WHERE member_id = ? AND attendance_date = ?')
          .get(leave.memberId, dStr) as { id: string; data_json: string } | undefined;

        const prevRec = existingRec ? (JSON.parse(existingRec.data_json) as AttendanceRecord) : null;
        const rec: AttendanceRecord = {
          id: prevRec?.id || generateId('att'),
          memberId: leave.memberId,
          memberName: leave.memberName,
          memberRole: leave.memberRole,
          attendanceDate: dStr,
          scheduleId: sched.id,
          scheduleName: sched.name,
          scheduledStartTime: sched.startTime,
          scheduledEndTime: sched.endTime,
          checkInTime: prevRec?.checkInTime || null,
          checkOutTime: prevRec?.checkOutTime || null,
          checkInServerOffsetSec: prevRec?.checkInServerOffsetSec || 0,
          attendanceStatus: targetStatus,
          approvalStatus: 'APPROVED',
          lateMinutes: 0,
          graceMinutesApplied: sched.graceMinutes,
          penaltyRateVersion: settings.activeRateVersion,
          checkInLat: prevRec?.checkInLat ?? null,
          checkInLng: prevRec?.checkInLng ?? null,
          checkInAccuracyM: prevRec?.checkInAccuracyM ?? null,
          checkInDistanceM: prevRec?.checkInDistanceM ?? null,
          checkInGpsStatus: prevRec?.checkInGpsStatus ?? 'VALID',
          checkInSuspicionLevel: 'LOW',
          checkInSuspicionReasons: [],
          checkInMockFlag: false,
          checkInNotes: `Izin disetujui: ${leave.reason}`,
          missingCheckOutFlag: false,
          isPeriodLocked: false,
          verifiedById: actor.id,
          verifiedByName: actor.displayName,
          verifiedAt: now,
          verificationNotes: `Auto-sync dari persetujuan ${leave.leaveType}`,
          createdAt: prevRec?.createdAt || now,
          updatedAt: now,
        };

        this.db
          .prepare(
            'INSERT OR REPLACE INTO attendance_records (id, member_id, attendance_date, attendance_status, approval_status, is_period_locked, created_at, updated_at, data_json) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)'
          )
          .run(rec.id, rec.memberId, rec.attendanceDate, rec.attendanceStatus, rec.approvalStatus, rec.createdAt, now, JSON.stringify(rec));

        // Waive any auto absent penalty for approved leave dates
        const pens = this.getAll<AttendancePenalty>(
          'SELECT data_json FROM attendance_penalties WHERE attendance_id = ? AND status NOT IN (\'COLLECTED\', \'RECONCILED\', \'WAIVED\')',
          rec.id,
        );
        for (const p of pens) {
          const waived: AttendancePenalty = {
            ...p,
            status: 'WAIVED',
            finalAmountRp: 0,
            waiveReason: `Dibebaskan otomatis karena pengajuan ${leave.leaveType} disetujui`,
            reviewedById: actor.id,
            reviewedByName: actor.displayName,
            reviewedAt: now,
            updatedAt: now,
          };
          this.db
            .prepare('UPDATE attendance_penalties SET status = ?, final_amount_rp = 0, updated_at = ?, data_json = ? WHERE id = ?')
            .run(waived.status, now, JSON.stringify(waived), waived.id);
        }

        cursor += 86_400_000;
      }
    }

    this.cb.notifyUser({
      userId: leave.memberId,
      workOrderId: leave.id,
      shoeCode: leave.startDate,
      type: 'ATTENDANCE_LEAVE',
      title: decision === 'APPROVED' ? 'Izin / Cuti Disetujui' : 'Izin / Cuti Ditolak',
      message: `Pengajuan ${leave.leaveType} (${leave.startDate}–${leave.endDate}) telah ${decision === 'APPROVED' ? 'DISETUJUI' : 'DITOLAK'} oleh ${actor.displayName}.`,
      idempotencyKey: `leave_dec_${leave.id}_${decision}`,
      deepLinkScreen: 'absensi_saya',
    });

    this.cb.insertAuditLog(actor, 'REVIEW_LEAVE_REQUEST', 'AttendanceLeave', updated.id, `${actor.displayName} ${decision} izin ${updated.memberName}.`);
    return updated;
  }

  submitCorrectionRequest(
    actor: WorkshopMember,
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
  ): AttendanceCorrectionRequest {
    this.assertMonthNotLockedForAttendance(input.targetDate);
    const now = Date.now();
    const corr: AttendanceCorrectionRequest = {
      id: generateId('corr'),
      attendanceId: input.attendanceId || null,
      memberId: actor.id,
      memberName: actor.displayName,
      memberRole: actor.role,
      targetDate: input.targetDate,
      correctionType: input.correctionType,
      requestedCheckInTime: input.requestedCheckInTime || null,
      requestedCheckOutTime: input.requestedCheckOutTime || null,
      requestedStatus: input.requestedStatus || null,
      reason: input.reason.trim(),
      evidenceUrl: input.evidenceUrl || null,
      status: 'PENDING',
      createdAt: now,
      updatedAt: now,
    };
    this.db
      .prepare('INSERT INTO attendance_correction_requests (id, member_id, target_date, status, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?)')
      .run(corr.id, corr.memberId, corr.targetDate, corr.status, now, JSON.stringify(corr));

    this.cb.notifyManagers({
      workOrderId: corr.id,
      shoeCode: `${corr.targetDate} · ${corr.memberName}`,
      type: 'ATTENDANCE_CORRECTION',
      title: 'Pengajuan Koreksi Absensi',
      message: `${corr.memberName} mengajukan koreksi (${corr.correctionType}) tanggal ${corr.targetDate}: ${corr.reason}`,
      keyPrefix: `corr_${corr.id}`,
      deepLinkScreen: 'hr_management',
    });

    this.cb.insertAuditLog(actor, 'SUBMIT_CORRECTION_REQUEST', 'AttendanceCorrection', corr.id, `${actor.displayName} mengajukan koreksi absensi ${corr.targetDate}.`);
    return corr;
  }

  reviewCorrectionRequest(
    actor: WorkshopMember,
    correctionId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNotes?: string,
  ): AttendanceCorrectionRequest {
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang dapat mereview koreksi absensi.');
    }
    const row = this.db.prepare('SELECT data_json FROM attendance_correction_requests WHERE id = ?').get(correctionId) as
      | { data_json: string }
      | undefined;
    if (!row) throw new HrisKasError(404, 'CORRECTION_NOT_FOUND', 'Pengajuan koreksi tidak ditemukan.');
    const corr = JSON.parse(row.data_json) as AttendanceCorrectionRequest;
    this.assertMonthNotLockedForAttendance(corr.targetDate);

    const now = Date.now();
    const updated: AttendanceCorrectionRequest = {
      ...corr,
      status: decision,
      reviewedById: actor.id,
      reviewedByName: actor.displayName,
      reviewedAt: now,
      reviewNotes: reviewNotes?.trim() || null,
      updatedAt: now,
    };

    this.db
      .prepare('UPDATE attendance_correction_requests SET status = ?, data_json = ? WHERE id = ?')
      .run(updated.status, JSON.stringify(updated), updated.id);

    if (decision === 'APPROVED') {
      const settings = this.getAttendanceSettings();
      const schedules = this.getAll<WorkSchedule>('SELECT data_json FROM work_schedules');
      const assignments = this.getAll<WorkScheduleAssignment>('SELECT data_json FROM work_schedule_assignments');
      const sched = resolveScheduleForMemberOnDate({
        memberId: corr.memberId,
        dateYmd: corr.targetDate,
        schedules,
        assignments,
        settings,
      });

      const existingRecRow = this.db
        .prepare('SELECT data_json FROM attendance_records WHERE member_id = ? AND attendance_date = ?')
        .get(corr.memberId, corr.targetDate) as { data_json: string } | undefined;
      const prevRec = existingRecRow ? (JSON.parse(existingRecRow.data_json) as AttendanceRecord) : null;

      let nextCheckInTime = prevRec?.checkInTime ?? null;
      if (corr.requestedCheckInTime) {
        const parsed = new Date(`${corr.targetDate}T${corr.requestedCheckInTime}:00`).getTime();
        if (Number.isFinite(parsed)) nextCheckInTime = parsed;
      }

      let nextCheckOutTime = prevRec?.checkOutTime ?? null;
      if (corr.requestedCheckOutTime) {
        const parsedOut = new Date(`${corr.targetDate}T${corr.requestedCheckOutTime}:00`).getTime();
        if (Number.isFinite(parsedOut)) nextCheckOutTime = parsedOut;
      }

      const nextStatus: AttendanceStatus = corr.requestedStatus || (prevRec?.attendanceStatus === 'POTENTIAL_ABSENT' ? 'PRESENT' : prevRec?.attendanceStatus || 'PRESENT');

      const rec: AttendanceRecord = {
        id: prevRec?.id || generateId('att'),
        memberId: corr.memberId,
        memberName: corr.memberName,
        memberRole: corr.memberRole,
        attendanceDate: corr.targetDate,
        scheduleId: sched.id,
        scheduleName: sched.name,
        scheduledStartTime: sched.startTime,
        scheduledEndTime: sched.endTime,
        checkInTime: nextCheckInTime,
        checkOutTime: nextCheckOutTime,
        checkInServerOffsetSec: prevRec?.checkInServerOffsetSec || 0,
        attendanceStatus: nextStatus,
        approvalStatus: actor.role === 'OWNER' ? 'OVERRIDDEN_BY_OWNER' : 'APPROVED',
        lateMinutes: nextStatus === 'PRESENT' ? 0 : prevRec?.lateMinutes || 0,
        graceMinutesApplied: sched.graceMinutes,
        penaltyRateVersion: prevRec?.penaltyRateVersion || settings.activeRateVersion,
        checkInLat: prevRec?.checkInLat ?? null,
        checkInLng: prevRec?.checkInLng ?? null,
        checkInAccuracyM: prevRec?.checkInAccuracyM ?? null,
        checkInDistanceM: prevRec?.checkInDistanceM ?? null,
        checkInGpsStatus: prevRec?.checkInGpsStatus ?? 'VALID',
        checkInSuspicionLevel: 'LOW',
        checkInSuspicionReasons: [],
        checkInMockFlag: false,
        checkInNotes: `Dikoreksi: ${corr.reason}`,
        missingCheckOutFlag: nextCheckOutTime ? false : Boolean(prevRec?.missingCheckOutFlag),
        isPeriodLocked: false,
        verifiedById: actor.id,
        verifiedByName: actor.displayName,
        verifiedAt: now,
        verificationNotes: reviewNotes?.trim() || `Koreksi ${corr.correctionType} disetujui`,
        createdAt: prevRec?.createdAt || now,
        updatedAt: now,
      };

      this.db
        .prepare(
          'INSERT OR REPLACE INTO attendance_records (id, member_id, attendance_date, attendance_status, approval_status, is_period_locked, created_at, updated_at, data_json) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)'
        )
        .run(rec.id, rec.memberId, rec.attendanceDate, rec.attendanceStatus, rec.approvalStatus, rec.createdAt, now, JSON.stringify(rec));

      if (nextStatus === 'PRESENT') {
        const pens = this.getAll<AttendancePenalty>(
          "SELECT data_json FROM attendance_penalties WHERE attendance_id = ? AND status NOT IN ('COLLECTED', 'RECONCILED', 'WAIVED')",
          rec.id,
        );
        for (const p of pens) {
          const waived: AttendancePenalty = {
            ...p,
            status: 'WAIVED',
            finalAmountRp: 0,
            waiveReason: `Dibebaskan otomatis karena koreksi absensi (${corr.correctionType}) disetujui`,
            reviewedById: actor.id,
            reviewedByName: actor.displayName,
            reviewedAt: now,
            updatedAt: now,
          };
          this.db
            .prepare('UPDATE attendance_penalties SET status = ?, final_amount_rp = 0, updated_at = ?, data_json = ? WHERE id = ?')
            .run(waived.status, now, JSON.stringify(waived), waived.id);
        }
      }
    }

    this.cb.insertAuditLog(actor, 'REVIEW_CORRECTION_REQUEST', 'AttendanceCorrection', updated.id, `${actor.displayName} ${decision} koreksi absensi ${updated.memberName} (${updated.targetDate}).`);
    return updated;
  }

  disputePenalty(actor: WorkshopMember, penaltyId: string, disputeReason: string): AttendancePenalty {
    const row = this.db.prepare('SELECT data_json FROM attendance_penalties WHERE id = ?').get(penaltyId) as
      | { data_json: string }
      | undefined;
    if (!row) throw new HrisKasError(404, 'PENALTY_NOT_FOUND', 'Data denda tidak ditemukan.');
    const pen = JSON.parse(row.data_json) as AttendancePenalty;
    if (pen.memberId !== actor.id && actor.role !== 'OWNER') {
      throw new HrisKasError(403, 'FORBIDDEN', 'Anda hanya dapat mengajukan keberatan untuk denda Anda sendiri.');
    }
    if (pen.status === 'COLLECTED' || pen.status === 'RECONCILED' || pen.status === 'WAIVED') {
      throw new HrisKasError(409, 'INVALID_PENALTY_STATE', `Denda dengan status ${pen.status} tidak dapat diajukan keberatan.`);
    }
    this.assertMonthNotLockedForAttendance(pen.attendanceDate);

    const now = Date.now();
    const updated: AttendancePenalty = {
      ...pen,
      status: 'DISPUTED',
      disputeReason: disputeReason.trim(),
      disputedAt: now,
      updatedAt: now,
    };

    this.db
      .prepare('UPDATE attendance_penalties SET status = ?, updated_at = ?, data_json = ? WHERE id = ?')
      .run(updated.status, now, JSON.stringify(updated), updated.id);

    this.cb.notifyManagers({
      workOrderId: updated.id,
      shoeCode: updated.memberName,
      type: 'ATTENDANCE_PENALTY',
      title: 'Keberatan Denda Diajukan',
      message: `${updated.memberName} mengajukan keberatan denda Rp${updated.finalAmountRp.toLocaleString('id-ID')}: ${updated.disputeReason}`,
      keyPrefix: `dispute_${updated.id}`,
      deepLinkScreen: 'hr_management',
    });

    this.cb.insertAuditLog(actor, 'DISPUTE_ATTENDANCE_PENALTY', 'AttendancePenalty', updated.id, `${actor.displayName} mengajukan keberatan denda: ${updated.disputeReason}`);
    return updated;
  }

  reviewPenalty(
    actor: WorkshopMember,
    penaltyId: string,
    input: {
      decision: 'APPROVE' | 'WAIVE' | 'ADJUST';
      adjustedAmountRp?: number;
      notes?: string;
    },
  ): AttendancePenalty {
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang dapat mereview denda.');
    }
    if (input.decision === 'WAIVE' && actor.role !== 'OWNER') {
      throw new HrisKasError(403, 'OWNER_ONLY', 'Hanya Owner yang dapat membebaskan (waive) denda.');
    }
    const row = this.db.prepare('SELECT data_json FROM attendance_penalties WHERE id = ?').get(penaltyId) as
      | { data_json: string }
      | undefined;
    if (!row) throw new HrisKasError(404, 'PENALTY_NOT_FOUND', 'Data denda tidak ditemukan.');
    const pen = JSON.parse(row.data_json) as AttendancePenalty;
    if (pen.status === 'COLLECTED' || pen.status === 'RECONCILED') {
      throw new HrisKasError(409, 'ALREADY_COLLECTED', 'Denda sudah disetor ke Kas Dapur.');
    }
    this.assertMonthNotLockedForAttendance(pen.attendanceDate);

    const now = Date.now();
    let nextStatus: AttendancePenalty['status'];
    let nextAmount = pen.finalAmountRp;
    let waiveReason = pen.waiveReason || null;

    if (input.decision === 'WAIVE') {
      nextStatus = 'WAIVED';
      nextAmount = 0;
      waiveReason = input.notes?.trim() || 'Dibebaskan oleh Owner';
    } else if (input.decision === 'ADJUST') {
      if (actor.role !== 'OWNER') {
        throw new HrisKasError(403, 'OWNER_ONLY', 'Hanya Owner yang dapat mengubah nominal denda.');
      }
      nextStatus = 'APPROVED';
      nextAmount = Math.max(0, Math.round(Number(input.adjustedAmountRp ?? pen.finalAmountRp)));
    } else {
      nextStatus = 'APPROVED';
    }

    const updated: AttendancePenalty = {
      ...pen,
      finalAmountRp: nextAmount,
      status: nextStatus,
      waiveReason,
      reviewedById: actor.id,
      reviewedByName: actor.displayName,
      reviewedAt: now,
      notes: input.notes?.trim() || pen.notes || null,
      updatedAt: now,
    };

    this.db
      .prepare('UPDATE attendance_penalties SET status = ?, final_amount_rp = ?, updated_at = ?, data_json = ? WHERE id = ?')
      .run(updated.status, updated.finalAmountRp, now, JSON.stringify(updated), updated.id);

    this.cb.insertAuditLog(
      actor,
      'REVIEW_ATTENDANCE_PENALTY',
      'AttendancePenalty',
      updated.id,
      `${actor.displayName} ${input.decision} denda ${updated.memberName} (${updated.attendanceDate}) -> Rp${updated.finalAmountRp.toLocaleString('id-ID')}.`,
    );

    return updated;
  }

  collectPenaltyToKasDapur(
    actor: WorkshopMember,
    penaltyId: string,
    input: {
      paymentMethod: PenaltyPaymentMethod;
      notes?: string;
      idempotencyKey?: string;
    },
  ): { penalty: AttendancePenalty; payment: AttendancePenaltyPayment; kasTransaction: KasDapurTransaction } {
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang dapat mencatat setoran denda ke Kas Dapur.');
    }

    const row = this.db.prepare('SELECT data_json FROM attendance_penalties WHERE id = ?').get(penaltyId) as
      | { data_json: string }
      | undefined;
    if (!row) throw new HrisKasError(404, 'PENALTY_NOT_FOUND', 'Data denda tidak ditemukan.');
    const pen = JSON.parse(row.data_json) as AttendancePenalty;

    if (pen.status === 'WAIVED') {
      throw new HrisKasError(409, 'PENALTY_WAIVED', 'Denda yang sudah dibebaskan tidak dapat disetor.');
    }
    if (pen.status === 'COLLECTED' || pen.status === 'RECONCILED') {
      const existingPayRow = this.db
        .prepare('SELECT data_json FROM attendance_penalty_payments WHERE penalty_id = ?')
        .get(pen.id) as { data_json: string } | undefined;
      const existingTxnRow = pen.kasDapurTransactionId
        ? (this.db.prepare('SELECT data_json FROM kas_dapur_transactions WHERE id = ?').get(pen.kasDapurTransactionId) as { data_json: string } | undefined)
        : undefined;
      if (existingPayRow && existingTxnRow) {
        return {
          penalty: pen,
          payment: JSON.parse(existingPayRow.data_json) as AttendancePenaltyPayment,
          kasTransaction: JSON.parse(existingTxnRow.data_json) as KasDapurTransaction,
        };
      }
      throw new HrisKasError(409, 'DUPLICATE_PENALTY_COLLECTION', 'Denda ini sudah masuk ke Kas Dapur.');
    }
    if (pen.status === 'DISPUTED') {
      throw new HrisKasError(409, 'PENALTY_DISPUTED', 'Denda masih berstatus keberatan. Review & setujui terlebih dahulu.');
    }
    if (pen.finalAmountRp <= 0) {
      throw new HrisKasError(400, 'ZERO_AMOUNT', 'Nominal denda Rp0 tidak perlu dicatat ke Kas Dapur.');
    }

    this.assertMonthNotLockedForAttendance(pen.attendanceDate);

    const now = Date.now();
    const todayStr = formatDateYmd(now);
    const paymentId = generateId('penpay');
    const idemKey = input.idempotencyKey || `penalty_collect_${pen.id}`;

    const kasTxn = this.postKasDapurLedgerTransaction(actor, {
      direction: 'CREDIT',
      transactionType: 'ATTENDANCE_PENALTY_ALLOCATION',
      categoryId: 'kdc_penalty_alloc',
      amountRp: pen.finalAmountRp,
      transactionDate: todayStr,
      description: `Alokasi Denda Absensi: ${pen.memberName} (${pen.attendanceDate})`,
      notes: input.notes?.trim() || `Metode: ${input.paymentMethod} | Ref Denda: ${pen.id}`,
      sourceModule: 'PENALTY_PAYMENT',
      linkedPenaltyPaymentId: paymentId,
      linkedPenaltyId: pen.id,
      linkedAttendanceId: pen.attendanceId,
      idempotencyKey: `kd_${idemKey}`,
    });

    const payment: AttendancePenaltyPayment = {
      id: paymentId,
      penaltyId: pen.id,
      attendanceId: pen.attendanceId,
      memberId: pen.memberId,
      memberName: pen.memberName,
      amountRp: pen.finalAmountRp,
      paymentMethod: input.paymentMethod,
      kasDapurTransactionId: kasTxn.id,
      idempotencyKey: idemKey,
      receivedById: actor.id,
      receivedByName: actor.displayName,
      notes: input.notes?.trim() || null,
      paidAt: now,
    };

    this.db
      .prepare(
        'INSERT INTO attendance_penalty_payments (id, penalty_id, attendance_id, member_id, kas_dapur_transaction_id, idempotency_key, paid_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(payment.id, payment.penaltyId, payment.attendanceId, payment.memberId, payment.kasDapurTransactionId, payment.idempotencyKey, now, JSON.stringify(payment));

    const updatedPenalty: AttendancePenalty = {
      ...pen,
      status: 'COLLECTED',
      kasDapurTransactionId: kasTxn.id,
      collectedAt: now,
      reviewedById: pen.reviewedById || actor.id,
      reviewedByName: pen.reviewedByName || actor.displayName,
      reviewedAt: pen.reviewedAt || now,
      updatedAt: now,
    };

    this.db
      .prepare('UPDATE attendance_penalties SET status = ?, updated_at = ?, data_json = ? WHERE id = ?')
      .run(updatedPenalty.status, now, JSON.stringify(updatedPenalty), updatedPenalty.id);

    this.cb.notifyUser({
      userId: pen.memberId,
      workOrderId: kasTxn.id,
      shoeCode: kasTxn.transactionCode,
      type: 'KAS_DAPUR_INCOME',
      title: 'Setoran Denda Masuk Kas Dapur',
      message: `Denda ${pen.attendanceDate} sebesar Rp${pen.finalAmountRp.toLocaleString('id-ID')} telah dicatat ke Kas Dapur (${kasTxn.transactionCode}).`,
      idempotencyKey: `kd_pen_${pen.id}`,
      deepLinkScreen: 'absensi_saya',
    });

    this.cb.insertAuditLog(
      actor,
      'COLLECT_PENALTY_TO_KAS_DAPUR',
      'AttendancePenalty',
      pen.id,
      `Setoran denda ${pen.memberName} Rp${pen.finalAmountRp.toLocaleString('id-ID')} masuk ke Kas Dapur (${kasTxn.transactionCode}).`,
    );

    return { penalty: updatedPenalty, payment, kasTransaction: kasTxn };
  }

  scanEndOfDayAbsences(targetDateYmd?: string): { flaggedCount: number } {
    const now = Date.now();
    const dateStr = targetDateYmd || formatDateYmd(now);
    const dObj = new Date(`${dateStr}T00:00:00`);
    const dow = dObj.getDay();

    const holiday = this.db.prepare('SELECT data_json FROM holiday_calendar WHERE holiday_date = ?').get(dateStr) as
      | { data_json: string }
      | undefined;
    const holidayObj = holiday ? (JSON.parse(holiday.data_json) as HolidayCalendarItem) : null;
    if (holidayObj?.isWorkshopClosed) {
      return { flaggedCount: 0 };
    }

    const settings = this.getAttendanceSettings();
    const schedules = this.getAll<WorkSchedule>('SELECT data_json FROM work_schedules');
    const assignments = this.getAll<WorkScheduleAssignment>('SELECT data_json FROM work_schedule_assignments');
    const members = this.cb.getMembers().filter((m) => m.active && m.role !== 'OWNER');
    let flaggedCount = 0;

    for (const member of members) {
      const existing = this.db
        .prepare('SELECT id, data_json FROM attendance_records WHERE member_id = ? AND attendance_date = ?')
        .get(member.id, dateStr) as { id: string; data_json: string } | undefined;

      if (existing) {
        const rec = JSON.parse(existing.data_json) as AttendanceRecord;
        // Mark missingCheckOutFlag if checked in on a previous day without check-out
        if (rec.checkInTime && !rec.checkOutTime && dateStr < formatDateYmd(now) && !rec.missingCheckOutFlag) {
          const nextRec = { ...rec, missingCheckOutFlag: true, updatedAt: now };
          this.db.prepare('UPDATE attendance_records SET updated_at = ?, data_json = ? WHERE id = ?').run(now, JSON.stringify(nextRec), rec.id);
        }
        continue;
      }

      const sched = resolveScheduleForMemberOnDate({
        memberId: member.id,
        dateYmd: dateStr,
        schedules,
        assignments,
        settings,
      });

      if (!sched.workingDays.includes(dow)) continue;

      const recId = generateId('att');
      const potential: AttendanceRecord = {
        id: recId,
        memberId: member.id,
        memberName: member.displayName,
        memberRole: member.role,
        attendanceDate: dateStr,
        scheduleId: sched.id,
        scheduleName: sched.name,
        scheduledStartTime: sched.startTime,
        scheduledEndTime: sched.endTime,
        checkInTime: null,
        checkOutTime: null,
        checkInServerOffsetSec: 0,
        attendanceStatus: 'POTENTIAL_ABSENT',
        approvalStatus: 'PENDING',
        lateMinutes: 0,
        graceMinutesApplied: sched.graceMinutes,
        penaltyRateVersion: settings.activeRateVersion,
        checkInLat: null,
        checkInLng: null,
        checkInAccuracyM: null,
        checkInDistanceM: null,
        checkInGpsStatus: 'GPS_OFF',
        checkInSuspicionLevel: 'LOW',
        checkInSuspicionReasons: ['Belum melakukan Absen Masuk hingga akhir hari kerja.'],
        checkInMockFlag: false,
        missingCheckOutFlag: false,
        isPeriodLocked: false,
        createdAt: now,
        updatedAt: now,
      };

      this.db
        .prepare(
          'INSERT INTO attendance_records (id, member_id, attendance_date, attendance_status, approval_status, is_period_locked, created_at, updated_at, data_json) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)'
        )
        .run(potential.id, potential.memberId, potential.attendanceDate, potential.attendanceStatus, potential.approvalStatus, now, now, JSON.stringify(potential));
      flaggedCount += 1;

      this.cb.notifyManagers({
        workOrderId: potential.id,
        shoeCode: `${member.displayName} (${dateStr})`,
        type: 'ATTENDANCE_ABSENT_ALERT',
        title: 'Potensi Alpa — Perlu Verifikasi',
        message: `${member.displayName} tidak memiliki catatan check-in pada ${dateStr}. Mohon verifikasi apakah Alpa, Izin, atau Lupa Absen.`,
        keyPrefix: `potabs_${member.id}_${dateStr}`,
        deepLinkScreen: 'hr_management',
      });
    }

    return { flaggedCount };
  }

  lockAttendanceMonth(actor: WorkshopMember, monthKey: string, notes?: string): AttendanceMonthlySummary {
    if (actor.role !== 'OWNER') {
      throw new HrisKasError(403, 'OWNER_ONLY', 'Hanya Owner yang berwenang melakukan Tutup Bulan (Lock Period) Absensi.');
    }

    const records = this.getAll<AttendanceRecord>('SELECT data_json FROM attendance_records WHERE attendance_date LIKE ?', `${monthKey}%`);
    const penalties = this.getAll<AttendancePenalty>('SELECT data_json FROM attendance_penalties WHERE attendance_date LIKE ?', `${monthKey}%`);
    const corrections = this.getAll<AttendanceCorrectionRequest>('SELECT data_json FROM attendance_correction_requests');
    const leaves = this.getAll<AttendanceLeaveRequest>('SELECT data_json FROM attendance_leave_requests');

    const check = canLockAttendanceMonth({ monthKey, records, penalties, corrections, leaves });
    if (!check.allowed) {
      throw new HrisKasError(
        409,
        'ATTENDANCE_LOCK_BLOCKED',
        `Tutup bulan ${monthKey} diblokir:\n- ${check.blockers.join('\n- ')}`,
      );
    }

    const now = Date.now();
    // Mark records in this month as period locked and collected penalties as RECONCILED
    for (const r of records) {
      if (!r.isPeriodLocked) {
        const nextR = { ...r, isPeriodLocked: true, updatedAt: now };
        this.db
          .prepare('UPDATE attendance_records SET is_period_locked = 1, updated_at = ?, data_json = ? WHERE id = ?')
          .run(now, JSON.stringify(nextR), r.id);
      }
    }
    for (const p of penalties) {
      if (p.status === 'COLLECTED') {
        const nextP: AttendancePenalty = { ...p, status: 'RECONCILED', reconciledAt: now, updatedAt: now };
        this.db
          .prepare('UPDATE attendance_penalties SET status = ?, updated_at = ?, data_json = ? WHERE id = ?')
          .run('RECONCILED', now, JSON.stringify(nextP), p.id);
      }
    }

    const summary = buildMonthlyLockSummary({
      monthKey,
      members: this.cb.getMembers(),
      records,
      penalties: this.getAll<AttendancePenalty>('SELECT data_json FROM attendance_penalties WHERE attendance_date LIKE ?', `${monthKey}%`),
      existingLock: {
        id: monthKey,
        monthKey,
        status: 'LOCKED',
        totalEmployees: 0,
        totalPresentDays: 0,
        totalLateDays: 0,
        totalAbsentDays: 0,
        totalLeaveDays: 0,
        totalPenaltiesDetectedRp: 0,
        totalPenaltiesCollectedRp: 0,
        totalPenaltiesWaivedRp: 0,
        lockedById: actor.id,
        lockedByName: actor.displayName,
        lockedAt: now,
        lockNotes: notes?.trim() || null,
        updatedAt: now,
      },
    });
    summary.status = 'LOCKED';

    this.db
      .prepare('INSERT OR REPLACE INTO attendance_monthly_summaries (id, month_key, status, updated_at, data_json) VALUES (?, ?, ?, ?, ?)')
      .run(summary.id, summary.monthKey, 'LOCKED', now, JSON.stringify(summary));

    this.cb.insertAuditLog(actor, 'LOCK_ATTENDANCE_MONTH', 'AttendanceMonthlySummary', monthKey, `Owner mengunci absensi periode ${monthKey}.`);
    return summary;
  }

  // =========================================================================
  // MODUL 2: KAS DAPUR METHODS
  // =========================================================================

  updateKasDapurSettings(actor: WorkshopMember, patch: Partial<KasDapurSettings>): KasDapurSettings {
    if (actor.role !== 'OWNER') {
      throw new HrisKasError(403, 'OWNER_ONLY', 'Hanya Owner yang berwenang mengubah aturan & limit Kas Dapur.');
    }
    const now = Date.now();
    const cur = this.getKasDapurSettings();
    const next: KasDapurSettings = {
      ...cur,
      ...patch,
      id: 'default',
      maxExpensePerTransactionRp: Math.max(0, Number(patch.maxExpensePerTransactionRp ?? cur.maxExpensePerTransactionRp)),
      maxDailyExpenseRp: Math.max(0, Number(patch.maxDailyExpenseRp ?? cur.maxDailyExpenseRp)),
      maxMonthlyExpenseRp: Math.max(0, Number(patch.maxMonthlyExpenseRp ?? cur.maxMonthlyExpenseRp)),
      requirePhotoAboveRp: Math.max(0, Number(patch.requirePhotoAboveRp ?? cur.requirePhotoAboveRp)),
      lowBalanceThresholdRp: Math.max(0, Number(patch.lowBalanceThresholdRp ?? cur.lowBalanceThresholdRp)),
      updatedById: actor.id,
      updatedByName: actor.displayName,
      updatedAt: now,
    };
    this.db
      .prepare('INSERT OR REPLACE INTO kas_dapur_settings (id, updated_at, data_json) VALUES (?, ?, ?)')
      .run('default', now, JSON.stringify(next));
    this.cb.insertAuditLog(actor, 'UPDATE_KAS_DAPUR_SETTINGS', 'KasDapurSettings', 'default', 'Owner memperbarui kebijakan & limit Kas Dapur.');
    return next;
  }

  upsertKasDapurCategory(
    actor: WorkshopMember,
    input: Partial<KasDapurCategory> & { name: string; direction: KasDapurDirection; code?: string },
  ): KasDapurCategory {
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang dapat mengelola kategori Kas Dapur.');
    }
    const now = Date.now();
    const id = input.id || generateId('kdc');
    const existingRow = this.db.prepare('SELECT data_json FROM kas_dapur_categories WHERE id = ?').get(id) as
      | { data_json: string }
      | undefined;
    const prev = existingRow ? (JSON.parse(existingRow.data_json) as KasDapurCategory) : null;
    const code = (input.code || prev?.code || `KD-${input.direction === 'CREDIT' ? 'IN' : 'OUT'}-${Date.now().toString().slice(-4)}`)
      .trim()
      .toUpperCase();

    const cat: KasDapurCategory = {
      id,
      code,
      name: input.name.trim(),
      direction: input.direction,
      description: input.description?.trim() || prev?.description || '',
      isDefault: prev?.isDefault ?? false,
      isActive: input.isActive ?? prev?.isActive ?? true,
      sortOrder: Number(input.sortOrder ?? prev?.sortOrder ?? 50),
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    };

    this.db
      .prepare('INSERT OR REPLACE INTO kas_dapur_categories (id, code, direction, sort_order, is_active, data_json) VALUES (?, ?, ?, ?, ?, ?)')
      .run(cat.id, cat.code, cat.direction, cat.sortOrder, cat.isActive ? 1 : 0, JSON.stringify(cat));

    return cat;
  }

  private getCurrentKasDapurBalance(): number {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount_rp ELSE -amount_rp END), 0) AS bal
         FROM kas_dapur_transactions`
      )
      .get() as { bal: number };
    return Math.round(Number(row.bal || 0));
  }

  private postKasDapurLedgerTransaction(
    actor: WorkshopMember,
    params: {
      direction: KasDapurDirection;
      transactionType: KasDapurTransactionType;
      categoryId: string;
      amountRp: number;
      transactionDate?: string;
      description: string;
      notes?: string | null;
      sourceModule: KasDapurTransaction['sourceModule'];
      linkedPenaltyPaymentId?: string | null;
      linkedPenaltyId?: string | null;
      linkedAttendanceId?: string | null;
      linkedExpenseRequestId?: string | null;
      reversedTransactionId?: string | null;
      reversalReason?: string | null;
      attachmentDataUrl?: string | null;
      attachmentFileName?: string | null;
      idempotencyKey?: string | null;
      skipLimitCheck?: boolean;
    },
  ): KasDapurTransaction {
    const amount = Math.round(Number(params.amountRp));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new HrisKasError(400, 'INVALID_AMOUNT', 'Nominal transaksi Kas Dapur harus lebih besar dari Rp0.');
    }

    if (params.idempotencyKey) {
      const existing = this.db
        .prepare('SELECT data_json FROM kas_dapur_transactions WHERE idempotency_key = ?')
        .get(params.idempotencyKey) as { data_json: string } | undefined;
      if (existing) {
        return JSON.parse(existing.data_json) as KasDapurTransaction;
      }
    }

    const now = Date.now();
    const txnDate = params.transactionDate || formatDateYmd(now);
    const monthKey = txnDate.slice(0, 7);
    this.assertMonthNotLockedForKasDapur(txnDate);

    const settings = this.getKasDapurSettings();
    const catRow = this.db.prepare('SELECT data_json FROM kas_dapur_categories WHERE id = ?').get(params.categoryId) as
      | { data_json: string }
      | undefined;
    const categoryName = catRow ? (JSON.parse(catRow.data_json) as KasDapurCategory).name : 'Lainnya';

    const balanceBefore = this.getCurrentKasDapurBalance();

    if (params.direction === 'DEBIT' && !params.skipLimitCheck) {
      if (!settings.allowNegativeBalance && balanceBefore < amount) {
        throw new HrisKasError(
          409,
          'INSUFFICIENT_KAS_DAPUR_BALANCE',
          `Saldo Kas Dapur tidak mencukupi (Saldo saat ini Rp${balanceBefore.toLocaleString('id-ID')}, butuh Rp${amount.toLocaleString('id-ID')}).`,
        );
      }

      if (settings.maxExpensePerTransactionRp > 0 && amount > settings.maxExpensePerTransactionRp) {
        throw new HrisKasError(
          400,
          'EXCEEDS_TXN_LIMIT',
          `Nominal pengeluaran melebihi batas per transaksi (maks Rp${settings.maxExpensePerTransactionRp.toLocaleString('id-ID')}).`,
        );
      }

      if (settings.maxDailyExpenseRp > 0) {
        const daySumRow = this.db
          .prepare(
            "SELECT COALESCE(SUM(amount_rp), 0) AS s FROM kas_dapur_transactions WHERE direction = 'DEBIT' AND status = 'POSTED' AND transaction_type != 'REVERSAL_ADJUSTMENT' AND transaction_date = ?"
          )
          .get(txnDate) as { s: number };
        const projectedDay = Number(daySumRow.s || 0) + amount;
        if (projectedDay > settings.maxDailyExpenseRp) {
          throw new HrisKasError(
            400,
            'EXCEEDS_DAILY_LIMIT',
            `Total pengeluaran harian (${txnDate}) akan mencapai Rp${projectedDay.toLocaleString('id-ID')}, melewati batas Rp${settings.maxDailyExpenseRp.toLocaleString('id-ID')}.`,
          );
        }
      }

      if (settings.maxMonthlyExpenseRp > 0) {
        const monthSumRow = this.db
          .prepare(
            "SELECT COALESCE(SUM(amount_rp), 0) AS s FROM kas_dapur_transactions WHERE direction = 'DEBIT' AND status = 'POSTED' AND transaction_type != 'REVERSAL_ADJUSTMENT' AND transaction_date LIKE ?"
          )
          .get(`${monthKey}%`) as { s: number };
        const projectedMonth = Number(monthSumRow.s || 0) + amount;
        if (projectedMonth > settings.maxMonthlyExpenseRp) {
          throw new HrisKasError(
            400,
            'EXCEEDS_MONTHLY_LIMIT',
            `Total pengeluaran bulan ${monthKey} akan mencapai Rp${projectedMonth.toLocaleString('id-ID')}, melewati batas Rp${settings.maxMonthlyExpenseRp.toLocaleString('id-ID')}.`,
          );
        }
      }

      if (settings.requirePhotoAboveRp > 0 && amount > settings.requirePhotoAboveRp && !params.attachmentDataUrl && params.sourceModule !== 'EXPENSE_REQUEST') {
        throw new HrisKasError(
          400,
          'RECEIPT_PHOTO_REQUIRED',
          `Pengeluaran di atas Rp${settings.requirePhotoAboveRp.toLocaleString('id-ID')} wajib melampirkan foto struk/nota.`,
        );
      }
    }

    const balanceAfter = params.direction === 'CREDIT' ? balanceBefore + amount : balanceBefore - amount;
    const seqCount = (this.db.prepare('SELECT COUNT(*) AS c FROM kas_dapur_transactions').get() as { c: number }).c + 1;
    const compactDate = txnDate.replace(/-/g, '');
    const txnCode = `KD-${compactDate}-${String(seqCount).padStart(4, '0')}`;
    const txnId = generateId('kdtxn');

    const attachmentIds: string[] = [];
    if (params.attachmentDataUrl) {
      const attId = generateId('kdatt');
      const att: KasDapurAttachment = {
        id: attId,
        transactionId: txnId,
        expenseRequestId: params.linkedExpenseRequestId || null,
        fileName: params.attachmentFileName || `${txnCode}_bukti.jpg`,
        mimeType: 'image/jpeg',
        fileSize: params.attachmentDataUrl.length,
        dataUrl: params.attachmentDataUrl,
        uploadedById: actor.id,
        uploadedByName: actor.displayName,
        createdAt: now,
      };
      this.db
        .prepare('INSERT INTO kas_dapur_attachments (id, transaction_id, expense_request_id, created_at, data_json) VALUES (?, ?, ?, ?, ?)')
        .run(att.id, att.transactionId ?? txnId, att.expenseRequestId ?? null, now, JSON.stringify(att));
      attachmentIds.push(attId);
    }

    const txn: KasDapurTransaction = {
      id: txnId,
      transactionCode: txnCode,
      transactionDate: txnDate,
      transactionTime: now,
      direction: params.direction,
      transactionType: params.transactionType,
      categoryId: params.categoryId,
      categoryName,
      amountRp: amount,
      balanceBeforeRp: balanceBefore,
      balanceAfterRp: balanceAfter,
      description: params.description.trim(),
      notes: params.notes?.trim() || null,
      sourceModule: params.sourceModule,
      linkedPenaltyPaymentId: params.linkedPenaltyPaymentId || null,
      linkedPenaltyId: params.linkedPenaltyId || null,
      linkedAttendanceId: params.linkedAttendanceId || null,
      linkedExpenseRequestId: params.linkedExpenseRequestId || null,
      reversedTransactionId: params.reversedTransactionId || null,
      reversalReason: params.reversalReason || null,
      attachmentIds,
      status: 'POSTED',
      idempotencyKey: params.idempotencyKey || null,
      createdById: actor.id,
      createdByName: actor.displayName,
      createdByRole: actor.role,
      approvedById: actor.id,
      approvedByName: actor.displayName,
      isPeriodLocked: false,
      createdAt: now,
    };

    this.db
      .prepare(
        `INSERT INTO kas_dapur_transactions (
          id, transaction_code, transaction_date, transaction_time, direction, transaction_type,
          category_id, amount_rp, balance_before_rp, balance_after_rp, linked_penalty_payment_id,
          reversed_transaction_id, status, is_period_locked, idempotency_key, created_at, data_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', 0, ?, ?, ?)`
      )
      .run(
        txn.id,
        txn.transactionCode,
        txn.transactionDate,
        txn.transactionTime,
        txn.direction,
        txn.transactionType,
        txn.categoryId,
        txn.amountRp,
        txn.balanceBeforeRp,
        txn.balanceAfterRp,
        txn.linkedPenaltyPaymentId || null,
        txn.reversedTransactionId || null,
        txn.idempotencyKey || null,
        now,
        JSON.stringify(txn),
      );

    if (txn.direction === 'DEBIT' && balanceAfter <= settings.lowBalanceThresholdRp) {
      this.cb.notifyManagers({
        workOrderId: txn.id,
        shoeCode: `Saldo Rp${balanceAfter.toLocaleString('id-ID')}`,
        type: 'KAS_DAPUR_LOW_BALANCE',
        title: 'Saldo Kas Dapur Menipis',
        message: `Setelah pengeluaran ${txn.description}, saldo Kas Dapur tersisa Rp${balanceAfter.toLocaleString('id-ID')}.`,
        keyPrefix: `kd_low_${txnDate}`,
        deepLinkScreen: 'kas_dapur',
      });
    }

    return txn;
  }

  recordKasDapurIncome(
    actor: WorkshopMember,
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
  ): KasDapurTransaction {
    const settings = this.getKasDapurSettings();
    const isOwner = actor.role === 'OWNER';
    const isAdminAllowed = actor.role === 'ADMIN' && settings.adminCanRecordDeposit;
    if (!isOwner && !isAdminAllowed) {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner (atau Admin yang diizinkan) yang dapat mencatat setoran modal Kas Dapur.');
    }

    const catId =
      input.categoryId ||
      (input.transactionType === 'OWNER_CASH_DEPOSIT' ? 'kdc_owner_deposit' : 'kdc_other_income');

    const txn = this.postKasDapurLedgerTransaction(actor, {
      direction: 'CREDIT',
      transactionType: input.transactionType,
      categoryId: catId,
      amountRp: input.amountRp,
      transactionDate: input.transactionDate,
      description: input.description,
      notes: input.notes,
      sourceModule: input.transactionType === 'OPENING_BALANCE_ADJUSTMENT' ? 'OPENING_BALANCE' : 'OWNER_DEPOSIT',
      attachmentDataUrl: input.attachmentDataUrl,
      attachmentFileName: input.attachmentFileName,
      idempotencyKey: input.idempotencyKey,
    });

    this.cb.insertAuditLog(actor, 'KAS_DAPUR_CREDIT', 'KasDapurTransaction', txn.id, `${actor.displayName} mencatat pemasukan Kas Dapur ${txn.transactionCode} (+Rp${txn.amountRp.toLocaleString('id-ID')}).`);
    return txn;
  }

  recordKasDapurExpense(
    actor: WorkshopMember,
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
  ): KasDapurTransaction {
    const settings = this.getKasDapurSettings();
    const isOwner = actor.role === 'OWNER';
    const isAdminAllowed = actor.role === 'ADMIN' && settings.adminCanRecordExpense;
    if (!isOwner && !isAdminAllowed) {
      throw new HrisKasError(403, 'FORBIDDEN', 'Role Anda tidak diizinkan mencatat pengeluaran langsung. Gunakan fitur Pengajuan Pengeluaran.');
    }

    const txn = this.postKasDapurLedgerTransaction(actor, {
      direction: 'DEBIT',
      transactionType: 'KAS_DAPUR_EXPENSE',
      categoryId: input.categoryId,
      amountRp: input.amountRp,
      transactionDate: input.transactionDate,
      description: input.description,
      notes: input.notes,
      sourceModule: 'DIRECT_EXPENSE',
      attachmentDataUrl: input.attachmentDataUrl,
      attachmentFileName: input.attachmentFileName,
      idempotencyKey: input.idempotencyKey,
    });

    this.cb.insertAuditLog(actor, 'KAS_DAPUR_DEBIT', 'KasDapurTransaction', txn.id, `${actor.displayName} mencatat pengeluaran Kas Dapur ${txn.transactionCode} (-Rp${txn.amountRp.toLocaleString('id-ID')}).`);
    return txn;
  }

  submitKasDapurExpenseRequest(
    actor: WorkshopMember,
    input: {
      categoryId: string;
      amountRp: number;
      title: string;
      description: string;
      urgency?: 'NORMAL' | 'URGENT';
      attachmentUrl?: string | null;
      attachmentName?: string | null;
    },
  ): KasDapurExpenseRequest {
    const settings = this.getKasDapurSettings();
    if (actor.role === 'TECHNICIAN' && !settings.technicianCanSubmitRequest) {
      throw new HrisKasError(403, 'FORBIDDEN', 'Fitur pengajuan pengeluaran oleh teknisi sedang dinonaktifkan.');
    }
    const amount = Math.round(Number(input.amountRp));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new HrisKasError(400, 'INVALID_AMOUNT', 'Nominal pengajuan harus lebih dari Rp0.');
    }

    const now = Date.now();
    const todayStr = formatDateYmd(now);
    const catRow = this.db.prepare('SELECT data_json FROM kas_dapur_categories WHERE id = ?').get(input.categoryId) as
      | { data_json: string }
      | undefined;
    const categoryName = catRow ? (JSON.parse(catRow.data_json) as KasDapurCategory).name : 'Kebutuhan Dapur';
    const seq = (this.db.prepare('SELECT COUNT(*) AS c FROM kas_dapur_expense_requests').get() as { c: number }).c + 1;
    const reqCode = `REQ-KD-${todayStr.replace(/-/g, '')}-${String(seq).padStart(3, '0')}`;

    const reqObj: KasDapurExpenseRequest = {
      id: generateId('kdreq'),
      requestCode: reqCode,
      requestDate: todayStr,
      categoryId: input.categoryId,
      categoryName,
      amountRp: amount,
      title: input.title.trim(),
      description: input.description.trim(),
      urgency: input.urgency === 'URGENT' ? 'URGENT' : 'NORMAL',
      attachmentUrl: input.attachmentUrl || null,
      attachmentName: input.attachmentName || null,
      requestedById: actor.id,
      requestedByName: actor.displayName,
      requestedByRole: actor.role,
      status: 'PENDING',
      createdAt: now,
      updatedAt: now,
    };

    this.db
      .prepare('INSERT INTO kas_dapur_expense_requests (id, request_code, request_date, requested_by_id, status, created_at, data_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(reqObj.id, reqObj.requestCode, reqObj.requestDate, reqObj.requestedById, 'PENDING', now, JSON.stringify(reqObj));

    this.cb.notifyManagers({
      workOrderId: reqObj.id,
      shoeCode: `${reqObj.requestCode} · Rp${amount.toLocaleString('id-ID')}`,
      type: 'KAS_DAPUR_REQUEST',
      title: 'Pengajuan Belanja Kas Dapur Baru',
      message: `${actor.displayName} mengajukan ${reqObj.title} sebesar Rp${amount.toLocaleString('id-ID')}. Saldo belum berkurang sampai disetujui.`,
      keyPrefix: `kdreq_${reqObj.id}`,
      deepLinkScreen: 'kas_dapur',
    });

    this.cb.insertAuditLog(actor, 'SUBMIT_KAS_DAPUR_REQUEST', 'KasDapurExpenseRequest', reqObj.id, `${actor.displayName} mengajukan pengeluaran ${reqObj.requestCode} Rp${amount.toLocaleString('id-ID')}.`);
    return reqObj;
  }

  reviewKasDapurExpenseRequest(
    actor: WorkshopMember,
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNotes?: string,
  ): { request: KasDapurExpenseRequest; transaction: KasDapurTransaction | null } {
    const settings = this.getKasDapurSettings();
    const isOwner = actor.role === 'OWNER';
    const isAdminAllowed = actor.role === 'ADMIN' && settings.adminCanApproveRequests;
    if (!isOwner && !isAdminAllowed) {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang berwenang menyetujui pengajuan Kas Dapur.');
    }

    const row = this.db.prepare('SELECT data_json FROM kas_dapur_expense_requests WHERE id = ?').get(requestId) as
      | { data_json: string }
      | undefined;
    if (!row) throw new HrisKasError(404, 'REQUEST_NOT_FOUND', 'Pengajuan pengeluaran tidak ditemukan.');
    const reqObj = JSON.parse(row.data_json) as KasDapurExpenseRequest;
    if (reqObj.status !== 'PENDING') {
      throw new HrisKasError(409, 'ALREADY_REVIEWED', `Pengajuan ${reqObj.requestCode} sudah berstatus ${reqObj.status}.`);
    }

    const now = Date.now();
    let postedTxn: KasDapurTransaction | null = null;
    if (decision === 'APPROVED') {
      postedTxn = this.postKasDapurLedgerTransaction(actor, {
        direction: 'DEBIT',
        transactionType: 'KAS_DAPUR_EXPENSE',
        categoryId: reqObj.categoryId,
        amountRp: reqObj.amountRp,
        transactionDate: formatDateYmd(now),
        description: `${reqObj.title} (Pengajuan ${reqObj.requestedByName})`,
        notes: reviewNotes?.trim() || reqObj.description,
        sourceModule: 'EXPENSE_REQUEST',
        linkedExpenseRequestId: reqObj.id,
        attachmentDataUrl: reqObj.attachmentUrl || null,
        attachmentFileName: reqObj.attachmentName || null,
        idempotencyKey: `kd_req_approve_${reqObj.id}`,
      });
    }

    const updatedReq: KasDapurExpenseRequest = {
      ...reqObj,
      status: decision === 'APPROVED' ? 'APPROVED_AND_POSTED' : 'REJECTED',
      reviewedById: actor.id,
      reviewedByName: actor.displayName,
      reviewedAt: now,
      reviewNotes: reviewNotes?.trim() || null,
      postedTransactionId: postedTxn?.id || null,
      updatedAt: now,
    };

    this.db
      .prepare('UPDATE kas_dapur_expense_requests SET status = ?, data_json = ? WHERE id = ?')
      .run(updatedReq.status, JSON.stringify(updatedReq), updatedReq.id);

    this.cb.notifyUser({
      userId: reqObj.requestedById,
      workOrderId: reqObj.id,
      shoeCode: reqObj.requestCode,
      type: decision === 'APPROVED' ? 'KAS_DAPUR_APPROVED' : 'KAS_DAPUR_REQUEST',
      title: decision === 'APPROVED' ? 'Pengajuan Kas Dapur Disetujui' : 'Pengajuan Kas Dapur Ditolak',
      message: `Pengajuan ${reqObj.title} (Rp${reqObj.amountRp.toLocaleString('id-ID')}) telah ${decision === 'APPROVED' ? 'disetujui & diposting ke buku kas' : 'ditolak'}.`,
      idempotencyKey: `kd_req_dec_${reqObj.id}_${decision}`,
      deepLinkScreen: 'kas_dapur',
    });

    this.cb.insertAuditLog(actor, 'REVIEW_KAS_DAPUR_REQUEST', 'KasDapurExpenseRequest', updatedReq.id, `${actor.displayName} ${decision} pengajuan ${reqObj.requestCode}.`);
    return { request: updatedReq, transaction: postedTxn };
  }

  reverseKasDapurTransaction(actor: WorkshopMember, transactionId: string, reason: string): KasDapurTransaction {
    if (actor.role !== 'OWNER') {
      throw new HrisKasError(403, 'OWNER_ONLY', 'Hanya Owner yang berwenang melakukan koreksi / reversal transaksi Kas Dapur.');
    }
    if (!reason.trim()) {
      throw new HrisKasError(400, 'REASON_REQUIRED', 'Alasan reversal wajib diisi.');
    }
    const row = this.db.prepare('SELECT data_json FROM kas_dapur_transactions WHERE id = ?').get(transactionId) as
      | { data_json: string }
      | undefined;
    if (!row) throw new HrisKasError(404, 'TXN_NOT_FOUND', 'Transaksi Kas Dapur tidak ditemukan.');
    const orig = JSON.parse(row.data_json) as KasDapurTransaction;
    if (orig.status === 'REVERSED') {
      throw new HrisKasError(409, 'ALREADY_REVERSED', `Transaksi ${orig.transactionCode} sudah pernah di-reverse.`);
    }
    if (orig.isPeriodLocked) {
      throw new HrisKasError(409, 'KAS_DAPUR_PERIOD_LOCKED', 'Transaksi pada periode terkunci tidak bisa di-reverse.');
    }

    const now = Date.now();
    const counterDirection: KasDapurDirection = orig.direction === 'CREDIT' ? 'DEBIT' : 'CREDIT';
    const revTxn = this.postKasDapurLedgerTransaction(actor, {
      direction: counterDirection,
      transactionType: 'REVERSAL_ADJUSTMENT',
      categoryId: orig.categoryId,
      amountRp: orig.amountRp,
      transactionDate: formatDateYmd(now),
      description: `Reversal ${orig.transactionCode}: ${orig.description}`,
      notes: `Alasan reversal: ${reason.trim()}`,
      sourceModule: 'REVERSAL',
      reversedTransactionId: orig.id,
      reversalReason: reason.trim(),
      idempotencyKey: `kd_rev_${orig.id}`,
      skipLimitCheck: true,
    });

    const updatedOrig: KasDapurTransaction = {
      ...orig,
      status: 'REVERSED',
      reversalReason: reason.trim(),
    };
    this.db
      .prepare("UPDATE kas_dapur_transactions SET status = 'REVERSED', data_json = ? WHERE id = ?")
      .run(JSON.stringify(updatedOrig), orig.id);

    this.cb.insertAuditLog(
      actor,
      'REVERSE_KAS_DAPUR_TRANSACTION',
      'KasDapurTransaction',
      orig.id,
      `Owner melakukan reversal ${orig.transactionCode} -> jurnal balik ${revTxn.transactionCode}. Alasan: ${reason.trim()}`,
    );

    return revTxn;
  }

  reconcileKasDapurMonth(
    actor: WorkshopMember,
    input: {
      monthKey: string;
      physicalCashCountedRp: number;
      varianceNotes?: string;
      lockPeriod: boolean;
    },
  ): KasDapurReconciliation {
    if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new HrisKasError(403, 'FORBIDDEN', 'Hanya Owner atau Admin yang dapat melakukan rekonsiliasi fisik kas.');
    }
    if (input.lockPeriod && actor.role !== 'OWNER') {
      throw new HrisKasError(403, 'OWNER_ONLY', 'Hanya Owner yang dapat mengunci periode Kas Dapur.');
    }

    const txns = this.getAll<KasDapurTransaction>('SELECT data_json FROM kas_dapur_transactions ORDER BY transaction_time ASC');
    const base = buildKasDapurReconciliationSnapshot({ monthKey: input.monthKey, transactions: txns });
    const counted = Math.round(Number(input.physicalCashCountedRp));
    const variance = counted - base.systemClosingBalanceRp;
    if (variance !== 0 && !(input.varianceNotes || '').trim()) {
      throw new HrisKasError(
        400,
        'VARIANCE_NOTE_REQUIRED',
        `Terdapat selisih kas sebesar Rp${variance.toLocaleString('id-ID')}. Wajib mengisi catatan selisih.`,
      );
    }

    const now = Date.now();
    const saved: KasDapurReconciliation = {
      ...base,
      physicalCashCountedRp: counted,
      varianceRp: variance,
      varianceNotes: input.varianceNotes?.trim() || null,
      status: input.lockPeriod ? 'LOCKED' : 'OPEN',
      reconciledById: actor.id,
      reconciledByName: actor.displayName,
      reconciledAt: now,
      updatedAt: now,
    };

    this.db
      .prepare('INSERT OR REPLACE INTO kas_dapur_reconciliations (id, month_key, status, updated_at, data_json) VALUES (?, ?, ?, ?, ?)')
      .run(saved.id, saved.monthKey, saved.status, now, JSON.stringify(saved));

    if (input.lockPeriod) {
      const monthTxns = this.getAll<KasDapurTransaction>(
        'SELECT data_json FROM kas_dapur_transactions WHERE transaction_date LIKE ?',
        `${input.monthKey}%`,
      );
      for (const t of monthTxns) {
        if (!t.isPeriodLocked) {
          const lockedTxn = { ...t, isPeriodLocked: true };
          this.db
            .prepare('UPDATE kas_dapur_transactions SET is_period_locked = 1, data_json = ? WHERE id = ?')
            .run(JSON.stringify(lockedTxn), t.id);
        }
      }
    }

    this.cb.insertAuditLog(
      actor,
      input.lockPeriod ? 'LOCK_KAS_DAPUR_PERIOD' : 'RECONCILE_KAS_DAPUR',
      'KasDapurReconciliation',
      saved.monthKey,
      `Rekonsiliasi Kas Dapur ${saved.monthKey}: Sistem Rp${saved.systemClosingBalanceRp.toLocaleString('id-ID')}, Fisik Rp${counted.toLocaleString('id-ID')}, Selisih Rp${variance.toLocaleString('id-ID')}.`,
    );

    return saved;
  }

  // RBAC-safe query helper for standalone API endpoints
  getOverviewForActor(actor: WorkshopMember, monthKey?: string) {
    const slice = this.readSnapshotSlice();
    const isManager = actor.role === 'OWNER' || actor.role === 'ADMIN';
    const targetMonth = monthKey || formatMonthKey(Date.now());
    const kasAnalytics = computeKasDapurLedgerState({
      transactions: slice.kasDapurTransactions,
      expenseRequests: slice.kasDapurExpenseRequests,
      categories: slice.kasDapurCategories,
      settings: slice.kasDapurSettings,
      monthKey: targetMonth,
    });

    if (isManager) {
      return {
        slice,
        kasAnalytics,
      };
    }

    // Technician RBAC scoping: only see own attendance/gps/leaves/corrections/penalties and permitted Kas Dapur view
    const canSeeKas = slice.kasDapurSettings.technicianCanViewSummary;
    return {
      slice: {
        ...slice,
        attendanceRecords: slice.attendanceRecords.filter((r) => r.memberId === actor.id),
        attendanceLocationLogs: slice.attendanceLocationLogs.filter((l) => l.memberId === actor.id),
        attendanceLeaves: slice.attendanceLeaves.filter((l) => l.memberId === actor.id),
        attendanceCorrections: slice.attendanceCorrections.filter((c) => c.memberId === actor.id),
        attendancePenalties: slice.attendancePenalties.filter((p) => p.memberId === actor.id),
        attendancePenaltyPayments: slice.attendancePenaltyPayments.filter((pp) => pp.memberId === actor.id),
        kasDapurTransactions: canSeeKas ? slice.kasDapurTransactions : [],
        kasDapurExpenseRequests: slice.kasDapurExpenseRequests.filter((r) => r.requestedById === actor.id),
      },
      kasAnalytics: canSeeKas ? kasAnalytics : null,
    };
  }
}

export function scrubHrisAndKasForMemberRole(
  slice: HrisKasSnapshotSlice,
  role: AppRole,
  memberId: string,
): HrisKasSnapshotSlice {
  if (role === 'OWNER' || role === 'ADMIN') return slice;
  return {
    ...slice,
    attendanceRecords: slice.attendanceRecords.filter((r) => r.memberId === memberId),
    attendanceLocationLogs: slice.attendanceLocationLogs.filter((l) => l.memberId === memberId),
    attendanceLeaves: slice.attendanceLeaves.filter((l) => l.memberId === memberId),
    attendanceCorrections: slice.attendanceCorrections.filter((c) => c.memberId === memberId),
    attendancePenalties: slice.attendancePenalties.filter((p) => p.memberId === memberId),
    attendancePenaltyPayments: slice.attendancePenaltyPayments.filter((pp) => pp.memberId === memberId),
    kasDapurTransactions: slice.kasDapurSettings.technicianCanViewSummary ? slice.kasDapurTransactions : [],
    kasDapurExpenseRequests: slice.kasDapurExpenseRequests.filter((r) => r.requestedById === memberId),
  };
}
