import {
  FINANCIAL_CATEGORIES,
  FINANCIAL_CATEGORY_LABELS,
  OPEX_CATEGORIES,
} from '../types/models.ts';
import type {
  FinancialCategory,
  FinancialPeriodFilter,
  InventoryItem,
  MonthlyOrderBatchResetPlan,
  MonthlyOrderBucket,
  OperatingExpense,
  Order,
  OtherFinancialEntry,
  OwnerFinancialTarget,
  PaymentTransaction,
  Payroll,
  PayrollPayment,
  QcInspection,
  Shoe,
  TechnicianEarning,
  WorkAssignment,
  WorkPhoto,
} from '../types/models.ts';
import {
  currentPeriodMonth,
  formatMonthYear,
  formatPeriodMonthLabel,
  formatRupiah,
  formatShortDate,
  getShortDayNameId,
} from '../utils/formatters.ts';

export interface PeriodWindow {
  filter: FinancialPeriodFilter;
  label: string;
  startMillis: number;
  endMillis: number;
  prevStartMillis: number;
  prevEndMillis: number;
  prevLabel: string;
}

export interface CategoryBreakdownRow {
  code: string;
  label: string;
  amountRp: number;
  shareOfTotalPct: number | null;
  shareOfRevenuePct: number | null;
  count: number;
}

export interface ArAgingBucket {
  label: string;
  amountRp: number;
  count: number;
}

export interface ProfitLossMetrics {
  recognizedRevenueRp: number;
  retailRevenueRp: number;
  partnerRevenueRp: number;
  revenueByCategory: CategoryBreakdownRow[];
  grossServiceRevenueRp: number;
  expressFeeRevenueRp: number;
  deliveryFeeRevenueRp: number;
  discountDeductionRp: number;
  directMaterialCostRp: number;
  approvedTechnicianWagesRp: number;
  otherDirectCostRp: number;
  totalDirectCostsRp: number;
  contributionProfitRp: number;
  contributionMarginPct: number | null;
  grossProfitRp: number;
  grossMarginPct: number | null;
  totalOpexRp: number;
  draftOpexRp: number;
  rejectedOpexRp: number;
  opexByCategory: CategoryBreakdownRow[];
  opexRatioPct: number | null;
  operatingProfitRp: number;
  operatingProfitMarginPct: number | null;
  otherIncomeRp: number;
  otherExpenseRp: number;
  profitBeforeTaxRp: number;
  taxExpenseRp: number;
  netProfitRp: number;
  netProfitMarginPct: number | null;
  inventoryAssetValueRp: number;
  newOrdersCount: number;
  newPairsCount: number;
  completedPairsCount: number;
  completedOrdersCount: number;
  unearnedDpRp: number;
  posReceivablesRp: number;
  retailReceivablesRp: number;
  partnerReceivablesRp: number;
  posCashCollectedRp: number;
  arAgingBuckets: ArAgingBucket[];
  avgRevenuePerOrderRp: number | null;
  avgRevenuePerPairRp: number | null;
  materialCostPerPairRp: number | null;
  laborCostPerPairRp: number | null;
  contributionPerPairRp: number | null;
  opexPerPairRp: number | null;
  qcPassRatePct: number | null;
  reworkCount: number;
}

export interface DailyOperationRow {
  dateMillis: number;
  dateLabel: string;
  dayNameId: string;
  newOrdersCount: number;
  newPairsCount: number;
  completedPairsCount: number;
  recognizedRevenueRp: number;
  directMaterialCostRp: number;
  approvedWagesRp: number;
  dailyContributionRp: number;
}

export interface DailyOperationSummary {
  rows: DailyOperationRow[];
  totalNewOrders: number;
  totalNewPairs: number;
  totalCompletedPairs: number;
  totalRecognizedRevenueRp: number;
  totalDirectMaterialRp: number;
  totalApprovedWagesRp: number;
  totalDailyContributionRp: number;
  avgOrdersPerDay: number;
  avgPairsPerDay: number;
  avgRevenuePerDayRp: number;
  peakDay: DailyOperationRow | null;
  lowestActiveDay: DailyOperationRow | null;
  dailyNarrative: string;
}

export type ServiceQuadrant = 'SCALE_UP' | 'OPTIMIZE_PRICE' | 'PROMOTE_UPSELL' | 'REVIEW_RESTRUCTURE';

export const SERVICE_QUADRANT_META: Record<ServiceQuadrant, { label: string; strategy: string }> = {
  SCALE_UP: { label: 'High Rev • High Margin', strategy: 'Scale Up & Prioritaskan' },
  OPTIMIZE_PRICE: { label: 'High Rev • Low Margin', strategy: 'Evaluasi Harga / Efisiensi Biaya' },
  PROMOTE_UPSELL: { label: 'Low Rev • High Margin', strategy: 'Promosikan & Upsell' },
  REVIEW_RESTRUCTURE: { label: 'Low Rev • Low Margin', strategy: 'Review / Restrukturisasi' },
};

export interface ServiceProfitabilityRow {
  serviceName: string;
  financialCategory: FinancialCategory;
  completedPairs: number;
  revenueRp: number;
  revenueSharePct: number | null;
  materialCostRp: number;
  laborCostRp: number;
  contributionProfitRp: number;
  contributionMarginPct: number | null;
  avgPricePerPairRp: number | null;
  quadrant: ServiceQuadrant;
  recommendation: string;
}

export type PriorityLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export const PRIORITY_LEVEL_LABELS: Record<PriorityLevel, string> = {
  HIGH: 'Tinggi',
  MEDIUM: 'Sedang',
  LOW: 'Rendah',
};

export interface FinancialActionItem {
  priority: PriorityLevel;
  area: string;
  issueOrOpportunity: string;
  action: string;
  expectedImpact: string;
}

export interface NarrativeFinancialReport {
  executiveSummary: string;
  financialPerformance: string;
  operationalPerformance: string;
  financialImpact: string;
  businessRisk: string;
  strategicInsight: string;
  recommendedActions: string[];
  priorityLevel: PriorityLevel;
  dataCompletenessNotes: string[];
  actionPlan: FinancialActionItem[];
}

export interface OwnerFinancialAnalytics {
  window: PeriodWindow;
  current: ProfitLossMetrics;
  previous: ProfitLossMetrics;
  target: OwnerFinancialTarget;
  revenueGrowthPct: number | null;
  contributionGrowthPct: number | null;
  operatingProfitGrowthPct: number | null;
  netProfitGrowthPct: number | null;
  opexGrowthPct: number | null;
  ordersGrowthPct: number | null;
  dailyReport: DailyOperationSummary;
  serviceProfitability: ServiceProfitabilityRow[];
  narrative: NarrativeFinancialReport;
}

export function safePercent(numerator: number, denominator: number): number | null {
  if (denominator === 0) return null;
  return (numerator / denominator) * 100;
}

export function safeGrowthPercent(currentVal: number, previousVal: number): number | null {
  if (previousVal === 0) return null;
  return ((currentVal - previousVal) / Math.abs(previousVal)) * 100;
}

export function formatPercentOrNa(value: number | null, decimals = 1): string {
  if (value === null || !Number.isFinite(value)) return 'N/A';
  return `${value.toFixed(decimals)}%`;
}

export function formatSignedGrowthOrNa(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'N/A';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

function startOfDayMillis(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
}

function endOfDayMillis(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}

function formatDayFull(millis: number): string {
  const d = new Date(millis);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function resolvePeriodWindow(
  filter: FinancialPeriodFilter,
  customStartMillis?: number | null,
  customEndMillis?: number | null,
  nowMillis = Date.now()
): PeriodWindow {
  const now = new Date(nowMillis);
  let start = 0;
  let end = 0;
  let prevStart = 0;
  let prevEnd = 0;
  let label = '';
  let prevLabel = '';

  switch (filter) {
    case 'TODAY': {
      start = startOfDayMillis(now);
      end = endOfDayMillis(now);
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      prevStart = startOfDayMillis(y);
      prevEnd = endOfDayMillis(y);
      label = `Hari Ini (${formatDayFull(start)})`;
      prevLabel = 'Kemarin';
      break;
    }
    case 'YESTERDAY': {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const prev = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2);
      start = startOfDayMillis(y);
      end = endOfDayMillis(y);
      prevStart = startOfDayMillis(prev);
      prevEnd = endOfDayMillis(prev);
      label = `Kemarin (${formatDayFull(start)})`;
      prevLabel = '2 Hari Lalu';
      break;
    }
    case 'THIS_WEEK': {
      const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
      const ps = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13);
      const pe = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
      start = startOfDayMillis(s);
      end = endOfDayMillis(now);
      prevStart = startOfDayMillis(ps);
      prevEnd = endOfDayMillis(pe);
      label = '7 Hari Terakhir';
      prevLabel = '7 Hari Sebelumnya';
      break;
    }
    case 'THIS_MONTH': {
      const s = new Date(now.getFullYear(), now.getMonth(), 1);
      const e = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      const ps = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const pe = new Date(now.getFullYear(), now.getMonth(), 0);
      start = startOfDayMillis(s);
      end = endOfDayMillis(e);
      prevStart = startOfDayMillis(ps);
      prevEnd = endOfDayMillis(pe);
      label = formatMonthYear(start);
      prevLabel = formatMonthYear(prevStart);
      break;
    }
    case 'LAST_MONTH': {
      const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const e = new Date(now.getFullYear(), now.getMonth(), 0);
      const ps = new Date(now.getFullYear(), now.getMonth() - 2, 1);
      const pe = new Date(now.getFullYear(), now.getMonth() - 1, 0);
      start = startOfDayMillis(s);
      end = endOfDayMillis(e);
      prevStart = startOfDayMillis(ps);
      prevEnd = endOfDayMillis(pe);
      label = formatMonthYear(start);
      prevLabel = formatMonthYear(prevStart);
      break;
    }
    case 'THIS_QUARTER': {
      const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
      const s = new Date(now.getFullYear(), qStartMonth, 1);
      const e = new Date(now.getFullYear(), qStartMonth + 3, 0);
      const ps = new Date(now.getFullYear(), qStartMonth - 3, 1);
      const pe = new Date(now.getFullYear(), qStartMonth, 0);
      const qNum = Math.floor(qStartMonth / 3) + 1;
      start = startOfDayMillis(s);
      end = endOfDayMillis(e);
      prevStart = startOfDayMillis(ps);
      prevEnd = endOfDayMillis(pe);
      label = `Q${qNum} ${now.getFullYear()}`;
      prevLabel = 'Kuartal Sebelumnya';
      break;
    }
    case 'THIS_YEAR': {
      const s = new Date(now.getFullYear(), 0, 1);
      const e = new Date(now.getFullYear(), 11, 31);
      const ps = new Date(now.getFullYear() - 1, 0, 1);
      const pe = new Date(now.getFullYear() - 1, 11, 31);
      start = startOfDayMillis(s);
      end = endOfDayMillis(e);
      prevStart = startOfDayMillis(ps);
      prevEnd = endOfDayMillis(pe);
      label = `Tahun ${now.getFullYear()}`;
      prevLabel = `Tahun ${now.getFullYear() - 1}`;
      break;
    }
    case 'CUSTOM': {
      const rawS = customStartMillis ?? nowMillis - 29 * 86_400_000;
      const rawE = customEndMillis ?? nowMillis;
      const sDate = new Date(Math.min(rawS, rawE));
      const eDate = new Date(Math.max(rawS, rawE));
      start = startOfDayMillis(sDate);
      end = endOfDayMillis(eDate);
      const duration = Math.max(86_400_000, end - start);
      prevEnd = start - 1;
      prevStart = prevEnd - duration;
      label = `${formatDayFull(start)} – ${formatDayFull(end)}`;
      prevLabel = 'Periode Sebelumnya';
      break;
    }
  }

  return { filter, label, startMillis: start, endMillis: end, prevStartMillis: prevStart, prevEndMillis: prevEnd, prevLabel };
}

function distinctById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}

export function computeProfitLossForRange(
  orders: Order[],
  shoes: Shoe[],
  earnings: TechnicianEarning[],
  operatingExpenses: OperatingExpense[],
  otherEntries: OtherFinancialEntry[],
  qcInspections: QcInspection[],
  startMillis: number,
  endMillis: number,
  inventoryItems: InventoryItem[] = []
): ProfitLossMetrics {
  const dOrders = distinctById(orders);
  const dShoes = distinctById(shoes);
  const dEarnings = distinctById(earnings);
  const dOpex = distinctById(operatingExpenses);
  const dOther = distinctById(otherEntries);

  const ordersCreatedInRange = dOrders.filter((o) => o.createdAt >= startMillis && o.createdAt <= endMillis);
  const shoesCreatedInRange = dShoes.filter((s) => s.createdAt >= startMillis && s.createdAt <= endMillis);

  const recognizedShoes = dShoes.filter(
    (s) => s.recognizedRevenueAtMillis != null && s.recognizedRevenueAtMillis >= startMillis && s.recognizedRevenueAtMillis <= endMillis
  );
  const recognizedOrders = dOrders.filter(
    (o) => o.recognizedAtMillis != null && o.recognizedAtMillis >= startMillis && o.recognizedAtMillis <= endMillis
  );

  const catTotals = new Map<FinancialCategory, number>();
  const catCounts = new Map<FinancialCategory, number>();
  FINANCIAL_CATEGORIES.forEach((c) => {
    catTotals.set(c, 0);
    catCounts.set(c, 0);
  });

  recognizedShoes.forEach((s) => {
    const cat = FINANCIAL_CATEGORIES.includes(s.financialCategory) ? s.financialCategory : 'DEEP_CLEANING';
    catTotals.set(cat, (catTotals.get(cat) ?? 0) + Math.max(0, s.posPriceRp));
    catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
  });

  const orderById = new Map(dOrders.map((o) => [o.id, o]));
  let retailRevenueRp = 0;
  let partnerRevenueRp = 0;
  recognizedShoes.forEach((s) => {
    const ord = orderById.get(s.orderId);
    const entity = s.entityType ?? ord?.entityType ?? 'CUSTOMER';
    if (entity === 'PARTNER') partnerRevenueRp += Math.max(0, s.posPriceRp);
    else retailRevenueRp += Math.max(0, s.posPriceRp);
  });

  let expressTotal = 0;
  let deliveryTotal = 0;
  let discountTotal = 0;
  let orderOtherDirect = 0;
  recognizedOrders.forEach((o) => {
    if (o.expressFeeRp > 0) {
      expressTotal += o.expressFeeRp;
      catTotals.set('EXPRESS_PRIORITY_FEES', (catTotals.get('EXPRESS_PRIORITY_FEES') ?? 0) + o.expressFeeRp);
      catCounts.set('EXPRESS_PRIORITY_FEES', (catCounts.get('EXPRESS_PRIORITY_FEES') ?? 0) + 1);
    }
    if (o.deliveryFeeRp > 0) {
      deliveryTotal += o.deliveryFeeRp;
      catTotals.set('PICKUP_DELIVERY_FEES', (catTotals.get('PICKUP_DELIVERY_FEES') ?? 0) + o.deliveryFeeRp);
      catCounts.set('PICKUP_DELIVERY_FEES', (catCounts.get('PICKUP_DELIVERY_FEES') ?? 0) + 1);
    }
    const netAdd = o.expressFeeRp + o.deliveryFeeRp - Math.max(0, o.discountRp);
    if ((o.entityType ?? 'CUSTOMER') === 'PARTNER') partnerRevenueRp = Math.max(0, partnerRevenueRp + netAdd);
    else retailRevenueRp = Math.max(0, retailRevenueRp + netAdd);

    discountTotal += Math.max(0, o.discountRp);
    orderOtherDirect += Math.max(0, o.otherDirectCostRp ?? 0);
  });

  const grossServiceRevenueRp = recognizedShoes.reduce((acc, s) => acc + Math.max(0, s.posPriceRp), 0);
  const recognizedRevenueRp = Math.max(0, grossServiceRevenueRp + expressTotal + deliveryTotal - discountTotal);

  const revenueByCategory: CategoryBreakdownRow[] = FINANCIAL_CATEGORIES.map((cat) => {
    const amt = catTotals.get(cat) ?? 0;
    return {
      code: cat,
      label: FINANCIAL_CATEGORY_LABELS[cat].label,
      amountRp: amt,
      shareOfTotalPct: safePercent(amt, grossServiceRevenueRp + expressTotal + deliveryTotal),
      shareOfRevenuePct: safePercent(amt, recognizedRevenueRp),
      count: catCounts.get(cat) ?? 0,
    };
  });

  const directMaterialCostRp = recognizedShoes.reduce((acc, s) => acc + Math.max(0, s.directMaterialCostRp), 0);
  const shoeOtherDirect = recognizedShoes.reduce((acc, s) => acc + Math.max(0, s.otherDirectCostRp ?? 0), 0);
  const otherDirectCostRp = shoeOtherDirect + orderOtherDirect;
  const approvedTechnicianWagesRp = dEarnings
    .filter((e) => e.earnedAtMillis >= startMillis && e.earnedAtMillis <= endMillis)
    .reduce((acc, e) => acc + Math.max(0, e.amountRp), 0);

  const totalDirectCostsRp = directMaterialCostRp + approvedTechnicianWagesRp + otherDirectCostRp;
  const contributionProfitRp = recognizedRevenueRp - totalDirectCostsRp;
  const contributionMarginPct = safePercent(contributionProfitRp, recognizedRevenueRp);
  const grossProfitRp = contributionProfitRp;
  const grossMarginPct = contributionMarginPct;

  const periodOpexAll = dOpex.filter((op) => op.expenseDateMillis >= startMillis && op.expenseDateMillis <= endMillis);
  const approvedOpex = periodOpexAll.filter((op) => op.status === 'APPROVED');
  const draftOpexRp = periodOpexAll.filter((op) => op.status === 'DRAFT').reduce((acc, op) => acc + op.amountRp, 0);
  const rejectedOpexRp = periodOpexAll.filter((op) => op.status === 'REJECTED').reduce((acc, op) => acc + op.amountRp, 0);
  const totalOpexRp = approvedOpex.reduce((acc, op) => acc + Math.max(0, op.amountRp), 0);

  const opexByCategory: CategoryBreakdownRow[] = OPEX_CATEGORIES.map((cat) => {
    const items = approvedOpex.filter((op) => op.categoryCode === cat.code);
    const amt = items.reduce((acc, op) => acc + Math.max(0, op.amountRp), 0);
    return {
      code: cat.code,
      label: cat.label,
      amountRp: amt,
      shareOfTotalPct: safePercent(amt, totalOpexRp),
      shareOfRevenuePct: safePercent(amt, recognizedRevenueRp),
      count: items.length,
    };
  });

  const opexRatioPct = safePercent(totalOpexRp, recognizedRevenueRp);
  const operatingProfitRp = contributionProfitRp - totalOpexRp;
  const operatingProfitMarginPct = safePercent(operatingProfitRp, recognizedRevenueRp);

  const periodOther = dOther.filter((e) => e.entryDateMillis >= startMillis && e.entryDateMillis <= endMillis);
  const otherIncomeRp = periodOther.filter((e) => e.entryType === 'OTHER_INCOME').reduce((a, b) => a + b.amountRp, 0);
  const otherExpenseRp = periodOther.filter((e) => e.entryType === 'OTHER_EXPENSE').reduce((a, b) => a + b.amountRp, 0);
  const taxExpenseRp = periodOther.filter((e) => e.entryType === 'TAX_EXPENSE').reduce((a, b) => a + b.amountRp, 0);

  const profitBeforeTaxRp = operatingProfitRp + otherIncomeRp - otherExpenseRp;
  const netProfitRp = profitBeforeTaxRp - taxExpenseRp;
  const netProfitMarginPct = safePercent(netProfitRp, recognizedRevenueRp);

  const inventoryAssetValueRp = inventoryItems
    .filter((i) => i.active)
    .reduce((sum, i) => sum + Math.max(0, i.currentStock) * Math.max(0, i.unitCostRp), 0);

  const unearnedDpRp = dOrders
    .filter((o) => o.recognizedAtMillis == null && o.amountPaidRp > 0 && o.paymentStatus !== 'CANCELLED' && o.paymentStatus !== 'REFUNDED')
    .reduce((a, o) => a + o.amountPaidRp, 0);

  const activeReceivableOrders = dOrders.filter(
    (o) => !o.archived && o.paymentStatus !== 'CANCELLED' && o.paymentStatus !== 'REFUNDED' && o.totalBillRp - o.amountPaidRp > 0
  );
  const posReceivablesRp = activeReceivableOrders.reduce((a, o) => a + Math.max(0, o.totalBillRp - o.amountPaidRp), 0);
  const retailReceivablesRp = activeReceivableOrders
    .filter((o) => (o.entityType ?? 'CUSTOMER') === 'CUSTOMER')
    .reduce((a, o) => a + Math.max(0, o.totalBillRp - o.amountPaidRp), 0);
  const partnerReceivablesRp = activeReceivableOrders
    .filter((o) => o.entityType === 'PARTNER')
    .reduce((a, o) => a + Math.max(0, o.totalBillRp - o.amountPaidRp), 0);

  const refNow = Math.min(Date.now(), endMillis);
  const arBuckets = [
    { label: '0-7 Hari', minDays: 0, maxDays: 7, amountRp: 0, count: 0 },
    { label: '8-30 Hari', minDays: 8, maxDays: 30, amountRp: 0, count: 0 },
    { label: '>30 Hari', minDays: 31, maxDays: Infinity, amountRp: 0, count: 0 },
  ];
  activeReceivableOrders.forEach((o) => {
    const ageDays = Math.max(0, Math.floor((refNow - o.createdAt) / 86_400_000));
    const rem = Math.max(0, o.totalBillRp - o.amountPaidRp);
    const bucket = arBuckets.find((b) => ageDays >= b.minDays && ageDays <= b.maxDays) ?? arBuckets[2];
    bucket.amountRp += rem;
    bucket.count += 1;
  });

  const posCashCollectedRp = ordersCreatedInRange.reduce((a, o) => a + o.amountPaidRp, 0);

  const periodQc = qcInspections.filter((q) => q.createdAt >= startMillis && q.createdAt <= endMillis);
  const qcPassRatePct = periodQc.length > 0
    ? (periodQc.filter((q) => q.result === 'APPROVED').length / periodQc.length) * 100
    : null;
  const reworkCount = periodQc.filter((q) => q.result === 'REJECTED').length;

  const completedPairsCount = recognizedShoes.length;
  const completedOrdersCount = recognizedOrders.length;

  return {
    recognizedRevenueRp,
    retailRevenueRp,
    partnerRevenueRp,
    revenueByCategory,
    grossServiceRevenueRp,
    expressFeeRevenueRp: expressTotal,
    deliveryFeeRevenueRp: deliveryTotal,
    discountDeductionRp: discountTotal,
    directMaterialCostRp,
    approvedTechnicianWagesRp,
    otherDirectCostRp,
    totalDirectCostsRp,
    contributionProfitRp,
    contributionMarginPct,
    grossProfitRp,
    grossMarginPct,
    totalOpexRp,
    draftOpexRp,
    rejectedOpexRp,
    opexByCategory,
    opexRatioPct,
    operatingProfitRp,
    operatingProfitMarginPct,
    otherIncomeRp,
    otherExpenseRp,
    profitBeforeTaxRp,
    taxExpenseRp,
    netProfitRp,
    netProfitMarginPct,
    inventoryAssetValueRp,
    newOrdersCount: ordersCreatedInRange.length,
    newPairsCount: shoesCreatedInRange.length,
    completedPairsCount,
    completedOrdersCount,
    unearnedDpRp,
    posReceivablesRp,
    retailReceivablesRp,
    partnerReceivablesRp,
    posCashCollectedRp,
    arAgingBuckets: arBuckets.map(({ label, amountRp, count }) => ({ label, amountRp, count })),
    avgRevenuePerOrderRp: completedOrdersCount > 0 ? Math.round(recognizedRevenueRp / completedOrdersCount) : null,
    avgRevenuePerPairRp: completedPairsCount > 0 ? Math.round(recognizedRevenueRp / completedPairsCount) : null,
    materialCostPerPairRp: completedPairsCount > 0 ? Math.round(directMaterialCostRp / completedPairsCount) : null,
    laborCostPerPairRp: completedPairsCount > 0 ? Math.round(approvedTechnicianWagesRp / completedPairsCount) : null,
    contributionPerPairRp: completedPairsCount > 0 ? Math.round(contributionProfitRp / completedPairsCount) : null,
    opexPerPairRp: completedPairsCount > 0 ? Math.round(totalOpexRp / completedPairsCount) : null,
    qcPassRatePct,
    reworkCount,
  };
}

function dayKey(millis: number): string {
  const d = new Date(millis);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function computeDailyOperationReport(
  orders: Order[],
  shoes: Shoe[],
  earnings: TechnicianEarning[],
  window: PeriodWindow,
  nowMillis = Date.now()
): DailyOperationSummary {
  const effectiveEnd = Math.min(window.endMillis, nowMillis);
  const clampedStart = Math.max(window.startMillis, effectiveEnd - 30 * 86_400_000);
  if (clampedStart > effectiveEnd) {
    return {
      rows: [],
      totalNewOrders: 0,
      totalNewPairs: 0,
      totalCompletedPairs: 0,
      totalRecognizedRevenueRp: 0,
      totalDirectMaterialRp: 0,
      totalApprovedWagesRp: 0,
      totalDailyContributionRp: 0,
      avgOrdersPerDay: 0,
      avgPairsPerDay: 0,
      avgRevenuePerDayRp: 0,
      peakDay: null,
      lowestActiveDay: null,
      dailyNarrative: 'Belum ada transaksi operasional pada periode ini.',
    };
  }

  const dOrders = distinctById(orders);
  const dShoes = distinctById(shoes);
  const dEarnings = distinctById(earnings);

  const groupMap = <T,>(items: T[], getTs: (item: T) => number | null | undefined) => {
    const map = new Map<string, T[]>();
    items.forEach((it) => {
      const ts = getTs(it);
      if (ts != null && ts >= clampedStart && ts <= effectiveEnd) {
        const k = dayKey(ts);
        const list = map.get(k) ?? [];
        list.push(it);
        map.set(k, list);
      }
    });
    return map;
  };

  const ordersByDay = groupMap(dOrders, (o) => o.createdAt);
  const shoesByDay = groupMap(dShoes, (s) => s.createdAt);
  const recShoesByDay = groupMap(dShoes, (s) => s.recognizedRevenueAtMillis);
  const recOrdersByDay = groupMap(dOrders, (o) => o.recognizedAtMillis);
  const earningsByDay = groupMap(dEarnings, (e) => e.earnedAtMillis);

  const rows: DailyOperationRow[] = [];
  const startDate = new Date(clampedStart);
  const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 0, 0, 0, 0);
  const endDate = new Date(effectiveEnd);
  const endLimit = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate(), 23, 59, 59, 999);

  while (cursor.getTime() <= endLimit.getTime()) {
    const ms = cursor.getTime();
    const key = dayKey(ms);
    const newOrders = (ordersByDay.get(key) ?? []).length;
    const newPairs = (shoesByDay.get(key) ?? []).length;
    const recShoes = recShoesByDay.get(key) ?? [];
    const recOrders = recOrdersByDay.get(key) ?? [];
    const dayEarn = earningsByDay.get(key) ?? [];

    const recRev = Math.max(
      0,
      recShoes.reduce((a, s) => a + Math.max(0, s.posPriceRp), 0) +
        recOrders.reduce((a, o) => a + Math.max(0, o.expressFeeRp) + Math.max(0, o.deliveryFeeRp), 0) -
        recOrders.reduce((a, o) => a + Math.max(0, o.discountRp), 0)
    );
    const matCost = recShoes.reduce((a, s) => a + Math.max(0, s.directMaterialCostRp), 0);
    const wages = dayEarn.reduce((a, e) => a + Math.max(0, e.amountRp), 0);

    rows.push({
      dateMillis: ms,
      dateLabel: formatShortDate(ms),
      dayNameId: getShortDayNameId(ms),
      newOrdersCount: newOrders,
      newPairsCount: newPairs,
      completedPairsCount: recShoes.length,
      recognizedRevenueRp: recRev,
      directMaterialCostRp: matCost,
      approvedWagesRp: wages,
      dailyContributionRp: recRev - matCost - wages,
    });

    cursor.setDate(cursor.getDate() + 1);
  }

  const dayCount = Math.max(1, rows.length);
  const totalNewOrders = rows.reduce((a, r) => a + r.newOrdersCount, 0);
  const totalNewPairs = rows.reduce((a, r) => a + r.newPairsCount, 0);
  const totalCompletedPairs = rows.reduce((a, r) => a + r.completedPairsCount, 0);
  const totalRecognizedRevenueRp = rows.reduce((a, r) => a + r.recognizedRevenueRp, 0);
  const totalDirectMaterialRp = rows.reduce((a, r) => a + r.directMaterialCostRp, 0);
  const totalApprovedWagesRp = rows.reduce((a, r) => a + r.approvedWagesRp, 0);
  const totalDailyContributionRp = rows.reduce((a, r) => a + r.dailyContributionRp, 0);

  const activeDays = rows.filter((r) => r.newOrdersCount > 0 || r.recognizedRevenueRp > 0 || r.approvedWagesRp > 0);
  const peakDay = activeDays.length > 0
    ? [...activeDays].sort((a, b) => b.recognizedRevenueRp - a.recognizedRevenueRp)[0]
    : [...rows].sort((a, b) => b.newOrdersCount - a.newOrdersCount)[0] ?? null;
  const lowestActiveDay = activeDays.length > 0
    ? [...activeDays].sort((a, b) => a.recognizedRevenueRp - b.recognizedRevenueRp)[0]
    : null;

  const dailyNarrative =
    activeDays.length === 0
      ? `Belum ada order baru maupun pendapatan diakui pada rentang ${window.label}. Catat order POS baru dan selesaikan tahap QC agar performa harian terbentuk otomatis.`
      : (() => {
          const peakInfo = peakDay
            ? `Hari puncak terjadi pada ${peakDay.dayNameId}, ${peakDay.dateLabel} dengan pendapatan diakui ${formatRupiah(peakDay.recognizedRevenueRp)} (${peakDay.newOrdersCount} order baru, ${peakDay.newPairsCount} pasang).`
            : '';
          const lowInfo =
            lowestActiveDay && lowestActiveDay.dateLabel !== peakDay?.dateLabel
              ? ` Hari aktif terendah pada ${lowestActiveDay.dayNameId}, ${lowestActiveDay.dateLabel} (${formatRupiah(lowestActiveDay.recognizedRevenueRp)}).`
              : '';
          return `Dalam ${dayCount} hari pemantauan (${window.label}), masuk ${totalNewOrders} order (${totalNewPairs} pasang sepatu; rata-rata ${(totalNewOrders / dayCount).toFixed(1)} order & ${(totalNewPairs / dayCount).toFixed(1)} pasang/hari) dengan total pendapatan diakui ${formatRupiah(totalRecognizedRevenueRp)} dan kontribusi operasional ${formatRupiah(totalDailyContributionRp)}. ${peakInfo}${lowInfo}`;
        })();

  return {
    rows: [...rows].reverse(),
    totalNewOrders,
    totalNewPairs,
    totalCompletedPairs,
    totalRecognizedRevenueRp,
    totalDirectMaterialRp,
    totalApprovedWagesRp,
    totalDailyContributionRp,
    avgOrdersPerDay: totalNewOrders / dayCount,
    avgPairsPerDay: totalNewPairs / dayCount,
    avgRevenuePerDayRp: Math.round(totalRecognizedRevenueRp / dayCount),
    peakDay,
    lowestActiveDay,
    dailyNarrative,
  };
}

export function computeServiceProfitability(
  shoes: Shoe[],
  earnings: TechnicianEarning[],
  startMillis: number,
  endMillis: number,
  totalRecognizedRevenueRp: number
): ServiceProfitabilityRow[] {
  const recognizedShoes = distinctById(shoes).filter(
    (s) => s.recognizedRevenueAtMillis != null && s.recognizedRevenueAtMillis >= startMillis && s.recognizedRevenueAtMillis <= endMillis
  );
  if (recognizedShoes.length === 0) return [];

  const earningsByShoeId = new Map<string, TechnicianEarning[]>();
  distinctById(earnings).forEach((e) => {
    const list = earningsByShoeId.get(e.shoeId) ?? [];
    list.push(e);
    earningsByShoeId.set(e.shoeId, list);
  });

  const byService = new Map<string, Shoe[]>();
  recognizedShoes.forEach((s) => {
    const key = s.serviceName || s.serviceCode;
    const list = byService.get(key) ?? [];
    list.push(s);
    byService.set(key, list);
  });

  const prelim = Array.from(byService.entries()).map(([serviceName, svcShoes]) => {
    const rev = svcShoes.reduce((a, s) => a + Math.max(0, s.posPriceRp), 0);
    const mat = svcShoes.reduce((a, s) => a + Math.max(0, s.directMaterialCostRp), 0);
    const lab = svcShoes.reduce(
      (a, s) => a + (earningsByShoeId.get(s.id) ?? []).reduce((x, e) => x + Math.max(0, e.amountRp), 0),
      0
    );
    const contrib = rev - mat - lab;
    const margin = safePercent(contrib, rev);
    return {
      serviceName,
      cat: svcShoes[0].financialCategory,
      count: svcShoes.length,
      rev,
      mat,
      lab,
      contrib,
      margin,
    };
  });

  const avgRev = prelim.reduce((a, p) => a + p.rev, 0) / Math.max(1, prelim.length);
  const validMargins = prelim.map((p) => p.margin).filter((m): m is number => m !== null);
  const avgMargin = validMargins.length > 0 ? validMargins.reduce((a, b) => a + b, 0) / validMargins.length : 50;

  return prelim
    .map((p) => {
      const highRev = p.rev >= avgRev;
      const highMargin = (p.margin ?? 0) >= avgMargin;
      const quadrant: ServiceQuadrant =
        highRev && highMargin
          ? 'SCALE_UP'
          : highRev && !highMargin
            ? 'OPTIMIZE_PRICE'
            : !highRev && highMargin
              ? 'PROMOTE_UPSELL'
              : 'REVIEW_RESTRUCTURE';

      const recommendation =
        quadrant === 'SCALE_UP'
          ? 'Layanan unggulan. Pertahankan standar QC dan dorong volume lewat paket bundling.'
          : quadrant === 'OPTIMIZE_PRICE'
            ? `Volume kuat namun margin (${formatPercentOrNa(p.margin)}) di bawah rata-rata. Evaluasi kenaikan harga 5–10% atau efisiensi pemakaian bahan.`
            : quadrant === 'PROMOTE_UPSELL'
              ? `Margin tinggi (${formatPercentOrNa(p.margin)}) dengan volume belum maksimal. Jadikan menu upsell utama di POS & WhatsApp.`
              : 'Kontribusi & margin rendah. Audit struktur tarif teknisi, konsumsi bahan, atau evaluasi ulang harga jual.';

      return {
        serviceName: p.serviceName,
        financialCategory: p.cat,
        completedPairs: p.count,
        revenueRp: p.rev,
        revenueSharePct: safePercent(p.rev, totalRecognizedRevenueRp),
        materialCostRp: p.mat,
        laborCostRp: p.lab,
        contributionProfitRp: p.contrib,
        contributionMarginPct: p.margin,
        avgPricePerPairRp: p.count > 0 ? Math.round(p.rev / p.count) : null,
        quadrant,
        recommendation,
      };
    })
    .sort((a, b) => b.contributionProfitRp - a.contributionProfitRp);
}

export function buildDeterministicNarrative(
  window: PeriodWindow,
  current: ProfitLossMetrics,
  previous: ProfitLossMetrics,
  target: OwnerFinancialTarget,
  dailyReport: DailyOperationSummary,
  services: ServiceProfitabilityRow[]
): NarrativeFinancialReport {
  const completeness: string[] = [];
  if (current.recognizedRevenueRp === 0) {
    completeness.push(`Pendapatan terakui atau recognized revenue masih bernilai Rp0 pada periode ${window.label} karena order baru belum menyelesaikan pemeriksaan quality control akhir atau belum terdapat transaksi kasir POS.`);
  }
  if (current.recognizedRevenueRp > 0 && current.directMaterialCostRp === 0) {
    completeness.push('Biaya bahan langsung masih tercatat Rp0 sehingga pengisian pemakaian bahan per pasang sepatu di kasir POS perlu dilengkapi agar perhitungan contribution margin benar-benar akurat.');
  }
  if (current.totalOpexRp === 0) {
    completeness.push('Pengeluaran operasional atau operating expenses berstatus disetujui masih tercatat Rp0 sehingga pencatatan biaya sewa, listrik, pemasaran, dan kebutuhan workshop di modul OPEX perlu dilengkapi agar operating profit mencerminkan kondisi riil.');
  }

  const revGrowth = safeGrowthPercent(current.recognizedRevenueRp, previous.recognizedRevenueRp);
  const cmPct = current.contributionMarginPct;
  const opmPct = current.operatingProfitMarginPct;
  const opexRatio = current.opexRatioPct;

  const isHealthy =
    current.operatingProfitRp > 0 &&
    (opmPct === null || opmPct >= target.targetOperatingProfitMarginPct) &&
    (opexRatio === null || opexRatio <= target.maxOpexRatioPct);

  const priority: PriorityLevel =
    current.recognizedRevenueRp > 0 && current.operatingProfitRp < 0
      ? 'HIGH'
      : opexRatio !== null && opexRatio > target.maxOpexRatioPct
        ? 'HIGH'
        : cmPct !== null && cmPct < target.targetContributionMarginPct
          ? 'MEDIUM'
          : current.recognizedRevenueRp === 0
            ? 'MEDIUM'
            : 'LOW';

  const revGapRp = Math.max(0, target.targetMonthlyRevenueRp - current.recognizedRevenueRp);
  const revPctOfTarget =
    target.targetMonthlyRevenueRp > 0
      ? Math.round((current.recognizedRevenueRp / target.targetMonthlyRevenueRp) * 100)
      : null;
  const cmHealthy = cmPct !== null && cmPct >= target.targetContributionMarginPct;
  const opexHealthy = opexRatio !== null && opexRatio <= target.maxOpexRatioPct;

  const executiveSummary =
    current.recognizedRevenueRp === 0
      ? `Situasi Periode Ini — Sepanjang ${window.label}, workshop ReShoes Banjarbaru menerima ${current.newOrdersCount} order masuk dengan ${current.completedPairsCount} pasang sepatu yang tuntas melewati quality control akhir, sementara uang muka pelanggan senilai ${formatRupiah(current.unearnedDpRp)} masih berstatus unearned revenue.\n\nMakna di Balik Angka — Karena pengakuan recognized revenue baru tercatat secara akrual setelah sepatu lulus pemeriksaan QC, angka pendapatan sementara masih Rp0. Di sisi beban, total operating expenses yang telah disetujui tercatat ${formatRupiah(current.totalOpexRp)} sehingga operating profit berada di ${formatRupiah(current.operatingProfitRp)}. Potensi omzetnya sudah ada di antrean bengkel—prioritas terbaik sekarang adalah mempercepat penyelesaian tahap akhir dan meja QC agar unearned revenue segera berubah menjadi laba bersih.`
      : `Situasi & Capaian Utama — Pada periode ${window.label}, performa bisnis ReShoes Banjarbaru ${isHealthy ? 'bergerak sehat dan memenuhi sasaran profitabilitas Owner' : 'tetap bertumbuh namun memberi sinyal penting untuk menajamkan margin dan mengendalikan biaya'}. Bengkel membukukan recognized revenue sebesar ${formatRupiah(current.recognizedRevenueRp)} (${formatSignedGrowthOrNa(revGrowth)} dibanding ${window.prevLabel}), menghasilkan contribution profit ${formatRupiah(current.contributionProfitRp)} atau contribution margin ${formatPercentOrNa(cmPct)}.\n\nDampak ke Laba & Arah Gerak — Setelah dikurangi beban operasional, operating profit berada di ${formatRupiah(current.operatingProfitRp)} (operating margin ${formatPercentOrNa(opmPct)}) dengan net profit akhir ${formatRupiah(current.netProfitRp)}. ${isHealthy ? 'Struktur ini menunjukkan layanan spesialis dan disiplin biaya sudah sejalan—langkah paling menguntungkan berikutnya adalah menjaga ritme QC agar volume order terus meningkat.' : 'Pendapatan sudah masuk dari kasir, sehingga langkah paling berdampak sekarang adalah menekan pos biaya berlebih dan mendorong porsi layanan bernilai tinggi.'}`;

  const financialPerformance = `Pencapaian Pendapatan — Dari sisi struktur keuangan, recognized revenue periode ini mencapai ${formatRupiah(current.recognizedRevenueRp)}${revPctOfTarget !== null ? ` (${revPctOfTarget}% dari sasaran bulanan Owner sebesar ${formatRupiah(target.targetMonthlyRevenueRp)})` : ` dibanding target ${formatRupiah(target.targetMonthlyRevenueRp)}`}.${revGapRp > 0 ? ` Masih terbuka ruang kejar sebesar ${formatRupiah(revGapRp)} yang dapat dikejar lewat konversi sepatu aktif dan penawaran paket perawatan tambahan di kasir.` : ' Sasaran omzet periode ini berhasil dilampaui dengan baik.'}\n\nEfisiensi Biaya Langsung & Margin — Untuk menghasilkan pendapatan tersebut, total direct cost tercatat ${formatRupiah(current.totalDirectCostsRp)}, terdiri dari pemakaian bahan kimia serta lem ${formatRupiah(current.directMaterialCostRp)} dan upah teknisi lulus quality control ${formatRupiah(current.approvedTechnicianWagesRp)}. Hasilnya, contribution margin berdiri di angka ${formatPercentOrNa(cmPct)} terhadap target ${formatPercentOrNa(target.targetContributionMarginPct)}—artinya ${cmHealthy ? 'setiap pasang sepatu memberi ruang kontribusi yang kuat untuk menutup biaya tetap.' : 'takaran bahan dan komposisi harga layanan perlu dirapikan agar margin per pasang lebih tebal.'}\n\nKendali Beban Operasional — Total operating expenses yang disetujui mencapai ${formatRupiah(current.totalOpexRp)} dengan opex ratio sebesar ${formatPercentOrNa(opexRatio)} dari batas maksimum ${formatPercentOrNa(target.maxOpexRatioPct)}. ${opexHealthy ? 'Pengendalian biaya di bawah ambang batas ini memastikan hasil kerja bengkel benar-benar mengendap sebagai laba usaha.' : 'Rasio yang melampaui batas ini menjadi pengingat penting agar belanja operasional non-prioritas segera dievaluasi.'}`;

  const opParts: string[] = [];
  const pendingPairsGap = Math.max(0, current.newPairsCount - current.completedPairsCount);
  opParts.push(
    `Arus Kerja Produksi — Sepanjang periode berjalan, kasir mencatat ${current.newOrdersCount} order baru (${current.newPairsCount} pasang sepatu) dengan ${current.completedPairsCount} pasang tuntas melewati quality control akhir.${pendingPairsGap > 0 ? ` Masih ada ${pendingPairsGap} pasang dalam siklus pengerjaan dan inspeksi yang siap menjadi recognized revenue berikutnya begitu lolos QC.` : ' Seluruh sepatu masuk berhasil diselesaikan tanpa penumpukan berlebih.'}`
  );
  if (current.avgRevenuePerPairRp !== null) {
    const unitMarginRp =
      current.avgRevenuePerPairRp -
      (current.materialCostPerPairRp ?? 0) -
      (current.laborCostPerPairRp ?? 0);
    opParts.push(
      `Ekonomi Per Pasang (Unit Economics) — Setiap pasang sepatu rata-rata menyumbang pendapatan ${formatRupiah(current.avgRevenuePerPairRp)} dengan serapan bahan langsung ${formatRupiah(current.materialCostPerPairRp ?? 0)} dan alokasi upah teknisi ${formatRupiah(current.laborCostPerPairRp ?? 0)}, menyisakan kontribusi bersih sekitar ${formatRupiah(unitMarginRp)} per pasang untuk menopang operasional workshop.`
    );
  }
  if (current.qcPassRatePct !== null) {
    opParts.push(
      `Mutu & Ketepatan SLA — Gerbang quality control mencatat first-pass yield sebesar ${formatPercentOrNa(current.qcPassRatePct)} dengan ${current.reworkCount} kasus pengerjaan ulang. ${current.reworkCount === 0 ? 'Angka nol rework membuktikan pengerjaan teknisi rapi sejak tahap awal sehingga kepatuhan service level agreement tetap terjaga.' : 'Menekan kasus rework ini sangat krusial agar kapasitas jam kerja teknisi tidak terpakai dua kali dan service level agreement tetap konsisten.'}`
    );
  }
  const operationalPerformance = opParts.join('\n\n');

  const topOpex = [...current.opexByCategory].filter((o) => o.amountRp > 0).sort((a, b) => b.amountRp - a.amountRp)[0];
  const topSvc = [...services].sort((a, b) => b.contributionProfitRp - a.contributionProfitRp)[0];
  const impactParts: string[] = [];
  if (topSvc) {
    impactParts.push(`Layanan yang memberikan dorongan contribution profit terbesar bagi workshop adalah ${topSvc.serviceName} sebesar ${formatRupiah(topSvc.contributionProfitRp)} dengan contribution margin ${formatPercentOrNa(topSvc.contributionMarginPct)}.`);
  }
  if (topOpex) {
    impactParts.push(`Komponen operating expenses terbesar berasal dari pos ${topOpex.label} sebesar ${formatRupiah(topOpex.amountRp)} yang menyerap ${formatPercentOrNa(topOpex.shareOfTotalPct)} dari keseluruhan biaya operasional.`);
  }
  if (current.unearnedDpRp > 0 || current.posReceivablesRp > 0) {
    impactParts.push(`Terdapat uang muka pelanggan yang masih menunggu penyelesaian pengerjaan sebesar ${formatRupiah(current.unearnedDpRp)} serta piutang transaksi kasir yang belum lunas sebesar ${formatRupiah(current.posReceivablesRp)} yang akan memperkuat arus kas begitu sepatu selesai dan diambil pelanggan.`);
  }
  const financialImpact =
    impactParts.length > 0
      ? impactParts.join(' ')
      : 'Dampak penuh terhadap pertumbuhan contribution margin dan arus kas akan terlihat segera setelah sepatu yang sedang dikerjakan lulus pemeriksaan quality control akhir dan seluruh komponen biaya operasional dicatat.';

  const risks: string[] = [];
  if (current.operatingProfitRp < 0) {
    risks.push(`• Tekanan Defisit Operasional: Operating profit berada di angka ${formatRupiah(current.operatingProfitRp)} karena beban operating expenses saat ini melampaui contribution profit yang berhasil dikumpulkan.`);
  }
  if (opexRatio !== null && opexRatio > target.maxOpexRatioPct) {
    risks.push(`• Beban OPEX Melebihi Batas: Opex ratio menyentuh ${formatPercentOrNa(opexRatio)} (di atas ambang aman ${formatPercentOrNa(target.maxOpexRatioPct)}), sehingga berpotensi menggerus cadangan kas workshop bila tidak segera dirampingkan.`);
  }
  if (cmPct !== null && cmPct < target.targetContributionMarginPct) {
    risks.push(`• Margin Kontribusi Tipis: Contribution margin berada di ${formatPercentOrNa(cmPct)}, masih di bawah sasaran Owner ${formatPercentOrNa(target.targetContributionMarginPct)}—sinyal perlunya kontrol takaran bahan kimia atau penyesuaian paket harga.`);
  }
  if (current.reworkCount > 0) {
    risks.push(`• Kebocoran Kapasitas Rework: Ditemukan ${current.reworkCount} kasus pengerjaan ulang di gerbang quality control yang menunda pengakuan recognized revenue sekaligus menyita jam kerja teknisi.`);
  }
  if (current.posReceivablesRp > 0) {
    risks.push(`• Risiko Tertahannya Arus Kas: Masih ada piutang nota kasir belum lunas senilai ${formatRupiah(current.posReceivablesRp)} yang perlu ditagih saat serah terima sepatu.`);
  }
  const businessRiskNarrative =
    risks.length > 0
      ? `Sinyal Risiko Terdeteksi — Terdapat ${risks.length} titik perhatian yang berpotensi memengaruhi arus kas dan laba bersih bengkel jika dibiarkan berlanjut:\n\n${risks.join('\n')}\n\nLangkah Pengamanan — Menutup celah di atas secara bertahap akan menjaga likuiditas kas tetap sehat sekaligus melindungi margin setiap pasang sepatu.`
      : `Status Risiko Terkendali — Pada periode ini tidak terdeteksi tekanan defisit operating profit, lonjakan opex ratio, maupun hambatan kualitas yang membahayakan arus kas workshop.\n\nPenjaga Stabilitas ke Depan — Kondisi aman ini menjadi modal kuat untuk ekspansi order; cukup pertahankan disiplin pencatatan pemakaian bahan aktual, verifikasi foto di meja QC, dan ketepatan waktu serah terima.`;

  const insightParts: string[] = [];
  const promoteSvc = services.find((s) => s.quadrant === 'PROMOTE_UPSELL');
  const repriceSvc = services.find((s) => s.quadrant === 'OPTIMIZE_PRICE');
  if (promoteSvc) {
    insightParts.push(`Layanan ${promoteSvc.serviceName} memiliki contribution margin yang sangat kuat sebesar ${formatPercentOrNa(promoteSvc.contributionMarginPct)} sehingga sangat layak ditawarkan secara aktif oleh staf kasir sebagai paket tambahan untuk menaikkan average order value.`);
  }
  if (repriceSvc) {
    insightParts.push(`Layanan ${repriceSvc.serviceName} memiliki permintaan tinggi namun contribution margin masih berada di angka ${formatPercentOrNa(repriceSvc.contributionMarginPct)} sehingga penyesuaian harga bertahap atau penghematan takaran bahan akan langsung meningkatkan operating profit.`);
  }
  if (dailyReport.peakDay) {
    insightParts.push(`Pola kedatangan order harian mencapai titik tertinggi pada hari ${dailyReport.peakDay.dayNameId} tanggal ${dailyReport.peakDay.dateLabel} sehingga penataan jadwal kerja teknisi pada hari puncak akan menjaga utilization tetap seimbang.`);
  }
  const strategicInsight =
    insightParts.length > 0
      ? insightParts.join(' ')
      : 'Langkah strategis utama saat ini adalah memastikan setiap nota di kasir POS mencatat rincian layanan Reglue maupun Deep Clean beserta estimasi biaya bahan dan status pembayaran agar analisis profitabilitas berjalan akurat.';

  const actions: FinancialActionItem[] = [];
  if (current.unearnedDpRp > 0) {
    actions.push({
      priority: 'HIGH',
      area: 'Produksi dan Quality Control',
      issueOrOpportunity: `Uang muka pelanggan sebesar ${formatRupiah(current.unearnedDpRp)} masih tertahan pada sepatu yang belum selesai diperiksa`,
      action: 'Prioritaskan penyelesaian pengerjaan tahap akhir dan pemeriksaan quality control untuk sepatu yang mendekati batas waktu serah terima',
      expectedImpact: 'Mempercepat konversi uang muka menjadi recognized revenue di laporan laba rugi',
    });
  }
  if (opexRatio !== null && opexRatio > target.maxOpexRatioPct && topOpex) {
    actions.push({
      priority: 'HIGH',
      area: 'Pengendalian OPEX',
      issueOrOpportunity: `Rasio biaya operasional sebesar ${formatPercentOrNa(opexRatio)} melampaui batas ideal ${formatPercentOrNa(target.maxOpexRatioPct)}`,
      action: `Evaluasi pengeluaran terbesar pada pos ${topOpex.label} sebesar ${formatRupiah(topOpex.amountRp)} dan tunda belanja non-esensial`,
      expectedImpact: `Mengembalikan operating profit margin mendekati sasaran Owner sebesar ${formatPercentOrNa(target.targetOperatingProfitMarginPct)}`,
    });
  }
  if (current.posReceivablesRp > 0) {
    actions.push({
      priority: 'MEDIUM',
      area: 'Penagihan Kasir POS',
      issueOrOpportunity: `Piutang pelanggan pada nota kasir yang belum lunas mencapai ${formatRupiah(current.posReceivablesRp)}`,
      action: 'Kirimkan pengingat pengambilan sepatu melalui WhatsApp dan pastikan pelunasan dicatat saat serah terima di konter',
      expectedImpact: 'Memperkuat likuiditas kas tunai untuk membiayai upah teknisi dan pengadaan bahan baku',
    });
  }
  if (repriceSvc) {
    actions.push({
      priority: 'MEDIUM',
      area: 'Optimalisasi Harga dan Margin',
      issueOrOpportunity: `Layanan ${repriceSvc.serviceName} mencatat contribution margin ${formatPercentOrNa(repriceSvc.contributionMarginPct)} di bawah rata-rata workshop`,
      action: 'Lakukan simulasi penyesuaian tarif layanan sebesar lima hingga sepuluh persen atau standarisasi takaran pemakaian lem dan sabun pembersih',
      expectedImpact: 'Menaikkan contribution profit per pasang sepatu tanpa menurunkan minat pelanggan setia',
    });
  }
  if (current.totalOpexRp === 0) {
    actions.push({
      priority: 'MEDIUM',
      area: 'Kelengkapan Pencatatan Keuangan',
      issueOrOpportunity: `Belum terdapat pengeluaran operating expenses yang disetujui pada periode ${window.label}`,
      action: 'Catat biaya operasional rutin seperti sewa tempat, listrik, internet, dan promosi pemasaran pada modul OPEX',
      expectedImpact: 'Memastikan perhitungan break even point dan net profit mencerminkan beban usaha yang sebenarnya',
    });
  }
  if (actions.length === 0) {
    actions.push({
      priority: 'LOW',
      area: 'Pertumbuhan Average Order Value',
      issueOrOpportunity: `Struktur contribution margin dan biaya operasional terjaga stabil pada periode ${window.label}`,
      action: 'Tawarkan paket bundling dua pasang sepatu atau kombinasi Reglue dan Deep Clean saat pelanggan menyerahkan sepatu di kasir',
      expectedImpact: 'Meningkatkan average order value dan recognized revenue tanpa menambah beban biaya tetap',
    });
  }

  return {
    executiveSummary,
    financialPerformance,
    operationalPerformance,
    financialImpact,
    businessRisk: businessRiskNarrative,
    strategicInsight,
    recommendedActions: actions.map(
      (a) => `Prioritas ${PRIORITY_LEVEL_LABELS[a.priority]} pada area ${a.area} yaitu ${a.action.toLowerCase()} guna ${a.expectedImpact.toLowerCase()}.`
    ),
    priorityLevel: priority,
    dataCompletenessNotes: completeness,
    actionPlan: actions,
  };
}

export function computeFullAnalytics(params: {
  orders: Order[];
  shoes: Shoe[];
  earnings: TechnicianEarning[];
  operatingExpenses: OperatingExpense[];
  otherEntries: OtherFinancialEntry[];
  qcInspections: QcInspection[];
  inventoryItems?: InventoryItem[];
  target: OwnerFinancialTarget;
  filter: FinancialPeriodFilter;
  customStartMillis?: number | null;
  customEndMillis?: number | null;
  nowMillis?: number;
}): OwnerFinancialAnalytics {
  const nowMillis = params.nowMillis ?? Date.now();
  const window = resolvePeriodWindow(params.filter, params.customStartMillis, params.customEndMillis, nowMillis);
  const current = computeProfitLossForRange(
    params.orders,
    params.shoes,
    params.earnings,
    params.operatingExpenses,
    params.otherEntries,
    params.qcInspections,
    window.startMillis,
    window.endMillis,
    params.inventoryItems ?? []
  );
  const previous = computeProfitLossForRange(
    params.orders,
    params.shoes,
    params.earnings,
    params.operatingExpenses,
    params.otherEntries,
    params.qcInspections,
    window.prevStartMillis,
    window.prevEndMillis,
    params.inventoryItems ?? []
  );
  const dailyReport = computeDailyOperationReport(params.orders, params.shoes, params.earnings, window, nowMillis);
  const serviceProfitability = computeServiceProfitability(
    params.shoes,
    params.earnings,
    window.startMillis,
    window.endMillis,
    current.recognizedRevenueRp
  );
  const narrative = buildDeterministicNarrative(window, current, previous, params.target, dailyReport, serviceProfitability);

  return {
    window,
    current,
    previous,
    target: params.target,
    revenueGrowthPct: safeGrowthPercent(current.recognizedRevenueRp, previous.recognizedRevenueRp),
    contributionGrowthPct: safeGrowthPercent(current.contributionProfitRp, previous.contributionProfitRp),
    operatingProfitGrowthPct: safeGrowthPercent(current.operatingProfitRp, previous.operatingProfitRp),
    netProfitGrowthPct: safeGrowthPercent(current.netProfitRp, previous.netProfitRp),
    opexGrowthPct: safeGrowthPercent(current.totalOpexRp, previous.totalOpexRp),
    ordersGrowthPct: safeGrowthPercent(current.newOrdersCount, previous.newOrdersCount),
    dailyReport,
    serviceProfitability,
    narrative,
  };
}

export function buildAiPromptSummary(analytics: OwnerFinancialAnalytics): string {
  const c = analytics.current;
  const t = analytics.target;
  const topServices = analytics.serviceProfitability
    .slice(0, 5)
    .map(
      (s) =>
        `${s.serviceName}: ${s.completedPairs} pasang, Rev ${formatRupiah(s.revenueRp)}, Bahan ${formatRupiah(s.materialCostRp)}, Upah ${formatRupiah(s.laborCostRp)}, Contrib ${formatRupiah(s.contributionProfitRp)} (${formatPercentOrNa(s.contributionMarginPct)}) [${SERVICE_QUADRANT_META[s.quadrant].label}]`
    )
    .join('; ') || 'Belum ada layanan selesai QC';

  const topOpex = c.opexByCategory
    .filter((o) => o.amountRp > 0)
    .sort((a, b) => b.amountRp - a.amountRp)
    .slice(0, 5)
    .map((o) => `${o.label}: ${formatRupiah(o.amountRp)} (${formatPercentOrNa(o.shareOfTotalPct)})`)
    .join('; ') || 'Belum ada OPEX disetujui';

  return `PERIODE AKTIF: ${analytics.window.label} (Perbandingan: ${analytics.window.prevLabel})
PENDAPATAN DIAKUI (AKRUAL): ${formatRupiah(c.recognizedRevenueRp)} (Pertumbuhan: ${formatSignedGrowthOrNa(analytics.revenueGrowthPct)})
BIAYA BAHAN LANGSUNG: ${formatRupiah(c.directMaterialCostRp)}
UPAH TEKNISI APPROVED QC: ${formatRupiah(c.approvedTechnicianWagesRp)}
CONTRIBUTION PROFIT: ${formatRupiah(c.contributionProfitRp)} (Margin: ${formatPercentOrNa(c.contributionMarginPct)} | Target: ${formatPercentOrNa(t.targetContributionMarginPct)})
TOTAL OPEX APPROVED: ${formatRupiah(c.totalOpexRp)} (Rasio OPEX: ${formatPercentOrNa(c.opexRatioPct)} | Batas Maks: ${formatPercentOrNa(t.maxOpexRatioPct)})
OPERATING PROFIT: ${formatRupiah(c.operatingProfitRp)} (Margin: ${formatPercentOrNa(c.operatingProfitMarginPct)} | Target: ${formatPercentOrNa(t.targetOperatingProfitMarginPct)})
PENDAPATAN LAINNYA: ${formatRupiah(c.otherIncomeRp)} | BEBAN LAINNYA: ${formatRupiah(c.otherExpenseRp)} | PAJAK: ${formatRupiah(c.taxExpenseRp)}
LABA BERSIH (NET PROFIT): ${formatRupiah(c.netProfitRp)} (Margin: ${formatPercentOrNa(c.netProfitMarginPct)})
OPERASIONAL: Order baru ${c.newOrdersCount}, Pasang baru ${c.newPairsCount}, Pasang selesai QC ${c.completedPairsCount}, QC Pass Rate ${formatPercentOrNa(c.qcPassRatePct)}, Rework ${c.reworkCount}
KAS & AKRUAL: DP Belum Diakui ${formatRupiah(c.unearnedDpRp)}, Piutang POS ${formatRupiah(c.posReceivablesRp)}
TOP LAYANAN: ${topServices}
TOP OPEX: ${topOpex}
CATATAN KELENGKAPAN DATA: ${analytics.narrative.dataCompletenessNotes.join(' | ') || 'Data inti tersedia'}`;
}

export interface TechnicianMonthlyPayrollSummaryRow {
  technicianId: string;
  technicianName: string;
  periodMonth: string;
  stageCount: number;
  grossEarningsRp: number;
  adjustmentRp: number;
  netPayableRp: number;
  totalPaidRp: number;
  outstandingRp: number;
  status: string;
  lastPaymentAtMillis?: number;
  earnings: TechnicianEarning[];
  payments: PayrollPayment[];
}

export function buildMonthlyPayrollSummary(params: {
  periodMonth: string;
  payrolls: Payroll[];
  earnings: TechnicianEarning[];
  payments: PayrollPayment[];
}): TechnicianMonthlyPayrollSummaryRow[] {
  const periodPayrolls = params.payrolls.filter((p) => p.periodMonth === params.periodMonth);
  const periodEarnings = params.earnings.filter((e) => e.periodMonth === params.periodMonth);
  const periodPayments = params.payments.filter((p) => p.periodMonth === params.periodMonth);

  const techIds = new Set<string>();
  periodPayrolls.forEach((p) => techIds.add(p.technicianId));
  periodEarnings.forEach((e) => techIds.add(e.technicianId));

  return Array.from(techIds)
    .map((techId) => {
      const payroll = periodPayrolls.find((p) => p.technicianId === techId);
      const tEarn = periodEarnings.filter((e) => e.technicianId === techId);
      const tPay = periodPayments.filter((p) => p.technicianId === techId).sort((a, b) => b.createdAt - a.createdAt);

      const grossEarningsRp = payroll ? payroll.grossEarningsRp : tEarn.reduce((a, b) => a + b.amountRp, 0);
      const adjustmentRp = payroll ? payroll.adjustmentTotalRp : 0;
      const netPayableRp = Math.max(0, grossEarningsRp + adjustmentRp);
      const totalPaidRp = payroll ? payroll.totalPaidRp : tPay.reduce((a, b) => a + b.amountRp, 0);
      const outstandingRp = Math.max(0, netPayableRp - totalPaidRp);

      return {
        technicianId: techId,
        technicianName: payroll?.technicianName || tEarn[0]?.technicianName || techId,
        periodMonth: params.periodMonth,
        stageCount: payroll ? payroll.stageCount : tEarn.length,
        grossEarningsRp,
        adjustmentRp,
        netPayableRp,
        totalPaidRp,
        outstandingRp,
        status: payroll?.status ?? (outstandingRp <= 0 && netPayableRp > 0 ? 'PAID' : 'DRAFT'),
        lastPaymentAtMillis: tPay[0]?.createdAt,
        earnings: tEarn,
        payments: tPay,
      };
    })
    .sort((a, b) => b.netPayableRp - a.netPayableRp);
}

export function groupOrdersByMonth(
  orders: Order[],
  shoes: Shoe[],
  assignments: WorkAssignment[]
): MonthlyOrderBucket[] {
  const buckets = new Map<string, Order[]>();
  orders.forEach((o) => {
    const pm = currentPeriodMonth(o.createdAt);
    const list = buckets.get(pm) ?? [];
    list.push(o);
    buckets.set(pm, list);
  });

  return Array.from(buckets.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([periodMonth, monthOrders]) => {
      const orderIds = monthOrders.map((o) => o.id);
      const idSet = new Set(orderIds);
      const monthShoes = shoes.filter((s) => idSet.has(s.orderId));
      const monthAssign = assignments.filter((a) => idSet.has(a.orderId));
      const hasPendingQcOrRework = monthAssign.some((a) => a.status === 'PENDING_QC' || a.status === 'REWORK');

      return {
        periodMonth,
        monthLabel: formatPeriodMonthLabel(periodMonth),
        totalOrders: monthOrders.length,
        totalShoes: monthShoes.length,
        completedOrders: monthOrders.filter((o) => o.status === 'COMPLETED').length,
        activeOrders: monthOrders.filter((o) => o.status === 'OPEN' || o.status === 'IN_PROGRESS').length,
        archivedOrders: monthOrders.filter((o) => o.archived).length,
        totalBillRp: monthOrders.reduce((a, o) => a + o.totalBillRp, 0),
        paidBillRp: monthOrders.reduce((a, o) => a + o.amountPaidRp, 0),
        hasPendingQcOrRework,
        orderIds,
        hasUnpaidOrders: monthOrders.some((o) => o.totalBillRp - o.amountPaidRp > 0),
      };
    });
}

export function buildBatchResetPlan(params: {
  selectedMonths: string[];
  orders: Order[];
  shoes: Shoe[];
  assignments: WorkAssignment[];
  photos: WorkPhoto[];
  includeActiveAndUnpaid: boolean;
}): MonthlyOrderBatchResetPlan {
  const monthSet = new Set(params.selectedMonths);
  const targetOrders = params.orders.filter((o) => monthSet.has(currentPeriodMonth(o.createdAt)));
  const idSet = new Set(targetOrders.map((o) => o.id));
  const targetShoes = params.shoes.filter((s) => idSet.has(s.orderId));
  const shoeIdSet = new Set(targetShoes.map((s) => s.id));
  const targetAssigns = params.assignments.filter((a) => idSet.has(a.orderId));
  const assignIdSet = new Set(targetAssigns.map((a) => a.id));
  const targetPhotos = params.photos.filter(
    (p) => (p.shoeId && shoeIdSet.has(p.shoeId)) || assignIdSet.has(p.assignmentId)
  );

  const activeOrdersIncluded = targetOrders.filter((o) => o.status === 'OPEN' || o.status === 'IN_PROGRESS').length;
  const pendingQcOrReworkCount = targetAssigns.filter((a) => a.status === 'PENDING_QC' || a.status === 'REWORK').length;
  const unpaidOrders = targetOrders.filter((o) => o.totalBillRp - o.amountPaidRp > 0);
  const totalReceivablesAtRiskRp = unpaidOrders.reduce((a, o) => a + Math.max(0, o.totalBillRp - o.amountPaidRp), 0);
  const archivedOrdersIncluded = targetOrders.filter((o) => o.archived).length;

  let blockerReason: string | null = null;
  if (targetOrders.length === 0) {
    blockerReason = 'Pilih minimal 1 bulan yang memiliki data order.';
  } else if (!params.includeActiveAndUnpaid && (activeOrdersIncluded > 0 || pendingQcOrReworkCount > 0)) {
    blockerReason = 'Terdapat order aktif / Pending QC / Rework. Aktifkan mode paksa jika ingin tetap mereset.';
  }

  return {
    selectedMonths: [...params.selectedMonths].sort(),
    ordersToReset: targetOrders.length,
    shoesToReset: targetShoes.length,
    assignmentsToReset: targetAssigns.length,
    photosToReset: targetPhotos.length,
    activeOrdersIncluded,
    pendingQcOrReworkCount,
    unpaidOrdersCount: unpaidOrders.length,
    totalReceivablesAtRiskRp,
    archivedOrdersIncluded,
    confirmationPhrase: `RESET ${targetOrders.length} ORDER`,
    canExecute: blockerReason === null,
    blockerReason,
  };
}

export interface ChartDataPoint {
  label: string;
  value: number;
  secondaryValue?: number;
  tertiaryValue?: number;
  color?: string;
}

export interface FinancialChartsBundle {
  revenueTrend: ChartDataPoint[];
  revenueByService: ChartDataPoint[];
  retailVsPartner: ChartDataPoint[];
  hppComposition: ChartDataPoint[];
  materialVsLabor: ChartDataPoint[];
  grossProfitTrend: ChartDataPoint[];
  netProfitTrend: ChartDataPoint[];
  opexBreakdown: ChartDataPoint[];
  cashInVsOut: ChartDataPoint[];
  arAging: ChartDataPoint[];
}

export function buildFinancialCharts(params: {
  analytics: OwnerFinancialAnalytics;
  operatingExpenses: OperatingExpense[];
  otherEntries: OtherFinancialEntry[];
  paymentTransactions: PaymentTransaction[];
  payrollPayments: PayrollPayment[];
}): FinancialChartsBundle {
  const { analytics, operatingExpenses, otherEntries, paymentTransactions, payrollPayments } = params;
  const { startMillis, endMillis } = analytics.window;
  const chronoDaily = [...analytics.dailyReport.rows].reverse();

  // Map OPEX + Other per day for netProfitTrend and cashInVsOut
  const opexByDay = new Map<string, number>();
  operatingExpenses
    .filter((o) => o.status === 'APPROVED' && o.expenseDateMillis >= startMillis && o.expenseDateMillis <= endMillis)
    .forEach((o) => {
      const k = dayKey(o.expenseDateMillis);
      opexByDay.set(k, (opexByDay.get(k) ?? 0) + o.amountRp);
    });

  const taxByDay = new Map<string, number>();
  const otherNetByDay = new Map<string, number>();
  otherEntries
    .filter((e) => e.entryDateMillis >= startMillis && e.entryDateMillis <= endMillis)
    .forEach((e) => {
      const k = dayKey(e.entryDateMillis);
      if (e.entryType === 'OTHER_INCOME') otherNetByDay.set(k, (otherNetByDay.get(k) ?? 0) + e.amountRp);
      else if (e.entryType === 'OTHER_EXPENSE') otherNetByDay.set(k, (otherNetByDay.get(k) ?? 0) - e.amountRp);
      else if (e.entryType === 'TAX_EXPENSE') taxByDay.set(k, (taxByDay.get(k) ?? 0) + e.amountRp);
    });

  const cashInByDay = new Map<string, number>();
  paymentTransactions
    .filter((t) => t.paymentDateMillis >= startMillis && t.paymentDateMillis <= endMillis)
    .forEach((t) => {
      const k = dayKey(t.paymentDateMillis);
      cashInByDay.set(k, (cashInByDay.get(k) ?? 0) + t.amountRp);
    });

  const payrollPaidByDay = new Map<string, number>();
  payrollPayments
    .filter((p) => p.createdAt >= startMillis && p.createdAt <= endMillis)
    .forEach((p) => {
      const k = dayKey(p.createdAt);
      payrollPaidByDay.set(k, (payrollPaidByDay.get(k) ?? 0) + p.amountRp);
    });

  const revenueTrend: ChartDataPoint[] = chronoDaily.map((r) => ({
    label: r.dateLabel,
    value: r.recognizedRevenueRp,
  }));

  const revenueByService: ChartDataPoint[] = analytics.serviceProfitability
    .slice(0, 8)
    .map((s) => ({
      label: s.serviceName,
      value: s.revenueRp,
      secondaryValue: s.contributionProfitRp,
    }));

  const retailVsPartner: ChartDataPoint[] = [
    { label: 'Customer Retail', value: analytics.current.retailRevenueRp, color: '#FACC15' },
    { label: 'Mitra B2B', value: analytics.current.partnerRevenueRp, color: '#38BDF8' },
  ];

  const hppComposition: ChartDataPoint[] = [
    { label: 'Material Langsung', value: analytics.current.directMaterialCostRp, color: '#38BDF8' },
    { label: 'Upah Teknisi', value: analytics.current.approvedTechnicianWagesRp, color: '#FACC15' },
    { label: 'Direct Lainnya', value: analytics.current.otherDirectCostRp, color: '#A78BFA' },
  ];

  const materialVsLabor: ChartDataPoint[] = chronoDaily.map((r) => ({
    label: r.dateLabel,
    value: r.directMaterialCostRp,
    secondaryValue: r.approvedWagesRp,
  }));

  const grossProfitTrend: ChartDataPoint[] = chronoDaily.map((r) => ({
    label: r.dateLabel,
    value: r.dailyContributionRp,
  }));

  const netProfitTrend: ChartDataPoint[] = chronoDaily.map((r) => {
    const k = dayKey(r.dateMillis);
    const opex = opexByDay.get(k) ?? 0;
    const oth = otherNetByDay.get(k) ?? 0;
    const tax = taxByDay.get(k) ?? 0;
    return {
      label: r.dateLabel,
      value: r.dailyContributionRp - opex + oth - tax,
    };
  });

  const opexBreakdown: ChartDataPoint[] = analytics.current.opexByCategory
    .filter((o) => o.amountRp > 0)
    .map((o) => ({ label: o.label, value: o.amountRp }));

  const cashInVsOut: ChartDataPoint[] = chronoDaily.map((r) => {
    const k = dayKey(r.dateMillis);
    const inflow = cashInByDay.get(k) ?? 0;
    const outflow = (opexByDay.get(k) ?? 0) + (payrollPaidByDay.get(k) ?? 0);
    return {
      label: r.dateLabel,
      value: inflow,
      secondaryValue: outflow,
    };
  });

  const arAging: ChartDataPoint[] = analytics.current.arAgingBuckets.map((b, idx) => ({
    label: b.label,
    value: b.amountRp,
    secondaryValue: b.count,
    color: idx === 0 ? '#22C55E' : idx === 1 ? '#FACC15' : '#EF4444',
  }));

  return {
    revenueTrend,
    revenueByService,
    retailVsPartner,
    hppComposition,
    materialVsLabor,
    grossProfitTrend,
    netProfitTrend,
    opexBreakdown,
    cashInVsOut,
    arAging,
  };
}

