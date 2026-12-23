import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  DollarSign,
  Download,
  FileText,
  Lock,
  Megaphone,
  Printer,
  RefreshCw,
  Settings,
  Sliders,
  Upload,
  Users,
} from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  FilterChipRow,
  FullScreenPhotoModal,
  ModalDialog,
  NumericInput,
  PaginationBar,
  PrintableDocumentModal,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
} from '../../components/SharedComponents';
import {
  computeBreakEvenAnalysis,
  computeBudgetVariances,
  computeCashFlowSummary,
  computeFinancialForecast,
} from '../../domain/biFinancialServices';
import {
  computeCapacityPlanning,
  computeDeliveryPerformance,
  computeMaterialEfficiency,
  computeSopCompliance,
  computeTechnicianPerformanceScores,
} from '../../domain/biOperationalServices';
import {
  computeCustomerLifetimeValues,
  computeDemandForecast,
  computeFeedbackSummary,
  computeLoyaltySummary,
  computeReferralSummary,
} from '../../domain/biCustomerAiServices';
import { buildFinancialCharts, formatPercentOrNa } from '../../domain/financialEngine';
import { computeOperationalIntelligence } from '../../domain/operationalEngine';
import { buildHrisAnalytics, createDefaultAttendanceSettings, formatMonthKey } from '../../domain/hrisAttendanceEngine';
import { computeKasDapurLedgerState, createDefaultKasDapurSettings } from '../../domain/kasDapurEngine';
import { useReShoes } from '../../store/ReShoesContext';
import {
  CapacityConfig,
  FINANCIAL_PERIOD_LABELS,
  FinancialPeriodFilter,
  LoyaltyConfig,
  OPEX_CATEGORIES,
  OTHER_FINANCIAL_TYPE_LABELS,
  OWNER_REPORT_META,
  OpexCategoryCode,
  OpexStatus,
  OtherFinancialType,
  OwnerFinancialReportType,
  TechScoreWeights,
} from '../../types/models';
import {
  compressImageFileToDataUrl,
  formatDateInput,
  formatDateTime,
  formatRupiah,
  parseDateInput,
} from '../../utils/formatters';
import { CommandCenterExecutivePanel } from './CommandCenterExecutivePanel';
import { CommandCenterFinancialPanel } from './CommandCenterFinancialPanel';
import { CommandCenterOperationalPanel } from './CommandCenterOperationalPanel';
import { CommandCenterCustomerAiPanel } from './CommandCenterCustomerAiPanel';
import { OwnerMarketingScreen } from './OwnerMarketingScreen';
import { SyncMonitoringDashboardPanel } from './SyncMonitoringDashboardPanel';
import { SubModuleSystemInfoCard } from '../../components/VisionMissionSystemShowcase';

export type OwnerCommandSection =
  | 'OVERVIEW'
  | 'FINANCIAL'
  | 'OPERATIONAL'
  | 'CUSTOMER'
  | 'AI'
  | 'REPORTS'
  | 'SETTINGS'
  | 'MARKETING'
  | 'SYNC_HEALTH';

const FALLBACK_TECH_WEIGHTS: TechScoreWeights = {
  productivityWeight: 25,
  qualityWeight: 35,
  onTimeWeight: 20,
  reworkControlWeight: 20,
  excludeHoldTime: true,
  excludeExternalDefects: true,
  updatedAt: 0,
};

const FALLBACK_CAPACITY_CONFIG: CapacityConfig = {
  workHoursPerDay: 8,
  workDaysPerWeek: 6,
  utilizationTargetPct: 85,
  maxOvertimePct: 20,
  updatedAt: 0,
};

const FALLBACK_LOYALTY_CONFIG: LoyaltyConfig = {
  enabled: true,
  pointsPerRp: 10_000,
  rpValuePerPoint: 500,
  minSpendForPointsRp: 50_000,
  pointExpiryDays: 365,
  silverMinPoints: 30,
  goldMinPoints: 100,
  vipMinPoints: 250,
  excludeDiscountedOrders: false,
  updatedAt: 0,
};

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const OwnerFinancialCenterScreen: React.FC<{ initialSection?: OwnerCommandSection }> = ({
  initialSection = 'OVERVIEW',
}) => {
  const {
    state,
    isOwner,
    ownerPeriodFilter,
    setOwnerPeriodFilter,
    ownerCustomStartMillis,
    ownerCustomEndMillis,
    setOwnerCustomRange,
    ownerAnalytics,
    saveOpex,
    updateOpexStatus,
    deleteOpex,
    saveOwnerTarget,
    saveOtherFinancialEntry,
    deleteOtherFinancialEntry,
    lockFinancialSnapshot,
    aiNarrativeState,
    runAiFinancialAnalysis,
    upsertCashAccount,
    recordCashTransaction,
    createFinancialBudget,
    approveFinancialBudget,
    reviseFinancialBudget,
    updateTechScoreWeights,
    updateCapacityConfig,
    upsertBomRecipe,
    deleteBomRecipe,
    reverseMaterialConsumption,
    adjustMaterialConsumptionActual,
    upsertSopTemplate,
    recordSopExecution,
    verifySopExecutionQc,
    createDeliveryJob,
    updateDeliveryJobStatus,
    updateLoyaltyConfig,
    adjustOrRedeemLoyaltyPoints,
    createCustomerFeedback,
    moderateCustomerFeedback,
    createReferralRecord,
    rewardOrRejectReferral,
    scanBiAnomalies,
    updateAnomalyStatus,
    runOwnerCopilot,
    runAiShoeAssessment,
    approveAiShoeAssessment,
    setCurrentScreen,
    showToast,
  } = useReShoes();

  const [activeSection, setActiveSection] = useState<OwnerCommandSection>(initialSection);
  const [forecastHorizon, setForecastHorizon] = useState<7 | 30 | 90>(30);
  const [renderTimestamp] = useState(() => Date.now());

  // OPEX Modal
  const [opexModalOpen, setOpexModalOpen] = useState(false);
  const [opexDateStr, setOpexDateStr] = useState(() => formatDateInput(Date.now()));
  const [opexCatCode, setOpexCatCode] = useState<OpexCategoryCode>('RENT_UTILITIES');
  const [opexTitle, setOpexTitle] = useState('');
  const [opexDesc, setOpexDesc] = useState('');
  const [opexAmount, setOpexAmount] = useState(0);
  const [opexMethod, setOpexMethod] = useState('Transfer Bank');
  const [opexVendor, setOpexVendor] = useState('');
  const [opexStatus, setOpexStatus] = useState<OpexStatus>('APPROVED');
  const [opexReceiptUrl, setOpexReceiptUrl] = useState<string | null>(null);

  // Other Financial Entry Modal
  const [otherModalOpen, setOtherModalOpen] = useState(false);
  const [otherType, setOtherType] = useState<OtherFinancialType>('OTHER_INCOME');
  const [otherDateStr, setOtherDateStr] = useState(() => formatDateInput(Date.now()));
  const [otherTitle, setOtherTitle] = useState('');
  const [otherAmount, setOtherAmount] = useState(0);
  const [otherNotes, setOtherNotes] = useState('');

  // Target Modal
  const [targetModalOpen, setTargetModalOpen] = useState(false);
  const [targetRev, setTargetRev] = useState(state.ownerTarget.targetMonthlyRevenueRp);
  const [targetCm, setTargetCm] = useState(state.ownerTarget.targetContributionMarginPct);
  const [targetOpm, setTargetOpm] = useState(state.ownerTarget.targetOperatingProfitMarginPct);
  const [targetMaxOpex, setTargetMaxOpex] = useState(state.ownerTarget.maxOpexRatioPct);

  // Unified Settings Tab Drafts
  const techScoreWeights = state.techScoreWeights ?? FALLBACK_TECH_WEIGHTS;
  const capacityConfig = state.capacityConfig ?? FALLBACK_CAPACITY_CONFIG;
  const loyaltyConfig = state.loyaltyConfig ?? FALLBACK_LOYALTY_CONFIG;

  const [capWorkHours, setCapWorkHours] = useState(capacityConfig.workHoursPerDay);
  const [capWorkDays, setCapWorkDays] = useState(capacityConfig.workDaysPerWeek);
  const [capUtilTarget, setCapUtilTarget] = useState(capacityConfig.utilizationTargetPct);
  const [capMaxOvertime, setCapMaxOvertime] = useState(capacityConfig.maxOvertimePct);

  const [loyEnabled, setLoyEnabled] = useState(loyaltyConfig.enabled);
  const [loyPtsPerRp, setLoyPtsPerRp] = useState(loyaltyConfig.pointsPerRp);
  const [loyRpPerPt, setLoyRpPerPt] = useState(loyaltyConfig.rpValuePerPoint);
  const [loyMinSpend, setLoyMinSpend] = useState(loyaltyConfig.minSpendForPointsRp);
  const [loySilverMin, setLoySilverMin] = useState(loyaltyConfig.silverMinPoints);
  const [loyGoldMin, setLoyGoldMin] = useState(loyaltyConfig.goldMinPoints);
  const [loyVipMin, setLoyVipMin] = useState(loyaltyConfig.vipMinPoints);
  const [loyExclDisc, setLoyExclDisc] = useState(loyaltyConfig.excludeDiscountedOrders);

  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [printReportType, setPrintReportType] = useState<OwnerFinancialReportType | null>(null);
  const [reportsPage, setReportsPage] = useState(1);
  const [settingsSubTab, setSettingsSubTab] = useState<'TARGETS' | 'LOYALTY' | 'SNAPSHOTS'>('TARGETS');
  const [snapshotPage, setSnapshotPage] = useState(1);

  // Safe optional arrays for BI fields
  const cashAccounts = useMemo(() => state.cashAccounts ?? [], [state.cashAccounts]);
  const cashTransactions = useMemo(() => state.cashTransactions ?? [], [state.cashTransactions]);
  const financialBudgets = useMemo(() => state.financialBudgets ?? [], [state.financialBudgets]);
  const budgetRevisions = useMemo(() => state.budgetRevisions ?? [], [state.budgetRevisions]);
  const serviceMaterialRecipes = useMemo(() => state.serviceMaterialRecipes ?? [], [state.serviceMaterialRecipes]);
  const materialConsumptionRecords = useMemo(() => state.materialConsumptionRecords ?? [], [state.materialConsumptionRecords]);
  const sopTemplates = useMemo(() => state.sopTemplates ?? [], [state.sopTemplates]);
  const sopExecutionRecords = useMemo(() => state.sopExecutionRecords ?? [], [state.sopExecutionRecords]);
  const deliveryJobs = useMemo(() => state.deliveryJobs ?? [], [state.deliveryJobs]);
  const customerMemberships = useMemo(() => state.customerMemberships ?? [], [state.customerMemberships]);
  const loyaltyTransactions = useMemo(() => state.loyaltyTransactions ?? [], [state.loyaltyTransactions]);
  const customerFeedback = useMemo(() => state.customerFeedback ?? [], [state.customerFeedback]);
  const referralRecords = useMemo(() => state.referralRecords ?? [], [state.referralRecords]);
  const anomalyAlerts = useMemo(() => state.anomalyAlerts ?? [], [state.anomalyAlerts]);
  const aiAssessments = useMemo(() => state.aiAssessments ?? [], [state.aiAssessments]);

  const cur = ownerAnalytics.current;
  const prev = ownerAnalytics.previous;
  const win = ownerAnalytics.window;
  const activeTechniciansCount = useMemo(
    () => state.technicians.filter((t) => t.active).length,
    [state.technicians]
  );

  const chartsBundle = useMemo(
    () =>
      buildFinancialCharts({
        analytics: ownerAnalytics,
        operatingExpenses: state.operatingExpenses,
        otherEntries: state.otherFinancialEntries,
        paymentTransactions: state.paymentTransactions,
        payrollPayments: state.payrollPayments,
      }),
    [
      ownerAnalytics,
      state.operatingExpenses,
      state.otherFinancialEntries,
      state.paymentTransactions,
      state.payrollPayments,
    ]
  );

  const operationalIntel = useMemo(
    () =>
      computeOperationalIntelligence({
        orders: state.orders,
        shoes: state.shoes,
        assignments: state.assignments,
        technicians: state.technicians,
        qcInspections: state.qcInspections,
        earnings: state.earnings,
        holdRequests: state.holdRequests,
        reworkRecords: state.reworkRecords,
        pairInventoryUsage: state.pairInventoryUsage,
        catalogItems: state.catalogItems,
        settings: state.settings,
        window: win,
      }),
    [
      state.orders,
      state.shoes,
      state.assignments,
      state.technicians,
      state.qcInspections,
      state.earnings,
      state.holdRequests,
      state.reworkRecords,
      state.pairInventoryUsage,
      state.catalogItems,
      state.settings,
      win,
    ]
  );

  const cashFlowSummary = useMemo(
    () =>
      computeCashFlowSummary({
        window: win,
        cashAccounts,
        cashTransactions,
        paymentTransactions: state.paymentTransactions,
        payrollPayments: state.payrollPayments,
        operatingExpenses: state.operatingExpenses,
        inventoryMovements: state.inventoryMovements,
        otherFinancialEntries: state.otherFinancialEntries,
      }),
    [
      win,
      cashAccounts,
      cashTransactions,
      state.paymentTransactions,
      state.payrollPayments,
      state.operatingExpenses,
      state.inventoryMovements,
      state.otherFinancialEntries,
    ]
  );

  const bepAnalysis = useMemo(
    () =>
      computeBreakEvenAnalysis({
        analytics: ownerAnalytics,
        operatingExpenses: state.operatingExpenses,
      }),
    [ownerAnalytics, state.operatingExpenses]
  );

  const budgetVariances = useMemo(
    () =>
      computeBudgetVariances({
        budgets: financialBudgets,
        revisions: budgetRevisions,
        analytics: ownerAnalytics,
        operatingExpenses: state.operatingExpenses,
      }),
    [financialBudgets, budgetRevisions, ownerAnalytics, state.operatingExpenses]
  );

  const financialForecast = useMemo(
    () =>
      computeFinancialForecast({
        horizonDays: forecastHorizon,
        orders: state.orders,
        shoes: state.shoes,
        operatingExpenses: state.operatingExpenses,
        activeTechniciansCount,
        capacityConfig,
      }),
    [
      forecastHorizon,
      state.orders,
      state.shoes,
      state.operatingExpenses,
      activeTechniciansCount,
      capacityConfig,
    ]
  );

  const techScores = useMemo(
    () =>
      computeTechnicianPerformanceScores({
        technicians: state.technicians,
        assignments: state.assignments,
        qcInspections: state.qcInspections,
        reworkRecords: state.reworkRecords,
        holdRequests: state.holdRequests,
        weights: techScoreWeights,
        window: win,
      }),
    [
      state.technicians,
      state.assignments,
      state.qcInspections,
      state.reworkRecords,
      state.holdRequests,
      techScoreWeights,
      win,
    ]
  );

  const capacitySummary = useMemo(
    () =>
      computeCapacityPlanning({
        technicians: state.technicians,
        assignments: state.assignments,
        shoes: state.shoes,
        templates: state.templates,
        capacityConfig,
      }),
    [state.technicians, state.assignments, state.shoes, state.templates, capacityConfig]
  );

  const materialEfficiency = useMemo(
    () =>
      computeMaterialEfficiency({
        recipes: serviceMaterialRecipes,
        consumptionRecords: materialConsumptionRecords,
        inventoryItems: state.inventoryItems,
        activeCatalogCount: state.catalogItems.filter((c) => c.active).length,
        window: win,
      }),
    [serviceMaterialRecipes, materialConsumptionRecords, state.inventoryItems, state.catalogItems, win]
  );

  const sopCompliance = useMemo(
    () =>
      computeSopCompliance({
        templates: sopTemplates,
        executions: sopExecutionRecords,
        window: win,
      }),
    [sopTemplates, sopExecutionRecords, win]
  );

  const deliveryPerformance = useMemo(
    () =>
      computeDeliveryPerformance({
        deliveries: deliveryJobs,
        window: win,
      }),
    [deliveryJobs, win]
  );

  const loyaltySummary = useMemo(
    () =>
      computeLoyaltySummary({
        config: loyaltyConfig,
        memberships: customerMemberships,
        transactions: loyaltyTransactions,
        window: win,
      }),
    [loyaltyConfig, customerMemberships, loyaltyTransactions, win]
  );

  const clvSummary = useMemo(
    () =>
      computeCustomerLifetimeValues({
        customers: state.customers,
        orders: state.orders,
        shoes: state.shoes,
      }),
    [state.customers, state.orders, state.shoes]
  );

  const feedbackSummary = useMemo(
    () => computeFeedbackSummary(customerFeedback),
    [customerFeedback]
  );

  const referralSummary = useMemo(
    () => computeReferralSummary(referralRecords),
    [referralRecords]
  );

  const demandForecast = useMemo(
    () =>
      computeDemandForecast({
        shoes: state.shoes,
        activeTechniciansCount,
        capacityConfig,
      }),
    [state.shoes, activeTechniciansCount, capacityConfig]
  );

  const [nowMs] = useState(() => Date.now());

  const ownerHrisSummary = useMemo(
    () =>
      buildHrisAnalytics({
        monthKey: formatMonthKey(nowMs),
        members: state.members || [],
        records: state.attendanceRecords || [],
        penalties: state.attendancePenalties || [],
        leaves: state.attendanceLeaves || [],
        corrections: state.attendanceCorrections || [],
        schedules: state.workSchedules || [],
        assignments: state.workScheduleAssignments || [],
        holidays: state.holidayCalendar || [],
        settings: state.attendanceSettings || createDefaultAttendanceSettings(),
      }),
    [
      nowMs,
      state.members,
      state.attendanceRecords,
      state.attendancePenalties,
      state.attendanceLeaves,
      state.attendanceCorrections,
      state.workSchedules,
      state.workScheduleAssignments,
      state.holidayCalendar,
      state.attendanceSettings,
    ],
  );

  const ownerKasDapurSummary = useMemo(
    () =>
      computeKasDapurLedgerState({
        transactions: state.kasDapurTransactions || [],
        expenseRequests: state.kasDapurExpenseRequests || [],
        categories: state.kasDapurCategories || [],
        settings: state.kasDapurSettings || createDefaultKasDapurSettings(),
        monthKey: formatMonthKey(nowMs),
      }),
    [nowMs, state.kasDapurTransactions, state.kasDapurExpenseRequests, state.kasDapurCategories, state.kasDapurSettings],
  );

  // Strict Owner-only hard gate
  if (!isOwner) {
    return (
      <EmptyStateCard
        icon={<Lock className="h-6 w-6" />}
        title="Akses Khusus Owner"
        subtitle="Owner Command Center & Business Intelligence bersifat rahasia dan hanya dapat dibuka dengan akun role OWNER."
      />
    );
  }

  const handleOpexReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { dataUrl } = await compressImageFileToDataUrl(file, 960, 0.75);
      setOpexReceiptUrl(dataUrl);
      showToast('Foto struk OPEX dilampirkan.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca foto struk.', 'error');
    }
  };

  const handleSaveOpex = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = opexAmount;
    if (!opexTitle.trim() || !Number.isFinite(amt) || amt <= 0) {
      showToast('Judul biaya & nominal > Rp0 wajib diisi.', 'warning');
      return;
    }
    const cat = OPEX_CATEGORIES.find((c) => c.code === opexCatCode) ?? OPEX_CATEGORIES[0];
    const res = await saveOpex({
      expenseDateMillis: parseDateInput(opexDateStr),
      categoryCode: cat.code,
      categoryName: cat.label,
      title: opexTitle.trim(),
      description: opexDesc.trim() || null,
      amountRp: Math.round(amt),
      paymentMethod: opexMethod,
      vendorName: opexVendor.trim() || null,
      receiptImageDataUrl: opexReceiptUrl,
      status: opexStatus,
    });
    if (!res.ok) return;
    setOpexTitle('');
    setOpexDesc('');
    setOpexAmount(0);
    setOpexVendor('');
    setOpexReceiptUrl(null);
    setOpexModalOpen(false);
  };

  const handleSaveOtherEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = otherAmount;
    if (!otherTitle.trim() || !Number.isFinite(amt) || amt <= 0) {
      showToast('Judul & nominal > Rp0 wajib diisi.', 'warning');
      return;
    }
    const res = await saveOtherFinancialEntry({
      entryDateMillis: parseDateInput(otherDateStr),
      entryType: otherType,
      title: otherTitle.trim(),
      notes: otherNotes.trim() || null,
      amountRp: Math.round(amt),
    });
    if (!res.ok) return;
    setOtherTitle('');
    setOtherAmount(0);
    setOtherNotes('');
    setOtherModalOpen(false);
  };

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    saveOwnerTarget({
      targetMonthlyRevenueRp: Math.max(0, targetRev || 0),
      targetContributionMarginPct: Math.max(0, Math.min(100, targetCm || 0)),
      targetOperatingProfitMarginPct: Math.max(0, Math.min(100, targetOpm || 0)),
      maxOpexRatioPct: Math.max(0, Math.min(100, targetMaxOpex || 0)),
    });
    setTargetModalOpen(false);
  };

  const openAnomalyCount = anomalyAlerts.filter((a) => a.status === 'OPEN' || a.status === 'INVESTIGATING').length;
  const pendingMarketingCount = (state.marketingRecommendations ?? []).filter(
    (r) => r.status === 'NEED_OWNER_APPROVAL' || r.status === 'PROPOSED'
  ).length;
  const workspaceTabs: Array<{ id: OwnerCommandSection; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'OVERVIEW', label: '1. Executive Overview', icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { id: 'FINANCIAL', label: '2. Financial Intelligence', icon: <DollarSign className="h-3.5 w-3.5" />, badge: openAnomalyCount },
    { id: 'OPERATIONAL', label: '3. Operational Intelligence', icon: <Activity className="h-3.5 w-3.5" /> },
    { id: 'CUSTOMER', label: '4. Customer & Loyalty', icon: <Users className="h-3.5 w-3.5" />, badge: feedbackSummary.negativeAlertsCount },
    { id: 'AI', label: '5. AI Intelligence', icon: <BrainCircuit className="h-3.5 w-3.5" /> },
    { id: 'REPORTS', label: '6. Executive Reports & CSV', icon: <FileText className="h-3.5 w-3.5" /> },
    { id: 'SETTINGS', label: '7. Pengaturan Owner', icon: <Settings className="h-3.5 w-3.5" /> },
    { id: 'MARKETING', label: '8. Marketing AI Agent', icon: <Megaphone className="h-3.5 w-3.5" />, badge: pendingMarketingCount },
    { id: 'SYNC_HEALTH', label: '9. Sync & Media Engine', icon: <RefreshCw className="h-3.5 w-3.5" /> },
  ];

  const ownerSubModuleKeyMap: Record<OwnerCommandSection, string> = {
    OVERVIEW: 'owner_sub_overview',
    FINANCIAL: 'owner_sub_financial',
    OPERATIONAL: 'owner_sub_operational',
    CUSTOMER: 'owner_sub_customer',
    AI: 'owner_sub_ai',
    REPORTS: 'owner_sub_reports',
    SETTINGS: 'owner_sub_settings',
    MARKETING: 'owner_sub_marketing',
    SYNC_HEALTH: 'owner_sub_settings',
  };
  const activeOwnerSubModuleInfoKey = ownerSubModuleKeyMap[activeSection] ?? 'owner_sub_overview';

  const handleExportCashFlowCsv = () => {
    downloadCsvFile(
      `reshoes_cashflow_${formatDateInput(Date.now())}.csv`,
      ['Tanggal', 'Cash In (Rp)', 'Cash Out (Rp)', 'Net Cash Flow (Rp)', 'Saldo Akhir (Rp)'],
      cashFlowSummary.dailySeries.map((d) => [d.label, d.inflowRp, d.outflowRp, d.netRp, d.endingBalanceRp])
    );
    showToast('Laporan Cash Flow CSV diunduh.', 'success');
  };

  const handleExportBepCsv = () => {
    downloadCsvFile(
      `reshoes_bep_${formatDateInput(Date.now())}.csv`,
      ['Kategori / Layanan', 'Omzet Aktual (Rp)', 'Pasang', 'Alokasi Fixed Cost (Rp)', 'CM Ratio (%)', 'BEP Omzet (Rp)', 'BEP Pasang', 'Status'],
      [
        [
          'TOTAL WORKSHOP',
          bepAnalysis.actualRevenueRp,
          bepAnalysis.actualPairs,
          bepAnalysis.fixedCostsRp,
          bepAnalysis.contributionMarginRatioPct ?? 'N/A',
          bepAnalysis.bepRevenueRp ?? 'N/A',
          bepAnalysis.bepPairs ?? 'N/A',
          bepAnalysis.bepReached ? 'DI ATAS BEP' : 'DI BAWAH BEP',
        ],
        ...bepAnalysis.byCategory.map((c) => [
          c.label,
          c.actualRevenueRp,
          c.actualPairs,
          c.allocatedFixedCostRp,
          c.contributionMarginRatioPct ?? 'N/A',
          c.bepRevenueRp ?? 'N/A',
          c.bepPairs ?? 'N/A',
          c.status,
        ]),
      ]
    );
    showToast('Analisa BEP CSV diunduh.', 'success');
  };

  const handleExportBudgetCsv = () => {
    downloadCsvFile(
      `reshoes_budgets_${formatDateInput(Date.now())}.csv`,
      ['Judul', 'Periode', 'Tipe', 'Kategori', 'Cost Center', 'Status', 'Anggaran (Rp)', 'Aktual (Rp)', 'Varians (Rp)', 'Serapan (%)', 'Alert'],
      budgetVariances.map((bv) => [
        bv.budget.title,
        bv.budget.periodKey,
        bv.budget.targetType,
        bv.budget.categoryCode,
        bv.budget.costCenter,
        bv.budget.status,
        bv.budget.budgetAmountRp,
        bv.actualRp,
        bv.varianceRp,
        bv.utilizationPct ?? 'N/A',
        bv.alertStatus,
      ])
    );
    showToast('Laporan Budget vs Actual CSV diunduh.', 'success');
  };

  const handleExportDailyOpsCsv = () => {
    downloadCsvFile(
      `reshoes_daily_ops_${formatDateInput(Date.now())}.csv`,
      ['Tanggal', 'Hari', 'Order Baru', 'Pasang Masuk', 'Selesai QC', 'Revenue Diakui (Rp)', 'Bahan (Rp)', 'Upah Teknisi (Rp)', 'Kontribusi Harian (Rp)'],
      ownerAnalytics.dailyReport.rows.map((r) => [
        r.dateLabel,
        r.dayNameId,
        r.newOrdersCount,
        r.newPairsCount,
        r.completedPairsCount,
        r.recognizedRevenueRp,
        r.directMaterialCostRp,
        r.approvedWagesRp,
        r.dailyContributionRp,
      ])
    );
    showToast('Laporan Operasional & P&L Harian CSV diunduh.', 'success');
  };

  const handleExportClvCsv = () => {
    downloadCsvFile(
      `reshoes_customer_clv_${formatDateInput(Date.now())}.csv`,
      ['Kode', 'Nama Pelanggan', 'Segmen', 'Order Terbayar', 'Total Pasang', 'Revenue Historis (Rp)', 'CLV Kontribusi (Rp)', 'Retensi (%)', 'Prediksi 12 Bulan (Rp)'],
      clvSummary.topCustomers.map((c) => [
        c.customerCode,
        c.customerName,
        c.segment,
        c.paidOrdersCount,
        c.totalPairsCount,
        c.historicalRevenueRp,
        c.historicalContributionClvRp,
        c.retentionProbabilityPct,
        c.predicted12mClvRp,
      ])
    );
    showToast('Laporan Customer CLV CSV diunduh.', 'success');
  };

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Owner Command Center & Business Intelligence"
        subtitle={`Akrual bebas double-counting • Periode Aktif: ${win.label} (vs ${win.prevLabel})`}
        action={
          <button
            type="button"
            onClick={lockFinancialSnapshot}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#101C28] px-3.5 py-2 text-xs font-bold text-[#F5C542]"
          >
            <Lock className="h-3.5 w-3.5" />
            Kunci Snapshot Periode
          </button>
        }
      />

      {/* Period Filter Bar */}
      <ReShoesCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Filter Periode Analisis (Khusus Owner)
          </span>
          <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">{win.label}</span>
        </div>
        <FilterChipRow
          options={(Object.keys(FINANCIAL_PERIOD_LABELS) as FinancialPeriodFilter[]).map((f) => ({
            value: f,
            label: FINANCIAL_PERIOD_LABELS[f],
          }))}
          selected={ownerPeriodFilter}
          onSelect={setOwnerPeriodFilter}
        />
        {ownerPeriodFilter === 'CUSTOM' && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <input
              type="date"
              value={formatDateInput(ownerCustomStartMillis ?? win.startMillis)}
              onChange={(e) => setOwnerCustomRange(parseDateInput(e.target.value), ownerCustomEndMillis ?? win.endMillis)}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5"
            />
            <span>s/d</span>
            <input
              type="date"
              value={formatDateInput(ownerCustomEndMillis ?? win.endMillis)}
              onChange={(e) => setOwnerCustomRange(ownerCustomStartMillis ?? win.startMillis, parseDateInput(e.target.value))}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5"
            />
          </div>
        )}
      </ReShoesCard>

      {/* 9 Unified Command Center Workspace Tabs */}
      <CompactTabBar
        ariaLabel="Tab Owner Command Center"
        activeTab={activeSection}
        onChange={setActiveSection}
        tabs={workspaceTabs.map((t) => ({
          id: t.id,
          label: t.label,
          icon: t.icon,
          count: t.badge,
        }))}
      />

      {/* Contextual System Information for Active Technical/BI Sub-Module (intentionally excluded on pure-business Visi & Misi tab) */}
      {activeOwnerSubModuleInfoKey && (
        <SubModuleSystemInfoCard subModuleKey={activeOwnerSubModuleInfoKey} />
      )}

      {/* SECTION 1: EXECUTIVE OVERVIEW */}
      {activeSection === 'OVERVIEW' && (
        <CommandCenterExecutivePanel
          analytics={ownerAnalytics}
          chartsBundle={chartsBundle}
          cashFlow={cashFlowSummary}
          bep={bepAnalysis}
          operationalIntel={operationalIntel}
          capacity={capacitySummary}
          loyalty={loyaltySummary}
          anomalyAlerts={anomalyAlerts}
          snapshots={state.financialSnapshots}
          hrisSummary={ownerHrisSummary}
          kasDapurSummary={ownerKasDapurSummary}
          onOpenScreen={(screen) => setCurrentScreen(screen)}
          onEditTarget={() => {
            setTargetRev(state.ownerTarget.targetMonthlyRevenueRp);
            setTargetCm(state.ownerTarget.targetContributionMarginPct);
            setTargetOpm(state.ownerTarget.targetOperatingProfitMarginPct);
            setTargetMaxOpex(state.ownerTarget.maxOpexRatioPct);
            setTargetModalOpen(true);
          }}
          onJumpSection={(sec) => setActiveSection(sec)}
        />
      )}

      {/* SECTION 2: FINANCIAL INTELLIGENCE */}
      {activeSection === 'FINANCIAL' && (
        <CommandCenterFinancialPanel
          analytics={ownerAnalytics}
          cashFlow={cashFlowSummary}
          cashAccounts={cashAccounts}
          cashTransactions={cashTransactions}
          bep={bepAnalysis}
          budgetVariances={budgetVariances}
          forecastHorizon={forecastHorizon}
          setForecastHorizon={setForecastHorizon}
          forecast={financialForecast}
          anomalyAlerts={anomalyAlerts}
          operatingExpenses={state.operatingExpenses}
          otherFinancialEntries={state.otherFinancialEntries}
          onOpenOpexModal={() => setOpexModalOpen(true)}
          onUpdateOpexStatus={updateOpexStatus}
          onDeleteOpex={deleteOpex}
          onPreviewOpexReceipt={(url) => setPreviewPhotoUrl(url)}
          onOpenOtherModal={() => setOtherModalOpen(true)}
          onDeleteOtherEntry={deleteOtherFinancialEntry}
          onUpsertCashAccount={upsertCashAccount}
          onRecordCashTx={recordCashTransaction}
          onCreateBudget={createFinancialBudget}
          onApproveBudget={approveFinancialBudget}
          onReviseBudget={reviseFinancialBudget}
          onScanAnomalies={scanBiAnomalies}
          onUpdateAnomalyStatus={updateAnomalyStatus}
        />
      )}

      {/* SECTION 3: OPERATIONAL INTELLIGENCE */}
      {activeSection === 'OPERATIONAL' && (
        <CommandCenterOperationalPanel
          operationalIntel={operationalIntel}
          capacitySummary={capacitySummary}
          capacityConfig={capacityConfig}
          technicians={state.technicians}
          assignments={state.assignments}
          shoes={state.shoes}
          orders={state.orders}
          templates={state.templates}
          catalogItems={state.catalogItems}
          inventoryItems={state.inventoryItems}
          techScores={techScores}
          techWeights={techScoreWeights}
          bomRecipes={serviceMaterialRecipes}
          consumptionRecords={materialConsumptionRecords}
          materialEfficiency={materialEfficiency}
          sopTemplates={sopTemplates}
          sopExecutions={sopExecutionRecords}
          sopCompliance={sopCompliance}
          deliveryJobs={deliveryJobs}
          deliveryPerformance={deliveryPerformance}
          onUpdateCapacityConfig={updateCapacityConfig}
          onUpdateTechWeights={updateTechScoreWeights}
          onUpsertBomRecipe={upsertBomRecipe}
          onDeleteBomRecipe={deleteBomRecipe}
          onReverseMaterialConsumption={reverseMaterialConsumption}
          onAdjustMaterialConsumptionActual={adjustMaterialConsumptionActual}
          onUpsertSopTemplate={upsertSopTemplate}
          onRecordSopExecution={recordSopExecution}
          onVerifySopExecutionQc={verifySopExecutionQc}
          onCreateDeliveryJob={createDeliveryJob}
          onUpdateDeliveryJobStatus={updateDeliveryJobStatus}
        />
      )}

      {/* SECTION 4: CUSTOMER & LOYALTY */}
      {activeSection === 'CUSTOMER' && (
        <CommandCenterCustomerAiPanel
          section="CUSTOMER"
          customers={state.customers}
          orders={state.orders}
          loyaltyConfig={loyaltyConfig}
          loyaltySummary={loyaltySummary}
          memberships={customerMemberships}
          loyaltyTransactions={loyaltyTransactions}
          clvSummary={clvSummary}
          feedbackList={customerFeedback}
          feedbackSummary={feedbackSummary}
          referrals={referralRecords}
          referralSummary={referralSummary}
          demandForecast={demandForecast}
          aiAssessments={aiAssessments}
          analytics={ownerAnalytics}
          aiNarrativeState={aiNarrativeState}
          ownerPeriodFilter={ownerPeriodFilter}
          ownerCustomStartMillis={ownerCustomStartMillis}
          ownerCustomEndMillis={ownerCustomEndMillis}
          onRunAiFinancialAnalysis={runAiFinancialAnalysis}
          onAdjustOrRedeemPoints={adjustOrRedeemLoyaltyPoints}
          onCreateFeedback={createCustomerFeedback}
          onModerateFeedback={moderateCustomerFeedback}
          onCreateReferral={createReferralRecord}
          onRewardOrRejectReferral={rewardOrRejectReferral}
          onRunCopilot={runOwnerCopilot}
          onRunShoeAssessment={runAiShoeAssessment}
          onApproveShoeAssessment={approveAiShoeAssessment}
          showToast={showToast}
        />
      )}

      {/* SECTION 5: AI INTELLIGENCE */}
      {activeSection === 'AI' && (
        <CommandCenterCustomerAiPanel
          section="AI"
          customers={state.customers}
          orders={state.orders}
          loyaltyConfig={loyaltyConfig}
          loyaltySummary={loyaltySummary}
          memberships={customerMemberships}
          loyaltyTransactions={loyaltyTransactions}
          clvSummary={clvSummary}
          feedbackList={customerFeedback}
          feedbackSummary={feedbackSummary}
          referrals={referralRecords}
          referralSummary={referralSummary}
          demandForecast={demandForecast}
          aiAssessments={aiAssessments}
          analytics={ownerAnalytics}
          aiNarrativeState={aiNarrativeState}
          ownerPeriodFilter={ownerPeriodFilter}
          ownerCustomStartMillis={ownerCustomStartMillis}
          ownerCustomEndMillis={ownerCustomEndMillis}
          onRunAiFinancialAnalysis={runAiFinancialAnalysis}
          onAdjustOrRedeemPoints={adjustOrRedeemLoyaltyPoints}
          onCreateFeedback={createCustomerFeedback}
          onModerateFeedback={moderateCustomerFeedback}
          onCreateReferral={createReferralRecord}
          onRewardOrRejectReferral={rewardOrRejectReferral}
          onRunCopilot={runOwnerCopilot}
          onRunShoeAssessment={runAiShoeAssessment}
          onApproveShoeAssessment={approveAiShoeAssessment}
          showToast={showToast}
        />
      )}

      {/* SECTION 8: MARKETING AI AGENT */}
      {activeSection === 'MARKETING' && <OwnerMarketingScreen />}

      {/* SECTION 9: ENTERPRISE SYNC & MEDIA ENGINE */}
      {activeSection === 'SYNC_HEALTH' && <SyncMonitoringDashboardPanel />}

      {/* SECTION 6: EXECUTIVE REPORTS & CSV EXPORTS */}
      {activeSection === 'REPORTS' && (() => {
        const allReportTypes = Object.keys(OWNER_REPORT_META) as OwnerFinancialReportType[];
        const reportPageSize = 6;
        const safeReportPage = Math.min(
          Math.max(1, reportsPage),
          Math.max(1, Math.ceil(allReportTypes.length / reportPageSize))
        );
        const pagedReportTypes = allReportTypes.slice(
          (safeReportPage - 1) * reportPageSize,
          safeReportPage * reportPageSize
        );
        return (
          <div className="space-y-3">
            <ReShoesCard className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold">Ekspor Dataset Mentah (CSV UTF-8 / Excel)</h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Unduh rekapitulasi terstruktur untuk audit akuntan, pelaporan pajak UMKM, atau arsip Owner.
                  </p>
                </div>
                <StatusBadge label={`Periode: ${win.label}`} tone="info" />
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                <button
                  type="button"
                  onClick={handleExportCashFlowCsv}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2.5 text-xs font-bold hover:border-[var(--border-strong)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--success)]" />
                  Cash Flow CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportBepCsv}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2.5 text-xs font-bold hover:border-[var(--border-strong)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--brand-gold)]" />
                  Break-Even CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportBudgetCsv}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2.5 text-xs font-bold hover:border-[var(--border-strong)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--info)]" />
                  Budget vs Actual CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportDailyOpsCsv}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2.5 text-xs font-bold hover:border-[var(--border-strong)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--primary)]" />
                  Operasi Harian CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportClvCsv}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2.5 text-xs font-bold hover:border-[var(--border-strong)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--accent-purple)]" />
                  Customer CLV CSV
                </button>
              </div>
            </ReShoesCard>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {pagedReportTypes.map((type) => (
                <ReShoesCard key={type} className="flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-extrabold">{OWNER_REPORT_META[type].title}</h3>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">{OWNER_REPORT_META[type].subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPrintReportType(type)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
                  >
                    <Printer className="h-4 w-4" />
                    Pratinjau &amp; Cetak PDF / Thermal
                  </button>
                </ReShoesCard>
              ))}
            </div>
            <PaginationBar
              currentPage={safeReportPage}
              totalItems={allReportTypes.length}
              pageSize={reportPageSize}
              onPageChange={setReportsPage}
              itemLabel="laporan"
            />
          </div>
        );
      })()}

      {/* SECTION 7: UNIFIED OWNER SETTINGS */}
      {activeSection === 'SETTINGS' && (() => {
        const snapPageSize = 6;
        const safeSnapPage = Math.min(
          Math.max(1, snapshotPage),
          Math.max(1, Math.ceil(state.financialSnapshots.length / snapPageSize))
        );
        const pagedSnapshots = state.financialSnapshots.slice(
          (safeSnapPage - 1) * snapPageSize,
          safeSnapPage * snapPageSize
        );
        return (
        <div className="space-y-3">
          <CompactTabBar
            ariaLabel="Subtab Pengaturan Owner"
            activeTab={settingsSubTab}
            onChange={setSettingsSubTab}
            tabs={[
              { id: 'TARGETS', label: 'Target Keuangan & Kapasitas', icon: <Sliders className="h-3.5 w-3.5" /> },
              { id: 'LOYALTY', label: 'Aturan Loyalty & Tier', icon: <Award className="h-3.5 w-3.5" /> },
              {
                id: 'SNAPSHOTS',
                label: 'Snapshot P&L Terkunci',
                count: state.financialSnapshots.length,
                icon: <Lock className="h-3.5 w-3.5" />,
              },
            ]}
          />
          {settingsSubTab === 'TARGETS' && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* Owner Target Settings */}
          <ReShoesCard className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-[var(--brand-gold)]" />
                <h3 className="text-sm font-extrabold">Target Keuangan Workshop</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTargetRev(state.ownerTarget.targetMonthlyRevenueRp);
                  setTargetCm(state.ownerTarget.targetContributionMarginPct);
                  setTargetOpm(state.ownerTarget.targetOperatingProfitMarginPct);
                  setTargetMaxOpex(state.ownerTarget.maxOpexRatioPct);
                  setTargetModalOpen(true);
                }}
                className="rounded-xl bg-[var(--primary)] px-3 py-1.5 font-bold text-[var(--text-inverted)]"
              >
                Edit Target
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Target Revenue / Bulan</div>
                <div className="font-mono-num font-bold">{formatRupiah(state.ownerTarget.targetMonthlyRevenueRp)}</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Target Contrib. Margin</div>
                <div className="font-mono-num font-bold">{state.ownerTarget.targetContributionMarginPct}%</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Target Operating Margin</div>
                <div className="font-mono-num font-bold">{state.ownerTarget.targetOperatingProfitMarginPct}%</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Batas Maks. Rasio OPEX</div>
                <div className="font-mono-num font-bold">{state.ownerTarget.maxOpexRatioPct}%</div>
              </div>
            </div>
          </ReShoesCard>

          {/* Capacity Configuration */}
          <ReShoesCard className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[var(--info)]" />
                <h3 className="text-sm font-extrabold">Parameter Kapasitas Produksi</h3>
              </div>
              <button
                type="button"
                onClick={() =>
                  void updateCapacityConfig({
                    workHoursPerDay: capWorkHours,
                    workDaysPerWeek: capWorkDays,
                    utilizationTargetPct: capUtilTarget,
                    maxOvertimePct: capMaxOvertime,
                  })
                }
                className="rounded-xl bg-[var(--primary)] px-3 py-1.5 font-bold text-[var(--text-inverted)]"
              >
                Simpan Kapasitas
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold">Jam Kerja / Hari</label>
                <NumericInput min={1} max={24} value={capWorkHours} onChange={setCapWorkHours} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Hari Kerja / Minggu</label>
                <NumericInput min={1} max={7} value={capWorkDays} onChange={setCapWorkDays} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Target Utilisasi (%)</label>
                <NumericInput min={10} max={100} value={capUtilTarget} onChange={setCapUtilTarget} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Toleransi Lembur Maks (%)</label>
                <NumericInput min={0} max={100} value={capMaxOvertime} onChange={setCapMaxOvertime} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
            </div>
          </ReShoesCard>
        </div>
          )}

          {/* Loyalty Rules Config */}
          {settingsSubTab === 'LOYALTY' && (
          <ReShoesCard className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[var(--accent-purple)]" />
                <h3 className="text-sm font-extrabold">Aturan Loyalty Poin &amp; Tier Member</h3>
              </div>
              <button
                type="button"
                onClick={() =>
                  void updateLoyaltyConfig({
                    enabled: loyEnabled,
                    pointsPerRp: Math.max(1000, loyPtsPerRp),
                    rpValuePerPoint: Math.max(0, loyRpPerPt),
                    minSpendForPointsRp: Math.max(0, loyMinSpend),
                    silverMinPoints: Math.max(1, loySilverMin),
                    goldMinPoints: Math.max(1, loyGoldMin),
                    vipMinPoints: Math.max(1, loyVipMin),
                    excludeDiscountedOrders: loyExclDisc,
                  })
                }
                className="rounded-xl bg-[var(--primary)] px-3.5 py-1.5 font-bold text-[var(--text-inverted)]"
              >
                Simpan Aturan Loyalty
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <label className="mb-1 block font-semibold">Rp per 1 Poin</label>
                <NumericInput min={1000} value={loyPtsPerRp} onChange={setLoyPtsPerRp} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Nilai Tukar / Poin (Rp)</label>
                <NumericInput min={0} value={loyRpPerPt} onChange={setLoyRpPerPt} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Min. Order Dapat Poin</label>
                <NumericInput min={0} value={loyMinSpend} onChange={setLoyMinSpend} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Ambang SILVER (pt)</label>
                <NumericInput min={1} value={loySilverMin} onChange={setLoySilverMin} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Ambang GOLD (pt)</label>
                <NumericInput min={1} value={loyGoldMin} onChange={setLoyGoldMin} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Ambang VIP (pt)</label>
                <NumericInput min={1} value={loyVipMin} onChange={setLoyVipMin} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
            </div>
            <div className="flex flex-wrap gap-5 pt-1">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={loyEnabled} onChange={(e) => setLoyEnabled(e.target.checked)} />
                Aktifkan Akumulasi Poin Otomatis saat Pembayaran POS
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={loyExclDisc} onChange={(e) => setLoyExclDisc(e.target.checked)} />
                Kecualikan Order yang Memakai Diskon
              </label>
            </div>
          </ReShoesCard>
          )}

          {/* Locked Snapshots Archive */}
          {settingsSubTab === 'SNAPSHOTS' && (
          <ReShoesCard className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold">Riwayat Snapshot P&amp;L Terkunci ({state.financialSnapshots.length})</h3>
              <button
                type="button"
                onClick={lockFinancialSnapshot}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#101C28] px-3 py-1.5 font-bold text-[#F5C542]"
              >
                <Lock className="h-3.5 w-3.5" />
                Kunci Periode Aktif Sekarang
              </button>
            </div>
            {state.financialSnapshots.length === 0 ? (
              <p className="text-[var(--text-muted)]">Belum ada snapshot dikunci.</p>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {pagedSnapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                    >
                      <div>
                        <div className="font-bold">{snap.periodLabel}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Dikunci oleh {snap.lockedByName} • {formatDateTime(snap.lockedAtMillis)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono-num font-extrabold">{formatRupiah(snap.netProfitRp)}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">Net Profit</div>
                      </div>
                    </div>
                  ))}
                </div>
                <PaginationBar
                  currentPage={safeSnapPage}
                  totalItems={state.financialSnapshots.length}
                  pageSize={snapPageSize}
                  onPageChange={setSnapshotPage}
                  itemLabel="snapshot"
                />
              </div>
            )}
          </ReShoesCard>
          )}
        </div>
        );
      })()}

      {/* Modal Add OPEX */}
      <ModalDialog open={opexModalOpen} onClose={() => setOpexModalOpen(false)} title="Catat Biaya Operasional (OPEX)">
        <form onSubmit={handleSaveOpex} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Tanggal Biaya</label>
              <input
                type="date"
                value={opexDateStr}
                onChange={(e) => setOpexDateStr(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Status</label>
              <select
                value={opexStatus}
                onChange={(e) => setOpexStatus(e.target.value as OpexStatus)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              >
                <option value="APPROVED">Disetujui (Masuk P&amp;L)</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Kategori OPEX</label>
            <select
              value={opexCatCode}
              onChange={(e) => setOpexCatCode(e.target.value as OpexCategoryCode)}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            >
              {OPEX_CATEGORIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Nama Pengeluaran</label>
            <input
              type="text"
              required
              value={opexTitle}
              onChange={(e) => setOpexTitle(e.target.value)}
              placeholder="Misal: Token Listrik Workshop / Iklan Meta"
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Nominal (Rp)</label>
              <NumericInput
                required
                min={0}
                emptyFallback={0}
                value={opexAmount}
                onChange={setOpexAmount}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Metode Bayar</label>
              <select
                value={opexMethod}
                onChange={(e) => setOpexMethod(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              >
                <option value="Transfer Bank">Transfer Bank</option>
                <option value="Tunai Kas">Tunai Kas</option>
                <option value="QRIS / E-Wallet">QRIS / E-Wallet</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Vendor / Penerima (Opsional)</label>
            <input
              type="text"
              value={opexVendor}
              onChange={(e) => setOpexVendor(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-semibold">
              <Upload className="h-3.5 w-3.5" />
              {opexReceiptUrl ? 'Ganti Foto Struk OPEX' : 'Unggah Foto Struk (Opsional)'}
              <input type="file" accept="image/*" onChange={handleOpexReceiptUpload} className="hidden" />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOpexModalOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
            >
              <CheckCircle2 className="h-4 w-4" />
              Simpan OPEX
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal Add Other Financial Entry */}
      <ModalDialog
        open={otherModalOpen}
        onClose={() => setOtherModalOpen(false)}
        title="Catat Pos Non-Operasional / Pajak"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveOtherEntry} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Jenis Transaksi</label>
            <select
              value={otherType}
              onChange={(e) => setOtherType(e.target.value as OtherFinancialType)}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            >
              {(Object.keys(OTHER_FINANCIAL_TYPE_LABELS) as OtherFinancialType[]).map((k) => (
                <option key={k} value={k}>
                  {OTHER_FINANCIAL_TYPE_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Tanggal</label>
              <input
                type="date"
                value={otherDateStr}
                onChange={(e) => setOtherDateStr(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Nominal (Rp)</label>
              <NumericInput
                required
                min={0}
                emptyFallback={0}
                value={otherAmount}
                onChange={setOtherAmount}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Keterangan</label>
            <input
              type="text"
              required
              value={otherTitle}
              onChange={(e) => setOtherTitle(e.target.value)}
              placeholder="Misal: PPh Final UMKM 0.5% / Bunga Bank"
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOtherModalOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
            >
              Simpan
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal Target Owner */}
      <ModalDialog
        open={targetModalOpen}
        onClose={() => setTargetModalOpen(false)}
        title="Atur Target Keuangan Owner"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveTarget} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Target Pendapatan Bulanan (Rp)</label>
            <NumericInput
              min={0}
              emptyFallback={0}
              value={targetRev}
              onChange={setTargetRev}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Target Contribution Margin (%)</label>
            <NumericInput
              min={0}
              max={100}
              allowDecimal
              emptyFallback={0}
              value={targetCm}
              onChange={setTargetCm}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Target Operating Profit Margin (%)</label>
            <NumericInput
              min={0}
              max={100}
              allowDecimal
              emptyFallback={0}
              value={targetOpm}
              onChange={setTargetOpm}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Batas Maksimal Rasio OPEX (%)</label>
            <NumericInput
              min={0}
              max={100}
              allowDecimal
              emptyFallback={0}
              value={targetMaxOpex}
              onChange={setTargetMaxOpex}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTargetModalOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
            >
              Simpan Target
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Printable Executive Report Modal */}
      <PrintableDocumentModal
        open={Boolean(printReportType)}
        onClose={() => setPrintReportType(null)}
        title={printReportType ? OWNER_REPORT_META[printReportType].title : 'Laporan Owner'}
        printerSettings={state.printerSettings}
        thermalText={
          printReportType
            ? [
                (state.settings.shopName || 'RESHOES BANJARBARU').toUpperCase(),
                OWNER_REPORT_META[printReportType].title.toUpperCase(),
                `Periode : ${win.label}`,
                '--------------------------------',
                `Revenue : ${formatRupiah(cur.recognizedRevenueRp)}`,
                `Kontrib : ${formatRupiah(cur.contributionProfitRp)}`,
                `OPEX    : -${formatRupiah(cur.totalOpexRp)}`,
                `EBIT    : ${formatRupiah(cur.operatingProfitRp)}`,
                `TOTAL NET: ${formatRupiah(cur.netProfitRp)}`,
                '--------------------------------',
                ownerAnalytics.narrative.executiveSummary,
              ].join('\n')
            : undefined
        }
      >
        {printReportType && (
          <div className="space-y-5 text-xs text-slate-900">
            <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
              <div>
                <h1 className="text-lg font-extrabold">{state.settings.shopName || 'ReShoes Banjarbaru'}</h1>
                <p className="text-sm font-bold">{OWNER_REPORT_META[printReportType].title}</p>
                <p className="text-slate-500">Periode: {win.label}</p>
              </div>
              <div className="text-right text-[11px] text-slate-500">
                <div>Dicetak: {formatDateTime(renderTimestamp)}</div>
                <div>Pembanding: {win.prevLabel}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-4">
              <div>
                <div className="text-[10px] text-slate-500">Pendapatan Diakui</div>
                <div className="font-mono-num font-extrabold">{formatRupiah(cur.recognizedRevenueRp)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Contribution Profit</div>
                <div className="font-mono-num font-extrabold">{formatRupiah(cur.contributionProfitRp)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">OPEX Approved</div>
                <div className="font-mono-num font-extrabold">{formatRupiah(cur.totalOpexRp)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Laba Bersih</div>
                <div className="font-mono-num font-extrabold">{formatRupiah(cur.netProfitRp)}</div>
              </div>
            </div>

            <div>
              <h2 className="mb-1 font-extrabold">Ringkasan Eksekutif</h2>
              <p className="leading-relaxed text-slate-700">{ownerAnalytics.narrative.executiveSummary}</p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-100 text-left">
                    <th className="p-2">Pos Laporan Laba Rugi</th>
                    <th className="p-2 text-right">Periode Aktif</th>
                    <th className="p-2 text-right">Periode Sebelumnya</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="p-2">Pendapatan Diakui</td>
                    <td className="font-mono-num p-2 text-right">{formatRupiah(cur.recognizedRevenueRp)}</td>
                    <td className="font-mono-num p-2 text-right">{formatRupiah(prev.recognizedRevenueRp)}</td>
                  </tr>
                  <tr>
                    <td className="p-2">Biaya Bahan + Upah Teknisi QC</td>
                    <td className="font-mono-num p-2 text-right">-{formatRupiah(cur.totalDirectCostsRp)}</td>
                    <td className="font-mono-num p-2 text-right">-{formatRupiah(prev.totalDirectCostsRp)}</td>
                  </tr>
                  <tr className="font-bold">
                    <td className="p-2">Contribution Profit</td>
                    <td className="font-mono-num p-2 text-right">{formatRupiah(cur.contributionProfitRp)}</td>
                    <td className="font-mono-num p-2 text-right">{formatRupiah(prev.contributionProfitRp)}</td>
                  </tr>
                  <tr>
                    <td className="p-2">Total OPEX Approved</td>
                    <td className="font-mono-num p-2 text-right">-{formatRupiah(cur.totalOpexRp)}</td>
                    <td className="font-mono-num p-2 text-right">-{formatRupiah(prev.totalOpexRp)}</td>
                  </tr>
                  <tr className="font-bold">
                    <td className="p-2">Operating Profit (EBIT)</td>
                    <td className="font-mono-num p-2 text-right">{formatRupiah(cur.operatingProfitRp)}</td>
                    <td className="font-mono-num p-2 text-right">{formatRupiah(prev.operatingProfitRp)}</td>
                  </tr>
                  <tr className="bg-slate-900 font-extrabold text-amber-300">
                    <td className="p-2">Laba Bersih (Net Profit)</td>
                    <td className="font-mono-num p-2 text-right">{formatRupiah(cur.netProfitRp)}</td>
                    <td className="font-mono-num p-2 text-right">{formatRupiah(prev.netProfitRp)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {ownerAnalytics.serviceProfitability.length > 0 && (
              <div>
                <h2 className="mb-1.5 font-extrabold">Profitabilitas per Layanan</h2>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[460px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-300 bg-slate-100 text-left">
                        <th className="p-2">Layanan</th>
                        <th className="p-2 text-right">Pasang</th>
                        <th className="p-2 text-right">Revenue</th>
                        <th className="p-2 text-right">Kontribusi</th>
                        <th className="p-2 text-right">Margin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {ownerAnalytics.serviceProfitability.map((s) => (
                        <tr key={s.serviceName}>
                          <td className="p-2">{s.serviceName}</td>
                          <td className="font-mono-num p-2 text-right">{s.completedPairs}</td>
                          <td className="font-mono-num p-2 text-right">{formatRupiah(s.revenueRp)}</td>
                          <td className="font-mono-num p-2 text-right">{formatRupiah(s.contributionProfitRp)}</td>
                          <td className="font-mono-num p-2 text-right">{formatPercentOrNa(s.contributionMarginPct)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </PrintableDocumentModal>

      <FullScreenPhotoModal
        imageUrl={previewPhotoUrl}
        caption="Struk / Bukti OPEX"
        onClose={() => setPreviewPhotoUrl(null)}
      />
    </div>
  );
};
