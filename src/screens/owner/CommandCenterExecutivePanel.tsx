import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Layers,
  ShieldAlert,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  CompactTabBar,
  KpiMetricCard,
  PaginationBar,
  ReShoesCard,
  ResponsiveSvgChart,
  StatusBadge,
} from '../../components/SharedComponents';
import type { BreakEvenAnalysis, CashFlowSummary } from '../../domain/biFinancialServices';
import type { CapacityPlanningSummary } from '../../domain/biOperationalServices';
import type { LoyaltyAnalyticsSummary } from '../../domain/biCustomerAiServices';
import type { FinancialChartsBundle, OwnerFinancialAnalytics } from '../../domain/financialEngine';
import { formatPercentOrNa, formatSignedGrowthOrNa } from '../../domain/financialEngine';
import type { OperationalIntelligenceBundle } from '../../domain/operationalEngine';
import type { HrisAnalyticsSummary } from '../../domain/hrisAttendanceEngine';
import type { KasDapurLedgerAnalytics } from '../../domain/kasDapurEngine';
import type { AnomalyAlert, AppScreenId, FinancialPeriodSnapshot } from '../../types/models';
import { formatDateTime, formatRupiah } from '../../utils/formatters';

interface ExecutivePanelProps {
  analytics: OwnerFinancialAnalytics;
  chartsBundle: FinancialChartsBundle;
  cashFlow: CashFlowSummary;
  bep: BreakEvenAnalysis;
  operationalIntel: OperationalIntelligenceBundle;
  capacity: CapacityPlanningSummary;
  loyalty: LoyaltyAnalyticsSummary;
  anomalyAlerts: AnomalyAlert[];
  snapshots: FinancialPeriodSnapshot[];
  hrisSummary?: HrisAnalyticsSummary;
  kasDapurSummary?: KasDapurLedgerAnalytics;
  onOpenScreen?: (screen: AppScreenId) => void;
  onEditTarget: () => void;
  onJumpSection: (section: 'FINANCIAL' | 'OPERATIONAL' | 'CUSTOMER' | 'AI' | 'REPORTS' | 'SETTINGS') => void;
}

export const CommandCenterExecutivePanel: React.FC<ExecutivePanelProps> = ({
  analytics,
  chartsBundle,
  cashFlow,
  bep,
  operationalIntel,
  capacity,
  loyalty,
  anomalyAlerts,
  snapshots,
  hrisSummary,
  kasDapurSummary,
  onOpenScreen,
  onEditTarget,
  onJumpSection,
}) => {
  const [showKpiDictionary, setShowKpiDictionary] = useState(false);
  const [execTab, setExecTab] = useState<'KPI' | 'CHARTS' | 'HRIS_KAS'>('KPI');
  const [chartPage, setChartPage] = useState(1);
  const [chartPageSize, setChartPageSize] = useState(4);
  const [snapshotPage, setSnapshotPage] = useState(1);
  const cur = analytics.current;
  const win = analytics.window;
  const openAnomalies = anomalyAlerts.filter((a) => a.status === 'OPEN' || a.status === 'INVESTIGATING');
  const revProgressPct =
    analytics.target.targetMonthlyRevenueRp > 0
      ? Math.min(100, Math.round((cur.recognizedRevenueRp / analytics.target.targetMonthlyRevenueRp) * 100))
      : 0;

  const execTabs = [
    { id: 'KPI' as const, label: 'Ringkasan 15 KPI & Target' },
    { id: 'CHARTS' as const, label: '10 Grafik & Jembatan Kas' },
    ...(hrisSummary && kasDapurSummary ? [{ id: 'HRIS_KAS' as const, label: 'HRIS GPS & Kas Dapur' }] : []),
  ];

  const svgCharts = [
    {
      key: 'rev',
      node: (
        <ResponsiveSvgChart
          title="1. Trend Revenue Diakui"
          subtitle="Pendapatan akrual harian dari sepatu selesai QC"
          type="line"
          data={chartsBundle.revenueTrend}
          primaryLabel="Revenue"
          primaryColor="#FACC15"
        />
      ),
    },
    {
      key: 'svc',
      node: (
        <ResponsiveSvgChart
          title="2. Revenue per Layanan"
          subtitle="Kontribusi layanan selesai QC pada periode aktif"
          type="horizontal_bar"
          data={chartsBundle.revenueByService}
          primaryColor="#38BDF8"
        />
      ),
    },
    {
      key: 'seg',
      node: (
        <ResponsiveSvgChart
          title="3. Revenue Customer Retail vs Mitra B2B"
          subtitle="Proporsi segmen pelanggan ritel & reseller/mitra"
          type="donut"
          data={chartsBundle.retailVsPartner}
        />
      ),
    },
    {
      key: 'hpp',
      node: (
        <ResponsiveSvgChart
          title="4. Komposisi HPP / Direct Costs"
          subtitle="Material dikonsumsi, upah teknisi QC, dan direct cost lainnya"
          type="donut"
          data={chartsBundle.hppComposition}
        />
      ),
    },
    {
      key: 'mat_lab',
      node: (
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
      ),
    },
    {
      key: 'gross',
      node: (
        <ResponsiveSvgChart
          title="6. Trend Gross / Contribution Profit"
          subtitle="Margin kontribusi harian setelah dikurangi HPP"
          type="line"
          data={chartsBundle.grossProfitTrend}
          primaryLabel="Gross Profit"
          primaryColor="#22C55E"
        />
      ),
    },
    {
      key: 'net',
      node: (
        <ResponsiveSvgChart
          title="7. Trend Laba Bersih (Net Profit)"
          subtitle="Estimasi laba bersih harian setelah OPEX & pajak"
          type="line"
          data={chartsBundle.netProfitTrend}
          primaryLabel="Net Profit"
          primaryColor="#A78BFA"
        />
      ),
    },
    {
      key: 'opex',
      node: (
        <ResponsiveSvgChart
          title="8. Breakdown OPEX Approved"
          subtitle="Distribusi biaya operasional per kategori"
          type="horizontal_bar"
          data={chartsBundle.opexBreakdown}
          primaryColor="#F59E0B"
        />
      ),
    },
    {
      key: 'cash',
      node: (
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
      ),
    },
    {
      key: 'ar',
      node: (
        <ResponsiveSvgChart
          title="10. AR Aging (Umur Piutang Order)"
          subtitle="Distribusi piutang Customer & Mitra belum lunas"
          type="bar"
          data={chartsBundle.arAging}
          primaryLabel="Nominal Piutang"
          primaryColor="#EF4444"
        />
      ),
    },
  ];

  const totalChartPages = Math.max(1, Math.ceil(svgCharts.length / chartPageSize));
  const safeChartPage = Math.min(Math.max(1, chartPage), totalChartPages);
  const visibleCharts = svgCharts.slice((safeChartPage - 1) * chartPageSize, safeChartPage * chartPageSize);

  const snapshotPageSize = 4;
  const safeSnapshotPage = Math.min(Math.max(1, snapshotPage), Math.max(1, Math.ceil(snapshots.length / snapshotPageSize)));
  const visibleSnapshots = snapshots.slice((safeSnapshotPage - 1) * snapshotPageSize, safeSnapshotPage * snapshotPageSize);

  const kpiDefinitions: Array<{ kpi: string; formula: string; source: string }> = [
    { kpi: '1. Pendapatan Diakui', formula: 'Akrual subtotal layanan sepatu selesai QC − diskon proporsional', source: 'shoes.recognizedRevenueAtMillis + orders.discountRp' },
    { kpi: '2. Kas Masuk / Keluar', formula: 'Total cash inflow (POS + kas masuk lain) − outflow (OPEX, payroll, stok masuk)', source: 'paymentTransactions, payrollPayments, operatingExpenses, inventoryMovements' },
    { kpi: '3. Contribution Profit', formula: 'Pendapatan Diakui − Total HPP Langsung (material terpakai + upah QC + direct cost)', source: 'shoes + technician_earnings + pairInventoryUsage + materialConsumptionRecords' },
    { kpi: '4. Operating Profit (EBIT)', formula: 'Contribution Profit − Total OPEX berstatus APPROVED', source: 'Accrual P&L + operatingExpenses (APPROVED)' },
    { kpi: '5. Laba Bersih (Net)', formula: 'EBIT + Pendapatan Lain-lain − Pengeluaran Lain-lain − Pajak', source: 'operatingExpenses + otherFinancialEntries' },
    { kpi: '6. Rasio OPEX', formula: '(Total OPEX APPROVED / Pendapatan Diakui) × 100%', source: 'operatingExpenses vs Recognized Revenue' },
    { kpi: '7. Posisi Kas & Runway', formula: 'Saldo awal akun kas + Net Cash Flow; Runway = Kas / Burn Harian (jika defisit & >=7 hari)', source: 'cashAccounts + cashTransactions + Cash Flow Ledger' },
    { kpi: '8. Progress BEP', formula: '(Omzet Aktual / BEP Omzet) × 100%, BEP = Fixed Cost / CM Ratio', source: 'operatingExpenses (fixed) + Contribution Margin Ratio' },
    { kpi: '9. Order & Pasang', formula: 'Jumlah order & pasang sepatu selesai QC pada periode aktif vs masuk periode', source: 'orders + shoes' },
    { kpi: '10. SLA On-Time', formula: 'Persentase sepatu selesai sebelum deadlineMillis (exclude HOLD jika diatur)', source: 'shoes.deadlineMillis + recognizedRevenueAtMillis + holdRequests' },
    { kpi: '11. First Pass QC & Rework', formula: '(QC APPROVED tanpa reject / Total QC) × 100% dan jumlah kasus rework', source: 'qcInspections + reworkRecords' },
    { kpi: '12. Utilisasi Kapasitas', formula: '(Total estimasi menit antrean WIP terbuka / Kapasitas harian teknisi aktif) × 100%', source: 'technicians + work_assignments + templates + capacityConfig' },
    { kpi: '13. Piutang AR & DP', formula: 'Piutang = Tagihan − Terbayar (UNPAID/DP/INVOICED); Unearned DP = kas sebelum QC selesai', source: 'orders + shoes recognition bridge' },
    { kpi: '14. Loyalty & Member', formula: 'Member aktif terdaftar, saldo poin beredar × nilai tukar Rp per poin', source: 'customerMemberships + loyaltyConfig + loyaltyTransactions' },
    { kpi: '15. Anomali Terbuka', formula: 'Jumlah temuan OPEN / INVESTIGATING (diskon ekstrem, reversal, overuse BOM, OPEX spike)', source: 'anomalyAlerts (deteksi transaksi aktual)' },
  ];

  return (
    <div className="space-y-3">
      <CompactTabBar
        tabs={execTabs}
        activeTab={execTab}
        onChange={(tabId) => {
          setExecTab(tabId);
          setChartPage(1);
          setSnapshotPage(1);
        }}
        ariaLabel="Sub-menu ringkasan eksekutif"
      />

      {execTab === 'KPI' && (
        <div className="space-y-3">
          {/* 15 Core Executive KPIs */}
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        <KpiMetricCard
          title="1. Pendapatan Diakui"
          value={formatRupiah(cur.recognizedRevenueRp)}
          subtitle={`Growth ${formatSignedGrowthOrNa(analytics.revenueGrowthPct)} vs ${win.prevLabel}`}
          accent="gold"
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="2. Kas Masuk / Keluar"
          value={formatRupiah(cashFlow.netCashFlowRp)}
          subtitle={`In ${formatRupiah(cashFlow.cashInflowRp)} • Out ${formatRupiah(cashFlow.cashOutflowRp)}`}
          accent={cashFlow.netCashFlowRp >= 0 ? 'success' : 'error'}
          icon={<Wallet className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="3. Contribution Profit"
          value={formatRupiah(cur.contributionProfitRp)}
          subtitle={`Margin ${formatPercentOrNa(cur.contributionMarginPct)} (Target ${formatPercentOrNa(analytics.target.targetContributionMarginPct)})`}
          accent="info"
          icon={<Layers className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="4. Operating Profit (EBIT)"
          value={formatRupiah(cur.operatingProfitRp)}
          subtitle={`Margin ${formatPercentOrNa(cur.operatingProfitMarginPct)} • OPEX ${formatPercentOrNa(cur.opexRatioPct)}`}
          accent={cur.operatingProfitRp >= 0 ? 'success' : 'error'}
          icon={<BarChart3 className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="5. Laba Bersih (Net)"
          value={formatRupiah(cur.netProfitRp)}
          subtitle={`Net Margin ${formatPercentOrNa(cur.netProfitMarginPct)}`}
          accent={cur.netProfitRp >= 0 ? 'success' : 'error'}
          icon={<Coins className="h-4 w-4" />}
        />

        <KpiMetricCard
          title="6. Rasio OPEX"
          value={formatPercentOrNa(cur.opexRatioPct)}
          subtitle={`Approved ${formatRupiah(cur.totalOpexRp)} (Batas ${analytics.target.maxOpexRatioPct}%)`}
          accent={(cur.opexRatioPct ?? 0) <= analytics.target.maxOpexRatioPct ? 'success' : 'warning'}
        />
        <KpiMetricCard
          title="7. Posisi Kas & Runway"
          value={formatRupiah(cashFlow.closingCashRp)}
          subtitle={
            cashFlow.cashRunwayDays !== null
              ? `Runway ${cashFlow.cashRunwayDays} hari`
              : cashFlow.cashRunwayStatus === 'POSITIVE_CASHFLOW'
                ? 'Arus kas positif'
                : 'Histori kas < 7 hari'
          }
          accent={cashFlow.closingCashRp > 0 ? 'success' : 'error'}
          onClick={() => onJumpSection('FINANCIAL')}
        />
        <KpiMetricCard
          title="8. Progress BEP"
          value={
            bep.bepRevenueRp !== null
              ? `${Math.min(999, Math.round((bep.actualRevenueRp / Math.max(1, bep.bepRevenueRp)) * 100))}%`
              : 'N/A'
          }
          subtitle={
            bep.bepRevenueRp !== null
              ? `Target ${formatRupiah(bep.bepRevenueRp)} (${bep.bepPairs ?? '-'} psg)`
              : 'CM belum positif'
          }
          accent={bep.bepReached ? 'success' : 'warning'}
          onClick={() => onJumpSection('FINANCIAL')}
        />
        <KpiMetricCard
          title="9. Order & Pasang"
          value={`${cur.completedOrdersCount} / ${cur.completedPairsCount} psg`}
          subtitle={`Diterima periode: ${operationalIntel.productivity.pairsReceived} psg`}
          accent="neutral"
        />
        <KpiMetricCard
          title="10. SLA On-Time"
          value={formatPercentOrNa(operationalIntel.sla.onTimePct)}
          subtitle={`Overdue aktif: ${operationalIntel.sla.activeOverdueCount} • WIP ${capacity.wipTotalStages} thp`}
          accent={(operationalIntel.sla.onTimePct ?? 100) >= 85 ? 'success' : 'error'}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />

        <KpiMetricCard
          title="11. First Pass QC & Rework"
          value={formatPercentOrNa(cur.qcPassRatePct)}
          subtitle={`Rework: ${operationalIntel.quality.reworkCount} kasus`}
          accent={operationalIntel.quality.reworkCount === 0 ? 'success' : 'warning'}
        />
        <KpiMetricCard
          title="12. Utilisasi Kapasitas"
          value={`${capacity.utilizationPct}%`}
          subtitle={`${capacity.activeTechsCount} teknisi aktif • Backlog ${capacity.estimatedBacklogDays ?? '-'} hr`}
          accent={capacity.utilizationPct > 100 ? 'error' : capacity.utilizationPct >= 80 ? 'warning' : 'info'}
          onClick={() => onJumpSection('OPERATIONAL')}
        />
        <KpiMetricCard
          title="13. Piutang AR & DP"
          value={formatRupiah(cur.posReceivablesRp)}
          subtitle={`DP belum diakui: ${formatRupiah(cur.unearnedDpRp)}`}
          accent={cur.posReceivablesRp > 0 ? 'warning' : 'neutral'}
        />
        <KpiMetricCard
          title="14. Loyalty & Member"
          value={`${loyalty.totalMembers} member`}
          subtitle={`Poin aktif: ${loyalty.totalPointsOutstanding.toLocaleString('id-ID')} (${formatRupiah(loyalty.estimatedLiabilityRp)})`}
          accent="purple"
          icon={<Users className="h-4 w-4" />}
          onClick={() => onJumpSection('CUSTOMER')}
        />
        <KpiMetricCard
          title="15. Anomali Terbuka"
          value={`${openAnomalies.length} temuan`}
          subtitle={openAnomalies.length > 0 ? 'Perlu review audit Owner' : 'Tidak ada temuan terbuka'}
          accent={openAnomalies.length > 0 ? 'error' : 'success'}
          icon={openAnomalies.length > 0 ? <ShieldAlert className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
          onClick={() => onJumpSection('FINANCIAL')}
        />
          </div>

          {/* Expandable 15 KPI Definitions, Formulas & Authoritative Sources */}
          <ReShoesCard className="space-y-2.5">
            <button
              type="button"
              onClick={() => setShowKpiDictionary((v) => !v)}
              className="flex w-full items-center justify-between gap-2 text-left text-xs font-extrabold"
            >
              <span className="inline-flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[var(--brand-gold)]" />
                Kamus Definisi, Rumus &amp; Sumber Data 15 KPI Eksekutif ({win.label})
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--info)]">
                {showKpiDictionary ? 'Tutup' : 'Lihat Referensi'}
                {showKpiDictionary ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </span>
            </button>
            {showKpiDictionary && (
              <div className="grid grid-cols-1 gap-2 border-t border-[var(--divider-subtle)] pt-2.5 text-[11px] md:grid-cols-2 lg:grid-cols-3">
                {kpiDefinitions.map((item) => (
                  <div key={item.kpi} className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5">
                    <div className="font-bold text-[var(--text-primary)]">{item.kpi}</div>
                    <div className="mt-0.5 text-[var(--text-secondary)]">Rumus: {item.formula}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-[var(--text-muted)]">Sumber: {item.source}</div>
                  </div>
                ))}
              </div>
            )}
          </ReShoesCard>

          {/* Target progress + Snapshots */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <ReShoesCard className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold">Pencapaian Target Owner</h3>
                <button
                  type="button"
                  onClick={onEditTarget}
                  className="text-xs font-bold text-[var(--info)] hover:underline"
                >
                  Ubah Target
                </button>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span>Target Pendapatan Bulanan</span>
                  <span className="font-mono-num font-bold">
                    {revProgressPct}% ({formatRupiah(cur.recognizedRevenueRp)} /{' '}
                    {formatRupiah(analytics.target.targetMonthlyRevenueRp)})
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

            <ReShoesCard className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold">Snapshot Periode Terkunci ({snapshots.length})</h3>
                <StatusBadge label="Audit Snapshot" tone="neutral" />
              </div>
              {snapshots.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Belum ada snapshot dikunci. Klik tombol &ldquo;Kunci Snapshot Periode&rdquo; di kanan atas untuk
                  membekukan angka P&amp;L periode aktif.
                </p>
              ) : (
                <div className="space-y-2 text-xs">
                  {visibleSnapshots.map((snap) => (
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
                  {snapshots.length > snapshotPageSize && (
                    <PaginationBar
                      currentPage={safeSnapshotPage}
                      totalItems={snapshots.length}
                      pageSize={snapshotPageSize}
                      onPageChange={setSnapshotPage}
                      itemLabel="snapshot"
                    />
                  )}
                </div>
              )}
            </ReShoesCard>
          </div>
        </div>
      )}

      {execTab === 'CHARTS' && (
        <div className="space-y-3">
          {/* Cash vs Accrual + Segment + Asset Bridge */}
          <ReShoesCard className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold">Jembatan Kas, Piutang AR, Segmen Customer/Mitra &amp; Aset Persediaan</h3>
          <span className="text-[11px] text-[var(--text-muted)]">
            Stok bahan hanya masuk HPP saat dikonsumsi produksi
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">Kas Masuk POS Periode</div>
            <div className="font-mono-num mt-1 text-base font-extrabold">{formatRupiah(cur.posCashCollectedRp)}</div>
          </div>
          <div className="rounded-xl border border-[var(--warning)]/25 bg-[var(--warning-bg)] p-3">
            <div className="text-[11px] text-[var(--warning)]">DP Belum Diakui</div>
            <div className="font-mono-num mt-1 text-base font-extrabold text-[var(--warning)]">
              {formatRupiah(cur.unearnedDpRp)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--error)]/25 bg-[var(--error-bg)] p-3">
            <div className="text-[11px] text-[var(--error)]">Piutang AR (Retail / Mitra)</div>
            <div className="font-mono-num mt-1 text-base font-extrabold text-[var(--error)]">
              {formatRupiah(cur.posReceivablesRp)}
            </div>
            <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
              Retail {formatRupiah(cur.retailReceivablesRp)} • Mitra {formatRupiah(cur.partnerReceivablesRp)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--info)]/25 bg-[var(--info-bg)] p-3">
            <div className="text-[11px] text-[var(--info)]">Revenue Retail vs Mitra</div>
            <div className="font-mono-num mt-1 text-xs font-extrabold text-[var(--info)]">
              {formatRupiah(cur.retailRevenueRp)} / {formatRupiah(cur.partnerRevenueRp)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--success)]/25 bg-[var(--success-bg)] p-3">
            <div className="text-[11px] text-[var(--success)]">Nilai Aset Persediaan</div>
            <div className="font-mono-num mt-1 text-base font-extrabold text-[var(--success)]">
              {formatRupiah(cur.inventoryAssetValueRp)}
            </div>
          </div>
        </div>
      </ReShoesCard>

      {/* 10 Data-Driven SVG Charts (Paginated) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold">Visualisasi Keuangan &amp; Arus Kas (10 Grafik SVG Aktual)</h3>
        </div>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {visibleCharts.map((chart) => (
            <React.Fragment key={chart.key}>{chart.node}</React.Fragment>
          ))}
        </div>
        <PaginationBar
          currentPage={safeChartPage}
          totalItems={svgCharts.length}
          pageSize={chartPageSize}
          onPageChange={setChartPage}
          onPageSizeChange={(size) => {
            setChartPageSize(size);
            setChartPage(1);
          }}
          pageSizeOptions={[2, 4, 6, 10]}
          itemLabel="grafik"
        />
      </div>
        </div>
      )}

      {/* Module 3 & 9: HRIS Discipline, GPS Compliance & Kas Dapur Prescriptive Intelligence */}
      {execTab === 'HRIS_KAS' && hrisSummary && kasDapurSummary && (
        <ReShoesCard className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">Intelijen SDM (HRIS GPS) &amp; Kas Dapur Internal</h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Pemantauan kedisiplinan tim, denda terpisah dari komisi, dan likuiditas kas pantry workshop
              </p>
            </div>
            {onOpenScreen && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenScreen('hr_management')}
                  className="rounded-xl border border-[var(--border-default)] px-3 py-1 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                >
                  Buka HRIS Center
                </button>
                <button
                  type="button"
                  onClick={() => onOpenScreen('kas_dapur')}
                  className="rounded-xl border border-[var(--border-default)] px-3 py-1 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                >
                  Buka Kas Dapur
                </button>
                <button
                  type="button"
                  onClick={() => onOpenScreen('report_center')}
                  className="rounded-xl bg-[var(--primary)] px-3 py-1 text-xs font-bold text-[var(--text-inverted)]"
                >
                  Ekspor PDF / Excel
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 text-xs">
            <div className="rounded-xl border border-[var(--border-default)] p-3">
              <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Kehadiran Hari Ini</div>
              <div className="font-mono-num mt-1 text-base font-extrabold">
                {hrisSummary.todayPresent + hrisSummary.todayLate} / {hrisSummary.activeStaffCount}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Disiplin bulan ini: {hrisSummary.monthPresenceRatePct}%
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-default)] p-3">
              <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Denda → Kas Dapur</div>
              <div className="font-mono-num mt-1 text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                {formatRupiah(hrisSummary.totalPenaltiesCollectedRp)}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Pending setor: {formatRupiah(hrisSummary.totalPenaltiesPendingRp)}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-default)] p-3">
              <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Saldo Kas Dapur</div>
              <div className="font-mono-num mt-1 text-base font-extrabold">
                {formatRupiah(kasDapurSummary.currentBalanceRp)}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Keluar bulan ini: {formatRupiah(kasDapurSummary.monthTotalExpenseRp)}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-default)] p-3">
              <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Antrean Verifikasi</div>
              <div className="font-mono-num mt-1 text-base font-extrabold">
                {hrisSummary.todayPendingVerification + hrisSummary.disputedPenaltiesCount + kasDapurSummary.pendingRequestsCount} item
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                GPS {hrisSummary.monthGpsFlaggedCount} · Belanja {kasDapurSummary.pendingRequestsCount}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 text-xs">
            {[...hrisSummary.insights.slice(0, 2), ...kasDapurSummary.insights.slice(0, 2)].map((ins) => (
              <div
                key={ins.id}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-2.5"
              >
                <div className="font-bold text-[var(--text-primary)]">{ins.title}</div>
                <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{ins.recommendation}</div>
              </div>
            ))}
          </div>
        </ReShoesCard>
      )}
    </div>
  );
};
