import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ProductionQueueEngine, QueueEngineError } from '../server/queueEngine.ts';
import type { NewShoeInput, PosOrderBillingInput } from '../src/types/models.ts';

const SAMPLE_PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function makeBilling(amount = 150_000): PosOrderBillingInput {
  return {
    expressFeeRp: 0,
    deliveryFeeRp: 0,
    discountRp: 0,
    amountPaidRp: amount,
    paymentMethod: 'QRIS',
    orderSource: 'POS_COUNTER',
  };
}

function makeShoe(serviceCode: NewShoeInput['serviceCode'], brand = 'Nike', posPriceRp = 150_000): NewShoeInput {
  return {
    brand,
    model: 'Air Force 1',
    color: 'White',
    material: 'Leather',
    serviceCode,
    initialConditionNotes: 'Initial check',
    serviceCatalogCode: serviceCode === 'REGLUE' ? 'REGLUE_TOTAL' : `${serviceCode}_STD`,
    catalogDisplayName: serviceCode,
    financialCategory: serviceCode === 'DEEP_CLEAN' ? 'DEEP_CLEANING' : 'REPAIR_STRUCTURAL',
    posPriceRp,
    directMaterialCostRp: 25_000,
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

test('Test A: Owner-controlled PIN authentication & zero plaintext PIN exposure', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const pub0 = engine.getPublicAccounts();
    assert.equal(pub0.ownerInitialized, false);
    assert.ok(pub0.accounts.every((m) => m.pinCode === undefined), 'Akun publik tidak boleh membocorkan pinCode');

    // Login before PIN configured must fail with PIN_NOT_CONFIGURED
    assert.throws(
      () => engine.authenticateWithPin('acc_owner', '123456'),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'PIN_NOT_CONFIGURED'
    );
    assert.throws(
      () => engine.authenticateWithPin('acc_tek_01', '123456'),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'PIN_NOT_CONFIGURED'
    );

    // Invalid PIN format rejected
    assert.throws(
      () => engine.setupInitialOwnerPin('12ab'),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'INVALID_PIN_FORMAT'
    );

    // First-time Owner PIN setup succeeds & marks ownerInitialized
    const initRes = engine.setupInitialOwnerPin('246810');
    assert.equal(initRes.member.id, 'acc_owner');
    assert.equal(initRes.member.hasPin, true);
    assert.equal(initRes.member.pinCode, undefined);
    assert.equal(engine.getPublicAccounts().ownerInitialized, true);

    // Duplicate initial setup blocked
    assert.throws(
      () => engine.setupInitialOwnerPin('999999'),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'PIN_ALREADY_INITIALIZED'
    );

    // Wrong Owner PIN rejected with INVALID_PIN (401)
    assert.throws(
      () => engine.authenticateWithPin('acc_owner', '000000'),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'INVALID_PIN' && err.statusCode === 401
    );

    // Correct Owner PIN succeeds
    const ownerLogin = engine.authenticateWithPin('acc_owner', '246810');
    assert.equal(ownerLogin.member.role, 'OWNER');

    // Non-Owner cannot set PINs
    assert.throws(
      () => engine.setMemberPin('acc_admin', 'acc_tek_01', '112233'),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'FORBIDDEN_OWNER_ONLY' && err.statusCode === 403
    );

    // Owner sets Technician PIN -> Technician logs in cleanly
    const afterSetPin = engine.setMemberPin('acc_owner', 'acc_tek_01', '112233');
    const techAcc = afterSetPin.members.find((m) => m.id === 'acc_tek_01')!;
    assert.equal(techAcc.hasPin, true);
    assert.equal(techAcc.pinCode, undefined);

    const techLogin = engine.authenticateWithPin('acc_tek_01', '112233');
    assert.equal(techLogin.member.id, 'acc_tek_01');
    assert.ok(techLogin.snapshot.members.every((m) => m.pinCode === undefined), 'Snapshot member tidak boleh memuat plaintext PIN');
  } finally {
    engine.close();
  }
});

test('Test B: Editable orders & fee/shoe recalculation', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Pelanggan Awal',
      customerPhone: '081111111111',
      deadlineDays: 3,
      shoes: [makeShoe('REGLUE', 'Adidas', 150_000)],
      billing: makeBilling(100_000),
    });

    const shoe = created.snapshot.shoes.find((s) => s.orderId === created.order.id)!;
    const nextDeadline = Date.now() + 5 * 86_400_000;

    const updatedSnap = engine.updateOrderDetails('acc_admin', created.order.id, {
      entityType: 'CUSTOMER',
      customerName: 'Budi Santoso Baru',
      customerPhone: '082233445566',
      notes: 'Ganti tali & cek ulang jahitan',
      orderSource: 'WHATSAPP',
      deadlineMillis: nextDeadline,
      expressFeeRp: 25_000,
      deliveryFeeRp: 15_000,
      discountRp: 10_000,
      shoes: [
        {
          id: shoe.id,
          brand: 'New Balance',
          model: '550',
          color: 'Cream',
          material: 'Suede',
          initialConditionNotes: 'Sol samping menganga',
          posPriceRp: 180_000,
          directMaterialCostRp: 35_000,
          deadlineMillis: nextDeadline,
        },
      ],
    });

    const updatedOrder = updatedSnap.orders.find((o) => o.id === created.order.id)!;
    const updatedShoe = updatedSnap.shoes.find((s) => s.id === shoe.id)!;

    assert.equal(updatedOrder.customerName, 'Budi Santoso Baru');
    assert.equal(updatedOrder.customerPhone, '082233445566');
    assert.equal(updatedOrder.orderSource, 'WHATSAPP');
    assert.equal(updatedOrder.posSubtotalRp, 180_000);
    // 180_000 + 25_000 + 15_000 - 10_000 = 210_000
    assert.equal(updatedOrder.totalBillRp, 210_000);
    // amountPaidRp is 100_000 (< 210_000) -> DP
    assert.equal(updatedOrder.paymentStatus, 'DP');
    assert.equal(updatedShoe.brand, 'New Balance');
    assert.equal(updatedShoe.model, '550');
    assert.equal(updatedShoe.posPriceRp, 180_000);
    assert.equal(updatedShoe.directMaterialCostRp, 35_000);
  } finally {
    engine.close();
  }
});

test('Test C: Editable, addable & removable shoe stages + template/active rate synchronization', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Stage Editor Test',
      deadlineDays: 3,
      shoes: [makeShoe('REGLUE', 'Vans', 130_000)],
      billing: makeBilling(130_000),
    });

    const shoe = created.snapshot.shoes.find((s) => s.orderId === created.order.id)!;
    const initialStages = created.snapshot.assignments
      .filter((a) => a.shoeId === shoe.id)
      .sort((a, b) => a.stageOrder - b.stageOrder);
    assert.equal(initialStages.length, 3); // BUFFING, BONDING, FINISHING

    const stage0 = initialStages[0];
    const stage1 = initialStages[1];
    // Complete & QC-approve stage 0 (BUFFING)
    engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: stage0.id });
    engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: stage0.id });
    completeWithRequiredPhotos(engine, 'acc_tek_01', stage0.id, 'Buffing beres');
    const afterQc0 = engine.qcDecision({
      actorId: 'acc_admin',
      assignmentId: stage0.id,
      approved: true,
      notes: 'Approved stage 0',
    });

    const earnedBefore = afterQc0.earnings.find((e) => e.assignmentId === stage0.id)!;
    assert.ok(earnedBefore, 'Earning tahap 0 harus tercatat');

    // Edit stages: keep stage0 (approved), edit stage1, remove stage2, add a custom new stage
    const afterStageEdit = engine.updateShoeStages('acc_admin', shoe.id, [
      {
        id: stage0.id,
        serviceCode: stage0.serviceCode,
        serviceName: stage0.serviceName,
        stageCode: stage0.stageCode,
        stageName: 'SHOULD_STAY_LOCKED',
        estimatedMinutes: 999,
        wageSnapshotRp: 999_999,
        requireQc: stage0.requireQc,
        requirePhotoBefore: stage0.requirePhotoBefore,
        requirePhotoProcess: stage0.requirePhotoProcess,
        requirePhotoAfter: stage0.requirePhotoAfter,
      },
      {
        id: stage1.id,
        serviceCode: stage1.serviceCode,
        serviceName: stage1.serviceName,
        stageCode: stage1.stageCode,
        stageName: 'Bonding Press Kuat',
        estimatedMinutes: 40,
        wageSnapshotRp: 22_000,
        requireQc: true,
        requirePhotoBefore: false,
        requirePhotoProcess: true,
        requirePhotoAfter: true,
      },
      {
        serviceCode: 'REGLUE',
        serviceName: 'Reglue',
        stageCode: 'STITCH_SOLE',
        stageName: 'Jahit Sol Tambahan',
        estimatedMinutes: 35,
        wageSnapshotRp: 18_000,
        requireQc: true,
        requirePhotoBefore: false,
        requirePhotoProcess: false,
        requirePhotoAfter: true,
      },
    ]);

    const updatedShoe = afterStageEdit.shoes.find((s) => s.id === shoe.id)!;
    const updatedAssignments = afterStageEdit.assignments
      .filter((a) => a.shoeId === shoe.id)
      .sort((a, b) => a.stageOrder - b.stageOrder);

    assert.equal(updatedShoe.totalStages, 3);
    assert.equal(updatedAssignments.length, 3);
    // Stage 0 remained APPROVED and unchanged in wageSnapshotRp
    assert.equal(updatedAssignments[0].id, stage0.id);
    assert.equal(updatedAssignments[0].status, 'APPROVED');
    assert.equal(updatedAssignments[0].wageSnapshotRp, stage0.wageSnapshotRp);
    // Stage 1 became READY (FIFO head-of-line) with updated rate
    assert.equal(updatedAssignments[1].stageName, 'Bonding Press Kuat');
    assert.equal(updatedAssignments[1].wageSnapshotRp, 22_000);
    assert.equal(updatedAssignments[1].status, 'READY');
    // Stage 2 is newly added and LOCKED behind stage 1
    assert.equal(updatedAssignments[2].stageCode, 'STITCH_SOLE');
    assert.equal(updatedAssignments[2].status, 'LOCKED');

    // Now test Template rate update + syncActiveRates on a template-backed non-approved task
    const reglueTpl = afterStageEdit.templates.find((t) => t.code === 'REGLUE')!;
    const modifiedTpl = {
      ...reglueTpl,
      stageConfigs: reglueTpl.stageConfigs.map((st) =>
        st.stageCode === 'BONDING' ? { ...st, tariffRp: 31_500 } : st
      ),
    };
    const afterTplSave = engine.saveServiceTemplate('acc_owner', modifiedTpl, true);
    const syncedStage1 = afterTplSave.assignments.find((a) => a.id === stage1.id)!;
    assert.equal(syncedStage1.wageSnapshotRp, 31_500, 'Tarif template baru harus tersinkron ke tugas aktif non-APPROVED');

    // Approved task and historical earning must remain untouched
    const stage0AfterSync = afterTplSave.assignments.find((a) => a.id === stage0.id)!;
    assert.equal(stage0AfterSync.wageSnapshotRp, stage0.wageSnapshotRp);
    const earningAfterSync = afterTplSave.earnings.find((e) => e.assignmentId === stage0.id)!;
    assert.equal(earningAfterSync.amountRp, earnedBefore.amountRp);
  } finally {
    engine.close();
  }
});

test('Test D: Database preservation across restart/app update, safety backups, demo protection & portable export/restore', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes-persist-'));
  const tmpRestoreDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes-restore-'));
  const dbPath = path.join(tmpDir, 'reshoes.db');
  const restoreDbPath = path.join(tmpRestoreDir, 'reshoes_restored.db');

  try {
    let createdOrderId = '';
    let createdCustomerCount = 0;

    // Session 1: setup PINs, create order & customer, verify persistence info & backup
    const engine1 = new ProductionQueueEngine(dbPath);
    try {
      engine1.setupInitialOwnerPin('258012');
      engine1.setMemberPin('acc_owner', 'acc_admin', '111222');
      const created = engine1.createOrderWithShoes('acc_admin', {
        customerName: 'Pelanggan Permanen',
        customerPhone: '081299887766',
        deadlineDays: 2,
        shoes: [makeShoe('DEEP_CLEAN', 'Asics', 95_000)],
        billing: makeBilling(95_000),
      });
      createdOrderId = created.order.id;
      createdCustomerCount = created.snapshot.customers.length;

      // Demo overwrite protection blocks overwriting real DB when forceOverwrite is false
      assert.throws(
        () => engine1.loadDemoWorkshopData('acc_owner', false),
        (err: unknown) => err instanceof QueueEngineError && err.code === 'EXISTING_DATABASE_PROTECTED' && err.statusCode === 409
      );

      const backupPath = engine1.createSafetyBackup('test_checkpoint');
      assert.ok(backupPath && fs.existsSync(backupPath), 'Backup .db harus terbuat di folder backups');

      const info = engine1.getDatabasePersistenceInfo('acc_owner');
      assert.equal(info.persistentFile, true);
      assert.equal(info.counts.orders, 1);
      assert.ok(info.backupsCount >= 1);
    } finally {
      engine1.close();
    }

    // Session 2: reopen same DB file simulating app update / server restart
    const engine2 = new ProductionQueueEngine(dbPath);
    try {
      const snap2 = engine2.getFullSnapshot();
      assert.equal(snap2.orders.length, 1);
      assert.equal(snap2.orders[0].id, createdOrderId);
      assert.equal(snap2.customers.length, createdCustomerCount);

      // PINs survive app update/restart
      const ownerReauth = engine2.authenticateWithPin('acc_owner', '258012');
      assert.equal(ownerReauth.member.id, 'acc_owner');
      const adminReauth = engine2.authenticateWithPin('acc_admin', '111222');
      assert.equal(adminReauth.member.id, 'acc_admin');

      // All authenticated workshop roles can check DB status, export, and restore database backups; unauthenticated actors are blocked
      assert.throws(
        () => engine2.exportPortableBackup(undefined),
        (err: unknown) => err instanceof QueueEngineError && err.code === 'UNAUTHORIZED'
      );
      const techInfo = engine2.getDatabasePersistenceInfo('acc_tek_01');
      assert.equal(techInfo.counts.orders, 1);
      const adminPortable = engine2.exportPortableBackup('acc_admin');
      assert.equal(adminPortable.snapshot.orders.length, 1);
      const portable = engine2.exportPortableBackup('acc_tek_01');
      assert.equal(portable.snapshot.orders.length, 1);
      assert.ok(portable.pinRecords.length >= 2);

      const engine3 = new ProductionQueueEngine(restoreDbPath);
      try {
        engine3.setupInitialOwnerPin('258012');
        const restoredSnap = engine3.restorePortableBackup('acc_tek_01', portable);
        assert.equal(restoredSnap.orders.length, 1);
        assert.equal(restoredSnap.orders[0].id, createdOrderId);
        // Restored Admin PIN also works on target DB
        const restoredAdmin = engine3.authenticateWithPin('acc_admin', '111222');
        assert.equal(restoredAdmin.member.id, 'acc_admin');
      } finally {
        engine3.close();
      }
    } finally {
      engine2.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(tmpRestoreDir, { recursive: true, force: true });
  }
});

test('Test E: Completed shoe & order status transition immediately excludes shoe from active FIFO queue', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'FIFO Completion Test',
      deadlineDays: 2,
      shoes: [makeShoe('REGLUE', 'Converse', 120_000)],
      billing: makeBilling(120_000),
    });

    const shoe = created.snapshot.shoes.find((s) => s.orderId === created.order.id)!;
    const stages = created.snapshot.assignments
      .filter((a) => a.shoeId === shoe.id)
      .sort((a, b) => a.stageOrder - b.stageOrder);

    let latestSnap = created.snapshot;
    for (const st of stages) {
      engine.claimStageTask({ actorId: 'acc_tek_01', assignmentId: st.id });
      engine.startStageTask({ actorId: 'acc_tek_01', assignmentId: st.id });
      completeWithRequiredPhotos(engine, 'acc_tek_01', st.id, `Selesai ${st.stageName}`);
      latestSnap = engine.qcDecision({
        actorId: 'acc_admin',
        assignmentId: st.id,
        approved: true,
        notes: `QC ${st.stageName} OK`,
      });
    }

    const finalShoe = latestSnap.shoes.find((s) => s.id === shoe.id)!;
    const finalOrder = latestSnap.orders.find((o) => o.id === created.order.id)!;
    const finalAssignments = latestSnap.assignments.filter((a) => a.shoeId === shoe.id);

    assert.equal(finalShoe.status, 'COMPLETED');
    assert.equal(finalShoe.queueStatus, 'COMPLETED');
    assert.equal(finalOrder.status, 'COMPLETED');
    assert.ok(finalAssignments.every((a) => a.status === 'APPROVED'));

    // Matches FIFO screen exclusion filter
    const activeFifoShoes = latestSnap.shoes.filter(
      (s) => !s.archived && s.status !== 'ARCHIVED' && s.status !== 'COMPLETED' && s.queueStatus !== 'COMPLETED'
    );
    assert.equal(activeFifoShoes.some((s) => s.id === shoe.id), false);
  } finally {
    engine.close();
  }
});

test('Test F: Dummy simulation generators are permanently blocked and legacy dummy records are automatically scrubbed while preserving real orders & PINs', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    engine.setupInitialOwnerPin('246810');

    // Both dummy simulation methods must be permanently disabled
    assert.throws(
      () => engine.loadFullMonthSimulationData('acc_owner', true),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'EXISTING_DATABASE_PROTECTED' && err.statusCode === 409
    );
    assert.throws(
      () => engine.loadDemoWorkshopData('acc_owner', true),
      (err: unknown) => err instanceof QueueEngineError && err.code === 'EXISTING_DATABASE_PROTECTED' && err.statusCode === 409
    );

    // Real order is preserved while any dummy simulation order in a restored backup payload is scrubbed
    const real = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Pelanggan Asli Banjarbaru',
      customerPhone: '081299887766',
      deadlineDays: 3,
      shoes: [makeShoe('REGLUE', 'Nike', 150_000)],
      billing: makeBilling(150_000),
    });
    const fakeBackup = engine.exportPortableBackup('acc_owner');
    fakeBackup.snapshot.orders.push({
      ...real.order,
      id: 'ord_dummy_sim_1',
      orderNumber: 'ORD-9999',
      notes: 'Order simulasi harian ke-1',
    });
    const restored = engine.restorePortableBackup('acc_owner', fakeBackup);
    assert.equal(restored.orders.some((o) => o.id === 'ord_dummy_sim_1'), false, 'Order simulasi dummy harus terhapus otomatis');
    assert.equal(restored.orders.some((o) => o.id === real.order.id), true, 'Order asli harus tetap tersimpan');

    // Owner PIN remains intact
    const ownerReauth = engine.authenticateWithPin('acc_owner', '246810');
    assert.equal(ownerReauth.member.id, 'acc_owner');
  } finally {
    engine.close();
  }
});

test('Test G: App update migration preserves all prior data/PINs/settings, auto-creates pre-update backup & emits compact notifications', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes-upgrade-'));
  const dbPath = path.join(tmpDir, 'reshoes.db');

  try {
    // 1. Seed initial database & simulate an older schema/build version + custom shop settings
    const engineV1 = new ProductionQueueEngine(dbPath);
    let orderId = '';
    try {
      engineV1.setupInitialOwnerPin('369258');
      const created = engineV1.createOrderWithShoes('acc_admin', {
        customerName: 'Pelanggan Lama Sebelum Update',
        customerPhone: '081355667788',
        deadlineDays: 3,
        shoes: [makeShoe('REGLUE', 'Puma', 140_000)],
        billing: makeBilling(140_000),
      });
      orderId = created.order.id;

      // Notifications created should have compact concise wording
      const notifs = created.snapshot.notifications;
      assert.ok(notifs.length > 0, 'Harus menghasilkan notifikasi');
      assert.ok(notifs.every((n) => n.message.length <= 120 && !n.message.includes('\n')), 'Pesan notifikasi harus compact & rapi');

      // Manual checkpoint endpoint check
      const chk = engineV1.createManualBackupCheckpoint('acc_owner');
      assert.ok(chk.backupFile && chk.backupFile.endsWith('.db'));
    } finally {
      engineV1.close();
    }

    // Simulate older schema_version=1 & missing newly added settings property in existing DB
    const rawDb = new DatabaseSync(dbPath);
    try {
      rawDb.prepare('UPDATE app_kv SET value_json = ? WHERE key = ?').run('1', 'schema_version');
      rawDb.prepare('UPDATE app_kv SET value_json = ? WHERE key = ?').run(JSON.stringify('2025.01.01-old'), 'app_build_tag');
      const settingsRow = rawDb.prepare('SELECT value_json FROM app_kv WHERE key = ?').get('settings') as { value_json: string };
      const parsedSettings = JSON.parse(settingsRow.value_json) as Record<string, unknown>;
      parsedSettings.shopName = 'ReShoes Banjarbaru Cabang Utama';
      delete parsedSettings.slaIncludeHoldTime;
      rawDb.prepare('UPDATE app_kv SET value_json = ? WHERE key = ?').run(JSON.stringify(parsedSettings), 'settings');
    } finally {
      rawDb.close();
    }

    // 2. Re-open with updated engine (triggers pre-update backup + additive migration)
    const engineUpgraded = new ProductionQueueEngine(dbPath);
    try {
      const snap = engineUpgraded.getFullSnapshot();
      assert.equal(snap.orders.length, 1);
      assert.equal(snap.orders[0].id, orderId);
      assert.equal(snap.orders[0].customerName, 'Pelanggan Lama Sebelum Update');
      assert.equal(snap.settings.shopName, 'ReShoes Banjarbaru Cabang Utama', 'Pengaturan lama harus tetap utuh');
      assert.equal(typeof snap.settings.slaIncludeHoldTime, 'boolean', 'Properti baru harus terisi otomatis secara aditif');

      // Owner PIN preserved
      const auth = engineUpgraded.authenticateWithPin('acc_owner', '369258');
      assert.equal(auth.member.role, 'OWNER');

      // Verify pre-update backup file was automatically created
      const backupDir = path.join(tmpDir, 'backups');
      const backupFiles = fs.readdirSync(backupDir).filter((f) => f.includes('pre_v') && f.endsWith('.db'));
      assert.ok(backupFiles.length >= 1, 'Harus otomatis membuat backup .db sebelum migrasi update');
    } finally {
      engineUpgraded.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Test H: Supabase cloud backup URL validation & full pre-update order/PIN restore on fresh container boot', async () => {
  const { validateSupabaseBaseUrl } = await import('../server/supabaseBackup.ts');

  // SSRF / URL scheme validation
  assert.ok(validateSupabaseBaseUrl('https://myproject.supabase.co'));
  assert.equal(validateSupabaseBaseUrl('http://myproject.supabase.co'), null);
  assert.equal(validateSupabaseBaseUrl('https://127.0.0.1:54321'), null);
  assert.equal(validateSupabaseBaseUrl('https://169.254.169.254'), null);
  assert.equal(validateSupabaseBaseUrl('https://192.168.1.10'), null);
  assert.equal(validateSupabaseBaseUrl('https://localhost'), null);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes-supa-backup-'));
  const oldDbPath = path.join(tmpDir, 'old_before_update.db');
  const freshDbPath = path.join(tmpDir, 'fresh_after_update.db');

  try {
    // 1. Existing workshop creates Owner PIN + order before updating app
    const engineBefore = new ProductionQueueEngine(oldDbPath);
    let exportedPayload: ReturnType<ProductionQueueEngine['exportSystemBackupPayload']>;
    let createdOrderId = '';
    try {
      assert.equal(engineBefore.freshDatabaseOnBoot, true);
      engineBefore.setupInitialOwnerPin('951753');
      const orderRes = engineBefore.createOrderWithShoes('acc_admin', {
        customerName: 'Rina Supabase Backup',
        customerPhone: '081299887766',
        deadlineDays: 2,
        shoes: [makeShoe('DEEP_CLEAN', 'New Balance', 85_000)],
        billing: makeBilling(85_000),
      });
      createdOrderId = orderRes.order.id;
      exportedPayload = engineBefore.exportSystemBackupPayload();
      assert.equal(exportedPayload.snapshot.orders.length, 1);
      assert.ok(exportedPayload.pinRecords.length >= 1);
    } finally {
      engineBefore.close();
    }

    // 2. Simulate fresh container DB after app update, auto-restoring from Supabase payload
    const engineAfter = new ProductionQueueEngine(freshDbPath);
    try {
      assert.equal(engineAfter.freshDatabaseOnBoot, true);
      const restored = engineAfter.restoreSystemBackupPayload(exportedPayload, 'Supabase Pre-Update');
      assert.equal(restored.orders.length, 1);
      assert.equal(restored.orders[0].id, createdOrderId);
      assert.equal(restored.orders[0].customerName, 'Rina Supabase Backup');

      // Owner PIN from before update still authenticates
      const login = engineAfter.authenticateWithPin('acc_owner', '951753');
      assert.equal(login.member.role, 'OWNER');

      // Subsequent boot on the same DB is NOT fresh
      engineAfter.close();
      const engineSecondBoot = new ProductionQueueEngine(freshDbPath);
      try {
        assert.equal(engineSecondBoot.freshDatabaseOnBoot, false);
        assert.equal(engineSecondBoot.getFullSnapshot().orders.length, 1);
      } finally {
        engineSecondBoot.close();
      }
    } catch (err) {
      try {
        engineAfter.close();
      } catch {
        // Already closed
      }
      throw err;
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Test H: Non-Owner roles (ADMIN, QC_INSPECTOR, TECHNICIAN) can log in after long idle container restart when database vault is intact', () => {
  const engineBeforeIdle = new ProductionQueueEngine(':memory:');
  const engineAfterIdle = new ProductionQueueEngine(':memory:');
  try {
    // 1. Owner registers custom ADMIN and invites a new TECHNICIAN via email
    engineBeforeIdle.createEmailInvite('acc_owner', {
      email: 'kasir.banjarbaru@gmail.com',
      displayName: 'Siti Admin Kasir',
      role: 'ADMIN',
      slotCode: 'ADM2',
      activateImmediately: true,
    });
    engineBeforeIdle.createEmailInvite('acc_owner', {
      email: 'hendra.teknisi@gmail.com',
      displayName: 'Hendra Teknisi Sol',
      role: 'TECHNICIAN',
      slotCode: 'TEK4',
      activateImmediately: false,
    });

    const intactVaultSnapshot = engineBeforeIdle.getFullSnapshot();
    assert.equal(engineBeforeIdle.hasDurableWorkshopData(), true);

    // 2. Simulate server container waking up after long idle period (fresh memory before full restore)
    // Even if needsCloudRestore is false (e.g. orders already present), syncVerifiedClientDirectory syncs non-Owner accounts & invites
    engineAfterIdle.markCloudRestoreResolved('acc_owner', 1);
    assert.equal(engineAfterIdle.getNeedsCloudRestore(), false);

    // Sync client's intact directory during login-google
    const synced = engineAfterIdle.syncVerifiedClientDirectory({
      verifiedEmail: 'kasir.banjarbaru@gmail.com',
      verifiedUid: 'firebase_uid_siti_123',
      clientMembers: intactVaultSnapshot.members,
      clientInvites: intactVaultSnapshot.invites,
    });
    assert.equal(synced, true);

    // 3. Custom ADMIN logs in immediately
    const adminLogin = engineAfterIdle.authenticateWithEmail('kasir.banjarbaru@gmail.com', 'firebase_uid_siti_123');
    assert.equal(adminLogin.member.role, 'ADMIN');
    assert.equal(adminLogin.member.displayName, 'Siti Admin Kasir');

    // 4. Invited TECHNICIAN logs in and claims pending invite after idle
    const techLogin = engineAfterIdle.authenticateWithEmail('hendra.teknisi@gmail.com', 'firebase_uid_hendra_456');
    assert.equal(techLogin.member.role, 'TECHNICIAN');
    assert.equal(techLogin.member.displayName, 'Hendra Teknisi Sol');
  } finally {
    engineBeforeIdle.close();
    engineAfterIdle.close();
  }
});
