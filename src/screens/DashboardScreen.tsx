import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  BarChart3,
  Bell,
  Building2,
  CalendarRange,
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
  Sparkles,
  UserSquare2,
  Users,
  Wallet,
} from 'lucide-react';
import {
  KpiMetricCard,
  ReShoesCard,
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
    loadDemoWorkshopData,
    loadFullMonthSimulationData,
  } = useReShoes();

  const [simulatingMonth, setSimulatingMonth] = useState(false);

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
                ? 'Ringkasan order, antrean produksi FIFO, QC, dan performa pendapatan workshop.'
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
            {state.orders.length === 0 && isManager && (
              <>
                <button
                  type="button"
                  disabled={simulatingMonth}
                  onClick={async () => {
                    setSimulatingMonth(true);
                    try {
                      await loadFullMonthSimulationData(false);
                    } finally {
                      setSimulatingMonth(false);
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60"
                >
                  <CalendarRange className="h-3.5 w-3.5 text-[#F5C744]" />
                  {simulatingMonth ? 'Menyiapkan...' : 'Simulasi 30 Hari'}
                </button>
                <button
                  type="button"
                  disabled={simulatingMonth}
                  onClick={() => {
                    void loadDemoWorkshopData(false);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#F5C744]" />
                  Demo 3 Order
                </button>
              </>
            )}
            {isOwner && (
              <button
                type="button"
                onClick={() => setCurrentScreen('owner_financial_center')}
                className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
              >
                <BarChart3 className="h-3.5 w-3.5 text-[#F5C744]" />
                Financial Center
              </button>
            )}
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
