import type {
  AnomalyAlert,
  BudgetRevision,
  CapacityConfig,
  CashAccount,
  CashTransaction,
  FinancialBudget,
  InventoryMovement,
  MaterialConsumptionRecord,
  OperatingExpense,
  Order,
  OtherFinancialEntry,
  PaymentTransaction,
  Payroll,
  PayrollPayment,
  Shoe,
} from '../types/models.ts';
import type { OwnerFinancialAnalytics, PeriodWindow, ProfitLossMetrics } from './financialEngine.ts';

// =========================================================================
// 1. CASH FLOW MANAGEMENT SERVICE
// =========================================================================

export interface CashFlowDailyPoint {
  dateMillis: number;
  label: string;
  inflowRp: number;
  outflowRp: number;
  netRp: number;
  endingBalanceRp: number;
}

export interface CashFlowSummary {
  openingCashRp: number;
  cashInflowRp: number;
  cashRefundOutflowRp: number;
  netPosCashInflowRp: number;
  opexOutflowRp: number;
  payrollOutflowRp: number;
  stockPurchaseOutflowRp: number;
  otherCashInflowRp: number;
  otherCashOutflowRp: number;
  cashOutflowRp: number;
  netCashFlowRp: number;
  closingCashRp: number;
  totalConfiguredAccountsBalanceRp: number;
  accounts: Array<CashAccount & { computedBalanceRp: number }>;
  cashRunwayDays: number | null;
  cashRunwayStatus: 'BURN_COMPUTED' | 'POSITIVE_CASHFLOW' | 'INSUFFICIENT_DATA';
  cashRunwayNote: string;
  forecast30dNetCashRp: number | null;
  dailySeries: CashFlowDailyPoint[];
}

export function computeCashFlowSummary(params: {
  window: PeriodWindow;
  cashAccounts: CashAccount[];
  cashTransactions: CashTransaction[];
  paymentTransactions: PaymentTransaction[];
  payrollPayments: PayrollPayment[];
  operatingExpenses: OperatingExpense[];
  inventoryMovements: InventoryMovement[];
  otherFinancialEntries: OtherFinancialEntry[];
}): CashFlowSummary {
  const {
    window,
    cashAccounts,
    cashTransactions,
    paymentTransactions,
    payrollPayments,
    operatingExpenses,
    inventoryMovements,
    otherFinancialEntries,
  } = params;

  const accountOpeningSum = cashAccounts
    .filter((a) => a.active)
    .reduce((sum, a) => sum + Math.round(a.openingBalanceRp || 0), 0);

  // Prior period net cash before window.startMillis
  const calcFlowUntil = (fromInclusive: number, toExclusive: number) => {
    let posIn = 0;
    let refundOut = 0;
    for (const tx of paymentTransactions) {
      if (tx.paymentDateMillis >= fromInclusive && tx.paymentDateMillis < toExclusive) {
        if (tx.transactionType === 'REFUND' || tx.transactionType === 'REVERSAL') {
          refundOut += Math.round(tx.amountRp || 0);
        } else {
          posIn += Math.round(tx.amountRp || 0);
        }
      }
    }

    let opexOut = 0;
    for (const op of operatingExpenses) {
      if (
        op.status === 'APPROVED' &&
        op.expenseDateMillis >= fromInclusive &&
        op.expenseDateMillis < toExclusive
      ) {
        opexOut += Math.round(op.amountRp || 0);
      }
    }

    let payrollOut = 0;
    for (const pp of payrollPayments) {
      if (pp.createdAt >= fromInclusive && pp.createdAt < toExclusive) {
        payrollOut += Math.round(pp.amountRp || 0);
      }
    }

    let stockOut = 0;
    for (const mv of inventoryMovements) {
      if (
        (mv.movementType === 'STOCK_IN' || mv.movementType === 'REORDER_RESTOCK') &&
        mv.quantityDelta > 0 &&
        mv.createdAt >= fromInclusive &&
        mv.createdAt < toExclusive
      ) {
        stockOut += Math.round(mv.quantityDelta * (mv.unitCostRp || 0));
      }
    }

    let otherIn = 0;
    let otherOut = 0;
    for (const oe of otherFinancialEntries) {
      if (oe.entryDateMillis >= fromInclusive && oe.entryDateMillis < toExclusive) {
        if (oe.entryType === 'OTHER_INCOME') otherIn += Math.round(oe.amountRp || 0);
        else otherOut += Math.round(oe.amountRp || 0);
      }
    }

    for (const ct of cashTransactions) {
      if (ct.transactionDateMillis >= fromInclusive && ct.transactionDateMillis < toExclusive) {
        // Avoid double-counting automatically mirrored POS/OPEX/Payroll categories if tracked via primary ledgers
        if (
          ct.category === 'OWNER_CAPITAL_IN' ||
          ct.category === 'OTHER_INFLOW'
        ) {
          otherIn += Math.round(ct.amountRp || 0);
        } else if (ct.category === 'OWNER_DRAWING' || ct.category === 'OTHER_OUTFLOW') {
          otherOut += Math.round(ct.amountRp || 0);
        }
      }
    }

    const totalIn = posIn + otherIn;
    const totalOut = refundOut + opexOut + payrollOut + stockOut + otherOut;
    return {
      posIn,
      refundOut,
      opexOut,
      payrollOut,
      stockOut,
      otherIn,
      otherOut,
      totalIn,
      totalOut,
      net: totalIn - totalOut,
    };
  };

  const priorFlow = calcFlowUntil(0, window.startMillis);
  const currentFlow = calcFlowUntil(window.startMillis, window.endMillis + 1);

  const openingCashRp = accountOpeningSum + priorFlow.net;
  const closingCashRp = openingCashRp + currentFlow.net;

  // Daily series inside active window (up to 31 points or aggregated cleanly)
  const dayMs = 86_400_000;
  const spanDays = Math.max(1, Math.min(90, Math.ceil((window.endMillis - window.startMillis + 1) / dayMs)));
  const dailySeries: CashFlowDailyPoint[] = [];
  let running = openingCashRp;
  for (let d = 0; d < spanDays; d++) {
    const startD = window.startMillis + d * dayMs;
    const endD = Math.min(window.endMillis + 1, startD + dayMs);
    const dayFlow = calcFlowUntil(startD, endD);
    running += dayFlow.net;
    const dt = new Date(startD);
    dailySeries.push({
      dateMillis: startD,
      label: `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`,
      inflowRp: dayFlow.totalIn,
      outflowRp: dayFlow.totalOut,
      netRp: dayFlow.net,
      endingBalanceRp: running,
    });
  }

  const activeWindowDays = dailySeries.filter((p) => p.inflowRp > 0 || p.outflowRp > 0).length;
  const avgDailyNet = spanDays > 0 ? currentFlow.net / spanDays : 0;

  let cashRunwayDays: number | null = null;
  let cashRunwayStatus: CashFlowSummary['cashRunwayStatus'] = 'INSUFFICIENT_DATA';
  let cashRunwayNote = 'Belum cukup histori transaksi aktif (>= 7 hari) untuk menghitung runway kas secara akurat.';

  if (activeWindowDays >= 7 || spanDays >= 14) {
    if (avgDailyNet < 0) {
      cashRunwayStatus = 'BURN_COMPUTED';
      cashRunwayDays = closingCashRp > 0 ? Math.floor(closingCashRp / Math.abs(avgDailyNet)) : 0;
      cashRunwayNote = `Berdasarkan rata-rata burn bersih Rp${Math.round(Math.abs(avgDailyNet)).toLocaleString('id-ID')}/hari pada periode berjalan.`;
    } else {
      cashRunwayStatus = 'POSITIVE_CASHFLOW';
      cashRunwayDays = null;
      cashRunwayNote = 'Arus kas periode ini positif/impas sehingga tidak ada cash burn negatif.';
    }
  }

  const forecast30dNetCashRp = spanDays >= 7 ? Math.round(avgDailyNet * 30) : null;

  const accounts = cashAccounts.map((acc) => {
    const manualDelta = cashTransactions
      .filter((t) => t.accountId === acc.id && t.transactionDateMillis <= window.endMillis)
      .reduce((s, t) => s + (t.direction === 'INFLOW' ? t.amountRp : -t.amountRp), 0);
    return {
      ...acc,
      computedBalanceRp: Math.round((acc.openingBalanceRp || 0) + manualDelta),
    };
  });

  return {
    openingCashRp,
    cashInflowRp: currentFlow.totalIn,
    cashRefundOutflowRp: currentFlow.refundOut,
    netPosCashInflowRp: currentFlow.posIn - currentFlow.refundOut,
    opexOutflowRp: currentFlow.opexOut,
    payrollOutflowRp: currentFlow.payrollOut,
    stockPurchaseOutflowRp: currentFlow.stockOut,
    otherCashInflowRp: currentFlow.otherIn,
    otherCashOutflowRp: currentFlow.otherOut,
    cashOutflowRp: currentFlow.totalOut,
    netCashFlowRp: currentFlow.net,
    closingCashRp,
    totalConfiguredAccountsBalanceRp: accounts.reduce((s, a) => s + a.computedBalanceRp, 0),
    accounts,
    cashRunwayDays,
    cashRunwayStatus,
    cashRunwayNote,
    forecast30dNetCashRp,
    dailySeries,
  };
}

// =========================================================================
// 2. BREAK-EVEN POINT (BEP) ANALYSIS SERVICE
// =========================================================================

export interface CategoryBepRow {
  categoryCode: string;
  label: string;
  actualRevenueRp: number;
  actualPairs: number;
  allocatedFixedCostRp: number;
  contributionMarginRatioPct: number | null;
  bepRevenueRp: number | null;
  bepPairs: number | null;
  status: 'ABOVE_BEP' | 'BELOW_BEP' | 'UNDEFINED_NEGATIVE_CM';
}

export interface BreakEvenAnalysis {
  actualRevenueRp: number;
  actualPairs: number;
  variableCostsRp: number;
  fixedCostsRp: number;
  cashFixedCostsRp: number;
  contributionMarginRp: number;
  contributionMarginRatioPct: number | null;
  avgPricePerPairRp: number;
  avgVariableCostPerPairRp: number;
  unitContributionMarginRp: number;
  bepRevenueRp: number | null;
  bepPairs: number | null;
  dailyBepPairs: number | null;
  cashBepRevenueRp: number | null;
  remainingPairsToBep: number | null;
  remainingRevenueToBepRp: number | null;
  marginOfSafetyRp: number | null;
  marginOfSafetyPct: number | null;
  bepReached: boolean;
  bepStatusMessage: string;
  byCategory: CategoryBepRow[];
}

export function computeBreakEvenAnalysis(params: {
  analytics: OwnerFinancialAnalytics;
  operatingExpenses: OperatingExpense[];
  windowDays?: number;
  scenarioPriceDeltaPct?: number;
  scenarioFixedCostDeltaPct?: number;
  scenarioVariableCostDeltaPct?: number;
}): BreakEvenAnalysis {
  const {
    analytics,
    operatingExpenses,
    scenarioPriceDeltaPct = 0,
    scenarioFixedCostDeltaPct = 0,
    scenarioVariableCostDeltaPct = 0,
  } = params;
  const cur: ProfitLossMetrics = analytics.current;
  const dayMs = 86_400_000;
  const windowDays =
    params.windowDays ??
    Math.max(1, Math.round((analytics.window.endMillis - analytics.window.startMillis + 1) / dayMs));

  const actualRevenueRp = Math.max(0, Math.round(cur.recognizedRevenueRp * (1 + scenarioPriceDeltaPct / 100)));
  const actualPairs = Math.max(0, cur.completedPairsCount);

  // Split approved OPEX into variable vs fixed
  const approvedOpex = operatingExpenses.filter(
    (op) =>
      op.status === 'APPROVED' &&
      op.expenseDateMillis >= analytics.window.startMillis &&
      op.expenseDateMillis <= analytics.window.endMillis
  );

  let variableOpexRp = 0;
  let fixedOpexRp = 0;
  let nonCashDepreciationRp = 0;

  for (const op of approvedOpex) {
    const isVar = op.categoryCode === 'PACKAGING_CONSUMABLES' || op.categoryCode === 'DELIVERY_TRANSPORT';
    if (isVar) {
      variableOpexRp += Math.round(op.amountRp || 0);
    } else {
      fixedOpexRp += Math.round(op.amountRp || 0);
      if (/depresiasi|penyusutan|amortisasi/i.test(`${op.title} ${op.description ?? ''}`)) {
        nonCashDepreciationRp += Math.round(op.amountRp || 0);
      }
    }
  }

  const baseVariableCosts = cur.totalDirectCostsRp + variableOpexRp;
  const variableCostsRp = Math.max(0, Math.round(baseVariableCosts * (1 + scenarioVariableCostDeltaPct / 100)));
  const fixedCostsRp = Math.max(0, Math.round(fixedOpexRp * (1 + scenarioFixedCostDeltaPct / 100)));
  const cashFixedCostsRp = Math.max(0, fixedCostsRp - nonCashDepreciationRp);

  const contributionMarginRp = actualRevenueRp - variableCostsRp;
  const cmRatio = actualRevenueRp > 0 ? contributionMarginRp / actualRevenueRp : null;
  const contributionMarginRatioPct = cmRatio !== null ? Number((cmRatio * 100).toFixed(1)) : null;

  const avgPricePerPairRp = actualPairs > 0 ? Math.round(actualRevenueRp / actualPairs) : 0;
  const avgVariableCostPerPairRp = actualPairs > 0 ? Math.round(variableCostsRp / actualPairs) : 0;
  const unitContributionMarginRp = avgPricePerPairRp - avgVariableCostPerPairRp;

  let bepRevenueRp: number | null = null;
  let bepPairs: number | null = null;
  let dailyBepPairs: number | null = null;
  let cashBepRevenueRp: number | null = null;
  let remainingPairsToBep: number | null = null;
  let remainingRevenueToBepRp: number | null = null;
  let marginOfSafetyRp: number | null = null;
  let marginOfSafetyPct: number | null = null;
  let bepReached = false;
  let bepStatusMessage: string;

  if (actualRevenueRp === 0) {
    bepStatusMessage = 'Belum ada pendapatan diakui (Recognized Revenue = Rp0) pada periode ini.';
  } else if (cmRatio === null || cmRatio <= 0) {
    bepStatusMessage =
      'Margin kontribusi nol atau negatif (Biaya Variabel >= Pendapatan), sehingga BEP tidak dapat tercapai pada struktur biaya saat ini.';
  } else {
    bepRevenueRp = Math.round(fixedCostsRp / cmRatio);
    cashBepRevenueRp = Math.round(cashFixedCostsRp / cmRatio);
    if (unitContributionMarginRp > 0) {
      bepPairs = Math.ceil(fixedCostsRp / unitContributionMarginRp);
      dailyBepPairs = Math.ceil(bepPairs / windowDays);
      remainingPairsToBep = Math.max(0, bepPairs - actualPairs);
    }
    remainingRevenueToBepRp = Math.max(0, bepRevenueRp - actualRevenueRp);
    marginOfSafetyRp = actualRevenueRp - bepRevenueRp;
    marginOfSafetyPct = Number(((marginOfSafetyRp / actualRevenueRp) * 100).toFixed(1));
    bepReached = actualRevenueRp >= bepRevenueRp;
    bepStatusMessage = bepReached
      ? `BEP periode tercapai. Margin of Safety sebesar ${marginOfSafetyPct}% (Rp${marginOfSafetyRp.toLocaleString('id-ID')}).`
      : `Masih butuh tambahan omzet Rp${remainingRevenueToBepRp.toLocaleString('id-ID')}${remainingPairsToBep !== null ? ` (~${remainingPairsToBep} pasang)` : ''} untuk mencapai BEP.`;
  }

  const byCategory: CategoryBepRow[] = analytics.serviceProfitability.map((row) => {
    const share = cur.recognizedRevenueRp > 0 ? row.revenueRp / cur.recognizedRevenueRp : 0;
    const allocatedFc = Math.round(fixedCostsRp * share);
    const catCm = row.contributionMarginPct !== null ? row.contributionMarginPct / 100 : null;
    if (catCm === null || catCm <= 0) {
      return {
        categoryCode: row.financialCategory,
        label: row.serviceName,
        actualRevenueRp: row.revenueRp,
        actualPairs: row.completedPairs,
        allocatedFixedCostRp: allocatedFc,
        contributionMarginRatioPct: row.contributionMarginPct,
        bepRevenueRp: null,
        bepPairs: null,
        status: 'UNDEFINED_NEGATIVE_CM',
      };
    }
    const catBepRev = Math.round(allocatedFc / catCm);
    const catUnitCm = row.completedPairs > 0 ? row.contributionProfitRp / row.completedPairs : 0;
    const catBepPairs = catUnitCm > 0 ? Math.ceil(allocatedFc / catUnitCm) : null;
    return {
      categoryCode: row.financialCategory,
      label: row.serviceName,
      actualRevenueRp: row.revenueRp,
      actualPairs: row.completedPairs,
      allocatedFixedCostRp: allocatedFc,
      contributionMarginRatioPct: row.contributionMarginPct,
      bepRevenueRp: catBepRev,
      bepPairs: catBepPairs,
      status: row.revenueRp >= catBepRev ? 'ABOVE_BEP' : 'BELOW_BEP',
    };
  });

  return {
    actualRevenueRp,
    actualPairs,
    variableCostsRp,
    fixedCostsRp,
    cashFixedCostsRp,
    contributionMarginRp,
    contributionMarginRatioPct,
    avgPricePerPairRp,
    avgVariableCostPerPairRp,
    unitContributionMarginRp,
    bepRevenueRp,
    bepPairs,
    dailyBepPairs,
    cashBepRevenueRp,
    remainingPairsToBep,
    remainingRevenueToBepRp,
    marginOfSafetyRp,
    marginOfSafetyPct,
    bepReached,
    bepStatusMessage,
    byCategory,
  };
}

// =========================================================================
// 3. BUDGET VS ACTUAL SERVICE
// =========================================================================

export interface BudgetVarianceRow {
  budget: FinancialBudget;
  actualRp: number;
  varianceRp: number; // positive = favorable, negative = adverse
  variancePct: number | null;
  utilizationPct: number | null;
  alertStatus: 'ON_TRACK' | 'WARNING_NEAR_LIMIT' | 'OVERSPENT' | 'UNDERPERFORMING' | 'NO_BUDGET';
  revisions: BudgetRevision[];
}

export function computeBudgetVariances(params: {
  budgets: FinancialBudget[];
  revisions: BudgetRevision[];
  analytics: OwnerFinancialAnalytics;
  operatingExpenses: OperatingExpense[];
}): BudgetVarianceRow[] {
  const { budgets, revisions, analytics, operatingExpenses } = params;
  const cur = analytics.current;

  const approvedOpex = operatingExpenses.filter(
    (op) =>
      op.status === 'APPROVED' &&
      op.expenseDateMillis >= analytics.window.startMillis &&
      op.expenseDateMillis <= analytics.window.endMillis
  );

  return budgets.map((budget) => {
    let actualRp: number;
    if (budget.targetType === 'REVENUE') {
      if (budget.categoryCode === 'ALL_REVENUE') {
        actualRp = cur.recognizedRevenueRp;
      } else {
        const matchedRev = cur.revenueByCategory.find((c) => c.code === budget.categoryCode);
        actualRp = matchedRev ? matchedRev.amountRp : 0;
      }
    } else if (budget.targetType === 'PROFIT') {
      actualRp = budget.categoryCode === 'OPERATING_PROFIT' ? cur.operatingProfitRp : cur.netProfitRp;
    } else {
      // EXPENSE
      if (budget.categoryCode === 'TOTAL_OPEX') {
        actualRp = cur.totalOpexRp;
      } else if (budget.categoryCode === 'DIRECT_MATERIAL') {
        actualRp = cur.directMaterialCostRp;
      } else if (budget.categoryCode === 'TECHNICIAN_LABOR') {
        actualRp = cur.approvedTechnicianWagesRp;
      } else {
        actualRp = approvedOpex
          .filter((o) => o.categoryCode === budget.categoryCode)
          .reduce((s, o) => s + Math.round(o.amountRp || 0), 0);
      }
    }

    const budgetAmt = Math.max(0, Math.round(budget.budgetAmountRp || 0));
    const varianceRp = budget.targetType === 'EXPENSE' ? budgetAmt - actualRp : actualRp - budgetAmt;
    const variancePct = budgetAmt > 0 ? Number(((varianceRp / budgetAmt) * 100).toFixed(1)) : null;
    const utilizationPct = budgetAmt > 0 ? Number(((actualRp / budgetAmt) * 100).toFixed(1)) : null;

    let alertStatus: BudgetVarianceRow['alertStatus'] = 'ON_TRACK';
    if (budgetAmt === 0) {
      alertStatus = 'NO_BUDGET';
    } else if (budget.targetType === 'EXPENSE') {
      if (actualRp > budgetAmt) alertStatus = 'OVERSPENT';
      else if (utilizationPct !== null && utilizationPct >= 85) alertStatus = 'WARNING_NEAR_LIMIT';
    } else {
      if (actualRp < budgetAmt * 0.8) alertStatus = 'UNDERPERFORMING';
    }

    return {
      budget,
      actualRp,
      varianceRp,
      variancePct,
      utilizationPct,
      alertStatus,
      revisions: revisions.filter((r) => r.budgetId === budget.id).sort((a, b) => b.createdAt - a.createdAt),
    };
  });
}

// =========================================================================
// 4. REVENUE & PROFIT FORECASTING SERVICE
// =========================================================================

export interface FinancialForecastScenario {
  scenario: 'CONSERVATIVE' | 'BASELINE' | 'OPTIMISTIC';
  label: string;
  projectedRevenueRp: number;
  projectedVariableCostRp: number;
  projectedFixedCostRp: number;
  projectedNetProfitRp: number;
  projectedPairs: number;
}

export interface FinancialForecastReport {
  horizonDays: 7 | 30 | 90;
  historicalDaysObserved: number;
  historicalOrdersCount: number;
  backlogPairsCount: number;
  backlogEstimatedValueRp: number;
  dataSufficiency: 'LOW' | 'MODERATE' | 'HIGH';
  confidenceNote: string;
  avgDailyPairs: number;
  avgRevenuePerPairRp: number;
  monthlyMaxCapacityPairs: number;
  capacityCapped: boolean;
  scenarios: FinancialForecastScenario[];
}

export function computeFinancialForecast(params: {
  horizonDays: 7 | 30 | 90;
  orders: Order[];
  shoes: Shoe[];
  operatingExpenses: OperatingExpense[];
  activeTechniciansCount: number;
  capacityConfig: CapacityConfig;
  now?: number;
}): FinancialForecastReport {
  const { horizonDays, orders, shoes, operatingExpenses, activeTechniciansCount, capacityConfig, now = Date.now() } =
    params;
  const dayMs = 86_400_000;
  const lookbackStart = now - 90 * dayMs;

  const validOrders = orders.filter((o) => !o.archived && o.paymentStatus !== 'CANCELLED' && o.createdAt >= lookbackStart);
  const recentOrders7d = validOrders.filter((o) => o.createdAt >= now - 7 * dayMs);
  const completedShoes90d = shoes.filter(
    (s) => s.status === 'COMPLETED' && (s.recognizedRevenueAtMillis ?? s.updatedAt) >= lookbackStart
  );

  const distinctDays = new Set(validOrders.map((o) => Math.floor(o.createdAt / dayMs))).size;
  const avgPairs90d = completedShoes90d.length / 90;
  const recentPairs7d = validOrders.reduce((s, o) => s + (o.createdAt >= now - 7 * dayMs ? o.totalShoes : 0), 0) / 7;

  const blendedDailyPairs =
    validOrders.length > 0 ? Math.max(0.2, 0.55 * recentPairs7d + 0.45 * Math.max(avgPairs90d, validOrders.reduce((s, o) => s + o.totalShoes, 0) / Math.max(1, distinctDays))) : 0;

  const totalRev90d = validOrders.reduce((s, o) => s + Math.round(o.totalBillRp || 0), 0);
  const totalPairs90d = validOrders.reduce((s, o) => s + Math.max(1, o.totalShoes || 0), 0);
  const avgRevenuePerPairRp = totalPairs90d > 0 ? Math.round(totalRev90d / totalPairs90d) : 75_000;

  const avgDirectCostPerPair =
    completedShoes90d.length > 0
      ? Math.round(
          completedShoes90d.reduce((s, sh) => s + Math.round(sh.directMaterialCostRp || 0) + 40_000, 0) /
            completedShoes90d.length
        )
      : 45_000;

  const opex90d = operatingExpenses
    .filter((o) => o.status === 'APPROVED' && o.expenseDateMillis >= lookbackStart)
    .reduce((s, o) => s + Math.round(o.amountRp || 0), 0);
  const dailyOpex = opex90d > 0 ? Math.round(opex90d / Math.max(30, distinctDays || 30)) : 0;

  const backlogShoes = shoes.filter((s) => !s.archived && s.status !== 'COMPLETED');
  const backlogPairsCount = backlogShoes.length;
  const backlogEstimatedValueRp = backlogShoes.reduce((s, sh) => s + Math.round(sh.posPriceRp || 0), 0);

  // Capacity ceiling: ~2.5 hours average per pair across active technicians
  const dailyHoursAvail = Math.max(1, activeTechniciansCount) * capacityConfig.workHoursPerDay * (capacityConfig.utilizationTargetPct / 100);
  const maxDailyPairs = Math.max(1, Math.round(dailyHoursAvail / 2.2));
  const horizonCapacityPairs = Math.round(maxDailyPairs * (capacityConfig.workDaysPerWeek / 7) * horizonDays);

  let dataSufficiency: FinancialForecastReport['dataSufficiency'] = 'LOW';
  if (distinctDays >= 30 && validOrders.length >= 15) dataSufficiency = 'HIGH';
  else if (distinctDays >= 10 && validOrders.length >= 5) dataSufficiency = 'MODERATE';

  const makeScenario = (
    scenario: FinancialForecastScenario['scenario'],
    label: string,
    mult: number
  ): FinancialForecastScenario => {
    const rawPairs = Math.round(blendedDailyPairs * horizonDays * mult + (horizonDays <= 30 ? backlogPairsCount * 0.5 : 0));
    const projectedPairs = Math.min(rawPairs, Math.round(horizonCapacityPairs * (1 + capacityConfig.maxOvertimePct / 100)));
    const projectedRevenueRp = projectedPairs * avgRevenuePerPairRp;
    const projectedVariableCostRp = projectedPairs * avgDirectCostPerPair;
    const projectedFixedCostRp = dailyOpex * horizonDays;
    const projectedNetProfitRp = projectedRevenueRp - projectedVariableCostRp - projectedFixedCostRp;
    return {
      scenario,
      label,
      projectedRevenueRp,
      projectedVariableCostRp,
      projectedFixedCostRp,
      projectedNetProfitRp,
      projectedPairs,
    };
  };

  const baselinePairsRaw = Math.round(blendedDailyPairs * horizonDays);
  const capacityCapped = baselinePairsRaw > horizonCapacityPairs;

  const confidenceNote =
    dataSufficiency === 'LOW'
      ? `Data historis baru mencakup ${distinctDays} hari aktif (${validOrders.length} order). Gunakan prediksi ini hanya sebagai panduan awal.`
      : dataSufficiency === 'MODERATE'
        ? `Keyakinan moderat (${distinctDays} hari aktif, ${recentOrders7d.length} order 7 hari terakhir).`
        : `Keyakinan tinggi (${distinctDays} hari aktif, ${validOrders.length} order 90 hari terakhir).`;

  return {
    horizonDays,
    historicalDaysObserved: distinctDays,
    historicalOrdersCount: validOrders.length,
    backlogPairsCount,
    backlogEstimatedValueRp,
    dataSufficiency,
    confidenceNote,
    avgDailyPairs: Number(blendedDailyPairs.toFixed(1)),
    avgRevenuePerPairRp,
    monthlyMaxCapacityPairs: Math.round(maxDailyPairs * (capacityConfig.workDaysPerWeek / 7) * 30),
    capacityCapped,
    scenarios: [
      makeScenario('CONSERVATIVE', 'Konservatif (-15%)', 0.85),
      makeScenario('BASELINE', 'Baseline (Historis & Backlog)', 1.0),
      makeScenario('OPTIMISTIC', 'Optimis (+15% & Kapasitas)', 1.15),
    ],
  };
}

// =========================================================================
// 5. FINANCIAL ANOMALY DETECTION ENGINE (Non-Accusatory Audit)
// =========================================================================

export function detectFinancialAnomalies(params: {
  orders: Order[];
  paymentTransactions: PaymentTransaction[];
  operatingExpenses: OperatingExpense[];
  payrolls: Payroll[];
  materialConsumption: MaterialConsumptionRecord[];
  existingAlerts: AnomalyAlert[];
  now?: number;
}): AnomalyAlert[] {
  const {
    orders,
    paymentTransactions,
    operatingExpenses,
    materialConsumption,
    existingAlerts,
    now = Date.now(),
  } = params;

  const existingByEntityKey = new Set(existingAlerts.map((a) => `${a.category}:${a.entityId}`));
  const generated: AnomalyAlert[] = [];

  // 1. Excessive Discounts (> 25% of order value & >= Rp50.000)
  for (const ord of orders) {
    if (ord.archived || ord.paymentStatus === 'CANCELLED') continue;
    const gross = ord.posSubtotalRp + ord.expressFeeRp + ord.deliveryFeeRp;
    if (gross > 0 && ord.discountRp >= 50_000 && ord.discountRp / gross > 0.25) {
      const key = `EXCESSIVE_DISCOUNT:${ord.id}`;
      if (!existingByEntityKey.has(key)) {
        const pct = Math.round((ord.discountRp / gross) * 100);
        generated.push({
          id: `anom_disc_${ord.id}`,
          category: 'EXCESSIVE_DISCOUNT',
          severity: pct >= 45 ? 'HIGH' : 'MEDIUM',
          title: `Diskon Order Tinggi (${pct}%) • ${ord.orderNumber}`,
          observation: `Order ${ord.orderNumber} (${ord.customerName}) memiliki diskon Rp${ord.discountRp.toLocaleString('id-ID')} (${pct}% dari bruto Rp${gross.toLocaleString('id-ID')}). Perlu konfirmasi persetujuan promo/kompensasi.`,
          entityType: 'Order',
          entityId: ord.id,
          metricValueRpOrPct: ord.discountRp,
          baselineValueRpOrPct: Math.round(gross * 0.15),
          status: 'OPEN',
          detectedAt: now,
        });
      }
    }
  }

  // 2. Payment Refunds & Reversals
  for (const tx of paymentTransactions) {
    if (tx.transactionType === 'REFUND' || tx.transactionType === 'REVERSAL') {
      const key = `PAYMENT_REVERSAL:${tx.id}`;
      if (!existingByEntityKey.has(key)) {
        generated.push({
          id: `anom_rev_${tx.id}`,
          category: tx.transactionType === 'REFUND' ? 'REFUND_SPIKE' : 'PAYMENT_REVERSAL',
          severity: tx.amountRp >= 150_000 ? 'HIGH' : 'MEDIUM',
          title: `${tx.transactionType === 'REFUND' ? 'Refund' : 'Reversal Pembayaran'} • ${tx.orderNumber}`,
          observation: `Tercatat ${tx.transactionType} sebesar Rp${tx.amountRp.toLocaleString('id-ID')} pada order ${tx.orderNumber} oleh ${tx.actorName}. Alasan: ${tx.notes || '-'}.`,
          entityType: 'PaymentTransaction',
          entityId: tx.id,
          metricValueRpOrPct: tx.amountRp,
          baselineValueRpOrPct: 0,
          status: 'OPEN',
          detectedAt: now,
        });
      }
    }
  }

  // 3. Material Overuse Variance (actual > 1.5x standard)
  for (const mc of materialConsumption) {
    if (mc.status === 'CONSUMED' && mc.standardQty > 0 && mc.actualQty > mc.standardQty * 1.5) {
      const key = `MATERIAL_OVERUSE:${mc.id}`;
      if (!existingByEntityKey.has(key)) {
        generated.push({
          id: `anom_mat_${mc.id}`,
          category: 'MATERIAL_OVERUSE',
          severity: 'MEDIUM',
          title: `Pemakaian Bahan Melebihi Standar BOM • ${mc.shoeCode}`,
          observation: `${mc.inventoryItemName} terpakai ${mc.actualQty} vs standar BOM ${mc.standardQty} pada ${mc.shoeCode}. Perlu pengecekan takaran atau rework.`,
          entityType: 'MaterialConsumptionRecord',
          entityId: mc.id,
          metricValueRpOrPct: Math.round(mc.totalCostRp),
          baselineValueRpOrPct: Math.round(mc.standardQty * mc.unitCostRp),
          status: 'OPEN',
          detectedAt: now,
        });
      }
    }
  }

  // 4. OPEX Spike (> 2x average OPEX entry)
  const validOpex = operatingExpenses.filter((o) => o.status === 'APPROVED');
  if (validOpex.length >= 4) {
    const avgOpex = validOpex.reduce((s, o) => s + o.amountRp, 0) / validOpex.length;
    for (const op of validOpex) {
      if (op.amountRp > avgOpex * 2.5 && op.amountRp >= 500_000) {
        const key = `OPEX_SPIKE:${op.id}`;
        if (!existingByEntityKey.has(key)) {
          generated.push({
            id: `anom_opex_${op.id}`,
            category: 'OPEX_SPIKE',
            severity: op.amountRp > avgOpex * 4 ? 'HIGH' : 'MEDIUM',
            title: `Lonjakan OPEX • ${op.title}`,
            observation: `Pengeluaran "${op.title}" sebesar Rp${op.amountRp.toLocaleString('id-ID')} melampaui 2.5x rata-rata OPEX historis (Rp${Math.round(avgOpex).toLocaleString('id-ID')}).`,
            entityType: 'OperatingExpense',
            entityId: op.id,
            metricValueRpOrPct: op.amountRp,
            baselineValueRpOrPct: Math.round(avgOpex),
            status: 'OPEN',
            detectedAt: now,
          });
        }
      }
    }
  }

  return [...generated, ...existingAlerts].sort((a, b) => b.detectedAt - a.detectedAt);
}
