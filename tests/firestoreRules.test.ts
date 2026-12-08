import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { ProductionQueueEngine } from '../server/queueEngine.ts';
import { WORKSHOP_CLOUD_CONSTANTS } from '../src/data/masterData.ts';
import {
  buildAssignmentRecordFields,
  buildConfigDocFields,
  buildCustomerRecordFields,
  buildLedgerRecordFields,
  buildMemberRecordFields,
  buildOrderRecordFields,
  buildPhotoRecordFields,
  buildShoeRecordFields,
  db,
  isValidFirestoreId,
  MAX_FIRESTORE_PHOTO_CHARS,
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
  assert.match(rules, /docId == 'ownerPinRecords'\s*\?\s*isWorkshopOwner\(workshopId\)/);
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
    const expectedKeys = blueprint.entities[entityKey].required.filter(
      (k) => k !== 'createdAt' && k !== 'updatedAt'
    );
    const actualKeys = Object.keys(fields).sort();
    assert.deepEqual(actualKeys, [...expectedKeys].sort(), `Key mismatch for ${entityKey}`);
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
});
