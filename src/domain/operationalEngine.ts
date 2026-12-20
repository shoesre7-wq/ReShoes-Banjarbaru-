import {
  REWORK_DEFECT_LABELS,
  SERVICE_CODE_LABELS,
} from '../types/models.ts';
import type {
  HoldRequest,
  MasterServiceItem,
  OperationalReportPeriod,
  Order,
  PairInventoryUsage,
  PaymentTransaction,
  QcInspection,
  ReworkDefectCategory,
  ReworkRecord,
  ServiceCode,
  Shoe,
  SystemSettings,
  Technician,
  TechnicianEarning,
  WorkAssignment,
} from '../types/models.ts';
import {
  formatDateTime,
  formatLiveCountdown,
  formatRupiah,
} from '../utils/formatters.ts';
import { type PeriodWindow, resolvePeriodWindow, safePercent } from './financialEngine.ts';

export interface TechnicianProductivityRow {
  technicianId: string;
  technicianName: string;
  levelLabel: string;
  completedStages: number;
  avgMinutesPerStage: number | null;
  totalMinutesWorked: number;
  utilizationPct: number | null;
  qcApprovedCount: number;
  qcRejectedCount: number;
  qcPassRatePct: number | null;
  onTimePairsCount: number;
  slaRatePct: number | null;
  earningsRp: number;
}

export interface ServicePerformanceMetricRow {
  serviceName: string;
  serviceCode: ServiceCode;
  pairsCount: number;
  completedPairs: number;
  slaOnTimePct: number | null;
  revenueRp: number;
  materialCostRp: number;
  laborCostRp: number;
  grossProfitRp: number;
  grossMarginPct: number | null;
}

export interface WaitingStageBucket {
  stageKey: string;
  stageCode: string;
  stageName: string;
  serviceCode: ServiceCode;
  serviceLabel: string;
  readyCount: number;
  waitingCount: number;
  inProgressCount: number;
  pendingQcCount: number;
  reworkCount: number;
  holdCount: number;
  transitionCount: number;
  avgWaitHours: number | null;
  oldestWaitHours: number | null;
}

export interface DefectBreakdownRow {
  category: ReworkDefectCategory;
  label: string;
  count: number;
  sharePct: number | null;
  extraMaterialRp: number;
  extraLaborRp: number;
}

export interface OperationalIntelligenceBundle {
  window: PeriodWindow;
  slaIncludeHoldTime: boolean;
  productivity: {
    pairsReceived: number;
    pairsCompleted: number;
    completedStages: number;
    avgProcessingMinutes: number | null;
    avgTeamUtilizationPct: number | null;
    byTechnician: TechnicianProductivityRow[];
    byStage: Array<{ stageName: string; count: number; avgMinutes: number | null }>;
  };
  sla: {
    onTimePct: number | null;
    onTimeCount: number;
    overdueCompletedCount: number;
    activeOverdueCount: number;
    activeWarningCount: number;
    activeCriticalCount: number;
    activeOnHoldCount: number;
    avgLeadTimeHours: number | null;
    byService: Array<{ serviceName: string; total: number; onTimePct: number | null }>;
    byTechnician: Array<{ technicianName: string; total: number; onTimePct: number | null }>;
  };
  quality: {
    totalInspections: number;
    approvedCount: number;
    reworkCount: number;
    reworkRatePct: number | null;
    qcFailRatePct: number | null;
    firstPassYieldPct: number | null;
    repeatRepairPairsCount: number;
    extraMaterialCostRp: number;
    extraLaborCostRp: number;
    defectBreakdown: DefectBreakdownRow[];
  };
  queue: {
    totalWipShoes: number;
    totalReadyStages: number;
    totalWaitingStages: number;
    totalPendingQc: number;
    totalHoldShoes: number;
    transitionFlagCount: number;
    avgWaitTimeHours: number | null;
    bottleneckStage: WaitingStageBucket | null;
    waitingBuckets: WaitingStageBucket[];
  };
  financialOps: {
    revenuePerPairRp: number | null;
    costPerPairRp: number | null;
    laborRatioPct: number | null;
    materialRatioPct: number | null;
    byService: ServicePerformanceMetricRow[];
  };
  narrative: {
    descriptive: string;
    diagnostic: string;
    predictive: string;
    prescriptive: string[];
  };
}

export interface OperationalPeriodReport {
  periodType: OperationalReportPeriod;
  periodLabel: string;
  generatedAt: number;
  summary: {
    ordersCount: number;
    retailOrdersCount: number;
    partnerOrdersCount: number;
    pairsReceivedCount: number;
    pairsCompletedCount: number;
    pairsInProgressCount: number;
    pairsOnHoldCount: number;
    overduePairsCount: number;
    cashReceivedRp: number;
    recognizedRevenueRp: number;
    hppMaterialRp: number;
    hppLaborRp: number;
    grossProfitRp: number;
    reworkCount: number;
    slaOnTimePct: number | null;
  };
  waitingBuckets: WaitingStageBucket[];
  technicianRows: TechnicianProductivityRow[];
  serviceRows: ServicePerformanceMetricRow[];
  overdueShoes: Array<{
    shoeCode: string;
    queueCode: string;
    customerName: string;
    serviceName: string;
    deadlineLabel: string;
    countdownLabel: string;
  }>;
  holdShoes: Array<{
    shoeCode: string;
    queueCode: string;
    customerName: string;
    reason: string;
  }>;
  narrative: OperationalIntelligenceBundle['narrative'];
}

function computeHoldDurationMillisForShoe(
  shoeId: string,
  holdRequests: HoldRequest[],
  nowMillis: number
): number {
  let total = 0;
  holdRequests.forEach((hr) => {
    if (hr.shoeId !== shoeId) return;
    if (hr.status === 'APPROVED' || hr.status === 'RELEASED') {
      const start = hr.reviewedAt ?? hr.createdAt;
      const end = hr.releasedAt ?? nowMillis;
      if (end > start) {
        total += end - start;
      }
    }
  });
  return total;
}

export function computeOperationalIntelligence(params: {
  orders: Order[];
  shoes: Shoe[];
  assignments: WorkAssignment[];
  technicians: Technician[];
  qcInspections: QcInspection[];
  earnings: TechnicianEarning[];
  holdRequests: HoldRequest[];
  reworkRecords: ReworkRecord[];
  pairInventoryUsage: PairInventoryUsage[];
  catalogItems?: MasterServiceItem[];
  settings: SystemSettings;
  window: PeriodWindow;
  nowMillis?: number;
}): OperationalIntelligenceBundle {
  const nowMillis = params.nowMillis ?? Date.now();
  const slaIncludeHoldTime = params.settings.slaIncludeHoldTime ?? false;
  const warningHours = params.settings.deadlineWarningHours ?? 120;
  const nearHours = params.settings.deadlineNearHours ?? 72;
  const criticalHours = params.settings.deadlineCriticalHours ?? 24;
  const { startMillis, endMillis } = params.window;

  const shoesInPeriod = params.shoes.filter(
    (s) => s.createdAt >= startMillis && s.createdAt <= endMillis
  );
  const completedShoesInPeriod = params.shoes.filter(
    (s) =>
      s.recognizedRevenueAtMillis != null &&
      s.recognizedRevenueAtMillis >= startMillis &&
      s.recognizedRevenueAtMillis <= endMillis
  );
  const assignmentsInPeriod = params.assignments.filter(
    (a) => a.approvedAtMillis != null && a.approvedAtMillis >= startMillis && a.approvedAtMillis <= endMillis
  );

  // Average stage minutes
  const stageDurations: number[] = [];
  const stageMap = new Map<string, { stageName: string; count: number; minsSum: number; minsCount: number }>();
  assignmentsInPeriod.forEach((a) => {
    const startRef = a.startedAtMillis ?? a.claimedAtMillis;
    const endRef = a.completedAtMillis ?? a.approvedAtMillis;
    const mins = startRef && endRef && endRef > startRef ? Math.round((endRef - startRef) / 60_000) : null;
    if (mins !== null) stageDurations.push(mins);
    const cur = stageMap.get(a.stageName) ?? { stageName: a.stageName, count: 0, minsSum: 0, minsCount: 0 };
    cur.count += 1;
    if (mins !== null) {
      cur.minsSum += mins;
      cur.minsCount += 1;
    }
    stageMap.set(a.stageName, cur);
  });

  const avgProcessingMinutes =
    stageDurations.length > 0
      ? Math.round(stageDurations.reduce((a, b) => a + b, 0) / stageDurations.length)
      : null;

  // SLA evaluation for completed shoes (honoring slaIncludeHoldTime)
  const evaluateOnTime = (s: Shoe): boolean => {
    const doneAt = s.recognizedRevenueAtMillis ?? s.updatedAt;
    const holdOffset = slaIncludeHoldTime ? 0 : computeHoldDurationMillisForShoe(s.id, params.holdRequests, nowMillis);
    const effectiveDoneAt = doneAt - holdOffset;
    return effectiveDoneAt <= s.deadlineMillis;
  };

  let onTimeCount = 0;
  let overdueCompletedCount = 0;
  let leadTimeHoursSum = 0;
  completedShoesInPeriod.forEach((s) => {
    if (evaluateOnTime(s)) onTimeCount += 1;
    else overdueCompletedCount += 1;
    const doneAt = s.recognizedRevenueAtMillis ?? s.updatedAt;
    const holdOffset = slaIncludeHoldTime ? 0 : computeHoldDurationMillisForShoe(s.id, params.holdRequests, nowMillis);
    leadTimeHoursSum += Math.max(0, (doneAt - s.createdAt - holdOffset) / 3_600_000);
  });

  const onTimePct = safePercent(onTimeCount, completedShoesInPeriod.length);
  const avgLeadTimeHours =
    completedShoesInPeriod.length > 0
      ? Number((leadTimeHoursSum / completedShoesInPeriod.length).toFixed(1))
      : null;

  // Active shoes urgency snapshot
  const activeShoes = params.shoes.filter((s) => !s.archived && s.status !== 'COMPLETED');
  let activeOverdueCount = 0;
  let activeWarningCount = 0;
  let activeCriticalCount = 0;
  let activeOnHoldCount = 0;
  activeShoes.forEach((s) => {
    const info = formatLiveCountdown(
      s.deadlineMillis,
      nowMillis,
      s.queueStatus,
      warningHours,
      criticalHours,
      false,
      slaIncludeHoldTime,
      nearHours
    );
    if (info.urgency === 'OVERDUE') activeOverdueCount += 1;
    else if (info.urgency === 'CRITICAL') activeCriticalCount += 1;
    else if (info.urgency === 'NEAR_DEADLINE' || info.urgency === 'WARNING') activeWarningCount += 1;
    else if (info.urgency === 'ON_HOLD') activeOnHoldCount += 1;
  });

  // Technician productivity
  const periodQc = params.qcInspections.filter((q) => q.createdAt >= startMillis && q.createdAt <= endMillis);
  const periodEarnings = params.earnings.filter(
    (e) => e.earnedAtMillis >= startMillis && e.earnedAtMillis <= endMillis
  );
  const periodDays = Math.max(1, Math.round((endMillis - startMillis) / 86_400_000));
  const capacityMinutesPerTech = periodDays * 8 * 60;

  const byTechnician: TechnicianProductivityRow[] = params.technicians.map((tech) => {
    const techStages = assignmentsInPeriod.filter((a) => a.technicianId === tech.id);
    const durations = techStages
      .map((a) => {
        const s = a.startedAtMillis ?? a.claimedAtMillis;
        const e = a.completedAtMillis ?? a.approvedAtMillis;
        return s && e && e > s ? Math.round((e - s) / 60_000) : a.estimatedMinutes;
      })
      .filter((m) => m > 0);
    const totalMinutesWorked = durations.reduce((a, b) => a + b, 0);
    const techQcs = periodQc.filter((q) => q.technicianId === tech.id);
    const qcApprovedCount = techQcs.filter((q) => q.result === 'APPROVED').length;
    const qcRejectedCount = techQcs.filter((q) => q.result === 'REJECTED').length;
    const techShoeIds = new Set(techStages.map((a) => a.shoeId));
    const techCompletedShoes = completedShoesInPeriod.filter((s) => techShoeIds.has(s.id));
    const techOnTime = techCompletedShoes.filter(evaluateOnTime).length;
    const earningsRp = periodEarnings
      .filter((e) => e.technicianId === tech.id)
      .reduce((sum, e) => sum + e.amountRp, 0);

    return {
      technicianId: tech.id,
      technicianName: tech.name,
      levelLabel: tech.level ?? 'INTERMEDIATE',
      completedStages: techStages.length,
      avgMinutesPerStage: durations.length > 0 ? Math.round(totalMinutesWorked / durations.length) : null,
      totalMinutesWorked,
      utilizationPct: Math.min(100, Number(((totalMinutesWorked / capacityMinutesPerTech) * 100).toFixed(1))),
      qcApprovedCount,
      qcRejectedCount,
      qcPassRatePct: safePercent(qcApprovedCount, techQcs.length),
      onTimePairsCount: techOnTime,
      slaRatePct: safePercent(techOnTime, techCompletedShoes.length),
      earningsRp,
    };
  });

  const activeUtil = byTechnician.filter((t) => t.completedStages > 0);
  const avgTeamUtilizationPct =
    activeUtil.length > 0
      ? Number((activeUtil.reduce((a, b) => a + (b.utilizationPct ?? 0), 0) / activeUtil.length).toFixed(1))
      : null;

  // SLA by Service
  const slaServiceMap = new Map<string, { total: number; onTime: number }>();
  completedShoesInPeriod.forEach((s) => {
    const cur = slaServiceMap.get(s.serviceName) ?? { total: 0, onTime: 0 };
    cur.total += 1;
    if (evaluateOnTime(s)) cur.onTime += 1;
    slaServiceMap.set(s.serviceName, cur);
  });

  // Quality & Rework
  const approvedQc = periodQc.filter((q) => q.result === 'APPROVED').length;
  const rejectedQc = periodQc.filter((q) => q.result === 'REJECTED').length;
  const periodReworks = params.reworkRecords.filter(
    (r) => r.reworkDateMillis >= startMillis && r.reworkDateMillis <= endMillis
  );
  const reworkShoeIds = new Set(periodReworks.map((r) => r.shoeId));
  periodQc.filter((q) => q.result === 'REJECTED').forEach((q) => reworkShoeIds.add(q.shoeId));

  const firstPassPairs = completedShoesInPeriod.filter((s) => !reworkShoeIds.has(s.id)).length;
  const firstPassYieldPct = safePercent(firstPassPairs, completedShoesInPeriod.length);
  const repeatRepairMap = new Map<string, number>();
  periodReworks.forEach((r) => repeatRepairMap.set(r.shoeId, (repeatRepairMap.get(r.shoeId) ?? 0) + 1));
  const repeatRepairPairsCount = Array.from(repeatRepairMap.values()).filter((c) => c >= 2).length;

  const defectBreakdown: DefectBreakdownRow[] = (Object.keys(REWORK_DEFECT_LABELS) as ReworkDefectCategory[]).map(
    (cat) => {
      const items = periodReworks.filter((r) => r.defectCategory === cat);
      return {
        category: cat,
        label: REWORK_DEFECT_LABELS[cat],
        count: items.length,
        sharePct: safePercent(items.length, periodReworks.length),
        extraMaterialRp: items.reduce((a, r) => a + r.additionalMaterialCostRp, 0),
        extraLaborRp: items.reduce((a, r) => a + r.additionalLaborCostRp, 0),
      };
    }
  );

  // Queue & Waiting List Buckets (Active non-archived snapshot)
  const activeAssignments = params.assignments.filter((a) => !a.archived && a.status !== 'APPROVED' && a.status !== 'LOCKED');
  const shoeById = new Map(params.shoes.map((s) => [s.id, s]));
  const bucketMap = new Map<string, WaitingStageBucket & { waitSum: number; waitCount: number }>();

  activeAssignments.forEach((a) => {
    const shoe = shoeById.get(a.shoeId);
    const key = a.stageQueueKey || `${a.serviceCode}::${a.stageCode}`;
    const cur = bucketMap.get(key) ?? {
      stageKey: key,
      stageCode: a.stageCode,
      stageName: a.stageName,
      serviceCode: a.serviceCode,
      serviceLabel: SERVICE_CODE_LABELS[a.serviceCode] ?? a.serviceCode,
      readyCount: 0,
      waitingCount: 0,
      inProgressCount: 0,
      pendingQcCount: 0,
      reworkCount: 0,
      holdCount: 0,
      transitionCount: 0,
      avgWaitHours: null,
      oldestWaitHours: null,
      waitSum: 0,
      waitCount: 0,
    };

    if (shoe?.queueStatus === 'HOLD' || shoe?.queueStatus === 'BLOCKED') {
      cur.holdCount += 1;
    } else if (a.status === 'READY') {
      cur.readyCount += 1;
      const waitHrs = Math.max(0, (nowMillis - (shoe?.lastStageTransitionAtMillis ?? a.createdAt)) / 3_600_000);
      cur.waitSum += waitHrs;
      cur.waitCount += 1;
      cur.oldestWaitHours = cur.oldestWaitHours === null ? waitHrs : Math.max(cur.oldestWaitHours, waitHrs);
    } else if (a.status === 'WAITING') {
      cur.waitingCount += 1;
    } else if (a.status === 'CLAIMED' || a.status === 'IN_PROGRESS') {
      cur.inProgressCount += 1;
    } else if (a.status === 'PENDING_QC') {
      cur.pendingQcCount += 1;
    } else if (a.status === 'REWORK') {
      cur.reworkCount += 1;
    }

    if (shoe?.stageTransitionFlag && a.status === 'READY') {
      cur.transitionCount += 1;
    }

    bucketMap.set(key, cur);
  });

  const waitingBuckets: WaitingStageBucket[] = Array.from(bucketMap.values())
    .map((b) => ({
      stageKey: b.stageKey,
      stageCode: b.stageCode,
      stageName: b.stageName,
      serviceCode: b.serviceCode,
      serviceLabel: b.serviceLabel,
      readyCount: b.readyCount,
      waitingCount: b.waitingCount,
      inProgressCount: b.inProgressCount,
      pendingQcCount: b.pendingQcCount,
      reworkCount: b.reworkCount,
      holdCount: b.holdCount,
      transitionCount: b.transitionCount,
      avgWaitHours: b.waitCount > 0 ? Number((b.waitSum / b.waitCount).toFixed(1)) : null,
      oldestWaitHours: b.oldestWaitHours !== null ? Number(b.oldestWaitHours.toFixed(1)) : null,
    }))
    .sort((a, b) => b.readyCount + b.pendingQcCount - (a.readyCount + a.pendingQcCount));

  const bottleneckStage =
    [...waitingBuckets].sort(
      (a, b) =>
        b.readyCount * 2 + b.pendingQcCount + b.reworkCount - (a.readyCount * 2 + a.pendingQcCount + a.reworkCount)
    )[0] ?? null;

  const readyWaitValues = waitingBuckets.map((b) => b.avgWaitHours).filter((v): v is number => v !== null);
  const avgWaitTimeHours =
    readyWaitValues.length > 0
      ? Number((readyWaitValues.reduce((a, b) => a + b, 0) / readyWaitValues.length).toFixed(1))
      : null;

  // Financial Ops
  const recognizedRev = completedShoesInPeriod.reduce((a, s) => a + Math.max(0, s.posPriceRp), 0);
  const totalMat = completedShoesInPeriod.reduce((a, s) => a + Math.max(0, s.directMaterialCostRp), 0);
  const totalLab = periodEarnings.reduce((a, e) => a + Math.max(0, e.amountRp), 0);

  const svcPerfMap = new Map<string, ServicePerformanceMetricRow>();
  shoesInPeriod.forEach((s) => {
    const cur = svcPerfMap.get(s.serviceName) ?? {
      serviceName: s.serviceName,
      serviceCode: s.serviceCode,
      pairsCount: 0,
      completedPairs: 0,
      slaOnTimePct: null,
      revenueRp: 0,
      materialCostRp: 0,
      laborCostRp: 0,
      grossProfitRp: 0,
      grossMarginPct: null,
    };
    cur.pairsCount += 1;
    svcPerfMap.set(s.serviceName, cur);
  });

  const earningsByShoe = new Map<string, number>();
  periodEarnings.forEach((e) => earningsByShoe.set(e.shoeId, (earningsByShoe.get(e.shoeId) ?? 0) + e.amountRp));

  completedShoesInPeriod.forEach((s) => {
    const cur = svcPerfMap.get(s.serviceName) ?? {
      serviceName: s.serviceName,
      serviceCode: s.serviceCode,
      pairsCount: 0,
      completedPairs: 0,
      slaOnTimePct: null,
      revenueRp: 0,
      materialCostRp: 0,
      laborCostRp: 0,
      grossProfitRp: 0,
      grossMarginPct: null,
    };
    cur.completedPairs += 1;
    cur.revenueRp += s.posPriceRp;
    cur.materialCostRp += s.directMaterialCostRp;
    cur.laborCostRp += earningsByShoe.get(s.id) ?? 0;
    svcPerfMap.set(s.serviceName, cur);
  });

  const byServiceFinancial: ServicePerformanceMetricRow[] = Array.from(svcPerfMap.values()).map((r) => {
    const gp = r.revenueRp - r.materialCostRp - r.laborCostRp;
    const slaInfo = slaServiceMap.get(r.serviceName);
    return {
      ...r,
      slaOnTimePct: slaInfo ? safePercent(slaInfo.onTime, slaInfo.total) : null,
      grossProfitRp: gp,
      grossMarginPct: safePercent(gp, r.revenueRp),
    };
  });

  // 4-Layer Deterministic Narrative
  const descriptive = `Pada ${params.window.label}, workshop menerima ${shoesInPeriod.length} pasang sepatu dan menyelesaikan ${completedShoesInPeriod.length} pasang (${assignmentsInPeriod.length} tahapan disetujui QC). WIP aktif saat ini ${activeShoes.length} pasang (${activeOverdueCount} overdue, ${activeOnHoldCount} hold).`;

  const diagnosticParts: string[] = [];
  if (bottleneckStage && bottleneckStage.readyCount + bottleneckStage.pendingQcCount > 0) {
    diagnosticParts.push(
      `Penumpukan antrean utama ada di tahap "${bottleneckStage.stageName}" (${bottleneckStage.serviceLabel}) dengan ${bottleneckStage.readyCount} siap dikerjakan & ${bottleneckStage.pendingQcCount} menunggu QC.`
    );
  }
  const topDefect = [...defectBreakdown].filter((d) => d.count > 0).sort((a, b) => b.count - a.count)[0];
  if (topDefect) {
    diagnosticParts.push(
      `Penyebab rework terbesar adalah "${topDefect.label}" (${topDefect.count} kasus, biaya ekstra ${formatRupiah(topDefect.extraMaterialRp + topDefect.extraLaborRp)}).`
    );
  }
  if (onTimePct !== null && onTimePct < 85) {
    diagnosticParts.push(
      `Ketepatan SLA baru ${onTimePct.toFixed(1)}% (kebijakan hold: ${slaIncludeHoldTime ? 'dihitung ke SLA' : 'dikecualikan dari SLA'}).`
    );
  }
  const diagnostic =
    diagnosticParts.join(' ') ||
    'Alur pengerjaan dan inspeksi QC berjalan seimbang tanpa bottleneck atau lonjakan rework yang signifikan.';

  const criticalDays = Math.max(1, Math.round(criticalHours / 24));
  const predictive =
    activeCriticalCount + activeOverdueCount > 0
      ? `Terdapat ${activeOverdueCount} pasang overdue dan ${activeCriticalCount} pasang masuk zona kritis (<${criticalDays} hari). Tanpa realokasi teknisi atau percepatan QC, risiko keterlambatan serah terima akan meningkat dalam 1 hari ke depan.`
      : `Dengan kecepatan proses rata-rata ${avgProcessingMinutes ?? 0} menit/tahap dan beban WIP ${activeShoes.length} pasang, kapasitas workshop diproyeksikan mampu menjaga SLA di atas 90%.`;

  const prescriptive: string[] = [];
  if (activeOverdueCount + activeCriticalCount > 0) {
    prescriptive.push(
      `Prioritaskan ${activeOverdueCount + activeCriticalCount} pasang kritis/overdue melalui Production Control Center dan arahkan teknisi luang ke tahap tersebut.`
    );
  }
  if (bottleneckStage && bottleneckStage.pendingQcCount >= 3) {
    prescriptive.push(
      `Percepat batch inspeksi QC pada tahap ${bottleneckStage.stageName} agar tahapan berikutnya segera masuk waiting list.`
    );
  }
  if (topDefect) {
    prescriptive.push(
      `Lakukan briefing SOP khusus untuk menekan defect "${topDefect.label}" serta pantau pemakaian bahan ulang.`
    );
  }
  if (prescriptive.length === 0) {
    prescriptive.push(
      'Pertahankan disiplin antrean FIFO, pencatatan pemakaian bahan per pasang, dan review permintaan Hold secara berkala.'
    );
  }

  return {
    window: params.window,
    slaIncludeHoldTime,
    productivity: {
      pairsReceived: shoesInPeriod.length,
      pairsCompleted: completedShoesInPeriod.length,
      completedStages: assignmentsInPeriod.length,
      avgProcessingMinutes,
      avgTeamUtilizationPct,
      byTechnician,
      byStage: Array.from(stageMap.values()).map((s) => ({
        stageName: s.stageName,
        count: s.count,
        avgMinutes: s.minsCount > 0 ? Math.round(s.minsSum / s.minsCount) : null,
      })),
    },
    sla: {
      onTimePct,
      onTimeCount,
      overdueCompletedCount,
      activeOverdueCount,
      activeWarningCount,
      activeCriticalCount,
      activeOnHoldCount,
      avgLeadTimeHours,
      byService: Array.from(slaServiceMap.entries()).map(([serviceName, val]) => ({
        serviceName,
        total: val.total,
        onTimePct: safePercent(val.onTime, val.total),
      })),
      byTechnician: byTechnician
        .filter((t) => t.slaRatePct !== null)
        .map((t) => ({ technicianName: t.technicianName, total: t.completedStages, onTimePct: t.slaRatePct })),
    },
    quality: {
      totalInspections: periodQc.length,
      approvedCount: approvedQc,
      reworkCount: Math.max(rejectedQc, periodReworks.length),
      reworkRatePct: safePercent(Math.max(rejectedQc, periodReworks.length), Math.max(1, periodQc.length)),
      qcFailRatePct: safePercent(rejectedQc, periodQc.length),
      firstPassYieldPct,
      repeatRepairPairsCount,
      extraMaterialCostRp: periodReworks.reduce((a, r) => a + r.additionalMaterialCostRp, 0),
      extraLaborCostRp: periodReworks.reduce((a, r) => a + r.additionalLaborCostRp, 0),
      defectBreakdown,
    },
    queue: {
      totalWipShoes: activeShoes.length,
      totalReadyStages: waitingBuckets.reduce((a, b) => a + b.readyCount, 0),
      totalWaitingStages: waitingBuckets.reduce((a, b) => a + b.waitingCount, 0),
      totalPendingQc: waitingBuckets.reduce((a, b) => a + b.pendingQcCount, 0),
      totalHoldShoes: activeShoes.filter((s) => s.queueStatus === 'HOLD' || s.queueStatus === 'BLOCKED').length,
      transitionFlagCount: activeShoes.filter((s) => s.stageTransitionFlag).length,
      avgWaitTimeHours,
      bottleneckStage,
      waitingBuckets,
    },
    financialOps: {
      revenuePerPairRp:
        completedShoesInPeriod.length > 0 ? Math.round(recognizedRev / completedShoesInPeriod.length) : null,
      costPerPairRp:
        completedShoesInPeriod.length > 0
          ? Math.round((totalMat + totalLab) / completedShoesInPeriod.length)
          : null,
      laborRatioPct: safePercent(totalLab, recognizedRev),
      materialRatioPct: safePercent(totalMat, recognizedRev),
      byService: byServiceFinancial,
    },
    narrative: {
      descriptive,
      diagnostic,
      predictive,
      prescriptive,
    },
  };
}

export function buildOperationalPeriodReport(params: {
  periodType: OperationalReportPeriod;
  orders: Order[];
  shoes: Shoe[];
  assignments: WorkAssignment[];
  technicians: Technician[];
  qcInspections: QcInspection[];
  earnings: TechnicianEarning[];
  holdRequests: HoldRequest[];
  reworkRecords: ReworkRecord[];
  pairInventoryUsage: PairInventoryUsage[];
  paymentTransactions: PaymentTransaction[];
  settings: SystemSettings;
  nowMillis?: number;
}): OperationalPeriodReport {
  const nowMillis = params.nowMillis ?? Date.now();
  const filter =
    params.periodType === 'DAILY' ? 'TODAY' : params.periodType === 'WEEKLY' ? 'THIS_WEEK' : 'THIS_MONTH';
  const window = resolvePeriodWindow(filter, null, null, nowMillis);
  const intel = computeOperationalIntelligence({ ...params, window, nowMillis });

  const ordersInPeriod = params.orders.filter(
    (o) => o.createdAt >= window.startMillis && o.createdAt <= window.endMillis
  );
  const completedShoes = params.shoes.filter(
    (s) =>
      s.recognizedRevenueAtMillis != null &&
      s.recognizedRevenueAtMillis >= window.startMillis &&
      s.recognizedRevenueAtMillis <= window.endMillis
  );
  const cashReceivedRp = params.paymentTransactions
    .filter((t) => t.paymentDateMillis >= window.startMillis && t.paymentDateMillis <= window.endMillis)
    .reduce((sum, t) => sum + t.amountRp, 0);

  const recognizedRevenueRp = completedShoes.reduce((a, s) => a + Math.max(0, s.posPriceRp), 0);
  const hppMaterialRp = completedShoes.reduce((a, s) => a + Math.max(0, s.directMaterialCostRp), 0);
  const hppLaborRp = params.earnings
    .filter((e) => e.earnedAtMillis >= window.startMillis && e.earnedAtMillis <= window.endMillis)
    .reduce((a, e) => a + Math.max(0, e.amountRp), 0);

  const warningHours = params.settings.deadlineWarningHours ?? 120;
  const nearHours = params.settings.deadlineNearHours ?? 72;
  const criticalHours = params.settings.deadlineCriticalHours ?? 24;
  const activeShoes = params.shoes.filter((s) => !s.archived && s.status !== 'COMPLETED');
  const overdueShoes = activeShoes
    .map((s) => {
      const cd = formatLiveCountdown(
        s.deadlineMillis,
        nowMillis,
        s.queueStatus,
        warningHours,
        criticalHours,
        false,
        params.settings.slaIncludeHoldTime,
        nearHours
      );
      return { shoe: s, cd };
    })
    .filter((x) => x.cd.urgency === 'OVERDUE' || x.cd.urgency === 'CRITICAL' || x.cd.urgency === 'NEAR_DEADLINE')
    .map((x) => ({
      shoeCode: x.shoe.shoeCode,
      queueCode: x.shoe.queueCode || x.shoe.shoeCode,
      customerName: x.shoe.partnerName || x.shoe.customerName,
      serviceName: x.shoe.serviceName,
      deadlineLabel: formatDateTime(x.shoe.deadlineMillis),
      countdownLabel: x.cd.label,
    }));

  const holdShoes = activeShoes
    .filter((s) => s.queueStatus === 'HOLD' || s.queueStatus === 'BLOCKED')
    .map((s) => ({
      shoeCode: s.shoeCode,
      queueCode: s.queueCode || s.shoeCode,
      customerName: s.partnerName || s.customerName,
      reason: s.holdReason || 'Menunggu konfirmasi / material',
    }));

  return {
    periodType: params.periodType,
    periodLabel: window.label,
    generatedAt: nowMillis,
    summary: {
      ordersCount: ordersInPeriod.length,
      retailOrdersCount: ordersInPeriod.filter((o) => (o.entityType ?? 'CUSTOMER') === 'CUSTOMER').length,
      partnerOrdersCount: ordersInPeriod.filter((o) => o.entityType === 'PARTNER').length,
      pairsReceivedCount: intel.productivity.pairsReceived,
      pairsCompletedCount: intel.productivity.pairsCompleted,
      pairsInProgressCount: activeShoes.filter((s) => s.queueStatus !== 'HOLD' && s.queueStatus !== 'BLOCKED').length,
      pairsOnHoldCount: holdShoes.length,
      overduePairsCount: overdueShoes.length,
      cashReceivedRp,
      recognizedRevenueRp,
      hppMaterialRp,
      hppLaborRp,
      grossProfitRp: recognizedRevenueRp - hppMaterialRp - hppLaborRp,
      reworkCount: intel.quality.reworkCount,
      slaOnTimePct: intel.sla.onTimePct,
    },
    waitingBuckets: intel.queue.waitingBuckets,
    technicianRows: intel.productivity.byTechnician,
    serviceRows: intel.financialOps.byService,
    overdueShoes,
    holdShoes,
    narrative: intel.narrative,
  };
}
