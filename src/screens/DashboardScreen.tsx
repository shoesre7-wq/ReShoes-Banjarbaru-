import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowUpRight,
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  ClipboardList,
  Coffee,
  DollarSign,
  FileSpreadsheet,
  FileText,
  Layers,
  ListChecks,
  LockOpen,
  MapPin,
  Package,
  PackageCheck,
  PauseCircle,
  Printer,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  TrendingUp,
  UserSquare2,
  Users,
  Wallet,
  Workflow,
} from 'lucide-react';
import { buildHrisAnalytics, createDefaultAttendanceSettings, formatDateYmd, formatMonthKey } from '../domain/hrisAttendanceEngine';
import { computeKasDapurLedgerState, createDefaultKasDapurSettings } from '../domain/kasDapurEngine';
import {
  CompactTabBar,
  KpiMetricCard,
  ReShoesCard,
  ResponsiveSvgChart,
  SectionHeader,
  StatusBadge,
  getStatusToneAndLabel,
} from '../components/SharedComponents';
import { useReShoes } from '../store/ReShoesContext';
import {
  APP_ROLE_LABELS,
  AppScreenId,
  ORDER_ENTITY_TYPE_LABELS,
  SERVICE_CODE_LABELS,
  ServiceCode,
} from '../types/models';
import {
  currentPeriodMonth,
  formatCompactNotificationTime,
  formatCompactRupiah,
  formatLiveCountdown,
  formatRupiah,
  setPendingOrdersFilter,
} from '../utils/formatters';

export const DashboardScreen: React.FC = () => {
  const {
    state,
    activeMember,
    activeTechnician,
    isManager,
    isOwner,
    setCurrentScreen,
    ownerAnalytics,
  } = useReShoes();

  const [dashTab, setDashTab] = useState<'RINGKASAN' | 'MODUL' | 'ANALITIK' | 'KAPASITAS' | 'AKTIVITAS'>('RINGKASAN');
  const [chartMetricMode, setChartMetricMode] = useState<'REVENUE' | 'VOLUME'>('REVENUE');
  const [chartVisualType, setChartVisualType] = useState<'bar' | 'line'>('bar');

  const currentMonth = currentPeriodMonth();
  const nonArchivedOrders = useMemo(() => state.orders.filter((o) => !o.archived), [state.orders]);
  const newOrders = useMemo(() => nonArchivedOrders.filter((o) => o.status === 'OPEN'), [nonArchivedOrders]);
  const activeOrders = useMemo(() => nonArchivedOrders.filter((o) => o.status !== 'COMPLETED'), [nonArchivedOrders]);
  const completedReadyOrders = useMemo(
    () => nonArchivedOrders.filter((o) => o.status === 'COMPLETED'),
    [nonArchivedOrders]
  );

  const activeShoes = useMemo(() => state.shoes.filter((s) => !s.archived && s.status !== 'COMPLETED'), [state.shoes]);
  const readyStages = useMemo(
    () => state.assignments.filter((a) => !a.archived && a.status === 'READY'),
    [state.assignments]
  );
  const waitingStages = useMemo(
    () => state.assignments.filter((a) => !a.archived && (a.status === 'READY' || a.status === 'WAITING')),
    [state.assignments]
  );
  const pendingQcStages = useMemo(
    () => state.assignments.filter((a) => !a.archived && a.status === 'PENDING_QC'),
    [state.assignments]
  );
  const activeTechStages = useMemo(
    () =>
      state.assignments.filter(
        (a) =>
          !a.archived &&
          (a.status === 'CLAIMED' || a.status === 'IN_PROGRESS' || a.status === 'REWORK') &&
          (!activeTechnician || a.technicianId === activeTechnician.id)
      ),
    [activeTechnician, state.assignments]
  );

  const myMonthEarnings = useMemo(
    () =>
      state.earnings
        .filter((e) => e.periodMonth === currentMonth && (!activeTechnician || e.technicianId === activeTechnician.id))
        .reduce((sum, e) => sum + e.amountRp, 0),
    [activeTechnician, currentMonth, state.earnings]
  );

  const monthCashRevenueRp = useMemo(
    () =>
      nonArchivedOrders
        .filter((o) => new Date(o.createdAt).toISOString().slice(0, 7) === currentMonth)
        .reduce((sum, o) => sum + Math.max(0, o.amountPaidRp), 0),
    [currentMonth, nonArchivedOrders]
  );

  const lowStockCount = useMemo(
    () => state.inventoryItems.filter((i) => i.active && i.currentStock <= i.reorderLevel).length,
    [state.inventoryItems]
  );
  const pendingHoldRequests = useMemo(
    () => state.holdRequests.filter((hr) => hr.status === 'PENDING'),
    [state.holdRequests]
  );
  const transitionFlagCount = useMemo(() => activeShoes.filter((s) => s.stageTransitionFlag).length, [activeShoes]);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const todayBounds = useMemo(() => {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const startMs = start.getTime();
    return { startMs, endMs: startMs + 86_400_000 };
  }, [now]);

  const dueTodayStats = useMemo(() => {
    let overdue = 0;
    let dueToday = 0;
    for (const s of activeShoes) {
      if (!s.deadlineMillis) continue;
      if (s.deadlineMillis < todayBounds.startMs) overdue += 1;
      else if (s.deadlineMillis < todayBounds.endMs) dueToday += 1;
    }
    return { overdue, dueToday, total: overdue + dueToday };
  }, [activeShoes, todayBounds]);

  const todayCashInRp = useMemo(() => {
    const txsToday = (state.paymentTransactions || []).filter((tx) => {
      const ts = tx.paymentDateMillis || tx.createdAt;
      return ts >= todayBounds.startMs && ts < todayBounds.endMs;
    });
    if (txsToday.length > 0) {
      return txsToday.reduce((sum, tx) => sum + (tx.amountRp || 0), 0);
    }
    return nonArchivedOrders
      .filter((o) => o.createdAt >= todayBounds.startMs && o.createdAt < todayBounds.endMs)
      .reduce((sum, o) => sum + Math.max(0, o.amountPaidRp), 0);
  }, [nonArchivedOrders, state.paymentTransactions, todayBounds]);

  const readyPickupUnpaidCount = useMemo(
    () => completedReadyOrders.filter((o) => o.totalBillRp - o.amountPaidRp > 0).length,
    [completedReadyOrders]
  );

  const deadlineAlerts = useMemo(
    () =>
      activeShoes.reduce(
        (acc, s) => {
          const info = formatLiveCountdown(
            s.deadlineMillis,
            now,
            s.queueStatus,
            state.settings.deadlineWarningHours,
            state.settings.deadlineCriticalHours,
            false,
            state.settings.slaIncludeHoldTime,
            state.settings.deadlineNearHours
          );
          if (info.urgency === 'OVERDUE') acc.overdue += 1;
          else if (info.urgency === 'CRITICAL') acc.critical += 1;
          else if (info.urgency === 'NEAR_DEADLINE') acc.nearDeadline += 1;
          return acc;
        },
        { overdue: 0, critical: 0, nearDeadline: 0 }
      ),
    [
      activeShoes,
      now,
      state.settings.deadlineCriticalHours,
      state.settings.deadlineNearHours,
      state.settings.deadlineWarningHours,
      state.settings.slaIncludeHoldTime,
    ]
  );

  const waitingStageBubbles = useMemo(() => {
    const map = new Map<string, number>();
    waitingStages.forEach((a) => {
      map.set(a.stageName, (map.get(a.stageName) ?? 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [waitingStages]);

  const waitingByServiceCounts = useMemo(
    () =>
      (Object.keys(SERVICE_CODE_LABELS) as ServiceCode[])
        .map((code) => ({
          code,
          label: SERVICE_CODE_LABELS[code],
          count: waitingStages.filter((a) => a.requiredSkill === code).length,
        }))
        .filter((item) => item.count > 0),
    [waitingStages]
  );

  const recentActivities = useMemo(() => {
    if (state.auditLogs.length > 0) {
      return state.auditLogs.slice(0, 5);
    }
    return [];
  }, [state.auditLogs]);

  const quickActions = useMemo(() => {
    const allQuickActions: Array<{
      id: AppScreenId;
      title: string;
      subtitle: string;
      icon: React.ReactNode;
      ownerOnly?: boolean;
      managerOnly?: boolean;
    }> = [
      {
        id: 'orders',
        title: 'Order & POS',
        subtitle: 'Input order, DP & cetak nota',
        icon: <ShoppingBag className="h-4 w-4" />,
        managerOnly: true,
      },
      {
        id: 'production_queue',
        title: 'Antrean Produksi',
        subtitle: `${readyStages.length} siap diklaim • ${transitionFlagCount} transisi`,
        icon: <ListChecks className="h-4 w-4" />,
      },
      {
        id: 'production_control_center',
        title: 'Control Center',
        subtitle:
          pendingHoldRequests.length > 0
            ? `${pendingHoldRequests.length} hold menunggu review`
            : 'Monitor tahap, override & hold',
        icon: <SlidersHorizontal className="h-4 w-4" />,
        managerOnly: true,
      },
      {
        id: 'qc',
        title: 'Quality Control',
        subtitle: `${pendingQcStages.length} tahap menunggu inspeksi`,
        icon: <CheckCircle2 className="h-4 w-4" />,
        managerOnly: true,
      },
      {
        id: 'customers',
        title: 'Database Customer',
        subtitle: `${state.customers.length} pelanggan terdaftar`,
        icon: <UserSquare2 className="h-4 w-4" />,
        managerOnly: true,
      },
      {
        id: 'partners',
        title: 'Mitra B2B / Reseller',
        subtitle: `${state.partners.filter((p) => p.status === 'ACTIVE').length} mitra aktif`,
        icon: <Building2 className="h-4 w-4" />,
        managerOnly: true,
      },
      {
        id: 'services',
        title: 'Master Layanan',
        subtitle: 'Katalog POS & template upah',
        icon: <Layers className="h-4 w-4" />,
        managerOnly: true,
      },
      {
        id: 'inventory',
        title: 'Persediaan Bahan',
        subtitle: lowStockCount > 0 ? `${lowStockCount} SKU perlu reorder` : 'Stok & konsumsi per pasang',
        icon: <Package className="h-4 w-4" />,
        managerOnly: true,
      },
      {
        id: 'technicians',
        title: 'Tim Teknisi',
        subtitle: 'Level, skill & QC pass rate',
        icon: <Users className="h-4 w-4" />,
        managerOnly: true,
      },
      {
        id: 'pos_printer_wa',
        title: 'Printer & WhatsApp',
        subtitle: 'Thermal 58/80mm & template WA',
        icon: <Printer className="h-4 w-4" />,
        managerOnly: true,
      },
      {
        id: 'payroll_summary',
        title: 'Ringkasan Payroll',
        subtitle: 'Edit, reset & transfer gaji',
        icon: <DollarSign className="h-4 w-4" />,
        managerOnly: true,
      },
      {
        id: 'reports',
        title: 'Laporan PDF',
        subtitle: 'Harian, mingguan & bulanan',
        icon: <FileText className="h-4 w-4" />,
        managerOnly: true,
      },
      {
        id: 'archive',
        title: 'Arsip & Reset',
        subtitle: 'Arsip 2 bulanan & reset',
        icon: <Archive className="h-4 w-4" />,
        managerOnly: true,
      },
      {
        id: 'owner_financial_center',
        title: 'Owner Financial Center',
        subtitle: 'Laba rugi & analitik owner',
        icon: <BarChart3 className="h-4 w-4" />,
        ownerOnly: true,
      },
      {
        id: 'absensi_saya',
        title: 'Absensi GPS Saya',
        subtitle: 'Check-in live & izin/cuti',
        icon: <MapPin className="h-4 w-4 text-emerald-500" />,
      },
      {
        id: 'hr_management',
        title: 'HRIS & GPS Center',
        subtitle: 'Kehadiran, shift & denda',
        icon: <Users className="h-4 w-4 text-sky-500" />,
        managerOnly: true,
      },
      {
        id: 'kas_dapur',
        title: 'Kas Dapur',
        subtitle: 'Saldo internal & belanja pantry',
        icon: <Coffee className="h-4 w-4 text-amber-500" />,
      },
      {
        id: 'report_center',
        title: 'Pusat Ekspor Laporan',
        subtitle: 'PDF, Excel & CSV terpadu',
        icon: <FileSpreadsheet className="h-4 w-4 text-purple-500" />,
        managerOnly: true,
      },
      {
        id: 'audit_profile',
        title: 'Akun & Audit',
        subtitle: 'SLA, upah, Google & log',
        icon: <ShieldCheck className="h-4 w-4" />,
      },
    ];

    return allQuickActions.filter((a) => {
      if (a.ownerOnly && !isOwner) return false;
      if (a.managerOnly && !isManager) return false;
      return true;
    });
  }, [
    isManager,
    isOwner,
    lowStockCount,
    pendingHoldRequests.length,
    pendingQcStages.length,
    readyStages.length,
    state.customers.length,
    state.partners,
    transitionFlagCount,
  ]);

  const totalRevenueValue = isOwner
    ? formatCompactRupiah(ownerAnalytics.current.recognizedRevenueRp)
    : isManager
      ? formatCompactRupiah(monthCashRevenueRp)
      : formatCompactRupiah(myMonthEarnings);

  const totalRevenueSubtitle = isOwner
    ? `Laba ${formatCompactRupiah(ownerAnalytics.current.netProfitRp)}`
    : isManager
      ? 'Kas masuk bulan ini'
      : 'Upah saya bulan ini';

  // 10-Day Trend Data for Modern Visual Chart
  const dailyTrendChartData = useMemo(() => {
    const daysCount = 10;
    const msPerDay = 86_400_000;
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const baseMs = todayStart.getTime();

    const buckets: Array<{
      label: string;
      revenueRp: number;
      cashInRp: number;
      pairsIn: number;
      pairsDone: number;
    }> = [];

    for (let i = daysCount - 1; i >= 0; i -= 1) {
      const startMs = baseMs - i * msPerDay;
      const endMs = startMs + msPerDay;
      const d = new Date(startMs);
      const label = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });

      let revenueRp = 0;
      let cashInRp = 0;
      let pairsIn = 0;
      for (const order of nonArchivedOrders) {
        if (order.createdAt >= startMs && order.createdAt < endMs) {
          revenueRp += Math.max(0, order.totalBillRp);
          cashInRp += Math.max(0, order.amountPaidRp);
          pairsIn += Math.max(0, order.totalShoes);
        }
      }

      let pairsDone = 0;
      for (const shoe of state.shoes) {
        if (!shoe.archived && shoe.status === 'COMPLETED' && shoe.updatedAt >= startMs && shoe.updatedAt < endMs) {
          pairsDone += 1;
        }
      }

      buckets.push({
        label,
        revenueRp,
        cashInRp,
        pairsIn,
        pairsDone,
      });
    }

    return buckets;
  }, [nonArchivedOrders, now, state.shoes]);

  // 5 Isolated FIFO Service Line Visual Pipeline Metrics
  const fifoPipelineMetrics = useMemo(() => {
    const palette: Record<ServiceCode, string> = {
      REGLUE: '#F5C744',
      DEEP_CLEAN: '#38BDF8',
      REPAINT: '#A78BFA',
      UNYELLOWING: '#22C55E',
      SWAP_SOLE: '#F97316',
    };
    const codes: ServiceCode[] = ['REGLUE', 'DEEP_CLEAN', 'REPAINT', 'UNYELLOWING', 'SWAP_SOLE'];
    return codes.map((code) => {
      const shoesInLine = state.shoes.filter((s) => !s.archived && s.serviceCode === code);
      const completedCount = shoesInLine.filter((s) => s.status === 'COMPLETED').length;
      const openAssignments = state.assignments.filter(
        (a) =>
          !a.archived &&
          a.serviceCode === code &&
          (a.status === 'READY' || a.status === 'CLAIMED' || a.status === 'IN_PROGRESS' || a.status === 'PENDING_QC')
      ).length;
      const waitingQueueCount = state.assignments.filter(
        (a) => !a.archived && a.serviceCode === code && a.status === 'WAITING'
      ).length;
      const effectiveOpenSlots = Math.min(5, openAssignments);
      const slotLoadPct = Math.min(100, Math.round((effectiveOpenSlots / 5) * 100));

      return {
        code,
        label: SERVICE_CODE_LABELS[code],
        color: palette[code],
        totalPairs: shoesInLine.length,
        openSlots: effectiveOpenSlots,
        waitingCount: waitingQueueCount,
        completedCount,
        slotLoadPct,
      };
    });
  }, [state.assignments, state.shoes]);

  // Service Mix Donut Chart Data
  const serviceMixDonutData = useMemo(
    () =>
      fifoPipelineMetrics.map((line) => ({
        label: line.label,
        value: line.totalPairs,
        color: line.color,
      })),
    [fifoPipelineMetrics]
  );

  // Operational Health & SLA Gauges
  const operationalGauges = useMemo(() => {
    const totalQc = state.qcInspections.length;
    const passedQc = state.qcInspections.filter((q) => q.result === 'APPROVED').length;
    const qcYieldPct = totalQc > 0 ? Math.round((passedQc / totalQc) * 100) : 100;

    const totalActiveShoes = activeShoes.length;
    const onTimeShoes = Math.max(0, totalActiveShoes - deadlineAlerts.overdue);
    const slaHealthPct = totalActiveShoes > 0 ? Math.round((onTimeShoes / totalActiveShoes) * 100) : 100;

    const activeTechsCount = state.technicians.filter((t) => t.active).length;
    const totalMaxCapacity = Math.max(1, activeTechsCount * 3);
    const busyAssignmentsCount = state.assignments.filter(
      (a) => !a.archived && (a.status === 'CLAIMED' || a.status === 'IN_PROGRESS' || a.status === 'REWORK')
    ).length;
    const techUtilizationPct = Math.min(100, Math.round((busyAssignmentsCount / totalMaxCapacity) * 100));

    const activeSkus = state.inventoryItems.filter((i) => i.active).length;
    const healthySkus = Math.max(0, activeSkus - lowStockCount);
    const inventoryHealthPct = activeSkus > 0 ? Math.round((healthySkus / activeSkus) * 100) : 100;

    return {
      qcYieldPct,
      totalQc,
      slaHealthPct,
      onTimeShoes,
      totalActiveShoes,
      techUtilizationPct,
      busyAssignmentsCount,
      activeTechsCount,
      inventoryHealthPct,
      healthySkus,
      activeSkus,
    };
  }, [
    activeShoes.length,
    deadlineAlerts.overdue,
    lowStockCount,
    state.assignments,
    state.inventoryItems,
    state.qcInspections,
    state.technicians,
  ]);

  const operationalFinancialMetrics = useMemo(() => {
    const lockedCount = state.assignments.filter((a) => !a.archived && a.status === 'LOCKED').length;
    const waitingCount = state.assignments.filter((a) => !a.archived && a.status === 'WAITING').length;
    const heldCount = activeShoes.filter((s) => s.queueStatus === 'HOLD' || s.queueStatus === 'BLOCKED').length;
    const monthOrders = nonArchivedOrders.filter(
      (o) => new Date(o.createdAt).toISOString().slice(0, 7) === currentMonth
    );
    const monthBillingRp = monthOrders.reduce((sum, o) => sum + Math.max(0, o.totalBillRp), 0);
    const totalReceivablesRp = nonArchivedOrders.reduce(
      (sum, o) => sum + Math.max(0, o.totalBillRp - o.amountPaidRp),
      0
    );
    const unpaidOrdersCount = nonArchivedOrders.filter((o) => o.totalBillRp - o.amountPaidRp > 0).length;
    const collectionRatePct =
      monthBillingRp > 0 ? Math.min(100, Math.round((monthCashRevenueRp / monthBillingRp) * 100)) : 100;
    const monthWagesRp = state.earnings
      .filter((e) => e.periodMonth === currentMonth)
      .reduce((sum, e) => sum + e.amountRp, 0);
    const monthOpexRp = state.operatingExpenses
      .filter(
        (op) =>
          op.status === 'APPROVED' &&
          new Date(op.expenseDateMillis).toISOString().slice(0, 7) === currentMonth
      )
      .reduce((sum, op) => sum + op.amountRp, 0);
    const myCompletedStagesMonth = state.earnings.filter(
      (e) => e.periodMonth === currentMonth && (!activeTechnician || e.technicianId === activeTechnician.id)
    ).length;

    return {
      lockedCount,
      waitingCount,
      heldCount,
      monthBillingRp,
      totalReceivablesRp,
      unpaidOrdersCount,
      collectionRatePct,
      monthWagesRp,
      monthOpexRp,
      myCompletedStagesMonth,
    };
  }, [
    activeShoes,
    activeTechnician,
    currentMonth,
    monthCashRevenueRp,
    nonArchivedOrders,
    state.assignments,
    state.earnings,
    state.operatingExpenses,
  ]);

  const analyticsCurrent = ownerAnalytics.current;
  const analyticsTarget = ownerAnalytics.target;

  // Structured Operational & Financial Analysis + Action Recommendation Labels
  const executiveOperationalAnalysis = useMemo(() => {
    const reglueLine = fifoPipelineMetrics.find((m) => m.code === 'REGLUE');
    const reglueOpen = reglueLine?.openSlots ?? 0;
    const reglueWait = reglueLine?.waitingCount ?? 0;
    const totalOpenFifo = fifoPipelineMetrics.reduce((sum, item) => sum + item.openSlots, 0);
    const totalWaitingFifo = fifoPipelineMetrics.reduce((sum, item) => sum + item.waitingCount, 0);
    const busiestLine = [...fifoPipelineMetrics].sort(
      (a, b) => b.openSlots + b.waitingCount - (a.openSlots + a.waitingCount)
    )[0];

    const operationalSummary =
      nonArchivedOrders.length > 0
        ? `Workshop mengelola ${nonArchivedOrders.length} order aktif & selesai (${activeOrders.length} diproses, ${completedReadyOrders.length} siap serah terima) dengan ${activeShoes.length} pasang sepatu di lantai produksi. Kapasitas 5 jalur layanan terisi ${totalOpenFifo}/25 slot aktif (${totalWaitingFifo} pasang waiting list, ${operationalFinancialMetrics.lockedCount} tahap terkunci menunggu giliran), dipimpin jalur ${busiestLine ? busiestLine.label : 'Reglue'} (${reglueOpen}/5 slot aktif, ${reglueWait} antre). Tingkat ketepatan SLA berada di ${operationalGauges.slaHealthPct}% dan kelulusan QC pertama tercatat ${operationalGauges.qcYieldPct}% (${pendingQcStages.length} menunggu QC).`
        : `Meja produksi saat ini bersih dengan ${operationalGauges.activeTechsCount} teknisi aktif dan tingkat kesiapan SLA ${operationalGauges.slaHealthPct}%. Kapasitas 5 jalur layanan masih terbuka penuh (0/25 slot terisi), siap menerima order masuk untuk langsung dialokasikan ke antrean pengerjaan.`;

    let financialSummary: string;
    if (isOwner) {
      const c = analyticsCurrent;
      const opexPctText =
        c.opexRatioPct !== null ? `${Math.round(c.opexRatioPct)}% dari omzet` : 'belum ada rasio OPEX';
      financialSummary = `Pendapatan diakui periode aktif mencapai ${formatRupiah(c.recognizedRevenueRp)} dengan kas masuk bulan ini ${formatRupiah(monthCashRevenueRp)} (tingkat penagihan ${operationalFinancialMetrics.collectionRatePct}% dari tagihan ${formatRupiah(operationalFinancialMetrics.monthBillingRp)}) dan piutang berjalan ${formatRupiah(operationalFinancialMetrics.totalReceivablesRp)}. Beban langsung bahan ${formatRupiah(c.directMaterialCostRp)}, upah teknisi disetujui ${formatRupiah(c.approvedTechnicianWagesRp)}, serta OPEX ${formatRupiah(c.totalOpexRp)} (${opexPctText}) menghasilkan laba bersih ${formatRupiah(c.netProfitRp)}.`;
    } else if (isManager) {
      financialSummary = `Tagihan order bulan berjalan mencapai ${formatRupiah(operationalFinancialMetrics.monthBillingRp)} dengan kas masuk terverifikasi ${formatRupiah(monthCashRevenueRp)} (${operationalFinancialMetrics.collectionRatePct}% tertagih) dan sisa piutang pelanggan ${formatRupiah(operationalFinancialMetrics.totalReceivablesRp)} (${operationalFinancialMetrics.unpaidOrdersCount} order belum lunas). Upah teknisi yang diterbitkan bulan ini sebesar ${formatRupiah(operationalFinancialMetrics.monthWagesRp)} dengan pengeluaran operasional tercatat ${formatRupiah(operationalFinancialMetrics.monthOpexRp)}.`;
    } else {
      const readyPotentialRp = readyStages.reduce((sum, s) => sum + s.wageSnapshotRp, 0);
      financialSummary = `Akumulasi upah Anda bulan ini tercatat ${formatRupiah(myMonthEarnings)} dari ${operationalFinancialMetrics.myCompletedStagesMonth} tahapan lulus QC, dengan ${activeTechStages.length} tugas sedang aktif dikerjakan. Di papan antrean saat ini terdapat ${readyStages.length} tahapan siap ambil dengan potensi total upah ${formatRupiah(readyPotentialRp)}.`;
    }

    type ActionLabelTone = 'error' | 'warning' | 'gold' | 'info' | 'success';
    const recommendationLabels: Array<{
      id: string;
      tag: string;
      label: string;
      tone: ActionLabelTone;
      targetScreen: AppScreenId;
    }> = [];

    if (deadlineAlerts.overdue > 0 || deadlineAlerts.critical > 0 || deadlineAlerts.nearDeadline > 0) {
      recommendationLabels.push({
        id: 'sla_overdue',
        tag: 'Prioritas SLA',
        label:
          deadlineAlerts.overdue > 0
            ? `Tuntaskan ${deadlineAlerts.overdue} Sepatu Lewat Deadline`
            : deadlineAlerts.critical > 0
            ? `Tuntaskan ${deadlineAlerts.critical} Sepatu Deadline`
            : `Pantau ${deadlineAlerts.nearDeadline} Sepatu Mendekati Deadline`,
        tone: deadlineAlerts.overdue > 0 || deadlineAlerts.critical > 0 ? 'error' : 'warning',
        targetScreen: isManager ? 'production_control_center' : 'production_queue',
      });
    }

    if (pendingQcStages.length > 0) {
      recommendationLabels.push({
        id: 'qc_pending',
        tag: 'Inspeksi QC',
        label: `Verifikasi ${pendingQcStages.length} Tahapan Menunggu QC`,
        tone: 'warning',
        targetScreen: isManager ? 'qc' : 'tasks',
      });
    }

    if (isOwner && (operationalFinancialMetrics.lockedCount > 0 || operationalFinancialMetrics.waitingCount > 0 || operationalFinancialMetrics.heldCount > 0)) {
      const totalLocked =
        operationalFinancialMetrics.lockedCount +
        operationalFinancialMetrics.waitingCount +
        operationalFinancialMetrics.heldCount;
      recommendationLabels.push({
        id: 'owner_unlock',
        tag: 'Hak Owner',
        label: `Buka Kunci ${totalLocked} Antrean Terkunci/Hold`,
        tone: 'gold',
        targetScreen: 'production_queue',
      });
    } else if (isManager && (pendingHoldRequests.length > 0 || operationalFinancialMetrics.heldCount > 0)) {
      recommendationLabels.push({
        id: 'hold_review',
        tag: 'Antrean Hold',
        label: `Tinjau ${pendingHoldRequests.length + operationalFinancialMetrics.heldCount} Pengajuan/Status Hold`,
        tone: 'warning',
        targetScreen: 'production_control_center',
      });
    }

    if (isManager && operationalFinancialMetrics.totalReceivablesRp > 0) {
      recommendationLabels.push({
        id: 'receivables',
        tag: 'Tagihan',
        label: `Follow-up Piutang ${formatCompactRupiah(operationalFinancialMetrics.totalReceivablesRp)}`,
        tone: 'info',
        targetScreen: 'orders',
      });
    }

    if (isManager && lowStockCount > 0) {
      recommendationLabels.push({
        id: 'low_stock',
        tag: 'Material',
        label: `Reorder ${lowStockCount} SKU Bahan Menipis`,
        tone: 'warning',
        targetScreen: 'inventory',
      });
    }

    if (
      isOwner &&
      analyticsCurrent.opexRatioPct !== null &&
      analyticsCurrent.opexRatioPct > analyticsTarget.maxOpexRatioPct
    ) {
      recommendationLabels.push({
        id: 'opex_ratio',
        tag: 'Efisiensi OPEX',
        label: `Kendalikan Rasio OPEX (${Math.round(analyticsCurrent.opexRatioPct)}% > ${analyticsTarget.maxOpexRatioPct}%)`,
        tone: 'error',
        targetScreen: 'owner_financial_center',
      });
    }

    if (totalOpenFifo < 20) {
      recommendationLabels.push({
        id: 'growth_promo',
        tag: 'Pertumbuhan',
        label:
          completedReadyOrders.length > 0 && isManager
            ? `Serahkan ${completedReadyOrders.length} Order Selesai & Dorong Reglue`
            : 'Optimalkan Paket Reglue & Deep Clean',
        tone: 'success',
        targetScreen: isOwner ? 'owner_marketing' : isManager ? 'orders' : 'production_queue',
      });
    } else {
      recommendationLabels.push({
        id: 'fifo_rotation',
        tag: 'Kapasitas Padat',
        label: `Jaga Rotasi 5 Jalur (${totalOpenFifo}/25 Slot Aktif)`,
        tone: 'info',
        targetScreen: 'production_queue',
      });
    }

    return {
      operationalSummary,
      financialSummary,
      recommendationLabels,
    };
  }, [
    activeOrders.length,
    activeShoes.length,
    activeTechStages.length,
    completedReadyOrders.length,
    deadlineAlerts.critical,
    deadlineAlerts.nearDeadline,
    deadlineAlerts.overdue,
    fifoPipelineMetrics,
    isManager,
    isOwner,
    lowStockCount,
    monthCashRevenueRp,
    myMonthEarnings,
    nonArchivedOrders.length,
    operationalFinancialMetrics,
    operationalGauges.activeTechsCount,
    operationalGauges.qcYieldPct,
    operationalGauges.slaHealthPct,
    analyticsCurrent,
    analyticsTarget,
    pendingHoldRequests.length,
    pendingQcStages.length,
    readyStages,
  ]);

  const [nowMs] = useState(() => Date.now());

  const hrisQuickSummary = useMemo(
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

  const kasDapurQuickSummary = useMemo(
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

  const myTodayAttendance = useMemo(() => {
    const todayYmd = formatDateYmd(nowMs);
    return (state.attendanceRecords || []).find(
      (r) => r.memberId === activeMember?.id && r.attendanceDate === todayYmd,
    );
  }, [nowMs, state.attendanceRecords, activeMember?.id]);

  return (
    <div className="space-y-3">
      {/* Compact Brand Header Banner */}
      <div className="bento-hero-glow relative overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[#031827] p-3.5 text-white sm:p-4">
        <img
          src="/images/hero-workshop.jpg"
          alt="Workshop ReShoes Banjarbaru"
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover opacity-15"
        />
        <div className="relative z-10 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                label={activeMember ? `${APP_ROLE_LABELS[activeMember.role]} • ${activeMember.slotCode}` : 'Workshop'}
                tone="gold"
              />
              <span className="truncate text-xs font-medium text-[#D9E0E5]">
                {state.settings.shopName || 'ReShoes Banjarbaru'}
              </span>
            </div>
            <h1 className="mt-1.5 truncate text-lg font-extrabold tracking-tight sm:text-xl">
              Halo, {activeMember?.displayName}
            </h1>
            <p className="mt-0.5 line-clamp-2 text-xs text-[#D9E0E5]">
              {isManager
                ? 'Dashboard visual eksekutif untuk memantau tren pendapatan, kapasitas 5 jalur FIFO, Quality Control, dan arus kas workshop.'
                : 'Ambil tahap dari antrean FIFO, dokumentasikan pekerjaan, dan kirim ke Quality Control.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            {isManager && (
              <button
                type="button"
                onClick={() => setCurrentScreen('orders')}
                className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#F5C744] px-3.5 py-2 text-xs font-bold text-[#031827] hover:bg-[#E7B83F]"
              >
                <ShoppingBag className="h-4 w-4" />
                Input Order Baru
              </button>
            )}
            {isOwner && (
              <button
                type="button"
                onClick={() => setCurrentScreen('owner_financial_center')}
                className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
              >
                <BarChart3 className="h-3.5 w-3.5 text-[#F5C744]" />
                Owner Command Center
              </button>
            )}
            <button
              type="button"
              onClick={() => setCurrentScreen('system_architecture')}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
            >
              <Workflow className="h-3.5 w-3.5 text-[#38BDF8]" />
              Workflow &amp; Arsitektur AI
            </button>
          </div>
        </div>
      </div>

      <CompactTabBar
        ariaLabel="Navigasi bagian dashboard"
        activeTab={dashTab}
        onChange={setDashTab}
        tabs={[
          { id: 'RINGKASAN', label: 'Ringkasan', icon: <HomeIconPlaceholder />, count: dueTodayStats.total },
          { id: 'MODUL', label: 'Modul Workshop', icon: <Layers className="h-3.5 w-3.5" />, count: quickActions.length },
          { id: 'ANALITIK', label: 'Analitik Tren', icon: <TrendingUp className="h-3.5 w-3.5" /> },
          { id: 'KAPASITAS', label: '5 Jalur FIFO', icon: <Workflow className="h-3.5 w-3.5" />, count: activeShoes.length },
          { id: 'AKTIVITAS', label: 'Aktivitas', icon: <Activity className="h-3.5 w-3.5" />, count: activeOrders.length },
        ]}
      />

      {dashTab === 'RINGKASAN' && (
        <div className="space-y-3">
      {/* Prioritas Hari Ini (Top Actionable Summary Strip) */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {isManager ? (
          <>
            <KpiMetricCard
              title="Deadline Hari Ini"
              value={`${dueTodayStats.total} Pasang`}
              subtitle={
                dueTodayStats.overdue > 0
                  ? `${dueTodayStats.overdue} lewat • ${dueTodayStats.dueToday} hari ini`
                  : `${dueTodayStats.dueToday} jatuh tempo hari ini`
              }
              accent={dueTodayStats.overdue > 0 ? 'error' : dueTodayStats.dueToday > 0 ? 'warning' : 'neutral'}
              icon={<AlertTriangle className="h-4 w-4" />}
              onClick={() => setCurrentScreen('production_queue')}
            />
            <KpiMetricCard
              title="Tunggu QC"
              value={`${pendingQcStages.length} Tahap`}
              subtitle={pendingQcStages.length > 0 ? 'Ketuk untuk inspeksi QC' : 'Antrean QC bersih'}
              accent={pendingQcStages.length > 0 ? 'warning' : 'success'}
              icon={<CheckCircle2 className="h-4 w-4" />}
              onClick={() => setCurrentScreen('qc')}
            />
            <KpiMetricCard
              title="Siap Diambil"
              value={`${completedReadyOrders.length} Order`}
              subtitle={
                readyPickupUnpaidCount > 0
                  ? `${readyPickupUnpaidCount} masih ada sisa bayar`
                  : 'Ketuk untuk lihat & WA pelanggan'
              }
              accent="success"
              icon={<PackageCheck className="h-4 w-4" />}
              onClick={() => {
                setPendingOrdersFilter('READY_PICKUP');
                setCurrentScreen('orders');
              }}
            />
            <KpiMetricCard
              title="Omzet Kasir Hari Ini"
              value={formatCompactRupiah(todayCashInRp)}
              subtitle={
                operationalFinancialMetrics.unpaidOrdersCount > 0
                  ? `Piutang ${formatCompactRupiah(operationalFinancialMetrics.totalReceivablesRp)} (${operationalFinancialMetrics.unpaidOrdersCount})`
                  : 'Semua order sudah lunas'
              }
              accent="gold"
              icon={<Wallet className="h-4 w-4" />}
              onClick={() => {
                setPendingOrdersFilter(operationalFinancialMetrics.unpaidOrdersCount > 0 ? 'UNPAID' : 'ALL');
                setCurrentScreen('orders');
              }}
            />
          </>
        ) : (
          <>
            <KpiMetricCard
              title="Deadline Hari Ini"
              value={`${dueTodayStats.total} Pasang`}
              subtitle={
                dueTodayStats.overdue > 0
                  ? `${dueTodayStats.overdue} lewat • ${dueTodayStats.dueToday} hari ini`
                  : `${dueTodayStats.dueToday} jatuh tempo hari ini`
              }
              accent={dueTodayStats.overdue > 0 ? 'error' : dueTodayStats.dueToday > 0 ? 'warning' : 'neutral'}
              icon={<AlertTriangle className="h-4 w-4" />}
              onClick={() => setCurrentScreen('production_queue')}
            />
            <KpiMetricCard
              title="Tugas Aktif Saya"
              value={`${activeTechStages.length} Tahap`}
              subtitle="Ketuk untuk lanjutkan kerja"
              accent="info"
              icon={<ClipboardList className="h-4 w-4" />}
              onClick={() => setCurrentScreen('tasks')}
            />
            <KpiMetricCard
              title="Siap Klaim"
              value={`${readyStages.length} Tahap`}
              subtitle="Antrean FIFO siap diambil"
              accent="purple"
              icon={<ListChecks className="h-4 w-4" />}
              onClick={() => setCurrentScreen('waiting_list')}
            />
            <KpiMetricCard
              title="Upah Bulan Ini"
              value={formatCompactRupiah(myMonthEarnings)}
              subtitle="Akumulasi upah lolos QC"
              accent="gold"
              icon={<Wallet className="h-4 w-4" />}
              onClick={() => setCurrentScreen('finance')}
            />
          </>
        )}
      </div>

      {/* Hold Approval & Live Deadline Alert Strip */}
      {(isManager && pendingHoldRequests.length > 0) ||
      deadlineAlerts.overdue > 0 ||
      deadlineAlerts.critical > 0 ||
      deadlineAlerts.nearDeadline > 0 ? (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {isManager && pendingHoldRequests.length > 0 && (
            <ReShoesCard
              onClick={() => setCurrentScreen('production_control_center')}
              className="flex items-center justify-between gap-3 border-[var(--warning)]/40 bg-[var(--warning-bg)]/35"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--warning-bg)] text-[var(--warning)]">
                  <PauseCircle className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                    {pendingHoldRequests.length} Pengajuan Hold Menunggu Review
                  </div>
                  <div className="truncate text-[11px] text-[var(--text-secondary)]">
                    Ketuk untuk meninjau permohonan hold teknisi.
                  </div>
                </div>
              </div>
              <StatusBadge label="Review" tone="warning" className="shrink-0" />
            </ReShoesCard>
          )}
          {(deadlineAlerts.overdue > 0 || deadlineAlerts.critical > 0 || deadlineAlerts.nearDeadline > 0) && (
            <ReShoesCard
              onClick={() => setCurrentScreen('production_queue')}
              className="flex items-center justify-between gap-3 border-[var(--error)]/40 bg-[var(--error-bg)]/35"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--error-bg)] text-[var(--error)]">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                    Peringatan Tenggat Sepatu
                  </div>
                  <div className="truncate text-[11px] text-[var(--text-secondary)]">
                    {deadlineAlerts.overdue} lewat deadline • {deadlineAlerts.critical} deadline •{' '}
                    {deadlineAlerts.nearDeadline} mendekati deadline
                  </div>
                </div>
              </div>
              <StatusBadge
                label={`${deadlineAlerts.overdue + deadlineAlerts.critical + deadlineAlerts.nearDeadline} Alert`}
                tone={deadlineAlerts.overdue > 0 || deadlineAlerts.critical > 0 ? 'error' : 'warning'}
                className="shrink-0"
              />
            </ReShoesCard>
          )}
        </div>
      ) : null}

      {/* Priority KPI Grid (2 cols on mobile, 3 on tablet, 6 on desktop) */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        <KpiMetricCard
          title="Total Order"
          value={String(nonArchivedOrders.length)}
          subtitle={`${activeOrders.length} sedang berjalan`}
          accent="neutral"
          icon={<ShoppingBag className="h-4 w-4" />}
          onClick={() => setCurrentScreen(isManager ? 'orders' : 'production_queue')}
        />
        <KpiMetricCard
          title="Order Baru"
          value={String(newOrders.length)}
          subtitle={`${readyStages.length} tahap siap klaim`}
          accent="purple"
          icon={<ListChecks className="h-4 w-4" />}
          onClick={() => setCurrentScreen(isManager ? 'orders' : 'waiting_list')}
        />
        <KpiMetricCard
          title="Dalam Pengerjaan"
          value={String(activeTechStages.length)}
          subtitle={isManager ? `${activeShoes.length} pasang aktif` : 'Tugas aktif saya'}
          accent="info"
          icon={<ClipboardList className="h-4 w-4" />}
          onClick={() => setCurrentScreen('tasks')}
        />
        <KpiMetricCard
          title="Menunggu Persetujuan"
          value={String(pendingQcStages.length + pendingHoldRequests.length)}
          subtitle={`${pendingQcStages.length} QC • ${pendingHoldRequests.length} hold`}
          accent="warning"
          icon={<CheckCircle2 className="h-4 w-4" />}
          onClick={() => setCurrentScreen(isManager ? 'qc' : 'tasks')}
        />
        <KpiMetricCard
          title="Siap Diambil"
          value={String(completedReadyOrders.length)}
          subtitle="Selesai QC / siap serah"
          accent="success"
          icon={<PackageCheck className="h-4 w-4" />}
          onClick={() => setCurrentScreen(isManager ? 'orders' : 'production_queue')}
        />
        <KpiMetricCard
          title={isTechnicianRole(activeMember?.role) ? 'Upah Saya' : 'Total Pendapatan'}
          value={totalRevenueValue}
          subtitle={totalRevenueSubtitle}
          accent="gold"
          icon={<Wallet className="h-4 w-4" />}
          onClick={() => setCurrentScreen(isOwner ? 'owner_financial_center' : 'finance')}
        />
      </div>

      {/* Compact HRIS Attendance & Kas Dapur Status Strip */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        <ReShoesCard
          onClick={() => setCurrentScreen(isManager ? 'hr_management' : 'absensi_saya')}
          className="flex items-center justify-between gap-3"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <MapPin className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                {isManager
                  ? `Absensi Tim Hari Ini: ${hrisQuickSummary.todayPresent + hrisQuickSummary.todayLate}/${hrisQuickSummary.activeStaffCount} Hadir`
                  : myTodayAttendance?.checkInTime
                  ? 'Absensi Hari Ini: Sudah Check-In'
                  : 'Absensi Hari Ini: Belum Check-In GPS'}
              </div>
              <div className="truncate text-[11px] text-[var(--text-secondary)]">
                {isManager
                  ? `${hrisQuickSummary.todayLate} telat · ${hrisQuickSummary.pendingLeavesCount + hrisQuickSummary.pendingCorrectionsCount} pengajuan pending`
                  : 'Ketuk untuk buka Check-In GPS, Kalender 7-Warna & Izin'}
              </div>
            </div>
          </div>
          <StatusBadge
            label={
              isManager
                ? `${hrisQuickSummary.monthPresenceRatePct}% Hadir`
                : myTodayAttendance?.checkInTime
                ? 'Tercatat'
                : 'Absen Masuk'
            }
            tone={myTodayAttendance?.checkInTime || hrisQuickSummary.todayPresent > 0 ? 'success' : 'warning'}
            className="shrink-0"
          />
        </ReShoesCard>

        <ReShoesCard
          onClick={() => setCurrentScreen('kas_dapur')}
          className="flex items-center justify-between gap-3"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Coffee className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                Saldo Kas Dapur: {formatRupiah(kasDapurQuickSummary.currentBalanceRp)}
              </div>
              <div className="truncate text-[11px] text-[var(--text-secondary)]">
                Keluar bulan ini {formatRupiah(kasDapurQuickSummary.monthTotalExpenseRp)} · {kasDapurQuickSummary.pendingRequestsCount} pengajuan pending
              </div>
            </div>
          </div>
          <StatusBadge
            label={kasDapurQuickSummary.pendingRequestsCount > 0 ? `${kasDapurQuickSummary.pendingRequestsCount} Review` : 'Kas Internal'}
            tone={kasDapurQuickSummary.pendingRequestsCount > 0 ? 'warning' : 'info'}
            className="shrink-0"
          />
        </ReShoesCard>
      </div>
        </div>
      )}

      {dashTab === 'MODUL' && (
        <div className="space-y-2.5">
          <SectionHeader
            title="Modul Workshop"
            subtitle="Navigasi cepat seluruh fitur operasional & keuangan"
          />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {quickActions.map((act) => (
              <ReShoesCard
                key={act.id}
                onClick={() => setCurrentScreen(act.id)}
                className="flex items-center gap-2.5 p-2.5 hover:bg-[var(--surface-secondary)]/50"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-secondary)] text-[var(--primary)]">
                  {act.icon}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-[var(--text-primary)]">{act.title}</div>
                  <div className="truncate text-[10px] text-[var(--text-secondary)]">{act.subtitle}</div>
                </div>
              </ReShoesCard>
            ))}
          </div>
        </div>
      )}

      {dashTab === 'ANALITIK' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--brand-gold)]">
                  Analitik Operasional &amp; Keuangan
                </div>
                <h2 className="text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
                  {chartMetricMode === 'REVENUE'
                    ? 'Tren Tagihan Order vs Kas Masuk (10 Hari Terakhir)'
                    : 'Tren Pasang Sepatu Masuk vs Selesai QC (10 Hari Terakhir)'}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setChartMetricMode('REVENUE')}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    chartMetricMode === 'REVENUE'
                      ? 'border-[var(--brand-gold)] bg-[var(--brand-gold)] text-[#031827]'
                      : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                  }`}
                >
                  Pendapatan (Rp)
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetricMode('VOLUME')}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    chartMetricMode === 'VOLUME'
                      ? 'border-[var(--brand-gold)] bg-[var(--brand-gold)] text-[#031827]'
                      : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                  }`}
                >
                  Volume Sepatu
                </button>
                <button
                  type="button"
                  onClick={() => setChartVisualType((prev) => (prev === 'bar' ? 'line' : 'bar'))}
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--brand-gold)]"
                >
                  Mode: {chartVisualType === 'bar' ? 'Batang' : 'Garis'}
                </button>
              </div>
            </div>

            <ResponsiveSvgChart
              title={
                chartMetricMode === 'REVENUE'
                  ? 'Perbandingan Nilai Order & Pembayaran Diterima'
                  : 'Perbandingan Sepatu Masuk & Sepatu Lulus QC'
              }
              subtitle="Data real-time dari transaksi POS dan meja Quality Control"
              type={chartVisualType}
              isCurrency={chartMetricMode === 'REVENUE'}
              primaryLabel={chartMetricMode === 'REVENUE' ? 'Total Tagihan' : 'Sepatu Masuk'}
              secondaryLabel={chartMetricMode === 'REVENUE' ? 'Kas Diterima' : 'Selesai QC'}
              primaryColor="#F5C744"
              secondaryColor="#38BDF8"
              data={dailyTrendChartData.map((d) => ({
                label: d.label,
                value: chartMetricMode === 'REVENUE' ? d.revenueRp : d.pairsIn,
                secondaryValue: chartMetricMode === 'REVENUE' ? d.cashInRp : d.pairsDone,
              }))}
            />

            {/* Operational & Financial Analysis + Labeled Action Recommendations */}
            <div className="mt-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
                  <TrendingUp className="h-3.5 w-3.5" />
                  Analisis Operasional &amp; Keuangan
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCurrentScreen(
                      isOwner ? 'owner_financial_center' : isManager ? 'finance' : 'production_queue'
                    )
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--info)] hover:underline"
                >
                  {isOwner ? 'Buka Owner Financial Center' : isManager ? 'Buka Laporan Keuangan' : 'Buka Antrean Produksi'}
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              </div>

              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    1. Aktivitas Operasional
                  </div>
                  <p className="font-mono-num mt-1 text-xs leading-relaxed text-[var(--text-primary)]">
                    {executiveOperationalAnalysis.operationalSummary}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    2. Kondisi Keuangan &amp; Arus Kas
                  </div>
                  <p className="font-mono-num mt-1 text-xs leading-relaxed text-[var(--text-primary)]">
                    {executiveOperationalAnalysis.financialSummary}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 border-t border-[var(--border-default)] pt-2.5">
                <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-secondary)]">
                  3. Rekomendasi Tindakan
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {executiveOperationalAnalysis.recommendationLabels.map((rec) => {
                    const toneClasses =
                      rec.tone === 'error'
                        ? 'border-[var(--error)]/40 bg-[var(--error-bg)] text-[var(--error)] hover:border-[var(--error)]'
                        : rec.tone === 'warning'
                          ? 'border-[var(--warning)]/40 bg-[var(--warning-bg)] text-[var(--warning)] hover:border-[var(--warning)]'
                          : rec.tone === 'gold'
                            ? 'border-[var(--brand-gold)]/60 bg-[var(--brand-gold)]/15 text-[var(--text-primary)] hover:border-[var(--brand-gold)]'
                            : rec.tone === 'success'
                              ? 'border-[var(--success)]/40 bg-[var(--success-bg)] text-[var(--success)] hover:border-[var(--success)]'
                              : 'border-[var(--info)]/40 bg-[var(--info-bg)] text-[var(--info)] hover:border-[var(--info)]';

                    return (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => setCurrentScreen(rec.targetScreen)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${toneClasses}`}
                      >
                        {rec.id === 'owner_unlock' ? (
                          <LockOpen className="h-3 w-3 shrink-0" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                        )}
                        <span className="uppercase tracking-wide opacity-80">{rec.tag}:</span>
                        <span>{rec.label}</span>
                        <ArrowUpRight className="h-3 w-3 shrink-0 opacity-75" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {dashTab === 'KAPASITAS' && (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4 xl:col-span-6">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--brand-gold)]">
                  FIFO 5-Pair Window Monitor
                </div>
                <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                  Kapasitas 5 Jalur Produksi Terisolasi
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCurrentScreen('production_queue')}
                className="text-xs font-bold text-[var(--primary)] hover:underline"
              >
                Buka Antrean
              </button>
            </div>

            <div className="space-y-2.5">
              {fifoPipelineMetrics.map((line) => (
                <button
                  key={line.code}
                  type="button"
                  onClick={() => setCurrentScreen('production_queue')}
                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5 text-left transition hover:border-[var(--brand-gold)]/50"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-bold text-[var(--text-primary)]">
                      <span
                        className="h-2.5 w-2.5 rounded-xs"
                        style={{ backgroundColor: line.color }}
                      />
                      <span>{line.label}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono-num text-[11px]">
                      <span className="font-extrabold text-[var(--text-primary)]">
                        {line.openSlots}/5 Slot FIFO
                      </span>
                      <span className="text-[var(--text-muted)]">•</span>
                      <span className="font-semibold text-[var(--info)]">
                        {line.waitingCount} Antre
                      </span>
                      <span className="text-[var(--text-muted)]">•</span>
                      <span className="font-semibold text-[var(--success)]">
                        {line.completedCount} Selesai
                      </span>
                    </div>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-primary)]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(6, line.slotLoadPct)}%`,
                        backgroundColor: line.color,
                      }}
                    />
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 xl:col-span-6">
          {/* 4 Visual Operational Health Gauges + Service Mix Donut */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-[var(--text-secondary)]">
                <span>QC First-Pass Yield</span>
                <span className="font-mono-num text-xs font-extrabold text-[var(--success)]">
                  {operationalGauges.qcYieldPct}%
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                <div
                  className="h-full rounded-full bg-[#22C55E]"
                  style={{ width: `${operationalGauges.qcYieldPct}%` }}
                />
              </div>
              <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                {operationalGauges.totalQc} pemeriksaan tercatat
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-[var(--text-secondary)]">
                <span>Kepatuhan Tenggat SLA</span>
                <span className="font-mono-num text-xs font-extrabold text-[var(--info)]">
                  {operationalGauges.slaHealthPct}%
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                <div
                  className="h-full rounded-full bg-[#38BDF8]"
                  style={{ width: `${operationalGauges.slaHealthPct}%` }}
                />
              </div>
              <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                {operationalGauges.onTimeShoes}/{operationalGauges.totalActiveShoes} pasang sesuai jadwal
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-[var(--text-secondary)]">
                <span>Utilisasi Teknisi Aktif</span>
                <span className="font-mono-num text-xs font-extrabold text-[var(--brand-gold)]">
                  {operationalGauges.techUtilizationPct}%
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                <div
                  className="h-full rounded-full bg-[#F5C744]"
                  style={{ width: `${Math.max(5, operationalGauges.techUtilizationPct)}%` }}
                />
              </div>
              <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                {operationalGauges.busyAssignmentsCount} tugas aktif · {operationalGauges.activeTechsCount} teknisi
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-[var(--text-secondary)]">
                <span>Kesiapan Stok Bahan</span>
                <span className="font-mono-num text-xs font-extrabold text-[#A78BFA]">
                  {operationalGauges.inventoryHealthPct}%
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                <div
                  className="h-full rounded-full bg-[#A78BFA]"
                  style={{ width: `${operationalGauges.inventoryHealthPct}%` }}
                />
              </div>
              <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                {operationalGauges.healthySkus}/{operationalGauges.activeSkus} SKU di atas batas aman
              </div>
            </div>
          </div>

          <ResponsiveSvgChart
            title="Komposisi Pasang Sepatu per Jalur Layanan"
            subtitle="Distribusi beban kerja kumulatif pada 5 jalur spesialis"
            type="donut"
            isCurrency={false}
            data={serviceMixDonutData}
          />
          </div>
        </div>
      )}

      {dashTab === 'AKTIVITAS' && (
        <div className="space-y-3">
      {/* Priority Content: Order Terbaru + Aktivitas Terbaru */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {/* Recent Active Orders */}
        <ReShoesCard className="space-y-3">
          <SectionHeader
            title="Order Aktif Terbaru"
            subtitle={`${activeOrders.length} order diproses di workshop`}
            action={
              isManager ? (
                <button
                  type="button"
                  onClick={() => setCurrentScreen('orders')}
                  className="text-xs font-bold text-[var(--primary)] hover:underline"
                >
                  Semua Order
                </button>
              ) : null
            }
          />
          {activeOrders.length === 0 ? (
            <div className="rounded-xl bg-[var(--surface-secondary)] px-3 py-4 text-center text-xs text-[var(--text-muted)]">
              Belum ada order aktif saat ini.
            </div>
          ) : (
            <div className="divide-y divide-[var(--divider-subtle)]">
              {activeOrders.slice(0, 5).map((o) => {
                const st = getStatusToneAndLabel(o.status);
                return (
                  <div key={o.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-num text-xs font-bold">{o.orderNumber}</span>
                        <StatusBadge
                          label={ORDER_ENTITY_TYPE_LABELS[o.entityType ?? 'CUSTOMER']}
                          tone={o.entityType === 'PARTNER' ? 'gold' : 'neutral'}
                        />
                        <StatusBadge label={st.label} tone={st.tone} />
                      </div>
                      <div className="mt-0.5 truncate text-xs font-medium text-[var(--text-secondary)]">
                        {o.partnerName || o.customerName} • {o.totalShoes} pasang
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono-num text-xs font-bold">{formatRupiah(o.totalBillRp)}</div>
                      <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                        Masuk: {formatRupiah(o.amountPaidRp)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ReShoesCard>

        {/* Aktivitas Terbaru */}
        <ReShoesCard className="space-y-3">
          <SectionHeader
            title="Aktivitas Terbaru"
            subtitle="Riwayat transaksi, antrean, dan persetujuan terkini"
            action={
              <button
                type="button"
                onClick={() => setCurrentScreen('audit_profile')}
                className="text-xs font-bold text-[var(--primary)] hover:underline"
              >
                Log Audit
              </button>
            }
          />
          {recentActivities.length === 0 ? (
            <div className="rounded-xl bg-[var(--surface-secondary)] px-3 py-4 text-center text-xs text-[var(--text-muted)]">
              Belum ada aktivitas tercatat.
            </div>
          ) : (
            <div className="divide-y divide-[var(--divider-subtle)]">
              {recentActivities.map((log) => (
                <div key={log.id} className="flex items-start justify-between gap-2.5 py-2 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 items-start gap-2">
                    <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                    <div className="min-w-0">
                      <div className="line-clamp-2 text-xs font-medium text-[var(--text-primary)]">{log.details}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {log.actorName} • {log.action}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-num shrink-0 text-[10px] text-[var(--text-muted)]">
                    {formatCompactNotificationTime(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </ReShoesCard>
      </div>

      {/* Waiting List Summary */}
      <ReShoesCard className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--primary)]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Ringkasan Antrean Waiting List
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {transitionFlagCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--error)]/40 bg-[var(--error-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--error)]">
                <span className="h-2 w-2 rounded-full bg-[var(--error)]" />
                {transitionFlagCount} Transisi Tahap
              </span>
            )}
            <button
              type="button"
              onClick={() => setCurrentScreen('waiting_list')}
              className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-bold text-[var(--primary)] hover:bg-[var(--surface-secondary)]"
            >
              Buka Waiting List
            </button>
          </div>
        </div>

        {waitingStages.length === 0 ? (
          <div className="rounded-xl bg-[var(--surface-secondary)]/50 px-3 py-2 text-xs text-[var(--text-muted)]">
            Belum ada item di waiting list saat ini.
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {waitingByServiceCounts.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => setCurrentScreen('waiting_list')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--primary)]"
              >
                <span>{item.label}</span>
                <span className="font-mono-num rounded bg-[var(--primary)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-inverted)]">
                  {item.count}
                </span>
              </button>
            ))}
            {waitingStageBubbles.slice(0, 6).map(([stageName, count]) => (
              <span
                key={stageName}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]"
              >
                <span>{stageName}</span>
                <span className="font-mono-num rounded bg-[var(--info-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--info)]">
                  {count}
                </span>
              </span>
            ))}
          </div>
        )}
      </ReShoesCard>
        </div>
      )}
    </div>
  );
};

function HomeIconPlaceholder() {
  return <BarChart3 className="h-3.5 w-3.5" />;
}

function isTechnicianRole(role?: string): boolean {
  return role === 'TECHNICIAN';
}
