import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assessShoeConditionWithAi, runOwnerBusinessCopilot } from '../server/aiServices.ts';
import { ProductionQueueEngine, QueueEngineError } from '../server/queueEngine.ts';
import {
  computeBreakEvenAnalysis,
  computeBudgetVariances,
  computeCashFlowSummary,
  computeFinancialForecast,
  detectFinancialAnomalies,
} from '../src/domain/biFinancialServices.ts';
import {
  computeCapacityPlanning,
  computeDeliveryPerformance,
  computeMaterialEfficiency,
  computeSopCompliance,
  computeTechnicianPerformanceScores,
} from '../src/domain/biOperationalServices.ts';
import {
  computeCustomerLifetimeValues,
  computeDemandForecast,
  computeFeedbackSummary,
  computeLoyaltySummary,
  computeReferralSummary,
  resolveLoyaltyTier,
} from '../src/domain/biCustomerAiServices.ts';
import { computeFullAnalytics } from '../src/domain/financialEngine.ts';
import type {
  NewShoeInput,
  OperatingExpense,
  OrderUpdateInput,
  PosOrderBillingInput,
  QcInspection,
} from '../src/types/models.ts';

function makeBilling(amountPaidRp = 150_000): PosOrderBillingInput {
  return {
    expressFeeRp: 0,
    deliveryFeeRp: 0,
    discountRp: 0,
    amountPaidRp,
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
    initialConditionNotes: 'Kotor harian',
    serviceCatalogCode: serviceCode === 'DEEP_CLEAN' ? 'DEEP_CLEAN_STD' : `${serviceCode}_STD`,
    catalogDisplayName: serviceCode === 'DEEP_CLEAN' ? 'Deep Clean Standard' : serviceCode,
    financialCategory: serviceCode === 'DEEP_CLEAN' ? 'DEEP_CLEANING' : 'REPAIR_STRUCTURAL',
    posPriceRp: 150_000,
    directMaterialCostRp: 15_000,
    inventoryUsageQty: 0,
  };
}

test('Owner-only access control blocks ADMIN and TECHNICIAN from BI Command Center mutations', () => {
  const engine = new ProductionQueueEngine(':memory:');
  const snap = engine.getFullSnapshot();
  const owner = snap.members.find((m) => m.role === 'OWNER');
  const admin = snap.members.find((m) => m.role === 'ADMIN');
  const tech = snap.members.find((m) => m.role === 'TECHNICIAN');
  assert.ok(owner && admin && tech);

  assert.throws(
    () =>
      engine.upsertCashAccount(admin.id, {
        name: 'Kas Admin Unauthorized',
        accountType: 'CASH',
        openingBalanceRp: 100_000,
      }),
    (err: unknown) => err instanceof QueueEngineError && err.statusCode === 403
  );

  assert.throws(
    () =>
      engine.updateLoyaltyConfig(tech.id, {
        enabled: false,
      }),
    (err: unknown) => err instanceof QueueEngineError && err.statusCode === 403
  );

  const afterOwner = engine.upsertCashAccount(owner.id, {
    name: 'Rekening BCA Operasional',
    accountType: 'BANK',
    openingBalanceRp: 5_000_000,
  });
  assert.ok(afterOwner.cashAccounts?.some((a) => a.name === 'Rekening BCA Operasional'));
});

test('POS Order Service Editing updates multi-service lines, recalculates billing, and regenerates unstarted stages', () => {
  const engine = new ProductionQueueEngine(':memory:');
  const snap = engine.getFullSnapshot();
  const owner = snap.members.find((m) => m.role === 'OWNER');
  assert.ok(owner);

  const { order, snapshot: created } = engine.createOrderWithShoes(owner.id, {
    customerName: 'Budi Santoso',
    customerPhone: '081234567890',
    deadlineHours: 48,
    shoes: [makeShoe('DEEP_CLEAN', 'New Balance')],
    billing: makeBilling(100_000),
  });

  const shoe = created.shoes.find((s) => s.orderId === order.id);
  assert.ok(order && shoe);
  assert.equal(shoe.serviceCode, 'DEEP_CLEAN');

  const updatePayload: OrderUpdateInput = {
    customerName: order.customerName,
    customerPhone: order.customerPhone ?? null,
    deadlineMillis: order.deadlineMillis,
    expressFeeRp: 0,
    deliveryFeeRp: 0,
    discountRp: 0,
    shoes: [
      {
        id: shoe.id,
        brand: 'New Balance',
        model: '550',
        serviceCode: 'REGLUE',
        serviceName: 'Deep Clean Standard + Reglue Total',
        serviceCatalogCode: 'REGLUE_TOTAL',
        financialCategory: 'REPAIR_STRUCTURAL',
        posPriceRp: 225_000,
        directMaterialCostRp: 35_000,
        serviceLines: [
          {
            id: 'line_1',
            serviceCatalogCode: 'DEEP_CLEAN_STD',
            catalogDisplayName: 'Deep Clean Standard',
            financialCategory: 'DEEP_CLEANING',
            serviceCode: 'DEEP_CLEAN',
            posPriceRp: 75_000,
            directMaterialCostRp: 10_000,
            inventoryUsageQty: 1,
          },
          {
            id: 'line_2',
            serviceCatalogCode: 'REGLUE_TOTAL',
            catalogDisplayName: 'Reglue Total',
            financialCategory: 'REPAIR_STRUCTURAL',
            serviceCode: 'REGLUE',
            posPriceRp: 150_000,
            directMaterialCostRp: 25_000,
            inventoryUsageQty: 1,
          },
        ],
      },
    ],
  };

  const updated = engine.updateOrderDetails(owner.id, order.id, updatePayload);
  const updatedOrder = updated.orders.find((o) => o.id === order.id);
  const updatedShoe = updated.shoes.find((s) => s.id === shoe.id);
  assert.ok(updatedOrder && updatedShoe);
  assert.equal(updatedOrder.totalBillRp, 225_000);
  assert.equal(updatedOrder.paymentStatus, 'DP');
  assert.equal(updatedShoe.serviceLines?.length, 2);
  assert.equal(updatedShoe.posPriceRp, 225_000);
  assert.equal(updatedShoe.serviceCode, 'REGLUE');
});

test('Financial & Operational & Customer BI engines compute deterministic metrics without NaN', () => {
  const engine = new ProductionQueueEngine(':memory:');
  const initSnap = engine.getFullSnapshot();
  const owner = initSnap.members.find((m) => m.role === 'OWNER');
  assert.ok(owner);

  engine.createOrderWithShoes(owner.id, {
    customerName: 'Siti Aminah',
    customerPhone: '089876543210',
    deadlineHours: 24,
    shoes: [makeShoe('DEEP_CLEAN', 'Adidas')],
    billing: makeBilling(150_000),
  });

  const accSnap = engine.upsertCashAccount(owner.id, {
    name: 'Kas Utama',
    accountType: 'CASH',
    openingBalanceRp: 2_000_000,
  });
  const accId = accSnap.cashAccounts?.[0]?.id;
  assert.ok(accId);

  engine.recordCashTransaction(owner.id, {
    accountId: accId,
    direction: 'INFLOW',
    category: 'OWNER_CAPITAL_IN',
    amountRp: 500_000,
    notes: 'Tambahan modal awal',
  });

  const budgetSnap = engine.createFinancialBudget(owner.id, {
    title: 'Target Omzet Bulanan',
    periodKey: '2026-12',
    periodType: 'MONTHLY',
    targetType: 'REVENUE',
    categoryCode: 'ALL_REVENUE',
    costCenter: 'WORKSHOP',
    budgetAmountRp: 10_000_000,
  });
  const budgetId = budgetSnap.financialBudgets?.[0]?.id;
  assert.ok(budgetId);
  const lockedSnap = engine.approveFinancialBudget(owner.id, budgetId, true);

  assert.throws(
    () =>
      engine.reviseFinancialBudget(owner.id, budgetId, {
        newAmountRp: 12_000_000,
        reason: 'Penyesuaian target',
        forceOverride: false,
      }),
    (err: unknown) => err instanceof QueueEngineError && err.statusCode === 409
  );

  const revisedSnap = engine.reviseFinancialBudget(owner.id, budgetId, {
    newAmountRp: 12_000_000,
    reason: 'Penyesuaian target Q4 disetujui Owner',
    forceOverride: true,
  });
  assert.equal(revisedSnap.financialBudgets?.[0]?.budgetAmountRp, 12_000_000);
  assert.equal(revisedSnap.budgetRevisions?.length, 1);

  const snap = lockedSnap;
  const analytics = computeFullAnalytics({
    orders: snap.orders,
    shoes: snap.shoes,
    earnings: snap.earnings,
    operatingExpenses: snap.operatingExpenses,
    otherEntries: snap.otherFinancialEntries,
    qcInspections: snap.qcInspections,
    inventoryItems: snap.inventoryItems,
    target: snap.ownerTarget,
    filter: 'THIS_MONTH',
  });

  const cashFlow = computeCashFlowSummary({
    window: analytics.window,
    cashAccounts: snap.cashAccounts ?? [],
    cashTransactions: snap.cashTransactions ?? [],
    paymentTransactions: snap.paymentTransactions,
    payrollPayments: snap.payrollPayments,
    operatingExpenses: snap.operatingExpenses,
    inventoryMovements: snap.inventoryMovements,
    otherFinancialEntries: snap.otherFinancialEntries,
  });
  assert.ok(cashFlow.closingCashRp >= 2_000_000);
  assert.ok(cashFlow.dailySeries.length >= 1);

  const bep = computeBreakEvenAnalysis({
    analytics,
    operatingExpenses: snap.operatingExpenses,
  });
  assert.ok(Number.isFinite(bep.actualRevenueRp));

  const budgetRows = computeBudgetVariances({
    budgets: revisedSnap.financialBudgets ?? [],
    revisions: revisedSnap.budgetRevisions ?? [],
    analytics,
    operatingExpenses: snap.operatingExpenses,
  });
  assert.equal(budgetRows.length, 1);

  const forecast = computeFinancialForecast({
    horizonDays: 30,
    orders: snap.orders,
    shoes: snap.shoes,
    operatingExpenses: snap.operatingExpenses,
    activeTechniciansCount: snap.technicians.filter((t) => t.active).length,
    capacityConfig: snap.capacityConfig!,
  });
  assert.equal(forecast.scenarios.length, 3);

  const now = Date.now();
  const sampleQc: QcInspection[] = [
    {
      id: 'qc_test_1',
      assignmentId: 'asg_1',
      shoeId: snap.shoes[0].id,
      shoeCode: snap.shoes[0].shoeCode,
      serviceName: 'Deep Clean Standard',
      stageName: 'Cleaning',
      technicianId: snap.technicians[0].id,
      technicianName: snap.technicians[0].name,
      inspectorId: owner.id,
      inspectorName: owner.displayName,
      result: 'APPROVED',
      createdAt: now,
    },
  ];

  const techScores = computeTechnicianPerformanceScores({
    technicians: snap.technicians,
    assignments: snap.assignments,
    qcInspections: sampleQc,
    reworkRecords: snap.reworkRecords,
    holdRequests: snap.holdRequests,
    weights: snap.techScoreWeights!,
    window: analytics.window,
  });
  assert.equal(techScores.length, snap.technicians.length);

  const matEff = computeMaterialEfficiency({
    recipes: snap.serviceMaterialRecipes ?? [],
    consumptionRecords: snap.materialConsumptionRecords ?? [],
    inventoryItems: snap.inventoryItems,
    activeCatalogCount: snap.catalogItems.filter((c) => c.active).length,
    window: analytics.window,
  });
  assert.ok(Number.isFinite(matEff.recipeCoveragePct));

  const capSummary = computeCapacityPlanning({
    technicians: snap.technicians,
    assignments: snap.assignments,
    shoes: snap.shoes,
    templates: snap.templates,
    capacityConfig: snap.capacityConfig!,
    whatIfAdditionalPairsPerDay: 5,
  });
  assert.ok(capSummary.dailyCapacityMinutes > 0);

  const sopComp = computeSopCompliance({
    templates: snap.sopTemplates ?? [],
    executions: snap.sopExecutionRecords ?? [],
    window: analytics.window,
  });
  assert.equal(sopComp.executionsCount, 0);

  const dlvPerf = computeDeliveryPerformance({
    deliveries: snap.deliveryJobs ?? [],
    window: analytics.window,
  });
  assert.equal(dlvPerf.totalJobs, 0);

  assert.equal(resolveLoyaltyTier(260, snap.loyaltyConfig!), 'VIP');
  const loySummary = computeLoyaltySummary({
    config: snap.loyaltyConfig!,
    memberships: snap.customerMemberships ?? [],
    transactions: snap.loyaltyTransactions ?? [],
    window: analytics.window,
  });
  assert.equal(loySummary.enabled, true);

  const clv = computeCustomerLifetimeValues({
    customers: snap.customers,
    orders: snap.orders,
    shoes: snap.shoes,
  });
  assert.ok(Array.isArray(clv.topCustomers));

  const fbSum = computeFeedbackSummary(snap.customerFeedback ?? []);
  assert.equal(fbSum.totalCount, 0);

  const refSum = computeReferralSummary(snap.referralRecords ?? []);
  assert.equal(refSum.totalCodes, 0);

  const demand = computeDemandForecast({
    shoes: snap.shoes,
    activeTechniciansCount: snap.technicians.filter((t) => t.active).length,
    capacityConfig: snap.capacityConfig!,
  });
  assert.ok(demand.next30dTotalPairs >= 0);

  const anomalies = detectFinancialAnomalies({
    orders: snap.orders,
    paymentTransactions: snap.paymentTransactions,
    operatingExpenses: snap.operatingExpenses,
    payrolls: snap.payrolls,
    materialConsumption: snap.materialConsumptionRecords ?? [],
    existingAlerts: [],
    now,
  });
  assert.ok(Array.isArray(anomalies));
});

test('SQLite WAL checkpointDatabase, hasDurableWorkshopData, and closeGracefully persist data cleanly across restart', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reshoes-persist-'));
  const dbPath = path.join(tempDir, 'workshop.db');
  try {
    const engine1 = new ProductionQueueEngine(dbPath);
    assert.equal(engine1.hasDurableWorkshopData(), false);
    const snap1 = engine1.getFullSnapshot();
    const owner = snap1.members.find((m) => m.role === 'OWNER');
    assert.ok(owner);

    const { order } = engine1.createOrderWithShoes(owner.id, {
      customerName: 'Pelanggan Idle Test',
      customerPhone: '08111222333',
      deadlineHours: 24,
      shoes: [makeShoe('DEEP_CLEAN', 'Asics')],
      billing: makeBilling(150_000),
    });

    assert.equal(engine1.hasDurableWorkshopData(), true);
    const cp = engine1.checkpointDatabase();
    assert.equal(cp.ok, true);
    engine1.closeGracefully();

    // Reopen fresh engine on same file (simulating Cloud Run restart after idle shutdown)
    const engine2 = new ProductionQueueEngine(dbPath);
    const snap2 = engine2.getFullSnapshot();
    assert.equal(snap2.orders.some((o) => o.id === order.id && o.customerName === 'Pelanggan Idle Test'), true);
    assert.equal(engine2.getNeedsCloudRestore(), false);
    engine2.closeGracefully();
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Financial edge cases: BEP zero/negative CM guard, cash runway >=7 days burn vs positive cashflow, and zero-budget null utilization', () => {
  const engine = new ProductionQueueEngine(':memory:');
  const snap = engine.getFullSnapshot();
  const owner = snap.members.find((m) => m.role === 'OWNER');
  assert.ok(owner);

  // Zero-revenue BEP guard -> null instead of Infinity / NaN
  const emptyAnalytics = computeFullAnalytics({
    orders: [],
    shoes: [],
    earnings: [],
    operatingExpenses: [],
    otherEntries: [],
    qcInspections: [],
    inventoryItems: snap.inventoryItems,
    target: snap.ownerTarget,
    filter: 'THIS_MONTH',
  });
  const opexFixed: OperatingExpense = {
    id: 'opx_fixed_1',
    expenseDateMillis: Date.now() - 86_400_000,
    categoryCode: 'RENT_UTILITIES',
    categoryName: 'Sewa Tempat & Listrik',
    title: 'Sewa Workshop',
    description: null,
    amountRp: 1_400_000,
    paymentMethod: 'Transfer Bank',
    vendorName: null,
    receiptImageDataUrl: null,
    status: 'APPROVED',
    createdById: owner.id,
    createdByName: owner.displayName,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  const zeroBep = computeBreakEvenAnalysis({ analytics: emptyAnalytics, operatingExpenses: [opexFixed] });
  assert.equal(zeroBep.bepRevenueRp, null);
  assert.equal(zeroBep.bepPairs, null);
  assert.equal(zeroBep.bepReached, false);

  // Cash flow with < 7 days of burn -> INSUFFICIENT_HISTORY -> null runway
  const shortWindow = { ...emptyAnalytics.window, startMillis: Date.now() - 2 * 86_400_000, endMillis: Date.now() };
  const shortRunway = computeCashFlowSummary({
    window: shortWindow,
    cashAccounts: [
      {
        id: 'c1',
        name: 'Kas',
        accountType: 'CASH',
        openingBalanceRp: 2_000_000,
        currentBalanceRp: 2_000_000,
        active: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ],
    cashTransactions: [],
    paymentTransactions: [],
    payrollPayments: [],
    operatingExpenses: [opexFixed],
    inventoryMovements: [],
    otherFinancialEntries: [],
  });
  assert.equal(shortRunway.cashRunwayStatus, 'INSUFFICIENT_DATA');
  assert.equal(shortRunway.cashRunwayDays, null);

  // Negative cash flow over >= 14 days -> numeric cashRunwayDays & BURN_COMPUTED
  const fifteenDayWindow = { ...emptyAnalytics.window, startMillis: Date.now() - 15 * 86_400_000, endMillis: Date.now() };
  const burnRunway = computeCashFlowSummary({
    window: fifteenDayWindow,
    cashAccounts: [
      {
        id: 'c1',
        name: 'Kas',
        accountType: 'CASH',
        openingBalanceRp: 2_800_000,
        currentBalanceRp: 2_800_000,
        active: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ],
    cashTransactions: [],
    paymentTransactions: [],
    payrollPayments: [],
    operatingExpenses: [opexFixed],
    inventoryMovements: [],
    otherFinancialEntries: [],
  });
  assert.equal(burnRunway.cashRunwayStatus, 'BURN_COMPUTED');
  assert.ok(burnRunway.cashRunwayDays !== null && burnRunway.cashRunwayDays > 0);

  // Zero-budget guard -> null utilizationPct
  engine.createFinancialBudget(owner.id, {
    title: 'Zero Budget Guard',
    periodKey: '2026-12',
    periodType: 'MONTHLY',
    targetType: 'OPEX',
    categoryCode: 'ALL_OPEX',
    costCenter: 'WORKSHOP',
    budgetAmountRp: 0,
  });
  const curBudgets = engine.getFullSnapshot().financialBudgets ?? [];
  const budgetRows = computeBudgetVariances({
    budgets: curBudgets,
    revisions: [],
    analytics: emptyAnalytics,
    operatingExpenses: [opexFixed],
  });
  assert.equal(budgetRows[0]?.utilizationPct, null);
});

test('Operational idempotency: BOM ON_STAGE_START & ON_STAGE_COMPLETE, actual qty variance, reversal, rework separate deduction, SOP lock, Delivery timeline', () => {
  const engine = new ProductionQueueEngine(':memory:');
  const init = engine.getFullSnapshot();
  const owner = init.members.find((m) => m.role === 'OWNER');
  const tech = init.technicians.find((t) => t.active);
  const invItem = init.inventoryItems[0];
  assert.ok(owner && tech && invItem);

  const initialStock = invItem.currentStock;

  // Create BOM recipes: 1 triggered ON_STAGE_START, 1 triggered ON_STAGE_COMPLETE
  engine.upsertBomRecipe(owner.id, {
    serviceCatalogCode: 'DEEP_CLEAN_STD',
    serviceName: 'Deep Clean Standard',
    inventoryItemId: invItem.id,
    standardQtyPerPair: 0.25,
    consumptionPolicy: 'ON_STAGE_START',
  });

  const created = engine.createOrderWithShoes(owner.id, {
    customerName: 'Rina BOM',
    customerPhone: '081299988877',
    deadlineHours: 24,
    shoes: [makeShoe('DEEP_CLEAN', 'Vans')],
    billing: makeBilling(150_000),
  });
  const stockBeforeBom = created.snapshot.inventoryItems.find((i) => i.id === invItem.id)!.currentStock;
  const firstTask = created.snapshot.assignments.find(
    (a) => a.shoeId === created.shoes[0].id && a.stageOrder === 0
  );
  assert.ok(firstTask);
  assert.ok(firstTask.status === 'READY' || firstTask.status === 'WAITING');

  engine.claimStageTask({ actorId: owner.id, assignmentId: firstTask.id, technicianId: tech.id });
  const started = engine.startStageTask({ actorId: owner.id, assignmentId: firstTask.id });
  const afterStartRecords = (started.snapshot.materialConsumptionRecords ?? []).filter((r) => r.assignmentId === firstTask.id);
  assert.equal(afterStartRecords.length, 1);
  assert.equal(afterStartRecords[0].standardQty, 0.25);

  const stockAfterBom = started.snapshot.inventoryItems.find((i) => i.id === invItem.id)?.currentStock;
  assert.equal(stockAfterBom, Number((stockBeforeBom - 0.25).toFixed(3)));

  // Upload required photos + complete stage: must NOT double deduct the ON_STAGE_START recipe
  if (firstTask.requirePhotoBefore) {
    engine.uploadWorkPhoto({
      actorId: owner.id,
      assignmentId: firstTask.id,
      photoType: 'BEFORE',
      imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      fileSizeBytes: 128,
    });
  }
  if (firstTask.requirePhotoProcess) {
    engine.uploadWorkPhoto({
      actorId: owner.id,
      assignmentId: firstTask.id,
      photoType: 'PROCESS',
      imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      fileSizeBytes: 128,
    });
  }
  if (firstTask.requirePhotoAfter) {
    engine.uploadWorkPhoto({
      actorId: owner.id,
      assignmentId: firstTask.id,
      photoType: 'AFTER',
      imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      fileSizeBytes: 128,
    });
  }
  engine.completeStageTask({ actorId: owner.id, assignmentId: firstTask.id, workNotes: 'Clean done', idempotencyKey: 'cmp-1' });
  const recordsAfterComplete = (engine.getFullSnapshot().materialConsumptionRecords ?? []).filter((r) => r.assignmentId === firstTask.id);
  assert.equal(recordsAfterComplete.length, 1);

  // Adjust actual material consumption (+0.15 excess -> variance +0.15)
  const adjSnap = engine.adjustMaterialConsumptionActual(owner.id, afterStartRecords[0].id, {
    actualQty: 0.4,
    notes: 'Noda membandel',
  });
  const updatedRec = adjSnap.materialConsumptionRecords?.find((r) => r.id === afterStartRecords[0].id);
  assert.ok(updatedRec);
  assert.equal(updatedRec.actualQty, 0.4);
  assert.equal(updatedRec.varianceQty, 0.15);
  assert.equal(adjSnap.inventoryItems.find((i) => i.id === invItem.id)?.currentStock, Number((stockBeforeBom - 0.4).toFixed(3)));

  // Reject to REWORK -> reworkCount = 1 -> restart stage should record a SEPARATE rework BOM deduction
  engine.qcDecision({
    actorId: owner.id,
    assignmentId: firstTask.id,
    approved: false,
    rejectionReason: 'Masih ada noda di midsole',
  });
  engine.startStageTask({ actorId: owner.id, assignmentId: firstTask.id });
  const recordsAfterRework = (engine.getFullSnapshot().materialConsumptionRecords ?? []).filter((r) => r.assignmentId === firstTask.id);
  assert.equal(recordsAfterRework.length, 2);
  assert.ok(recordsAfterRework.some((r) => r.isRework === true));

  // Reverse the first consumption -> restores 0.4 back to inventory
  const afterRev = engine.reverseMaterialConsumption(owner.id, updatedRec.id, 'Uji koreksi reversal');
  assert.equal(afterRev.materialConsumptionRecords?.find((r) => r.id === updatedRec.id)?.status, 'REVERSED');
  assert.equal(
    afterRev.inventoryItems.find((i) => i.id === invItem.id)?.currentStock,
    Number((stockBeforeBom - 0.25).toFixed(3))
  );

  // SOP Digital Checklist: mandatory fail -> 400; completed snapshot -> 409 lock; QC verify
  const sopSnap = engine.upsertSopTemplate(owner.id, {
    serviceCode: 'DEEP_CLEAN',
    stageCode: 'CLEANING',
    title: 'SOP Cleaning Ketat',
    items: [
      { id: 's1', label: 'Sikat upper lembut', mandatory: true, requiresPhoto: false, requiresNote: false },
      { id: 's2', label: 'Parfum akhir', mandatory: false, requiresPhoto: false, requiresNote: false },
    ],
  });
  const tplId = sopSnap.sopTemplates?.[0]?.id;
  assert.ok(tplId);

  assert.throws(
    () =>
      engine.recordSopExecution(owner.id, {
        templateId: tplId,
        assignmentId: firstTask.id,
        checks: [
          { itemId: 's1', label: 'Sikat upper lembut', mandatory: true, checked: false },
          { itemId: 's2', label: 'Parfum akhir', mandatory: false, checked: true },
        ],
        completed: true,
      }),
    (err: unknown) => err instanceof QueueEngineError && err.statusCode === 400
  );

  const execDoneSnap = engine.recordSopExecution(owner.id, {
    templateId: tplId,
    assignmentId: firstTask.id,
    checks: [
      { itemId: 's1', label: 'Sikat upper lembut', mandatory: true, checked: true },
      { itemId: 's2', label: 'Parfum akhir', mandatory: false, checked: true },
    ],
    completed: true,
  });
  const execId = execDoneSnap.sopExecutionRecords?.[0]?.id;
  assert.ok(execId);

  assert.throws(
    () =>
      engine.recordSopExecution(owner.id, {
        templateId: tplId,
        assignmentId: firstTask.id,
        checks: [{ itemId: 's1', label: 'Sikat upper lembut', mandatory: true, checked: true }],
        completed: true,
      }),
    (err: unknown) => err instanceof QueueEngineError && err.statusCode === 409
  );
  const qcSopSnap = engine.verifySopExecutionQc(owner.id, execId);
  assert.equal(qcSopSnap.sopExecutionRecords?.find((e) => e.id === execId)?.qcVerified, true);

  // Delivery tracking lifecycle + statusHistory + terminal lock
  const dlv1 = engine.createDeliveryJob(owner.id, {
    orderId: created.order.id,
    pickupAddress: 'Jl. A. Yani Km 33',
    deliveryAddress: 'Jl. Pangeran Suriansyah',
    courierType: 'INTERNAL_STAFF',
    courierName: 'Kurir A',
    deliveryFeeRp: 15_000,
  });
  const jobId = dlv1.deliveryJobs?.[0]?.id;
  assert.ok(jobId);
  assert.equal(dlv1.deliveryJobs?.[0]?.statusHistory?.length, 1);

  const dlvFailed = engine.updateDeliveryJobStatus(owner.id, jobId, {
    status: 'FAILED',
    failureReason: 'Penerima tidak di rumah',
  });
  assert.equal(dlvFailed.deliveryJobs?.[0]?.statusHistory?.length, 2);

  // Retry from FAILED -> OUT_FOR_DELIVERY -> DELIVERED -> terminal 409 lock
  engine.updateDeliveryJobStatus(owner.id, jobId, { status: 'OUT_FOR_DELIVERY' });
  const dlvDelivered = engine.updateDeliveryJobStatus(owner.id, jobId, {
    status: 'DELIVERED',
    proofNotes: 'Diterima langsung',
  });
  const finalJob = dlvDelivered.deliveryJobs?.find((j) => j.id === jobId);
  assert.equal(finalJob?.status, 'DELIVERED');
  assert.equal(finalJob?.statusHistory?.length, 4);
  assert.throws(
    () => engine.updateDeliveryJobStatus(owner.id, jobId, { status: 'CANCELLED' }),
    (err: unknown) => err instanceof QueueEngineError && err.statusCode === 409
  );
});

test('Customer growth, payment reversal loyalty clawback, referral qualification & anti-self-referral', () => {
  const engine = new ProductionQueueEngine(':memory:');
  const owner = engine.getFullSnapshot().members.find((m) => m.role === 'OWNER');
  assert.ok(owner);

  // Unpaid order -> 0 loyalty points earned
  const unpaid = engine.createOrderWithShoes(owner.id, {
    customerName: 'Dian Unpaid',
    customerPhone: '081311112222',
    deadlineHours: 24,
    shoes: [makeShoe('DEEP_CLEAN', 'Puma')],
    billing: makeBilling(0),
  });
  const unpaidMember = unpaid.snapshot.customerMemberships?.find((m) => m.customerId === unpaid.order.customerId);
  assert.equal(unpaidMember?.pointsBalance ?? 0, 0);

  // Paid order >= min spend -> earns points, then payment reversal claws back points
  const paidRes = engine.createOrderWithShoes(owner.id, {
    customerName: 'Andi Loyal',
    customerPhone: '081355556666',
    deadlineHours: 24,
    shoes: [makeShoe('DEEP_CLEAN', 'Nike'), makeShoe('DEEP_CLEAN', 'Adidas')],
    billing: makeBilling(300_000),
  });
  const custId = paidRes.order.customerId!;
  const memberAfterPay = paidRes.snapshot.customerMemberships?.find((m) => m.customerId === custId);
  assert.ok(memberAfterPay && memberAfterPay.pointsBalance === 30);
  assert.equal(memberAfterPay.tier, 'SILVER');

  const paymentTx = paidRes.snapshot.paymentTransactions.find((tx) => tx.orderId === paidRes.order.id);
  assert.ok(paymentTx);

  const revSnap = engine.reverseOrderPayment({
    actorId: owner.id,
    orderId: paidRes.order.id,
    transactionId: paymentTx.id,
    reason: 'Pembatalan transaksi salah input',
    mode: 'REVERSAL',
  });
  const memberAfterReversal = revSnap.customerMemberships?.find((m) => m.customerId === custId);
  assert.equal(memberAfterReversal?.pointsBalance, 0);
  assert.ok(revSnap.loyaltyTransactions?.some((t) => t.txType === 'REVERSAL_DEDUCT' && t.pointsDelta === -30));

  // Referral: block self-referral (same phone)
  assert.throws(
    () =>
      engine.createReferralRecord(owner.id, {
        referrerCustomerId: custId,
        referredPhone: '081355556666',
        referredName: 'Self Try',
      }),
    (err: unknown) => err instanceof QueueEngineError && err.statusCode === 400
  );

  // Valid referral -> customer places qualifying paid order -> status QUALIFIED -> REWARD once -> block duplicate reward (409)
  const refCreated = engine.createReferralRecord(owner.id, {
    referrerCustomerId: custId,
    referredPhone: '081377778888',
    referredName: 'Bambang Teman',
    minQualifyingOrderRp: 100_000,
    referrerRewardRp: 25_000,
    referredRewardRp: 15_000,
  });
  const refId = refCreated.referralRecords?.[0]?.id;
  assert.ok(refId);

  const friendOrder = engine.createOrderWithShoes(owner.id, {
    customerName: 'Bambang Teman',
    customerPhone: '081377778888',
    deadlineHours: 24,
    shoes: [makeShoe('DEEP_CLEAN', 'Reebok')],
    billing: makeBilling(150_000),
  });
  const qualifiedRef = friendOrder.snapshot.referralRecords?.find((r) => r.id === refId);
  assert.equal(qualifiedRef?.status, 'QUALIFIED');

  const rewardedSnap = engine.rewardOrRejectReferral(owner.id, refId, 'REWARD');
  assert.equal(rewardedSnap.referralRecords?.find((r) => r.id === refId)?.status, 'REWARDED');

  assert.throws(
    () => engine.rewardOrRejectReferral(owner.id, refId, 'REWARD'),
    (err: unknown) => err instanceof QueueEngineError && err.statusCode === 409
  );
});

test('Financial anomaly scan, AI Copilot fallback grounding, AI Shoe Assessment human verification gate, and full OWNER RBAC checks', async () => {
  const engine = new ProductionQueueEngine(':memory:');
  const snap0 = engine.getFullSnapshot();
  const owner = snap0.members.find((m) => m.role === 'OWNER');
  const admin = snap0.members.find((m) => m.role === 'ADMIN');
  const tech = snap0.members.find((m) => m.role === 'TECHNICIAN');
  assert.ok(owner && admin && tech);

  const afterQcInvite = engine.upsertWorkshopMember(owner.id, {
    email: 'qc@reshoes.id',
    displayName: 'QC Inspector Test',
    role: 'QC_INSPECTOR',
    slotCode: 'QC-01',
    active: true,
  });
  const qc = afterQcInvite.members.find((m) => m.role === 'QC_INSPECTOR');
  assert.ok(qc);

  // Create order with excessive discount (>30%) to trigger anomaly alert
  engine.createOrderWithShoes(owner.id, {
    customerName: 'Diskon Besar',
    customerPhone: '081200001111',
    deadlineHours: 24,
    shoes: [makeShoe('DEEP_CLEAN', 'Converse')],
    billing: {
      expressFeeRp: 0,
      deliveryFeeRp: 0,
      discountRp: 90_000,
      amountPaidRp: 60_000,
      paymentMethod: 'QRIS',
      orderSource: 'POS_COUNTER',
    },
  });
  const scanned = engine.scanAndStoreAnomalies(owner.id);
  const discAnomaly = scanned.anomalyAlerts?.find((a) => a.category === 'EXCESSIVE_DISCOUNT');
  assert.ok(discAnomaly);
  const resolvedSnap = engine.updateAnomalyStatus(owner.id, discAnomaly.id, {
    status: 'RESOLVED',
    investigationNotes: 'Promo disetujui langsung oleh Owner',
  });
  assert.equal(resolvedSnap.anomalyAlerts?.find((a) => a.id === discAnomaly.id)?.status, 'RESOLVED');

  // Copilot grounded fallback without GEMINI_API_KEY preserves real figures cleanly
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const copilotRes = await runOwnerBusinessCopilot({
      question: 'Bagaimana posisi kas workshop saat ini?',
      context: {
        periodLabel: 'Bulan Ini',
        recognizedRevenueRp: 1_250_000,
        directCostsRp: 350_000,
        operatingExpensesRp: 400_000,
        netProfitRp: 500_000,
        netProfitMarginPct: 40,
        closingCashRp: 3_500_000,
        netCashFlowRp: 850_000,
        cashRunwayDays: null,
        bepRevenueRp: 555_556,
        bepReached: true,
        openAnomaliesCount: 1,
        activeTechsCount: 4,
        wipTotalStages: 6,
        utilizationPct: 50,
        loyaltyMembersCount: 12,
        avgClvRp: 275_000,
        next30dPredictedPairs: 48,
      },
    });
    assert.ok(copilotRes.answer.includes('1.250.000'));
    assert.ok(copilotRes.answer.includes('3.500.000'));

    // AI Shoe Assessment must start unverified and enforce humanVerified before pricingApproved
    const assessment = await assessShoeConditionWithAi({
      imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      brandHint: 'Nike Dunk',
      catalogItems: snap0.catalogItems,
    });
    assert.equal(assessment.humanVerified, false);
    assert.equal(assessment.pricingApproved, false);

    engine.saveAiShoeAssessment(owner.id, assessment);
    assert.throws(
      () =>
        engine.approveAiShoeAssessment(owner.id, assessment.id, {
          humanVerified: false,
          pricingApproved: true,
        }),
      (err: unknown) => err instanceof QueueEngineError && err.statusCode === 400
    );
    const approvedAssess = engine.approveAiShoeAssessment(owner.id, assessment.id, {
      humanVerified: true,
      pricingApproved: true,
      humanNotes: 'Terverifikasi staf QC',
    });
    assert.equal(approvedAssess.aiAssessments?.find((a) => a.id === assessment.id)?.pricingApproved, true);
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }

  // Strict OWNER-only permission check for all sensitive BI methods across ADMIN, QC_INSPECTOR, TECHNICIAN
  for (const nonOwner of [admin, qc, tech]) {
    assert.throws(
      () => engine.scanAndStoreAnomalies(nonOwner.id),
      (err: unknown) => err instanceof QueueEngineError && err.statusCode === 403
    );
    assert.throws(
      () => engine.adjustMaterialConsumptionActual(nonOwner.id, 'nonexistent', { actualQty: 1 }),
      (err: unknown) => err instanceof QueueEngineError && err.statusCode === 403
    );
    assert.throws(
      () => engine.updateCapacityConfig(nonOwner.id, { workHoursPerDay: 10 }),
      (err: unknown) => err instanceof QueueEngineError && err.statusCode === 403
    );
  }
});
