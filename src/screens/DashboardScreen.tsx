import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  FileText,
  Layers,
  ListChecks,
  Package,
  PackageCheck,
  PauseCircle,
  Printer,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  UserSquare2,
  Users,
  Wallet,
  Workflow,
} from 'lucide-react';
import {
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
            false
          );
          if (info.urgency === 'OVERDUE') acc.overdue += 1;
          else if (info.urgency === 'CRITICAL') acc.critical += 1;
          return acc;
        },
        { overdue: 0, critical: 0 }
      ),
    [activeShoes, now, state.settings.deadlineCriticalHours, state.settings.deadlineWarningHours]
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

  // Structured 4-stage Data Storytelling in simple, persuasive, flowing Indonesian with accurate technical terms
  const executiveDataStory = useMemo(() => {
    const reglueLine = fifoPipelineMetrics.find((m) => m.code === 'REGLUE');
    const reglueOpen = reglueLine?.openSlots ?? 0;
    const reglueWait = reglueLine?.waitingCount ?? 0;
    const totalOpenFifo = fifoPipelineMetrics.reduce((sum, item) => sum + item.openSlots, 0);
    const totalWaitingFifo = fifoPipelineMetrics.reduce((sum, item) => sum + item.waitingCount, 0);
    const busiestLine = [...fifoPipelineMetrics].sort(
      (a, b) => b.openSlots + b.waitingCount - (a.openSlots + a.waitingCount)
    )[0];

    const contextLead =
      nonArchivedOrders.length > 0
        ? `Saat ini ReShoes Banjarbaru sedang mengawal ${nonArchivedOrders.length} order (${activeOrders.length} berjalan dan ${completedReadyOrders.length} siap serah terima) dengan ${activeShoes.length} pasang sepatu aktif di meja restorasi. Menariknya, di tengah pergerakan order tersebut, tingkat kepatuhan tenggat waktu SLA tetap terjaga di angka ${operationalGauges.slaHealthPct}%—bukti bahwa komitmen ketepatan waktu ke pelanggan berjalan solid.`
        : `Meja produksi ReShoes Banjarbaru saat ini dalam kondisi bersih dan siap menyambut order baru, didukung ${operationalGauges.activeTechsCount} teknisi aktif dengan tingkat kesiapan SLA 100%. Setiap pasang sepatu yang masuk dari kasir POS langsung dipetakan secara terukur agar pelanggan merasakan pelayanan cepat dan transparan sejak menit pertama.`;

    const insightBeat = `Di lantai produksi, mesin antrean 5 jalur layanan terisolasi menjaga fokus tim lewat batas maksimal 5 slot FIFO window per jalur (saat ini terisi ${totalOpenFifo}/25 slot aktif dengan ${totalWaitingFifo} pasang berada di waiting list untuk promosi otomatis). Layanan unggulan Reglue sendiri mengisi ${reglueOpen}/5 slot FIFO dengan ${reglueWait} pasang di daftar tunggu${busiestLine && busiestLine.code !== 'REGLUE' && busiestLine.openSlots + busiestLine.waitingCount > 0 ? `, sementara jalur ${busiestLine.label} juga aktif menyerap ${busiestLine.openSlots + busiestLine.waitingCount} antrean` : ''}. Di garis akhir, gerbang Quality Control mencatat first-pass yield sebesar ${operationalGauges.qcYieldPct}% dari ${operationalGauges.totalQc} inspeksi${pendingQcStages.length > 0 ? ` dengan ${pendingQcStages.length} tahap menunggu verifikasi QC` : ''}, menunjukkan kecepatan kerja berjalan seiring dengan ketelitian hasil.`;

    const mechanismBeat = `Konsistensi mutu dan arus kas tersebut ditopang oleh aturan sequential stage lock yang mengunci urutan tahapan teknisi hingga mendapat persetujuan QC berbasis bukti foto, sedangkan hak upah tetap Rp20.000 per pasang dibukukan otomatis hanya saat lulus QC tanpa risiko penggandaan. Seluruh mutasi kasir POS, stok bahan, biaya operasional, hingga progres bengkel tersimpan terpadu dalam arsitektur Single Source of Truth (SQLite WAL, cermin lokal IndexedDB, dan auto-sync Google Drive Live Database) sehingga data tetap utuh lintas perangkat dan bebas lag.`;

    let actionTakeaway: string;
    if (deadlineAlerts.overdue > 0 || operationalGauges.slaHealthPct < 90) {
      actionTakeaway = `Prioritas terbaik saat ini adalah menuntaskan ${deadlineAlerts.overdue} sepatu yang melewati tenggat serta mempercepat verifikasi ${pendingQcStages.length} antrean QC agar slot FIFO window segera terbuka kembali dan reputasi ketepatan waktu tetap terjaga.`;
    } else if (totalWaitingFifo >= 5 || operationalGauges.techUtilizationPct >= 80 || lowStockCount > 0) {
      actionTakeaway = `Dengan utilisasi teknisi di level ${operationalGauges.techUtilizationPct}%${lowStockCount > 0 ? ` dan ${lowStockCount} SKU bahan mendekati batas reorder` : ''}, langkah paling bijak adalah menjaga kelancaran promosi waiting list, mengamankan stok material inti, dan memaksimalkan layanan bernilai tinggi seperti Reglue Specialist tanpa perlu perang diskon.`;
    } else {
      actionTakeaway = `Karena kapasitas FIFO window masih leluasa (utilisasi teknisi ${operationalGauges.techUtilizationPct}%) dan first-pass yield QC berada di ${operationalGauges.qcYieldPct}%, ini adalah momentum terbaik untuk mendorong penjualan paket layanan spesialis seperti Reglue dan Deep Clean guna memperbesar kontribusi laba workshop.`;
    }

    return {
      contextLead,
      insightBeat,
      mechanismBeat,
      actionTakeaway,
    };
  }, [
    activeOrders.length,
    activeShoes.length,
    completedReadyOrders.length,
    deadlineAlerts.overdue,
    fifoPipelineMetrics,
    lowStockCount,
    nonArchivedOrders.length,
    operationalGauges.activeTechsCount,
    operationalGauges.qcYieldPct,
    operationalGauges.slaHealthPct,
    operationalGauges.techUtilizationPct,
    operationalGauges.totalQc,
    pendingQcStages.length,
  ]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Brand Header Banner */}
      <div className="bento-hero-glow relative overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[#031827] p-4 text-white sm:p-5">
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

      {/* Hold Approval & Live Deadline Alert Strip */}
      {(isManager && pendingHoldRequests.length > 0) || deadlineAlerts.overdue > 0 || deadlineAlerts.critical > 0 ? (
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
          {(deadlineAlerts.overdue > 0 || deadlineAlerts.critical > 0) && (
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
                    {deadlineAlerts.overdue} overdue • {deadlineAlerts.critical} mendekati tenggat
                  </div>
                </div>
              </div>
              <StatusBadge label={`${deadlineAlerts.overdue + deadlineAlerts.critical} Alert`} tone="error" className="shrink-0" />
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

      {/* Modern Professional Visual Analytics Section */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left 7 Columns: Interactive 10-Day Revenue & Pair Volume Chart + Executive Flowing Prose */}
        <div className="space-y-4 xl:col-span-7">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--brand-gold)]">
                  Visual Telemetry &amp; Performance Analytics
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

            {/* Data Storytelling Executive Narrative inside the Visual Analytics card */}
            <div className="mt-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
                  Data Storytelling · Operasional &amp; Arsitektur
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentScreen('system_architecture')}
                  className="text-[11px] font-bold text-[var(--info)] hover:underline"
                >
                  Buka Riset Arsitektur AI
                </button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text-primary)]">
                <strong className="font-bold text-[var(--brand-gold)]">1. Situasi Lapangan — </strong>
                {executiveDataStory.contextLead}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                <strong className="font-bold text-[var(--text-primary)]">2. Temuan Produksi &amp; Mutu — </strong>
                {executiveDataStory.insightBeat}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                <strong className="font-bold text-[var(--text-primary)]">3. Mekanisme Teknis Sistem — </strong>
                {executiveDataStory.mechanismBeat}
              </p>
              <p className="mt-2 border-t border-[var(--border-default)] pt-2 text-xs leading-relaxed text-[var(--text-primary)]">
                <strong className="font-bold text-[var(--success)]">4. Langkah Strategis — </strong>
                {executiveDataStory.actionTakeaway}
              </p>
            </div>
          </div>
        </div>

        {/* Right 5 Columns: 5-Line FIFO Capacity Monitor & Operational Health Gauges */}
        <div className="space-y-4 xl:col-span-5">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4">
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

      {/* Priority Content: Order Terbaru + Aktivitas Terbaru */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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

      {/* Compact Quick Modules */}
      <div className="space-y-2.5">
        <SectionHeader
          title="Modul Workshop"
          subtitle="Navigasi cepat seluruh fitur operasional & keuangan"
        />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {quickActions.map((act) => (
            <ReShoesCard
              key={act.id}
              onClick={() => setCurrentScreen(act.id)}
              className="flex items-center gap-2.5 p-2.5 hover:bg-[var(--surface-secondary)]/50 sm:p-3"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-secondary)] text-[var(--primary)]">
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
    </div>
  );
};

function isTechnicianRole(role?: string): boolean {
  return role === 'TECHNICIAN';
}
