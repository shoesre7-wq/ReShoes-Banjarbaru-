import type {
  CapacityConfig,
  Customer,
  CustomerFeedback,
  CustomerMembership,
  LoyaltyConfig,
  LoyaltyTierCode,
  LoyaltyTransaction,
  Order,
  ReferralRecord,
  Shoe,
} from '../types/models.ts';
import type { PeriodWindow } from './financialEngine.ts';

// =========================================================================
// 1. LOYALTY & TIER CALCULATION SERVICE
// =========================================================================

export function resolveLoyaltyTier(lifetimePointsEarned: number, config: LoyaltyConfig): LoyaltyTierCode {
  if (lifetimePointsEarned >= config.vipMinPoints) return 'VIP';
  if (lifetimePointsEarned >= config.goldMinPoints) return 'GOLD';
  if (lifetimePointsEarned >= config.silverMinPoints) return 'SILVER';
  return 'REGULAR';
}

export interface LoyaltyAnalyticsSummary {
  enabled: boolean;
  totalMembers: number;
  totalPointsOutstanding: number;
  estimatedLiabilityRp: number;
  pointsIssuedInPeriod: number;
  pointsRedeemedInPeriod: number;
  tierDistribution: Record<LoyaltyTierCode, number>;
}

export function computeLoyaltySummary(params: {
  config: LoyaltyConfig;
  memberships: CustomerMembership[];
  transactions: LoyaltyTransaction[];
  window: PeriodWindow;
}): LoyaltyAnalyticsSummary {
  const { config, memberships, transactions, window } = params;
  const totalPointsOutstanding = memberships.reduce((s, m) => s + Math.max(0, m.pointsBalance), 0);
  const inWin = transactions.filter((t) => t.createdAt >= window.startMillis && t.createdAt <= window.endMillis);
  const pointsIssuedInPeriod = inWin
    .filter((t) => t.pointsDelta > 0)
    .reduce((s, t) => s + t.pointsDelta, 0);
  const pointsRedeemedInPeriod = inWin
    .filter((t) => t.txType === 'REDEEM')
    .reduce((s, t) => s + Math.abs(t.pointsDelta), 0);

  const tierDistribution: Record<LoyaltyTierCode, number> = {
    REGULAR: 0,
    SILVER: 0,
    GOLD: 0,
    VIP: 0,
  };
  for (const m of memberships) {
    tierDistribution[m.tier] = (tierDistribution[m.tier] ?? 0) + 1;
  }

  return {
    enabled: config.enabled,
    totalMembers: memberships.length,
    totalPointsOutstanding,
    estimatedLiabilityRp: totalPointsOutstanding * Math.max(0, config.rpValuePerPoint || 0),
    pointsIssuedInPeriod,
    pointsRedeemedInPeriod,
    tierDistribution,
  };
}

// =========================================================================
// 2. CUSTOMER LIFETIME VALUE (CLV) ENGINE
// =========================================================================

export interface CustomerClvRow {
  customerId: string;
  customerCode: string;
  customerName: string;
  segment: Customer['segment'];
  paidOrdersCount: number;
  totalPairsCount: number;
  historicalRevenueRp: number;
  historicalContributionClvRp: number;
  avgOrderValueRp: number;
  avgOrderIntervalDays: number | null;
  retentionProbabilityPct: number;
  predicted12mClvRp: number;
  daysSinceLastOrder: number;
}

export interface ClvPortfolioSummary {
  totalCustomersEvaluated: number;
  avgHistoricalClvRp: number;
  avgPredicted12mClvRp: number;
  repeatCustomerRatePct: number | null;
  topCustomers: CustomerClvRow[];
}

export function computeCustomerLifetimeValues(params: {
  customers: Customer[];
  orders: Order[];
  shoes: Shoe[];
  now?: number;
}): ClvPortfolioSummary {
  const { customers, orders, shoes, now = Date.now() } = params;
  const dayMs = 86_400_000;

  const shoesByOrder = new Map<string, Shoe[]>();
  for (const sh of shoes) {
    const arr = shoesByOrder.get(sh.orderId) ?? [];
    arr.push(sh);
    shoesByOrder.set(sh.orderId, arr);
  }

  const rows: CustomerClvRow[] = customers.map((cust) => {
    // Only count settled / active paid-or-partial non-refunded orders cleanly to avoid inflation
    const custOrders = orders
      .filter(
        (o) =>
          o.customerId === cust.id &&
          o.paymentStatus !== 'CANCELLED' &&
          o.paymentStatus !== 'REFUNDED' &&
          o.amountPaidRp > 0
      )
      .sort((a, b) => a.createdAt - b.createdAt);

    let historicalRevenueRp = 0;
    let historicalContributionClvRp = 0;
    let totalPairsCount = 0;

    for (const ord of custOrders) {
      const ordShoes = shoesByOrder.get(ord.id) ?? [];
      const directMatAndLabor = ordShoes.reduce(
        (s, sh) => s + Math.round(sh.directMaterialCostRp || 0) + Math.max(1, sh.totalStages) * 20_000,
        0
      );
      const rev = Math.round(ord.amountPaidRp > 0 ? Math.min(ord.amountPaidRp, ord.totalBillRp) : 0);
      historicalRevenueRp += rev;
      historicalContributionClvRp += rev - directMatAndLabor - Math.round(ord.otherDirectCostRp || 0);
      totalPairsCount += ord.totalShoes;
    }

    const paidOrdersCount = custOrders.length;
    const avgOrderValueRp = paidOrdersCount > 0 ? Math.round(historicalRevenueRp / paidOrdersCount) : 0;
    const avgCmPerOrder = paidOrdersCount > 0 ? Math.round(historicalContributionClvRp / paidOrdersCount) : 0;

    let avgOrderIntervalDays: number | null = null;
    if (paidOrdersCount >= 2) {
      const span = custOrders[paidOrdersCount - 1].createdAt - custOrders[0].createdAt;
      avgOrderIntervalDays = Math.max(1, Math.round(span / dayMs / (paidOrdersCount - 1)));
    }

    const lastOrderAt = paidOrdersCount > 0 ? custOrders[paidOrdersCount - 1].createdAt : cust.lastTxAt ?? cust.createdAt;
    const daysSinceLastOrder = Math.max(0, Math.round((now - lastOrderAt) / dayMs));

    // Smooth recency-based retention probability
    const retentionProb =
      paidOrdersCount === 0
        ? 0.1
        : daysSinceLastOrder <= 30
          ? 0.8
          : daysSinceLastOrder <= 60
            ? 0.65
            : daysSinceLastOrder <= 120
              ? 0.45
              : 0.2;

    const annualizedFreq =
      avgOrderIntervalDays !== null ? Math.min(12, Math.max(1, 365 / avgOrderIntervalDays)) : paidOrdersCount > 0 ? 1.5 : 0;
    const predicted12mClvRp = Math.max(0, Math.round(avgCmPerOrder * annualizedFreq * retentionProb));

    return {
      customerId: cust.id,
      customerCode: cust.customerCode,
      customerName: cust.name,
      segment: cust.segment,
      paidOrdersCount,
      totalPairsCount,
      historicalRevenueRp,
      historicalContributionClvRp,
      avgOrderValueRp,
      avgOrderIntervalDays,
      retentionProbabilityPct: Math.round(retentionProb * 100),
      predicted12mClvRp,
      daysSinceLastOrder,
    };
  });

  const activeClvRows = rows.filter((r) => r.paidOrdersCount > 0);
  const repeatCustomers = activeClvRows.filter((r) => r.paidOrdersCount >= 2).length;
  const avgHistoricalClvRp =
    activeClvRows.length > 0
      ? Math.round(activeClvRows.reduce((s, r) => s + r.historicalContributionClvRp, 0) / activeClvRows.length)
      : 0;
  const avgPredicted12mClvRp =
    activeClvRows.length > 0
      ? Math.round(activeClvRows.reduce((s, r) => s + r.predicted12mClvRp, 0) / activeClvRows.length)
      : 0;

  return {
    totalCustomersEvaluated: rows.length,
    avgHistoricalClvRp,
    avgPredicted12mClvRp,
    repeatCustomerRatePct:
      activeClvRows.length > 0 ? Math.round((repeatCustomers / activeClvRows.length) * 100) : null,
    topCustomers: [...rows].sort((a, b) => b.historicalContributionClvRp - a.historicalContributionClvRp),
  };
}

// =========================================================================
// 3. FEEDBACK & 4. REFERRAL ANALYTICS
// =========================================================================

export interface FeedbackSummary {
  totalCount: number;
  averageRating: number | null;
  negativeAlertsCount: number;
  unresolvedCount: number;
  complaintBreakdown: Array<{ category: string; count: number }>;
}

export function computeFeedbackSummary(feedbackList: CustomerFeedback[]): FeedbackSummary {
  const visible = feedbackList.filter((f) => f.status !== 'HIDDEN');
  const avg =
    visible.length > 0
      ? Number((visible.reduce((s, f) => s + f.rating, 0) / visible.length).toFixed(2))
      : null;
  const negativeAlertsCount = visible.filter((f) => f.rating <= 2 && f.status !== 'RESOLVED').length;
  const unresolvedCount = visible.filter((f) => f.status === 'NEW' || f.status === 'ESCALATED').length;

  const counts = new Map<string, number>();
  for (const f of visible) {
    if (f.complaintCategory && f.complaintCategory !== 'NONE') {
      counts.set(f.complaintCategory, (counts.get(f.complaintCategory) ?? 0) + 1);
    }
  }
  const complaintBreakdown = [...counts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  return {
    totalCount: visible.length,
    averageRating: avg,
    negativeAlertsCount,
    unresolvedCount,
    complaintBreakdown,
  };
}

export interface ReferralFunnelSummary {
  totalCodes: number;
  qualifiedCount: number;
  rewardedCount: number;
  rejectedCount: number;
  conversionRatePct: number | null;
  totalRewardsPaidRp: number;
}

export function computeReferralSummary(referrals: ReferralRecord[]): ReferralFunnelSummary {
  const qualifiedCount = referrals.filter((r) => r.status === 'QUALIFIED' || r.status === 'REWARDED').length;
  const rewardedCount = referrals.filter((r) => r.status === 'REWARDED').length;
  const rejectedCount = referrals.filter((r) => r.status === 'REJECTED').length;
  const totalRewardsPaidRp = referrals
    .filter((r) => r.status === 'REWARDED')
    .reduce((s, r) => s + Math.round(r.referrerRewardRp + r.referredRewardRp), 0);

  return {
    totalCodes: referrals.length,
    qualifiedCount,
    rewardedCount,
    rejectedCount,
    conversionRatePct: referrals.length > 0 ? Math.round((qualifiedCount / referrals.length) * 100) : null,
    totalRewardsPaidRp,
  };
}

// =========================================================================
// 5. AI DEMAND FORECASTING ENGINE
// =========================================================================

export interface ServiceDemandPrediction {
  serviceCode: string;
  historical30dPairs: number;
  predictedNext7dPairs: number;
  predictedNext30dPairs: number;
  lowBound30d: number;
  highBound30d: number;
}

export interface DemandForecastSummary {
  dataSufficiency: 'LOW' | 'MODERATE' | 'HIGH';
  peakDayName: string;
  dailyPredictedAvgPairs: number;
  next7dTotalPairs: number;
  next30dTotalPairs: number;
  next30dRangeText: string;
  capacityImpactNote: string;
  byService: ServiceDemandPrediction[];
}

const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function computeDemandForecast(params: {
  shoes: Shoe[];
  activeTechniciansCount: number;
  capacityConfig: CapacityConfig;
  now?: number;
}): DemandForecastSummary {
  const { shoes, activeTechniciansCount, capacityConfig, now = Date.now() } = params;
  const dayMs = 86_400_000;
  const window30Start = now - 30 * dayMs;
  const recentShoes = shoes.filter((s) => !s.archived && s.createdAt >= window30Start);

  const distinctDays = new Set(recentShoes.map((s) => Math.floor(s.createdAt / dayMs))).size;
  const dowCounts = [0, 0, 0, 0, 0, 0, 0];
  const bySvcMap = new Map<string, number>();
  for (const s of recentShoes) {
    dowCounts[new Date(s.createdAt).getDay()] += 1;
    bySvcMap.set(s.serviceCode, (bySvcMap.get(s.serviceCode) ?? 0) + 1);
  }
  const peakDowIdx = dowCounts.indexOf(Math.max(...dowCounts));
  const peakDayName = recentShoes.length > 0 ? DAY_NAMES_ID[peakDowIdx] : 'Belum cukup data';

  const baseDailyPairs = recentShoes.length / Math.max(7, Math.min(30, distinctDays || 7));
  const next7dTotalPairs = Math.round(baseDailyPairs * 7);
  const next30dTotalPairs = Math.round(baseDailyPairs * 30);
  const uncertaintyBand = distinctDays >= 20 ? 0.15 : 0.3;

  const monthlyCap = Math.max(
    1,
    Math.round(
      ((Math.max(1, activeTechniciansCount) *
        capacityConfig.workHoursPerDay *
        (capacityConfig.utilizationTargetPct / 100)) /
        2.2) *
        (capacityConfig.workDaysPerWeek / 7) *
        30
    )
  );

  const capacityImpactNote =
    recentShoes.length < 3
      ? 'Histori order 30 hari masih minim (< 3 pasang), prediksi akan semakin akurat setelah lebih banyak order tercatat.'
      : next30dTotalPairs > monthlyCap
        ? `Perkiraan demand (${next30dTotalPairs} pasang/30 hari) melampaui kapasitas efektif (${monthlyCap} pasang/bulan). Pertimbangkan alokasi lembur atau tambahan teknisi.`
        : `Perkiraan demand (${next30dTotalPairs} pasang/30 hari) masih aman dalam kapasitas efektif (${monthlyCap} pasang/bulan).`;

  const byService: ServiceDemandPrediction[] = [...bySvcMap.entries()]
    .map(([serviceCode, cnt]) => {
      const share = recentShoes.length > 0 ? cnt / recentShoes.length : 0;
      const p30 = Math.round(next30dTotalPairs * share);
      const p7 = Math.round(next7dTotalPairs * share);
      return {
        serviceCode,
        historical30dPairs: cnt,
        predictedNext7dPairs: p7,
        predictedNext30dPairs: p30,
        lowBound30d: Math.max(0, Math.round(p30 * (1 - uncertaintyBand))),
        highBound30d: Math.round(p30 * (1 + uncertaintyBand)),
      };
    })
    .sort((a, b) => b.predictedNext30dPairs - a.predictedNext30dPairs);

  return {
    dataSufficiency: distinctDays >= 20 && recentShoes.length >= 15 ? 'HIGH' : distinctDays >= 7 && recentShoes.length >= 5 ? 'MODERATE' : 'LOW',
    peakDayName,
    dailyPredictedAvgPairs: Number(baseDailyPairs.toFixed(1)),
    next7dTotalPairs,
    next30dTotalPairs,
    next30dRangeText: `${Math.max(0, Math.round(next30dTotalPairs * (1 - uncertaintyBand)))}–${Math.round(next30dTotalPairs * (1 + uncertaintyBand))} pasang`,
    capacityImpactNote,
    byService,
  };
}
