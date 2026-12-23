import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { parseFirestoreRestFields } from '../server/firebaseAuthVerify.ts';
import { ProductionQueueEngine } from '../server/queueEngine.ts';
import { WORKSHOP_CLOUD_CONSTANTS } from '../src/data/masterData.ts';
import {
  buildAssignmentRecordFields,
  buildConfigDocFields,
  buildCustomerRecordFields,
  buildLedgerRecordFields,
  buildLedgerRecordShards,
  buildMemberRecordFields,
  buildOrderRecordFields,
  buildPhotoRecordFields,
  buildPhotoRecordShards,
  buildShoeRecordFields,
  chunkWriteOpsByLimits,
  clearFirestoreQuotaPause,
  computeHydratedUpdateDigest,
  db,
  estimateUtf8Bytes,
  finiteNum,
  FIRESTORE_QUOTA_UPGRADE_URL,
  FirestoreQuotaExceededError,
  handleFirestoreError,
  hasLegacySchemaDrift,
  isFirestoreQuotaError,
  isFirestoreQuotaPaused,
  isValidFirestoreId,
  markFirestoreQuotaExceeded,
  MAX_BATCH_BYTES,
  MAX_FIRESTORE_DOC_BYTES,
  MAX_FIRESTORE_PHOTO_CHARS,
  OperationType,
  reassembleLedgerShards,
  reassemblePhotoShards,
  splitBackupPayloadIntoHttpChunks,
  stableDigest,
  stripUndefinedDeep,
  toSafeFirestoreId,
} from '../src/services/firestoreSync.ts';
import type {
  Customer,
  NewShoeInput,
  Order,
  PosOrderBillingInput,
  Shoe,
  WorkAssignment,
  WorkshopMember,
} from '../src/types/models.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

test('firebase-applet-config & blueprint define named Firestore database and all 12 collections', () => {
  assert.equal(firebaseConfig.projectId, 'serene-academy-zdrm3');
  assert.equal(
    firebaseConfig.firestoreDatabaseId,
    'ai-studio-reshoesbanjarbar-bc3a4e09-c2b2-471b-b96a-e8603578cb25'
  );
  assert.ok(db, 'Firestore client instance must initialize');

  const blueprintRaw = fs.readFileSync(path.join(REPO_ROOT, 'firebase-blueprint.json'), 'utf8');
  const blueprint = JSON.parse(blueprintRaw) as {
    entities: Record<string, { properties: Record<string, unknown>; required: string[] }>;
    firestore: Record<string, { schema: string }>;
  };

  assert.equal(Object.keys(blueprint.entities).length, 12);
  assert.equal(Object.keys(blueprint.firestore).length, 12);
});

test('firestore.rules enforces default-deny, RBAC gates, sensitive field isolation, and temporal integrity', () => {
  const rules = fs.readFileSync(path.join(REPO_ROOT, 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /request\.auth\.token\.email == 'shoesre7@gmail\.com'/);
  assert.match(rules, /docId in \['ownerPinRecords', 'biConfig', 'marketingConfig'\]\s*\?\s*isWorkshopOwner\(workshopId\)/);
  assert.match(rules, /!isOwnerOnlyLedgerKind\(existing\(\)\.recordKind\)/);
  assert.match(rules, /'MKT_REPORT'/);
  assert.match(rules, /!isSensitiveFinanceKind\(existing\(\)\.recordKind\)/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rules, /incoming\(\)\.createdByUid == existing\(\)\.createdByUid/);
  assert.match(rules, /existing\(\)\.status != 'ARCHIVED'/);
  assert.match(rules, /\^\[a-zA-Z0-9_-\]\+\$/);
});

test('ID sanitizer and stripUndefinedDeep produce Firestore-safe values (Dirty Dozen defenses)', () => {
  const dirtyIds = ['', 'ord/123.45?foo=bar', '   ', '../evil/path', 'x'.repeat(300)];
  for (const raw of dirtyIds) {
    const safe = toSafeFirestoreId(raw, 'doc');
    assert.ok(isValidFirestoreId(safe), `Expected valid Firestore ID for "${raw}", got "${safe}"`);
    assert.ok(safe.length >= 1 && safe.length <= 128);
  }

  const cleaned = stripUndefinedDeep({
    a: 1,
    b: undefined,
    c: Number.NaN,
    d: Number.POSITIVE_INFINITY,
    nested: { x: undefined, y: 'ok', arr: [1, undefined, Number.NaN] },
  });
  assert.equal('b' in cleaned, false);
  assert.equal(cleaned.c, 0);
  assert.equal(cleaned.d, 0);
  assert.equal('x' in cleaned.nested, false);
  assert.deepEqual(cleaned.nested.arr, [1, null, 0]);
});

test('Entity field builders align strictly with firebase-blueprint.json and enforce caps & zero-leak', () => {
  const blueprint = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'firebase-blueprint.json'), 'utf8')) as {
    entities: Record<string, { required: string[] }>;
  };

  const assertMatchesBlueprint = (entityKey: string, fields: Record<string, unknown>) => {
    const entity = blueprint.entities[entityKey] as { required: string[]; properties: Record<string, unknown> };
    const requiredKeys = entity.required.filter((k) => k !== 'createdAt' && k !== 'updatedAt');
    const allowedKeys = Object.keys(entity.properties).filter((k) => k !== 'createdAt' && k !== 'updatedAt');
    const actualKeys = Object.keys(fields);
    const missingRequired = requiredKeys.filter((k) => !actualKeys.includes(k));
    const unexpectedKeys = actualKeys.filter((k) => !allowedKeys.includes(k));
    assert.deepEqual(missingRequired, [], `Missing required keys for ${entityKey}`);
    assert.deepEqual(unexpectedKeys, [], `Unexpected keys for ${entityKey}`);
    for (const [k, v] of Object.entries(fields)) {
      assert.notEqual(v, undefined, `Field ${entityKey}.${k} must never be undefined`);
    }
  };

  const now = Date.now();
  const member: WorkshopMember & { pinCode?: string; pinHash?: string } = {
    id: 'acc_owner',
    uid: 'acc_owner',
    firebaseUid: 'uid_owner_google',
    email: WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL,
    displayName: 'Owner ReShoes',
    role: 'OWNER',
    slotCode: 'OWNER',
    linkedTechnicianId: null,
    hasPin: true,
    pinUpdatedAt: now,
    active: true,
    createdAt: now,
    updatedAt: now,
    pinCode: '123456',
    pinHash: 'salt:secret',
  };
  const memberFields = buildMemberRecordFields(member, 'reshoes_main', 'uid_owner_google');
  assertMatchesBlueprint('WorkshopMemberRecord', memberFields);
  assert.equal('pinCode' in memberFields, false);
  assert.equal('pinHash' in memberFields, false);

  const customer: Customer = {
    id: 'cust_1',
    customerCode: 'CUST-0001',
    name: 'Budi',
    phone: '08123456789',
    address: null,
    firstTxAt: now,
    lastTxAt: now,
    totalOrders: 1,
    totalPairs: 1,
    totalSpentRp: 120000,
    segment: 'NEW',
    notes: null,
    createdAt: now,
    updatedAt: now,
  };
  assertMatchesBlueprint('CustomerRecord', buildCustomerRecordFields(customer, 'reshoes_main', 'uid_owner_google'));

  const order: Order = {
    id: 'ord_1',
    orderNumber: 'ORD-0001',
    entityType: 'CUSTOMER',
    customerId: 'cust_1',
    partnerId: null,
    partnerName: null,
    partnerOrderNumber: null,
    customerName: 'Budi',
    customerPhone: '08123456789',
    notes: null,
    status: 'OPEN',
    totalShoes: 1,
    archived: false,
    archiveBatchId: null,
    deadlineMillis: now + 86_400_000,
    createdAt: now,
    updatedAt: now,
    posSubtotalRp: 120000,
    expressFeeRp: 0,
    deliveryFeeRp: 0,
    discountRp: 0,
    otherDirectCostRp: 0,
    totalBillRp: 120000,
    downPaymentRp: 120000,
    amountPaidRp: 120000,
    paymentStatus: 'PAID',
    paymentMethod: 'QRIS',
    orderSource: 'POS_COUNTER',
    recognizedAtMillis: now,
  };
  assertMatchesBlueprint('OrderRecord', buildOrderRecordFields(order, 'reshoes_main', 'uid_owner_google'));

  const manyLines = Array.from({ length: 30 }, (_, idx) => ({
    serviceCatalogCode: `SVC_${idx}`,
    catalogDisplayName: `Service ${idx}`,
    serviceCode: 'DEEP_CLEAN' as const,
    financialCategory: 'DEEP_CLEANING' as const,
    posPriceRp: 50000,
    directMaterialCostRp: 5000,
    inventoryUsageQty: 0,
    extra: undefined,
  }));
  const shoe: Shoe = {
    id: 'shoe_1',
    orderId: 'ord_1',
    orderNumber: 'ORD-0001',
    shoeCode: 'WO-0001-1',
    queueCode: 'Q-001',
    entityType: 'CUSTOMER',
    customerId: 'cust_1',
    partnerId: null,
    partnerName: null,
    customerName: 'Budi',
    brand: 'Nike',
    model: 'Air Force 1',
    color: 'White',
    material: 'Leather',
    serviceCode: 'DEEP_CLEAN',
    serviceName: 'Deep Clean',
    serviceLines: manyLines,
    templateId: 'tpl_deep_clean',
    templateVersion: 1,
    initialConditionNotes: null,
    qrPayload: 'RESHOES:WO-0001-1',
    status: 'WAITING',
    currentStageIndex: 0,
    totalStages: 4,
    archived: false,
    archiveBatchId: null,
    deadlineMillis: now + 86_400_000,
    createdAt: now,
    updatedAt: now,
    serviceCatalogCode: 'DEEP_CLEAN_STD',
    financialCategory: 'DEEP_CLEANING',
    posPriceRp: 120000,
    directMaterialCostRp: 10000,
    otherDirectCostRp: 0,
    recognizedRevenueAtMillis: null,
    globalQueueSeq: 1,
    queueStatus: 'ACTIVE',
    holdReason: null,
    heldById: null,
    heldAtMillis: null,
    stageTransitionFlag: false,
    lastStageTransitionAtMillis: null,
    isExpressPriority: false,
    priorityReason: null,
  };
  const shoeFields = buildShoeRecordFields(shoe, 'reshoes_main', 'uid_owner_google');
  assertMatchesBlueprint('ShoeRecord', shoeFields);
  assert.equal((shoeFields.serviceLines as unknown[]).length, 20);

  const asg: WorkAssignment = {
    id: 'asg_1',
    orderId: 'ord_1',
    orderNumber: 'ORD-0001',
    shoeId: 'shoe_1',
    shoeCode: 'WO-0001-1',
    shoeSummary: 'Nike Air Force 1',
    serviceCode: 'DEEP_CLEAN',
    serviceName: 'Deep Clean',
    stageCode: 'INSPECTION',
    stageName: 'Inspeksi Awal',
    stageOrder: 0,
    requiredSkill: 'DEEP_CLEAN',
    estimatedMinutes: 20,
    wageSnapshotRp: 20000,
    requireQc: false,
    requirePhotoBefore: true,
    requirePhotoProcess: false,
    requirePhotoAfter: false,
    status: 'READY',
    technicianId: null,
    technicianName: null,
    assignedToAccountId: null,
    workNotes: null,
    qcRejectionReason: null,
    reworkCount: 0,
    photoCount: 0,
    archived: false,
    archiveBatchId: null,
    deadlineMillis: now + 86_400_000,
    queueNumber: 1,
    stageQueueKey: 'DEEP_CLEAN:INSPECTION',
    claimedAtMillis: null,
    startedAtMillis: null,
    completedAtMillis: null,
    approvedAtMillis: null,
    createdAt: now,
    updatedAt: now,
  };
  assertMatchesBlueprint('AssignmentRecord', buildAssignmentRecordFields(asg, 'reshoes_main', 'uid_owner_google'));

  const oversizedPhoto = buildPhotoRecordFields(
    {
      kind: 'ORDER',
      item: {
        id: 'op_big',
        orderId: 'ord_1',
        shoeId: null,
        docType: 'INITIAL_CONDITION',
        imageDataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(MAX_FIRESTORE_PHOTO_CHARS + 100),
        isPrimary: true,
        caption: null,
        uploadedById: 'acc_owner',
        uploadedByName: 'Owner',
        fileSizeBytes: MAX_FIRESTORE_PHOTO_CHARS + 120,
        createdAt: now,
      },
    },
    'reshoes_main',
    'uid_owner_google'
  );
  assert.equal(oversizedPhoto, null);

  const okPhoto = buildPhotoRecordFields(
    {
      kind: 'ORDER',
      item: {
        id: 'op_ok',
        orderId: 'ord_1',
        shoeId: null,
        docType: 'INITIAL_CONDITION',
        imageDataUrl: 'data:image/png;base64,AAAA',
        isPrimary: true,
        caption: null,
        uploadedById: 'acc_owner',
        uploadedByName: 'Owner',
        fileSizeBytes: 120,
        createdAt: now,
      },
    },
    'reshoes_main',
    'uid_owner_google'
  );
  assert.ok(okPhoto);
  assertMatchesBlueprint('PhotoRecord', okPhoto);

  const oversizedConfig = buildConfigDocFields('inventoryItems', 'reshoes_main', 'uid_owner_google', {
    dataMap: null,
    itemsList: Array.from({ length: 300 }, (_, i) => ({ id: `item_${i}` })),
  });
  assertMatchesBlueprint('ConfigDocRecord', oversizedConfig);
  assert.equal((oversizedConfig.itemsList as unknown[]).length, 250);

  const opexLedger = buildLedgerRecordFields(
    'OPEX',
    'opex_1',
    'opex_1',
    '2026-12',
    now,
    { title: 'Listrik', receiptImageDataUrl: 'data:image/png;base64,' + 'B'.repeat(400_000) },
    'reshoes_main',
    'uid_owner_google'
  );
  assertMatchesBlueprint('LedgerRecord', opexLedger);
  assert.equal((opexLedger.payload as Record<string, unknown>).receiptImageDataUrl, null);
});

test('ProductionQueueEngine tracks needsCloudRestore on fresh boot and binds Firebase UID', () => {
  const engine = new ProductionQueueEngine(':memory:');
  assert.equal(engine.freshDatabaseOnBoot, true);
  assert.equal(engine.getNeedsCloudRestore(), true);
  assert.equal(engine.getPublicAccounts().needsCloudRestore, true);

  const authRes = engine.authenticateWithEmail(
    WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL,
    'firebase_uid_owner_999'
  );
  assert.equal(authRes.member.role, 'OWNER');
  assert.equal(authRes.member.firebaseUid, 'firebase_uid_owner_999');

  const shoe: NewShoeInput = {
    brand: 'Adidas',
    model: 'Samba',
    color: 'Black',
    material: 'Leather',
    serviceCode: 'DEEP_CLEAN',
    initialConditionNotes: 'Test',
    serviceCatalogCode: 'DEEP_CLEAN_STD',
    catalogDisplayName: 'Deep Clean',
    financialCategory: 'DEEP_CLEANING',
    posPriceRp: 120_000,
    directMaterialCostRp: 20_000,
    inventoryUsageQty: 0,
  };
  const billing: PosOrderBillingInput = {
    expressFeeRp: 0,
    deliveryFeeRp: 0,
    discountRp: 0,
    amountPaidRp: 120_000,
    paymentMethod: 'QRIS',
    orderSource: 'POS_COUNTER',
  };

  engine.createOrderWithShoes(authRes.member.id, {
    customerName: 'Test Pelanggan',
    customerPhone: '081234567890',
    deadlineDays: 2,
    shoes: [shoe],
    billing,
  });
  assert.equal(engine.getNeedsCloudRestore(), false);
  assert.equal(engine.getCloudRestoreMode(), 'NONE');
});

test('parseFirestoreRestFields decodes Firestore REST v1 documents safely', () => {
  const decoded = parseFirestoreRestFields({
    id: { stringValue: 'acc_invited_admin' },
    role: { stringValue: 'ADMIN' },
    active: { booleanValue: true },
    hasPin: { booleanValue: false },
    pinUpdatedAt: { nullValue: null },
    recordCreatedAt: { integerValue: '1760000000000' },
    ratio: { doubleValue: 1.5 },
  });
  assert.equal(decoded.id, 'acc_invited_admin');
  assert.equal(decoded.role, 'ADMIN');
  assert.equal(decoded.active, true);
  assert.equal(decoded.hasPin, false);
  assert.equal(decoded.pinUpdatedAt, null);
  assert.equal(decoded.recordCreatedAt, 1760000000000);
  assert.equal(decoded.ratio, 1.5);
});

test('Cold boot supports invited staff hydration, PARTIAL_TECH queue restore, and Admin cold recovery merge', () => {
  const engine = new ProductionQueueEngine(':memory:');
  assert.equal(engine.getCloudRestoreMode(), 'FULL_REQUIRED');

  // 1. Invited Technician logs in via Firestore verification on cold container
  const techMember = engine.upsertVerifiedCloudMember({
    id: 'acc_cloud_tech',
    firebaseUid: 'uid_cloud_tech',
    email: 'techcloud@gmail.com',
    displayName: 'Teknisi Cloud',
    role: 'TECHNICIAN',
    slotCode: 'TEK-99',
    linkedTechnicianId: 'tech_01',
    active: true,
  });
  assert.equal(techMember.role, 'TECHNICIAN');
  assert.equal(engine.getNeedsCloudRestore(), true);
  assert.equal(engine.getCloudRestoreMode(), 'FULL_REQUIRED');

  const now = Date.now();
  const baseOrder: Order = {
    id: 'ord_cloud_1',
    orderNumber: 'ORD-CLOUD-1',
    entityType: 'CUSTOMER',
    customerId: 'cust_cloud_1',
    partnerId: null,
    partnerName: null,
    partnerOrderNumber: null,
    customerName: 'Pelanggan Cloud',
    customerPhone: '08123456789',
    notes: null,
    status: 'OPEN',
    totalShoes: 1,
    archived: false,
    archiveBatchId: null,
    deadlineMillis: now + 86_400_000,
    createdAt: now - 10_000,
    updatedAt: now - 10_000,
    posSubtotalRp: 100_000,
    expressFeeRp: 0,
    deliveryFeeRp: 0,
    discountRp: 0,
    otherDirectCostRp: 0,
    totalBillRp: 100_000,
    downPaymentRp: 100_000,
    amountPaidRp: 100_000,
    paymentStatus: 'PAID',
    paymentMethod: 'QRIS',
    orderSource: 'POS_COUNTER',
    recognizedAtMillis: now - 10_000,
  };
  const baseShoe: Shoe = {
    id: 'shoe_cloud_1',
    orderId: 'ord_cloud_1',
    orderNumber: 'ORD-CLOUD-1',
    shoeCode: 'WO-CLOUD-1',
    queueCode: 'Q-001',
    entityType: 'CUSTOMER',
    customerId: 'cust_cloud_1',
    partnerId: null,
    partnerName: null,
    customerName: 'Pelanggan Cloud',
    brand: 'Nike',
    model: 'Dunk',
    color: 'White',
    material: 'Leather',
    serviceCode: 'DEEP_CLEAN',
    serviceName: 'Deep Clean',
    serviceLines: [],
    templateId: 'tpl_deep_clean',
    templateVersion: 1,
    initialConditionNotes: null,
    qrPayload: 'RESHOES:WO-CLOUD-1',
    status: 'WAITING',
    currentStageIndex: 0,
    totalStages: 2,
    archived: false,
    archiveBatchId: null,
    deadlineMillis: now + 86_400_000,
    createdAt: now - 10_000,
    updatedAt: now - 10_000,
    serviceCatalogCode: 'DEEP_CLEAN_STD',
    financialCategory: 'DEEP_CLEANING',
    posPriceRp: 100_000,
    directMaterialCostRp: 10_000,
    otherDirectCostRp: 0,
    recognizedRevenueAtMillis: null,
    globalQueueSeq: 1,
    queueStatus: 'ACTIVE',
    holdReason: null,
    heldById: null,
    heldAtMillis: null,
    stageTransitionFlag: false,
    lastStageTransitionAtMillis: null,
    isExpressPriority: false,
    priorityReason: null,
  };
  const baseAsg: WorkAssignment = {
    id: 'asg_cloud_1',
    orderId: 'ord_cloud_1',
    orderNumber: 'ORD-CLOUD-1',
    shoeId: 'shoe_cloud_1',
    shoeCode: 'WO-CLOUD-1',
    shoeSummary: 'Nike Dunk',
    serviceCode: 'DEEP_CLEAN',
    serviceName: 'Deep Clean',
    stageCode: 'INSPECTION',
    stageName: 'Inspeksi Awal',
    stageOrder: 0,
    requiredSkill: 'DEEP_CLEAN',
    estimatedMinutes: 20,
    wageSnapshotRp: 15_000,
    requireQc: false,
    requirePhotoBefore: false,
    requirePhotoProcess: false,
    requirePhotoAfter: false,
    status: 'READY',
    technicianId: null,
    technicianName: null,
    assignedToAccountId: null,
    workNotes: null,
    qcRejectionReason: null,
    reworkCount: 0,
    photoCount: 0,
    archived: false,
    archiveBatchId: null,
    deadlineMillis: now + 86_400_000,
    queueNumber: 1,
    stageQueueKey: 'DEEP_CLEAN:INSPECTION',
    claimedAtMillis: null,
    startedAtMillis: null,
    completedAtMillis: null,
    approvedAtMillis: null,
    createdAt: now - 10_000,
    updatedAt: now - 10_000,
  };

  // 2. Technician hydrates production slice -> transitions to PARTIAL_TECH
  const techHydrate = engine.hydrateProductionSliceFromCloud(techMember.id, {
    exportedAt: now,
    schemaVersion: 4,
    snapshot: {
      orders: [baseOrder],
      shoes: [baseShoe],
      assignments: [baseAsg],
    },
  });
  assert.equal(techHydrate.hydrated, true);
  assert.equal(techHydrate.cloudRestoreMode, 'PARTIAL_TECH');
  assert.equal(engine.getNeedsCloudRestore(), true);

  // Technician claims task on cold container
  const claimRes = engine.claimStageTask({
    actorId: techMember.id,
    assignmentId: baseAsg.id,
    technicianId: 'tech_01',
  });
  assert.equal(claimRes.assignment.status, 'CLAIMED');

  // 3. Invited Admin logs in on cold container and restores full backup (with older assignment state)
  const adminMember = engine.upsertVerifiedCloudMember({
    id: 'acc_cloud_admin',
    firebaseUid: 'uid_cloud_admin',
    email: 'admincloud@gmail.com',
    displayName: 'Admin Cloud',
    role: 'ADMIN',
    slotCode: 'ADMIN-2',
    active: true,
  });

  const adminRestore = engine.restorePortableBackupWithSession(adminMember.id, {
    exportedAt: now,
    schemaVersion: 4,
    snapshot: {
      members: [adminMember, techMember],
      orders: [baseOrder],
      shoes: [baseShoe],
      assignments: [baseAsg], // Older READY state from before technician's live claim
    },
  });
  assert.equal(adminRestore.sessionMember.id, adminMember.id);
  assert.equal(engine.getNeedsCloudRestore(), false);
  assert.equal(engine.getCloudRestoreMode(), 'NONE');
  // Technician's newer CLAIMED task must be preserved during PARTIAL_TECH -> full merge!
  const mergedAsg = adminRestore.snapshot.assignments.find((a) => a.id === baseAsg.id);
  assert.ok(mergedAsg);
  assert.equal(mergedAsg.status, 'CLAIMED');
  assert.equal(mergedAsg.technicianId, 'tech_01');
});

test('Firestore payload sanitizer handles nested arrays, Dates, BigInt, reserved keys, -0, and finiteNum fallbacks', () => {
  const sampleDate = new Date('2026-12-09T08:00:00.000Z');
  const cleaned = stripUndefinedDeep({
    nestedArr: [[1, 2], [3, undefined]],
    createdDate: sampleDate,
    bigNum: BigInt(42),
    negZero: -0,
    emptyKey: 'keep',
    '': 'drop_empty',
    __name__: 'drop_reserved',
    fn: () => 'drop',
    setVal: new Set(['a', 'b']),
    mapVal: new Map([['k1', 10], ['__bad__', 20]]),
  }) as Record<string, unknown>;

  assert.deepEqual(cleaned.nestedArr, [{ items: [1, 2] }, { items: [3, null] }]);
  assert.equal(cleaned.createdDate, sampleDate.getTime());
  assert.equal(cleaned.bigNum, 42);
  assert.equal(Object.is(cleaned.negZero, -0), false);
  assert.equal(cleaned.negZero, 0);
  assert.equal('' in cleaned, false);
  assert.equal('__name__' in cleaned, false);
  assert.equal('fn' in cleaned, false);
  assert.deepEqual(cleaned.setVal, ['a', 'b']);
  assert.deepEqual(cleaned.mapVal, { k1: 10 });

  assert.equal(finiteNum(null, 999), 999);
  assert.equal(finiteNum('', 999), 999);
  assert.equal(finiteNum(false, 999), 999);
  assert.equal(finiteNum(0, 999), 0);
  assert.equal(finiteNum('250', 999), 250);

  // Canonical digest must ignore key insertion order
  assert.equal(
    stableDigest({ b: 2, a: 1, nested: { y: true, x: 'ok' } }),
    stableDigest({ nested: { x: 'ok', y: true }, a: 1, b: 2 })
  );
});

test('Firestore byte limits protect single documents (<950KB), batch commits (<4.5MB), and deduplicate paths', () => {
  // 1. Multi-byte UTF-8 photo that fits 850k chars but exceeds 950k UTF-8 bytes must be skipped safely
  const multiByteSvg = 'data:image/svg+xml;utf8,' + '🚀'.repeat(260_000); // 520k UTF-16 chars, >1MB UTF-8 bytes
  assert.ok(multiByteSvg.length < MAX_FIRESTORE_PHOTO_CHARS);
  const oversizedMultiBytePhoto = buildPhotoRecordFields(
    {
      kind: 'ORDER',
      item: {
        id: 'op_utf8_big',
        orderId: 'ord_1',
        shoeId: null,
        docType: 'INITIAL_CONDITION',
        imageDataUrl: multiByteSvg,
        isPrimary: false,
        caption: null,
        uploadedById: 'acc_owner',
        uploadedByName: 'Owner',
        fileSizeBytes: multiByteSvg.length,
        createdAt: 1760000000000,
      },
    },
    'reshoes_main',
    'uid_owner'
  );
  assert.equal(oversizedMultiBytePhoto, null);

  // 2. LedgerRecord with oversized nested media or huge payload stays safely below MAX_FIRESTORE_DOC_BYTES
  const hugeLedger = buildLedgerRecordFields(
    'AI_ASSESSMENT',
    'ai_1',
    'shoe_1',
    null,
    1760000000000,
    {
      id: 'ai_1',
      nested: { inlineImage: 'data:image/jpeg;base64,' + 'A'.repeat(400_000) },
      hugeText: 'X'.repeat(1_200_000),
    },
    'reshoes_main',
    'uid_owner'
  );
  assert.ok(estimateUtf8Bytes(hugeLedger) <= MAX_FIRESTORE_DOC_BYTES);
  assert.equal(((hugeLedger.payload as Record<string, unknown>).nested as Record<string, unknown>).inlineImage, null);

  // 3. ConfigDocRecord trims oversized lists below MAX_FIRESTORE_DOC_BYTES
  const hugeConfig = buildConfigDocFields('catalogItems', 'reshoes_main', 'uid_owner', {
    dataMap: { ok: true },
    itemsList: Array.from({ length: 120 }, (_, i) => ({ id: `cat_${i}`, blob: 'B'.repeat(20_000) })),
  });
  assert.ok(estimateUtf8Bytes(hugeConfig) <= MAX_FIRESTORE_DOC_BYTES);

  // 4. WriteBatch chunker splits heavy payloads below MAX_BATCH_BYTES and deduplicates identical paths
  const heavyPayload = { blob: 'C'.repeat(800_000) };
  const chunks = chunkWriteOpsByLimits([
    { kind: 'create', path: 'workshops/w/photos/p1', fields: { id: 'p1', ...heavyPayload } },
    { kind: 'create', path: 'workshops/w/photos/p1', fields: { id: 'p1_latest', ...heavyPayload } },
    ...Array.from({ length: 7 }, (_, i) => ({
      kind: 'create' as const,
      path: `workshops/w/photos/p_${i + 2}`,
      fields: { id: `p_${i + 2}`, ...heavyPayload },
    })),
  ]);
  const totalOps = chunks.reduce((acc, c) => acc + c.length, 0);
  assert.equal(totalOps, 8); // p1 deduplicated + 7 others = 8
  assert.ok(chunks.length >= 2, 'Expected heavy photo batch to split into multiple chunks below 4.5 MiB');
  for (const c of chunks) {
    const chunkBytes = c.reduce((sum, op) => sum + estimateUtf8Bytes(op.fields ?? {}) + 512, 0);
    assert.ok(chunkBytes <= MAX_BATCH_BYTES + 1_000_000);
  }
});

test('Multi-MB photo sharding and ledger sharding split >1 MiB payloads into valid Firestore docs and reassemble losslessly', () => {
  // 1. 2.4 MB WORK photo (3.4 shards at 700k chars/shard -> 4 shard documents)
  const bigWorkDataUrl = 'data:image/jpeg;base64,' + 'W'.repeat(2_400_000);
  const workShards = buildPhotoRecordShards(
    {
      kind: 'WORK',
      item: {
        id: 'photo_work_hd_01',
        assignmentId: 'asg_01',
        shoeId: 'shoe_01',
        shoeCode: 'WO-0001',
        photoType: 'AFTER',
        imageDataUrl: bigWorkDataUrl,
        caption: 'Foto HD 2.4MB selesai pengerjaan',
        uploadedById: 'acc_tech_1',
        uploadedByName: 'Budi Teknisi',
        fileSizeBytes: bigWorkDataUrl.length,
        createdAt: 1765000000000,
      },
    },
    'reshoes_main',
    'uid_tech_1'
  );
  assert.equal(workShards.length, 4);
  for (const s of workShards) {
    assert.ok(isValidFirestoreId(String(s.id)));
    assert.ok(String(s.imageDataUrl).length <= MAX_FIRESTORE_PHOTO_CHARS);
    assert.ok(estimateUtf8Bytes(s) <= MAX_FIRESTORE_DOC_BYTES);
    assert.ok(String(s.docType).startsWith('SHARD:'));
    assert.ok(String(s.docType).length <= 40);
  }

  // 2. 3.1 MB ORDER photo (-> 5 shard documents)
  const bigOrderDataUrl = 'data:image/png;base64,' + 'O'.repeat(3_100_000);
  const orderShards = buildPhotoRecordShards(
    {
      kind: 'ORDER',
      item: {
        id: 'photo_ord_hd_02',
        orderId: 'ord_01',
        shoeId: 'shoe_01',
        docType: 'INITIAL_CONDITION',
        imageDataUrl: bigOrderDataUrl,
        isPrimary: true,
        caption: 'Foto kondisi awal resolusi penuh',
        uploadedById: 'acc_admin_1',
        uploadedByName: 'Siti Admin',
        fileSizeBytes: bigOrderDataUrl.length,
        createdAt: 1765000001000,
      },
    },
    'reshoes_main',
    'uid_admin_1'
  );
  assert.equal(orderShards.length, 5);
  for (const s of orderShards) {
    assert.ok(isValidFirestoreId(String(s.id)));
    assert.ok(String(s.imageDataUrl).length <= MAX_FIRESTORE_PHOTO_CHARS);
    assert.ok(estimateUtf8Bytes(s) <= MAX_FIRESTORE_DOC_BYTES);
    assert.ok(String(s.photoType).startsWith('SHARD:'));
    assert.ok(String(s.photoType).length <= 40);
  }

  // Reassemble shuffled shards
  const shuffledPhotoDocs = [...orderShards.slice().reverse(), ...workShards.slice().reverse()];
  const reassembledPhotos = reassemblePhotoShards(shuffledPhotoDocs);
  assert.equal(reassembledPhotos.workPhotos.length, 1);
  assert.equal(reassembledPhotos.orderPhotos.length, 1);
  assert.equal(reassembledPhotos.workPhotos[0].id, 'photo_work_hd_01');
  assert.equal(reassembledPhotos.workPhotos[0].photoType, 'AFTER');
  assert.equal(reassembledPhotos.workPhotos[0].imageDataUrl.length, bigWorkDataUrl.length);
  assert.equal(reassembledPhotos.workPhotos[0].imageDataUrl, bigWorkDataUrl);
  assert.equal(reassembledPhotos.orderPhotos[0].id, 'photo_ord_hd_02');
  assert.equal(reassembledPhotos.orderPhotos[0].docType, 'INITIAL_CONDITION');
  assert.equal(reassembledPhotos.orderPhotos[0].isPrimary, true);
  assert.equal(reassembledPhotos.orderPhotos[0].imageDataUrl.length, bigOrderDataUrl.length);
  assert.equal(reassembledPhotos.orderPhotos[0].imageDataUrl, bigOrderDataUrl);

  // 3. Multi-MB LedgerRecord sharding & reassembly (e.g. OPEX with 1.8 MB receipt image)
  const bigReceiptDataUrl = 'data:image/jpeg;base64,' + 'R'.repeat(1_800_000);
  const ledgerShards = buildLedgerRecordShards(
    'OPEX',
    'opex_big_receipt_1',
    'BAHAN_BAKU',
    '2026-12',
    1765000002000,
    {
      id: 'opex_big_receipt_1',
      title: 'Pembelian bahan kimia grosir',
      amountRp: 4500000,
      receiptImageDataUrl: bigReceiptDataUrl,
      createdAt: 1765000002000,
    },
    'reshoes_main',
    'uid_owner'
  );
  assert.ok(ledgerShards.length >= 3);
  for (const ls of ledgerShards) {
    assert.ok(isValidFirestoreId(String(ls.id)));
    assert.ok(estimateUtf8Bytes(ls) <= MAX_FIRESTORE_DOC_BYTES);
  }
  const reassembledLedgerMap = reassembleLedgerShards(
    ledgerShards
      .slice()
      .reverse()
      .map((d) => ({
        id: String(d.id),
        recordKind: d.recordKind as 'OPEX',
        payload: d.payload as Record<string, unknown>,
      }))
  );
  const opexList = reassembledLedgerMap.get('OPEX') ?? [];
  assert.equal(opexList.length, 1);
  assert.equal(opexList[0].id, 'opex_big_receipt_1');
  assert.equal(opexList[0].receiptImageDataUrl, bigReceiptDataUrl);
});

test('splitBackupPayloadIntoHttpChunks and appendBackupPayloadSlice restore multi-chunk payloads losslessly', () => {
  const engine = new ProductionQueueEngine(':memory:');
  const owner = engine
    .getFullSnapshot()
    .members.find((m) => m.role === 'OWNER' && m.active)!;

  const now = Date.now();
  const sampleOrders: Order[] = Array.from({ length: 4 }, (_, i) => ({
    id: `ord_chunk_${i + 1}`,
    orderNumber: `RS-20261209-C0${i + 1}`,
    entityType: 'CUSTOMER',
    customerId: null,
    partnerId: null,
    partnerName: null,
    partnerOrderNumber: null,
    customerName: `Pelanggan Chunk ${i + 1}`,
    customerPhone: '08123456789',
    notes: null,
    status: 'IN_PROGRESS',
    totalShoes: 1,
    archived: false,
    archiveBatchId: null,
    deadlineMillis: now + 86_400_000,
    createdAt: now - i * 1000,
    updatedAt: now - i * 1000,
    posSubtotalRp: 75000,
    expressFeeRp: 0,
    deliveryFeeRp: 0,
    discountRp: 0,
    otherDirectCostRp: 0,
    totalBillRp: 75000,
    downPaymentRp: 75000,
    amountPaidRp: 75000,
    paymentStatus: 'PAID',
    paymentMethod: 'QRIS',
    orderSource: 'POS_COUNTER',
    recognizedAtMillis: now,
  }));

  const sampleShoes: Shoe[] = sampleOrders.map((o, i) => ({
    id: `shoe_chunk_${i + 1}`,
    orderId: o.id,
    orderNumber: o.orderNumber,
    shoeCode: `WO-C0${i + 1}`,
    queueCode: `DC-0${i + 1}`,
    entityType: 'CUSTOMER',
    customerId: null,
    partnerId: null,
    partnerName: null,
    customerName: o.customerName,
    brand: 'Nike',
    model: 'Air Force 1',
    color: 'Putih',
    material: 'Leather',
    serviceCode: 'DEEP_CLEAN',
    serviceName: 'Deep Clean',
    serviceLines: [],
    templateId: 'tpl_deep_clean',
    templateVersion: 1,
    initialConditionNotes: null,
    qrPayload: `RESHOES:WO-C0${i + 1}`,
    status: 'IN_PROGRESS',
    currentStageIndex: 0,
    totalStages: 2,
    archived: false,
    archiveBatchId: null,
    deadlineMillis: o.deadlineMillis,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    serviceCatalogCode: 'DC_REG',
    financialCategory: 'DEEP_CLEANING',
    posPriceRp: 75000,
    directMaterialCostRp: 5000,
    otherDirectCostRp: 0,
    recognizedRevenueAtMillis: now,
    globalQueueSeq: i + 1,
    queueStatus: 'ACTIVE',
  }));

  const sampleWorkPhotos = Array.from({ length: 6 }, (_, i) => ({
    id: `wp_chunk_${i + 1}`,
    assignmentId: `asg_chunk_${(i % 4) + 1}`,
    shoeId: `shoe_chunk_${(i % 4) + 1}`,
    shoeCode: `WO-C0${(i % 4) + 1}`,
    photoType: 'BEFORE' as const,
    imageDataUrl: 'data:image/jpeg;base64,' + 'P'.repeat(250_000),
    caption: `Foto #${i + 1}`,
    uploadedById: owner.id,
    uploadedByName: owner.displayName,
    fileSizeBytes: 250_000,
    createdAt: now - i * 500,
  }));

  const fullBackup = {
    exportedAt: now,
    schemaVersion: 5,
    snapshot: {
      orders: sampleOrders,
      shoes: sampleShoes,
      assignments: [],
      workPhotos: sampleWorkPhotos,
    },
  };

  // Force 550 KB max chunk size so the ~1.5 MB backup splits across basePayload + multiple appendSlices
  const plan = splitBackupPayloadIntoHttpChunks(fullBackup, 550_000);
  assert.ok(plan.appendSlices.length >= 2, 'Expected backup to split into basePayload + >=2 append slices');

  const baseRes = engine.restorePortableBackupWithSession(owner.id, plan.basePayload);
  let latestSnapshot = baseRes.snapshot;
  for (const slice of plan.appendSlices) {
    latestSnapshot = engine.appendBackupPayloadSlice(owner.id, slice);
  }

  assert.equal(latestSnapshot.orders.length, 4);
  assert.equal(latestSnapshot.shoes.length, 4);
  assert.equal(latestSnapshot.workPhotos.length, 6);
  for (let i = 0; i < 6; i++) {
    const found = latestSnapshot.workPhotos.find((p) => p.id === `wp_chunk_${i + 1}`);
    assert.ok(found);
    assert.equal(found.imageDataUrl.length, 250_000 + 'data:image/jpeg;base64,'.length);
  }
});

test('SSOT: ProductionQueueEngine persists stateVersion, storageEpoch, and cloudRevision across restarts on disk', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes_ssot_test_'));
  const dbPath = path.join(tmpDir, 'ssot.db');
  try {
    const engine1 = new ProductionQueueEngine(dbPath);
    const initialSnap = engine1.getFullSnapshot();
    const owner = initialSnap.members.find((m) => m.role === 'OWNER');
    assert.ok(owner);
    const epoch1 = engine1.getStorageEpoch();
    assert.ok(epoch1.startsWith('ssot_epoch_'));
    const v1 = engine1.getStateVersion();

    // Perform mutations and advance cloudRevision watermark
    engine1.syncNonQueueCollections(owner.id, {
      customers: [
        {
          id: 'cust_ssot_1',
          name: 'Pelanggan SSOT',
          phone: '081234567890',
          notes: 'Single Trust Source',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ],
    });
    engine1.markCloudRestoreResolved(owner.id, 42);
    const vAfterMut = engine1.getStateVersion();
    assert.ok(vAfterMut > v1, 'stateVersion must increment monotonically on transaction commit');
    assert.equal(engine1.getCloudRevision(), 42);
    engine1.close();

    // Restart engine on the same SQLite file: stateVersion, storageEpoch, and cloudRevision must NOT reset
    const engine2 = new ProductionQueueEngine(dbPath);
    assert.equal(engine2.getStorageEpoch(), epoch1, 'storageEpoch must remain stable across normal restarts');
    assert.ok(
      engine2.getStateVersion() >= vAfterMut,
      `Restarted engine stateVersion (${engine2.getStateVersion()}) must be >= persisted version (${vAfterMut})`
    );
    assert.equal(engine2.getCloudRevision(), 42, 'cloudRevision watermark must persist across restarts');
    const snap2 = engine2.getFullSnapshot();
    assert.equal(snap2.customers.length, 1);
    assert.equal(snap2.customers[0]?.id, 'cust_ssot_1');
    assert.equal(snap2.storageEpoch, epoch1);
    assert.equal(snap2.cloudRevision, 42);

    // Full backup restore must rotate storageEpoch so connected frontends force-apply the new authority epoch
    const restoreRes = engine2.restorePortableBackupWithSession(owner.id, {
      snapshot: {
        orders: [],
        shoes: [],
        assignments: [],
        customers: [],
      },
    });
    const epochAfterRestore = engine2.getStorageEpoch();
    assert.notEqual(epochAfterRestore, epoch1, 'Full restore must rotate storageEpoch');
    assert.equal(restoreRes.snapshot.storageEpoch, epochAfterRestore);
    engine2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Firestore quota circuit breaker detects free-tier daily quota errors, pauses cleanly, and exposes upgrade URL', () => {
  clearFirestoreQuotaPause();
  assert.equal(isFirestoreQuotaPaused(), false);
  assert.equal(
    FIRESTORE_QUOTA_UPGRADE_URL,
    'https://console.firebase.google.com/project/serene-academy-zdrm3/firestore/databases/ai-studio-reshoesbanjarbar-bc3a4e09-c2b2-471b-b96a-e8603578cb25/data?openUpgradeDialog=true'
  );

  const sampleErr = new Error(
    "Quota limit exceeded. Cause - Quota exceeded for quota metric 'Free daily read units per project (free tier database)'"
  );
  assert.equal(isFirestoreQuotaError(sampleErr), true);
  assert.equal(isFirestoreQuotaError(new Error('Missing or insufficient permissions')), false);

  assert.throws(
    () => handleFirestoreError(sampleErr, OperationType.GET, 'workshops/reshoes_main'),
    (err: unknown) =>
      err instanceof FirestoreQuotaExceededError &&
      err.operationType === OperationType.GET &&
      err.path === 'workshops/reshoes_main' &&
      err.quotaUrl === FIRESTORE_QUOTA_UPGRADE_URL
  );
  assert.equal(isFirestoreQuotaPaused(), true);

  clearFirestoreQuotaPause();
  assert.equal(isFirestoreQuotaPaused(), false);
  markFirestoreQuotaExceeded(sampleErr);
  assert.equal(isFirestoreQuotaPaused(), true);
  clearFirestoreQuotaPause();
});

test('SOP_DOC ledger records match blueprint and firestore.rules allows all workshop staff to manage SOP_DOC', () => {
  const now = Date.now();
  const sopLedger = buildLedgerRecordFields(
    'SOP_DOC',
    'sop_123',
    'SOP-OPS-01',
    null,
    now,
    {
      id: 'sop_123',
      code: 'SOP-OPS-01',
      title: 'SOP Cuci Sepatu',
      category: 'OPERASIONAL',
      driveUrl: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view',
    },
    'reshoes_main',
    'uid_tech_google'
  );

  const blueprint = JSON.parse(fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8')) as {
    entities: {
      LedgerRecord: {
        properties: { recordKind: { enum: string[] } };
        required: string[];
      };
    };
  };
  assert.ok(
    blueprint.entities.LedgerRecord.properties.recordKind.enum.includes('SOP_DOC'),
    'firebase-blueprint.json must include SOP_DOC in LedgerRecord.recordKind.enum'
  );
  assert.equal(sopLedger.recordKind, 'SOP_DOC');
  assert.equal(sopLedger.workshopId, 'reshoes_main');
  assert.equal(sopLedger.entityId, 'SOP-OPS-01');
  assert.equal(typeof sopLedger.id, 'string');

  const rulesContent = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  assert.ok(rulesContent.includes("'SOP_DOC'"), 'firestore.rules must allow SOP_DOC recordKind');
  assert.ok(
    rulesContent.includes("existing().recordKind == 'SOP_DOC' && isWorkshopStaff(workshopId)"),
    'firestore.rules must allow all active workshop staff to delete SOP_DOC ledger records'
  );
});

test('computeHydratedUpdateDigest aligns with updateFields and hasLegacySchemaDrift detects drifted Firestore docs', () => {
  const now = Date.now();
  const member: WorkshopMember = {
    id: 'acc_owner',
    uid: 'acc_owner',
    firebaseUid: '49aJjGT6jRUlCDF8SdiovKsFBt53',
    email: WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL,
    displayName: 'Owner ReShoes',
    role: 'OWNER',
    slotCode: 'OWNER',
    linkedTechnicianId: null,
    hasPin: false,
    pinUpdatedAt: null,
    active: true,
    createdAt: now - 1000,
    updatedAt: now,
  };
  const fullMember = buildMemberRecordFields(member, 'reshoes_main', '49aJjGT6jRUlCDF8SdiovKsFBt53');
  const hydratedDoc = {
    ...fullMember,
    createdAt: { seconds: 1700000000, nanoseconds: 0 },
    updatedAt: { seconds: 1700000000, nanoseconds: 0 },
  };
  const memberUpdateDigest = stableDigest({
    uid: fullMember.uid,
    email: fullMember.email,
    displayName: fullMember.displayName,
    role: fullMember.role,
    slotCode: fullMember.slotCode,
    linkedTechnicianId: fullMember.linkedTechnicianId,
    hasPin: fullMember.hasPin,
    pinUpdatedAt: fullMember.pinUpdatedAt,
    active: fullMember.active,
    recordUpdatedAt: fullMember.recordUpdatedAt,
  });
  assert.equal(computeHydratedUpdateDigest('members', hydratedDoc, 'OWNER'), memberUpdateDigest);
  assert.equal(hasLegacySchemaDrift(hydratedDoc, fullMember), false);

  // Legacy doc missing createdByUid or containing extra legacy keys or numeric createdAt must flag drift
  assert.equal(
    hasLegacySchemaDrift({ ...hydratedDoc, firebaseUid: 'legacy_uid' }, fullMember),
    true
  );
  assert.equal(
    hasLegacySchemaDrift({ ...hydratedDoc, createdAt: now }, fullMember),
    true
  );
  const { createdByUid: _omitted, ...missingCreator } = hydratedDoc;
  assert.equal(hasLegacySchemaDrift(missingCreator, fullMember), true);
});

test('PhotoRecord Firebase Storage download URLs + metadata match blueprint and reassemble losslessly', () => {
  const blueprint = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'firebase-blueprint.json'), 'utf8')
  ) as {
    entities: {
      PhotoRecord: { properties: Record<string, unknown> };
    };
  };
  const allowedKeys = new Set(Object.keys(blueprint.entities.PhotoRecord.properties));

  const thumbUrl =
    'https://firebasestorage.googleapis.com/v0/b/serene-academy-zdrm3.firebasestorage.app/o/workshops%2Freshoes-banjarbaru%2Fphotos%2Fwph_1%2Fthumbnail.webp?alt=media&token=t1';
  const medUrl =
    'https://firebasestorage.googleapis.com/v0/b/serene-academy-zdrm3.firebasestorage.app/o/workshops%2Freshoes-banjarbaru%2Fphotos%2Fwph_1%2Fmedium.webp?alt=media&token=t2';
  const origUrl =
    'https://firebasestorage.googleapis.com/v0/b/serene-academy-zdrm3.firebasestorage.app/o/workshops%2Freshoes-banjarbaru%2Fphotos%2Fwph_1%2Foriginal.webp?alt=media&token=t3';

  const photoFields = buildPhotoRecordFields(
    {
      kind: 'WORK',
      item: {
        id: 'wph_1',
        photoId: 'wph_1',
        assignmentId: 'asg_1',
        shoeId: 'shoe_1',
        shoeCode: 'WO-0001',
        photoType: 'AFTER',
        imageDataUrl: medUrl,
        thumbnailUrl: thumbUrl,
        mediumUrl: medUrl,
        originalUrl: origUrl,
        thumbnailPath: 'workshops/reshoes-banjarbaru/photos/wph_1/thumbnail.webp',
        mediumPath: 'workshops/reshoes-banjarbaru/photos/wph_1/medium.webp',
        originalPath: 'workshops/reshoes-banjarbaru/photos/wph_1/original.webp',
        storageProvider: 'FIREBASE_STORAGE',
        storageBucket: 'serene-academy-zdrm3.firebasestorage.app',
        checksumSha256: 'abc123sha256',
        mimeType: 'image/webp',
        imageWidth: 1600,
        imageHeight: 1200,
        sourcePlatform: 'ANDROID_APK',
        verifiedAt: 1765000005000,
        caption: 'Hasil selesai cuci premium',
        uploadedById: 'acc_tech_1',
        uploadedByName: 'Budi',
        fileSizeBytes: 245000,
        createdAt: 1765000000000,
      },
    },
    'reshoes_main',
    'uid_tech_1'
  );

  assert.ok(photoFields);
  for (const key of Object.keys(photoFields)) {
    assert.ok(allowedKeys.has(key), `Unexpected PhotoRecord field not in blueprint: ${key}`);
  }
  assert.equal(photoFields.storageProvider, 'FIREBASE_STORAGE');
  assert.equal(photoFields.storageBucket, 'serene-academy-zdrm3.firebasestorage.app');
  assert.equal(photoFields.imageDataUrl, medUrl);
  assert.equal(photoFields.thumbnailUrl, thumbUrl);
  assert.equal(photoFields.mediumUrl, medUrl);
  assert.equal(photoFields.originalUrl, origUrl);
  assert.equal(photoFields.checksumSha256, 'abc123sha256');
  assert.equal(photoFields.sourcePlatform, 'ANDROID_APK');

  const reassembled = reassemblePhotoShards([photoFields]);
  assert.equal(reassembled.workPhotos.length, 1);
  assert.equal(reassembled.workPhotos[0].storageProvider, 'FIREBASE_STORAGE');
  assert.equal(reassembled.workPhotos[0].storageBucket, 'serene-academy-zdrm3.firebasestorage.app');
  assert.equal(reassembled.workPhotos[0].thumbnailUrl, thumbUrl);
  assert.equal(reassembled.workPhotos[0].mediumUrl, medUrl);
  assert.equal(reassembled.workPhotos[0].originalUrl, origUrl);
  assert.equal(reassembled.workPhotos[0].thumbnailPath, 'workshops/reshoes-banjarbaru/photos/wph_1/thumbnail.webp');
  assert.equal(reassembled.workPhotos[0].mimeType, 'image/webp');
  assert.equal(reassembled.workPhotos[0].imageWidth, 1600);
  assert.equal(reassembled.workPhotos[0].imageHeight, 1200);
  assert.equal(reassembled.workPhotos[0].sourcePlatform, 'ANDROID_APK');
  assert.equal(reassembled.workPhotos[0].verifiedAt, 1765000005000);

  const storageRulesText = fs.readFileSync(path.join(REPO_ROOT, 'storage.rules'), 'utf8');
  assert.ok(storageRulesText.includes('.data.active == true'), 'storage.rules must enforce active staffAccess');
  assert.ok(storageRulesText.includes('workshops/{workshopId}/photos/{photoId}/{fileName}'));
});

