import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { ProductionQueueEngine, QueueEngineError } from '../server/queueEngine.ts';
import type { NewShoeInput, PosOrderBillingInput } from '../src/types/models.ts';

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

test('TEST 1, 2, 3, 5: FIFO ordering, FIFO lock rejection, progression to Bonding & next shoe unlock, and sequential stage lock', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const baseTime = Date.UTC(2026, 5, 1, 8, 0, 0);
    // TEST 1: RS-001 enters 08:00, RS-002 enters 08:15
    const o1 = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Customer Satu',
      deadlineHours: 24,
      createdAtOverride: baseTime,
      shoes: [makeShoe('REGLUE', 'Nike')],
      billing: makeBilling(),
    });
    const o2 = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Customer Dua',
      deadlineHours: 24,
      createdAtOverride: baseTime + 15 * 60_000,
      shoes: [makeShoe('REGLUE', 'Vans')],
      billing: makeBilling(),
    });

    const snap = engine.getFullSnapshot();
    const s1 = snap.shoes.find((s) => s.orderId === o1.order.id)!;
    const s2 = snap.shoes.find((s) => s.orderId === o2.order.id)!;
    assert.ok((s1.globalQueueSeq ?? 0) < (s2.globalQueueSeq ?? 0), 'RS-001 wajib memiliki globalQueueSeq lebih kecil dari RS-002');

    const buffing1 = snap.assignments.find((a) => a.shoeId === s1.id && a.stageCode === 'BUFFING')!;
    const bonding1 = snap.assignments.find((a) => a.shoeId === s1.id && a.stageCode === 'BONDING')!;
    const buffing2 = snap.assignments.find((a) => a.shoeId === s2.id && a.stageCode === 'BUFFING')!;

    assert.equal(buffing1.queueNumber, 1);
    assert.equal(buffing1.status, 'READY', 'Head-of-line RS-001 Buffing harus READY');
    assert.equal(buffing2.queueNumber, 2);
    assert.equal(buffing2.status, 'WAITING', 'RS-002 Buffing wajib WAITING karena terkunci di belakang RS-001');
    assert.equal(bonding1.status, 'LOCKED', 'RS-001 Bonding wajib LOCKED sebelum Buffing selesai');

    // TEST 2: Teknisi mencoba mengambil RS-002 ketika RS-001 masih READY
    assert.throws(
      () => engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: buffing2.id }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'FIFO_VIOLATION'
    );

    // TEST 5: Teknisi mencoba mengambil Bonding RS-001 sebelum Buffing selesai
    assert.throws(
      () => engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: bonding1.id }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'PREVIOUS_STAGE_INCOMPLETE'
    );

    // TEST 3: RS-001 klaim Buffing -> RS-002 menjadi head-of-line READY di Buffing;
    // lalu RS-001 selesai Buffing + QC Approved -> Bonding RS-001 terbuka READY
    engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: buffing1.id });
    const afterClaimSnap = engine.getFullSnapshot();
    const buffing2AfterClaim = afterClaimSnap.assignments.find((a) => a.id === buffing2.id)!;
    assert.equal(buffing2AfterClaim.status, 'READY', 'RS-002 Buffing terbuka READY sesuai antrean setelah RS-001 diklaim');

    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: buffing1.id });
    completeWithRequiredPhotos(engine, 'acc_tek_01', buffing1.id, 'Buffing bersih merata.');
    const afterQcSnap = engine.qcDecision({
      actorId: 'acc_admin',
      assignmentId: buffing1.id,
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

test('TEST 7 & Exception HOLD: Supervisor override logs reason/actor/history, and HOLD skips blocked order without deadlocking FIFO', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const t0 = Date.UTC(2026, 5, 1, 9, 0, 0);
    const o1 = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Order A',
      deadlineHours: 24,
      createdAtOverride: t0,
      shoes: [makeShoe('REGLUE', 'Reebok')],
      billing: makeBilling(),
    });
    const o2 = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Order B',
      deadlineHours: 24,
      createdAtOverride: t0 + 60_000,
      shoes: [makeShoe('REGLUE', 'Converse')],
      billing: makeBilling(),
    });

    const snap0 = engine.getFullSnapshot();
    const shoe1 = snap0.shoes.find((s) => s.orderId === o1.order.id)!;
    const buff1 = snap0.assignments.find((a) => a.orderId === o1.order.id && a.stageCode === 'BUFFING')!;
    const buff2 = snap0.assignments.find((a) => a.orderId === o2.order.id && a.stageCode === 'BUFFING')!;

    // Override requires reason
    assert.throws(
      () => engine.supervisorOverrideQueue({ actorId: 'acc_owner', assignmentId: buff2.id, newQueueNumber: 1, reason: '' }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'REASON_REQUIRED'
    );

    // Technician cannot override
    assert.throws(
      () => engine.supervisorOverrideQueue({ actorId: 'acc_tek_01', assignmentId: buff2.id, newQueueNumber: 1, reason: 'Urgent' }),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'FORBIDDEN_SUPERVISOR_ONLY'
    );

    // Owner promotes Order B (#2 -> #1) with reason
    const afterOverride = engine.supervisorOverrideQueue({
      actorId: 'acc_owner',
      assignmentId: buff2.id,
      newQueueNumber: 1,
      reason: 'Customer VIP butuh selesai sore ini',
    });
    assert.equal(afterOverride.assignments.find((a) => a.id === buff2.id)!.status, 'READY');
    assert.equal(afterOverride.assignments.find((a) => a.id === buff1.id)!.status, 'WAITING');
    assert.equal(afterOverride.queueOverrides.length, 1);
    assert.equal(afterOverride.queueOverrides[0].supervisorId, 'acc_owner');
    assert.equal(afterOverride.queueOverrides[0].oldQueueNumber, 2);
    assert.equal(afterOverride.queueOverrides[0].newQueueNumber, 1);

    // Put Order B on HOLD -> Order A automatically becomes READY so workshop doesn't deadlock
    const shoe2 = afterOverride.shoes.find((s) => s.orderId === o2.order.id)!;
    const afterHold = engine.supervisorHoldRelease({
      actorId: 'acc_admin',
      shoeId: shoe2.id,
      queueStatus: 'HOLD',
      reason: 'Menunggu konfirmasi customer terkait kerusakan insole',
    });
    assert.equal(afterHold.shoes.find((s) => s.id === shoe2.id)!.queueStatus, 'HOLD');
    assert.equal(afterHold.assignments.find((a) => a.id === buff1.id)!.status, 'READY');
    assert.equal(afterHold.shoes.find((s) => s.id === shoe1.id)!.queueStatus, 'ACTIVE');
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
