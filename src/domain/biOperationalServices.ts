import type {
  CapacityConfig,
  DeliveryJob,
  HoldRequest,
  InventoryItem,
  MaterialConsumptionRecord,
  QcInspection,
  ReworkRecord,
  ServiceMaterialRecipe,
  ServiceTemplate,
  Shoe,
  SopExecutionRecord,
  SopTemplate,
  TechScoreWeights,
  Technician,
  WorkAssignment,
} from '../types/models.ts';
import type { PeriodWindow } from './financialEngine.ts';

// =========================================================================
// 1. TECHNICIAN PERFORMANCE SCORE (Configurable, Fair, Explainable)
// =========================================================================

export interface TechnicianScoreRow {
  technicianId: string;
  technicianName: string;
  active: boolean;
  completedStagesCount: number;
  qcEvaluatedCount: number;
  firstPassQcCount: number;
  techCausedReworkCount: number;
  excludedHoldOrExternalCount: number;
  productivityScore: number;
  qualityScore: number;
  onTimeScore: number;
  reworkControlScore: number;
  weightedTotalScore: number;
  explanationSummary: string;
}

export function computeTechnicianPerformanceScores(params: {
  technicians: Technician[];
  assignments: WorkAssignment[];
  qcInspections: QcInspection[];
  reworkRecords: ReworkRecord[];
  holdRequests: HoldRequest[];
  weights: TechScoreWeights;
  window: PeriodWindow;
}): TechnicianScoreRow[] {
  const { technicians, assignments, qcInspections, reworkRecords, holdRequests, weights, window } = params;

  const wSum =
    Math.max(0, weights.productivityWeight) +
    Math.max(0, weights.qualityWeight) +
    Math.max(0, weights.onTimeWeight) +
    Math.max(0, weights.reworkControlWeight);
  const normProd = wSum > 0 ? weights.productivityWeight / wSum : 0.25;
  const normQual = wSum > 0 ? weights.qualityWeight / wSum : 0.35;
  const normTime = wSum > 0 ? weights.onTimeWeight / wSum : 0.2;
  const normRework = wSum > 0 ? weights.reworkControlWeight / wSum : 0.2;

  const completedInWindow = assignments.filter(
    (a) =>
      a.technicianId &&
      (a.approvedAtMillis ?? a.completedAtMillis ?? 0) >= window.startMillis &&
      (a.approvedAtMillis ?? a.completedAtMillis ?? 0) <= window.endMillis
  );

  // Median completed stages across active technicians with >= 1 task
  const countsPerTech = technicians.map(
    (t) => completedInWindow.filter((a) => a.technicianId === t.id && a.status === 'APPROVED').length
  );
  const nonZeroCounts = countsPerTech.filter((c) => c > 0).sort((a, b) => a - b);
  const benchmarkStages =
    nonZeroCounts.length > 0 ? Math.max(1, nonZeroCounts[Math.floor(nonZeroCounts.length / 2)]) : 1;

  const heldShoeIds = new Set(
    holdRequests
      .filter((h) => h.status === 'APPROVED' || h.status === 'RELEASED')
      .map((h) => h.shoeId)
  );

  return technicians.map((tech) => {
    const techAsgs = completedInWindow.filter((a) => a.technicianId === tech.id);
    const approvedAsgs = techAsgs.filter((a) => a.status === 'APPROVED');

    // Fair exclusions: shoes put on Hold by admin/customer wait, and non-workmanship rework defects
    const techReworksAll = reworkRecords.filter(
      (r) =>
        r.responsibleTechnicianId === tech.id &&
        r.reworkDateMillis >= window.startMillis &&
        r.reworkDateMillis <= window.endMillis
    );
    const externalDefects = techReworksAll.filter(
      (r) =>
        r.defectCategory === 'PRIOR_DAMAGE' ||
        r.defectCategory === 'MATERIAL_QUALITY' ||
        r.defectCategory === 'CUSTOMER_REQUEST' ||
        r.defectCategory === 'EXTERNAL_FACTOR'
    );
    const techFaultReworks = weights.excludeExternalDefects
      ? techReworksAll.filter((r) => r.defectCategory === 'WORKMANSHIP' || r.defectCategory === 'DIAGNOSIS_ERROR')
      : techReworksAll;

    const techQc = qcInspections.filter(
      (q) =>
        q.technicianId === tech.id &&
        q.createdAt >= window.startMillis &&
        q.createdAt <= window.endMillis
    );
    const qcPassed = techQc.filter((q) => q.result === 'APPROVED').length;

    const onTimePool = weights.excludeHoldTime
      ? approvedAsgs.filter((a) => !heldShoeIds.has(a.shoeId))
      : approvedAsgs;
    const onTimeDone = onTimePool.filter(
      (a) => (a.completedAtMillis ?? a.approvedAtMillis ?? 0) <= a.deadlineMillis
    ).length;

    const productivityScore =
      approvedAsgs.length === 0
        ? 0
        : Math.min(100, Math.round((approvedAsgs.length / benchmarkStages) * 80));
    const qualityScore =
      techQc.length > 0
        ? Math.round((qcPassed / techQc.length) * 100)
        : approvedAsgs.length > 0
          ? 100
          : 0;
    const onTimeScore =
      onTimePool.length > 0 ? Math.round((onTimeDone / onTimePool.length) * 100) : approvedAsgs.length > 0 ? 100 : 0;

    const faultRatePct =
      approvedAsgs.length > 0 ? (techFaultReworks.length / approvedAsgs.length) * 100 : 0;
    const reworkControlScore =
      approvedAsgs.length === 0 ? 0 : Math.max(0, Math.round(100 - Math.min(100, faultRatePct * 2.5)));

    const weightedTotalScore =
      approvedAsgs.length === 0 && techQc.length === 0
        ? 0
        : Math.round(
            productivityScore * normProd +
              qualityScore * normQual +
              onTimeScore * normTime +
              reworkControlScore * normRework
          );

    const excludedCount =
      (weights.excludeHoldTime ? approvedAsgs.filter((a) => heldShoeIds.has(a.shoeId)).length : 0) +
      (weights.excludeExternalDefects ? externalDefects.length : 0);

    return {
      technicianId: tech.id,
      technicianName: tech.name,
      active: tech.active,
      completedStagesCount: approvedAsgs.length,
      qcEvaluatedCount: techQc.length,
      firstPassQcCount: qcPassed,
      techCausedReworkCount: techFaultReworks.length,
      excludedHoldOrExternalCount: excludedCount,
      productivityScore,
      qualityScore,
      onTimeScore,
      reworkControlScore,
      weightedTotalScore,
      explanationSummary: `${approvedAsgs.length} tahap selesai (${onTimeDone}/${onTimePool.length} tepat waktu SLA), QC Pass ${qcPassed}/${techQc.length}, rework tanggung jawab ${techFaultReworks.length} (pengecualian adil: ${excludedCount}).`,
    };
  });
}

// =========================================================================
// 2. MATERIAL CONSUMPTION (BOM) ANALYTICS
// =========================================================================

export interface MaterialEfficiencySummary {
  totalRecipes: number;
  totalConsumptionsCount: number;
  totalStandardCostRp: number;
  totalActualCostRp: number;
  totalVarianceCostRp: number;
  overuseIncidentsCount: number;
  lowStockItemsCount: number;
  lowStockItems: InventoryItem[];
  recipeCoveragePct: number;
}

export function computeMaterialEfficiency(params: {
  recipes: ServiceMaterialRecipe[];
  consumptionRecords: MaterialConsumptionRecord[];
  inventoryItems: InventoryItem[];
  activeCatalogCount: number;
  window: PeriodWindow;
}): MaterialEfficiencySummary {
  const { recipes, consumptionRecords, inventoryItems, activeCatalogCount, window } = params;
  const activeRecords = consumptionRecords.filter(
    (r) => r.status === 'CONSUMED' && r.createdAt >= window.startMillis && r.createdAt <= window.endMillis
  );
  const totalStandardCostRp = activeRecords.reduce(
    (s, r) => s + Math.round(r.standardQty * r.unitCostRp),
    0
  );
  const totalActualCostRp = activeRecords.reduce((s, r) => s + Math.round(r.totalCostRp), 0);
  const overuseIncidentsCount = activeRecords.filter((r) => r.varianceQty > 0).length;
  const lowStockItems = inventoryItems.filter((i) => i.active && i.currentStock <= i.reorderLevel);
  const coveredCatalogCodes = new Set(recipes.filter((r) => r.active).map((r) => r.serviceCatalogCode));
  const recipeCoveragePct =
    activeCatalogCount > 0 ? Math.min(100, Math.round((coveredCatalogCodes.size / activeCatalogCount) * 100)) : 0;

  return {
    totalRecipes: recipes.filter((r) => r.active).length,
    totalConsumptionsCount: activeRecords.length,
    totalStandardCostRp,
    totalActualCostRp,
    totalVarianceCostRp: totalActualCostRp - totalStandardCostRp,
    overuseIncidentsCount,
    lowStockItemsCount: lowStockItems.length,
    lowStockItems,
    recipeCoveragePct,
  };
}

// =========================================================================
// 3. CAPACITY PLANNING SERVICE (FIFO & Claim Compatible)
// =========================================================================

export interface CapacityStageLoadRow {
  stageQueueKey: string;
  serviceCode: string;
  stageName: string;
  pendingCount: number;
  totalEstimatedMinutes: number;
  qualifiedTechCount: number;
  estimatedClearHours: number | null;
  bottleneckRisk: 'NORMAL' | 'ELEVATED' | 'BOTTLENECK';
}

export interface CapacityPlanningSummary {
  activeTechsCount: number;
  dailyCapacityMinutes: number;
  weeklyCapacityHours: number;
  wipTotalStages: number;
  wipTotalMinutes: number;
  utilizationPct: number;
  estimatedBacklogDays: number | null;
  overloadedTechs: Array<{ technicianId: string; technicianName: string; activeCount: number; minutes: number }>;
  stageLoads: CapacityStageLoadRow[];
  whatIfAdditionalPairsPerDay: number;
  whatIfProjectedUtilizationPct: number;
}

export function computeCapacityPlanning(params: {
  technicians: Technician[];
  assignments: WorkAssignment[];
  shoes: Shoe[];
  templates: ServiceTemplate[];
  capacityConfig: CapacityConfig;
  whatIfAdditionalPairsPerDay?: number;
}): CapacityPlanningSummary {
  const { technicians, assignments, capacityConfig, whatIfAdditionalPairsPerDay = 0 } = params;
  const activeTechs = technicians.filter((t) => t.active);
  const dailyCapacityMinutes = Math.max(
    60,
    Math.round(activeTechs.length * capacityConfig.workHoursPerDay * 60 * (capacityConfig.utilizationTargetPct / 100))
  );
  const weeklyCapacityHours = Number(
    ((dailyCapacityMinutes / 60) * capacityConfig.workDaysPerWeek).toFixed(1)
  );

  const openStages = assignments.filter(
    (a) =>
      !a.archived &&
      (a.status === 'READY' ||
        a.status === 'WAITING' ||
        a.status === 'LOCKED' ||
        a.status === 'CLAIMED' ||
        a.status === 'IN_PROGRESS' ||
        a.status === 'REWORK')
  );
  const wipTotalMinutes = openStages.reduce((s, a) => s + Math.max(15, a.estimatedMinutes || 45), 0);
  const utilizationPct = Math.round((wipTotalMinutes / dailyCapacityMinutes) * 100);
  const estimatedBacklogDays = activeTechs.length > 0 ? Number((wipTotalMinutes / dailyCapacityMinutes).toFixed(1)) : null;

  const byTech = new Map<string, { technicianId: string; technicianName: string; activeCount: number; minutes: number }>();
  for (const a of openStages) {
    if (a.technicianId && (a.status === 'CLAIMED' || a.status === 'IN_PROGRESS' || a.status === 'REWORK')) {
      const cur = byTech.get(a.technicianId) ?? {
        technicianId: a.technicianId,
        technicianName: a.technicianName || 'Teknisi',
        activeCount: 0,
        minutes: 0,
      };
      cur.activeCount += 1;
      cur.minutes += a.estimatedMinutes || 45;
      byTech.set(a.technicianId, cur);
    }
  }
  const overloadedTechs = [...byTech.values()].filter((t) => t.activeCount >= 3 || t.minutes > 360);

  const byStageMap = new Map<string, CapacityStageLoadRow>();
  for (const a of openStages) {
    const key = a.stageQueueKey || `${a.serviceCode}:${a.stageCode}`;
    const qualified = activeTechs.filter(
      (t) => t.skills.length === 0 || t.skills.includes(a.requiredSkill)
    ).length;
    const cur = byStageMap.get(key) ?? {
      stageQueueKey: key,
      serviceCode: a.serviceCode,
      stageName: a.stageName,
      pendingCount: 0,
      totalEstimatedMinutes: 0,
      qualifiedTechCount: qualified,
      estimatedClearHours: null,
      bottleneckRisk: 'NORMAL',
    };
    cur.pendingCount += 1;
    cur.totalEstimatedMinutes += Math.max(15, a.estimatedMinutes || 45);
    byStageMap.set(key, cur);
  }

  const stageLoads = [...byStageMap.values()]
    .map((row) => {
      const clearHrs =
        row.qualifiedTechCount > 0 ? Number((row.totalEstimatedMinutes / (row.qualifiedTechCount * 60)).toFixed(1)) : null;
      const risk: CapacityStageLoadRow['bottleneckRisk'] =
        row.qualifiedTechCount === 0 || (clearHrs !== null && clearHrs >= 16) || row.pendingCount >= 8
          ? 'BOTTLENECK'
          : (clearHrs !== null && clearHrs >= 8) || row.pendingCount >= 5
            ? 'ELEVATED'
            : 'NORMAL';
      return { ...row, estimatedClearHours: clearHrs, bottleneckRisk: risk };
    })
    .sort((a, b) => b.totalEstimatedMinutes - a.totalEstimatedMinutes);

  const addedMinutes = whatIfAdditionalPairsPerDay * 120;
  const whatIfProjectedUtilizationPct = Math.round(((wipTotalMinutes + addedMinutes) / dailyCapacityMinutes) * 100);

  return {
    activeTechsCount: activeTechs.length,
    dailyCapacityMinutes,
    weeklyCapacityHours,
    wipTotalStages: openStages.length,
    wipTotalMinutes,
    utilizationPct,
    estimatedBacklogDays,
    overloadedTechs,
    stageLoads,
    whatIfAdditionalPairsPerDay,
    whatIfProjectedUtilizationPct,
  };
}

// =========================================================================
// 4. DIGITAL SOP & 5. DELIVERY TRACKING SUMMARIES
// =========================================================================

export interface SopComplianceSummary {
  activeTemplatesCount: number;
  executionsCount: number;
  completedCount: number;
  qcVerifiedCount: number;
  complianceRatePct: number | null;
}

export function computeSopCompliance(params: {
  templates: SopTemplate[];
  executions: SopExecutionRecord[];
  window: PeriodWindow;
}): SopComplianceSummary {
  const inWindow = params.executions.filter(
    (e) => e.createdAt >= params.window.startMillis && e.createdAt <= params.window.endMillis
  );
  const completedCount = inWindow.filter((e) => e.completed).length;
  const qcVerifiedCount = inWindow.filter((e) => e.qcVerified).length;
  const complianceRatePct = inWindow.length > 0 ? Math.round((completedCount / inWindow.length) * 100) : null;
  return {
    activeTemplatesCount: params.templates.filter((t) => t.active).length,
    executionsCount: inWindow.length,
    completedCount,
    qcVerifiedCount,
    complianceRatePct,
  };
}

export interface DeliveryPerformanceSummary {
  totalJobs: number;
  inTransitOrActive: number;
  deliveredCount: number;
  failedCount: number;
  cancelledCount: number;
  successRatePct: number | null;
  totalDeliveryFeesRp: number;
}

export function computeDeliveryPerformance(params: {
  deliveries: DeliveryJob[];
  window: PeriodWindow;
}): DeliveryPerformanceSummary {
  const inWin = params.deliveries.filter(
    (d) => d.createdAt >= params.window.startMillis && d.createdAt <= params.window.endMillis
  );
  const deliveredCount = inWin.filter((d) => d.status === 'DELIVERED').length;
  const failedCount = inWin.filter((d) => d.status === 'FAILED').length;
  const cancelledCount = inWin.filter((d) => d.status === 'CANCELLED').length;
  const closedDenominator = deliveredCount + failedCount;
  const activeCount = inWin.filter(
    (d) => d.status !== 'DELIVERED' && d.status !== 'FAILED' && d.status !== 'CANCELLED'
  ).length;
  return {
    totalJobs: inWin.length,
    inTransitOrActive: activeCount,
    deliveredCount,
    failedCount,
    cancelledCount,
    successRatePct: closedDenominator > 0 ? Math.round((deliveredCount / closedDenominator) * 100) : null,
    totalDeliveryFeesRp: inWin.reduce((s, d) => s + Math.round(d.deliveryFeeRp || 0), 0),
  };
}
