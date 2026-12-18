import assert from 'node:assert/strict';
import test from 'node:test';
import { ProductionQueueEngine } from '../server/queueEngine.ts';
import {
  buildHrisAnalytics,
  calculateLateAndPenalty,
  canLockAttendanceMonth,
  createDefaultAttendanceSettings,
  evaluateGpsVerification,
  formatDateYmd,
  formatMonthKey,
  haversineDistanceMeters,
  resolveCalendarDayColor,
} from '../src/domain/hrisAttendanceEngine.ts';
import { computeKasDapurLedgerState } from '../src/domain/kasDapurEngine.ts';
import { buildPdfDocumentBytes } from '../src/utils/reportExport.ts';

const SAMPLE_RECEIPT =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('Scenario 1-3: Check-in GPS valid, anti-manipulation GPS checks (OUT_OF_RADIUS, MOCK, LOW_ACCURACY, GPS_OFF, speed jump)', () => {
  const settings = createDefaultAttendanceSettings();

  // 1. Valid coordinates right at office
  const distZero = haversineDistanceMeters(
    settings.officeLatitude,
    settings.officeLongitude,
    settings.officeLatitude,
    settings.officeLongitude,
  );
  assert.equal(distZero, 0);

  const validEval = evaluateGpsVerification({
    latitude: settings.officeLatitude,
    longitude: settings.officeLongitude,
    accuracyMeters: 15,
    capturedAtMs: Date.now(),
    settings,
  });
  assert.equal(validEval.gpsStatus, 'VALID');
  assert.equal(validEval.requiresReview, false);

  // 2. Out of radius (~1.1 km away)
  const outEval = evaluateGpsVerification({
    latitude: settings.officeLatitude + 0.01,
    longitude: settings.officeLongitude,
    accuracyMeters: 15,
    capturedAtMs: Date.now(),
    settings,
  });
  assert.equal(outEval.gpsStatus, 'OUT_OF_RADIUS');
  assert.equal(outEval.requiresReview, true);

  // 3. Mock location
  const mockEval = evaluateGpsVerification({
    latitude: settings.officeLatitude,
    longitude: settings.officeLongitude,
    accuracyMeters: 5,
    isMockFlag: true,
    capturedAtMs: Date.now(),
    settings,
  });
  assert.equal(mockEval.gpsStatus, 'MOCK_LOCATION');
  assert.equal(mockEval.suspicionLevel, 'HIGH');

  // 4. GPS OFF / missing coords
  const offEval = evaluateGpsVerification({
    latitude: null,
    longitude: null,
    accuracyMeters: null,
    capturedAtMs: Date.now(),
    settings,
  });
  assert.equal(offEval.gpsStatus, 'GPS_OFF');

  // 5. Low accuracy
  const lowAccEval = evaluateGpsVerification({
    latitude: settings.officeLatitude,
    longitude: settings.officeLongitude,
    accuracyMeters: settings.maxGpsAccuracyMeters + 100,
    capturedAtMs: Date.now(),
    settings,
  });
  assert.equal(lowAccEval.gpsStatus, 'LOW_ACCURACY');

  // 6. Impossible speed jump (> 180 km/h in 2 minutes)
  const t0 = Date.now() - 120_000;
  const jumpEval = evaluateGpsVerification({
    latitude: settings.officeLatitude,
    longitude: settings.officeLongitude,
    accuracyMeters: 10,
    capturedAtMs: Date.now(),
    settings,
    previousLog: {
      id: 'log_prev',
      attendanceId: 'att_prev',
      memberId: 'acc_tek_01',
      memberName: 'Teknisi 1',
      eventType: 'CHECK_IN',
      latitude: settings.officeLatitude + 0.12, // ~13km
      longitude: settings.officeLongitude,
      accuracyMeters: 10,
      distanceFromOfficeMeters: 13000,
      gpsStatus: 'OUT_OF_RADIUS',
      suspicionLevel: 'HIGH',
      suspicionReasons: [],
      isMockFlag: false,
      capturedAt: t0,
    },
  });
  assert.equal(jumpEval.gpsStatus, 'NEEDS_REVIEW');
  assert.equal(jumpEval.suspicionLevel, 'HIGH');
});

test('Scenario 4-6: Late calculation schemes (TIERED, PER_MINUTE, FLAT, daily/monthly caps) & 7-color calendar mapping', () => {
  const settings = createDefaultAttendanceSettings();
  const baseDate = new Date(2026, 11, 17, 9, 30, 0); // 09:30 -> 20 min after 09:00 + 10m grace

  const tiered = calculateLateAndPenalty({
    checkInEpochMs: baseDate.getTime(),
    scheduledStartTime: '09:00',
    graceMinutes: 10,
    settings,
    priorLateCountThisMonth: 0,
    existingPenaltyTotalThisMonthRp: 0,
  });
  assert.equal(tiered.isLate, true);
  assert.equal(tiered.lateMinutes, 20);
  assert.equal(tiered.calculatedAmountRp, 15000); // tier 16-30m

  const perMinSettings = { ...settings, penaltySchemeType: 'PER_MINUTE' as const, latePenaltyPerMinuteRp: 2000, maxDailyLatePenaltyRp: 30000 };
  const perMinCapped = calculateLateAndPenalty({
    checkInEpochMs: baseDate.getTime(),
    scheduledStartTime: '09:00',
    graceMinutes: 10,
    settings: perMinSettings,
    priorLateCountThisMonth: 0,
    existingPenaltyTotalThisMonthRp: 0,
  });
  assert.equal(perMinCapped.calculatedAmountRp, 30000); // 20*2000=40000 capped to 30000

  assert.equal(resolveCalendarDayColor('PRESENT'), 'GREEN');
  assert.equal(resolveCalendarDayColor('LATE'), 'YELLOW');
  assert.equal(resolveCalendarDayColor('ABSENT_WITHOUT_NOTICE'), 'RED');
  assert.equal(resolveCalendarDayColor('LEAVE_PERMIT'), 'BLUE');
  assert.equal(resolveCalendarDayColor('SICK'), 'PURPLE');
  assert.equal(resolveCalendarDayColor('WEEKLY_OFF'), 'GRAY');
  assert.equal(resolveCalendarDayColor('POTENTIAL_ABSENT'), 'ORANGE');
});

test('Scenario 7-11: Check-in, optional check-out (missing check-out != ALPA), Leave auto-sync, Dispute blocks lock, Penalty->Kas Dapur & ZERO payroll auto-deduction', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const snap0 = engine.getFullSnapshot();
    const settings = snap0.attendanceSettings!;
    const initialEarningsLen = snap0.earnings.length;
    const initialPayrollsLen = snap0.payrolls.length;

    // Staff check-in inside radius
    const checkInRes = engine.hrisCheckIn('acc_tek_01', {
      latitude: settings.officeLatitude,
      longitude: settings.officeLongitude,
      accuracyMeters: 10,
      isMockFlag: false,
      notes: 'Tiba di workshop',
    });
    assert.ok(checkInRes.record.id);
    assert.equal(checkInRes.record.checkInGpsStatus, 'VALID');
    assert.equal(checkInRes.record.checkOutTime, null);
    assert.equal(checkInRes.record.missingCheckOutFlag, false);

    // Optional check-out leaves no penalty and does NOT create ALPA
    const todayStr = formatDateYmd(Date.now());
    const monthKey = formatMonthKey(Date.now());
    const eodBeforeCheckout = engine.hrisScanEodAbsences('acc_owner', todayStr);
    // Checked-in staff must NOT be flagged POTENTIAL_ABSENT even without check-out!
    const snapAfterEod = engine.getFullSnapshot();
    const myRecAfterEod = snapAfterEod.attendanceRecords.find((r) => r.id === checkInRes.record.id)!;
    assert.notEqual(myRecAfterEod.attendanceStatus, 'POTENTIAL_ABSENT');
    assert.notEqual(myRecAfterEod.attendanceStatus, 'ABSENT_WITHOUT_NOTICE');
    assert.ok(eodBeforeCheckout.flaggedCount >= 0);

    // Perform optional check-out
    const outRes = engine.hrisCheckOut('acc_tek_01', {
      latitude: settings.officeLatitude,
      longitude: settings.officeLongitude,
      accuracyMeters: 12,
    });
    assert.ok(outRes.record.checkOutTime);
    assert.equal(outRes.record.missingCheckOutFlag, false);

    // Submit leave for another staff and approve -> auto syncs attendance calendar
    const tomorrow = new Date(Date.now() + 86400_000);
    const tomorrowStr = formatDateYmd(tomorrow.getTime());
    const leaveRes = engine.hrisSubmitLeave('acc_tek_02', {
      leaveType: 'SAKIT',
      startDate: tomorrowStr,
      endDate: tomorrowStr,
      reason: 'Demam tinggi',
    });
    engine.hrisReviewLeave('acc_admin', leaveRes.leave.id, 'APPROVED', 'Cepat sembuh');
    const snapLeave = engine.getFullSnapshot();
    const sickRecord = snapLeave.attendanceRecords.find(
      (r) => r.memberId === 'acc_tek_02' && r.attendanceDate === tomorrowStr,
    );
    assert.equal(sickRecord?.attendanceStatus, 'SICK');

    // Submit correction & create a late penalty to test dispute -> block month lock -> collect to Kas Dapur
    // Set explicit early start time on BOTH settings and member shift so test check-in is guaranteed late at any clock hour
    engine.hrisUpdateSettings('acc_owner', {
      defaultStartTime: '00:00',
      lateGraceMinutes: 0,
      penaltySchemeType: 'FLAT_PER_LATE',
      latePenaltyFlatRp: 25000,
      changeReason: 'Test late penalty rate',
    });
    const earlyShift = engine.hrisUpsertWorkSchedule('acc_owner', {
      name: 'Shift Uji Telat',
      startTime: '00:00',
      endTime: '23:59',
      graceMinutes: 0,
      workingDays: [0, 1, 2, 3, 4, 5, 6],
      isDefault: true,
    });
    engine.hrisAssignWorkSchedule('acc_owner', 'acc_tek_02', earlyShift.schedule.id, todayStr);
    const lateRes = engine.hrisCheckIn('acc_tek_02', {
      latitude: settings.officeLatitude,
      longitude: settings.officeLongitude,
      accuracyMeters: 10,
      notes: 'Telat karena ban bocor',
    });
    assert.ok(lateRes.penalty, 'Telat wajib membentuk catatan denda jika autoCreatePenaltyOnLate aktif');
    const penaltyId = lateRes.penalty!.id;

    // Staff disputes penalty
    engine.hrisDisputePenalty('acc_tek_02', penaltyId, 'Ban motor bocor di jalan');

    // Attempting to lock month MUST fail while DISPUTED penalty or POTENTIAL_ABSENT exists
    assert.throws(
      () => engine.hrisLockMonth('acc_owner', monthKey, 'Coba kunci paksa'),
      /tidak dapat dikunci|sengketa|potensi alpa|verifikasi|pending/i,
    );

    // Owner reviews dispute -> APPROVE 20000
    engine.hrisReviewPenalty('acc_owner', penaltyId, {
      decision: 'ADJUST',
      adjustedAmountRp: 20000,
      notes: 'Diskon toleransi Rp5rb',
    });

    // Collect penalty to Kas Dapur with idempotency
    const collectRes = engine.hrisCollectPenaltyToKasDapur('acc_owner', penaltyId, {
      paymentMethod: 'CASH_TO_KAS_DAPUR',
      notes: 'Setoran tunai denda',
      idempotencyKey: `idem_${penaltyId}`,
    });
    assert.equal(collectRes.penalty.status, 'COLLECTED');
    assert.equal(collectRes.kasTransaction.transactionType, 'ATTENDANCE_PENALTY_ALLOCATION');
    assert.equal(collectRes.kasTransaction.amountRp, 20000);

    // Duplicate collect attempt MUST be idempotent and NEVER double-credit Kas Dapur
    const dupCollectRes = engine.hrisCollectPenaltyToKasDapur('acc_owner', penaltyId, {
      paymentMethod: 'CASH_TO_KAS_DAPUR',
    });
    assert.equal(dupCollectRes.kasTransaction.id, collectRes.kasTransaction.id);
    assert.equal(dupCollectRes.payment.id, collectRes.payment.id);
    const kasPenaltyTxns = (engine.getFullSnapshot().kasDapurTransactions || []).filter(
      (t) => t.linkedPenaltyId === penaltyId,
    );
    assert.equal(kasPenaltyTxns.length, 1);

    // CRITICAL INVARIANT: Piece-rate payroll / technician earnings untouched
    const finalSnap = engine.getFullSnapshot();
    assert.equal(finalSnap.earnings.length, initialEarningsLen, 'Denda absensi tidak boleh membuat potongan di technician_earnings');
    assert.equal(finalSnap.payrolls.length, initialPayrollsLen, 'Denda absensi tidak boleh mengubah payrolls');
  } finally {
    engine.close();
  }
});

test('Scenario 12-17: Kas Dapur ledger formula, insufficient balance, photo limit, non-deducting pending requests, SQLite DELETE trigger block, Owner reversal, reconciliation & PDF export', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const todayStr = formatDateYmd(Date.now());
    const monthKey = formatMonthKey(Date.now());

    // 1. Insufficient balance blocks expense when allowNegativeBalance=false
    assert.throws(
      () =>
        engine.kasDapurRecordExpense('acc_owner', {
          categoryId: 'kdc_galon',
          amountRp: 25000,
          description: 'Beli galon saat saldo nol',
        }),
      /saldo|mencukupi/i,
    );

    // 2. Owner deposits Rp 300,000
    engine.kasDapurRecordIncome('acc_owner', {
      transactionType: 'OWNER_CASH_DEPOSIT',
      amountRp: 300_000,
      transactionDate: todayStr,
      description: 'Modal awal kas dapur Desember',
    });

    // 3. Expense above requirePhotoAboveRp (50,000) MUST require receipt photo
    assert.throws(
      () =>
        engine.kasDapurRecordExpense('acc_owner', {
          categoryId: 'kdc_makan',
          amountRp: 120_000,
          description: 'Makan tim tanpa struk',
        }),
      /foto|bukti|struk/i,
    );

    // 4. Technician submits expense request -> PENDING does NOT reduce balance
    const reqRes = engine.kasDapurSubmitExpenseRequest('acc_tek_01', {
      categoryId: 'kdc_kopi_snack',
      amountRp: 45_000,
      title: 'Kopi & Gula Bengkel',
      description: 'Stok kopi bengkel habis',
      urgency: 'NORMAL',
    });
    assert.equal(reqRes.request.status, 'PENDING');
    let overview = engine.getHrisKasOverview('acc_owner', monthKey);
    assert.equal(overview.kasAnalytics.currentBalanceRp, 300_000, 'Pengajuan PENDING tidak boleh mengurangi saldo');

    // 5. Approve request -> posts debit atomically (balance = 255,000)
    const approved = engine.kasDapurReviewExpenseRequest('acc_admin', reqRes.request.id, 'APPROVED', 'Silakan beli');
    assert.equal(approved.request.status, 'APPROVED_AND_POSTED');
    assert.ok(approved.transaction);
    overview = engine.getHrisKasOverview('acc_owner', monthKey);
    assert.equal(overview.kasAnalytics.currentBalanceRp, 255_000);

    // 6. Expense with receipt photo succeeds (100,000 -> balance 155,000)
    const expRes = engine.kasDapurRecordExpense('acc_owner', {
      categoryId: 'kdc_makan',
      amountRp: 100_000,
      transactionDate: todayStr,
      description: 'Makan siang lembur',
      attachmentDataUrl: SAMPLE_RECEIPT,
      attachmentFileName: 'nota-makan.png',
    });
    assert.equal(expRes.transaction.balanceAfterRp, 155_000);

    // 7. SQLite BEFORE DELETE trigger prevents deleting Kas Dapur ledger rows
    assert.throws(() => {
      // @ts-expect-error accessing internal db solely to verify SQLite trigger defense
      engine.db.prepare('DELETE FROM kas_dapur_transactions WHERE id = ?').run(expRes.transaction.id);
    }, /immutable|cannot delete|hapus/i);

    // 8. Only Owner can reverse; non-Owner blocked by RBAC
    assert.throws(
      () => engine.kasDapurReverseTransaction('acc_admin', expRes.transaction.id, 'Coba admin'),
      /owner/i,
    );
    const rev = engine.kasDapurReverseTransaction('acc_owner', expRes.transaction.id, 'Salah nominal');
    assert.equal(rev.reversal.transactionType, 'REVERSAL_ADJUSTMENT');
    assert.equal(rev.reversal.direction, 'CREDIT');
    assert.equal(rev.reversal.balanceAfterRp, 255_000);

    // 9. Reconciliation requires varianceNotes when physical != system, and period lock blocks later entries
    assert.throws(
      () =>
        engine.kasDapurReconcileMonth('acc_owner', {
          monthKey,
          physicalCashCountedRp: 250_000, // 5,000 short without note
          lockPeriod: false,
        }),
      /catatan|selisih/i,
    );

    const reconOk = engine.kasDapurReconcileMonth('acc_owner', {
      monthKey,
      physicalCashCountedRp: 255_000,
      varianceNotes: 'Sesuai dengan kas fisik laci dapur',
      lockPeriod: true,
    });
    assert.equal(reconOk.reconciliation.status, 'LOCKED');
    assert.equal(reconOk.reconciliation.varianceRp, 0);

    assert.throws(
      () =>
        engine.kasDapurRecordExpense('acc_owner', {
          categoryId: 'kdc_galon',
          amountRp: 20_000,
          transactionDate: todayStr,
          description: 'Belanja setelah bulan terkunci',
        }),
      /terkunci|dikunci|locked/i,
    );

    // 10. Domain analytics & PDF generator sanity checks
    const fullSnap = engine.getFullSnapshot();
    const hrisAnal = buildHrisAnalytics({
      monthKey,
      members: fullSnap.members,
      records: fullSnap.attendanceRecords || [],
      penalties: fullSnap.attendancePenalties || [],
      leaves: fullSnap.attendanceLeaves || [],
      corrections: fullSnap.attendanceCorrections || [],
      schedules: fullSnap.workSchedules || [],
      assignments: fullSnap.workScheduleAssignments || [],
      holidays: fullSnap.holidayCalendar || [],
      settings: fullSnap.attendanceSettings!,
    });
    assert.ok(hrisAnal.monthKey === monthKey);

    const kasAnal = computeKasDapurLedgerState({
      transactions: fullSnap.kasDapurTransactions || [],
      expenseRequests: fullSnap.kasDapurExpenseRequests || [],
      categories: fullSnap.kasDapurCategories || [],
      settings: fullSnap.kasDapurSettings!,
      monthKey,
    });
    assert.equal(kasAnal.currentBalanceRp, 255_000);

    const canLockResult = canLockAttendanceMonth({
      monthKey,
      records: fullSnap.attendanceRecords || [],
      penalties: fullSnap.attendancePenalties || [],
      corrections: fullSnap.attendanceCorrections || [],
      leaves: fullSnap.attendanceLeaves || [],
    });
    assert.equal(typeof canLockResult.allowed, 'boolean');

    const pdfBytes = buildPdfDocumentBytes({
      fileName: 'test.pdf',
      title: 'Laporan Uji Kas Dapur ReShoes',
      columns: [
        { header: 'Kode', key: 'code' },
        { header: 'Nominal', key: 'amountRp' },
      ],
      rows: [{ code: 'KD-001', amountRp: 255000 }],
    });
    const header = new TextDecoder().decode(pdfBytes.slice(0, 8));
    assert.equal(header, '%PDF-1.4');
  } finally {
    engine.close();
  }
});
