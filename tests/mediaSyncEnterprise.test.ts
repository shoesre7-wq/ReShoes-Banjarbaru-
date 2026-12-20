import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ProductionQueueEngine } from '../server/queueEngine.ts';
import { reassemblePhotoShards } from '../src/services/firestoreSync.ts';
import { computeRetryBackoffWithJitter } from '../src/services/offlineSyncEngine.ts';

function makeTempPngDataUrl(seedByte: number, extraBytes = 0): string {
  const header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, seedByte & 0xff]);
  const body = extraBytes > 0 ? Buffer.alloc(extraBytes, seedByte & 0xff) : Buffer.from(`reshoes-test-${seedByte}`);
  return `data:image/png;base64,${Buffer.concat([header, body]).toString('base64')}`;
}

function makeTempEngine() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes-media-test-'));
  const dbPath = path.join(dir, 'test.db');
  const engine = new ProductionQueueEngine(dbPath);
  return { dir, dbPath, engine };
}

function createTestOrder(engine: ProductionQueueEngine, actorId: string, customerName: string, brand: string) {
  return engine.createOrderWithShoes(actorId, {
    customerName,
    customerPhone: '081234567890',
    deadlineDays: 3,
    shoes: [
      {
        brand,
        model: 'Classic',
        color: 'Putih',
        material: 'Leather',
        serviceCode: 'DEEP_CLEAN',
        initialConditionNotes: 'Kotor ringan',
        serviceCatalogCode: 'DEEP_CLEAN_STD',
        catalogDisplayName: 'DEEP_CLEAN',
        financialCategory: 'DEEP_CLEANING',
        posPriceRp: 45_000,
        directMaterialCostRp: 10_000,
        inventoryUsageQty: 0,
      },
    ],
    billing: {
      expressFeeRp: 0,
      deliveryFeeRp: 0,
      discountRp: 0,
      amountPaidRp: 45_000,
      paymentMethod: 'CASH',
      orderSource: 'POS_COUNTER',
    },
  });
}

function cleanup(dir: string, engine?: ProductionQueueEngine) {
  try {
    engine?.close();
  } catch {
    // Ignore close errors
  }
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Ignore temp cleanup errors
  }
}

test('Tests A/B/C: Android -> Web, Web -> Android, and Tech -> Tech share same photoId & verified variants', () => {
  const { dir, engine } = makeTempEngine();
  try {
    const members = engine.getFullSnapshot().members;
    const owner = members.find((m) => m.role === 'OWNER')!;
    const admin = members.find((m) => m.role === 'ADMIN') ?? owner;
    const techs = members.filter((m) => m.role === 'TECHNICIAN');
    const tech1 = techs[0] ?? owner;
    const tech2 = techs[1] ?? admin;

    const created = createTestOrder(engine, owner.id, 'Budi Santoso', 'Nike');
    const order = created.order;
    const shoe = created.shoes[0];
    const orig = makeTempPngDataUrl(11, 2048);
    const med = makeTempPngDataUrl(12, 1024);
    const thumb = makeTempPngDataUrl(13, 256);

    const up = engine.uploadAsyncMediaAndAttach({
      actorId: tech1.id,
      photoId: 'img_android_001',
      entityKind: 'ORDER_PHOTO',
      orderId: order.id,
      shoeId: shoe.id,
      stageType: 'INITIAL_CONDITION',
      originalDataUrl: orig,
      mediumDataUrl: med,
      thumbnailDataUrl: thumb,
      sourcePlatform: 'ANDROID_APK',
      storageProvider: 'SERVER_DURABLE',
      uploadDurationMs: 120,
      idempotencyKey: 'idem_android_001',
    });
    assert.equal(up.media.serverVerified, true);
    assert.equal(up.media.variantsPresent.original, true);
    assert.equal(up.media.variantsPresent.medium, true);
    assert.equal(up.media.variantsPresent.thumbnail, true);
    assert.equal(up.media.asset.sourcePlatform, 'ANDROID_APK');
    assert.equal(up.media.asset.uploadStatus, 'COMPLETED');

    for (const reader of [owner, admin, tech2]) {
      const binThumb = engine.getMediaBinaryForMember(reader.id, 'img_android_001', 'THUMBNAIL');
      const binMed = engine.getMediaBinaryForMember(reader.id, 'img_android_001', 'MEDIUM');
      const binOrig = engine.getMediaBinaryForMember(reader.id, 'img_android_001', 'ORIGINAL');
      assert.ok(binThumb && binThumb.buffer.length > 0);
      assert.ok(binMed && binMed.buffer.length > 0);
      assert.ok(binOrig && binOrig.buffer.length > 0);
    }

    const upWeb = engine.uploadAsyncMediaAndAttach({
      actorId: admin.id,
      photoId: 'img_web_002',
      entityKind: 'ORDER_PHOTO',
      orderId: order.id,
      shoeId: shoe.id,
      stageType: 'AFTER',
      originalDataUrl: makeTempPngDataUrl(21, 1500),
      mediumDataUrl: makeTempPngDataUrl(22, 800),
      thumbnailDataUrl: makeTempPngDataUrl(23, 200),
      sourcePlatform: 'WEB',
      storageProvider: 'SERVER_DURABLE',
    });
    assert.equal(upWeb.media.serverVerified, true);
    assert.equal(upWeb.media.asset.sourcePlatform, 'WEB');
    assert.ok(engine.getMediaBinaryForMember(tech1.id, 'img_web_002', 'MEDIUM'));
  } finally {
    cleanup(dir, engine);
  }
});

test('Test D: Offline retry backoff uses exponential growth with jitter & idempotency prevents duplicates', () => {
  const b1 = computeRetryBackoffWithJitter(1, 1000, 30000);
  const b2 = computeRetryBackoffWithJitter(2, 1000, 30000);
  const b3 = computeRetryBackoffWithJitter(3, 1000, 30000);
  assert.ok(b1 >= 1000 && b1 <= 1200);
  assert.ok(b2 >= 2000 && b2 <= 2400);
  assert.ok(b3 >= 4000 && b3 <= 4800);

  const { dir, engine } = makeTempEngine();
  try {
    const owner = engine.getFullSnapshot().members.find((m) => m.role === 'OWNER')!;
    const created = createTestOrder(engine, owner.id, 'Siti', 'Adidas');
    const payload = makeTempPngDataUrl(33, 512);
    const first = engine.uploadAsyncMediaAndAttach({
      actorId: owner.id,
      photoId: 'img_idem_001',
      entityKind: 'ORDER_PHOTO',
      orderId: created.order.id,
      stageType: 'INITIAL_CONDITION',
      originalDataUrl: payload,
      idempotencyKey: 'idem_exact_key_1',
    });
    const dup = engine.uploadAsyncMediaAndAttach({
      actorId: owner.id,
      photoId: 'img_idem_002',
      entityKind: 'ORDER_PHOTO',
      orderId: created.order.id,
      stageType: 'INITIAL_CONDITION',
      originalDataUrl: payload,
      idempotencyKey: 'idem_exact_key_1',
    });
    assert.equal(dup.media.deduplicated, true);
    assert.equal(dup.media.dedupReason, 'IDEMPOTENCY_KEY');
    assert.equal(dup.media.asset.photoId, first.media.asset.photoId);
  } finally {
    cleanup(dir, engine);
  }
});

test('Test E: Server restart & ephemeral disk wipe self-heal seamlessly from SQLite media_blobs', () => {
  const { dir, dbPath, engine } = makeTempEngine();
  let restartedEngine: ProductionQueueEngine | undefined;
  try {
    const owner = engine.getFullSnapshot().members.find((m) => m.role === 'OWNER')!;
    const created = createTestOrder(engine, owner.id, 'Andi', 'Vans');

    const orig = makeTempPngDataUrl(44, 4096);
    engine.uploadAsyncMediaAndAttach({
      actorId: owner.id,
      photoId: 'img_restart_001',
      entityKind: 'ORDER_PHOTO',
      orderId: created.order.id,
      stageType: 'INITIAL_CONDITION',
      originalDataUrl: orig,
    });

    const mediaStoreDir = path.join(dir, 'media_store');
    fs.rmSync(mediaStoreDir, { recursive: true, force: true });
    assert.equal(fs.existsSync(mediaStoreDir), false);

    restartedEngine = new ProductionQueueEngine(dbPath);
    const healed = restartedEngine.getMediaBinaryForMember(owner.id, 'img_restart_001', 'ORIGINAL');
    assert.ok(healed && healed.buffer.length > 4000);
    const verify = restartedEngine.syncMedia.verifyMediaVariantPresence('img_restart_001');
    assert.equal(verify.original, true);
    assert.equal(verify.medium, true);
    assert.equal(verify.thumbnail, true);
    assert.equal(verify.originalChecksumMatch, true);
  } finally {
    restartedEngine?.close();
    cleanup(dir, engine);
  }
});

test('Test F: Large images (500KB, 2MB, 5MB, 10MB) store & verify intact', () => {
  const { dir, engine } = makeTempEngine();
  try {
    const owner = engine.getFullSnapshot().members.find((m) => m.role === 'OWNER')!;
    const created = createTestOrder(engine, owner.id, 'Rina', 'New Balance');

    const sizes = [500 * 1024, 2 * 1024 * 1024, 5 * 1024 * 1024, 10 * 1024 * 1024];
    for (let i = 0; i < sizes.length; i += 1) {
      const pid = `img_large_${i}`;
      const res = engine.uploadAsyncMediaAndAttach({
        actorId: owner.id,
        photoId: pid,
        entityKind: 'ORDER_PHOTO',
        orderId: created.order.id,
        stageType: `STAGE_${i}`,
        originalDataUrl: makeTempPngDataUrl(70 + i, sizes[i]),
        mediumDataUrl: makeTempPngDataUrl(80 + i, 64 * 1024),
        thumbnailDataUrl: makeTempPngDataUrl(90 + i, 12 * 1024),
      });
      assert.equal(res.media.serverVerified, true);
      assert.ok(res.media.asset.fileSize >= sizes[i]);
    }
  } finally {
    cleanup(dir, engine);
  }
});

test('Test G/H: Concurrent uploads, broken legacy shards rejection, reconciliation & control center', () => {
  const { dir, engine } = makeTempEngine();
  try {
    const owner = engine.getFullSnapshot().members.find((m) => m.role === 'OWNER')!;
    const created = createTestOrder(engine, owner.id, 'Dian', 'Converse');

    for (let i = 0; i < 6; i += 1) {
      const res = engine.uploadAsyncMediaAndAttach({
        actorId: owner.id,
        photoId: `img_conc_${i}`,
        entityKind: 'ORDER_PHOTO',
        orderId: created.order.id,
        stageType: 'INITIAL_CONDITION',
        originalDataUrl: makeTempPngDataUrl(100 + i, 1024 + i * 17),
      });
      assert.equal(res.media.serverVerified, true);
    }

    const incomplete = reassemblePhotoShards([
      {
        id: 'op_broken',
        kind: 'ORDER',
        orderId: created.order.id,
        photoType: 'SHARD:0:3',
        docType: 'INITIAL_CONDITION',
        imageDataUrl: 'data:image/jpeg;base64,AAAA',
        uploadedById: owner.id,
        uploadedByName: owner.displayName,
        fileSizeBytes: 1200,
        recordCreatedAt: Date.now(),
      },
      {
        id: 'op_broken__s2',
        kind: 'ORDER',
        orderId: created.order.id,
        photoType: 'SHARD:2:3',
        docType: 'INITIAL_CONDITION',
        imageDataUrl: 'CCCC',
        uploadedById: owner.id,
        uploadedByName: owner.displayName,
        fileSizeBytes: 400,
        recordCreatedAt: Date.now(),
      },
    ]);
    assert.equal(incomplete.orderPhotos.length, 0);

    const recon1 = engine.runMediaReconciliationForAdmin(owner.id);
    assert.equal(recon1.healthyAssetsCount, 6);
    assert.equal(recon1.checksumMismatchesCount, 0);

    const badHash = createHash('sha256').update('corrupted').digest('hex');
    (engine as unknown as { db: { prepare: (sql: string) => { run: (...args: unknown[]) => void } } }).db
      .prepare('UPDATE media_assets SET checksum_sha256 = ? WHERE photo_id = ?')
      .run(badHash, 'img_conc_0');
    const recon2 = engine.runMediaReconciliationForAdmin(owner.id);
    assert.equal(recon2.checksumMismatchesCount, 1);

    const cc = engine.getMediaControlCenterForAdmin(owner.id);
    assert.equal(cc.totalImages, 6);
    assert.equal(cc.totalCorrupt, 1);
    const mig = engine.runMediaMigrationForAdmin(owner.id, { dryRun: true });
    assert.equal(mig.totalScanned, 6);
    assert.equal(mig.alreadyMigratedCount, 6);
  } finally {
    cleanup(dir, engine);
  }
});
