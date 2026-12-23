import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  DollarSign,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sliders,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  FilterChipRow,
  KpiMetricCard,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ReShoesCard,
  ResponsiveDataView,
  ResponsiveSvgChart,
  StatusBadge,
  TableColumn,
  getStatusToneAndLabel,
} from '../../components/SharedComponents';
import {
  BreakEvenAnalysis,
  BudgetVarianceRow,
  CashFlowSummary,
  FinancialForecastReport,
  computeBreakEvenAnalysis,
} from '../../domain/biFinancialServices';
import {
  DailyOperationRow,
  OwnerFinancialAnalytics,
  SERVICE_QUADRANT_META,
  formatPercentOrNa,
} from '../../domain/financialEngine';
import {
  AnomalyAlert,
  AnomalyAlertStatus,
  BudgetPeriodType,
  BudgetTargetType,
  CashAccount,
  CashAccountType,
  CashTransaction,
  CashTransactionCategory,
  CashTransactionDirection,
  OPEX_CATEGORIES,
  OTHER_FINANCIAL_TYPE_LABELS,
  OperatingExpense,
  OpexStatus,
  OtherFinancialEntry,
} from '../../types/models';
import { formatDate, formatDateTime, formatRupiah } from '../../utils/formatters';

export type FinancialSubTab =
  | 'PNL'
  | 'CASHFLOW'
  | 'BEP'
  | 'BUDGET'
  | 'FORECAST'
  | 'ANOMALY'
  | 'OPEX'
  | 'DAILY'
  | 'MATRIX_SIMULATOR';

interface FinancialPanelProps {
  analytics: OwnerFinancialAnalytics;
  cashFlow: CashFlowSummary;
  cashAccounts: CashAccount[];
  cashTransactions: CashTransaction[];
  bep: BreakEvenAnalysis;
  budgetVariances: BudgetVarianceRow[];
  forecastHorizon: 7 | 30 | 90;
  setForecastHorizon: (h: 7 | 30 | 90) => void;
  forecast: FinancialForecastReport;
  anomalyAlerts: AnomalyAlert[];
  operatingExpenses: OperatingExpense[];
  otherFinancialEntries: OtherFinancialEntry[];
  onOpenOpexModal: () => void;
  onUpdateOpexStatus: (id: string, status: OpexStatus) => void | Promise<unknown>;
  onDeleteOpex: (id: string) => void | Promise<unknown>;
  onPreviewOpexReceipt: (url: string) => void;
  onOpenOtherModal: () => void;
  onDeleteOtherEntry: (id: string) => void | Promise<unknown>;
  onUpsertCashAccount: (input: {
    id?: string;
    name: string;
    accountType: CashAccountType;
    openingBalanceRp: number;
    notes?: string;
  }) => Promise<{ ok: boolean }>;
  onRecordCashTx: (input: {
    accountId: string;
    direction: CashTransactionDirection;
    category: CashTransactionCategory;
    amountRp: number;
    notes: string;
  }) => Promise<{ ok: boolean }>;
  onCreateBudget: (input: {
    title: string;
    periodKey: string;
    periodType: BudgetPeriodType;
    targetType: BudgetTargetType;
    categoryCode: string;
    costCenter: string;
    budgetAmountRp: number;
    notes?: string;
  }) => Promise<{ ok: boolean }>;
  onApproveBudget: (budgetId: string, lock?: boolean) => Promise<{ ok: boolean }>;
  onReviseBudget: (
    budgetId: string,
    input: { newAmountRp: number; reason: string; forceOverride?: boolean }
  ) => Promise<{ ok: boolean }>;
  onScanAnomalies: () => Promise<{ ok: boolean }>;
  onUpdateAnomalyStatus: (
    anomalyId: string,
    input: { status: AnomalyAlertStatus; investigationNotes?: string }
  ) => Promise<{ ok: boolean }>;
}

const CASH_CATEGORY_OPTIONS: Array<{ value: CashTransactionCategory; label: string; dir: CashTransactionDirection }> = [
  { value: 'OWNER_CAPITAL_IN', label: 'Setoran Modal Owner', dir: 'INFLOW' },
  { value: 'OTHER_INFLOW', label: 'Penerimaan Kas Lainnya', dir: 'INFLOW' },
  { value: 'OWNER_DRAWING', label: 'Prive / Penarikan Owner', dir: 'OUTFLOW' },
  { value: 'OTHER_OUTFLOW', label: 'Pengeluaran Kas Lainnya', dir: 'OUTFLOW' },
];

export const CommandCenterFinancialPanel: React.FC<FinancialPanelProps> = ({
  analytics,
  cashFlow,
  cashAccounts,
  cashTransactions,
  bep,
  budgetVariances,
  forecastHorizon,
  setForecastHorizon,
  forecast,
  anomalyAlerts,
  operatingExpenses,
  otherFinancialEntries,
  onOpenOpexModal,
  onUpdateOpexStatus,
  onDeleteOpex,
  onPreviewOpexReceipt,
  onOpenOtherModal,
  onDeleteOtherEntry,
  onUpsertCashAccount,
  onRecordCashTx,
  onCreateBudget,
  onApproveBudget,
  onReviseBudget,
  onScanAnomalies,
  onUpdateAnomalyStatus,
}) => {
  const [subTab, setSubTab] = useState<FinancialSubTab>('CASHFLOW');
  const [opexCatFilter, setOpexCatFilter] = useState<string>('ALL');
  const [cashTxPage, setCashTxPage] = useState(1);
  const [budgetPage, setBudgetPage] = useState(1);
  const [anomalyPage, setAnomalyPage] = useState(1);
  const [opexPage, setOpexPage] = useState(1);
  const [matrixPage, setMatrixPage] = useState(1);
  const [otherEntryPage, setOtherEntryPage] = useState(1);

  // Cash modals
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<CashAccountType>('BANK_TRANSFER');
  const [accOpeningRp, setAccOpeningRp] = useState(0);
  const [accNotes, setAccNotes] = useState('');

  const [cashTxModalOpen, setCashTxModalOpen] = useState(false);
  const [txAccountId, setTxAccountId] = useState(cashAccounts[0]?.id ?? '');
  const [txCategory, setTxCategory] = useState<CashTransactionCategory>('OWNER_CAPITAL_IN');
  const [txDirection, setTxDirection] = useState<CashTransactionDirection>('INFLOW');
  const [txAmountRp, setTxAmountRp] = useState(0);
  const [txNotes, setTxNotes] = useState('');

  // BEP Simulator
  const [bepPriceDeltaPct, setBepPriceDeltaPct] = useState(0);
  const [bepFixedDeltaPct, setBepFixedDeltaPct] = useState(0);
  const [bepVarDeltaPct, setBepVarDeltaPct] = useState(0);

  // What-If Simulator
  const [simPriceDeltaPct, setSimPriceDeltaPct] = useState(0);
  const [simCostSavingsPct, setSimCostSavingsPct] = useState(0);
  const [simOpexDeltaPct, setSimOpexDeltaPct] = useState(0);

  // Budget modals
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [bdgTitle, setBdgTitle] = useState('');
  const [bdgPeriodKey, setBdgPeriodKey] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [bdgPeriodType, setBdgPeriodType] = useState<BudgetPeriodType>('MONTHLY');
  const [bdgTargetType, setBdgTargetType] = useState<BudgetTargetType>('EXPENSE');
  const [bdgCategoryCode, setBdgCategoryCode] = useState('TOTAL_OPEX');
  const [bdgCostCenter, setBdgCostCenter] = useState('WORKSHOP');
  const [bdgAmountRp, setBdgAmountRp] = useState(0);
  const [bdgNotes, setBdgNotes] = useState('');

  const [reviseBudgetId, setReviseBudgetId] = useState<string | null>(null);
  const [reviseAmountRp, setReviseAmountRp] = useState(0);
  const [reviseReason, setReviseReason] = useState('');

  // Anomaly moderation modal
  const [reviewAnomaly, setReviewAnomaly] = useState<AnomalyAlert | null>(null);
  const [anomalyStatus, setAnomalyStatus] = useState<AnomalyAlertStatus>('INVESTIGATING');
  const [anomalyNotes, setAnomalyNotes] = useState('');

  const cur = analytics.current;
  const win = analytics.window;

  const periodOpexList = useMemo(
    () =>
      operatingExpenses
        .filter((op) => op.expenseDateMillis >= win.startMillis && op.expenseDateMillis <= win.endMillis)
        .filter((op) => opexCatFilter === 'ALL' || op.categoryCode === opexCatFilter)
        .sort((a, b) => b.expenseDateMillis - a.expenseDateMillis),
    [operatingExpenses, win.startMillis, win.endMillis, opexCatFilter]
  );

  const periodOtherList = useMemo(
    () =>
      otherFinancialEntries
        .filter((e) => e.entryDateMillis >= win.startMillis && e.entryDateMillis <= win.endMillis)
        .sort((a, b) => b.entryDateMillis - a.entryDateMillis),
    [otherFinancialEntries, win.startMillis, win.endMillis]
  );

  const simulatedBep = useMemo(
    () =>
      computeBreakEvenAnalysis({
        analytics,
        operatingExpenses,
        scenarioPriceDeltaPct: bepPriceDeltaPct,
        scenarioFixedCostDeltaPct: bepFixedDeltaPct,
        scenarioVariableCostDeltaPct: bepVarDeltaPct,
      }),
    [analytics, operatingExpenses, bepPriceDeltaPct, bepFixedDeltaPct, bepVarDeltaPct]
  );

  const simulatedPnl = useMemo(() => {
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
        <span className={`font-mono-num font-bold ${r.dailyContributionRp >= 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'}`}>
          {formatRupiah(r.dailyContributionRp)}
        </span>
      ),
    },
  ];

  const subTabs: Array<{ id: FinancialSubTab; label: string; badge?: number }> = [
    { id: 'CASHFLOW', label: 'Cash Flow & Kas' },
    { id: 'BEP', label: 'Break-Even (BEP)' },
    { id: 'BUDGET', label: 'Budget vs Actual', badge: budgetVariances.filter((b) => b.alertStatus === 'OVERSPENT').length },
    { id: 'FORECAST', label: 'Revenue & Profit Forecast' },
    {
      id: 'ANOMALY',
      label: 'Deteksi Anomali',
      badge: anomalyAlerts.filter((a) => a.status === 'OPEN' || a.status === 'INVESTIGATING').length,
    },
    { id: 'PNL', label: 'Laba Rugi (P&L)' },
    { id: 'OPEX', label: 'OPEX & Biaya' },
    { id: 'DAILY', label: 'Operasi Harian' },
    { id: 'MATRIX_SIMULATOR', label: 'Kuadran & Simulator' },
  ];

  const paginateItems = <T,>(items: T[], page: number, size: number) => {
    const safePage = Math.min(Math.max(1, page), Math.max(1, Math.ceil(items.length / size)));
    return {
      safePage,
      rows: items.slice((safePage - 1) * size, safePage * size),
    };
  };

  const pagedCashTx = paginateItems(cashTransactions, cashTxPage, 6);
  const pagedBudgets = paginateItems(budgetVariances, budgetPage, 6);
  const pagedAnomalies = paginateItems(anomalyAlerts, anomalyPage, 6);
  const pagedOpex = paginateItems(periodOpexList, opexPage, 6);
  const pagedMatrix = paginateItems(analytics.serviceProfitability, matrixPage, 6);
  const pagedOther = paginateItems(periodOtherList, otherEntryPage, 5);

  return (
    <div className="space-y-3">
      <CompactTabBar
        tabs={subTabs.map((t) => ({
          id: t.id,
          label: t.label,
          count: t.badge !== undefined && t.badge > 0 ? t.badge : undefined,
        }))}
        activeTab={subTab}
        onChange={(next) => {
          setSubTab(next);
          setCashTxPage(1);
          setBudgetPage(1);
          setAnomalyPage(1);
          setOpexPage(1);
          setMatrixPage(1);
          setOtherEntryPage(1);
        }}
        ariaLabel="Sub-menu keuangan owner"
      />

      {/* SUBTAB 1: CASH FLOW */}
      {subTab === 'CASHFLOW' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid flex-1 grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiMetricCard title="Saldo Awal Kas" value={formatRupiah(cashFlow.openingCashRp)} accent="neutral" />
              <KpiMetricCard title="Total Cash In" value={formatRupiah(cashFlow.cashInflowRp)} accent="success" />
              <KpiMetricCard title="Total Cash Out" value={formatRupiah(cashFlow.cashOutflowRp)} accent="error" />
              <KpiMetricCard
                title="Saldo Akhir Kas"
                value={formatRupiah(cashFlow.closingCashRp)}
                subtitle={cashFlow.cashRunwayDays !== null ? `Runway ${cashFlow.cashRunwayDays} hari` : cashFlow.cashRunwayNote}
                accent={cashFlow.closingCashRp > 0 ? 'gold' : 'error'}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setAccountModalOpen(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs font-bold"
              >
                <Wallet className="h-3.5 w-3.5" />
                + Akun Kas
              </button>
              <button
                type="button"
                onClick={() => {
                  setTxAccountId(cashAccounts[0]?.id ?? '');
                  setCashTxModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)]"
              >
                <Plus className="h-3.5 w-3.5" />
                Catat Mutasi Kas
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <ResponsiveSvgChart
                title="Arus Kas Harian (Cash In vs Cash Out)"
                subtitle={cashFlow.cashRunwayNote}
                type="bar"
                data={cashFlow.dailySeries.map((d) => ({
                  label: d.label,
                  value: d.inflowRp,
                  secondaryValue: d.outflowRp,
                }))}
                primaryLabel="Kas Masuk"
                secondaryLabel="Kas Keluar"
                primaryColor="#22C55E"
                secondaryColor="#EF4444"
              />
            </div>
            <ReShoesCard className="space-y-2.5 text-xs">
              <h4 className="text-sm font-extrabold">Rincian Arus Kas Periode</h4>
              <div className="flex justify-between">
                <span>POS Pembayaran Bersih</span>
                <span className="font-mono-num font-bold text-[var(--success)]">+{formatRupiah(cashFlow.netPosCashInflowRp)}</span>
              </div>
              <div className="flex justify-between">
                <span>Refund / Reversal POS</span>
                <span className="font-mono-num text-[var(--error)]">-{formatRupiah(cashFlow.cashRefundOutflowRp)}</span>
              </div>
              <div className="flex justify-between">
                <span>Modal / Kas Masuk Lain</span>
                <span className="font-mono-num text-[var(--success)]">+{formatRupiah(cashFlow.otherCashInflowRp)}</span>
              </div>
              <div className="flex justify-between">
                <span>Pembayaran OPEX</span>
                <span className="font-mono-num text-[var(--error)]">-{formatRupiah(cashFlow.opexOutflowRp)}</span>
              </div>
              <div className="flex justify-between">
                <span>Pembayaran Payroll Teknisi</span>
                <span className="font-mono-num text-[var(--error)]">-{formatRupiah(cashFlow.payrollOutflowRp)}</span>
              </div>
              <div className="flex justify-between">
                <span>Pembelian Stok Bahan</span>
                <span className="font-mono-num text-[var(--error)]">-{formatRupiah(cashFlow.stockPurchaseOutflowRp)}</span>
              </div>
              <div className="flex justify-between">
                <span>Prive / Kas Keluar Lain</span>
                <span className="font-mono-num text-[var(--error)]">-{formatRupiah(cashFlow.otherCashOutflowRp)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--divider-subtle)] pt-2 font-extrabold">
                <span>Net Cash Flow</span>
                <span className={`font-mono-num ${cashFlow.netCashFlowRp >= 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'}`}>
                  {formatRupiah(cashFlow.netCashFlowRp)}
                </span>
              </div>
              {cashFlow.forecast30dNetCashRp !== null && (
                <div className="rounded-lg bg-[var(--surface-secondary)] p-2 text-[11px] text-[var(--text-secondary)]">
                  Proyeksi Net Cash 30 Hari (berdasar rata-rata harian periode):{' '}
                  <strong className="font-mono-num text-[var(--text-primary)]">{formatRupiah(cashFlow.forecast30dNetCashRp)}</strong>
                </div>
              )}
            </ReShoesCard>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ReShoesCard className="space-y-2.5 text-xs">
              <h4 className="text-sm font-extrabold">Rekening &amp; Laci Kas Workshop ({cashFlow.accounts.length})</h4>
              <div className="space-y-2">
                {cashFlow.accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                  >
                    <div>
                      <div className="font-bold">{acc.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {acc.accountType} • Saldo Awal {formatRupiah(acc.openingBalanceRp)}
                      </div>
                    </div>
                    <div className="font-mono-num text-sm font-extrabold">{formatRupiah(acc.computedBalanceRp)}</div>
                  </div>
                ))}
              </div>
            </ReShoesCard>

            <ReShoesCard className="space-y-2.5 text-xs">
              <h4 className="text-sm font-extrabold">Mutasi Kas Manual Terbaru ({cashTransactions.length})</h4>
              {cashTransactions.length === 0 ? (
                <p className="text-[var(--text-muted)]">Belum ada mutasi kas manual (setoran modal, prive, atau penyesuaian).</p>
              ) : (
                <div className="space-y-2">
                  {pagedCashTx.rows.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-bold">{tx.notes}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {tx.accountName} • {tx.category} • {formatDate(tx.transactionDateMillis)}
                        </div>
                      </div>
                      <span
                        className={`font-mono-num shrink-0 font-extrabold ${
                          tx.direction === 'INFLOW' ? 'text-[var(--success)]' : 'text-[var(--error)]'
                        }`}
                      >
                        {tx.direction === 'INFLOW' ? '+' : '-'}
                        {formatRupiah(tx.amountRp)}
                      </span>
                    </div>
                  ))}
                  {cashTransactions.length > 6 && (
                    <PaginationBar
                      currentPage={pagedCashTx.safePage}
                      totalItems={cashTransactions.length}
                      pageSize={6}
                      onPageChange={setCashTxPage}
                      itemLabel="mutasi"
                    />
                  )}
                </div>
              )}
            </ReShoesCard>
          </div>
        </div>
      )}

      {/* SUBTAB 2: BREAK-EVEN ANALYSIS */}
      {subTab === 'BEP' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiMetricCard
              title="BEP Revenue (Akuntansi)"
              value={bep.bepRevenueRp !== null ? formatRupiah(bep.bepRevenueRp) : 'N/A'}
              subtitle={bep.bepPairs !== null ? `${bep.bepPairs} pasang (${bep.dailyBepPairs ?? '-'} psg/hr)` : 'CM <= 0'}
              accent="gold"
            />
            <KpiMetricCard
              title="Cash BEP Revenue"
              value={bep.cashBepRevenueRp !== null ? formatRupiah(bep.cashBepRevenueRp) : 'N/A'}
              subtitle={`Fixed Cash Cost ${formatRupiah(bep.cashFixedCostsRp)}`}
              accent="info"
            />
            <KpiMetricCard
              title="Contribution Margin Ratio"
              value={formatPercentOrNa(bep.contributionMarginRatioPct)}
              subtitle={`Unit CM ${formatRupiah(bep.unitContributionMarginRp)}/psg`}
              accent={(bep.contributionMarginRatioPct ?? 0) > 0 ? 'success' : 'error'}
            />
            <KpiMetricCard
              title="Margin of Safety"
              value={bep.marginOfSafetyPct !== null ? `${bep.marginOfSafetyPct}%` : 'N/A'}
              subtitle={bep.marginOfSafetyRp !== null ? formatRupiah(bep.marginOfSafetyRp) : bep.bepStatusMessage}
              accent={bep.bepReached ? 'success' : 'warning'}
            />
          </div>

          <ReShoesCard className="border-[var(--info)]/30 bg-[var(--info-bg)]/40 text-xs">
            <div className="font-bold text-[var(--info)]">Status Break-Even Periode ({win.label})</div>
            <p className="mt-1 text-[var(--text-primary)]">{bep.bepStatusMessage}</p>
          </ReShoesCard>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <ReShoesCard className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold">Simulator What-If BEP</h4>
                <button
                  type="button"
                  onClick={() => {
                    setBepPriceDeltaPct(0);
                    setBepFixedDeltaPct(0);
                    setBepVarDeltaPct(0);
                  }}
                  className="text-[11px] font-bold text-[var(--info)] hover:underline"
                >
                  Reset
                </button>
              </div>
              <div>
                <div className="flex justify-between">
                  <span>Perubahan Harga Layanan</span>
                  <span className="font-mono-num font-bold">{bepPriceDeltaPct >= 0 ? `+${bepPriceDeltaPct}%` : `${bepPriceDeltaPct}%`}</span>
                </div>
                <input type="range" min={-25} max={40} value={bepPriceDeltaPct} onChange={(e) => setBepPriceDeltaPct(Number(e.target.value))} className="w-full accent-[#E5B339]" />
              </div>
              <div>
                <div className="flex justify-between">
                  <span>Perubahan Biaya Variabel</span>
                  <span className="font-mono-num font-bold">{bepVarDeltaPct >= 0 ? `+${bepVarDeltaPct}%` : `${bepVarDeltaPct}%`}</span>
                </div>
                <input type="range" min={-30} max={30} value={bepVarDeltaPct} onChange={(e) => setBepVarDeltaPct(Number(e.target.value))} className="w-full accent-[#167942]" />
              </div>
              <div>
                <div className="flex justify-between">
                  <span>Perubahan Fixed Cost (OPEX)</span>
                  <span className="font-mono-num font-bold">{bepFixedDeltaPct >= 0 ? `+${bepFixedDeltaPct}%` : `${bepFixedDeltaPct}%`}</span>
                </div>
                <input type="range" min={-30} max={40} value={bepFixedDeltaPct} onChange={(e) => setBepFixedDeltaPct(Number(e.target.value))} className="w-full accent-[#38BDF8]" />
              </div>
              <div className="space-y-1 rounded-xl bg-[#101C28] p-3 text-white">
                <div className="flex justify-between">
                  <span className="text-white/75">Simulasi BEP Omzet</span>
                  <span className="font-mono-num font-extrabold text-[#F5C542]">
                    {simulatedBep.bepRevenueRp !== null ? formatRupiah(simulatedBep.bepRevenueRp) : 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-white/75">
                  <span>Target Pasang / Margin of Safety</span>
                  <span className="font-mono-num font-bold">
                    {simulatedBep.bepPairs ?? '-'} psg • {simulatedBep.marginOfSafetyPct ?? '-'}%
                  </span>
                </div>
              </div>
            </ReShoesCard>

            <ReShoesCard className="space-y-3 text-xs lg:col-span-2">
              <h4 className="text-sm font-extrabold">Break-Even per Layanan (Alokasi Fixed Cost Proporsional Revenue)</h4>
              {bep.byCategory.length === 0 ? (
                <p className="text-[var(--text-muted)]">Belum ada layanan selesai QC untuk dianalisis BEP per layanan.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-default)] text-left text-[11px] text-[var(--text-muted)]">
                        <th className="py-2">Layanan</th>
                        <th className="py-2 text-right">Omzet Aktual</th>
                        <th className="py-2 text-right">CM Ratio</th>
                        <th className="py-2 text-right">BEP Omzet</th>
                        <th className="py-2 text-right">BEP Pasang</th>
                        <th className="py-2 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--divider-subtle)]">
                      {bep.byCategory.map((row) => (
                        <tr key={row.label}>
                          <td className="py-2 font-bold">{row.label}</td>
                          <td className="font-mono-num py-2 text-right">{formatRupiah(row.actualRevenueRp)}</td>
                          <td className="font-mono-num py-2 text-right">{formatPercentOrNa(row.contributionMarginRatioPct)}</td>
                          <td className="font-mono-num py-2 text-right font-bold">
                            {row.bepRevenueRp !== null ? formatRupiah(row.bepRevenueRp) : 'N/A'}
                          </td>
                          <td className="font-mono-num py-2 text-right">{row.bepPairs ?? '-'}</td>
                          <td className="py-2 text-center">
                            <StatusBadge
                              label={row.status === 'ABOVE_BEP' ? 'Di Atas BEP' : row.status === 'BELOW_BEP' ? 'Di Bawah BEP' : 'CM Negatif'}
                              tone={row.status === 'ABOVE_BEP' ? 'success' : row.status === 'BELOW_BEP' ? 'warning' : 'error'}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </ReShoesCard>
          </div>
        </div>
      )}

      {/* SUBTAB 3: BUDGET VS ACTUAL */}
      {subTab === 'BUDGET' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">Anggaran &amp; Kontrol Varians (Budget vs Actual)</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Anggaran berstatus APPROVED/LOCKED tidak dapat diubah langsung; gunakan tombol Revisi Resmi dengan alasan tertulis.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBudgetModalOpen(true)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Buat Anggaran
            </button>
          </div>

          {budgetVariances.length === 0 ? (
            <EmptyStateCard
              icon={<DollarSign className="h-6 w-6" />}
              title="Belum Ada Anggaran Tercatat"
              subtitle="Buat target anggaran bulanan untuk OPEX, bahan baku, atau pendapatan untuk memantau varians aktual."
              action={
                <button
                  type="button"
                  onClick={() => setBudgetModalOpen(true)}
                  className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
                >
                  Buat Anggaran Pertama
                </button>
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {pagedBudgets.rows.map((bv) => {
                const isLockedOrApproved = bv.budget.status === 'APPROVED' || bv.budget.status === 'LOCKED';
                return (
                  <ReShoesCard key={bv.budget.id} className="space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-extrabold">{bv.budget.title}</span>
                          <StatusBadge
                            label={bv.budget.status}
                            tone={bv.budget.status === 'LOCKED' ? 'info' : bv.budget.status === 'APPROVED' ? 'success' : 'neutral'}
                          />
                          <StatusBadge
                            label={bv.alertStatus}
                            tone={
                              bv.alertStatus === 'OVERSPENT' || bv.alertStatus === 'UNDERPERFORMING'
                                ? 'error'
                                : bv.alertStatus === 'WARNING_NEAR_LIMIT'
                                  ? 'warning'
                                  : 'success'
                            }
                          />
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {bv.budget.periodKey} • {bv.budget.targetType} • {bv.budget.categoryCode} ({bv.budget.costCenter})
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono-num text-sm font-extrabold">{formatRupiah(bv.budget.budgetAmountRp)}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">Anggaran</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--surface-secondary)] p-2.5 text-center">
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)]">Aktual</div>
                        <div className="font-mono-num font-bold">{formatRupiah(bv.actualRp)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)]">Varians</div>
                        <div className={`font-mono-num font-bold ${bv.varianceRp >= 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'}`}>
                          {bv.varianceRp >= 0 ? '+' : ''}
                          {formatRupiah(bv.varianceRp)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)]">Serapan</div>
                        <div className="font-mono-num font-bold">{bv.utilizationPct !== null ? `${bv.utilizationPct}%` : '-'}</div>
                      </div>
                    </div>

                    {bv.revisions.length > 0 && (
                      <div className="rounded-lg border border-[var(--border-default)] p-2 text-[11px]">
                        <span className="font-bold">Riwayat Revisi ({bv.revisions.length}):</span>{' '}
                        {bv.revisions[0].reason} ({formatRupiah(bv.revisions[0].previousAmountRp)} →{' '}
                        {formatRupiah(bv.revisions[0].newAmountRp)})
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--divider-subtle)] pt-2">
                      {!isLockedOrApproved && (
                        <button
                          type="button"
                          onClick={() => void onApproveBudget(bv.budget.id, true)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--success-bg)] px-2.5 py-1 font-bold text-[var(--success)]"
                        >
                          <Lock className="h-3 w-3" />
                          Setujui &amp; Kunci
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setReviseBudgetId(bv.budget.id);
                          setReviseAmountRp(bv.budget.budgetAmountRp);
                          setReviseReason('');
                        }}
                        className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 font-bold hover:bg-[var(--surface-secondary)]"
                      >
                        Revisi Resmi
                      </button>
                    </div>
                  </ReShoesCard>
                );
              })}
              </div>
              {budgetVariances.length > 6 && (
                <PaginationBar
                  currentPage={pagedBudgets.safePage}
                  totalItems={budgetVariances.length}
                  pageSize={6}
                  onPageChange={setBudgetPage}
                  itemLabel="anggaran"
                />
              )}
            </>
          )}
        </div>
      )}

      {/* SUBTAB 4: FINANCIAL FORECASTING */}
      {subTab === 'FORECAST' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">Proyeksi Pendapatan &amp; Laba (Horizon {forecastHorizon} Hari)</h3>
              <p className="text-xs text-[var(--text-secondary)]">{forecast.confidenceNote}</p>
            </div>
            <div className="inline-flex rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-0.5">
              {([7, 30, 90] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setForecastHorizon(h)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    forecastHorizon === h ? 'bg-[var(--primary)] text-[var(--text-inverted)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {h} Hari
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiMetricCard title="Backlog WIP Aktif" value={`${forecast.backlogPairsCount} psg`} subtitle={formatRupiah(forecast.backlogEstimatedValueRp)} accent="info" />
            <KpiMetricCard title="Rata-rata Pasang/Hari" value={`${forecast.avgDailyPairs} psg`} subtitle={`Histori ${forecast.historicalDaysObserved} hari`} accent="neutral" />
            <KpiMetricCard title="Batas Kapasitas Bulanan" value={`${forecast.monthlyMaxCapacityPairs} psg`} subtitle={forecast.capacityCapped ? 'Terdapat batas kapasitas' : 'Kapasitas mencukupi'} accent={forecast.capacityCapped ? 'warning' : 'success'} />
            <KpiMetricCard title="Tingkat Kecukupan Data" value={forecast.dataSufficiency} subtitle={`${forecast.historicalOrdersCount} order (90h)`} accent={forecast.dataSufficiency === 'HIGH' ? 'success' : 'warning'} />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {forecast.scenarios.map((sc) => (
              <ReShoesCard key={sc.scenario} className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold">{sc.label}</span>
                  <StatusBadge label={`${sc.projectedPairs} psg`} tone={sc.scenario === 'BASELINE' ? 'info' : sc.scenario === 'OPTIMISTIC' ? 'success' : 'neutral'} />
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Proyeksi Revenue</span>
                  <span className="font-mono-num font-bold">{formatRupiah(sc.projectedRevenueRp)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Biaya Langsung</span>
                  <span className="font-mono-num">-{formatRupiah(sc.projectedVariableCostRp)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Biaya Tetap (OPEX)</span>
                  <span className="font-mono-num">-{formatRupiah(sc.projectedFixedCostRp)}</span>
                </div>
                <div className="flex justify-between border-t border-[var(--divider-subtle)] pt-2 font-extrabold">
                  <span>Proyeksi Net Profit</span>
                  <span className={`font-mono-num ${sc.projectedNetProfitRp >= 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'}`}>
                    {formatRupiah(sc.projectedNetProfitRp)}
                  </span>
                </div>
              </ReShoesCard>
            ))}
          </div>
        </div>
      )}

      {/* SUBTAB 5: ANOMALY DETECTION */}
      {subTab === 'ANOMALY' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">Deteksi Anomali Keuangan &amp; Audit Netral</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Menandai diskon tinggi, reversal, overuse material, atau lonjakan OPEX secara objektif untuk verifikasi Owner.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onScanAnomalies()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Pindai Anomali Sekarang
            </button>
          </div>

          {anomalyAlerts.length === 0 ? (
            <EmptyStateCard
              icon={<ShieldAlert className="h-6 w-6" />}
              title="Belum Ada Temuan Anomali"
              subtitle="Klik tombol Pindai Anomali untuk memeriksa diskon besar, refund/reversal, overuse BOM, dan lonjakan OPEX."
            />
          ) : (
            <div className="space-y-2.5">
              {pagedAnomalies.rows.map((a) => (
                <ReShoesCard key={a.id} className="space-y-2 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-[var(--warning)]" />
                        <span className="text-sm font-extrabold">{a.title}</span>
                        <StatusBadge
                          label={a.severity}
                          tone={a.severity === 'CRITICAL' || a.severity === 'HIGH' ? 'error' : 'warning'}
                        />
                        <StatusBadge
                          label={a.status}
                          tone={a.status === 'RESOLVED' || a.status === 'FALSE_POSITIVE' ? 'success' : a.status === 'CONFIRMED' ? 'error' : 'info'}
                        />
                      </div>
                      <p className="text-[var(--text-secondary)]">{a.observation}</p>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        Terdeteksi {formatDateTime(a.detectedAt)}
                        {a.reviewedByName ? ` • Ditinjau oleh ${a.reviewedByName}` : ''}
                        {a.investigationNotes ? ` • Catatan: ${a.investigationNotes}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewAnomaly(a);
                        setAnomalyStatus(a.status);
                        setAnomalyNotes(a.investigationNotes ?? '');
                      }}
                      className="shrink-0 rounded-xl border border-[var(--border-default)] px-3 py-1.5 font-bold hover:bg-[var(--surface-secondary)]"
                    >
                      Tinjau Status
                    </button>
                  </div>
                </ReShoesCard>
              ))}
              {anomalyAlerts.length > 6 && (
                <PaginationBar
                  currentPage={pagedAnomalies.safePage}
                  totalItems={anomalyAlerts.length}
                  pageSize={6}
                  onPageChange={setAnomalyPage}
                  itemLabel="temuan"
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 6: P&L */}
      {subTab === 'PNL' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <ReShoesCard className="space-y-3 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold">Laporan Laba Rugi Terstruktur ({win.label})</h3>
              <button
                type="button"
                onClick={onOpenOtherModal}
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
                <span>Beban Non-Operasional &amp; Pajak</span>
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
              <h3 className="text-sm font-extrabold">Pos Non-Operasional &amp; Pajak ({periodOtherList.length})</h3>
              {periodOtherList.length === 0 ? (
                <p className="text-[var(--text-muted)]">
                  {otherFinancialEntries.length > 0
                    ? `Belum ada catatan pada periode "${win.label}" (${otherFinancialEntries.length} catatan tersimpan di periode lain).`
                    : 'Belum ada catatan pendapatan/beban lain atau pajak pada periode ini.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {pagedOther.rows.map((e) => (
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
                          onClick={() => onDeleteOtherEntry(e.id)}
                          className="text-[var(--text-muted)] hover:text-[var(--error)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {periodOtherList.length > 5 && (
                    <PaginationBar
                      currentPage={pagedOther.safePage}
                      totalItems={periodOtherList.length}
                      pageSize={5}
                      onPageChange={setOtherEntryPage}
                      itemLabel="pos"
                    />
                  )}
                </div>
              )}
            </ReShoesCard>
          </div>
        </div>
      )}

      {/* SUBTAB 7: OPEX */}
      {subTab === 'OPEX' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
              <KpiMetricCard title="OPEX Disetujui" value={formatRupiah(cur.totalOpexRp)} accent="success" />
              <KpiMetricCard title="OPEX Draft" value={formatRupiah(cur.draftOpexRp)} accent="warning" />
              <KpiMetricCard title="OPEX Ditolak" value={formatRupiah(cur.rejectedOpexRp)} accent="error" />
            </div>
            <button
              type="button"
              onClick={onOpenOpexModal}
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
            onSelect={(val) => {
              setOpexCatFilter(val);
              setOpexPage(1);
            }}
          />

          {periodOpexList.length === 0 ? (
            <EmptyStateCard
              icon={<DollarSign className="h-6 w-6" />}
              title={
                operatingExpenses.length > 0
                  ? `Tidak Ada OPEX di Periode "${win.label}"`
                  : 'Belum Ada Catatan OPEX'
              }
              subtitle={
                operatingExpenses.length > 0
                  ? `Tersimpan ${operatingExpenses.length} catatan OPEX pada tanggal/periode lain. Ubah filter periode di atas untuk melihat semuanya.`
                  : 'Tambahkan biaya sewa, listrik, gaji admin, marketing, atau perlengkapan operasional.'
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {pagedOpex.rows.map((op) => {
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
                            onClick={() => onUpdateOpexStatus(op.id, 'APPROVED')}
                            className="rounded-lg bg-[var(--success-bg)] px-2.5 py-1 font-bold text-[var(--success)]"
                          >
                            Setujui
                          </button>
                        )}
                        {op.status !== 'REJECTED' && (
                          <button
                            type="button"
                            onClick={() => onUpdateOpexStatus(op.id, 'REJECTED')}
                            className="rounded-lg bg-[var(--error-bg)] px-2.5 py-1 font-bold text-[var(--error)]"
                          >
                            Tolak
                          </button>
                        )}
                        {op.receiptImageDataUrl && (
                          <button
                            type="button"
                            onClick={() => onPreviewOpexReceipt(op.receiptImageDataUrl!)}
                            className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 font-semibold"
                          >
                            Lihat Struk
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteOpex(op.id)}
                        className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--error)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </ReShoesCard>
                );
              })}
              </div>
              {periodOpexList.length > 6 && (
                <PaginationBar
                  currentPage={pagedOpex.safePage}
                  totalItems={periodOpexList.length}
                  pageSize={6}
                  onPageChange={setOpexPage}
                  itemLabel="OPEX"
                />
              )}
            </>
          )}
        </div>
      )}

      {/* SUBTAB 8: DAILY */}
      {subTab === 'DAILY' && (
        <div className="space-y-4">
          <ReShoesCard className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--info)]">
              <TrendingUp className="h-4 w-4" />
              Ringkasan Operasional Harian
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{analytics.dailyReport.dailyNarrative}</p>
          </ReShoesCard>

          <ResponsiveDataView
            data={analytics.dailyReport.rows}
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
                  <span>
                    Order: {r.newOrdersCount} • Pasang: {r.newPairsCount} • Selesai: {r.completedPairsCount}
                  </span>
                  <span className="font-mono-num font-bold text-[var(--success)]">
                    {formatRupiah(r.dailyContributionRp)}
                  </span>
                </div>
              </ReShoesCard>
            )}
          />
        </div>
      )}

      {/* SUBTAB 9: MATRIX & SIMULATOR */}
      {subTab === 'MATRIX_SIMULATOR' && (
        <div className="space-y-3">
          <ReShoesCard className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-[var(--brand-gold)]" />
                <h3 className="text-sm font-extrabold">Simulator What-If Laba Operasional</h3>
              </div>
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
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <div className="flex justify-between">
                  <span>Kenaikan Harga / Volume</span>
                  <span className="font-mono-num font-bold">{simPriceDeltaPct >= 0 ? `+${simPriceDeltaPct}%` : `${simPriceDeltaPct}%`}</span>
                </div>
                <input type="range" min={-25} max={40} value={simPriceDeltaPct} onChange={(e) => setSimPriceDeltaPct(Number(e.target.value))} className="w-full accent-[#E5B339]" />
              </div>
              <div>
                <div className="flex justify-between">
                  <span>Efisiensi Bahan &amp; Upah</span>
                  <span className="font-mono-num font-bold">-{simCostSavingsPct}%</span>
                </div>
                <input type="range" min={0} max={30} value={simCostSavingsPct} onChange={(e) => setSimCostSavingsPct(Number(e.target.value))} className="w-full accent-[#167942]" />
              </div>
              <div>
                <div className="flex justify-between">
                  <span>Perubahan OPEX</span>
                  <span className="font-mono-num font-bold">{simOpexDeltaPct >= 0 ? `+${simOpexDeltaPct}%` : `${simOpexDeltaPct}%`}</span>
                </div>
                <input type="range" min={-30} max={30} value={simOpexDeltaPct} onChange={(e) => setSimOpexDeltaPct(Number(e.target.value))} className="w-full accent-[#38BDF8]" />
              </div>
            </div>
            <div className="rounded-xl bg-[#101C28] p-3 text-white">
              <div className="flex justify-between">
                <span className="text-white/75">Proyeksi Operating Profit</span>
                <span className="font-mono-num text-sm font-extrabold text-[#F5C542]">
                  {formatRupiah(simulatedPnl.opProfit)}
                </span>
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-white/70">
                <span>Selisih vs Aktual ({formatRupiah(cur.operatingProfitRp)})</span>
                <span className="font-mono-num font-bold">
                  {simulatedPnl.deltaOpProfit >= 0 ? '+' : ''}
                  {formatRupiah(simulatedPnl.deltaOpProfit)}
                </span>
              </div>
            </div>
          </ReShoesCard>

          <div className="space-y-3">
            <h3 className="text-sm font-extrabold">Matriks Profitabilitas 4-Kuadran Layanan</h3>
            {analytics.serviceProfitability.length === 0 ? (
              <EmptyStateCard
                icon={<BarChart3 className="h-6 w-6" />}
                title="Belum Ada Layanan Selesai QC"
                subtitle="Profitabilitas per layanan terhitung otomatis setelah order sepatu selesai tahap QC akhir."
              />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {pagedMatrix.rows.map((svc) => (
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
                {analytics.serviceProfitability.length > 6 && (
                  <PaginationBar
                    currentPage={pagedMatrix.safePage}
                    totalItems={analytics.serviceProfitability.length}
                    pageSize={6}
                    onPageChange={setMatrixPage}
                    itemLabel="layanan"
                  />
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal: Upsert Cash Account */}
      <ModalDialog open={accountModalOpen} onClose={() => setAccountModalOpen(false)} title="Tambah Akun Kas Workshop" maxWidthClass="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!accName.trim()) return;
            const res = await onUpsertCashAccount({
              name: accName.trim(),
              accountType: accType,
              openingBalanceRp: accOpeningRp,
              notes: accNotes.trim() || undefined,
            });
            if (res.ok) {
              setAccName('');
              setAccOpeningRp(0);
              setAccNotes('');
              setAccountModalOpen(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="mb-1 block font-semibold">Nama Akun Kas</label>
            <input type="text" required value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="Misal: BCA ReShoes / Brankas Reserve" className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Jenis Akun</label>
              <select value={accType} onChange={(e) => setAccType(e.target.value as CashAccountType)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                <option value="CASH_DRAWER">Laci Kas Tunai</option>
                <option value="BANK_TRANSFER">Rekening Bank</option>
                <option value="QRIS_WALLET">Dompet QRIS</option>
                <option value="RESERVE">Dana Cadangan</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Saldo Awal (Rp)</label>
              <NumericInput min={0} value={accOpeningRp} onChange={setAccOpeningRp} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Catatan (Opsional)</label>
            <input type="text" value={accNotes} onChange={(e) => setAccNotes(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAccountModalOpen(false)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
            <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">Simpan Akun</button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Record Cash Transaction */}
      <ModalDialog open={cashTxModalOpen} onClose={() => setCashTxModalOpen(false)} title="Catat Mutasi Arus Kas Manual" maxWidthClass="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (txAmountRp <= 0 || !txAccountId) return;
            const res = await onRecordCashTx({
              accountId: txAccountId,
              direction: txDirection,
              category: txCategory,
              amountRp: txAmountRp,
              notes: txNotes.trim() || txCategory,
            });
            if (res.ok) {
              setTxAmountRp(0);
              setTxNotes('');
              setCashTxModalOpen(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="mb-1 block font-semibold">Akun Kas</label>
            <select value={txAccountId} onChange={(e) => setTxAccountId(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
              {cashAccounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Kategori Mutasi</label>
            <select
              value={txCategory}
              onChange={(e) => {
                const cat = e.target.value as CashTransactionCategory;
                setTxCategory(cat);
                const found = CASH_CATEGORY_OPTIONS.find((c) => c.value === cat);
                if (found) setTxDirection(found.dir);
              }}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            >
              {CASH_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label} ({opt.dir})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Nominal (Rp)</label>
            <NumericInput min={0} required value={txAmountRp} onChange={setTxAmountRp} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Keterangan</label>
            <input type="text" required value={txNotes} onChange={(e) => setTxNotes(e.target.value)} placeholder="Misal: Setoran modal kerja Desember" className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCashTxModalOpen(false)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
            <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">Simpan Mutasi</button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Create Budget */}
      <ModalDialog open={budgetModalOpen} onClose={() => setBudgetModalOpen(false)} title="Buat Anggaran Baru" maxWidthClass="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!bdgTitle.trim()) return;
            const res = await onCreateBudget({
              title: bdgTitle.trim(),
              periodKey: bdgPeriodKey.trim(),
              periodType: bdgPeriodType,
              targetType: bdgTargetType,
              categoryCode: bdgCategoryCode,
              costCenter: bdgCostCenter.trim() || 'WORKSHOP',
              budgetAmountRp: bdgAmountRp,
              notes: bdgNotes.trim() || undefined,
            });
            if (res.ok) {
              setBdgTitle('');
              setBdgAmountRp(0);
              setBdgNotes('');
              setBudgetModalOpen(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="mb-1 block font-semibold">Judul Anggaran</label>
            <input type="text" required value={bdgTitle} onChange={(e) => setBdgTitle(e.target.value)} placeholder="Misal: Plafon OPEX Workshop" className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Periode (YYYY-MM)</label>
              <input type="text" required value={bdgPeriodKey} onChange={(e) => setBdgPeriodKey(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Tipe Periode</label>
              <select value={bdgPeriodType} onChange={(e) => setBdgPeriodType(e.target.value as BudgetPeriodType)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                <option value="MONTHLY">Bulanan</option>
                <option value="QUARTERLY">Kuartalan</option>
                <option value="YEARLY">Tahunan</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Jenis Target</label>
              <select
                value={bdgTargetType}
                onChange={(e) => {
                  const nextType = e.target.value as BudgetTargetType;
                  setBdgTargetType(nextType);
                  setBdgCategoryCode(nextType === 'REVENUE' ? 'ALL_REVENUE' : nextType === 'PROFIT' ? 'OPERATING_PROFIT' : 'TOTAL_OPEX');
                }}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              >
                <option value="EXPENSE">Beban / Biaya</option>
                <option value="REVENUE">Pendapatan</option>
                <option value="PROFIT">Laba</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Kategori</label>
              <select value={bdgCategoryCode} onChange={(e) => setBdgCategoryCode(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                {bdgTargetType === 'REVENUE' ? (
                  <option value="ALL_REVENUE">Semua Revenue Diakui</option>
                ) : bdgTargetType === 'PROFIT' ? (
                  <>
                    <option value="OPERATING_PROFIT">Operating Profit (EBIT)</option>
                    <option value="NET_PROFIT">Net Profit</option>
                  </>
                ) : (
                  <>
                    <option value="TOTAL_OPEX">Total OPEX</option>
                    <option value="DIRECT_MATERIAL">Bahan Langsung</option>
                    <option value="TECHNICIAN_LABOR">Upah Teknisi</option>
                    {OPEX_CATEGORIES.map((c) => (
                      <option key={c.code} value={c.code}>{c.label}</option>
                    ))}
                  </>
                )}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Nominal Anggaran (Rp)</label>
              <NumericInput min={0} required value={bdgAmountRp} onChange={setBdgAmountRp} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Cost Center</label>
              <input type="text" value={bdgCostCenter} onChange={(e) => setBdgCostCenter(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBudgetModalOpen(false)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
            <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">Simpan Draft</button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Official Budget Revision */}
      <ModalDialog open={Boolean(reviseBudgetId)} onClose={() => setReviseBudgetId(null)} title="Revisi Resmi Anggaran (Audit Trail)" maxWidthClass="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reviseBudgetId || !reviseReason.trim()) return;
            const res = await onReviseBudget(reviseBudgetId, {
              newAmountRp: reviseAmountRp,
              reason: reviseReason.trim(),
              forceOverride: true,
            });
            if (res.ok) {
              setReviseBudgetId(null);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="mb-1 block font-semibold">Nominal Anggaran Baru (Rp)</label>
            <NumericInput min={0} required value={reviseAmountRp} onChange={setReviseAmountRp} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Alasan Tertulis (Wajib Audit Trail)</label>
            <textarea rows={3} required value={reviseReason} onChange={(e) => setReviseReason(e.target.value)} placeholder="Jelaskan alasan revisi anggaran ini..." className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setReviseBudgetId(null)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Catat Revisi
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Anomaly Review */}
      <ModalDialog open={Boolean(reviewAnomaly)} onClose={() => setReviewAnomaly(null)} title="Tinjau Temuan Anomali Keuangan" maxWidthClass="max-w-md">
        {reviewAnomaly && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await onUpdateAnomalyStatus(reviewAnomaly.id, {
                status: anomalyStatus,
                investigationNotes: anomalyNotes.trim() || undefined,
              });
              if (res.ok) setReviewAnomaly(null);
            }}
            className="space-y-3 text-xs"
          >
            <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
              <div className="font-bold">{reviewAnomaly.title}</div>
              <p className="mt-1 text-[var(--text-secondary)]">{reviewAnomaly.observation}</p>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Status Investigasi</label>
              <select value={anomalyStatus} onChange={(e) => setAnomalyStatus(e.target.value as AnomalyAlertStatus)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                <option value="OPEN">OPEN</option>
                <option value="INVESTIGATING">INVESTIGATING</option>
                <option value="CONFIRMED">CONFIRMED</option>
                <option value="FALSE_POSITIVE">FALSE_POSITIVE (Wajar)</option>
                <option value="RESOLVED">RESOLVED</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Catatan Investigasi Owner</label>
              <textarea rows={3} value={anomalyNotes} onChange={(e) => setAnomalyNotes(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setReviewAnomaly(null)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
              <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">Simpan Status</button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
};
