import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { ProductionQueueEngine, QueueEngineError } from '../server/queueEngine.ts';
import { buildCanonicalDrivePhotoFileName } from '../server/syncAndMediaEngine.ts';
import type { NewShoeInput, PosOrderBillingInput } from '../src/types/models.ts';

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

function makeShoe(serviceCode: NewShoeInput['serviceCode'] = 'DEEP_CLEAN', brand = 'Nike'): NewShoeInput {
  return {
    brand,
    model: 'Air Force 1',
    color: 'White',
    material: 'Leather',
    serviceCode,
    initialConditionNotes: 'Kotor ringan di midsole',
    serviceCatalogCode: serviceCode === 'REGLUE' ? 'REGLUE_TOTAL' : `${serviceCode}_STD`,
    catalogDisplayName: serviceCode,
    financialCategory: serviceCode === 'DEEP_CLEAN' ? 'DEEP_CLEANING' : 'REPAIR_STRUCTURAL',
    posPriceRp: 150_000,
    directMaterialCostRp: 20_000,
    inventoryUsageQty: 0,
  };
}

function makeFakeJpegDataUrl(targetBytes: number, seedByte = 0xab): string {
  const buf = Buffer.alloc(targetBytes, seedByte);
  // JPEG SOI & EOI markers for realism
  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[targetBytes - 2] = 0xff;
  buf[targetBytes - 1] = 0xd9;
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

test('1. Monotonic cursor CDC pagination and mid-sync interruption resume', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const startCursor = engine.syncMedia.getLatestCursor();

    for (let i = 0; i < 6; i++) {
      engine.createOrderWithShoes('acc_admin', {
        customerName: `Pelanggan Delta ${i + 1}`,
        customerPhone: `0812000000${i}`,
        deadlineDays: 3,
        shoes: [makeShoe('DEEP_CLEAN', `Brand-${i + 1}`)],
        billing: makeBilling(150_000),
      });
    }

    // Page 1 (simulates client receiving first 5 changes before connection drops)
    const page1 = engine.getSyncChangesForMember({
      actorId: 'acc_tek_01',
      cursor: startCursor,
      limit: 5,
      deviceId: 'dev_tek_01',
    });
    assert.equal(page1.changes.length, 5);
    assert.equal(page1.hasMore, true);
    assert.ok(page1.nextCursor > startCursor);
    for (let i = 1; i < page1.changes.length; i++) {
      assert.ok(page1.changes[i].changeId > page1.changes[i - 1].changeId, 'Cursor harus monotonically increasing');
    }

    // Simulated reconnect: resume strictly from page1.nextCursor without missing records
    const allResumedIds = new Set(page1.changes.map((c) => c.changeId));
    let cursor = page1.nextCursor;
    let guard = 0;
    while (guard < 20) {
      guard += 1;
      const pageN = engine.getSyncChangesForMember({
        actorId: 'acc_tek_01',
        cursor,
        limit: 5,
        deviceId: 'dev_tek_01',
      });
      for (const ch of pageN.changes) {
        assert.ok(!allResumedIds.has(ch.changeId), 'Tidak boleh ada duplikasi changeId saat resume');
        allResumedIds.add(ch.changeId);
      }
      cursor = pageN.nextCursor;
      if (!pageN.hasMore) break;
    }

    assert.equal(cursor, engine.syncMedia.getLatestCursor());
    assert.ok(allResumedIds.size >= 12, 'Semua perubahan order/shoe/assignment harus diterima lengkap');
  } finally {
    engine.close();
  }
});

test('2. Optimistic Concurrency Control (OCC) conflict rejection & idempotency replay protection', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Pelanggan Konflik',
      customerPhone: '081355566677',
      deadlineDays: 3,
      shoes: [makeShoe('REGLUE', 'Adidas')],
      billing: makeBilling(150_000),
    });

    // Update 1 by Admin with expectedVersion = 1 -> succeeds and bumps version to 2
    const push1 = engine.pushSyncMutations({
      actorId: 'acc_admin',
      deviceId: 'dev_admin',
      mutations: [
        {
          idempotencyKey: 'idem_order_note_v1',
          entityType: 'ORDER',
          recordId: created.order.id,
          expectedVersion: 1,
          patch: { notes: 'Catatan versi admin terbaru' },
        },
      ],
    });
    assert.equal(push1.applied.length, 1);
    assert.equal(push1.applied[0].newVersion, 2);
    assert.equal(push1.conflicts.length, 0);

    // Replay same idempotencyKey -> deduplicated safely without bumping version
    const replay = engine.pushSyncMutations({
      actorId: 'acc_admin',
      deviceId: 'dev_admin',
      mutations: [
        {
          idempotencyKey: 'idem_order_note_v1',
          entityType: 'ORDER',
          recordId: created.order.id,
          expectedVersion: 1,
          patch: { notes: 'Catatan versi admin terbaru' },
        },
      ],
    });
    assert.equal(replay.applied.length, 1);
    assert.equal(replay.applied[0].deduplicated, true);

    // Stale offline push from Owner with outdated expectedVersion = 1 -> MUST reject with REJECTED_CONFLICT
    const pushStale = engine.pushSyncMutations({
      actorId: 'acc_owner',
      deviceId: 'dev_owner_offline',
      mutations: [
        {
          idempotencyKey: 'idem_order_stale_conflict',
          entityType: 'ORDER',
          recordId: created.order.id,
          expectedVersion: 1,
          patch: { notes: 'Catatan offline usang' },
        },
      ],
    });
    assert.equal(pushStale.applied.length, 0);
    assert.equal(pushStale.conflicts.length, 1);
    assert.equal(pushStale.conflicts[0].resolution, 'REJECTED_CONFLICT');
    assert.equal(pushStale.conflicts[0].serverVersion, 2);
    assert.equal(pushStale.conflicts[0].serverRecord.notes, 'Catatan versi admin terbaru');

    // Conflict logged into Owner dashboard telemetry
    const dash = engine.getSyncDashboardForOwner('acc_owner');
    assert.ok(dash.recentConflicts.some((c) => c.recordId === created.order.id && c.resolution === 'REJECTED_CONFLICT'));
  } finally {
    engine.close();
  }
});

test('3. RBAC enforcement across Sync Push, Owner Dashboard, and Media Binary Access', () => {
  const engine = new ProductionQueueEngine(':memory:');
  try {
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Pelanggan RBAC',
      customerPhone: '081900011122',
      deadlineDays: 3,
      shoes: [makeShoe('DEEP_CLEAN', 'Puma')],
      billing: makeBilling(150_000),
    });

    // Technician cannot alter protected financial/status fields on ORDER
    const techForbiddenPush = engine.pushSyncMutations({
      actorId: 'acc_tek_01',
      deviceId: 'dev_tek_01',
      mutations: [
        {
          idempotencyKey: 'idem_tech_rbac_block',
          entityType: 'ORDER',
          recordId: created.order.id,
          expectedVersion: 1,
          patch: { totalAmountRp: 1, paymentStatus: 'PAID' },
        },
      ],
    });
    assert.equal(techForbiddenPush.applied.length, 0);
    assert.equal(techForbiddenPush.conflicts.length, 1);
    assert.equal(techForbiddenPush.conflicts[0].resolution, 'REJECTED_CONFLICT');

    // Non-Owner cannot access Owner Sync Dashboard
    assert.throws(
      () => engine.getSyncDashboardForOwner('acc_tek_01'),
      (err: unknown) => err instanceof QueueEngineError && err.statusCode === 403
    );
    assert.throws(
      () => engine.getSyncDashboardForOwner('acc_admin'),
      (err: unknown) => err instanceof QueueEngineError && err.statusCode === 403
    );

    // Unauthenticated / inactive member denied media and paginated reads
    assert.throws(
      () => engine.getMediaBinaryForMember(undefined, 'img_any', 'THUMBNAIL'),
      (err: unknown) => err instanceof QueueEngineError && err.statusCode === 401
    );
    assert.throws(
      () => engine.getOrdersPaginated(undefined, { page: 1, pageSize: 10 }),
      (err: unknown) => err instanceof QueueEngineError && err.statusCode === 401
    );
  } finally {
    engine.close();
  }
});

test('4. 3-tier media upload, SHA-256 duplicate detection, Drive link attachment, soft delete & path security', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes-media-test-'));
  const dbPath = path.join(tmpDir, 'workshop.db');
  const engine = new ProductionQueueEngine(dbPath);
  try {
    const created = engine.createOrderWithShoes('acc_admin', {
      customerName: 'Pelanggan Media',
      customerPhone: '081888999000',
      deadlineDays: 3,
      shoes: [makeShoe('REPAINT', 'Converse')],
      billing: makeBilling(150_000),
    });
    const assignment = created.snapshot.assignments.find((a) => a.orderId === created.order.id)!;

    const origDataUrl = makeFakeJpegDataUrl(24_000, 0x11);
    const thumbDataUrl = makeFakeJpegDataUrl(4_000, 0x22);
    const medDataUrl = makeFakeJpegDataUrl(12_000, 0x33);

    const fileName = buildCanonicalDrivePhotoFileName({
      transactionId: created.order.orderNumber,
      photoId: 'img_test_01',
      stageType: 'BEFORE',
    });
    assert.match(fileName, /^.+_IMG_TEST_01_BEFORE_\d{8}\.jpg$/);

    const upload1 = engine.uploadAsyncMediaAndAttach({
      actorId: 'acc_tek_01',
      photoId: 'img_test_01',
      entityKind: 'WORK_PHOTO',
      transactionId: created.order.orderNumber,
      orderId: created.order.id,
      shoeId: assignment.shoeId,
      assignmentId: assignment.id,
      stageType: 'BEFORE',
      fileName,
      imageWidth: 1600,
      imageHeight: 1200,
      originalDataUrl: origDataUrl,
      thumbnailDataUrl: thumbDataUrl,
      mediumDataUrl: medDataUrl,
      idempotencyKey: 'idem_media_01',
    });
    assert.equal(upload1.media.deduplicated, false);
    assert.equal(upload1.media.asset.thumbnailSize, 4_000);
    assert.equal(upload1.media.asset.mediumSize, 12_000);
    assert.equal(upload1.media.asset.fileSize, 24_000);

    // Identical image uploaded again for same tx & stage -> SHA-256 deduplicated (0 extra files written)
    const uploadDup = engine.uploadAsyncMediaAndAttach({
      actorId: 'acc_tek_01',
      entityKind: 'WORK_PHOTO',
      transactionId: created.order.orderNumber,
      orderId: created.order.id,
      shoeId: assignment.shoeId,
      assignmentId: assignment.id,
      stageType: 'BEFORE',
      originalDataUrl: origDataUrl,
      thumbnailDataUrl: thumbDataUrl,
      mediumDataUrl: medDataUrl,
      idempotencyKey: 'idem_media_02_diff_key_same_bytes',
    });
    assert.equal(uploadDup.media.deduplicated, true);
    assert.equal(uploadDup.media.dedupReason, 'SHA256_DUPLICATE');
    assert.equal(uploadDup.media.asset.photoId, upload1.media.asset.photoId);

    // Attach Google Drive File IDs asynchronously
    const linked = engine.linkMediaDriveLinks({
      actorId: 'acc_tek_01',
      photoId: 'img_test_01',
      originalFileId: 'drv_orig_001',
      thumbnailFileId: 'drv_thumb_001',
      mediumFileId: 'drv_med_001',
      driveWebViewLink: 'https://drive.google.com/file/d/drv_orig_001/view',
      uploadStatus: 'COMPLETED',
    });
    assert.equal(linked.asset.originalFileId, 'drv_orig_001');
    assert.equal(linked.asset.driveWebViewLink, 'https://drive.google.com/file/d/drv_orig_001/view');

    // Read each binary tier cleanly
    const binThumb = engine.getMediaBinaryForMember('acc_owner', 'img_test_01', 'THUMBNAIL');
    const binMed = engine.getMediaBinaryForMember('acc_owner', 'img_test_01', 'MEDIUM');
    const binOrig = engine.getMediaBinaryForMember('acc_owner', 'img_test_01', 'ORIGINAL');
    assert.equal(binThumb?.buffer.length, 4_000);
    assert.equal(binMed?.buffer.length, 12_000);
    assert.equal(binOrig?.buffer.length, 24_000);

    // Path traversal or unknown photoId safely returns null
    assert.equal(engine.getMediaBinaryForMember('acc_owner', '../../etc/passwd', 'ORIGINAL'), null);

    // Soft delete hides media cleanly
    const ownerMember = engine.getActiveMemberForSession('acc_owner').member!;
    assert.equal(engine.syncMedia.softDeleteMediaAsset('img_test_01', ownerMember), true);
    assert.equal(engine.getMediaBinaryForMember('acc_owner', 'img_test_01', 'THUMBNAIL'), null);
  } finally {
    engine.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('5. Legacy inline Base64 migration out of app_kv on boot', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes-migrate-test-'));
  const dbPath = path.join(tmpDir, 'legacy.db');

  // Seed a DB with an order + legacy inline base64 workPhoto
  const engine1 = new ProductionQueueEngine(dbPath);
  const created = engine1.createOrderWithShoes('acc_admin', {
    customerName: 'Legacy User',
    customerPhone: '081122334455',
    deadlineDays: 3,
    shoes: [makeShoe('DEEP_CLEAN', 'Vans')],
    billing: makeBilling(150_000),
  });
  const asg = created.snapshot.assignments.find((a) => a.orderId === created.order.id)!;
  engine1.close();

  // Inject legacy inline Base64 record directly into app_kv
  const rawDb = new DatabaseSync(dbPath);
  const legacyWorkPhotos = [
    {
      id: 'wp_legacy_1',
      assignmentId: asg.id,
      shoeId: asg.shoeId,
      shoeCode: asg.shoeCode,
      photoType: 'BEFORE',
      imageDataUrl: makeFakeJpegDataUrl(18_000, 0x55),
      uploadedById: 'acc_tek_01',
      uploadedByName: 'Teknisi 1',
      fileSizeBytes: 18_000,
      createdAt: Date.now(),
    },
  ];
  rawDb
    .prepare("INSERT OR REPLACE INTO app_kv (key, value_json, updated_at) VALUES ('workPhotos', ?, ?)")
    .run(JSON.stringify(legacyWorkPhotos), Date.now());
  rawDb.close();

  // Reboot engine -> migrateInlineBase64PhotosToMediaStore() runs automatically
  const engine2 = new ProductionQueueEngine(dbPath);
  try {
    const dash = engine2.getSyncDashboardForOwner('acc_owner');
    assert.equal(dash.databaseStats.inlineBase64PhotosRemaining, 0);
    assert.equal(dash.mediaStats.totalAssets, 1);

    const snap = engine2.getFullSnapshot();
    const migratedWp = snap.workPhotos.find((w) => w.id === 'wp_legacy_1');
    assert.ok(migratedWp);
    assert.ok(!migratedWp.imageDataUrl.startsWith('data:image/'), 'Inline base64 harus terlepas dari app_kv');
    assert.match(migratedWp.thumbnailUrl || '', /^\/api\/media\/.+\/thumbnail$/);
  } finally {
    engine2.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('6. Paginated endpoints & SQLite EXPLAIN QUERY PLAN index verification', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes-index-test-'));
  const dbPath = path.join(tmpDir, 'indexed.db');
  const engine = new ProductionQueueEngine(dbPath);
  try {
    for (let i = 0; i < 15; i++) {
      engine.createOrderWithShoes('acc_admin', {
        customerName: `Paginated Customer ${i + 1}`,
        customerPhone: `085500000${String(i).padStart(2, '0')}`,
        deadlineDays: 3,
        shoes: [makeShoe(i % 2 === 0 ? 'DEEP_CLEAN' : 'REGLUE', 'New Balance')],
        billing: makeBilling(150_000),
      });
    }

    const p1 = engine.getOrdersPaginated('acc_admin', { page: 1, pageSize: 6 });
    const p2 = engine.getOrdersPaginated('acc_admin', { page: 2, pageSize: 6 });
    const p3 = engine.getOrdersPaginated('acc_admin', { page: 3, pageSize: 6 });
    assert.equal(p1.totalCount, 15);
    assert.equal(p1.items.length, 6);
    assert.equal(p1.hasMore, true);
    assert.equal(p2.items.length, 6);
    assert.equal(p3.items.length, 3);
    assert.equal(p3.hasMore, false);

    const s1 = engine.getShoesPaginated('acc_tek_01', { page: 1, pageSize: 5, serviceCode: 'REGLUE' });
    assert.equal(s1.totalCount, 7);
    assert.equal(s1.items.length, 5);
    assert.equal(s1.hasMore, true);

    // Verify EXPLAIN QUERY PLAN uses our created indexes
    const roDb = new DatabaseSync(dbPath);
    const planOrders = roDb
      .prepare(
        'EXPLAIN QUERY PLAN SELECT data_json FROM orders WHERE status = ? AND archived = 0 ORDER BY created_at DESC LIMIT 25'
      )
      .all('ACTIVE') as Array<{ detail: string }>;
    const planMedia = roDb
      .prepare('EXPLAIN QUERY PLAN SELECT * FROM media_assets WHERE checksum_sha256 = ?')
      .all('abc') as Array<{ detail: string }>;
    roDb.close();

    assert.ok(
      planOrders.some((r) => r.detail.includes('idx_orders_status_archived_created')),
      `Query orders harus memakai index: ${JSON.stringify(planOrders)}`
    );
    assert.ok(
      planMedia.some((r) => r.detail.includes('idx_media_assets_sha256')),
      `Query media_assets harus memakai index SHA-256: ${JSON.stringify(planMedia)}`
    );
  } finally {
    engine.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('7. Before vs After Enterprise Sync & Media Benchmark Suite (Scenarios A-I)', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes-bench-'));
  const dbPath = path.join(tmpDir, 'bench.db');
  const engine = new ProductionQueueEngine(dbPath);

  try {
    // Seed 100 transactions with 2 shoes each + 5 photos per transaction (500 photos total)
    const TX_COUNT = 100;
    const origPhoto = makeFakeJpegDataUrl(450_000, 0x71); // ~600 KB base64 (~450 KB binary realistic high-res photo)
    const medPhoto = makeFakeJpegDataUrl(140_000, 0x72); // 140 KB medium
    const thumbPhoto = makeFakeJpegDataUrl(32_000, 0x73); // 32 KB thumbnail

    const createdOrderIds: Array<{ orderId: string; orderNumber: string; shoeId: string; asgId: string }> = [];
    for (let i = 0; i < TX_COUNT; i++) {
      const res = engine.createOrderWithShoes('acc_admin', {
        customerName: `Bench Customer ${i + 1}`,
        customerPhone: `0812345${String(i).padStart(5, '0')}`,
        deadlineDays: 3,
        shoes: [makeShoe(i % 2 === 0 ? 'DEEP_CLEAN' : 'REGLUE', `Brand-${i % 10}`)],
        billing: makeBilling(150_000),
      });
      const asg = res.snapshot.assignments.find((a) => a.orderId === res.order.id)!;
      createdOrderIds.push({
        orderId: res.order.id,
        orderNumber: res.order.orderNumber,
        shoeId: asg.shoeId,
        asgId: asg.id,
      });
    }

    // Upload 500 photos (5 per tx: 3 unique + 2 intentional duplicate checksums per 10 tx -> measure dedup too)
    let dedupHits = 0;
    let totalPhotosAttempted = 0;
    const uploadLatenciesMs: number[] = [];
    for (let i = 0; i < TX_COUNT; i++) {
      const meta = createdOrderIds[i];
      for (let p = 0; p < 5; p++) {
        totalPhotosAttempted += 1;
        const isIntentionalDup = p === 4 && i % 5 === 0;
        const photoPayload = isIntentionalDup ? origPhoto : makeFakeJpegDataUrl(450_000, ((i + p) % 200) + 1);
        const t0 = performance.now();
        const up = engine.uploadAsyncMediaAndAttach({
          actorId: 'acc_tek_01',
          entityKind: 'WORK_PHOTO',
          transactionId: meta.orderNumber,
          orderId: meta.orderId,
          shoeId: meta.shoeId,
          assignmentId: meta.asgId,
          stageType: p === 0 ? 'BEFORE' : p === 1 ? 'PROCESS' : 'AFTER',
          originalDataUrl: photoPayload,
          thumbnailDataUrl: thumbPhoto,
          mediumDataUrl: medPhoto,
          idempotencyKey: `bench_img_${i}_${p}`,
        });
        uploadLatenciesMs.push(performance.now() - t0);
        if (up.media.deduplicated) dedupHits += 1;
      }
    }

    // Scenario A: Legacy Full Snapshot vs After Paginated + Thumbnail-Only Open Transaction List
    const legacySnapshotT0 = performance.now();
    const fullSnap = engine.getFullSnapshot();
    const fullSnapBytes = Buffer.byteLength(JSON.stringify(fullSnap), 'utf8');
    const legacySnapshotMs = performance.now() - legacySnapshotT0;

    // Legacy inline base64 snapshot bloat comparison (500 photos * ~600 KB base64 inline in app_kv)
    const legacyInlinePhotoPayloadBytes = totalPhotosAttempted * origPhoto.length;
    const legacyFullPayloadWithPhotosBytes = fullSnapBytes + legacyInlinePhotoPayloadBytes;

    const afterListT0 = performance.now();
    const paginatedOrders = engine.getOrdersPaginated('acc_tek_01', { page: 1, pageSize: 25 });
    const afterListJsonBytes = Buffer.byteLength(JSON.stringify(paginatedOrders), 'utf8');
    // 25 transactions * ~32 KB thumbnail loaded on screen (lazy)
    const afterThumbMediaBytes = 25 * 32_000;
    const afterListMs = performance.now() - afterListT0;

    // Scenario C & D: Delta Sync after 1 mutation vs Legacy 6-user Full Polling
    const cursorBeforeEdit = engine.syncMedia.getLatestCursor();
    engine.pushSyncMutations({
      actorId: 'acc_admin',
      deviceId: 'dev_bench_admin',
      mutations: [
        {
          idempotencyKey: 'bench_single_update',
          entityType: 'ORDER',
          recordId: createdOrderIds[0].orderId,
          expectedVersion: 1,
          patch: { notes: 'Benchmark delta update 1 record' },
        },
      ],
    });

    const deltaSyncLatenciesMs: number[] = [];
    let deltaSyncBytes = 0;
    for (let userIdx = 0; userIdx < 6; userIdx++) {
      const t0 = performance.now();
      const deltaRes = engine.getSyncChangesForMember({
        actorId: userIdx === 0 ? 'acc_owner' : userIdx === 1 ? 'acc_admin' : 'acc_tek_01',
        cursor: cursorBeforeEdit,
        limit: 50,
        deviceId: `dev_bench_user_${userIdx}`,
      });
      deltaSyncLatenciesMs.push(performance.now() - t0);
      deltaSyncBytes += Buffer.byteLength(JSON.stringify(deltaRes), 'utf8');
    }

    // Scenario G: Offline queue catchup (20 changes queued offline -> synced upon reconnect)
    const cursorBeforeOfflineBatch = engine.syncMedia.getLatestCursor();
    for (let k = 0; k < 20; k++) {
      engine.pushSyncMutations({
        actorId: 'acc_admin',
        deviceId: 'dev_bench_offline',
        mutations: [
          {
            idempotencyKey: `bench_offline_batch_${k}`,
            entityType: 'ORDER',
            recordId: createdOrderIds[k + 1].orderId,
            expectedVersion: 1,
            patch: { notes: `Offline sync batch ${k}` },
          },
        ],
      });
    }
    const catchupT0 = performance.now();
    const catchupRes = engine.getSyncChangesForMember({
      actorId: 'acc_tek_02',
      cursor: cursorBeforeOfflineBatch,
      limit: 100,
      deviceId: 'dev_bench_tek_02',
    });
    const catchupMs = performance.now() - catchupT0;
    const catchupBytes = Buffer.byteLength(JSON.stringify(catchupRes), 'utf8');

    const sortedDelta = [...deltaSyncLatenciesMs].sort((a, b) => a - b);
    const avgDeltaMs = sortedDelta.reduce((s, v) => s + v, 0) / sortedDelta.length;
    const p95DeltaMs = sortedDelta[Math.min(sortedDelta.length - 1, Math.floor(sortedDelta.length * 0.95))];

    const dash = engine.getSyncDashboardForOwner('acc_owner');
    const dbStats = fs.statSync(dbPath);
    const legacy6UserSnapshotBytes = legacyFullPayloadWithPhotosBytes * 6;
    const payloadReductionPct = Number(
      (((legacy6UserSnapshotBytes - deltaSyncBytes) / legacy6UserSnapshotBytes) * 100).toFixed(4)
    );
    const listMediaReductionPct = Number(
      (((legacyInlinePhotoPayloadBytes - afterThumbMediaBytes) / legacyInlinePhotoPayloadBytes) * 100).toFixed(2)
    );

    const summary = {
      dataset: {
        transactions: TX_COUNT,
        photosAttempted: totalPhotosAttempted,
        sqliteDbBytes: dbStats.size,
        inlineBase64PhotosRemaining: dash.databaseStats.inlineBase64PhotosRemaining,
      },
      beforeLegacy: {
        fullSnapshotJsonBytes: fullSnapBytes,
        fullSnapshotWithInline500PhotosBytes: legacyFullPayloadWithPhotosBytes,
        sixUserBroadcastBytes: legacy6UserSnapshotBytes,
        fullSnapshotBuildMs: Number(legacySnapshotMs.toFixed(2)),
      },
      afterEnterprise: {
        paginated25OrdersBytes: afterListJsonBytes,
        paginatedListQueryMs: Number(afterListMs.toFixed(2)),
        thumbnailOnly25PhotosBytes: afterThumbMediaBytes,
        sixUserDeltaSyncTotalBytes: deltaSyncBytes,
        avgDeltaSyncMs: Number(avgDeltaMs.toFixed(2)),
        p95DeltaSyncMs: Number(p95DeltaMs.toFixed(2)),
        offline20ChangesCatchupMs: Number(catchupMs.toFixed(2)),
        offline20ChangesCatchupBytes: catchupBytes,
        mediaDedupHits: dedupHits,
        mediaBandwidthSavedPct: dash.mediaStats.bandwidthSavedPct,
        deltaPayloadReductionVs6UserLegacyPct: payloadReductionPct,
        thumbnailListMediaReductionPct: listMediaReductionPct,
      },
    };

    console.log('[BENCHMARK_SUMMARY]', JSON.stringify(summary));

    assert.equal(dash.databaseStats.inlineBase64PhotosRemaining, 0);
    assert.ok(deltaSyncBytes < legacy6UserSnapshotBytes * 0.01, 'Delta sync harus < 1% dari full snapshot');
    assert.ok(dedupHits > 0, 'SHA-256 deduplication harus menangkap foto duplikat');
    assert.equal(catchupRes.changes.length, 20);
  } finally {
    engine.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
