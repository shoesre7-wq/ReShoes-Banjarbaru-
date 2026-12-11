import type { ServerStateSnapshot } from '../queueEngine.ts';
import { computeFullAnalytics } from '../../src/domain/financialEngine.ts';
import {
  computeCapacityPlanning,
  computeDeliveryPerformance,
} from '../../src/domain/biOperationalServices.ts';
import {
  computeCustomerLifetimeValues,
  computeFeedbackSummary,
  computeLoyaltySummary,
  computeReferralSummary,
} from '../../src/domain/biCustomerAiServices.ts';
import type {
  FinancialPeriodFilter,
  MarketingAgentSettings,
  OrderSource,
} from '../../src/types/models.ts';

export interface MarketingTriggerSignal {
  id: string;
  triggerType:
    | 'IDLE_CAPACITY'
    | 'CAPACITY_OVERLOAD'
    | 'HIGH_REWORK_OR_COMPLAINT'
    | 'LOW_REPEAT_RATE'
    | 'CHURN_RISK_POOL'
    | 'HIGH_DISCOUNT_DEPENDENCY'
    | 'LOW_STOCK_PROMO_RISK'
    | 'ZERO_MARKETING_SPEND_TRACKED';
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  observation: string;
  suggestedAction: string;
}

export interface InternalMarketingSnapshot {
  generatedAt: number;
  periodLabel: string;
  piiMaskingApplied: boolean;
  dataCoverage: {
    distinctOrderDays: number;
    spanDays: number;
    totalOrdersAllTime: number;
    totalShoesAllTime: number;
    periodOrdersCount: number;
    periodShoesCount: number;
    predictiveMinDaysRequired: number;
    predictiveMinOrdersRequired: number;
    predictiveReady: boolean;
    coverageScorePct: number;
  };
  transactionsAndRevenue: {
    grossOrderBillRp: number;
    recognizedRevenueRp: number;
    cashCollectedRp: number;
    outstandingReceivablesRp: number;
    directCostsRp: number;
    contributionProfitRp: number;
    contributionMarginPct: number | null;
    operatingProfitRp: number;
    netProfitRp: number;
    marketingPromoOpexRp: number;
    estimatedCacRp: number | null;
    newCustomersCountInPeriod: number;
    averageOrderValueRp: number;
    avgPairsPerOrder: number;
    totalDiscountRp: number;
    discountSharePct: number | null;
    byOrderSource: Array<{
      source: OrderSource;
      ordersCount: number;
      totalBillRp: number;
      sharePct: number;
    }>;
  };
  servicesPerformance: Array<{
    catalogCode: string;
    serviceName: string;
    serviceCode: string;
    pairsCount: number;
    revenueRp: number;
    directCostRp: number;
    contributionProfitRp: number;
    marginPct: number | null;
    revenueSharePct: number;
    reworkCount: number;
    reworkRatePct: number;
  }>;
  customerSegments: {
    totalCustomers: number;
    maskedSampleLabel: string;
    bySegment: Array<{
      segment: string;
      customersCount: number;
      totalOrders: number;
      totalSpentRp: number;
      shareOfCustomersPct: number;
    }>;
    repeatRatePct: number | null;
    churnRiskOver45dCount: number;
    loyaltyEnabled: boolean;
    loyaltyMembersCount: number;
    avgHistoricalClvRp: number;
    referralsTotal: number;
    referralsRewarded: number;
  };
  capacityAndOperations: {
    activeTechniciansCount: number;
    wipTotalStages: number;
    utilizationPct: number;
    overdueOrdersCount: number;
    totalReworkCount: number;
    reworkRatePct: number;
    qcPassRatePct: number | null;
    bottleneckStages: Array<{
      stageCode: string;
      stageName: string;
      pendingCount: number;
    }>;
    deliveryCompletedCount: number;
    deliveryFailedCount: number;
  };
  reviewsAndFeedback: {
    reviewDataState: 'AVAILABLE' | 'DATA_UNAVAILABLE';
    totalReviews: number;
    averageRating: number | null;
    complaintBreakdown: Array<{ category: string; count: number }>;
  };
  inventoryReadiness: {
    activeItemsCount: number;
    lowStockItemsCount: number;
    lowStockNames: string[];
  };
  triggers: MarketingTriggerSignal[];
}

export function maskCustomerLabel(name: string, idx: number): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return `Pelanggan #${idx + 1}`;
  const first = trimmed.split(/\s+/)[0] || trimmed;
  return `${first.slice(0, 2)}*** (#${idx + 1})`;
}

export function collectInternalMarketingData(
  snapshot: ServerStateSnapshot,
  settings: MarketingAgentSettings,
  options?: { periodFilter?: FinancialPeriodFilter; customStartMillis?: number; customEndMillis?: number; now?: number }
): InternalMarketingSnapshot {
  const now = options?.now ?? Date.now();
  const filter: FinancialPeriodFilter = options?.periodFilter ?? 'THIS_MONTH';

  const analytics = computeFullAnalytics({
    orders: snapshot.orders,
    shoes: snapshot.shoes,
    earnings: snapshot.earnings,
    operatingExpenses: snapshot.operatingExpenses,
    otherEntries: snapshot.otherFinancialEntries,
    qcInspections: snapshot.qcInspections,
    inventoryItems: snapshot.inventoryItems,
    target: snapshot.ownerTarget,
    filter,
    customStartMillis: options?.customStartMillis,
    customEndMillis: options?.customEndMillis,
  });

  const activeOrders = snapshot.orders.filter((o) => !o.archived);
  const activeShoes = snapshot.shoes.filter((s) => !s.archived);
  const periodOrders = activeOrders.filter(
    (o) => o.createdAt >= analytics.window.startMillis && o.createdAt <= analytics.window.endMillis
  );
  const periodShoes = activeShoes.filter(
    (s) => s.createdAt >= analytics.window.startMillis && s.createdAt <= analytics.window.endMillis
  );

  // Coverage computation across all orders in workshop DB
  const dayBuckets = new Set<string>();
  let earliestOrderMs = activeOrders.length > 0 ? activeOrders[0].createdAt : now;
  let latestOrderMs = activeOrders.length > 0 ? activeOrders[0].createdAt : now;
  for (const o of activeOrders) {
    dayBuckets.add(new Date(o.createdAt).toISOString().slice(0, 10));
    if (o.createdAt < earliestOrderMs) earliestOrderMs = o.createdAt;
    if (o.createdAt > latestOrderMs) latestOrderMs = o.createdAt;
  }
  const distinctOrderDays = dayBuckets.size;
  const spanDays = activeOrders.length > 0 ? Math.max(1, Math.ceil((latestOrderMs - earliestOrderMs) / 86_400_000) + 1) : 0;
  const predictiveReady =
    distinctOrderDays >= settings.minPredictiveDaysCoverage &&
    activeOrders.length >= settings.minPredictiveOrdersCount;

  const daysRatio = Math.min(1, distinctOrderDays / Math.max(1, settings.minPredictiveDaysCoverage));
  const ordersRatio = Math.min(1, activeOrders.length / Math.max(1, settings.minPredictiveOrdersCount));
  const feedbackBonus = snapshot.customerFeedback.length > 0 ? 15 : 0;
  const coverageScorePct = Math.round(daysRatio * 45 + ordersRatio * 40 + feedbackBonus);

  // Revenue, cash, AOV, discounts & channels
  const grossOrderBillRp = periodOrders.reduce((s, o) => s + (o.totalBillRp || 0), 0);
  const cashCollectedRp = periodOrders.reduce((s, o) => s + (o.amountPaidRp || 0), 0);
  const outstandingReceivablesRp = Math.max(0, grossOrderBillRp - cashCollectedRp);
  const totalDiscountRp = periodOrders.reduce((s, o) => s + (o.discountRp || 0), 0);
  const discountSharePct = grossOrderBillRp > 0 ? Number(((totalDiscountRp / grossOrderBillRp) * 100).toFixed(1)) : null;

  const marketingPromoOpexRp = snapshot.operatingExpenses
    .filter(
      (e) =>
        e.status === 'APPROVED' &&
        e.categoryCode === 'MARKETING_PROMO' &&
        e.expenseDateMillis >= analytics.window.startMillis &&
        e.expenseDateMillis <= analytics.window.endMillis
    )
    .reduce((s, e) => s + (e.amountRp || 0), 0);

  const newCustomersCountInPeriod = snapshot.customers.filter(
    (c) => (c.firstTxAt ?? c.createdAt) >= analytics.window.startMillis && (c.firstTxAt ?? c.createdAt) <= analytics.window.endMillis
  ).length;
  const estimatedCacRp =
    marketingPromoOpexRp > 0 && newCustomersCountInPeriod > 0
      ? Math.round(marketingPromoOpexRp / newCustomersCountInPeriod)
      : null;

  const averageOrderValueRp = periodOrders.length > 0 ? Math.round(grossOrderBillRp / periodOrders.length) : 0;
  const avgPairsPerOrder =
    periodOrders.length > 0 ? Number((periodShoes.length / periodOrders.length).toFixed(2)) : 0;

  const sourceBuckets = new Map<OrderSource, { ordersCount: number; totalBillRp: number }>();
  for (const o of periodOrders) {
    const src = o.orderSource || 'POS_COUNTER';
    const cur = sourceBuckets.get(src) ?? { ordersCount: 0, totalBillRp: 0 };
    cur.ordersCount += 1;
    cur.totalBillRp += o.totalBillRp || 0;
    sourceBuckets.set(src, cur);
  }
  const byOrderSource = Array.from(sourceBuckets.entries())
    .map(([source, v]) => ({
      source,
      ordersCount: v.ordersCount,
      totalBillRp: v.totalBillRp,
      sharePct: periodOrders.length > 0 ? Number(((v.ordersCount / periodOrders.length) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.totalBillRp - a.totalBillRp);

  // Services performance & rework correlation
  const reworkByShoeId = new Map<string, number>();
  for (const r of snapshot.reworkRecords) {
    reworkByShoeId.set(r.shoeId, (reworkByShoeId.get(r.shoeId) ?? 0) + 1);
  }

  const svcMap = new Map<
    string,
    {
      catalogCode: string;
      serviceName: string;
      serviceCode: string;
      pairsCount: number;
      revenueRp: number;
      directCostRp: number;
      reworkCount: number;
    }
  >();
  for (const shoe of periodShoes) {
    const key = shoe.serviceCatalogCode || shoe.serviceCode;
    const cur = svcMap.get(key) ?? {
      catalogCode: key,
      serviceName: shoe.serviceName,
      serviceCode: shoe.serviceCode,
      pairsCount: 0,
      revenueRp: 0,
      directCostRp: 0,
      reworkCount: 0,
    };
    cur.pairsCount += 1;
    cur.revenueRp += shoe.posPriceRp || 0;
    cur.directCostRp += (shoe.directMaterialCostRp || 0) + (shoe.otherDirectCostRp || 0);
    cur.reworkCount += reworkByShoeId.get(shoe.id) ?? 0;
    svcMap.set(key, cur);
  }
  const totalSvcRev = Array.from(svcMap.values()).reduce((s, x) => s + x.revenueRp, 0);
  const servicesPerformance = Array.from(svcMap.values())
    .map((s) => {
      const contributionProfitRp = s.revenueRp - s.directCostRp;
      return {
        ...s,
        contributionProfitRp,
        marginPct: s.revenueRp > 0 ? Number(((contributionProfitRp / s.revenueRp) * 100).toFixed(1)) : null,
        revenueSharePct: totalSvcRev > 0 ? Number(((s.revenueRp / totalSvcRev) * 100).toFixed(1)) : 0,
        reworkRatePct: s.pairsCount > 0 ? Number(((s.reworkCount / s.pairsCount) * 100).toFixed(1)) : 0,
      };
    })
    .sort((a, b) => b.revenueRp - a.revenueRp);

  // Customer segments & retention (PII masked)
  const totalCustomers = snapshot.customers.length;
  const segMap = new Map<string, { customersCount: number; totalOrders: number; totalSpentRp: number }>();
  let repeatPlusCount = 0;
  let churnRiskOver45dCount = 0;
  const cutoff45d = now - 45 * 86_400_000;

  for (const c of snapshot.customers) {
    const seg = c.segment || 'NEW';
    const cur = segMap.get(seg) ?? { customersCount: 0, totalOrders: 0, totalSpentRp: 0 };
    cur.customersCount += 1;
    cur.totalOrders += c.totalOrders || 0;
    cur.totalSpentRp += c.totalSpentRp || 0;
    segMap.set(seg, cur);
    if ((c.totalOrders || 0) >= 2 || seg === 'REPEAT' || seg === 'VIP') {
      repeatPlusCount += 1;
    }
    const lastActive = c.lastTxAt ?? c.updatedAt ?? c.createdAt;
    if (lastActive < cutoff45d) {
      churnRiskOver45dCount += 1;
    }
  }

  const bySegment = Array.from(segMap.entries()).map(([segment, v]) => ({
    segment,
    ...v,
    shareOfCustomersPct: totalCustomers > 0 ? Number(((v.customersCount / totalCustomers) * 100).toFixed(1)) : 0,
  }));
  const repeatRatePct = totalCustomers > 0 ? Number(((repeatPlusCount / totalCustomers) * 100).toFixed(1)) : null;

  const loyaltySummary = computeLoyaltySummary({
    config: snapshot.loyaltyConfig,
    memberships: snapshot.customerMemberships,
    transactions: snapshot.loyaltyTransactions,
    window: analytics.window,
  });
  const clvSummary = computeCustomerLifetimeValues({
    customers: snapshot.customers,
    orders: snapshot.orders,
    shoes: snapshot.shoes,
  });
  const referralSummary = computeReferralSummary(snapshot.referralRecords);

  // Operations & capacity guardrails
  const capacity = computeCapacityPlanning({
    technicians: snapshot.technicians,
    assignments: snapshot.assignments,
    shoes: snapshot.shoes,
    templates: snapshot.templates,
    capacityConfig: snapshot.capacityConfig,
  });
  const delivery = computeDeliveryPerformance({
    deliveries: snapshot.deliveryJobs,
    window: analytics.window,
  });
  const overdueOrdersCount = activeOrders.filter((o) => o.status !== 'COMPLETED' && o.deadlineMillis < now).length;

  const stageQueueCounts = new Map<string, { stageCode: string; stageName: string; pendingCount: number }>();
  for (const a of snapshot.assignments) {
    if (a.archived) continue;
    if (a.status === 'READY' || a.status === 'WAITING' || a.status === 'REWORK' || a.status === 'IN_PROGRESS') {
      const cur = stageQueueCounts.get(a.stageCode) ?? {
        stageCode: a.stageCode,
        stageName: a.stageName,
        pendingCount: 0,
      };
      cur.pendingCount += 1;
      stageQueueCounts.set(a.stageCode, cur);
    }
  }
  const bottleneckStages = Array.from(stageQueueCounts.values())
    .sort((a, b) => b.pendingCount - a.pendingCount)
    .slice(0, 5);

  const periodQc = snapshot.qcInspections.filter(
    (q) => q.createdAt >= analytics.window.startMillis && q.createdAt <= analytics.window.endMillis
  );
  const qcApproved = periodQc.filter((q) => q.result === 'APPROVED').length;
  const qcPassRatePct = periodQc.length > 0 ? Number(((qcApproved / periodQc.length) * 100).toFixed(1)) : null;

  const totalReworkCount = snapshot.reworkRecords.length;
  const reworkRatePct = activeShoes.length > 0 ? Number(((totalReworkCount / activeShoes.length) * 100).toFixed(1)) : 0;

  // Feedback & reviews
  const feedbackSummary = computeFeedbackSummary(snapshot.customerFeedback);
  const complaintBreakdown = feedbackSummary.complaintBreakdown;
  const escalatedCount = snapshot.customerFeedback.filter((f) => f.status === 'ESCALATED').length;

  // Inventory
  const activeInv = snapshot.inventoryItems.filter((i) => i.active);
  const lowStock = activeInv.filter((i) => i.currentStock <= i.reorderLevel);

  // Trigger signals grounded strictly in real observed thresholds
  const triggers: MarketingTriggerSignal[] = [];

  if (capacity.utilizationPct < 45 && activeOrders.length >= 0) {
    triggers.push({
      id: 'trg_idle_capacity',
      triggerType: 'IDLE_CAPACITY',
      severity: 'INFO',
      title: 'Kapasitas Produksi Workshop Longgar',
      observation: `Utilisasi tim produksi saat ini ${capacity.utilizationPct}% (${capacity.wipTotalStages} tahap WIP dari ${capacity.activeTechsCount} teknisi aktif).`,
      suggestedAction: 'Aman menjalankan promo pengisi antrean (Deep Clean / bundling 2 pasang) atau reaktivasi pelanggan lama.',
    });
  }

  if (capacity.utilizationPct > 85 || overdueOrdersCount >= 3) {
    triggers.push({
      id: 'trg_capacity_overload',
      triggerType: 'CAPACITY_OVERLOAD',
      severity: 'CRITICAL',
      title: 'Kapasitas Padat / Risiko Keterlambatan SLA',
      observation: `Utilisasi mencapai ${capacity.utilizationPct}% dengan ${overdueOrdersCount} order melewati deadline.`,
      suggestedAction: 'Tahan promo diskon/express baru sementara sampai bottleneck produksi terurai agar tidak menurunkan rating.',
    });
  }

  if (reworkRatePct >= 8 || escalatedCount > 0) {
    triggers.push({
      id: 'trg_quality_guard',
      triggerType: 'HIGH_REWORK_OR_COMPLAINT',
      severity: 'WARNING',
      title: 'Sinyal Kualitas & Keluhan Pelanggan',
      observation: `Tingkat rework ${reworkRatePct}% dan terdapat ${escalatedCount} keluhan tereskalasi.`,
      suggestedAction: 'Prioritaskan perbaikan SOP layanan bermasalah dan follow-up pemulihan kepercayaan sebelum kampanye akuisisi besar.',
    });
  }

  if (totalCustomers >= 5 && repeatRatePct !== null && repeatRatePct < 25) {
    triggers.push({
      id: 'trg_low_repeat',
      triggerType: 'LOW_REPEAT_RATE',
      severity: 'WARNING',
      title: 'Repeat Order Masih Rendah',
      observation: `Hanya ${repeatRatePct}% dari ${totalCustomers} pelanggan yang kembali melakukan order ulang.`,
      suggestedAction: 'Rancang pesan follow-up WhatsApp pasca-selesai H+14 & aktifkan skema poin loyalty / referral.',
    });
  }

  if (churnRiskOver45dCount >= 3) {
    triggers.push({
      id: 'trg_churn_pool',
      triggerType: 'CHURN_RISK_POOL',
      severity: 'INFO',
      title: 'Pelanggan Lama Belum Kembali (>45 Hari)',
      observation: `${churnRiskOver45dCount} pelanggan tercatat belum melakukan transaksi lagi selama lebih dari 45 hari.`,
      suggestedAction: 'Siapkan draft pesan reaktivasi personal bertahap untuk grup pelanggan pasif dengan persetujuan Owner.',
    });
  }

  if (discountSharePct !== null && discountSharePct > 12) {
    triggers.push({
      id: 'trg_discount_dep',
      triggerType: 'HIGH_DISCOUNT_DEPENDENCY',
      severity: 'WARNING',
      title: 'Rasio Diskon Tinggi Terhadap Omzet',
      observation: `Potongan diskon mencapai ${discountSharePct}% dari total tagihan periode ini (Rp${totalDiscountRp.toLocaleString('id-ID')}).`,
      suggestedAction: 'Ganti diskon harga langsung menjadi value-added bundle (mis. gratis perlindungan/deodorizer) untuk menjaga margin.',
    });
  }

  if (lowStock.length > 0) {
    triggers.push({
      id: 'trg_low_stock',
      triggerType: 'LOW_STOCK_PROMO_RISK',
      severity: 'WARNING',
      title: 'Stok Bahan Kimia/Pendukung Mendekati Reorder',
      observation: `${lowStock.length} bahan berada di bawah ambang reorder (${lowStock.slice(0, 3).map((i) => i.name).join(', ')}).`,
      suggestedAction: 'Pastikan restock aman sebelum mempromosikan layanan terkait secara masif.',
    });
  }

  if (marketingPromoOpexRp === 0 && periodOrders.length > 0) {
    triggers.push({
      id: 'trg_zero_mkt_opex',
      triggerType: 'ZERO_MARKETING_SPEND_TRACKED',
      severity: 'INFO',
      title: 'Biaya Pemasaran Periode Ini Belum Tercatat (Rp0)',
      observation: 'Pos OPEX MARKETING_PROMO bernilai Rp0 pada periode berjalan sehingga CAC belum bisa dihitung.',
      suggestedAction: 'Catat pengeluaran iklan/promo (bila ada) di OPEX Keuangan agar ROI kampanye terukur akurat.',
    });
  }

  return {
    generatedAt: now,
    periodLabel: analytics.window.label,
    piiMaskingApplied: settings.piiMaskingEnabled,
    dataCoverage: {
      distinctOrderDays,
      spanDays,
      totalOrdersAllTime: activeOrders.length,
      totalShoesAllTime: activeShoes.length,
      periodOrdersCount: periodOrders.length,
      periodShoesCount: periodShoes.length,
      predictiveMinDaysRequired: settings.minPredictiveDaysCoverage,
      predictiveMinOrdersRequired: settings.minPredictiveOrdersCount,
      predictiveReady,
      coverageScorePct,
    },
    transactionsAndRevenue: {
      grossOrderBillRp,
      recognizedRevenueRp: analytics.current.recognizedRevenueRp,
      cashCollectedRp,
      outstandingReceivablesRp,
      directCostsRp: analytics.current.totalDirectCostsRp,
      contributionProfitRp: analytics.current.contributionProfitRp,
      contributionMarginPct: analytics.current.contributionMarginPct,
      operatingProfitRp: analytics.current.operatingProfitRp,
      netProfitRp: analytics.current.netProfitRp,
      marketingPromoOpexRp,
      estimatedCacRp,
      newCustomersCountInPeriod,
      averageOrderValueRp,
      avgPairsPerOrder,
      totalDiscountRp,
      discountSharePct,
      byOrderSource,
    },
    servicesPerformance,
    customerSegments: {
      totalCustomers,
      maskedSampleLabel: settings.piiMaskingEnabled
        ? `${totalCustomers} profil pelanggan (PII disamarkan otomatis)`
        : `${totalCustomers} profil pelanggan`,
      bySegment,
      repeatRatePct,
      churnRiskOver45dCount,
      loyaltyEnabled: Boolean(snapshot.loyaltyConfig.enabled),
      loyaltyMembersCount: loyaltySummary.totalMembers,
      avgHistoricalClvRp: clvSummary.avgHistoricalClvRp,
      referralsTotal: referralSummary.totalCodes,
      referralsRewarded: referralSummary.rewardedCount,
    },
    capacityAndOperations: {
      activeTechniciansCount: capacity.activeTechsCount,
      wipTotalStages: capacity.wipTotalStages,
      utilizationPct: capacity.utilizationPct,
      overdueOrdersCount,
      totalReworkCount,
      reworkRatePct,
      qcPassRatePct,
      bottleneckStages,
      deliveryCompletedCount: delivery.deliveredCount,
      deliveryFailedCount: delivery.failedCount,
    },
    reviewsAndFeedback: {
      reviewDataState: feedbackSummary.totalCount > 0 ? 'AVAILABLE' : 'DATA_UNAVAILABLE',
      totalReviews: feedbackSummary.totalCount,
      averageRating: feedbackSummary.totalCount > 0 ? feedbackSummary.averageRating : null,
      complaintBreakdown,
    },
    inventoryReadiness: {
      activeItemsCount: activeInv.length,
      lowStockItemsCount: lowStock.length,
      lowStockNames: lowStock.map((i) => `${i.name} (${i.currentStock} ${i.unit})`).slice(0, 6),
    },
    triggers,
  };
}
