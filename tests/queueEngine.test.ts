import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { MAX_OPEN_QUEUE_PAIRS, ProductionQueueEngine, QueueEngineError } from '../server/queueEngine.ts';
import {
  hasMirrorDurableStaffOrData,
  readLocalSsotMirror,
  writeLocalSsotMirror,
} from '../server/ssotLiveStorage.ts';
import { pushSupabaseBackup } from '../server/supabaseBackup.ts';
import { DEFAULT_TECHNICIAN_LEVEL_RATES_RP } from '../src/data/masterData.ts';
import { splitBackupPayloadIntoHttpChunks } from '../src/services/firestoreSync.ts';
import {
  buildNextDriveStagingRecord,
  buildPushedDriveStagingRecord,
  type DurableVaultPayload,
  hasDurableMembersOrData,
  resolveDriveSyncDirection,
} from '../src/services/indexedDbVault.ts';
import {
  buildPartnerDocumentText,
  buildPickupReadyWhatsAppMessage,
  buildPlainTextReceipt,
  compareSnapshotFreshness,
  computeSnapshotFreshness,
  hasDurableSnapshotData,
  isCandidateSnapshotFresher,
  selectFreshestNonEmptyBackupCandidate,
} from '../src/utils/formatters.ts';
import {
  buildMonthlyShoeProductionPdfBytes,
  buildMonthlyShoeProductionReport,
} from '../src/utils/reportExport.ts';
import type { NewShoeInput, PersistedState, PosOrderBillingInput } from '../src/types/models.ts';

const SAMPLE_PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function makeBilling(amount = 120_000): PosOrderBillingInput {
  return {
    expressFeeRp: 0,
    deliveryFeeRp: 0,
    discountRp: 0,
    amountPaidRp: amount,
    paymentMethod: 'QRIS',
    orderSource: 'POS_COUNTER',
  };
}

function makeShoe(serviceCode: NewShoeInput['serviceCode'], brand = 'Adidas'): NewShoeInput {
  return {
    brand,
    model: 'Samba',
    color: 'Black',
    material: 'Leather',
    serviceCode,
    initialConditionNotes: 'Test condition',
    serviceCatalogCode: serviceCode === 'REGLUE' ? 'REGLUE_TOTAL' : `${serviceCode}_STD`,
    catalogDisplayName: serviceCode,
    financialCategory: serviceCode === 'DEEP_CLEAN' ? 'DEEP_CLEANING' : 'REPAIR_STRUCTURAL',
    posPriceRp: 120_000,
    directMaterialCostRp: 20_000,
    inventoryUsageQty: 0,
  };
}

function completeWithRequiredPhotos(
  engine: ProductionQueueEngine,
  actorId: string,
  assignmentId: string,
  workNotes = 'Pengerjaan selesai sesuai SOP.'
) {
  const snap = engine.getFullSnapshot();
  const asg = snap.assignments.find((a) => a.id === assignmentId);
  assert.ok(asg, 'Assignment harus ditemukan');
  if (asg.requirePhotoBefore) {
    engine.uploadWorkPhoto({
      actorId,
      assignmentId,
      photoType: 'BEFORE',
      imageDataUrl: SAMPLE_PHOTO,
      fileSizeBytes: 128,
    });
  }
  if (asg.requirePhotoProcess) {
    engine.uploadWorkPhoto({
      actorId,
      assignmentId,
      photoType: 'PROCESS',
      imageDataUrl: SAMPLE_PHOTO,
      fileSizeBytes: 128,
    });
  }
  if (asg.requirePhotoAfter) {
    engine.uploadWorkPhoto({
      actorId,
      assignmentId,
      photoType: 'AFTER',
      imageDataUrl: SAMPLE_PHOTO,
      fileSizeBytes: 128,
    });
  }
  return engine.completeStageTask({ actorId, assignmentId, workNotes });
}

test('TEST 1, 2, 3, 5: 5-pair open queue window, queue violation beyond 5th pair, progression to Bonding & next shoe unlock, and sequential stage lock', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    assert.equal(MAX_OPEN_QUEUE_PAIRS, 5);
    const baseTime = Date.UTC(2026, 5, 1, 8, 0, 0);
    const orders = Array.from({ length: 6 }, (_, idx) =>
      engine.createOrderWithShoes('acc_admin', {
        customerName: `Customer ${idx + 1}`,
        deadlineHours: 24,
        createdAtOverride: baseTime + idx * 10 * 60_000,
        shoes: [makeShoe('REGLUE', `Brand-${idx + 1}`)],
        billing: makeBilling(),
      })
    );

    const snap = engine.getFullSnapshot();
    const shoes = orders.map((o) => snap.shoes.find((s) => s.orderId === o.order.id)!);
    for (let i = 0; i < shoes.length - 1; i++) {
      assert.ok((shoes[i].globalQueueSeq ?? 0) < (shoes[i + 1].globalQueueSeq ?? 0));
    }

    const buffings = shoes.map((s) => snap.assignments.find((a) => a.shoeId === s.id && a.stageCode === 'BUFFING')!);
    const bonding1 = snap.assignments.find((a) => a.shoeId === shoes[0].id && a.stageCode === 'BONDING')!;

    // First 5 pairs are READY simultaneously; 6th pair waits behind the 5-pair limit
    for (let i = 0; i < 5; i++) {
      assert.equal(buffings[i].queueNumber, i + 1);
      assert.equal(buffings[i].status, 'READY', `Pasang #${i + 1} dalam batas 5 antrean wajib READY`);
    }
    assert.equal(buffings[5].queueNumber, 6);
    assert.equal(buffings[5].status, 'WAITING', 'Pasang ke-6 wajib WAITING karena batas terbuka 5 pasang terisi');
    assert.equal(bonding1.status, 'LOCKED', 'RS-001 Bonding wajib LOCKED sebelum Buffing selesai');

    // TEST 2: Teknisi mencoba mengambil pasang ke-6 ketika 5 pasang terbuka belum diklaim
    assert.throws(
      () => engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: buffings[5].id }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'FIFO_VIOLATION'
    );

    // TEST 5: Teknisi mencoba mengambil Bonding RS-001 sebelum Buffing selesai
    assert.throws(
      () => engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: bonding1.id }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'PREVIOUS_STAGE_INCOMPLETE'
    );

    // TEST 3: Claim Buffing #1 opens slot for 6th pair -> #6 becomes READY;
    // completing Buffing #1 + QC Approved unlocks Bonding #1 to READY
    engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: buffings[0].id });
    const afterClaimSnap = engine.getFullSnapshot();
    const buffing6AfterClaim = afterClaimSnap.assignments.find((a) => a.id === buffings[5].id)!;
    assert.equal(buffing6AfterClaim.status, 'READY', 'Pasang ke-6 Buffing terbuka READY setelah salah satu dari 5 antrean terbuka diambil');

    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: buffings[0].id });
    completeWithRequiredPhotos(engine, 'acc_tek_01', buffings[0].id, 'Buffing bersih merata.');
    const afterQcSnap = engine.qcDecision({
      actorId: 'acc_admin',
      assignmentId: buffings[0].id,
      approved: true,
      notes: 'QC Buffing OK',
    });

    const bonding1AfterQc = afterQcSnap.assignments.find((a) => a.id === bonding1.id)!;
    assert.equal(bonding1AfterQc.status, 'READY', 'Bonding RS-001 harus terbuka READY setelah Buffing disetujui QC');
  } finally {
    engine.close();
  }
});

test('TEST 4 & TEST 8: Concurrent double-claim rejects second technician, idempotency key deduplicates, and WebSocket broadcasts sync', async () => {
  const engine = new ProductionQueueEngine(':memory:');
  const app = express();
  app.use(express.json());
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const wsClients = new Set<WebSocket>();

  httpServer.on('upgrade', (req, socket, head) => {
    if (req.url?.startsWith('/ws')) {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    } else {
      socket.destroy();
    }
  });
  wss.on('connection', (ws) => {
    wsClients.add(ws);
    ws.on('close', () => wsClients.delete(ws));
  });

  app.post('/api/queue/claim', (req, res) => {
    try {
      const actorId = req.header('x-actor-id') ?? '';
      const result = engine.claimStageTask({
        actorId,
        assignmentId: req.body.assignmentId,
        idempotencyKey: req.body.idempotencyKey,
      });
      const msg = JSON.stringify({ type: 'state:sync', event: 'queue:claimed', snapshot: result.snapshot });
      for (const c of wsClients) {
        if (c.readyState === WebSocket.OPEN) c.send(msg);
      }
      res.json(result);
    } catch (err) {
      if (err instanceof QueueEngineError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'internal error' });
    }
  });

  app.post('/api/queue/supervisor/override', (req, res) => {
    try {
      const actorId = req.header('x-actor-id') ?? '';
      const snapshot = engine.supervisorOverrideQueue({
        actorId,
        assignmentId: req.body.assignmentId,
        newQueueNumber: req.body.newQueueNumber,
        reason: req.body.reason,
      });
      res.json({ snapshot });
    } catch (err) {
      if (err instanceof QueueEngineError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'internal error' });
    }
  });

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const receivedEvents: string[] = [];
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  ws.on('message', (raw) => {
    const parsed = JSON.parse(raw.toString()) as { type: string; event: string };
    receivedEvents.push(`${parsed.type}:${parsed.event}`);
  });

  try {
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Concurrent Order',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'New Balance')],
      billing: makeBilling(),
    });
    const buffingId = created.snapshot.assignments.find((a) => a.orderId === created.order.id && a.stageCode === 'BUFFING')!.id;

    // RBAC check: technician calling supervisor override must receive HTTP 403
    const rbacRes = await fetch(`${baseUrl}/api/queue/supervisor/override`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-actor-id': 'acc_tek_01' },
      body: JSON.stringify({ assignmentId: buffingId, newQueueNumber: 1, reason: 'Hack' }),
    });
    assert.equal(rbacRes.status, 403);

    // Parallel race: Andi (acc_tek_01) & Dimas (acc_tek_04) click claim concurrently
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/queue/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-actor-id': 'acc_tek_01' },
        body: JSON.stringify({ assignmentId: buffingId, idempotencyKey: 'claim-race-1' }),
      }),
      fetch(`${baseUrl}/api/queue/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-actor-id': 'acc_tek_04' },
        body: JSON.stringify({ assignmentId: buffingId, idempotencyKey: 'claim-race-2' }),
      }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409], 'Hanya 1 teknisi boleh menang race condition claim');

    // Retry with the winner's idempotencyKey returns 200 idempotently
    const winnerKey = r1.status === 200 ? 'claim-race-1' : 'claim-race-2';
    const winnerActor = r1.status === 200 ? 'acc_tek_01' : 'acc_tek_04';
    const replayRes = await fetch(`${baseUrl}/api/queue/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-actor-id': winnerActor },
      body: JSON.stringify({ assignmentId: buffingId, idempotencyKey: winnerKey }),
    });
    assert.equal(replayRes.status, 200);

    await new Promise((r) => setTimeout(r, 50));
    assert.ok(receivedEvents.includes('state:sync:queue:claimed'), 'Perangkat lain terhubung WebSocket harus menerima update real-time');
  } finally {
    ws.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    engine.close();
  }
});

test('TEST 6: Mandatory SOP notes & photos validation blocks completion', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'SOP Check',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'Puma')],
      billing: makeBilling(),
    });
    const buffing = created.snapshot.assignments.find((a) => a.orderId === created.order.id && a.stageCode === 'BUFFING')!;
    engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: buffing.id });
    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: buffing.id });

    // Empty notes rejected
    assert.throws(
      () => engine.completeStageTask({ actorId: 'acc_tek_01', assignmentId: buffing.id, workNotes: '   ' }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'WORK_NOTES_REQUIRED'
    );

    // Missing BEFORE photo rejected
    assert.throws(
      () => engine.completeStageTask({ actorId: 'acc_tek_01', assignmentId: buffing.id, workNotes: 'Catatan lengkap' }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'PHOTO_BEFORE_REQUIRED'
    );

    // Upload BEFORE only -> missing AFTER rejected
    engine.uploadWorkPhoto({
      actorId: 'acc_tek_01',
      assignmentId: buffing.id,
      photoType: 'BEFORE',
      imageDataUrl: SAMPLE_PHOTO,
      fileSizeBytes: 128,
    });
    assert.throws(
      () => engine.completeStageTask({ actorId: 'acc_tek_01', assignmentId: buffing.id, workNotes: 'Catatan lengkap' }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'PHOTO_AFTER_REQUIRED'
    );

    // Upload AFTER -> succeeds
    engine.uploadWorkPhoto({
      actorId: 'acc_tek_01',
      assignmentId: buffing.id,
      photoType: 'AFTER',
      imageDataUrl: SAMPLE_PHOTO,
      fileSizeBytes: 128,
    });
    const completed = engine.completeStageTask({
      actorId: 'acc_tek_01',
      assignmentId: buffing.id,
      workNotes: 'Permukaan bersih siap bonding',
    });
    assert.equal(completed.assignment.status, 'PENDING_QC');
  } finally {
    engine.close();
  }
});

test('TEST 7 & Exception HOLD: Supervisor override logs reason/actor/history, and HOLD skips blocked order without deadlocking 5-pair queue', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const t0 = Date.UTC(2026, 5, 1, 9, 0, 0);
    const createdOrders = Array.from({ length: 6 }, (_, idx) =>
      engine.createOrderWithShoes('acc_admin', {
        customerName: `Order ${idx + 1}`,
        deadlineHours: 24,
        createdAtOverride: t0 + idx * 60_000,
        shoes: [makeShoe('REGLUE', `Brand-${idx + 1}`)],
        billing: makeBilling(),
      })
    );

    const snap0 = engine.getFullSnapshot();
    const buff5 = snap0.assignments.find((a) => a.orderId === createdOrders[4].order.id && a.stageCode === 'BUFFING')!;
    const buff6 = snap0.assignments.find((a) => a.orderId === createdOrders[5].order.id && a.stageCode === 'BUFFING')!;
    assert.equal(buff5.status, 'READY');
    assert.equal(buff6.status, 'WAITING');

    // Override requires reason
    assert.throws(
      () => engine.supervisorOverrideQueue({ actorId: 'acc_owner', assignmentId: buff6.id, newQueueNumber: 1, reason: '' }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'REASON_REQUIRED'
    );

    // Technician cannot override
    assert.throws(
      () => engine.supervisorOverrideQueue({ actorId: 'acc_tek_01', assignmentId: buff6.id, newQueueNumber: 1, reason: 'Urgent' }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'FORBIDDEN_SUPERVISOR_ONLY'
    );

    // Owner promotes 6th order (#6 -> #1) with reason; #5 drops outside 5-pair READY window
    const afterOverride = engine.supervisorOverrideQueue({
      actorId: 'acc_owner',
      assignmentId: buff6.id,
      newQueueNumber: 1,
      reason: 'Customer VIP butuh selesai sore ini',
    });
    assert.equal(afterOverride.assignments.find((a) => a.id === buff6.id)!.status, 'READY');
    assert.equal(afterOverride.assignments.find((a) => a.id === buff5.id)!.status, 'WAITING');
    assert.equal(afterOverride.queueOverrides.length, 1);
    assert.equal(afterOverride.queueOverrides[0].supervisorId, 'acc_owner');
    assert.equal(afterOverride.queueOverrides[0].oldQueueNumber, 6);
    assert.equal(afterOverride.queueOverrides[0].newQueueNumber, 1);

    // Put Order 6 on HOLD -> Order 5 automatically re-enters 5-pair READY window so queue doesn't deadlock
    const shoe6 = afterOverride.shoes.find((s) => s.orderId === createdOrders[5].order.id)!;
    const afterHold = engine.supervisorHoldRelease({
      actorId: 'acc_admin',
      shoeId: shoe6.id,
      queueStatus: 'HOLD',
      reason: 'Menunggu konfirmasi customer terkait kerusakan insole',
    });
    assert.equal(afterHold.shoes.find((s) => s.id === shoe6.id)!.queueStatus, 'HOLD');
    assert.equal(afterHold.assignments.find((a) => a.id === buff5.id)!.status, 'READY');
  } finally {
    engine.close();
  }
});

test('TEST 9 & TEST 11: REWORK returns task with reason/history/notification and prevents duplicate payroll earnings', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Rework & Payroll Check',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'Jordan')],
      billing: makeBilling(),
    });
    const buffing = created.snapshot.assignments.find((a) => a.orderId === created.order.id && a.stageCode === 'BUFFING')!;

    engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: buffing.id });
    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: buffing.id });
    completeWithRequiredPhotos(engine, 'acc_tek_01', buffing.id, 'Percobaan 1');

    // QC rejects -> REWORK
    const afterReject = engine.qcDecision({
      actorId: 'acc_admin',
      assignmentId: buffing.id,
      approved: false,
      rejectionReason: 'Sisa lem lama di area toebox belum bersih',
    });
    const reworkedTask = afterReject.assignments.find((a) => a.id === buffing.id)!;
    assert.equal(reworkedTask.status, 'REWORK');
    assert.equal(reworkedTask.reworkCount, 1);
    assert.equal(reworkedTask.qcRejectionReason, 'Sisa lem lama di area toebox belum bersih');
    assert.ok(afterReject.notifications.some((n) => n.userId === 'acc_tek_01' && n.notificationType === 'REWORK'));
    assert.equal(afterReject.earnings.length, 0, 'Upah belum boleh terbit saat QC ditolak');

    // Technician fixes & resubmits with idempotency key
    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: buffing.id });
    engine.completeStageTask({
      actorId: 'acc_tek_01',
      assignmentId: buffing.id,
      workNotes: 'Perbaikan toebox bersih',
      idempotencyKey: 'rework-complete-1',
    });
    // Replay complete with same idempotencyKey
    engine.completeStageTask({
      actorId: 'acc_tek_01',
      assignmentId: buffing.id,
      workNotes: 'Perbaikan toebox bersih',
      idempotencyKey: 'rework-complete-1',
    });

    // Double QC approve call must only produce 1 technician_earnings record (TEST 11)
    engine.qcDecision({ actorId: 'acc_admin', assignmentId: buffing.id, approved: true, notes: 'Bagus' });
    const afterDoubleApprove = engine.qcDecision({ actorId: 'acc_admin', assignmentId: buffing.id, approved: true, notes: 'Bagus ulang' });
    const earningsForAsg = afterDoubleApprove.earnings.filter((e) => e.assignmentId === buffing.id);
    assert.equal(earningsForAsg.length, 1, 'Payroll tidak boleh ganda untuk 1 assignment_id');
  } finally {
    engine.close();
  }
});

test('TEST 12 & Notifications/Reminders: Isolated stage queues across all 5 service workflows & notification read/idempotency', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const services: NewShoeInput['serviceCode'][] = ['DEEP_CLEAN', 'REPAINT', 'UNYELLOWING', 'SWAP_SOLE', 'REGLUE'];
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Multi Workflow',
      deadlineHours: 48,
      shoes: services.map((sc) => makeShoe(sc, `Brand-${sc}`)),
      billing: makeBilling(600_000),
    });

    // Every single service's stage 0 should independently be READY (not blocked by other service types)
    services.forEach((sc) => {
      const stage0 = created.snapshot.assignments.find((a) => a.serviceCode === sc && a.stageOrder === 0)!;
      assert.equal(stage0.status, 'READY', `Workflow ${sc} tahap awal harus READY secara independen`);
      assert.equal(stage0.queueNumber, 1, `Workflow ${sc} antrean #1 independen`);
    });

    // Notification read tracking & overdue scan idempotency
    const beforeReadCount = created.snapshot.notifications.filter((n) => n.userId === 'acc_admin' && !n.isRead).length;
    assert.ok(beforeReadCount >= 5, 'Admin menerima notifikasi NEW_ORDER per sepatu masuk');

    const afterRead = engine.markNotificationsRead('acc_admin');
    const unreadAfter = afterRead.notifications.filter((n) => n.userId === 'acc_admin' && !n.isRead).length;
    assert.equal(unreadAfter, 0, 'Semua notifikasi Admin harus tertandai read');

    // Create an already-overdue order and verify idempotent alert scanning
    engine.createOrderWithShoes('acc_admin', {
      customerName: 'Late Order',
      deadlineHours: 1,
      createdAtOverride: Date.now() - 5 * 3_600_000,
      shoes: [makeShoe('REGLUE', 'OverdueBrand')],
      billing: makeBilling(),
    });
    const scan1 = engine.scanOverdueAndReminders();
    const scan2 = engine.scanOverdueAndReminders();
    assert.ok(scan1.createdCount >= 1, 'Scan pertama harus memicu notifikasi OVERDUE');
    assert.equal(scan2.createdCount, 0, 'Scan kedua dalam jam yang sama tidak boleh menduplikasi notifikasi');
  } finally {
    engine.close();
  }
});

test('Flat Rp20.000 standard wage rate across all technician levels', () => {
  assert.equal(DEFAULT_TECHNICIAN_LEVEL_RATES_RP.JUNIOR, 20_000);
  assert.equal(DEFAULT_TECHNICIAN_LEVEL_RATES_RP.INTERMEDIATE, 20_000);
  assert.equal(DEFAULT_TECHNICIAN_LEVEL_RATES_RP.SENIOR, 20_000);
  assert.equal(DEFAULT_TECHNICIAN_LEVEL_RATES_RP.SPECIALIST, 20_000);

  const engine = new ProductionQueueEngine(':memory:');
  try {
    const snap = engine.getFullSnapshot();
    assert.equal(snap.settings.levelRatesRp?.JUNIOR, 20_000);
    assert.equal(snap.settings.levelRatesRp?.INTERMEDIATE, 20_000);
    assert.equal(snap.settings.levelRatesRp?.SENIOR, 20_000);
    assert.equal(snap.settings.levelRatesRp?.SPECIALIST, 20_000);
    for (const tech of snap.technicians) {
      assert.equal(tech.baseWageRateRp, 20_000, `Tarif standar teknisi ${tech.name} wajib Rp20.000`);
    }

    // Verify TECHNICIAN_BASED wage policy issues Rp20.000 upon QC approval
    engine.syncNonQueueCollections('acc_owner', {
      settings: { ...snap.settings, wagePolicyMethod: 'TECHNICIAN_BASED' },
    });
    const orderRes = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Flat Wage Test',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'Asics')],
      billing: makeBilling(),
    });
    const buffing = orderRes.snapshot.assignments.find(
      (a) => a.orderId === orderRes.order.id && a.stageCode === 'BUFFING'
    )!;
    engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: buffing.id });
    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: buffing.id });
    completeWithRequiredPhotos(engine, 'acc_tek_01', buffing.id, 'Selesai buffing');
    const qcRes = engine.qcDecision({
      actorId: 'acc_admin',
      assignmentId: buffing.id,
      approved: true,
      notes: 'Approved',
    });
    const earning = qcRes.earnings.find((e) => e.assignmentId === buffing.id)!;
    assert.equal(earning.amountRp, 20_000);
  } finally {
    engine.close();
  }
});

test('Email invite login without PIN & unrestricted Owner account switching', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const ownerAuth = engine.authenticateWithEmail('shoesre7@gmail.com');
    assert.equal(ownerAuth.member.role, 'OWNER');
    assert.equal(ownerAuth.isOwnerSession, true);

    assert.throws(
      () => engine.authenticateWithEmail('stranger@example.com'),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'EMAIL_NOT_INVITED'
    );

    const invitedSnap = engine.createEmailInvite('acc_owner', {
      email: 'bintang@reshoes.id',
      displayName: 'Bintang',
      role: 'TECHNICIAN',
      slotCode: 'TEK-05',
      linkedTechnicianId: 'tech_01',
    });
    assert.ok(invitedSnap.invites.some((inv) => inv.email === 'bintang@reshoes.id' && inv.active));

    const invitedLogin = engine.authenticateWithEmail('bintang@reshoes.id');
    assert.equal(invitedLogin.member.email, 'bintang@reshoes.id');
    assert.equal(invitedLogin.member.role, 'TECHNICIAN');
    assert.equal(invitedLogin.isOwnerSession, false);
    assert.ok(
      invitedLogin.snapshot.members.some((m) => m.email === 'bintang@reshoes.id' && m.active),
      'Akun undangan harus otomatis aktif saat login email pertama kali'
    );

    // Owner can switch freely into any account (even deactivated ones)
    engine.upsertWorkshopMember('acc_owner', {
      id: 'acc_tek_02',
      email: 'budi@reshoes.id',
      displayName: 'Budi',
      role: 'TECHNICIAN',
      slotCode: 'TEK-02',
      linkedTechnicianId: 'tech_02',
      active: false,
    });
    const switched = engine.switchMemberAsOwner('acc_owner', 'acc_tek_02');
    assert.equal(switched.member.id, 'acc_tek_02');
    assert.equal(switched.member.active, true);
    assert.equal(switched.ownerMember.id, 'acc_owner');

    // Non-owner cannot switch accounts
    assert.throws(
      () => engine.switchMemberAsOwner('acc_tek_01', 'acc_admin'),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'FORBIDDEN_OWNER_ONLY'
    );
  } finally {
    engine.close();
  }
});

test('Editable and resettable technician payroll & period reset', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Payroll Test',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'New Balance')],
      billing: makeBilling(),
    });
    const buffing = created.snapshot.assignments.find(
      (a) => a.orderId === created.order.id && a.stageCode === 'BUFFING'
    )!;
    engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: buffing.id });
    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: buffing.id });
    completeWithRequiredPhotos(engine, 'acc_tek_01', buffing.id, 'Buffing ok');
    const afterQc = engine.qcDecision({
      actorId: 'acc_admin',
      assignmentId: buffing.id,
      approved: true,
      notes: 'QC OK',
    });

    const earning = afterQc.earnings.find((e) => e.assignmentId === buffing.id)!;
    const genRes = engine.generateMonthlyPayroll('acc_owner', earning.periodMonth);
    assert.equal(genRes.generatedCount, 1);
    const payroll = genRes.snapshot.payrolls.find((p) => p.periodMonth === earning.periodMonth)!;

    // Edit stage earning amount -> payroll gross recalculates automatically
    const afterEditEarning = engine.updateTechnicianEarning('acc_owner', earning.id, 25_000, 'Bonus kerumitan');
    const updatedPayroll1 = afterEditEarning.payrolls.find((p) => p.id === payroll.id)!;
    assert.equal(updatedPayroll1.grossEarningsRp, 25_000);
    assert.equal(updatedPayroll1.outstandingRp, 25_000);

    // Edit payroll fields directly & mark PAID
    const afterEditPayroll = engine.updatePayroll('acc_owner', payroll.id, {
      adjustmentTotalRp: 5_000,
      totalPaidRp: 30_000,
      status: 'PAID',
      reason: 'Koreksi slip',
    });
    const updatedPayroll2 = afterEditPayroll.payrolls.find((p) => p.id === payroll.id)!;
    assert.equal(updatedPayroll2.outstandingRp, 0);
    assert.equal(updatedPayroll2.status, 'PAID');
    assert.equal(afterEditPayroll.earnings.find((e) => e.id === earning.id)!.paidStatus, 'PAID');

    // Reset single payroll (RECALCULATE) -> reverts status to DRAFT & earnings to UNPAID
    const afterResetSingle = engine.resetPayroll('acc_owner', payroll.id, 'RECALCULATE');
    const resetDoc = afterResetSingle.payrolls.find((p) => p.id === payroll.id)!;
    assert.equal(resetDoc.status, 'DRAFT');
    assert.equal(resetDoc.adjustmentTotalRp, 0);
    assert.equal(resetDoc.totalPaidRp, 0);
    assert.equal(resetDoc.grossEarningsRp, 25_000);
    assert.equal(afterResetSingle.earnings.find((e) => e.id === earning.id)!.paidStatus, 'UNPAID');

    // Reset entire period -> removes payroll doc and clears payrollId
    const afterResetPeriod = engine.resetPeriodPayroll('acc_owner', earning.periodMonth);
    assert.equal(
      afterResetPeriod.payrolls.filter((p) => p.periodMonth === earning.periodMonth).length,
      0
    );
    const resetEarning = afterResetPeriod.earnings.find((e) => e.id === earning.id)!;
    assert.equal(resetEarning.paidStatus, 'UNPAID');
    assert.equal(resetEarning.payrollId, null);
  } finally {
    engine.close();
  }
});

test('Firebase Google ID token verifier rejects missing or malformed tokens', async () => {
  const { verifyFirebaseGoogleIdToken } = await import('../server/firebaseAuthVerify.ts');
  await assert.rejects(
    () => verifyFirebaseGoogleIdToken(''),
    /Format token autentikasi Google tidak valid/
  );
  await assert.rejects(
    () => verifyFirebaseGoogleIdToken('not.a.valid.jwt.token'),
    /Format token autentikasi Google tidak valid/
  );
  const fakeHeader = Buffer.from(JSON.stringify({ alg: 'HS256', kid: 'abc' })).toString('base64url');
  const fakePayload = Buffer.from(JSON.stringify({ email: 'shoesre7@gmail.com' })).toString('base64url');
  await assert.rejects(
    () => verifyFirebaseGoogleIdToken(`${fakeHeader}.${fakePayload}.sig`),
    /Algoritma atau key ID token Google tidak valid/
  );
});

test('Creating and editing custom wage workflow templates', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const now = Date.now();
    const afterCreate = engine.saveServiceTemplate('acc_owner', {
      id: 'tpl_custom_express',
      code: 'REGLUE',
      name: 'Reglue Express 2 Tahap',
      description: 'Alur cepat khusus reglue ringan',
      version: 1,
      active: true,
      stageConfigs: [
        {
          stageCode: 'CLEAN_PREP',
          name: 'Prep Cepat',
          description: 'Bersihkan lem lama',
          orderIndex: 0,
          tariffRp: 20_000,
          estimatedMinutes: 20,
          requiredSkill: 'REGLUE',
          requirePhotoBefore: true,
          requirePhotoProcess: false,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'PRESS_FINISH',
          name: 'Press & Finish',
          description: 'Lem dan press',
          orderIndex: 1,
          tariffRp: 25_000,
          estimatedMinutes: 25,
          requiredSkill: 'REGLUE',
          requirePhotoBefore: false,
          requirePhotoProcess: false,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
      ],
      createdAt: now,
      updatedAt: now,
    }, false);

    const createdTpl = afterCreate.templates.find((t) => t.id === 'tpl_custom_express');
    assert.ok(createdTpl, 'Template baru harus tersimpan');
    assert.equal(createdTpl.version, 1);
    assert.equal(createdTpl.stageConfigs.length, 2);
    assert.equal(createdTpl.stageConfigs[1].tariffRp, 25_000);

    const afterEdit = engine.saveServiceTemplate('acc_owner', {
      ...createdTpl,
      name: 'Reglue Express Revisi',
      stageConfigs: createdTpl.stageConfigs.map((st) => ({ ...st, tariffRp: 20_000 })),
    }, false);

    const editedTpl = afterEdit.templates.find((t) => t.id === 'tpl_custom_express');
    assert.ok(editedTpl);
    assert.equal(editedTpl.name, 'Reglue Express Revisi');
    assert.equal(editedTpl.version, 2);
    assert.ok(editedTpl.stageConfigs.every((st) => st.tariffRp === 20_000));
  } finally {
    engine.close();
  }
});

test('Anti-double-input order creation: 5x duplicate clicks, cross-user idempotency, timeout check, and distinct orders for same customer', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const idemKey = 'ord_idem_test_001';

    // 1. 5x rapid/duplicate submissions with the same idempotencyKey -> strictly 1 order created
    const results = [];
    for (let i = 0; i < 5; i += 1) {
      results.push(
        engine.createOrderWithShoes('acc_admin', {
          idempotencyKey: idemKey,
          customerName: 'Raka Anti-Double',
          deadlineHours: 48,
          shoes: [makeShoe('DEEP_CLEAN', 'Nike')],
          billing: makeBilling({ amountPaidRp: 50_000 }),
        })
      );
    }

    assert.equal(results[0].deduplicated, false);
    for (let i = 1; i < 5; i += 1) {
      assert.equal(results[i].deduplicated, true);
      assert.equal(results[i].order.id, results[0].order.id);
      assert.equal(results[i].order.orderNumber, results[0].order.orderNumber);
    }
    assert.equal(results[4].snapshot.orders.length, 1);
    assert.equal(results[4].snapshot.shoes.length, 1);

    // 2. Cross-user duplicate submission (Owner tries the exact same idempotencyKey) -> still 1 order, deduplicated
    const crossUserRes = engine.createOrderWithShoes('acc_owner', {
      idempotencyKey: idemKey,
      customerName: 'Raka Anti-Double',
      deadlineHours: 48,
      shoes: [makeShoe('DEEP_CLEAN', 'Nike')],
      billing: makeBilling({ amountPaidRp: 50_000 }),
    });
    assert.equal(crossUserRes.deduplicated, true);
    assert.equal(crossUserRes.order.id, results[0].order.id);
    assert.equal(crossUserRes.snapshot.orders.length, 1);

    // 3. Timeout verification lookup: existing key found, unknown key not found
    const lookupFound = engine.findOrderByIdempotencyKey('acc_admin', idemKey);
    assert.equal(lookupFound.found, true);
    assert.equal(lookupFound.order?.id, results[0].order.id);
    assert.equal(lookupFound.shoes?.length, 1);

    const lookupMissing = engine.findOrderByIdempotencyKey('acc_admin', 'ord_idem_not_saved_yet');
    assert.equal(lookupMissing.found, false);

    // 4. Same customer submitting a genuinely different second order (new idempotencyKey) MUST succeed
    const secondDistinctOrder = engine.createOrderWithShoes('acc_owner', {
      idempotencyKey: 'ord_idem_test_002',
      customerName: 'Raka Anti-Double',
      deadlineHours: 48,
      shoes: [makeShoe('REGLUE', 'Adidas')],
      billing: makeBilling({ amountPaidRp: 60_000 }),
    });
    assert.equal(secondDistinctOrder.deduplicated, false);
    assert.notEqual(secondDistinctOrder.order.id, results[0].order.id);
    assert.equal(secondDistinctOrder.snapshot.orders.length, 2);
    assert.equal(secondDistinctOrder.snapshot.shoes.length, 2);
  } finally {
    engine.close();
  }
});

test('Production JSON backup restore: handles envelopes, duplicate codes, orphan FKs, missing defaults, and Owner session continuity', () => {
  const sourceEngine = new ProductionQueueEngine(':memory:');
  const targetEngine = new ProductionQueueEngine(':memory:');
  try {
    const created = sourceEngine.createOrderWithShoes('acc_admin', {
      customerName: 'Customer Backup Prod',
      deadlineHours: 36,
      shoes: [makeShoe('REGLUE', 'Nike Jordan'), makeShoe('DEEP_CLEAN', 'Vans Old Skool')],
      billing: makeBilling({ amountPaidRp: 120_000 }),
    });
    assert.equal(created.snapshot.orders.length, 1);
    assert.equal(created.snapshot.shoes.length, 2);

    const exported = sourceEngine.exportPortableBackup('acc_owner');

    // 1. Standard round-trip restore
    const restoredStd = targetEngine.restorePortableBackupWithSession('acc_owner', exported);
    assert.equal(restoredStd.snapshot.orders.length, 1);
    assert.equal(restoredStd.snapshot.shoes.length, 2);
    assert.equal(restoredStd.sessionMember.role, 'OWNER');

    // 2. Raw snapshot JSON (no { snapshot } envelope) + duplicate orderNumber/shoeCode + orphan FKs + missing deadlineMillis + foreign Owner ID
    const mutatedSnapshot = structuredClone(exported.snapshot);
    const firstOrder = mutatedSnapshot.orders[0]!;
    mutatedSnapshot.orders.push({
      ...firstOrder,
      id: 'ord_dup_num',
      orderNumber: firstOrder.orderNumber, // duplicate order_number!
    });
    const firstShoe = mutatedSnapshot.shoes[0]!;
    mutatedSnapshot.shoes.push({
      ...firstShoe,
      id: 'shoe_dup_code',
      shoeCode: firstShoe.shoeCode, // duplicate shoe_code!
    });
    mutatedSnapshot.shoes.push({
      ...firstShoe,
      id: 'shoe_orphan_1',
      orderId: 'ord_deleted_legacy', // orphan FK!
      shoeCode: 'ORPHAN-999',
    });
    const firstAsg = mutatedSnapshot.assignments[0]!;
    mutatedSnapshot.assignments.push({
      ...firstAsg,
      id: 'asg_orphan_1',
      shoeId: 'shoe_deleted_legacy', // orphan FK!
    });
    // Legacy assignment missing deadlineMillis & stageQueueKey
    const legacyAsg = { ...mutatedSnapshot.assignments[0]! } as Record<string, unknown>;
    delete legacyAsg.deadlineMillis;
    delete legacyAsg.stageQueueKey;
    mutatedSnapshot.assignments[0] = legacyAsg as typeof mutatedSnapshot.assignments[number];

    // Different Owner member ID from another production server with matching email
    mutatedSnapshot.members = mutatedSnapshot.members.map((m) =>
      m.role === 'OWNER' ? { ...m, id: 'acc_owner_remote_prod' } : m
    );

    // Wrapped inside Supabase export array [{ payload_json: rawSnapshot }]
    const messyProductionExport = [{ payload_json: mutatedSnapshot }];
    const restoredMessy = targetEngine.restorePortableBackupWithSession('acc_owner', messyProductionExport);
    assert.equal(restoredMessy.snapshot.orders.length, 2);
    assert.equal(restoredMessy.snapshot.shoes.length, 3, 'Orphan shoe skipped cleanly while valid duplicate-code shoe disambiguated');
    assert.equal(restoredMessy.sessionMember.id, 'acc_owner_remote_prod');
    assert.equal(restoredMessy.sessionMember.role, 'OWNER');
    assert.ok(
      targetEngine.getActiveMemberForSession(restoredMessy.sessionMember.id).member,
      'Restored Owner session member must remain valid immediately after restore'
    );
  } finally {
    sourceEngine.close();
    targetEngine.close();
  }
});

test('TEST 28: QUEUE_DELTA emits tiny row-level patches on claim/start/photo/complete/QC/notifications and handles idempotency retry', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const tech = engine.getFullSnapshot().members.find((m) => m.active && m.role === 'TECHNICIAN')!;
    const largeDummyPhoto = `data:image/jpeg;base64,${'A'.repeat(120_000)}`;

    for (let i = 0; i < 12; i++) {
      engine.createOrderWithShoes('acc_admin', {
        customerName: `Delta Cust ${i}`,
        deadlineHours: 48,
        shoes: [makeShoe('REGLUE', `Brand-${i}`)],
        billing: makeBilling(),
        initialPhotos: [{ docType: 'BEFORE', dataUrl: largeDummyPhoto, sizeBytes: 120_000 }],
      });
    }

    const fullSnap = engine.getFullSnapshot();
    const fullBytes = Buffer.byteLength(JSON.stringify(fullSnap), 'utf8');
    // Enterprise Media Engine decouples 12x120KB inline base64 photos into media_assets + media_store, keeping full snapshot lean
    assert.ok(fullBytes < 300_000, `Full snapshot should stay compact without inline base64 blobs, got ${fullBytes}`);
    assert.equal(
      fullSnap.orderPhotos.every((op) => !op.imageDataUrl.startsWith('data:image/')),
      true,
      'Order photos in snapshot must reference /api/media/... instead of raw base64'
    );

    const firstReady = fullSnap.assignments.find(
      (a) => a.status === 'READY' && a.requiredSkill === 'REGLUE'
    )!;
    assert.ok(firstReady);

    const claimRes = engine.claimStageTask({
      actorId: tech.id,
      assignmentId: firstReady.id,
      idempotencyKey: 'delta_claim_1',
      snapshotMode: 'QUEUE_DELTA',
    });
    const claimSnap = claimRes.snapshot as unknown as Record<string, unknown>;
    assert.equal(claimSnap.isRowPatchSnapshot, true);
    assert.equal(typeof claimSnap.baseStateVersion, 'number');
    assert.equal((claimSnap.assignmentsPatch as unknown[]).length >= 1, true);
    assert.equal(claimSnap.workPhotos, undefined, 'Claim delta must not re-send workPhotos');
    assert.equal(claimSnap.orderPhotos, undefined, 'Claim delta must not re-send orderPhotos');
    const claimBytes = Buffer.byteLength(JSON.stringify(claimSnap), 'utf8');
    assert.ok(claimBytes < 30_000, `Claim row-patch must stay under 30KB, got ${claimBytes}`);

    // Idempotent retry fallback returns complete queue tables (still without base64 photos)
    const retryRes = engine.claimStageTask({
      actorId: tech.id,
      assignmentId: firstReady.id,
      idempotencyKey: 'delta_claim_1',
      snapshotMode: 'QUEUE_DELTA',
    });
    const retrySnap = retryRes.snapshot as unknown as Record<string, unknown>;
    assert.equal(retrySnap.isPartialSnapshot, true);
    assert.equal(retrySnap.isRowPatchSnapshot, undefined);
    assert.ok(Array.isArray(retrySnap.assignments));
    assert.equal(retrySnap.orderPhotos, undefined);

    const startRes = engine.startStageTask({
      actorId: tech.id,
      assignmentId: firstReady.id,
      snapshotMode: 'QUEUE_DELTA',
    });
    const startSnap = startRes.snapshot as unknown as Record<string, unknown>;
    assert.equal(startSnap.isRowPatchSnapshot, true);
    assert.equal((startSnap.assignmentsPatch as Array<{ status: string }>)[0]?.status, 'IN_PROGRESS');

    const photoSnap = engine.uploadWorkPhoto({
      actorId: tech.id,
      assignmentId: firstReady.id,
      photoType: 'BEFORE',
      imageDataUrl: SAMPLE_PHOTO,
      fileSizeBytes: 128,
      snapshotMode: 'QUEUE_DELTA',
    }) as unknown as Record<string, unknown>;
    assert.equal(photoSnap.isRowPatchSnapshot, true);
    assert.ok(photoSnap.addedWorkPhoto);
    assert.equal(photoSnap.workPhotos, undefined);

    // Upload remaining required photos so stage can complete
    const targetAsg = engine.getFullSnapshot().assignments.find((a) => a.id === firstReady.id)!;
    if (targetAsg.requirePhotoProcess) {
      engine.uploadWorkPhoto({
        actorId: tech.id,
        assignmentId: firstReady.id,
        photoType: 'PROCESS',
        imageDataUrl: SAMPLE_PHOTO,
        fileSizeBytes: 128,
        snapshotMode: 'QUEUE_DELTA',
      });
    }
    if (targetAsg.requirePhotoAfter) {
      engine.uploadWorkPhoto({
        actorId: tech.id,
        assignmentId: firstReady.id,
        photoType: 'AFTER',
        imageDataUrl: SAMPLE_PHOTO,
        fileSizeBytes: 128,
        snapshotMode: 'QUEUE_DELTA',
      });
    }

    const completeRes = engine.completeStageTask({
      actorId: tech.id,
      assignmentId: firstReady.id,
      workNotes: 'Selesai tepat waktu',
      idempotencyKey: 'delta_comp_1',
      snapshotMode: 'QUEUE_DELTA',
    });
    const compSnap = completeRes.snapshot as unknown as Record<string, unknown>;
    assert.equal(compSnap.isRowPatchSnapshot, true);
    assert.ok((compSnap.assignmentsPatch as Array<{ id: string }>).some((a) => a.id === firstReady.id));

    if (targetAsg.requireQc) {
      const qcSnap = engine.qcDecision({
        actorId: 'acc_owner',
        assignmentId: firstReady.id,
        approved: true,
        notes: 'QC bagus',
        snapshotMode: 'QUEUE_DELTA',
      }) as unknown as Record<string, unknown>;
      assert.equal(qcSnap.isRowPatchSnapshot, true);
      assert.ok((qcSnap.qcInspectionsPatch as unknown[]).length >= 1);
      assert.ok((qcSnap.earningsPatch as unknown[]).length >= 1);
    }

    const notifSnap = engine.markNotificationsRead('acc_owner', undefined, 'QUEUE_DELTA') as unknown as Record<string, unknown>;
    assert.equal(notifSnap.isRowPatchSnapshot, true);
    assert.ok(Array.isArray(notifSnap.notificationsPatch));
    assert.equal(notifSnap.assignmentsPatch, undefined);
  } finally {
    engine.close();
  }
});

test('TEST 29: User emails never reset across fresh-tab login sync, default-seed backup restore, or operational clear', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    // 1. Fresh DB with factory placeholder @reshoes.id emails must NOT falsely claim durable data
    assert.equal(
      engine.hasDurableWorkshopData(),
      false,
      'Fresh DB with only factory placeholder @reshoes.id emails must return hasDurableWorkshopData() === false'
    );

    // 2. Owner customizes real Gmail addresses for Admin & Technicians
    engine.upsertWorkshopMember('acc_owner', {
      id: 'acc_admin',
      email: 'admin.asli@gmail.com',
      displayName: 'Admin Asli',
      role: 'ADMIN',
      slotCode: 'ADMIN',
      active: true,
    });
    engine.upsertWorkshopMember('acc_owner', {
      id: 'acc_tek_01',
      email: 'andi.real@gmail.com',
      displayName: 'Andi Teknisi',
      role: 'TECHNICIAN',
      slotCode: 'TEK-01',
      linkedTechnicianId: 'tech_01',
      active: true,
    });
    assert.equal(
      engine.hasDurableWorkshopData(),
      true,
      'Custom user emails must be recognized as durable data even at 0 orders'
    );

    // 3. Fresh browser tab sends factory placeholder emails during login -> MUST NOT overwrite real emails!
    const freshDefaults = engine.getFullSnapshot().members.map((m) =>
      m.id === 'acc_admin'
        ? { ...m, email: 'admin@reshoes.id', updatedAt: Date.now() + 60_000 }
        : m.id === 'acc_tek_01'
          ? { ...m, email: 'andi@reshoes.id', updatedAt: Date.now() + 60_000 }
          : m
    );
    engine.syncVerifiedClientDirectory({
      verifiedEmail: 'andi.real@gmail.com',
      verifiedUid: 'fb_uid_andi',
      clientMembers: freshDefaults,
    });
    const afterFreshTab = engine.getFullSnapshot().members;
    assert.equal(afterFreshTab.find((m) => m.id === 'acc_admin')?.email, 'admin.asli@gmail.com');
    assert.equal(afterFreshTab.find((m) => m.id === 'acc_tek_01')?.email, 'andi.real@gmail.com');

    // 4. Backup restore containing factory placeholder emails MUST preserve existing real custom emails
    engine.restorePortableBackupWithSession('acc_owner', {
      snapshot: {
        orders: [],
        shoes: [],
        assignments: [],
        members: freshDefaults,
      },
    });
    const afterRestore = engine.getFullSnapshot().members;
    assert.equal(afterRestore.find((m) => m.id === 'acc_admin')?.email, 'admin.asli@gmail.com');
    assert.equal(afterRestore.find((m) => m.id === 'acc_tek_01')?.email, 'andi.real@gmail.com');

    // 5. Operational data clear MUST keep all customized user emails intact
    engine.clearAllOperationalData('acc_owner');
    const afterClear = engine.getFullSnapshot().members;
    assert.equal(afterClear.find((m) => m.id === 'acc_admin')?.email, 'admin.asli@gmail.com');
    assert.equal(afterClear.find((m) => m.id === 'acc_tek_01')?.email, 'andi.real@gmail.com');
  } finally {
    engine.close();
  }
});

test('TEST 30: All roles (Technician, Admin, QC, Owner) can create, read, edit, and delete Google Drive SOP documents with strict URL validation', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    // 1. Technician creates an SOP using a Google Drive file URL
    const createdByTech = engine.upsertSopLibraryDocument('acc_tek_01', {
      title: 'SOP Deep Cleaning Suede',
      category: 'OPERASIONAL',
      targetRoles: ['ALL'],
      version: 'v1.0',
      summary: 'Panduan lengkap mencuci sepatu bahan suede tanpa merusak tekstur.',
      driveUrl: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing',
      fileName: 'SOP_Deep_Cleaning_Suede.pdf',
      mimeType: 'application/pdf',
    });

    assert.ok(createdByTech.document.id);
    assert.equal(createdByTech.document.code, 'SOP-OPS-01');
    assert.equal(createdByTech.document.driveFileType, 'DRIVE_FILE');
    assert.equal(
      createdByTech.document.previewUrl,
      'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/preview'
    );
    assert.equal(engine.hasDurableWorkshopData(), true);

    // 2. Admin can read and edit title, version, and switch to Google Docs URL
    const listedByAdmin = engine.listSopLibraryDocuments('acc_admin');
    assert.equal(listedByAdmin.length, 1);
    assert.equal(listedByAdmin[0]?.title, 'SOP Deep Cleaning Suede');

    const editedByAdmin = engine.upsertSopLibraryDocument('acc_admin', {
      id: createdByTech.document.id,
      title: 'SOP Deep Cleaning Suede & Nubuck (Revisi)',
      category: 'QC_KUALITAS',
      targetRoles: ['TECHNICIAN', 'QC_INSPECTOR'],
      version: 'v1.1',
      summary: 'Ditambahkan langkah pengecekan warna pasca pengeringan.',
      driveUrl: 'https://docs.google.com/document/d/9ZxCvBnMaSdFgHjKlQwErTyUiOp/edit',
    });
    assert.equal(editedByAdmin.document.title, 'SOP Deep Cleaning Suede & Nubuck (Revisi)');
    assert.equal(editedByAdmin.document.driveFileType, 'GOOGLE_DOCS');
    assert.equal(
      editedByAdmin.document.previewUrl,
      'https://docs.google.com/document/d/9ZxCvBnMaSdFgHjKlQwErTyUiOp/preview'
    );
    assert.equal(editedByAdmin.document.createdById, 'acc_tek_01');
    assert.equal(editedByAdmin.document.updatedById, 'acc_admin');

    // 3. Invalid non-Google-Drive or unsafe URLs must be rejected with HTTP 400
    assert.throws(
      () =>
        engine.upsertSopLibraryDocument('acc_owner', {
          title: 'SOP Tidak Valid',
          category: 'UMUM_K3',
          driveUrl: 'https://evil.example.com/phishing.pdf',
        }),
      (err: unknown) => err instanceof Error && 'statusCode' in err && (err as { statusCode: number }).statusCode === 400
    );
    assert.throws(
      () =>
        engine.upsertSopLibraryDocument('acc_owner', {
          title: 'SOP XSS',
          category: 'UMUM_K3',
          driveUrl: 'javascript:alert(1)',
        }),
      (err: unknown) => err instanceof Error && 'statusCode' in err && (err as { statusCode: number }).statusCode === 400
    );

    // 4. Technician can also delete SOP documents
    const deletedRes = engine.deleteSopLibraryDocument('acc_tek_01', createdByTech.document.id);
    assert.equal(deletedRes.deletedId, createdByTech.document.id);
    assert.equal(engine.listSopLibraryDocuments('acc_owner').length, 0);
  } finally {
    engine.close();
  }
});

test('TEST 31: OPEX & Biaya persist durably at 0 orders across restarts, mirror/vault guards, and partial non-Owner restores', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes_opex_persist_'));
  const dbPath = path.join(tmpDir, 'workshop.sqlite');
  let engine: ProductionQueueEngine | null = new ProductionQueueEngine(dbPath);
  try {
    // 0. Fresh DB has no durable workshop data
    assert.equal(engine.hasDurableWorkshopData(), false);
    assert.equal(hasDurableMembersOrData(engine.getFullSnapshot()), false);
    assert.equal(hasMirrorDurableStaffOrData(engine.getFullSnapshot()), false);

    // 1. Atomic OPEX create & status update + atomic Other Financial Entry create & edit (0 orders!)
    const opex1 = engine.upsertOperatingExpense('acc_owner', {
      expenseDateMillis: Date.UTC(2026, 11, 13, 12, 0, 0),
      categoryCode: 'RENT_UTILITIES',
      title: 'Token Listrik Workshop',
      amountRp: 350_000,
      paymentMethod: 'Transfer Bank',
      vendorName: 'PLN',
      status: 'DRAFT',
    });
    assert.equal(opex1.snapshot.operatingExpenses.length, 1);
    assert.equal(opex1.expense.status, 'DRAFT');

    const opexUpdated = engine.updateOperatingExpenseStatus('acc_owner', opex1.expense.id, 'APPROVED');
    assert.equal(opexUpdated.operatingExpenses[0]?.status, 'APPROVED');

    const other1 = engine.upsertOtherFinancialEntry('acc_owner', {
      entryDateMillis: Date.UTC(2026, 11, 13, 12, 0, 0),
      entryType: 'TAX_EXPENSE',
      title: 'PPh Final UMKM Desember',
      amountRp: 125_000,
    });
    assert.equal(other1.snapshot.otherFinancialEntries.length, 1);

    // Edit existing Other Financial Entry by id (must update in place, not duplicate!)
    const otherEdited = engine.upsertOtherFinancialEntry('acc_owner', {
      id: other1.entry.id,
      entryDateMillis: Date.UTC(2026, 11, 13, 12, 0, 0),
      entryType: 'TAX_EXPENSE',
      title: 'PPh Final UMKM Desember (Revisi)',
      amountRp: 145_000,
    });
    assert.equal(otherEdited.snapshot.otherFinancialEntries.length, 1);
    assert.equal(otherEdited.entry.amountRp, 145_000);

    // All three durability detectors MUST return true even with 0 orders
    const snapBeforeRestart = engine.getFullSnapshot();
    assert.equal(snapBeforeRestart.orders.length, 0);
    assert.equal(engine.hasDurableWorkshopData(), true);
    assert.equal(hasDurableMembersOrData(snapBeforeRestart), true);
    assert.equal(hasMirrorDurableStaffOrData(snapBeforeRestart), true);

    // Also verify durability checks detect otherFinancialEntries alone
    assert.equal(
      hasDurableMembersOrData({ orders: [], otherFinancialEntries: [otherEdited.entry] }),
      true
    );
    assert.equal(
      hasMirrorDurableStaffOrData({ orders: [], otherFinancialEntries: [otherEdited.entry] }),
      true
    );

    // 2. Simulate container restart / SQLite WAL reopen from disk
    engine.checkpointDatabase();
    engine.closeGracefully();
    engine = new ProductionQueueEngine(dbPath);
    const snapAfterRestart = engine.getFullSnapshot();
    assert.equal(snapAfterRestart.operatingExpenses.length, 1);
    assert.equal(snapAfterRestart.operatingExpenses[0]?.title, 'Token Listrik Workshop');
    assert.equal(snapAfterRestart.operatingExpenses[0]?.amountRp, 350_000);
    assert.equal(snapAfterRestart.operatingExpenses[0]?.status, 'APPROVED');
    assert.equal(snapAfterRestart.otherFinancialEntries.length, 1);
    assert.equal(snapAfterRestart.otherFinancialEntries[0]?.title, 'PPh Final UMKM Desember (Revisi)');
    assert.equal(snapAfterRestart.otherFinancialEntries[0]?.amountRp, 145_000);

    // 3. Partial / non-Owner backup restore (omitting Owner-only BI/OPEX fields) MUST preserve OPEX & Biaya
    const partialRestoreSnap = engine.restorePortableBackup('acc_owner', {
      snapshot: {
        orders: [],
        shoes: [],
        assignments: [],
      },
    });
    assert.equal(partialRestoreSnap.operatingExpenses.length, 1);
    assert.equal(partialRestoreSnap.otherFinancialEntries.length, 1);

    // 4. Atomic delete removes only the targeted entry
    const delOpex = engine.deleteOperatingExpense('acc_owner', opex1.expense.id);
    assert.equal(delOpex.deletedId, opex1.expense.id);
    assert.equal(delOpex.snapshot.operatingExpenses.length, 0);
    assert.equal(delOpex.snapshot.otherFinancialEntries.length, 1);

    const delOther = engine.deleteOtherFinancialEntry('acc_owner', other1.entry.id);
    assert.equal(delOther.deletedId, other1.entry.id);
    assert.equal(delOther.snapshot.otherFinancialEntries.length, 0);
  } finally {
    engine?.closeGracefully();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('TEST 32: Panca stage wages accrue from order approvals and missing earnings restore automatically', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    // Rename tech_01 / acc_tek_01 to Panca (matching live workshop setup)
    engine.upsertWorkshopMember('acc_owner', {
      id: 'acc_tek_01',
      email: 'pancaapda@gmail.com',
      displayName: 'Panca',
      role: 'TECHNICIAN',
      slotCode: 'TEK-01',
      linkedTechnicianId: 'tech_01',
      active: true,
    });
    const currentTechs = engine.getFullSnapshot().technicians.map((t) =>
      t.id === 'tech_01'
        ? { ...t, name: 'Panca', baseWageRateRp: 20_000 }
        : t.id === 'tech_02'
          ? { ...t, skills: Array.from(new Set([...t.skills, 'REGLUE' as const])) }
          : t
    );
    engine.syncNonQueueCollections('acc_owner', { technicians: currentTechs });

    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Panca Order Wage Test',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'Nike')],
      billing: makeBilling(),
    });
    const shoeAssignments = created.snapshot.assignments
      .filter((a) => a.orderId === created.order.id)
      .sort((a, b) => a.sequenceOrder - b.sequenceOrder);
    assert.ok(shoeAssignments.length >= 2);

    const firstStage = shoeAssignments[0]!;
    const secondStage = shoeAssignments[1]!;

    // Stage 1 done by Panca -> must accrue Rp20.000 from order QC approval
    engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: firstStage.id });
    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: firstStage.id });
    completeWithRequiredPhotos(engine, 'acc_tek_01', firstStage.id, 'Panca stage');
    const afterPancaQc = engine.qcDecision({
      actorId: 'acc_admin',
      assignmentId: firstStage.id,
      approved: true,
      notes: 'OK Panca',
    });
    const pancaEarning = afterPancaQc.earnings.find((e) => e.assignmentId === firstStage.id);
    assert.ok(pancaEarning, 'Panca wajib menerima upah dari tahap order yang disetujui');
    assert.equal(pancaEarning!.amountRp, 20_000);
    assert.equal(afterPancaQc.assignments.find((a) => a.id === firstStage.id)?.wageSnapshotRp, 20_000);

    // Stage 2 done by non-Panca technician (acc_tek_02 -> tech_02) -> earns Rp20.000
    engine.claimStageTask({ actorId: 'acc_tek_02', assignmentId: secondStage.id });
    engine.startStageTask({ actorId: 'acc_tek_02', assignmentId: secondStage.id });
    completeWithRequiredPhotos(engine, 'acc_tek_02', secondStage.id, 'Non-Panca stage');
    const afterTech2Qc = engine.qcDecision({
      actorId: 'acc_admin',
      assignmentId: secondStage.id,
      approved: true,
      notes: 'OK Tech 2',
    });
    const tech2Earning = afterTech2Qc.earnings.find((e) => e.assignmentId === secondStage.id)!;
    assert.equal(tech2Earning.amountRp, 20_000);

    // Simulate previous excluded state (Panca baseWageRateRp=0, missing technician_earnings) -> generateMonthlyPayroll & backup restore recover Panca's wages from order data
    const zeroPancaTechs = engine.getFullSnapshot().technicians.map((t) =>
      t.id === 'tech_01' ? { ...t, baseWageRateRp: 0 } : t
    );
    engine.syncNonQueueCollections('acc_owner', { technicians: zeroPancaTechs });
    const rawDb = (engine as unknown as { db: { prepare: (sql: string) => { run: (...args: unknown[]) => void } } }).db;
    rawDb.prepare('DELETE FROM technician_earnings').run();
    assert.equal(engine.getFullSnapshot().earnings.length, 0);

    const genRes = engine.generateMonthlyPayroll('acc_owner', pancaEarning!.periodMonth);
    assert.equal(genRes.generatedCount, 2, 'Baik Panca maupun teknisi lain otomatis pulih upahnya dari data order');
    assert.equal(genRes.snapshot.technicians.find((t) => t.id === 'tech_01')?.baseWageRateRp, 20_000);
    const restoredPancaEarning = genRes.snapshot.earnings.find((e) => e.technicianId === 'tech_01');
    assert.ok(restoredPancaEarning);
    assert.equal(restoredPancaEarning!.amountRp, 20_000);
    const pancaPayroll = genRes.snapshot.payrolls.find((p) => p.technicianId === 'tech_01');
    assert.ok(pancaPayroll);
    assert.equal(pancaPayroll!.grossEarningsRp, 20_000);
    assert.equal(pancaPayroll!.stageCount, 1);
  } finally {
    engine.close();
  }
});

test('TEST 33: Snapshot freshness & explicit-clear guard restore latest workshop data when any user logs in after container rotation', () => {
  const sourceEngine = new ProductionQueueEngine(':memory:');
  const rotatedEngine = new ProductionQueueEngine(':memory:');
  try {
    // 1. Source container creates real orders & stage completion before container token expires
    const order1 = sourceEngine.createOrderWithShoes('acc_admin', {
      customerName: 'Container Save Customer 1',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'New Balance')],
      billing: makeBilling(),
    });
    const firstStage = order1.snapshot.assignments.find((a) => a.orderId === order1.order.id && a.status === 'READY')!;
    sourceEngine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: firstStage.id });
    sourceEngine.startStageTask({ actorId: 'acc_tek_01', assignmentId: firstStage.id });
    completeWithRequiredPhotos(sourceEngine, 'acc_tek_01', firstStage.id, 'Saved before container expiry');
    sourceEngine.qcDecision({ actorId: 'acc_admin', assignmentId: firstStage.id, approved: true, notes: 'QC Pass' });

    // Pre-expiry export snapshot (with normalized explicitOperationalClearAt = 0)
    const exportedPayload = sourceEngine.exportSystemBackupPayload();
    const exportedFreshness = computeSnapshotFreshness(
      exportedPayload.snapshot as unknown as Record<string, unknown>,
      {
        stateVersion: exportedPayload.snapshot.stateVersion,
        cloudRevision: exportedPayload.snapshot.cloudRevision,
        savedAt: exportedPayload.exportedAt,
      }
    );
    assert.equal(exportedFreshness.ordersCount, 1);
    assert.equal(exportedFreshness.earningsCount, 1);

    // 2. Rotated cold container already seeded default PINs (hasDurableWorkshopData() might be false, orders=0)
    rotatedEngine.setupInitialOwnerPin('123456');
    const rotatedEmptyFreshness = rotatedEngine.getSnapshotFreshness();
    assert.equal(rotatedEmptyFreshness.ordersCount, 0);
    assert.equal(rotatedEmptyFreshness.explicitOperationalClearAt, 0);
    assert.equal(
      isCandidateSnapshotFresher(rotatedEmptyFreshness, exportedFreshness),
      true,
      'Cold rotated container must accept latest saved snapshot'
    );

    // 3. Regardless of whether Technician or Owner logs in first, immediate recovery restores latest data
    const restoredOnLogin = rotatedEngine.restoreSystemBackupPayload(
      exportedPayload,
      'Local SSOT Mirror (login_google)'
    );
    assert.equal(restoredOnLogin.orders.length, 1);
    assert.equal(restoredOnLogin.orders[0]?.customerName, 'Container Save Customer 1');
    assert.equal(restoredOnLogin.earnings.length, 1);

    // 4. Tie-breaker: equal order count but newer mutation timestamp must still prefer the newer candidate
    const olderSameOrderFreshness = computeSnapshotFreshness(
      exportedPayload.snapshot as unknown as Record<string, unknown>,
      { savedAt: exportedPayload.exportedAt }
    );
    const newerOrderRes = sourceEngine.createOrderWithShoes('acc_admin', {
      customerName: 'Container Save Customer 2',
      deadlineHours: 24,
      shoes: [makeShoe('DEEP_CLEAN', 'Asics')],
      billing: makeBilling(),
    });
    const newerPayload = sourceEngine.exportSystemBackupPayload();
    const newerFreshness = computeSnapshotFreshness(
      newerPayload.snapshot as unknown as Record<string, unknown>,
      {
        stateVersion: newerOrderRes.snapshot.stateVersion,
        cloudRevision: newerOrderRes.snapshot.cloudRevision,
        savedAt: Date.now() + 2_000,
      }
    );
    assert.ok(compareSnapshotFreshness(newerFreshness, olderSameOrderFreshness) < 0);
    assert.equal(isCandidateSnapshotFresher(olderSameOrderFreshness, newerFreshness), true);

    // 5. Explicit Owner operational clear blocks older pre-clear backups from coming back
    rotatedEngine.clearAllOperationalData('acc_owner');
    const clearedFreshness = rotatedEngine.getSnapshotFreshness();
    assert.ok(clearedFreshness.explicitOperationalClearAt > 0);
    const preClearStaleFreshness = {
      ...exportedFreshness,
      latestMutationAt: clearedFreshness.explicitOperationalClearAt - 5_000,
      savedAt: clearedFreshness.explicitOperationalClearAt - 5_000,
    };
    assert.equal(
      isCandidateSnapshotFresher(clearedFreshness, preClearStaleFreshness),
      false,
      'Pre-clear backup must NOT resurrect after explicit Owner clear'
    );

    // Creating a new order clears explicitOperationalClearAt again
    rotatedEngine.createOrderWithShoes('acc_admin', {
      customerName: 'Post Clear Customer',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'Puma')],
      billing: makeBilling(),
    });
    assert.equal(rotatedEngine.getExplicitOperationalClearAt(), 0);
  } finally {
    sourceEngine.close();
    rotatedEngine.close();
  }
});

test('TEST 34: 24-hour idle reopen & multi-restart SQLite WAL durability preserves all orders, expenses, and staff without reset', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes-24h-persist-'));
  const dbPath = path.join(tempDir, 'workshop-24h.db');

  try {
    // Session 1: Create operational data + expense and flush WAL cleanly before closing
    const boot1 = new ProductionQueueEngine(dbPath);
    const created = boot1.createOrderWithShoes('acc_admin', {
      customerName: 'Pelanggan 24 Jam',
      deadlineHours: 48,
      shoes: [makeShoe('REGLUE', 'Vans')],
      billing: makeBilling(120_000),
    });
    const firstStage = created.snapshot.assignments.find((a) => a.orderId === created.order.id && a.status === 'READY')!;
    boot1.claimStageTask({ actorId: 'acc_tek_01', assignmentId: firstStage.id });
    boot1.startStageTask({ actorId: 'acc_tek_01', assignmentId: firstStage.id });
    completeWithRequiredPhotos(boot1, 'acc_tek_01', firstStage.id, 'Selesai sebelum web ditutup');
    boot1.qcDecision({ actorId: 'acc_admin', assignmentId: firstStage.id, approved: true, notes: 'QC OK 24h' });

    const cp1 = boot1.checkpointDatabase();
    assert.equal(cp1.ok, true);
    const exportBeforeClose = boot1.exportSystemBackupPayload();
    boot1.closeGracefully();

    // Session 2: Simulate reopening after being closed/idle for 24 hours on the same persisted DB file
    const boot2 = new ProductionQueueEngine(dbPath);
    assert.equal(boot2.freshDatabaseOnBoot, false, 'Reopen pada DB yang sama tidak boleh dianggap database kosong');
    const snap2 = boot2.getFullSnapshot();
    assert.equal(snap2.orders.length, 1);
    assert.equal(snap2.orders[0]?.customerName, 'Pelanggan 24 Jam');
    assert.equal(snap2.earnings.length, 1);
    assert.equal(boot2.getExplicitOperationalClearAt(), 0);

    // Even if a backup/snapshot timestamp is 24 hours older than a fresh empty server, freshness check preserves it over empty boot
    const emptyEngine = new ProductionQueueEngine(':memory:');
    try {
      const emptyFreshness = emptyEngine.getSnapshotFreshness();
      const aged24hFreshness = computeSnapshotFreshness(
        exportBeforeClose.snapshot as unknown as Record<string, unknown>,
        {
          stateVersion: exportBeforeClose.snapshot.stateVersion,
          cloudRevision: exportBeforeClose.snapshot.cloudRevision,
          savedAt: Date.now() - 24 * 60 * 60 * 1000,
        }
      );
      assert.equal(
        isCandidateSnapshotFresher(emptyFreshness, aged24hFreshness),
        true,
        'Data berumur 24 jam tetap lebih prioritas dibanding boot kosong'
      );
    } finally {
      emptyEngine.close();
    }

    // Session 3: Verify another mutation + graceful close persists cleanly again
    boot2.createOrderWithShoes('acc_admin', {
      customerName: 'Pelanggan Hari Berikutnya',
      deadlineHours: 24,
      shoes: [makeShoe('DEEP_CLEAN', 'Converse')],
      billing: makeBilling(90_000),
    });
    boot2.closeGracefully();

    const boot3 = new ProductionQueueEngine(dbPath);
    assert.equal(boot3.getFullSnapshot().orders.length, 2);
    assert.equal(boot3.getFullSnapshot().shoes.length, 2);
    boot3.closeGracefully();
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('TEST 35: Local IndexedDB Drive staging outbox tracks pending push, preserves mid-upload edits, and resolves 2-way Drive sync direction', () => {
  const localEngine = new ProductionQueueEngine(':memory:');
  const remoteDriveEngine = new ProductionQueueEngine(':memory:');
  try {
    const r1 = localEngine.createOrderWithShoes('acc_admin', {
      customerName: 'Staging Order 1',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'Nike')],
      billing: makeBilling(120_000),
    });

    const makeVaultPayload = (
      snap: ReturnType<ProductionQueueEngine['getFullSnapshot']>,
      savedAt: number
    ): DurableVaultPayload => ({
      backupFormat: 'RESHOES_FULL_DB_V2',
      version: 2,
      savedAt,
      workshopName: snap.settings.shopName,
      stateVersion: snap.stateVersion,
      storageEpoch: snap.storageEpoch,
      cloudRevision: snap.cloudRevision,
      ordersCount: snap.orders.length,
      shoesCount: snap.shoes.length,
      snapshot: snap as unknown as PersistedState,
      pinRecords: [],
    });

    const t0 = Date.now() - 10_000;
    const payload1 = makeVaultPayload(r1.snapshot, t0);
    const staged1 = buildNextDriveStagingRecord(null, payload1, 'local_mutation');
    assert.equal(staged1.syncState, 'PENDING_DRIVE_PUSH');
    assert.equal(staged1.stagedRevision, 1);
    assert.equal(staged1.pendingChangesCount, 1);
    assert.equal(staged1.ordersCount, 1);

    // If Drive is still empty, bidirectional sync must push local IndexedDB staging to Drive
    const dirWhenDriveEmpty = resolveDriveSyncDirection({
      localPayload: staged1.payload,
      drivePayload: null,
      hasPendingLocalPush: true,
    });
    assert.equal(dirWhenDriveEmpty.direction, 'PUSH_LOCAL_TO_DRIVE');

    // Simulate another mutation arriving WHILE the push to Drive was in flight
    const r2 = localEngine.createOrderWithShoes('acc_admin', {
      customerName: 'Staging Order 2',
      deadlineHours: 24,
      shoes: [makeShoe('DEEP_CLEAN', 'Adidas')],
      billing: makeBilling(120_000),
    });
    const payload2 = makeVaultPayload(r2.snapshot, t0 + 2_000);
    const staged2 = buildNextDriveStagingRecord(staged1, payload2, 'local_mutation');
    assert.equal(staged2.stagedRevision, 2);
    assert.equal(staged2.pendingChangesCount, 2);

    // Finishing upload for stagedRevision 1 must NOT wipe PENDING_DRIVE_PUSH because revision 2 already arrived
    const afterRacePush = buildPushedDriveStagingRecord(
      staged2,
      1,
      {
        fileId: 'drive_file_123',
        name: 'reshoes-ssot-live-database.json',
        webViewLink: 'https://drive.google.com/file/d/drive_file_123/view',
        syncedAt: t0 + 2_500,
      },
      { markSynced: true }
    );
    assert.equal(afterRacePush.syncState, 'PENDING_DRIVE_PUSH');
    assert.equal(afterRacePush.driveFileId, 'drive_file_123');
    assert.ok(afterRacePush.pendingChangesCount >= 1);

    // Finishing upload for latest stagedRevision 2 transitions cleanly to SYNCED
    const afterLatestPush = buildPushedDriveStagingRecord(
      afterRacePush,
      2,
      {
        fileId: 'drive_file_123',
        name: 'reshoes-ssot-live-database.json',
        webViewLink: 'https://drive.google.com/file/d/drive_file_123/view',
        syncedAt: t0 + 3_000,
      },
      { markSynced: true }
    );
    assert.equal(afterLatestPush.syncState, 'SYNCED');
    assert.equal(afterLatestPush.pendingChangesCount, 0);

    // When another device updated Drive with a newer order and local staging is not ahead, sync pulls Drive -> local
    remoteDriveEngine.createOrderWithShoes('acc_admin', {
      customerName: 'Remote Device Order A',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'Puma')],
      billing: makeBilling(120_000),
    });
    remoteDriveEngine.createOrderWithShoes('acc_admin', {
      customerName: 'Remote Device Order B',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'Vans')],
      billing: makeBilling(120_000),
    });
    const remote3 = remoteDriveEngine.createOrderWithShoes('acc_admin', {
      customerName: 'Remote Device Order C',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'NB')],
      billing: makeBilling(120_000),
    });
    const remoteExport = {
      ...remoteDriveEngine.exportSystemBackupPayload(),
      exportedAt: t0 + 9_000,
      stateVersion: remote3.snapshot.stateVersion,
      cloudRevision: remote3.snapshot.cloudRevision + 10,
    };
    const dirWhenDriveNewer = resolveDriveSyncDirection({
      localPayload: afterLatestPush.payload,
      drivePayload: remoteExport as unknown as Record<string, unknown>,
      hasPendingLocalPush: false,
      driveModifiedTimeMs: t0 + 9_000,
    });
    assert.equal(dirWhenDriveNewer.direction, 'PULL_DRIVE_TO_LOCAL');

    // When both match identically, sync reports ALREADY_IN_SYNC
    const dirSame = resolveDriveSyncDirection({
      localPayload: afterLatestPush.payload,
      drivePayload: afterLatestPush.payload as unknown as Record<string, unknown>,
      hasPendingLocalPush: false,
      driveModifiedTimeMs: afterLatestPush.payload?.savedAt,
    });
    assert.equal(dirSame.direction, 'ALREADY_IN_SYNC');
  } finally {
    localEngine.close();
    remoteDriveEngine.close();
  }
});

test('TEST 36: Auto-backup guards reject empty databases and always select strictly newest populated snapshot', async () => {
  const emptyEngine = new ProductionQueueEngine(':memory:');
  const olderEngine = new ProductionQueueEngine(':memory:');
  const newerEngine = new ProductionQueueEngine(':memory:');

  const mirrorPath = path.resolve(process.cwd(), 'data', 'reshoes_ssot_live_mirror.json');
  const tmpMirrorPath = path.join(os.tmpdir(), 'reshoes_data', 'reshoes_ssot_live_mirror.json');
  const backupExistingMirror = (p: string): string | null => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null);
  const prevPrimaryMirror = backupExistingMirror(mirrorPath);
  const prevTmpMirror = backupExistingMirror(tmpMirrorPath);

  const restoreMirror = (p: string, content: string | null) => {
    if (content === null) {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } else {
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, content, 'utf8');
    }
  };

  try {
    if (fs.existsSync(mirrorPath)) fs.unlinkSync(mirrorPath);
    if (fs.existsSync(tmpMirrorPath)) fs.unlinkSync(tmpMirrorPath);

    const emptySnap = emptyEngine.getFullSnapshot();
    assert.equal(hasDurableSnapshotData(emptySnap as unknown as Record<string, unknown>), false);

    // 1. selectFreshestNonEmptyBackupCandidate returns null when all candidates are empty
    const onlyEmptySelected = selectFreshestNonEmptyBackupCandidate([
      {
        source: 'CLIENT_MEMORY',
        payload: { snapshot: emptySnap, stateVersion: 1, cloudRevision: 1, exportedAt: Date.now() },
      },
      { source: 'SERVER_SSOT', payload: emptyEngine.exportSystemBackupPayload() as unknown as Record<string, unknown> },
    ]);
    assert.equal(onlyEmptySelected, null);

    // 2. writeLocalSsotMirror refuses to create an empty mirror file even when none exists yet
    const emptyWriteRes = writeLocalSsotMirror(emptySnap, 'auto_1min_live_backup');
    assert.equal(emptyWriteRes.sizeBytes, 0);
    assert.equal(fs.existsSync(mirrorPath), false);
    assert.equal(readLocalSsotMirror().found, false);

    // 3. pushSupabaseBackup rejects empty database for automatic backup
    const emptySupaRes = await pushSupabaseBackup({
      workshopId: 'reshoes_main',
      label: 'auto_sync',
      appBuildTag: 'test',
      createdBy: 'Test',
      payload: emptyEngine.exportPortableBackup('acc_owner'),
    });
    assert.equal(emptySupaRes.ok, false);

    // 4. Populate olderEngine (1 order) and newerEngine (2 orders)
    const oldRes = olderEngine.createOrderWithShoes('acc_admin', {
      customerName: 'Older Customer',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'Nike')],
      billing: makeBilling(120_000),
    });

    newerEngine.createOrderWithShoes('acc_admin', {
      customerName: 'Newer Customer A',
      deadlineHours: 24,
      shoes: [makeShoe('REGLUE', 'Adidas')],
      billing: makeBilling(120_000),
    });
    const newRes = newerEngine.createOrderWithShoes('acc_admin', {
      customerName: 'Newer Customer B',
      deadlineHours: 24,
      shoes: [makeShoe('DEEP_CLEAN', 'New Balance')],
      billing: makeBilling(120_000),
    });

    // 5. selectFreshestNonEmptyBackupCandidate ignores empty client memory & older vault, picking strictly newest populated DB
    const freshest = selectFreshestNonEmptyBackupCandidate([
      {
        source: 'CLIENT_MEMORY',
        payload: { snapshot: emptySnap, stateVersion: 99, cloudRevision: 99, exportedAt: Date.now() },
      },
      {
        source: 'INDEXEDDB_VAULT',
        payload: {
          snapshot: oldRes.snapshot,
          stateVersion: oldRes.snapshot.stateVersion,
          cloudRevision: oldRes.snapshot.cloudRevision,
          savedAt: Date.now() - 5_000,
        },
      },
      {
        source: 'INDEXEDDB_STAGING',
        payload: {
          snapshot: newRes.snapshot,
          stateVersion: newRes.snapshot.stateVersion,
          cloudRevision: newRes.snapshot.cloudRevision,
          savedAt: Date.now(),
        },
      },
    ]);
    assert.ok(freshest);
    assert.equal(freshest.source, 'INDEXEDDB_STAGING');
    assert.equal(freshest.freshness.ordersCount, 2);

    // 6. writeLocalSsotMirror saves the newer mirror (2 orders) and refuses overwriting it with older (1 order) or empty DB
    const newerWriteRes = writeLocalSsotMirror(newRes.snapshot, 'auto_1min_live_backup');
    assert.ok(newerWriteRes.sizeBytes > 0);
    const staleOverwriteRes = writeLocalSsotMirror(oldRes.snapshot, 'auto_1min_live_backup');
    assert.equal(staleOverwriteRes.sizeBytes, 0);
    const emptyOverwriteRes = writeLocalSsotMirror(emptySnap, 'auto_1min_live_backup');
    assert.equal(emptyOverwriteRes.sizeBytes, 0);

    const mirrorAfter = readLocalSsotMirror();
    assert.equal(mirrorAfter.found, true);
    assert.equal(mirrorAfter.ordersCount, 2);
  } finally {
    restoreMirror(mirrorPath, prevPrimaryMirror);
    restoreMirror(tmpMirrorPath, prevTmpMirror);
    emptyEngine.close();
    olderEngine.close();
    newerEngine.close();
  }
});

test('TEST 37: Owner-only queue unlock reopens LOCKED sequential stages, WAITING >5 FIFO tasks, and HOLD shoes', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    // Create 6 REGLUE orders so pair #6 stage 0 is WAITING behind the 5-pair FIFO window,
    // and pair #1 stage > 0 is LOCKED behind stage 0.
    const createdShoes: Array<{ shoeId: string }> = [];
    for (let i = 0; i < 6; i += 1) {
      const res = engine.createOrderWithShoes('acc_admin', {
        customerName: `Customer ${i + 1}`,
        deadlineHours: 48,
        shoes: [makeShoe('REGLUE', `Nike ${i + 1}`)],
        billing: makeBilling(120_000),
      });
      createdShoes.push({ shoeId: res.shoes[0].id });
    }

    const snap1 = engine.getFullSnapshot();
    const adminMember = snap1.members.find((m) => m.active && m.role === 'ADMIN')!;
    const nonOwners = snap1.members.filter((m) => m.active && m.role !== 'OWNER');
    const techMember = snap1.members.find((m) => m.active && m.role === 'TECHNICIAN')!;
    assert.ok(adminMember && nonOwners.length >= 2 && techMember);
    const techObj =
      snap1.technicians.find((t) => t.id === techMember.linkedTechnicianId && t.active) ??
      snap1.technicians.find((t) => t.active)!;

    const firstShoeTasks = snap1.assignments
      .filter((a) => a.shoeId === createdShoes[0].shoeId)
      .sort((a, b) => a.stageOrder - b.stageOrder);
    assert.ok(firstShoeTasks.length >= 2);
    const lockedStage = firstShoeTasks[1];
    assert.equal(lockedStage.status, 'LOCKED');

    const sixthShoeStage0 = snap1.assignments
      .filter((a) => a.shoeId === createdShoes[5].shoeId)
      .sort((a, b) => a.stageOrder - b.stageOrder)[0];
    assert.equal(sixthShoeStage0.status, 'WAITING');

    // Hold shoe #6 first
    engine.supervisorHoldRelease({
      actorId: adminMember.id,
      shoeId: createdShoes[5].shoeId,
      queueStatus: 'HOLD',
      reason: 'Menunggu konfirmasi customer',
    });

    // Non-Owner roles (ADMIN, QC_INSPECTOR, TECHNICIAN) must be rejected with 403
    for (const nonOwner of nonOwners) {
      assert.throws(
        () =>
          engine.ownerUnlockQueueLock({
            actorId: nonOwner.id,
            assignmentId: lockedStage.id,
            reason: 'Unauthorized attempt',
          }),
        (err: unknown) => err instanceof QueueEngineError && err.statusCode === 403 && err.code === 'FORBIDDEN_OWNER_ONLY'
      );
    }

    // Owner unlocks sequential LOCKED stage on pair #1
    const unlockLockedRes = engine.ownerUnlockQueueLock({
      actorId: 'acc_owner',
      assignmentId: lockedStage.id,
      reason: 'Kerjakan paralel prioritas Owner',
    });
    const unlockedStageAfter = unlockLockedRes.assignments.find((a) => a.id === lockedStage.id);
    assert.ok(unlockedStageAfter);
    assert.equal(unlockedStageAfter.status, 'READY');
    assert.equal(unlockedStageAfter.ownerForceUnlocked, true);
    assert.equal(unlockedStageAfter.ownerUnlockedById, 'acc_owner');

    // Technician can now claim the Owner-unlocked stage even though prior stage is not APPROVED
    const claimLockedRes = engine.claimStageTask({
      actorId: techMember.id,
      assignmentId: lockedStage.id,
      technicianId: techObj.id,
    });
    assert.equal(claimLockedRes.assignment.status, 'CLAIMED');

    // Owner unlocks WAITING (>5 FIFO) & HOLD stage on pair #6
    const unlockWaitingRes = engine.ownerUnlockQueueLock({
      actorId: 'acc_owner',
      assignmentId: sixthShoeStage0.id,
      reason: 'Pelanggan sudah konfirmasi & VIP',
    });
    const sixthShoeAfter = unlockWaitingRes.shoes.find((s) => s.id === createdShoes[5].shoeId);
    const sixthTaskAfter = unlockWaitingRes.assignments.find((a) => a.id === sixthShoeStage0.id);
    assert.equal(sixthShoeAfter?.queueStatus, 'ACTIVE');
    assert.equal(sixthTaskAfter?.status, 'READY');
    assert.equal(sixthTaskAfter?.ownerForceUnlocked, true);

    // Technician can claim pair #6 stage 0 despite 5-pair FIFO window being full
    const claimSixthRes = engine.claimStageTask({
      actorId: techMember.id,
      assignmentId: sixthShoeStage0.id,
      technicianId: techObj.id,
    });
    assert.equal(claimSixthRes.assignment.status, 'CLAIMED');
  } finally {
    engine.close();
  }
});

test('TEST 17: Custom workflow template category, templateId binding, and percentage-based wage (Reglue Minor 40% dari harga)', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const now = Date.now();
    // Global policy remains TECHNICIAN_BASED (Rp20.000 flat) to verify per-template PERCENT_OF_PRICE still overrides cleanly
    const initSnap = engine.getFullSnapshot();
    assert.equal(initSnap.settings.wagePolicyMethod, 'TECHNICIAN_BASED');

    // 1. Create custom template "Reglue Minor" with custom categoryName & 40% wage split equally across 2 stages
    const reglueMinorTplId = 'tpl_reglue_minor_test';
    const afterTplSave = engine.saveServiceTemplate(
      'acc_owner',
      {
        id: reglueMinorTplId,
        code: 'REGLUE',
        categoryName: 'Reglue Minor',
        name: 'Reglue Minor',
        description: 'Reglue ringan dengan upah 40% dari harga layanan',
        wageCalculationMode: 'PERCENT_OF_PRICE',
        wagePricePct: 40,
        wagePctSplitMode: 'EQUAL',
        version: 1,
        active: true,
        stageConfigs: [
          {
            stageCode: 'CLEAN_PREP',
            name: 'Pembersihan & Amplas Ringan',
            description: 'Bersihkan area lem lepas',
            orderIndex: 0,
            tariffRp: 0,
            tariffPct: 20,
            estimatedMinutes: 20,
            requiredSkill: 'REGLUE',
            requirePhotoBefore: true,
            requirePhotoProcess: false,
            requirePhotoAfter: false,
            requireQc: false,
            active: true,
          },
          {
            stageCode: 'BOND_PRESS',
            name: 'Bonding & Pressing Minor',
            description: 'Lem dan press ulang bagian terlepas',
            orderIndex: 1,
            tariffRp: 0,
            tariffPct: 20,
            estimatedMinutes: 30,
            requiredSkill: 'REGLUE',
            requirePhotoBefore: false,
            requirePhotoProcess: false,
            requirePhotoAfter: true,
            requireQc: true,
            active: true,
          },
        ],
        createdAt: now,
        updatedAt: now,
      },
      true
    );

    const savedTpl = afterTplSave.templates.find((t) => t.id === reglueMinorTplId);
    assert.ok(savedTpl, 'Template Reglue Minor harus tersimpan');
    assert.equal(savedTpl.categoryName, 'Reglue Minor');
    assert.equal(savedTpl.wageCalculationMode, 'PERCENT_OF_PRICE');
    assert.equal(savedTpl.wagePricePct, 40);

    // 2. Bind a catalog item specifically to this templateId via syncNonQueueCollections
    const customCatItem = {
      catalogCode: 'REGLUE_MINOR_CAT',
      displayName: 'Reglue Minor',
      groupName: 'Reglue & Repair',
      financialCategory: 'REPAIR_STRUCTURAL' as const,
      workshopServiceCode: 'REGLUE' as const,
      templateId: reglueMinorTplId,
      defaultPosPriceRp: 100_000,
      defaultDirectMaterialCostRp: 15_000,
      inventoryUsageQty: 0,
      active: true,
      sortOrder: 99,
    };
    engine.syncNonQueueCollections('acc_owner', {
      catalogItems: [...afterTplSave.catalogItems, customCatItem],
    });

    // 3. Create POS order for Reglue Minor at Rp100.000 (40% = Rp40.000 total => Rp20.000 + Rp20.000)
    // Wait: test with Rp125.000 too? Even better, Rp110.000 => 40% = Rp44.000 (Rp22.000 + Rp22.000), clearly distinct from Rp20.000 flat!
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Pelanggan Reglue Minor',
      deadlineDays: 3,
      shoes: [
        {
          brand: 'Nike',
          model: 'Air Force 1',
          color: 'White',
          material: 'Leather',
          serviceCode: 'REGLUE',
          templateId: reglueMinorTplId,
          initialConditionNotes: 'Lem sol depan terbuka sedikit',
          serviceCatalogCode: 'REGLUE_MINOR_CAT',
          catalogDisplayName: 'Reglue Minor',
          financialCategory: 'REPAIR_STRUCTURAL',
          posPriceRp: 110_000,
          directMaterialCostRp: 15_000,
          inventoryUsageQty: 0,
        },
      ],
      billing: makeBilling(110_000),
    });

    const shoe = created.shoes[0];
    assert.equal(shoe.templateId, reglueMinorTplId, 'Sepatu harus terikat ke template Reglue Minor, bukan template REGLUE pertama');
    const shoeAssignments = created.snapshot.assignments
      .filter((a) => a.shoeId === shoe.id)
      .sort((a, b) => a.stageOrder - b.stageOrder);
    assert.equal(shoeAssignments.length, 2, 'Harus menggunakan 2 tahap dari template Reglue Minor (bukan 3 tahap Reglue standar)');
    assert.equal(shoeAssignments[0].wageSnapshotRp, 22_000);
    assert.equal(shoeAssignments[1].wageSnapshotRp, 22_000);
    assert.equal(shoeAssignments[0].wageSourceMode, 'PERCENT_OF_PRICE');
    assert.equal(shoeAssignments[0].wagePercentSnapshot, 20);

    // 4. Complete stage 0 (auto-QC) and stage 1 (QC Approve) and verify earnings match 40% (Rp44.000 total)
    engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: shoeAssignments[0].id });
    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: shoeAssignments[0].id });
    completeWithRequiredPhotos(engine, 'acc_tek_01', shoeAssignments[0].id, 'Prep selesai');

    // Stage 1 is now READY
    engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: shoeAssignments[1].id });
    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: shoeAssignments[1].id });
    completeWithRequiredPhotos(engine, 'acc_tek_01', shoeAssignments[1].id, 'Pressing selesai');
    const afterQc = engine.qcDecision({
      actorId: 'acc_admin',
      assignmentId: shoeAssignments[1].id,
      approved: true,
      notes: 'QC OK',
    });

    const shoeEarnings = afterQc.earnings.filter((e) => e.shoeId === shoe.id);
    assert.equal(shoeEarnings.length, 2);
    const totalEarnedRp = shoeEarnings.reduce((sum, e) => sum + e.amountRp, 0);
    assert.equal(totalEarnedRp, 44_000, 'Total upah teknisi wajib tepat 40% x Rp110.000 = Rp44.000');
    assert.ok(shoeEarnings.every((e) => e.wageMethod === 'PERCENTAGE_OF_PRICE'));

    // 5. Verify updating template percentage to 50% syncs unapproved active order assignments, leaving approved intact
    const order2 = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Pelanggan Sync Persen',
      deadlineDays: 3,
      shoes: [
        {
          brand: 'Vans',
          model: 'Old Skool',
          color: 'Black',
          material: 'Canvas',
          serviceCode: 'REGLUE',
          templateId: reglueMinorTplId,
          initialConditionNotes: 'Sidewall terkelupas',
          serviceCatalogCode: 'REGLUE_MINOR_CAT',
          catalogDisplayName: 'Reglue Minor',
          financialCategory: 'REPAIR_STRUCTURAL',
          posPriceRp: 100_000,
          directMaterialCostRp: 15_000,
          inventoryUsageQty: 0,
        },
      ],
      billing: makeBilling(100_000),
    });

    const updatedSnap = engine.saveServiceTemplate(
      'acc_owner',
      {
        ...savedTpl,
        wagePricePct: 50,
      },
      true
    );
    const order2Assignments = updatedSnap.assignments
      .filter((a) => a.shoeId === order2.shoes[0].id)
      .sort((a, b) => a.stageOrder - b.stageOrder);
    assert.equal(
      order2Assignments.reduce((s, a) => s + a.wageSnapshotRp, 0),
      50_000,
      'Sinkronisasi persentase 50% pada harga Rp100.000 harus menghasilkan total Rp50.000'
    );

    // 6. Delete custom template cleans up catalog templateId reference cleanly
    const afterDelSnap = engine.deleteServiceTemplate('acc_owner', reglueMinorTplId);
    assert.ok(!afterDelSnap.templates.some((t) => t.id === reglueMinorTplId));
    const catAfterDel = afterDelSnap.catalogItems.find((c) => c.catalogCode === 'REGLUE_MINOR_CAT');
    assert.equal(catAfterDel?.templateId ?? null, null);
  } finally {
    engine.close();
  }
});

test('TEST 40: Settingan Backup & Semua Foto Tanpa Terkecuali: photo inventory, checkpoint media_store mirror, full-photo export & chunked restore', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes-full-photo-backup-'));
  const dbPath = path.join(tmpDir, 'workshop.db');
  const engine = new ProductionQueueEngine(dbPath);
  const PNG_A = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const PNG_B = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  try {
    // 1. Update backupSettings via syncNonQueueCollections and verify normalization/clamping
    const initSnap = engine.getFullSnapshot();
    const afterSettings = engine.syncNonQueueCollections('acc_owner', {
      settings: {
        ...initSnap.settings,
        backupSettings: {
          includeAllPhotos: true,
          photoResolutionMode: 'ALL_VARIANTS',
          includeOrderAndWorkPhotos: true,
          includeFinanceReceipts: true,
          includeKasDapurAttachments: true,
          includeHrisAttendancePhotos: true,
          includePhotosInCheckpoint: true,
          includePhotosInDrive: true,
          includePhotosInSupabase: true,
          retentionCheckpointCount: 4,
          autoBackupIntervalMinutes: 10,
          updatedAt: Date.now(),
        },
      },
    });
    assert.equal(afterSettings.settings.backupSettings?.retentionCheckpointCount, 4);
    assert.equal(afterSettings.settings.backupSettings?.photoResolutionMode, 'ALL_VARIANTS');

    // 2. Seed all 4 photo categories without exception:
    // (a) OrderPhoto + WorkPhoto (distinct images so SHA256 dedup keeps 2 media assets)
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Pelanggan Backup Foto',
      deadlineDays: 3,
      shoes: [makeShoe('Nike', 'Dunk Low', 'DEEP_CLEAN', 120_000)],
      billing: makeBilling(120_000),
      initialPhotos: [
        {
          dataUrl: PNG_A,
          sizeBytes: 120,
          docType: 'ORDER_ENTRY',
          caption: 'Foto Order Masuk',
          targetShoeIndex: 0,
          isPrimary: true,
        },
      ],
    });
    const orderPhotoId = created.snapshot.orderPhotos[0].photoId!;
    const firstTask = created.snapshot.assignments.find((a) => a.shoeId === created.shoes[0].id)!;
    engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: firstTask.id });
    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: firstTask.id });
    const afterWorkPhoto = engine.uploadWorkPhoto({
      actorId: 'acc_tek_01',
      assignmentId: firstTask.id,
      photoType: 'BEFORE',
      imageDataUrl: PNG_B,
      caption: 'Foto Before Teknisi',
    });
    const workPhotoId = afterWorkPhoto.workPhotos[0].photoId!;

    // (b) Finance receipts (PayrollPayment + OPEX)
    // (c) Kas Dapur attachment + (d) HRIS attendance selfie via syncNonQueueCollections / SQLite tables
    const now = Date.now();
    engine.syncNonQueueCollections('acc_owner', {
      payrollPayments: [
        {
          id: 'pp_bkp_1',
          payrollId: 'pr_bkp_1',
          technicianId: 'acc_tek_01',
          technicianName: 'Teknisi 1',
          periodMonth: '2026-12',
          amountRp: 50_000,
          paidAt: now,
          paymentMethod: 'TRANSFER',
          receiptImageDataUrl: PNG_A,
          paidById: 'acc_owner',
          paidByName: 'Owner',
          createdAt: now,
        },
      ],
      operatingExpenses: [
        {
          id: 'opex_bkp_1',
          expenseDateMillis: now,
          categoryCode: 'OTHER',
          categoryName: 'Lainnya',
          title: 'Beli Sabun Uji',
          amountRp: 25_000,
          paymentMethod: 'CASH',
          receiptImageDataUrl: PNG_B,
          status: 'RECORDED',
          createdById: 'acc_owner',
          createdByName: 'Owner',
          createdAt: now,
          updatedAt: now,
        },
      ],
    });

    const hrisSeed = {
      attendanceRecords: [
        {
          id: 'att_bkp_1',
          memberId: 'acc_tek_01',
          memberName: 'Teknisi 1',
          memberRole: 'TECHNICIAN' as const,
          attendanceDate: '2026-12-18',
          scheduleId: 'sched_default',
          scheduleName: 'Reguler',
          scheduledStartTime: '09:00',
          scheduledEndTime: '17:00',
          checkInTime: now,
          checkOutTime: null,
          checkInServerOffsetSec: 0,
          attendanceStatus: 'PRESENT' as const,
          approvalStatus: 'APPROVED' as const,
          lateMinutes: 0,
          graceMinutesApplied: 15,
          penaltyRateVersion: 1,
          checkInLat: null,
          checkInLng: null,
          checkInAccuracyM: null,
          checkInDistanceM: null,
          checkInGpsStatus: 'VALID' as const,
          checkInSuspicionLevel: 'LOW' as const,
          checkInSuspicionReasons: [],
          checkInMockFlag: false,
          checkInPhotoDataUrl: PNG_A,
          missingCheckOutFlag: false,
          isPeriodLocked: false,
          createdAt: now,
          updatedAt: now,
        },
      ],
      kasDapurAttachments: [
        {
          id: 'kda_bkp_1',
          transactionId: null,
          expenseRequestId: 'kdr_bkp_1',
          fileName: 'nota-kas.png',
          mimeType: 'image/png',
          sizeBytes: 120,
          dataUrl: PNG_B,
          uploadedById: 'acc_admin',
          uploadedByName: 'Admin',
          createdAt: now,
        },
      ],
    };
    engine.restoreSystemBackupPayload(
      {
        snapshot: {
          ...engine.getFullSnapshot(),
          ...hrisSeed,
        },
      },
      'Test Seed HRIS & Kas Attachments'
    );

    // 3. Verify photo inventory counts all categories
    const dbInfo = engine.getDatabasePersistenceInfo('acc_owner');
    assert.equal(dbInfo.photoInventory.orderPhotosCount, 1);
    assert.equal(dbInfo.photoInventory.workPhotosCount, 1);
    assert.equal(dbInfo.photoInventory.payrollReceiptsCount, 1);
    assert.equal(dbInfo.photoInventory.opexReceiptsCount, 1);
    assert.equal(dbInfo.photoInventory.kasDapurAttachmentsCount, 1);
    assert.equal(dbInfo.photoInventory.hrisSelfiesCount, 1);
    assert.equal(dbInfo.photoInventory.totalPhotosCount, 6);
    assert.ok(dbInfo.photoInventory.mediaAssetsCount >= 2);

    // 4. Create checkpoint and verify media_store mirror directory exists
    const cp = engine.createManualBackupCheckpoint('acc_owner');
    assert.ok(cp.backupFile, 'Checkpoint file harus dibuat');
    assert.ok((cp.info.mediaBackupsCount ?? 0) >= 1, 'Folder *_media harus ikut tersimpan');

    // 5. Export full-photo backup and verify mediaPayloads + manifest
    const exported = engine.exportPortableBackup('acc_owner');
    assert.equal(exported.backupManifest.includePhotos, true);
    assert.equal(exported.backupManifest.photoResolutionMode, 'ALL_VARIANTS');
    assert.ok(exported.mediaPayloads && exported.mediaPayloads.length >= 2);
    assert.equal(exported.snapshot.payrollPayments[0].receiptImageDataUrl, PNG_A);
    assert.equal(exported.snapshot.operatingExpenses[0].receiptImageDataUrl, PNG_B);
    assert.equal(exported.snapshot.kasDapurAttachments[0].dataUrl, PNG_B);
    assert.equal(exported.snapshot.attendanceRecords[0].checkInPhotoDataUrl, PNG_A);

    // 6. Full restore into a brand new SQLite engine + media_store
    const restoreDir = path.join(tmpDir, 'restored');
    const restoredDbPath = path.join(restoreDir, 'workshop.db');
    const restoredEngine = new ProductionQueueEngine(restoredDbPath);
    try {
      restoredEngine.restoreSystemBackupPayload(exported, 'Test Full Photo Restore');
      const rInfo = restoredEngine.getDatabasePersistenceInfo('acc_owner');
      assert.equal(rInfo.photoInventory.totalPhotosCount, 6);
      assert.ok(restoredEngine.getMediaBinaryForMember('acc_owner', orderPhotoId, 'ORIGINAL'));
      assert.ok(restoredEngine.getMediaBinaryForMember('acc_owner', workPhotoId, 'MEDIUM'));

      // 7. Chunked restore via splitBackupPayloadIntoHttpChunks + appendBackupPayloadSlice
      const chunkedDir = path.join(tmpDir, 'chunked');
      const chunkedEngine = new ProductionQueueEngine(path.join(chunkedDir, 'workshop.db'));
      try {
        const plan = splitBackupPayloadIntoHttpChunks(exported, 600);
        assert.ok(plan.appendSlices.length >= 1, 'Payload harus terpecah menjadi beberapa slice');
        chunkedEngine.restoreSystemBackupPayload(
          chunkedEngine.normalizePortablePayload(plan.basePayload),
          'Test Chunked Base Restore'
        );
        for (const slice of plan.appendSlices) {
          chunkedEngine.appendBackupPayloadSlice('acc_owner', slice);
        }
        const cInfo = chunkedEngine.getDatabasePersistenceInfo('acc_owner');
        assert.equal(cInfo.photoInventory.totalPhotosCount, 6);
        assert.ok(chunkedEngine.getMediaBinaryForMember('acc_owner', orderPhotoId, 'ORIGINAL'));
        assert.ok(chunkedEngine.getMediaBinaryForMember('acc_owner', workPhotoId, 'MEDIUM'));
      } finally {
        chunkedEngine.close();
      }

      // 8. forceAll overrides disabled backupSettings checkboxes & exports ALL categories + settings + dataCounts
      const rSnapBefore = restoredEngine.getFullSnapshot();
      restoredEngine.syncNonQueueCollections('acc_owner', {
        settings: {
          ...rSnapBefore.settings,
          backupSettings: {
            ...restoredEngine.getResolvedBackupSettings(),
            includeAllPhotos: false,
            includeOrderAndWorkPhotos: false,
            includeFinanceReceipts: false,
            includeKasDapurAttachments: false,
            includeHrisAttendancePhotos: false,
          },
        },
      });
      const dataOnlyBackup = restoredEngine.exportPortableBackup('acc_owner', { includePhotos: false });
      assert.equal(dataOnlyBackup.backupManifest.includePhotos, false);
      assert.equal(dataOnlyBackup.backupManifest.categoriesIncluded.orderAndWorkPhotos, false);

      // Data-only restore must NOT wipe existing media binaries
      restoredEngine.restoreSystemBackupPayload(dataOnlyBackup, 'Test Data Only Safe Restore');
      assert.ok(restoredEngine.getMediaBinaryForMember('acc_owner', orderPhotoId, 'ORIGINAL'));

      const forcedFull = restoredEngine.exportPortableBackup('acc_owner', { forceAll: true });
      assert.equal(forcedFull.backupManifest.forceAll, true);
      assert.equal(forcedFull.backupManifest.includePhotos, true);
      assert.equal(forcedFull.backupManifest.photoResolutionMode, 'ALL_VARIANTS');
      assert.equal(forcedFull.backupManifest.categoriesIncluded.orderAndWorkPhotos, true);
      assert.equal(forcedFull.backupManifest.categoriesIncluded.financeReceipts, true);
      assert.equal(forcedFull.backupManifest.categoriesIncluded.kasDapurAttachments, true);
      assert.equal(forcedFull.backupManifest.categoriesIncluded.hrisAttendancePhotos, true);
      assert.ok(forcedFull.backupManifest.dataCounts && forcedFull.backupManifest.dataCounts.settingsIncluded);
      assert.ok(forcedFull.mediaPayloads && forcedFull.mediaPayloads.length >= 2);
      assert.equal(forcedFull.snapshot.payrollPayments[0].receiptImageDataUrl, PNG_A);
      assert.equal(forcedFull.snapshot.operatingExpenses[0].receiptImageDataUrl, PNG_B);
      assert.equal(forcedFull.snapshot.kasDapurAttachments[0].dataUrl, PNG_B);
      assert.equal(forcedFull.snapshot.attendanceRecords[0].checkInPhotoDataUrl, PNG_A);
    } finally {
      restoredEngine.close();
    }
  } finally {
    engine.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('TEST 41: getPublicOrderTracking reads real SQLite orders, shoes, and work_assignments without exposing customer PII or prices', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Budi Rahasia',
      customerPhone: '081234567890',
      deadlineHours: 48,
      shoes: [makeShoe('REGLUE', 'Nike Air Force')],
      billing: makeBilling(100_000),
      initialPhotos: [{ docType: 'BEFORE', dataUrl: SAMPLE_PHOTO, sizeBytes: 128 }],
    });

    const exact = engine.getPublicOrderTracking(created.order.orderNumber);
    assert.ok(exact, 'Exact order number must resolve from SQLite tables');
    assert.equal(exact.orderNumber, created.order.orderNumber);
    assert.equal(exact.totalShoes, 1);
    assert.equal(exact.completedShoes, 0);
    assert.equal(exact.shoes.length, 1);
    assert.equal(exact.shoes[0]?.brand, 'Nike Air Force');
    assert.ok((exact.shoes[0]?.stages.length ?? 0) >= 1);

    // Lowercase + optional '#' prefix + surrounding spaces must also resolve
    const normalized = engine.getPublicOrderTracking(`  #${created.order.orderNumber.toLowerCase()}  `);
    assert.ok(normalized);
    assert.equal(normalized.orderNumber, created.order.orderNumber);

    // Ensure zero PII, billing totals, or photo payloads leak into public tracking response
    const serialized = JSON.stringify(exact);
    assert.equal(serialized.includes('Budi Rahasia'), false);
    assert.equal(serialized.includes('081234567890'), false);
    assert.equal(serialized.includes('totalBillRp'), false);
    assert.equal(serialized.includes('amountPaidRp'), false);
    assert.equal(serialized.includes('data:image/'), false);

    // Missing or invalid order numbers must safely return null
    assert.equal(engine.getPublicOrderTracking('ORD-9999'), null);
    assert.equal(engine.getPublicOrderTracking('   '), null);
  } finally {
    engine.close();
  }
});

test('TEST 42: updateOrderDetails allows adding brand-new shoes into an existing or completed order and recalculates billing, queue, and customer totals', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    // 1. Create initial order with 1 pair and pay in full
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Rina Edit Tambah',
      customerPhone: '081299998888',
      deadlineDays: 3,
      shoes: [makeShoe('DEEP_CLEAN', 'Nike')],
      billing: makeBilling(120_000),
    });

    const firstShoe = created.shoes[0];
    assert.equal(created.order.totalShoes, 1);
    assert.equal(created.order.paymentStatus, 'PAID');

    // Complete all stages of first shoe so order becomes COMPLETED
    const firstStages = created.snapshot.assignments
      .filter((a) => a.shoeId === firstShoe.id)
      .sort((a, b) => a.stageOrder - b.stageOrder);
    for (const stg of firstStages) {
      const liveSnap = engine.getFullSnapshot();
      const liveStg = liveSnap.assignments.find((a) => a.id === stg.id)!;
      assert.equal(liveStg.status, 'READY');
      engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: liveStg.id });
      engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: liveStg.id });
      completeWithRequiredPhotos(engine, 'acc_tek_01', liveStg.id, 'Selesai');
      if (liveStg.requireQc) {
        engine.qcDecision({ actorId: 'acc_admin', assignmentId: liveStg.id, approved: true, notes: 'OK' });
      }
    }

    const beforeAddSnap = engine.getFullSnapshot();
    const completedOrder = beforeAddSnap.orders.find((o) => o.id === created.order.id)!;
    assert.equal(completedOrder.status, 'COMPLETED');

    // 2. Reject blank brand on newShoes
    assert.throws(
      () =>
        engine.updateOrderDetails('acc_admin', created.order.id, {
          customerName: 'Rina Edit Tambah',
          newShoes: [{ ...makeShoe('REGLUE', 'Adidas'), brand: '   ' }],
        }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'INVALID_SHOE'
    );

    // 3. Add a brand-new pair (Reglue Rp100.000) inside Edit Order
    const addedShoeInput: NewShoeInput = {
      ...makeShoe('REGLUE', 'New Balance'),
      model: '550',
      color: 'Green White',
      posPriceRp: 100_000,
      directMaterialCostRp: 20_000,
    };
    const afterAddSnap = engine.updateOrderDetails('acc_admin', created.order.id, {
      customerName: 'Rina Edit Tambah',
      customerPhone: '081299998888',
      newShoes: [addedShoeInput],
    });

    const updatedOrder = afterAddSnap.orders.find((o) => o.id === created.order.id)!;
    assert.equal(updatedOrder.totalShoes, 2, 'totalShoes harus bertambah menjadi 2');
    assert.equal(updatedOrder.posSubtotalRp, 220_000);
    assert.equal(updatedOrder.totalBillRp, 220_000);
    assert.equal(updatedOrder.paymentStatus, 'DP', 'Karena sudah bayar 120rb dari total 220rb, status bayar berubah ke DP/sebagian');
    assert.equal(updatedOrder.status, 'IN_PROGRESS', 'Order COMPLETED yang ditambah sepatu baru harus kembali aktif');

    const orderShoes = afterAddSnap.shoes
      .filter((s) => s.orderId === created.order.id)
      .sort((a, b) => a.globalQueueSeq - b.globalQueueSeq);
    assert.equal(orderShoes.length, 2);
    assert.notEqual(orderShoes[0].shoeCode, orderShoes[1].shoeCode);
    assert.equal(orderShoes[1].brand, 'New Balance');
    assert.equal(orderShoes[1].status, 'WAITING');

    const newShoeAssignments = afterAddSnap.assignments
      .filter((a) => a.shoeId === orderShoes[1].id)
      .sort((a, b) => a.stageOrder - b.stageOrder);
    assert.ok(newShoeAssignments.length >= 2, 'Sepatu baru wajib memiliki tahapan antrean');
    assert.equal(newShoeAssignments[0].status, 'READY', 'Tahap pertama sepatu baru harus masuk antrean READY');
    assert.equal(newShoeAssignments[1].status, 'LOCKED', 'Tahap berikutnya tetap LOCKED');

    const customer = afterAddSnap.customers.find((c) => c.id === updatedOrder.customerId)!;
    assert.equal(customer.totalPairs, 2);
    assert.equal(customer.totalSpentRp, 220_000);
  } finally {
    engine.close();
  }
});

test('TEST 43: Monthly per-shoe & per-stage technician report and PDF bytes list every pair, technician team, and individual stage without truncation', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Dian Workshop Audit',
      deadlineDays: 3,
      shoes: [
        { ...makeShoe('REGLUE', 'Vans'), model: 'Sk8-Hi', color: 'Black' },
        { ...makeShoe('DEEP_CLEAN', 'Converse'), model: 'Chuck 70', color: 'Cream' },
      ],
      billing: makeBilling(220_000),
    });

    const vansShoe = created.shoes[0];
    const vansStages = created.snapshot.assignments
      .filter((a) => a.shoeId === vansShoe.id)
      .sort((a, b) => a.stageOrder - b.stageOrder);
    assert.ok(vansStages.length >= 2);

    // Stage 0 worked by Teknisi 1 (acc_tek_01), Stage 1 worked by Teknisi 4 (acc_tek_04, Multi-Service Specialist with REGLUE)
    engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: vansStages[0].id });
    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: vansStages[0].id });
    completeWithRequiredPhotos(engine, 'acc_tek_01', vansStages[0].id, 'Prep beres');
    if (vansStages[0].requireQc) {
      engine.qcDecision({ actorId: 'acc_owner', assignmentId: vansStages[0].id, approved: true, notes: 'Bagus' });
    }

    const midSnap = engine.getFullSnapshot();
    const stage1 = midSnap.assignments.find((a) => a.id === vansStages[1].id)!;
    engine.claimStageTask({ actorId: 'acc_tek_04', assignmentId: stage1.id });
    engine.startStageTask({ actorId: 'acc_tek_04', assignmentId: stage1.id });

    const finalSnap = engine.getFullSnapshot();
    const d = new Date(vansShoe.createdAt);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

    const report = buildMonthlyShoeProductionReport({
      monthKey,
      orders: finalSnap.orders,
      shoes: finalSnap.shoes,
      assignments: finalSnap.assignments,
      qcInspections: finalSnap.qcInspections,
    });

    assert.equal(report.totalShoes, 2);
    const vansRow = report.shoes.find((s) => s.shoeId === vansShoe.id)!;
    assert.ok(vansRow, 'Sepatu Vans harus muncul di laporan bulanan');
    assert.equal(vansRow.stages.length, vansStages.length);

    const tek1Name = finalSnap.technicians.find((t) => t.linkedAccountId === 'acc_tek_01')!.name;
    const tek2Name = finalSnap.technicians.find((t) => t.linkedAccountId === 'acc_tek_04')!.name;
    assert.equal(vansRow.stages[0].technicianName, tek1Name);
    assert.equal(vansRow.stages[1].technicianName, tek2Name);
    assert.ok(vansRow.techniciansInvolved.includes(tek1Name));
    assert.ok(vansRow.techniciansInvolved.includes(tek2Name));

    const pdfBytes = buildMonthlyShoeProductionPdfBytes({
      report,
      shopName: 'ReShoes Banjarbaru',
      generatedBy: 'Owner Uji',
    });
    const pdfText = new TextDecoder().decode(pdfBytes);
    assert.ok(pdfText.startsWith('%PDF-1.4'), 'Output wajib berupa header PDF 1.4 yang valid');
    assert.ok(pdfText.includes('%%EOF'), 'Output PDF wajib lengkap hingga %%EOF');
    const unescapedPdfText = pdfText.replace(/\\\(/g, '(').replace(/\\\)/g, ')').replace(/\\\\/g, '\\');
    assert.ok(unescapedPdfText.includes(vansShoe.shoeCode), 'Kode sepatu wajib tercantum di PDF');
    assert.ok(unescapedPdfText.includes(tek1Name), 'Nama teknisi tahap 1 wajib tercantum utuh di PDF');
    assert.ok(unescapedPdfText.includes(tek2Name), 'Nama teknisi tahap 2 wajib tercantum utuh di PDF');
    assert.ok(unescapedPdfText.includes(vansRow.stages[0].stageName.slice(0, 15)), 'Nama tahapan 1 wajib tercantum di PDF');
    assert.ok(unescapedPdfText.includes(vansRow.stages[1].stageName.slice(0, 15)), 'Nama tahapan 2 wajib tercantum di PDF');
  } finally {
    engine.close();
  }
});

test('TEST 44: Harga Belum Ditentukan khusus order Mitra B2B (guard DP/bayar, receipt/WA, & penetapan harga)', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    // 1. CUSTOMER order must ignore pricePending
    const custOrderRes = engine.createOrderWithShoes('acc_owner', {
      customerName: 'Raka Retail',
      customerPhone: '081200001111',
      deadlineHours: 48,
      shoes: [
        {
          brand: 'Nike',
          model: 'AF1',
          color: 'White',
          material: 'Leather',
          serviceCode: 'DEEP_CLEAN',
          initialConditionNotes: '',
          serviceCatalogCode: 'DEEP_CLEANING_REGULER',
          catalogDisplayName: 'Deep Clean',
          financialCategory: 'DEEP_CLEANING',
          posPriceRp: 65000,
          directMaterialCostRp: 5000,
          inventoryUsageQty: 0,
        },
      ],
      billing: {
        entityType: 'CUSTOMER',
        expressFeeRp: 0,
        deliveryFeeRp: 0,
        discountRp: 0,
        amountPaidRp: 0,
        pricePending: true,
        paymentMethod: 'QRIS',
        orderSource: 'POS_COUNTER',
      },
    });
    assert.equal(Boolean(custOrderRes.order.pricePending), false, 'Order retail tidak boleh memakai harga belum ditentukan');
    assert.equal(custOrderRes.order.totalBillRp, 65000);

    // 2. PARTNER order with pricePending=true and payment > 0 must be rejected
    assert.throws(
      () =>
        engine.createOrderWithShoes('acc_owner', {
          customerName: 'Mitra Shoes Corner',
          customerPhone: '081299998888',
          deadlineHours: 48,
          shoes: [
            {
              brand: 'Adidas',
              model: 'Samba',
              color: 'Black',
              material: 'Suede',
              serviceCode: 'REGLUE',
              initialConditionNotes: 'Sol lepas',
              serviceCatalogCode: 'REGLUE_FULL',
              catalogDisplayName: 'Reglue Full',
              financialCategory: 'REPAIR_STRUCTURAL',
              posPriceRp: 120000,
              directMaterialCostRp: 15000,
              inventoryUsageQty: 0,
            },
          ],
          billing: {
            entityType: 'PARTNER',
            expressFeeRp: 0,
            deliveryFeeRp: 0,
            discountRp: 0,
            amountPaidRp: 50000,
            pricePending: true,
            paymentMethod: 'Transfer Bank',
            orderSource: 'B2B',
          },
        }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'PRICE_PENDING_NO_PAYMENT'
    );

    // 3. Valid PARTNER order with pricePending=true
    const partnerOrderRes = engine.createOrderWithShoes('acc_owner', {
      customerName: 'Mitra Shoes Corner',
      customerPhone: '081299998888',
      deadlineHours: 72,
      shoes: [
        {
          brand: 'Adidas',
          model: 'Samba',
          color: 'Black',
          material: 'Suede',
          serviceCode: 'REGLUE',
          initialConditionNotes: 'Menunggu estimasi bongkar sol',
          serviceCatalogCode: 'REGLUE_FULL',
          catalogDisplayName: 'Reglue Full',
          financialCategory: 'REPAIR_STRUCTURAL',
          posPriceRp: 120000,
          directMaterialCostRp: 15000,
          inventoryUsageQty: 0,
        },
      ],
      billing: {
        entityType: 'PARTNER',
        partnerOrderNumber: 'PO-MTR-009',
        expressFeeRp: 10000,
        deliveryFeeRp: 0,
        discountRp: 0,
        amountPaidRp: 0,
        pricePending: true,
        paymentMethod: 'Transfer Bank',
        orderSource: 'B2B',
      },
    });
    const pOrder = partnerOrderRes.order;
    const pShoe = partnerOrderRes.shoes[0];
    assert.equal(pOrder.pricePending, true);
    assert.equal(pOrder.posSubtotalRp, 0);
    assert.equal(pOrder.totalBillRp, 0);
    assert.equal(pShoe.pricePending, true);
    assert.equal(pShoe.posPriceRp, 0);

    // 4. Cannot record payment while pricePending
    assert.throws(
      () => engine.recordPosPayment('acc_owner', pOrder.id, 10000, 'Transfer Bank'),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'PRICE_PENDING'
    );

    // 5. WA & Receipt text must say Belum Ditentukan and NEVER LUNAS
    const waMsg = buildPickupReadyWhatsAppMessage(pOrder, partnerOrderRes.shoes, 'ReShoes Banjarbaru');
    assert.ok(waMsg.includes('BELUM DITENTUKAN'));
    assert.ok(!waMsg.includes('*LUNAS*'));

    const receiptText = buildPlainTextReceipt(
      pOrder,
      partnerOrderRes.shoes,
      {
        id: 'printer_test',
        connectionType: 'BROWSER',
        printerDeviceLabel: 'Test Thermal',
        paperWidthMm: 58,
        fontSize: 'NORMAL',
        marginMm: 2,
        lineSpacingPx: 2,
        copies: 1,
        businessName: 'ReShoes Banjarbaru',
        tagline: 'Refresh Your Shoes',
        addressContact: 'Banjarbaru • 0812',
        receiptTitle: 'NOTA WORKSHOP',
        policyNotes: '',
        closingMessage: '',
        showLogo: false,
      },
      'Owner'
    );
    assert.ok(receiptText.includes('Belum Ditentukan'));

    const partnerDoc = buildPartnerDocumentText({
      docType: 'INVOICE',
      order: pOrder,
      shoes: partnerOrderRes.shoes,
      transactions: [],
      cashierName: 'Owner',
    });
    assert.ok(partnerDoc.includes('Belum Ditentukan'));

    // 6. Set real price via updateOrderDetails (pricePending: false) -> allows payment
    const updatedSnap = engine.updateOrderDetails('acc_owner', pOrder.id, {
      entityType: 'PARTNER',
      customerName: 'Mitra Shoes Corner',
      customerPhone: '081299998888',
      pricePending: false,
      expressFeeRp: 0,
      deliveryFeeRp: 0,
      discountRp: 0,
      shoes: [
        {
          id: pShoe.id,
          brand: pShoe.brand,
          model: pShoe.model,
          color: pShoe.color,
          material: pShoe.material,
          posPriceRp: 110000,
          directMaterialCostRp: 15000,
        },
      ],
    });
    const resolvedOrder = updatedSnap.orders.find((o) => o.id === pOrder.id)!;
    const resolvedShoe = updatedSnap.shoes.find((s) => s.id === pShoe.id)!;
    assert.equal(resolvedOrder.pricePending, false);
    assert.equal(resolvedOrder.totalBillRp, 110000);
    assert.equal(resolvedShoe.pricePending, false);
    assert.equal(resolvedShoe.posPriceRp, 110000);

    const paidSnap = engine.recordPosPayment('acc_owner', pOrder.id, 110000, 'Transfer Bank');
    const paidOrder = paidSnap.orders.find((o) => o.id === pOrder.id)!;
    assert.equal(paidOrder.paymentStatus, 'PAID');
    assert.equal(paidOrder.amountPaidRp, 110000);
  } finally {
    engine.close();
  }
});






