import React, { useEffect, useState } from 'react';
import {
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
} from '../components/SharedComponents';
import { useReShoes } from '../store/ReShoesContext';
import { APP_ROLE_LABELS, AppScreenId, ORDER_ENTITY_TYPE_LABELS, SERVICE_CODE_LABELS, ServiceCode } from '../types/models';
import { currentPeriodMonth, formatCompactRupiah, formatLiveCountdown, formatRupiah } from '../utils/formatters';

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
  const activeOrders = state.orders.filter((o) => !o.archived && o.status !== 'COMPLETED');
  const activeShoes = state.shoes.filter((s) => !s.archived && s.status !== 'COMPLETED');
  const readyStages = state.assignments.filter((a) => !a.archived && a.status === 'READY');
  const waitingStages = state.assignments.filter(
    (a) => !a.archived && (a.status === 'READY' || a.status === 'WAITING')
  );
  const pendingQcStages = state.assignments.filter((a) => !a.archived && a.status === 'PENDING_QC');
  const activeTechStages = state.assignments.filter(
    (a) =>
      !a.archived &&
      (a.status === 'CLAIMED' || a.status === 'IN_PROGRESS' || a.status === 'REWORK') &&
      (!activeTechnician || a.technicianId === activeTechnician.id)
  );
  const myMonthEarnings = state.earnings
    .filter((e) => e.periodMonth === currentMonth && (!activeTechnician || e.technicianId === activeTechnician.id))
    .reduce((sum, e) => sum + e.amountRp, 0);

  const lowStockCount = state.inventoryItems.filter((i) => i.active && i.currentStock <= i.reorderLevel).length;
  const pendingHoldRequests = state.holdRequests.filter((hr) => hr.status === 'PENDING');
  const transitionFlagCount = activeShoes.filter((s) => s.stageTransitionFlag).length;

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const deadlineAlerts = activeShoes.reduce(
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
  );

  // Waiting list bubbles by stage & category
  const waitingByStageMap = new Map<string, number>();
  waitingStages.forEach((a) => {
    waitingByStageMap.set(a.stageName, (waitingByStageMap.get(a.stageName) ?? 0) + 1);
  });
  const waitingStageBubbles = Array.from(waitingByStageMap.entries()).sort((a, b) => b[1] - a[1]);

  const waitingByServiceCounts = (Object.keys(SERVICE_CODE_LABELS) as ServiceCode[])
    .map((code) => ({
      code,
      label: SERVICE_CODE_LABELS[code],
      count: waitingStages.filter((a) => a.requiredSkill === code).length,
    }))
    .filter((item) => item.count > 0);

  const allQuickActions: Array<{
    id: AppScreenId;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    ownerOnly?: boolean;
    managerOnly?: boolean;
  }> = [
    {
      id: 'production_queue',
      title: 'Antrean Produksi (FIFO)',
      subtitle: `${readyStages.length} tahap READY • ${transitionFlagCount} transisi tahap`,
      icon: <ListChecks className="h-5 w-5" />,
    },
    {
      id: 'production_control_center',
      title: 'Production Control Center',
      subtitle: pendingHoldRequests.length > 0
        ? `${pendingHoldRequests.length} pengajuan hold menunggu persetujuan`
        : 'Monitor antrean per stage, override & hold',
      icon: <SlidersHorizontal className="h-5 w-5" />,
      managerOnly: true,
    },
    {
      id: 'orders',
      title: 'Order & POS',
      subtitle: 'Input order Retail/Mitra, DP manual & foto awal',
      icon: <ShoppingBag className="h-5 w-5" />,
      managerOnly: true,
    },
    {
      id: 'customers',
      title: 'Database Customer',
      subtitle: `${state.customers.length} pelanggan • Sync Google Docs/Sheets`,
      icon: <UserSquare2 className="h-5 w-5" />,
      managerOnly: true,
    },
    {
      id: 'partners',
      title: 'Mitra B2B / Reseller',
      subtitle: `${state.partners.filter((p) => p.status === 'ACTIVE').length} mitra aktif • Harga & invoice`,
      icon: <Building2 className="h-5 w-5" />,
      managerOnly: true,
    },
    {
      id: 'services',
      title: 'Master Layanan',
      subtitle: '35+ item katalog POS & tahapan',
      icon: <Layers className="h-5 w-5" />,
      managerOnly: true,
    },
    {
      id: 'inventory',
      title: 'Persediaan Bahan',
      subtitle: lowStockCount > 0 ? `${lowStockCount} SKU perlu reorder` : 'Stok aset & konsumsi per pasang',
      icon: <Package className="h-5 w-5" />,
      managerOnly: true,
    },
    {
      id: 'technicians',
      title: 'Tim Teknisi',
      subtitle: 'Level teknisi, kebijakan upah & QC pass rate',
      icon: <Users className="h-5 w-5" />,
      managerOnly: true,
    },
    {
      id: 'pos_printer_wa',
      title: 'Printer & WhatsApp',
      subtitle: 'Kwitansi 58/80mm & 10 template WA',
      icon: <Printer className="h-5 w-5" />,
      managerOnly: true,
    },
    {
      id: 'payroll_summary',
      title: 'Ringkasan Payroll',
      subtitle: 'Rekap bulanan & detail transfer',
      icon: <DollarSign className="h-5 w-5" />,
      managerOnly: true,
    },
    {
      id: 'reports',
      title: 'Laporan PDF & Periodik',
      subtitle: 'Harian, mingguan, bulanan & 7 laporan produksi',
      icon: <FileText className="h-5 w-5" />,
      managerOnly: true,
    },
    {
      id: 'archive',
      title: 'Arsip & Reset',
      subtitle: 'Arsip 2 bulanan & reset per bulan',
      icon: <Archive className="h-5 w-5" />,
      managerOnly: true,
    },
    {
      id: 'owner_financial_center',
      title: 'Owner Financial Center',
      subtitle: 'Laba rugi akrual, 10 chart & Operational Intelligence',
      icon: <BarChart3 className="h-5 w-5" />,
      ownerOnly: true,
    },
    {
      id: 'audit_profile',
      title: 'Akun, Tema & Audit',
      subtitle: 'Pengaturan SLA, upah, Google & log',
      icon: <ShieldCheck className="h-5 w-5" />,
    },
  ];

  const quickActions = allQuickActions.filter((a) => {
    if (a.ownerOnly && !isOwner) return false;
    if (a.managerOnly && !isManager) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Greeting Banner */}
      <div className="bento-hero-glow relative overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[#101C28] p-6 text-white">
        <img
          src="/images/hero-workshop.jpg"
          alt="Workshop ReShoes Banjarbaru"
          className="absolute inset-0 h-full w-full object-cover opacity-20"
        />
        <div className="relative z-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                label={activeMember ? `${APP_ROLE_LABELS[activeMember.role]} • ${activeMember.slotCode}` : 'Workshop'}
                tone="gold"
              />
              <span className="text-xs font-semibold text-slate-300">
                {state.settings.shopName || 'ReShoes Banjarbaru'}
              </span>
            </div>
            <h1 className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">
              Halo, {activeMember?.displayName}
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              {isManager
                ? 'Pantau antrean produksi FIFO, persetujuan hold, kas POS retail/mitra, dan performa keuangan workshop secara real-time.'
                : 'Ambil tahap dari Waiting List FIFO, unggah foto bukti kerja, ajukan hold jika perlu, dan kirim ke Quality Control.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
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
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#FACC15] px-3.5 py-2 text-xs font-bold text-[#0F172A] hover:opacity-95 disabled:opacity-60"
                >
                  <CalendarRange className="h-4 w-4" />
                  {simulatingMonth ? 'Menyiapkan 30 Hari...' : 'Simulasi 1 Bulan (30 Hari)'}
                </button>
                <button
                  type="button"
                  disabled={simulatingMonth}
                  onClick={() => { void loadDemoWorkshopData(false); }}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4 text-[#FACC15]" />
                  Demo Cepat (3 Order)
                </button>
              </>
            )}
            {isOwner && (
              <button
                type="button"
                onClick={() => setCurrentScreen('owner_financial_center')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20"
              >
                <BarChart3 className="h-4 w-4 text-[#FACC15]" />
                Buka Financial Center
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Hold Approval & Live Deadline Alert Strip */}
      {(isManager && pendingHoldRequests.length > 0) || deadlineAlerts.overdue > 0 || deadlineAlerts.critical > 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {isManager && pendingHoldRequests.length > 0 && (
            <ReShoesCard
              onClick={() => setCurrentScreen('production_control_center')}
              className="flex items-center justify-between gap-3 border-[var(--warning)]/50 bg-[var(--warning-bg)]/40"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--warning-bg)] text-[var(--warning)]">
                  <PauseCircle className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-[var(--text-primary)]">
                    {pendingHoldRequests.length} Pengajuan Hold Menunggu Review
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Klik untuk menyetujui atau menolak permohonan hold dari teknisi.
                  </div>
                </div>
              </div>
              <StatusBadge label="Review Hold" tone="warning" />
            </ReShoesCard>
          )}
          {(deadlineAlerts.overdue > 0 || deadlineAlerts.critical > 0) && (
            <ReShoesCard
              onClick={() => setCurrentScreen('production_queue')}
              className="flex items-center justify-between gap-3 border-[var(--error)]/50 bg-[var(--error-bg)]/40"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--error-bg)] text-[var(--error)]">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-[var(--text-primary)]">
                    Peringatan SLA & Deadline Sepatu
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {deadlineAlerts.overdue} pasang overdue • {deadlineAlerts.critical} pasang masuk batas kritis
                  </div>
                </div>
              </div>
              <StatusBadge label={`${deadlineAlerts.overdue + deadlineAlerts.critical} Alert`} tone="error" />
            </ReShoesCard>
          )}
        </div>
      ) : null}

      {/* Role KPI Grid */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiMetricCard
          title="Antrean FIFO"
          value={String(waitingStages.length)}
          subtitle={`${readyStages.length} siap diklaim • ${transitionFlagCount} transisi`}
          accent="purple"
          icon={<ListChecks className="h-4 w-4" />}
          onClick={() => setCurrentScreen('production_queue')}
        />
        <KpiMetricCard
          title={isManager ? 'Sedang Dikerjakan' : 'Tugas Aktif Saya'}
          value={String(activeTechStages.length)}
          subtitle="Klaim, proses & rework"
          accent="info"
          icon={<ClipboardList className="h-4 w-4" />}
          onClick={() => setCurrentScreen('tasks')}
        />
        <KpiMetricCard
          title={isManager ? 'Menunggu QC' : 'Order Berjalan'}
          value={String(isManager ? pendingQcStages.length : activeOrders.length)}
          subtitle={isManager ? 'Perlu inspeksi & approval' : 'Total order aktif workshop'}
          accent="warning"
          icon={<CheckCircle2 className="h-4 w-4" />}
          onClick={() => setCurrentScreen(isManager ? 'qc' : 'waiting_list')}
        />
        <KpiMetricCard
          title={isOwner ? 'Pendapatan Diakui' : isManager ? 'Total Upah Bulan Ini' : 'Upah Saya Bulan Ini'}
          value={formatCompactRupiah(isOwner ? ownerAnalytics.current.recognizedRevenueRp : myMonthEarnings)}
          subtitle={
            isOwner
              ? `Laba Bersih ${formatRupiah(ownerAnalytics.current.netProfitRp)}`
              : formatRupiah(myMonthEarnings)
          }
          accent="success"
          icon={<Wallet className="h-4 w-4" />}
          onClick={() => setCurrentScreen(isOwner ? 'owner_financial_center' : 'finance')}
        />
      </div>

      {/* Waiting List Notification Bubbles */}
      <ReShoesCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--primary)]" />
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                Bubble Notifikasi Waiting List per Tahap & Kategori
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Indikator jumlah antrean aktif siap kerja dan titik merah perpindahan tahap (Reglue &amp; multi-tahap)
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {transitionFlagCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--error)]/40 bg-[var(--error-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--error)]">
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
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {waitingByServiceCounts.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => setCurrentScreen('waiting_list')}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-bold hover:border-[var(--primary)]"
                >
                  <span>{item.label}</span>
                  <span className="font-mono-num rounded-md bg-[var(--primary)] px-1.5 py-0.5 text-[11px] text-[var(--text-inverted)]">
                    {item.count}
                  </span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {waitingStageBubbles.map(([stageName, count]) => (
                <span
                  key={stageName}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]"
                >
                  <span className="font-semibold text-[var(--text-primary)]">{stageName}</span>
                  <span className="font-mono-num rounded bg-[var(--info-bg)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--info)]">
                    {count}
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}
      </ReShoesCard>

      {/* Quick Action Modules */}
      <div className="space-y-3">
        <SectionHeader
          title="Modul Workshop"
          subtitle="Akses cepat seluruh alur operasional, database customer/mitra, POS, persediaan, dan pelaporan"
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quickActions.map((act) => (
            <ReShoesCard
              key={act.id}
              onClick={() => setCurrentScreen(act.id)}
              className="flex items-center gap-3.5 hover:bg-[var(--surface-secondary)]/50"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-secondary)] text-[var(--primary)]">
                {act.icon}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[var(--text-primary)]">{act.title}</div>
                <div className="truncate text-xs text-[var(--text-secondary)]">{act.subtitle}</div>
              </div>
            </ReShoesCard>
          ))}
        </div>
      </div>

      {/* Active Orders Snapshot */}
      {activeOrders.length > 0 && (
        <div className="space-y-3">
          <SectionHeader
            title="Order Aktif Terbaru"
            subtitle={`${activeOrders.length} order sedang diproses di workshop`}
            action={
              isManager ? (
                <button
                  type="button"
                  onClick={() => setCurrentScreen('orders')}
                  className="text-xs font-bold text-[var(--primary)] hover:underline"
                >
                  Lihat Semua Order
                </button>
              ) : null
            }
          />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {activeOrders.slice(0, 4).map((o) => (
              <ReShoesCard key={o.id} className="flex items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-sm font-extrabold">{o.orderNumber}</span>
                    <StatusBadge
                      label={ORDER_ENTITY_TYPE_LABELS[o.entityType ?? 'CUSTOMER']}
                      tone={o.entityType === 'PARTNER' ? 'gold' : 'neutral'}
                    />
                    <StatusBadge label={o.status} tone="info" />
                  </div>
                  <div className="mt-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                    {o.partnerName || o.customerName} • {o.totalShoes} pasang
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono-num text-xs font-bold">{formatRupiah(o.totalBillRp)}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Bayar: {formatRupiah(o.amountPaidRp)}
                  </div>
                </div>
              </ReShoesCard>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
