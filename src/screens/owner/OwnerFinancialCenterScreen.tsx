import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BrainCircuit,
  Calendar,
  CheckCircle2,
  DollarSign,
  FileText,
  Lock,
  Plus,
  Printer,
  Sliders,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  EmptyStateCard,
  FilterChipRow,
  FullScreenPhotoModal,
  KpiMetricCard,
  ModalDialog,
  NumericInput,
  PrintableDocumentModal,
  ReShoesCard,
  ResponsiveDataView,
  ResponsiveSvgChart,
  SectionHeader,
  StatusBadge,
  TableColumn,
  getStatusToneAndLabel,
} from '../../components/SharedComponents';
import {
  DailyOperationRow,
  PRIORITY_LEVEL_LABELS,
  SERVICE_QUADRANT_META,
  buildFinancialCharts,
  formatPercentOrNa,
  formatSignedGrowthOrNa,
} from '../../domain/financialEngine';
import { computeOperationalIntelligence } from '../../domain/operationalEngine';
import { useReShoes } from '../../store/ReShoesContext';
import {
  FINANCIAL_PERIOD_LABELS,
  FinancialPeriodFilter,
  OPEX_CATEGORIES,
  OTHER_FINANCIAL_TYPE_LABELS,
  OWNER_REPORT_META,
  OpexCategoryCode,
  OpexStatus,
  OtherFinancialType,
  OwnerFinancialReportType,
} from '../../types/models';
import {
  compressImageFileToDataUrl,
  formatDate,
  formatDateInput,
  formatDateTime,
  formatRupiah,
  parseDateInput,
} from '../../utils/formatters';

type OwnerTab = 'OVERVIEW' | 'PNL' | 'OPERATIONAL' | 'DAILY' | 'OPEX' | 'PERFORMANCE' | 'AI_ANALYSIS' | 'REPORTS';

export const OwnerFinancialCenterScreen: React.FC = () => {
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
    showToast,
  } = useReShoes();

  const [activeTab, setActiveTab] = useState<OwnerTab>('OVERVIEW');
  const [opexCatFilter, setOpexCatFilter] = useState<string>('ALL');

  const [renderTimestamp] = useState(() => Date.now());

  // Modals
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

  const [otherModalOpen, setOtherModalOpen] = useState(false);
  const [otherType, setOtherType] = useState<OtherFinancialType>('OTHER_INCOME');
  const [otherDateStr, setOtherDateStr] = useState(() => formatDateInput(Date.now()));
  const [otherTitle, setOtherTitle] = useState('');
  const [otherAmount, setOtherAmount] = useState(0);
  const [otherNotes, setOtherNotes] = useState('');

  const [targetModalOpen, setTargetModalOpen] = useState(false);
  const [targetRev, setTargetRev] = useState(state.ownerTarget.targetMonthlyRevenueRp);
  const [targetCm, setTargetCm] = useState(state.ownerTarget.targetContributionMarginPct);
  const [targetOpm, setTargetOpm] = useState(state.ownerTarget.targetOperatingProfitMarginPct);
  const [targetMaxOpex, setTargetMaxOpex] = useState(state.ownerTarget.maxOpexRatioPct);

  // What-If Simulator
  const [simPriceDeltaPct, setSimPriceDeltaPct] = useState(0);
  const [simCostSavingsPct, setSimCostSavingsPct] = useState(0);
  const [simOpexDeltaPct, setSimOpexDeltaPct] = useState(0);

  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [printReportType, setPrintReportType] = useState<OwnerFinancialReportType | null>(null);

  const cur = ownerAnalytics.current;
  const prev = ownerAnalytics.previous;
  const win = ownerAnalytics.window;

  const periodOpexList = useMemo(
    () =>
      state.operatingExpenses
        .filter((op) => op.expenseDateMillis >= win.startMillis && op.expenseDateMillis <= win.endMillis)
        .filter((op) => opexCatFilter === 'ALL' || op.categoryCode === opexCatFilter)
        .sort((a, b) => b.expenseDateMillis - a.expenseDateMillis),
    [state.operatingExpenses, win.startMillis, win.endMillis, opexCatFilter]
  );

  const periodOtherList = useMemo(
    () =>
      state.otherFinancialEntries
        .filter((e) => e.entryDateMillis >= win.startMillis && e.entryDateMillis <= win.endMillis)
        .sort((a, b) => b.entryDateMillis - a.entryDateMillis),
    [state.otherFinancialEntries, win.startMillis, win.endMillis]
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

  const simulatedMetrics = useMemo(() => {
    const rev = Math.round(cur.recognizedRevenueRp * (1 + simPriceDeltaPct / 100));
    const directCost = Math.round(cur.totalDirectCostsRp * (1 - simCostSavingsPct / 100));
    const contrib = rev - directCost;
    const opex = Math.round(cur.totalOpexRp * (1 + simOpexDeltaPct / 100));
    const opProfit = contrib - opex;
    return {
      rev,
      directCost,
      contrib,
      opex,
      opProfit,
      deltaOpProfit: opProfit - cur.operatingProfitRp,
    };
  }, [cur, simPriceDeltaPct, simCostSavingsPct, simOpexDeltaPct]);

  if (!isOwner) {
    return (
      <EmptyStateCard
        icon={<Lock className="h-6 w-6" />}
        title="Akses Khusus Owner"
        subtitle="Owner Financial Center bersifat rahasia dan hanya dapat dibuka dengan akun role OWNER."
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

  const handleSaveOpex = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = opexAmount;
    if (!opexTitle.trim() || !Number.isFinite(amt) || amt <= 0) {
      showToast('Judul biaya & nominal > Rp0 wajib diisi.', 'warning');
      return;
    }
    const cat = OPEX_CATEGORIES.find((c) => c.code === opexCatCode) ?? OPEX_CATEGORIES[0];
    saveOpex({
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
    setOpexTitle('');
    setOpexDesc('');
    setOpexAmount(0);
    setOpexVendor('');
    setOpexReceiptUrl(null);
    setOpexModalOpen(false);
  };

  const handleSaveOtherEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = otherAmount;
    if (!otherTitle.trim() || !Number.isFinite(amt) || amt <= 0) {
      showToast('Judul & nominal > Rp0 wajib diisi.', 'warning');
      return;
    }
    saveOtherFinancialEntry({
      entryDateMillis: parseDateInput(otherDateStr),
      entryType: otherType,
      title: otherTitle.trim(),
      notes: otherNotes.trim() || null,
      amountRp: Math.round(amt),
    });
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

  const dailyColumns: TableColumn<DailyOperationRow>[] = [
    {
      key: 'date',
      header: 'Tanggal',
      render: (r) => (
        <div>
          <div className="font-bold">{r.dateLabel}</div>
          <div className="text-[11px] text-[var(--text-muted)]">{r.dayNameId}</div>
        </div>
      ),
    },
    {
      key: 'in',
      header: 'Order / Pasang',
      align: 'center',
      render: (r) => <span className="font-mono-num">{r.newOrdersCount} / {r.newPairsCount}</span>,
    },
    {
      key: 'done',
      header: 'Selesai QC',
      align: 'center',
      render: (r) => <span className="font-mono-num font-bold">{r.completedPairsCount}</span>,
    },
    {
      key: 'rev',
      header: 'Pendapatan Diakui',
      align: 'right',
      render: (r) => <span className="font-mono-num font-bold">{formatRupiah(r.recognizedRevenueRp)}</span>,
    },
    {
      key: 'cost',
      header: 'Bahan + Upah',
      align: 'right',
      render: (r) => (
        <span className="font-mono-num text-[var(--text-secondary)]">
          {formatRupiah(r.directMaterialCostRp + r.approvedWagesRp)}
        </span>
      ),
    },
    {
      key: 'contrib',
      header: 'Kontribusi Harian',
      align: 'right',
      render: (r) => (
        <span
          className={`font-mono-num font-bold ${
            r.dailyContributionRp >= 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'
          }`}
        >
          {formatRupiah(r.dailyContributionRp)}
        </span>
      ),
    },
  ];

  const tabItems: Array<{ id: OwnerTab; label: string; icon: React.ReactNode }> = [
    { id: 'OVERVIEW', label: 'Ringkasan & 10 Grafik', icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { id: 'PNL', label: 'Laba Rugi (P&L)', icon: <DollarSign className="h-3.5 w-3.5" /> },
    { id: 'OPERATIONAL', label: 'Operational Intelligence', icon: <Activity className="h-3.5 w-3.5" /> },
    { id: 'DAILY', label: 'Operasi Harian', icon: <Calendar className="h-3.5 w-3.5" /> },
    { id: 'OPEX', label: 'OPEX & Biaya', icon: <TrendingUp className="h-3.5 w-3.5" /> },
    { id: 'PERFORMANCE', label: 'Target & Simulator', icon: <Sliders className="h-3.5 w-3.5" /> },
    { id: 'AI_ANALYSIS', label: 'Analisis AI Owner', icon: <BrainCircuit className="h-3.5 w-3.5" /> },
    { id: 'REPORTS', label: 'Laporan Eksekutif', icon: <FileText className="h-3.5 w-3.5" /> },
  ];

  const revProgressPct =
    ownerAnalytics.target.targetMonthlyRevenueRp > 0
      ? Math.min(100, Math.round((cur.recognizedRevenueRp / ownerAnalytics.target.targetMonthlyRevenueRp) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Owner Financial Center"
        subtitle={`Akrual bebas double-counting • Periode Aktif: ${win.label} (vs ${win.prevLabel})`}
        action={
          <button
            type="button"
            onClick={lockFinancialSnapshot}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#101C28] px-3.5 py-2 text-xs font-bold text-[#F5C542]"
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
            Filter Periode Analisis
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

      {/* 7 Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabItems.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                active
                  ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                  : 'border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiMetricCard
              title="Pendapatan Diakui"
              value={formatRupiah(cur.recognizedRevenueRp)}
              subtitle={`Pertumbuhan ${formatSignedGrowthOrNa(ownerAnalytics.revenueGrowthPct)} vs ${win.prevLabel}`}
              accent="gold"
            />
            <KpiMetricCard
              title="Contribution Profit"
              value={formatRupiah(cur.contributionProfitRp)}
              subtitle={`Margin ${formatPercentOrNa(cur.contributionMarginPct)} (Target ${formatPercentOrNa(ownerAnalytics.target.targetContributionMarginPct)})`}
              accent="info"
            />
            <KpiMetricCard
              title="Operating Profit (EBIT)"
              value={formatRupiah(cur.operatingProfitRp)}
              subtitle={`Margin ${formatPercentOrNa(cur.operatingProfitMarginPct)} • OPEX ${formatPercentOrNa(cur.opexRatioPct)}`}
              accent={cur.operatingProfitRp >= 0 ? 'success' : 'error'}
            />
            <KpiMetricCard
              title="Laba Bersih (Net Profit)"
              value={formatRupiah(cur.netProfitRp)}
              subtitle={`Margin ${formatPercentOrNa(cur.netProfitMarginPct)}`}
              accent={cur.netProfitRp >= 0 ? 'success' : 'error'}
            />
          </div>

          {/* Cash vs Accrual + Retail/Mitra + Aset Stok */}
          <ReShoesCard className="space-y-3">
            <h3 className="text-sm font-extrabold">Jembatan Kas, Piutang AR, Segmen Customer/Mitra & Aset Stok</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Kas Masuk POS Periode</div>
                <div className="font-mono-num mt-1 text-base font-extrabold">{formatRupiah(cur.posCashCollectedRp)}</div>
              </div>
              <div className="rounded-xl bg-[var(--warning-bg)] p-3">
                <div className="text-[11px] text-[var(--warning)]">DP Belum Diakui</div>
                <div className="font-mono-num mt-1 text-base font-extrabold text-[var(--warning)]">
                  {formatRupiah(cur.unearnedDpRp)}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--error-bg)] p-3">
                <div className="text-[11px] text-[var(--error)]">Piutang AR (Retail / Mitra)</div>
                <div className="font-mono-num mt-1 text-base font-extrabold text-[var(--error)]">
                  {formatRupiah(cur.posReceivablesRp)}
                </div>
                <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                  Retail {formatRupiah(cur.retailReceivablesRp)} • Mitra {formatRupiah(cur.partnerReceivablesRp)}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--info-bg)] p-3">
                <div className="text-[11px] text-[var(--info)]">Revenue Retail vs Mitra</div>
                <div className="font-mono-num mt-1 text-xs font-extrabold text-[var(--info)]">
                  {formatRupiah(cur.retailRevenueRp)} / {formatRupiah(cur.partnerRevenueRp)}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--success-bg)] p-3">
                <div className="text-[11px] text-[var(--success)]">Nilai Aset Persediaan</div>
                <div className="font-mono-num mt-1 text-base font-extrabold text-[var(--success)]">
                  {formatRupiah(cur.inventoryAssetValueRp)}
                </div>
                <div className="text-[10px] text-[var(--text-muted)]">Tidak masuk HPP sebelum dipakai</div>
              </div>
            </div>
          </ReShoesCard>

          {/* 10 Data-Driven SVG Financial Charts */}
          <div className="space-y-3">
            <h3 className="text-sm font-extrabold">Visualisasi Keuangan & Arus Kas (10 Grafik SVG Aktual)</h3>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <ResponsiveSvgChart
                title="1. Trend Revenue Diakui"
                subtitle="Pendapatan akrual harian dari sepatu selesai QC"
                type="line"
                data={chartsBundle.revenueTrend}
                primaryLabel="Revenue"
                primaryColor="#FACC15"
              />
              <ResponsiveSvgChart
                title="2. Revenue per Layanan"
                subtitle="Kontribusi layanan selesai QC pada periode aktif"
                type="horizontal_bar"
                data={chartsBundle.revenueByService}
                primaryColor="#38BDF8"
              />
              <ResponsiveSvgChart
                title="3. Revenue Customer Retail vs Mitra B2B"
                subtitle="Proporsi segmen pelanggan ritel & reseller/mitra"
                type="donut"
                data={chartsBundle.retailVsPartner}
              />
              <ResponsiveSvgChart
                title="4. Komposisi HPP / Direct Costs"
                subtitle="Material dikonsumsi, upah teknisi QC, dan direct cost lainnya"
                type="donut"
                data={chartsBundle.hppComposition}
              />
              <ResponsiveSvgChart
                title="5. Material vs Upah Teknisi Harian"
                subtitle="Perbandingan biaya bahan langsung dan upah teknisi QC"
                type="bar"
                data={chartsBundle.materialVsLabor}
                primaryLabel="Material"
                secondaryLabel="Upah Teknisi"
                primaryColor="#38BDF8"
                secondaryColor="#FACC15"
              />
              <ResponsiveSvgChart
                title="6. Trend Gross / Contribution Profit"
                subtitle="Margin kontribusi harian setelah dikurangi HPP"
                type="line"
                data={chartsBundle.grossProfitTrend}
                primaryLabel="Gross Profit"
                primaryColor="#22C55E"
              />
              <ResponsiveSvgChart
                title="7. Trend Laba Bersih (Net Profit)"
                subtitle="Estimasi laba bersih harian setelah OPEX & pajak"
                type="line"
                data={chartsBundle.netProfitTrend}
                primaryLabel="Net Profit"
                primaryColor="#A78BFA"
              />
              <ResponsiveSvgChart
                title="8. Breakdown OPEX Approved"
                subtitle="Distribusi biaya operasional per kategori"
                type="horizontal_bar"
                data={chartsBundle.opexBreakdown}
                primaryColor="#F59E0B"
              />
              <ResponsiveSvgChart
                title="9. Cash In vs Cash Out Harian"
                subtitle="Arus kas pembayaran order masuk vs OPEX & payroll keluar"
                type="bar"
                data={chartsBundle.cashInVsOut}
                primaryLabel="Kas Masuk"
                secondaryLabel="Kas Keluar"
                primaryColor="#22C55E"
                secondaryColor="#EF4444"
              />
              <ResponsiveSvgChart
                title="10. AR Aging (Umur Piutang Order)"
                subtitle="Distribusi piutang Customer & Mitra belum lunas"
                type="bar"
                data={chartsBundle.arAging}
                primaryLabel="Nominal Piutang"
                primaryColor="#EF4444"
              />
            </div>
          </div>

          {/* Target progress + Highlights */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ReShoesCard className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold">Pencapaian Target Owner</h3>
                <button
                  type="button"
                  onClick={() => setTargetModalOpen(true)}
                  className="text-xs font-bold text-[var(--info)] hover:underline"
                >
                  Ubah Target
                </button>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span>Target Pendapatan Bulanan</span>
                  <span className="font-mono-num font-bold">
                    {revProgressPct}% ({formatRupiah(cur.recognizedRevenueRp)} / {formatRupiah(ownerAnalytics.target.targetMonthlyRevenueRp)})
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                  <div className="h-full rounded-full bg-[#E5B339]" style={{ width: `${revProgressPct}%` }} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
                <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">Contrib Margin</div>
                  <div className="font-mono-num font-extrabold">{formatPercentOrNa(cur.contributionMarginPct)}</div>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">OPEX Ratio</div>
                  <div className="font-mono-num font-extrabold">{formatPercentOrNa(cur.opexRatioPct)}</div>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">QC Pass Rate</div>
                  <div className="font-mono-num font-extrabold">{formatPercentOrNa(cur.qcPassRatePct)}</div>
                </div>
              </div>
            </ReShoesCard>

            <ReShoesCard className="space-y-3">
              <h3 className="text-sm font-extrabold">Snapshot Periode Terkunci ({state.financialSnapshots.length})</h3>
              {state.financialSnapshots.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Belum ada snapshot dikunci. Klik tombol &ldquo;Kunci Snapshot Periode&rdquo; di kanan atas untuk membekukan angka P&amp;L periode aktif.
                </p>
              ) : (
                <div className="max-h-48 space-y-2 overflow-y-auto text-xs">
                  {state.financialSnapshots.map((snap) => (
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
              )}
            </ReShoesCard>
          </div>
        </div>
      )}

      {/* TAB 2: P&L */}
      {activeTab === 'PNL' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <ReShoesCard className="space-y-3 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold">Laporan Laba Rugi Terstruktur ({win.label})</h3>
              <button
                type="button"
                onClick={() => setOtherModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-3 py-1.5 text-xs font-bold"
              >
                <Plus className="h-3.5 w-3.5" />
                Catat Non-Operasional / Pajak
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1">
                <span>Pendapatan Jasa Kotor (Selesai QC)</span>
                <span className="font-mono-num font-bold">{formatRupiah(cur.grossServiceRevenueRp)}</span>
              </div>
              <div className="flex justify-between py-1 text-[11px] text-[var(--text-secondary)]">
                <span className="pl-3">↳ Segmen Customer Retail</span>
                <span className="font-mono-num">{formatRupiah(cur.retailRevenueRp)}</span>
              </div>
              <div className="flex justify-between py-1 text-[11px] text-[var(--text-secondary)]">
                <span className="pl-3">↳ Segmen Mitra B2B / Reseller</span>
                <span className="font-mono-num">{formatRupiah(cur.partnerRevenueRp)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span>Biaya Express + Antar-Jemput</span>
                <span className="font-mono-num font-bold">
                  {formatRupiah(cur.expressFeeRevenueRp + cur.deliveryFeeRevenueRp)}
                </span>
              </div>
              <div className="flex justify-between py-1 text-[var(--error)]">
                <span>Potongan / Diskon Order</span>
                <span className="font-mono-num">-{formatRupiah(cur.discountDeductionRp)}</span>
              </div>
              <div className="flex justify-between border-y border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-extrabold">
                <span>Pendapatan Diakui Bersih (Recognized Revenue)</span>
                <span className="font-mono-num">{formatRupiah(cur.recognizedRevenueRp)}</span>
              </div>

              <div className="pt-2 font-bold text-[var(--text-muted)]">BIAYA LANGSUNG (COGS / HPP)</div>
              <div className="flex justify-between py-1">
                <span>Biaya Bahan Langsung (Konsumsi Aktual / Standar)</span>
                <span className="font-mono-num">-{formatRupiah(cur.directMaterialCostRp)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span>Upah Teknisi QC Approved</span>
                <span className="font-mono-num">-{formatRupiah(cur.approvedTechnicianWagesRp)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span>Biaya Langsung Lainnya (Rework Ekstra)</span>
                <span className="font-mono-num">-{formatRupiah(cur.otherDirectCostRp)}</span>
              </div>
              <div className="flex justify-between border-y border-[var(--border-default)] bg-[var(--info-bg)] px-3 py-2 font-extrabold text-[var(--info)]">
                <span>Gross / Contribution Profit ({formatPercentOrNa(cur.grossMarginPct)})</span>
                <span className="font-mono-num">{formatRupiah(cur.grossProfitRp)}</span>
              </div>

              <div className="pt-2 font-bold text-[var(--text-muted)]">PENGELUARAN OPERASIONAL (OPEX APPROVED)</div>
              {cur.opexByCategory
                .filter((c) => c.amountRp > 0)
                .map((c) => (
                  <div key={c.code} className="flex justify-between py-1">
                    <span>
                      {c.label} ({c.count} item)
                    </span>
                    <span className="font-mono-num">-{formatRupiah(c.amountRp)}</span>
                  </div>
                ))}
              <div className="flex justify-between py-1 font-bold">
                <span>Total OPEX Approved (Draft terisolasi: {formatRupiah(cur.draftOpexRp)})</span>
                <span className="font-mono-num">-{formatRupiah(cur.totalOpexRp)}</span>
              </div>
              <div className="flex justify-between border-y border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-extrabold">
                <span>Operating Profit / EBIT ({formatPercentOrNa(cur.operatingProfitMarginPct)})</span>
                <span className="font-mono-num">{formatRupiah(cur.operatingProfitRp)}</span>
              </div>

              <div className="flex justify-between py-1">
                <span>Pendapatan Non-Operasional</span>
                <span className="font-mono-num text-[var(--success)]">+{formatRupiah(cur.otherIncomeRp)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span>Beban Non-Operasional & Pajak</span>
                <span className="font-mono-num text-[var(--error)]">
                  -{formatRupiah(cur.otherExpenseRp + cur.taxExpenseRp)}
                </span>
              </div>
              <div className="flex justify-between rounded-xl bg-[#101C28] px-4 py-3 text-sm font-extrabold text-[#F5C542]">
                <span>LABA BERSIH (NET PROFIT)</span>
                <span className="font-mono-num">{formatRupiah(cur.netProfitRp)}</span>
              </div>
            </div>
          </ReShoesCard>

          <div className="space-y-4">
            <ReShoesCard className="space-y-2.5 text-xs">
              <h3 className="text-sm font-extrabold">Unit Economics per Pasang</h3>
              <div className="flex justify-between">
                <span>Pasang Selesai QC</span>
                <span className="font-mono-num font-bold">{cur.completedPairsCount} pasang</span>
              </div>
              <div className="flex justify-between">
                <span>Rata-rata Revenue / Pasang</span>
                <span className="font-mono-num font-bold">{formatRupiah(cur.avgRevenuePerPairRp ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span>Bahan / Pasang</span>
                <span className="font-mono-num">{formatRupiah(cur.materialCostPerPairRp ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span>Upah Teknisi / Pasang</span>
                <span className="font-mono-num">{formatRupiah(cur.laborCostPerPairRp ?? 0)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--divider-subtle)] pt-2 font-bold">
                <span>Contribution / Pasang</span>
                <span className="font-mono-num text-[var(--success)]">{formatRupiah(cur.contributionPerPairRp ?? 0)}</span>
              </div>
            </ReShoesCard>

            <ReShoesCard className="space-y-2.5 text-xs">
              <h3 className="text-sm font-extrabold">Pos Non-Operasional & Pajak ({periodOtherList.length})</h3>
              {periodOtherList.length === 0 ? (
                <p className="text-[var(--text-muted)]">Belum ada catatan pendapatan/beban lain atau pajak pada periode ini.</p>
              ) : (
                <div className="space-y-2">
                  {periodOtherList.map((e) => (
                    <div
                      key={e.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-secondary)] p-2.5"
                    >
                      <div>
                        <div className="font-bold">{e.title}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {OTHER_FINANCIAL_TYPE_LABELS[e.entryType]} • {formatDate(e.entryDateMillis)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold">{formatRupiah(e.amountRp)}</span>
                        <button
                          type="button"
                          onClick={() => deleteOtherFinancialEntry(e.id)}
                          className="text-[var(--text-muted)] hover:text-[var(--error)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </ReShoesCard>
          </div>
        </div>
      )}

      {/* TAB 2B: OPERATIONAL INTELLIGENCE */}
      {activeTab === 'OPERATIONAL' && (
        <div className="space-y-5">
          <ReShoesCard className="flex flex-wrap items-center justify-between gap-2 border-[var(--info)]/30 bg-[var(--info-bg)]/40 text-xs">
            <div className="font-bold text-[var(--info)]">
              Kebijakan Perhitungan SLA Workshop: {operationalIntel.slaIncludeHoldTime ? 'Waktu Hold DIHITUNG sebagai durasi SLA' : 'Waktu Hold DIKECUALIKAN dari SLA (Clock Paused saat Hold Disetujui)'}
            </div>
            <StatusBadge
              label={operationalIntel.slaIncludeHoldTime ? 'SLA Include Hold' : 'SLA Exclude Hold'}
              tone={operationalIntel.slaIncludeHoldTime ? 'warning' : 'success'}
            />
          </ReShoesCard>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiMetricCard
              title="Produktivitas Periode"
              value={`${operationalIntel.productivity.pairsCompleted} / ${operationalIntel.productivity.pairsReceived} psg`}
              subtitle={`${operationalIntel.productivity.completedStages} tahap selesai • Utilisasi ${formatPercentOrNa(operationalIntel.productivity.avgTeamUtilizationPct)}`}
              accent="gold"
            />
            <KpiMetricCard
              title="SLA On-Time Rate"
              value={formatPercentOrNa(operationalIntel.sla.onTimePct)}
              subtitle={`Lead time rata-rata ${operationalIntel.sla.avgLeadTimeHours ?? '-'} jam • Overdue aktif: ${operationalIntel.sla.activeOverdueCount}`}
              accent={(operationalIntel.sla.onTimePct ?? 100) >= 85 ? 'success' : 'error'}
            />
            <KpiMetricCard
              title="First Pass Yield & Rework"
              value={formatPercentOrNa(operationalIntel.quality.firstPassYieldPct)}
              subtitle={`Rework ${operationalIntel.quality.reworkCount} kasus • Extra cost ${formatRupiah(operationalIntel.quality.extraMaterialCostRp + operationalIntel.quality.extraLaborCostRp)}`}
              accent={operationalIntel.quality.reworkCount > 0 ? 'warning' : 'success'}
            />
            <KpiMetricCard
              title="Antrean WIP & Bottleneck"
              value={`${operationalIntel.queue.totalWipShoes} psg`}
              subtitle={`Siap dikerjakan: ${operationalIntel.queue.totalReadyStages} • Hold: ${operationalIntel.queue.totalHoldShoes}`}
              accent="info"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ReShoesCard className="space-y-3 text-xs">
              <h3 className="text-sm font-extrabold">Narasi Operasional 4-Layer</h3>
              <div className="space-y-2">
                <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="text-[11px] font-bold uppercase text-[var(--info)]">1. Descriptive</div>
                  <p className="mt-0.5 text-[var(--text-secondary)]">{operationalIntel.narrative.descriptive}</p>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="text-[11px] font-bold uppercase text-[var(--warning)]">2. Diagnostic</div>
                  <p className="mt-0.5 text-[var(--text-secondary)]">{operationalIntel.narrative.diagnostic}</p>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="text-[11px] font-bold uppercase text-[var(--brand-gold)]">3. Predictive</div>
                  <p className="mt-0.5 text-[var(--text-secondary)]">{operationalIntel.narrative.predictive}</p>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="text-[11px] font-bold uppercase text-[var(--success)]">4. Prescriptive</div>
                  <ul className="mt-0.5 list-disc space-y-1 pl-4 text-[var(--text-secondary)]">
                    {operationalIntel.narrative.prescriptive.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </ReShoesCard>

            <ReShoesCard className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold">Analisis Antrean & Bottleneck Tahapan</h3>
                {operationalIntel.queue.bottleneckStage && (
                  <StatusBadge
                    label={`Bottleneck: ${operationalIntel.queue.bottleneckStage.stageName}`}
                    tone="warning"
                  />
                )}
              </div>
              {operationalIntel.queue.waitingBuckets.length === 0 ? (
                <p className="text-[var(--text-muted)]">Belum ada antrean tahap aktif saat ini.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-default)] text-left text-[11px] text-[var(--text-muted)]">
                        <th className="py-2">Tahap</th>
                        <th className="py-2 text-right">Ready</th>
                        <th className="py-2 text-right">Proses</th>
                        <th className="py-2 text-right">QC</th>
                        <th className="py-2 text-right">Hold</th>
                        <th className="py-2 text-right">Avg Wait</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--divider-subtle)]">
                      {operationalIntel.queue.waitingBuckets.map((b) => (
                        <tr key={b.stageKey}>
                          <td className="py-2">
                            <div className="font-bold">{b.stageName}</div>
                            <div className="text-[10px] text-[var(--text-muted)]">{b.serviceLabel}</div>
                          </td>
                          <td className="font-mono-num py-2 text-right font-bold">{b.readyCount}</td>
                          <td className="font-mono-num py-2 text-right">{b.inProgressCount}</td>
                          <td className="font-mono-num py-2 text-right">{b.pendingQcCount}</td>
                          <td className="font-mono-num py-2 text-right">{b.holdCount}</td>
                          <td className="font-mono-num py-2 text-right">{b.avgWaitHours !== null ? `${b.avgWaitHours}j` : '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="border-t border-[var(--divider-subtle)] pt-3">
                <h4 className="mb-2 font-extrabold">Breakdown Kategori Defect Rework</h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {operationalIntel.quality.defectBreakdown.map((d) => (
                    <div key={d.category} className="flex items-center justify-between rounded-xl bg-[var(--surface-secondary)] px-3 py-2">
                      <span className="text-[var(--text-secondary)]">{d.label}</span>
                      <span className="font-mono-num font-bold">{d.count}x</span>
                    </div>
                  ))}
                </div>
              </div>
            </ReShoesCard>
          </div>

          <ReShoesCard className="space-y-3 text-xs">
            <h3 className="text-sm font-extrabold">Performa Produktivitas & SLA Teknisi</h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-default)] text-left text-[11px] text-[var(--text-muted)]">
                    <th className="py-2">Teknisi</th>
                    <th className="py-2">Level</th>
                    <th className="py-2 text-right">Tahap Selesai</th>
                    <th className="py-2 text-right">Avg Menit</th>
                    <th className="py-2 text-right">QC Pass Rate</th>
                    <th className="py-2 text-right">SLA On-Time</th>
                    <th className="py-2 text-right">Upah Periode</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--divider-subtle)]">
                  {operationalIntel.productivity.byTechnician.map((t) => (
                    <tr key={t.technicianId}>
                      <td className="py-2 font-bold">{t.technicianName}</td>
                      <td className="py-2">{t.levelLabel}</td>
                      <td className="font-mono-num py-2 text-right">{t.completedStages}</td>
                      <td className="font-mono-num py-2 text-right">{t.avgMinutesPerStage ?? '-'} mnt</td>
                      <td className="font-mono-num py-2 text-right">{formatPercentOrNa(t.qcPassRatePct)}</td>
                      <td className="font-mono-num py-2 text-right">{formatPercentOrNa(t.slaRatePct)}</td>
                      <td className="font-mono-num py-2 text-right font-bold">{formatRupiah(t.earningsRp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ReShoesCard>
        </div>
      )}

      {/* TAB 3: DAILY OPERATION */}
      {activeTab === 'DAILY' && (
        <div className="space-y-4">
          <ReShoesCard className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--info)]">
              <Activity className="h-4 w-4" />
              Ringkasan Operasional Harian
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {ownerAnalytics.dailyReport.dailyNarrative}
            </p>
          </ReShoesCard>

          <ResponsiveDataView
            data={ownerAnalytics.dailyReport.rows}
            columns={dailyColumns}
            emptyState={
              <EmptyStateCard
                icon={<Calendar className="h-6 w-6" />}
                title="Belum Ada Data Harian"
                subtitle="Belum ada transaksi operasional pada periode ini."
              />
            }
            renderMobileCard={(r) => (
              <ReShoesCard className="space-y-1.5 text-xs">
                <div className="flex justify-between font-bold">
                  <span>
                    {r.dayNameId}, {r.dateLabel}
                  </span>
                  <span className="font-mono-num">{formatRupiah(r.recognizedRevenueRp)}</span>
                </div>
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Order: {r.newOrdersCount} • Pasang: {r.newPairsCount} • Selesai: {r.completedPairsCount}</span>
                  <span className="font-mono-num font-bold text-[var(--success)]">
                    {formatRupiah(r.dailyContributionRp)}
                  </span>
                </div>
              </ReShoesCard>
            )}
          />
        </div>
      )}

      {/* TAB 4: OPEX */}
      {activeTab === 'OPEX' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
              <KpiMetricCard title="OPEX Disetujui" value={formatRupiah(cur.totalOpexRp)} accent="success" />
              <KpiMetricCard title="OPEX Draft" value={formatRupiah(cur.draftOpexRp)} accent="warning" />
              <KpiMetricCard title="OPEX Ditolak" value={formatRupiah(cur.rejectedOpexRp)} accent="error" />
            </div>
            <button
              type="button"
              onClick={() => setOpexModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-bold text-[var(--text-inverted)]"
            >
              <Plus className="h-4 w-4" />
              Catat OPEX Baru
            </button>
          </div>

          <FilterChipRow
            options={[
              { value: 'ALL', label: 'Semua Kategori' },
              ...OPEX_CATEGORIES.map((c) => ({ value: c.code, label: c.label })),
            ]}
            selected={opexCatFilter}
            onSelect={setOpexCatFilter}
          />

          {periodOpexList.length === 0 ? (
            <EmptyStateCard
              icon={<DollarSign className="h-6 w-6" />}
              title="Belum Ada Catatan OPEX"
              subtitle="Tambahkan biaya sewa, listrik, gaji admin, marketing, atau perlengkapan operasional."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {periodOpexList.map((op) => {
                const badge = getStatusToneAndLabel(op.status);
                return (
                  <ReShoesCard key={op.id} className="space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold">{op.title}</span>
                          <StatusBadge label={badge.label} tone={badge.tone} />
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {op.categoryName} • {formatDate(op.expenseDateMillis)} • {op.paymentMethod}
                        </div>
                      </div>
                      <div className="font-mono-num text-sm font-extrabold">{formatRupiah(op.amountRp)}</div>
                    </div>
                    {op.vendorName && <p className="text-[var(--text-secondary)]">Vendor: {op.vendorName}</p>}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider-subtle)] pt-2">
                      <div className="flex gap-1.5">
                        {op.status !== 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() => updateOpexStatus(op.id, 'APPROVED')}
                            className="rounded-lg bg-[var(--success-bg)] px-2.5 py-1 font-bold text-[var(--success)]"
                          >
                            Setujui
                          </button>
                        )}
                        {op.status !== 'REJECTED' && (
                          <button
                            type="button"
                            onClick={() => updateOpexStatus(op.id, 'REJECTED')}
                            className="rounded-lg bg-[var(--error-bg)] px-2.5 py-1 font-bold text-[var(--error)]"
                          >
                            Tolak
                          </button>
                        )}
                        {op.receiptImageDataUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewPhotoUrl(op.receiptImageDataUrl ?? null)}
                            className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 font-semibold"
                          >
                            Lihat Struk
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteOpex(op.id)}
                        className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--error)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </ReShoesCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: PERFORMANCE, SIMULATOR & 4-QUADRANT MATRIX */}
      {activeTab === 'PERFORMANCE' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ReShoesCard className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-[var(--brand-gold)]" />
                  <h3 className="text-sm font-extrabold">Target Keuangan Owner</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setTargetModalOpen(true)}
                  className="rounded-xl border border-[var(--border-default)] px-3 py-1.5 text-xs font-bold"
                >
                  Edit Target
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="text-[var(--text-muted)]">Target Revenue Bulanan</div>
                  <div className="font-mono-num mt-1 text-sm font-extrabold">
                    {formatRupiah(ownerAnalytics.target.targetMonthlyRevenueRp)}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="text-[var(--text-muted)]">Target Contribution Margin</div>
                  <div className="font-mono-num mt-1 text-sm font-extrabold">
                    {ownerAnalytics.target.targetContributionMarginPct}%
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="text-[var(--text-muted)]">Target Operating Margin</div>
                  <div className="font-mono-num mt-1 text-sm font-extrabold">
                    {ownerAnalytics.target.targetOperatingProfitMarginPct}%
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="text-[var(--text-muted)]">Batas Maks. OPEX Ratio</div>
                  <div className="font-mono-num mt-1 text-sm font-extrabold">
                    {ownerAnalytics.target.maxOpexRatioPct}%
                  </div>
                </div>
              </div>
            </ReShoesCard>

            {/* What-If Simulator */}
            <ReShoesCard className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold">Simulator What-If Laba Operasional</h3>
                <button
                  type="button"
                  onClick={() => {
                    setSimPriceDeltaPct(0);
                    setSimCostSavingsPct(0);
                    setSimOpexDeltaPct(0);
                  }}
                  className="text-[11px] font-bold text-[var(--info)] hover:underline"
                >
                  Reset Slider
                </button>
              </div>

              <div>
                <div className="flex justify-between">
                  <span>Kenaikan Harga / Volume</span>
                  <span className="font-mono-num font-bold">{simPriceDeltaPct >= 0 ? `+${simPriceDeltaPct}%` : `${simPriceDeltaPct}%`}</span>
                </div>
                <input
                  type="range"
                  min={-25}
                  max={40}
                  value={simPriceDeltaPct}
                  onChange={(e) => setSimPriceDeltaPct(Number(e.target.value))}
                  className="w-full accent-[#E5B339]"
                />
              </div>
              <div>
                <div className="flex justify-between">
                  <span>Efisiensi Biaya Bahan & Upah</span>
                  <span className="font-mono-num font-bold">-{simCostSavingsPct}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  value={simCostSavingsPct}
                  onChange={(e) => setSimCostSavingsPct(Number(e.target.value))}
                  className="w-full accent-[#167942]"
                />
              </div>
              <div>
                <div className="flex justify-between">
                  <span>Perubahan OPEX</span>
                  <span className="font-mono-num font-bold">{simOpexDeltaPct >= 0 ? `+${simOpexDeltaPct}%` : `${simOpexDeltaPct}%`}</span>
                </div>
                <input
                  type="range"
                  min={-30}
                  max={30}
                  value={simOpexDeltaPct}
                  onChange={(e) => setSimOpexDeltaPct(Number(e.target.value))}
                  className="w-full accent-[#38BDF8]"
                />
              </div>

              <div className="rounded-xl bg-[#101C28] p-3 text-white">
                <div className="flex justify-between">
                  <span className="text-white/75">Proyeksi Operating Profit</span>
                  <span className="font-mono-num text-sm font-extrabold text-[#F5C542]">
                    {formatRupiah(simulatedMetrics.opProfit)}
                  </span>
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-white/70">
                  <span>Selisih vs Aktual ({formatRupiah(cur.operatingProfitRp)})</span>
                  <span className="font-mono-num font-bold">
                    {simulatedMetrics.deltaOpProfit >= 0 ? '+' : ''}
                    {formatRupiah(simulatedMetrics.deltaOpProfit)}
                  </span>
                </div>
              </div>
            </ReShoesCard>
          </div>

          {/* 4-Quadrant Service Profitability Matrix */}
          <div className="space-y-3">
            <h3 className="text-sm font-extrabold">Matriks Profitabilitas 4-Kuadran Layanan</h3>
            {ownerAnalytics.serviceProfitability.length === 0 ? (
              <EmptyStateCard
                icon={<BarChart3 className="h-6 w-6" />}
                title="Belum Ada Layanan Selesai QC"
                subtitle="Profitabilitas per layanan terhitung otomatis setelah order sepatu selesai tahap QC akhir."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {ownerAnalytics.serviceProfitability.map((svc) => (
                  <ReShoesCard key={svc.serviceName} className="space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-extrabold">{svc.serviceName}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {svc.completedPairs} pasang • Rata-rata {formatRupiah(svc.avgPricePerPairRp ?? 0)}
                        </div>
                      </div>
                      <StatusBadge
                        label={SERVICE_QUADRANT_META[svc.quadrant].label}
                        tone={
                          svc.quadrant === 'SCALE_UP'
                            ? 'success'
                            : svc.quadrant === 'OPTIMIZE_PRICE'
                              ? 'warning'
                              : svc.quadrant === 'PROMOTE_UPSELL'
                                ? 'info'
                                : 'error'
                        }
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--surface-secondary)] p-2.5 text-center">
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)]">Revenue</div>
                        <div className="font-mono-num font-bold">{formatRupiah(svc.revenueRp)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)]">Biaya</div>
                        <div className="font-mono-num font-bold">{formatRupiah(svc.materialCostRp + svc.laborCostRp)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)]">Margin</div>
                        <div className="font-mono-num font-extrabold text-[var(--success)]">
                          {formatPercentOrNa(svc.contributionMarginPct)}
                        </div>
                      </div>
                    </div>
                    <p className="text-[var(--text-secondary)]">
                      <span className="font-bold">{SERVICE_QUADRANT_META[svc.quadrant].strategy}: </span>
                      {svc.recommendation}
                    </p>
                  </ReShoesCard>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: AI FINANCIAL ANALYSIS */}
      {activeTab === 'AI_ANALYSIS' && (
        <div className="space-y-4">
          <ReShoesCard className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold">Executive Financial Controller AI (Gemini)</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Menghasilkan narasi analitis berbasis angka aktual terverifikasi + selalu didukung analisis deterministik lokal.
              </p>
            </div>
            <button
              type="button"
              disabled={aiNarrativeState.status === 'loading'}
              onClick={runAiFinancialAnalysis}
              className="inline-flex items-center gap-2 rounded-xl bg-[#E5B339] px-4 py-2.5 text-xs font-extrabold text-[#101C28] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {aiNarrativeState.status === 'loading' ? 'Menganalisis...' : 'Analisis AI Eksekutif (Gemini)'}
            </button>
          </ReShoesCard>

          {aiNarrativeState.status === 'error' && (
            <ReShoesCard className="border-[var(--warning)]/40 bg-[var(--warning-bg)] text-xs text-[var(--warning)]">
              <div className="font-bold">Catatan Layanan AI Server:</div>
              <p className="mt-1">{aiNarrativeState.message}</p>
            </ReShoesCard>
          )}

          {aiNarrativeState.status === 'success' && (
            <ReShoesCard className="space-y-2 border-[var(--brand-gold)]/50">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-[var(--brand-gold)]">Hasil Narasi Gemini AI</span>
                <span className="text-[11px] text-[var(--text-muted)]">{formatDateTime(aiNarrativeState.generatedAt)}</span>
              </div>
              <div className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-primary)]">
                {aiNarrativeState.text}
              </div>
            </ReShoesCard>
          )}

          {/* Deterministic 8-Part Narrative Report */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ReShoesCard className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-extrabold">1. Executive Summary</h4>
                <StatusBadge
                  label={`Prioritas: ${PRIORITY_LEVEL_LABELS[ownerAnalytics.narrative.priorityLevel]}`}
                  tone={
                    ownerAnalytics.narrative.priorityLevel === 'HIGH'
                      ? 'error'
                      : ownerAnalytics.narrative.priorityLevel === 'MEDIUM'
                        ? 'warning'
                        : 'success'
                  }
                />
              </div>
              <p className="leading-relaxed text-[var(--text-secondary)]">
                {ownerAnalytics.narrative.executiveSummary}
              </p>
            </ReShoesCard>

            <ReShoesCard className="space-y-2 text-xs">
              <h4 className="font-extrabold">2. Financial Performance</h4>
              <pre className="whitespace-pre-wrap font-sans leading-relaxed text-[var(--text-secondary)]">
                {ownerAnalytics.narrative.financialPerformance}
              </pre>
            </ReShoesCard>

            <ReShoesCard className="space-y-2 text-xs">
              <h4 className="font-extrabold">3. Operational Performance</h4>
              <p className="leading-relaxed text-[var(--text-secondary)]">
                {ownerAnalytics.narrative.operationalPerformance}
              </p>
            </ReShoesCard>

            <ReShoesCard className="space-y-2 text-xs">
              <h4 className="font-extrabold">4. Financial Impact & Cash Bridge</h4>
              <p className="leading-relaxed text-[var(--text-secondary)]">
                {ownerAnalytics.narrative.financialImpact}
              </p>
            </ReShoesCard>

            <ReShoesCard className="space-y-2 text-xs">
              <h4 className="font-extrabold">5. Business Risk</h4>
              <pre className="whitespace-pre-wrap font-sans leading-relaxed text-[var(--text-secondary)]">
                {ownerAnalytics.narrative.businessRisk}
              </pre>
            </ReShoesCard>

            <ReShoesCard className="space-y-2 text-xs">
              <h4 className="font-extrabold">6. Strategic Insight</h4>
              <p className="leading-relaxed text-[var(--text-secondary)]">
                {ownerAnalytics.narrative.strategicInsight}
              </p>
            </ReShoesCard>
          </div>

          <ReShoesCard className="space-y-3 text-xs">
            <h4 className="font-extrabold">7. Rencana Aksi Prioritas Owner</h4>
            <div className="space-y-2">
              {ownerAnalytics.narrative.actionPlan.map((act, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-xl bg-[var(--surface-secondary)] p-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        label={PRIORITY_LEVEL_LABELS[act.priority]}
                        tone={act.priority === 'HIGH' ? 'error' : act.priority === 'MEDIUM' ? 'warning' : 'success'}
                      />
                      <span className="font-extrabold">{act.area}</span>
                    </div>
                    <p className="text-[var(--text-secondary)]">Temuan: {act.issueOrOpportunity}</p>
                    <p className="font-semibold">Aksi: {act.action}</p>
                    <p className="text-[11px] text-[var(--success)]">Dampak: {act.expectedImpact}</p>
                  </div>
                </div>
              ))}
            </div>
            {ownerAnalytics.narrative.dataCompletenessNotes.length > 0 && (
              <div className="rounded-xl border border-[var(--border-default)] p-3">
                <div className="font-bold">Catatan Kelengkapan Data:</div>
                <ul className="mt-1 list-disc pl-4 text-[var(--text-secondary)]">
                  {ownerAnalytics.narrative.dataCompletenessNotes.map((n, idx) => (
                    <li key={idx}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </ReShoesCard>
        </div>
      )}

      {/* TAB 7: EXECUTIVE REPORTS */}
      {activeTab === 'REPORTS' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(OWNER_REPORT_META) as OwnerFinancialReportType[]).map((type) => (
            <ReShoesCard key={type} className="flex flex-col justify-between gap-4">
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
                Pratinjau & Cetak PDF
              </button>
            </ReShoesCard>
          ))}
        </div>
      )}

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
                <option value="APPROVED">Disetujui (Masuk P&L)</option>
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
