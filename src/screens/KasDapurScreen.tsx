import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Wallet,
  ArrowDownCircle,
  ArrowUpCircle,
  Plus,
  RotateCcw,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Download,
  FileCheck2,
  Camera,
  ShieldAlert,
} from 'lucide-react';
import { useReShoes } from '../store/ReShoesContext';
import {
  ReShoesCard,
  KpiMetricCard,
  StatusBadge,
  SectionHeader,
  EmptyStateCard,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ResponsiveDataView,
} from '../components/SharedComponents';
import { KasDapurCashflowChart, KasDapurCategoryAndSourceCharts } from '../components/HrisCashCharts';
import { KAS_DAPUR_TXN_TYPE_LABELS, type KasDapurDirection, type KasDapurSettings, type KasDapurTransaction } from '../types/models';
import { computeKasDapurLedgerState, buildKasDapurReconciliationSnapshot } from '../domain/kasDapurEngine';
import { formatDateYmd, formatMonthKey } from '../domain/hrisAttendanceEngine';
import { compressImageFileToDataUrl, formatRupiah } from '../utils/formatters';
import { exportCsvFile, exportExcelWorkbook, exportPdfReport } from '../utils/reportExport';

type KasTab = 'LEDGER' | 'REQUESTS' | 'ANALYTICS' | 'RECONCILIATION' | 'SETTINGS';

export const KasDapurScreen: React.FC = () => {
  const {
    state,
    activeMember,
    isOwner,
    isAdmin,
    fetchHrisKasOverview,
    kasDapurRecordIncome,
    kasDapurRecordExpense,
    kasDapurSubmitExpenseRequest,
    kasDapurReviewExpenseRequest,
    kasDapurReverseTransaction,
    kasDapurReconcileMonth,
    kasDapurUpdateSettings,
    kasDapurUpsertCategory,
  } = useReShoes();

  const [tab, setTab] = useState<KasTab>('LEDGER');
  const [reqPage, setReqPage] = useState(1);
  const [monthKey, setMonthKey] = useState(() => formatMonthKey(Date.now()));
  const [busy, setBusy] = useState(false);

  // Modals
  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [incomeType, setIncomeType] = useState<'OWNER_CASH_DEPOSIT' | 'OTHER_INCOME' | 'OPENING_BALANCE_ADJUSTMENT'>('OWNER_CASH_DEPOSIT');
  const [incomeAmount, setIncomeAmount] = useState(100000);
  const [incomeDate, setIncomeDate] = useState(() => formatDateYmd(Date.now()));
  const [incomeDesc, setIncomeDesc] = useState('');

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expCatId, setExpCatId] = useState('kdc_galon');
  const [expAmount, setExpAmount] = useState(20000);
  const [expDate, setExpDate] = useState(() => formatDateYmd(Date.now()));
  const [expDesc, setExpDesc] = useState('');
  const [expNotes, setExpNotes] = useState('');
  const [expPhotoDataUrl, setExpPhotoDataUrl] = useState<string | null>(null);
  const [expPhotoName, setExpPhotoName] = useState<string | null>(null);

  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [reqCatId, setReqCatId] = useState('kdc_kopi_snack');
  const [reqAmount, setReqAmount] = useState(35000);
  const [reqTitle, setReqTitle] = useState('');
  const [reqDesc, setReqDesc] = useState('');
  const [reqUrgency, setReqUrgency] = useState<'NORMAL' | 'URGENT'>('NORMAL');
  const [reqPhotoDataUrl, setReqPhotoDataUrl] = useState<string | null>(null);
  const [reqPhotoName, setReqPhotoName] = useState<string | null>(null);

  const [reverseTarget, setReverseTarget] = useState<KasDapurTransaction | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  // Reconciliation
  const [reconEdit, setReconEdit] = useState<{ key: string; physicalCashRp?: number; varianceNotes?: string } | null>(null);
  const [lockOnReconcile, setLockOnReconcile] = useState(false);

  // Settings & Category
  const settings = state.kasDapurSettings!;
  const [draftState, setDraftState] = useState<{ base: KasDapurSettings; draft: KasDapurSettings }>(() => ({
    base: settings,
    draft: settings,
  }));
  const draftSettings = draftState.base === settings ? draftState.draft : settings;
  const setDraftSettings = useCallback(
    (updater: KasDapurSettings | ((prev: KasDapurSettings) => KasDapurSettings)) => {
      setDraftState((prev) => {
        const current = prev.base === settings ? prev.draft : settings;
        const next = typeof updater === 'function' ? updater(current) : updater;
        return { base: settings, draft: next };
      });
    },
    [settings],
  );
  const [newCatName, setNewCatName] = useState('');
  const [newCatDir, setNewCatDir] = useState<KasDapurDirection>('DEBIT');
  const [catPage, setCatPage] = useState(1);

  useEffect(() => {
    void fetchHrisKasOverview(monthKey);
  }, [fetchHrisKasOverview, monthKey]);

  const categories = useMemo(() => state.kasDapurCategories || [], [state.kasDapurCategories]);
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.direction === 'DEBIT' && c.isActive),
    [categories],
  );
  const transactions = useMemo(() => state.kasDapurTransactions || [], [state.kasDapurTransactions]);
  const requests = useMemo(() => state.kasDapurExpenseRequests || [], [state.kasDapurExpenseRequests]);

  const analytics = useMemo(
    () =>
      computeKasDapurLedgerState({
        transactions,
        expenseRequests: requests,
        categories,
        settings,
        monthKey,
      }),
    [transactions, requests, categories, settings, monthKey],
  );

  const existingRecon = useMemo(
    () => (state.kasDapurReconciliations || []).find((r) => r.monthKey === monthKey) || null,
    [state.kasDapurReconciliations, monthKey],
  );

  const reconSnapshot = useMemo(
    () =>
      buildKasDapurReconciliationSnapshot({
        monthKey,
        transactions,
        existing: existingRecon,
      }),
    [monthKey, transactions, existingRecon],
  );

  const reconContextKey = `${monthKey}:${existingRecon?.updatedAt ?? 0}:${reconSnapshot.systemClosingBalanceRp}`;
  const physicalCashRp =
    reconEdit?.key === reconContextKey && reconEdit.physicalCashRp !== undefined
      ? reconEdit.physicalCashRp
      : existingRecon?.physicalCashCountedRp ?? reconSnapshot.systemClosingBalanceRp;
  const varianceNotes =
    reconEdit?.key === reconContextKey && reconEdit.varianceNotes !== undefined
      ? reconEdit.varianceNotes
      : existingRecon?.varianceNotes ?? '';
  const setPhysicalCashRp = useCallback(
    (val: number) => {
      setReconEdit((prev) => ({
        key: reconContextKey,
        physicalCashRp: val,
        varianceNotes: prev?.key === reconContextKey ? prev.varianceNotes : undefined,
      }));
    },
    [reconContextKey],
  );
  const setVarianceNotes = useCallback(
    (val: string) => {
      setReconEdit((prev) => ({
        key: reconContextKey,
        physicalCashRp: prev?.key === reconContextKey ? prev.physicalCashRp : undefined,
        varianceNotes: val,
      }));
    },
    [reconContextKey],
  );

  const canRecordIncome = isOwner || (isAdmin && settings.adminCanRecordDeposit);
  const canRecordExpense = isOwner || (isAdmin && settings.adminCanRecordExpense);
  const canApproveReq = isOwner || (isAdmin && settings.adminCanApproveRequests);
  const canSubmitReq = isOwner || isAdmin || settings.technicianCanSubmitRequest;

  const monthTransactions = useMemo(
    () =>
      transactions
        .filter((t) => t.transactionDate.startsWith(monthKey))
        .sort((a, b) => b.transactionTime - a.transactionTime || b.createdAt - a.createdAt),
    [transactions, monthKey],
  );

  const handlePhotoUpload = async (
    file: File | undefined,
    setter: (dataUrl: string | null, name: string | null) => void,
  ) => {
    if (!file) return;
    const { dataUrl } = await compressImageFileToDataUrl(file);
    setter(dataUrl, file.name);
  };

  const handleExportLedger = (format: 'CSV' | 'EXCEL' | 'PDF') => {
    const rows = monthTransactions.map((t) => ({
      code: t.transactionCode,
      date: t.transactionDate,
      type: KAS_DAPUR_TXN_TYPE_LABELS[t.transactionType] || t.transactionType,
      category: t.categoryName,
      direction: t.direction === 'CREDIT' ? 'MASUK (+)' : 'KELUAR (-)',
      amountRp: t.amountRp,
      balanceAfterRp: t.balanceAfterRp,
      description: t.description,
      actor: t.createdByName,
      status: t.status,
    }));
    const columns = [
      { header: 'Kode', key: 'code', width: 16 },
      { header: 'Tanggal', key: 'date', width: 12 },
      { header: 'Tipe', key: 'type', width: 22 },
      { header: 'Kategori', key: 'category', width: 20 },
      { header: 'Arus', key: 'direction', width: 12 },
      { header: 'Nominal (Rp)', key: 'amountRp', width: 15 },
      { header: 'Saldo Akhir (Rp)', key: 'balanceAfterRp', width: 16 },
      { header: 'Keterangan', key: 'description', width: 28 },
      { header: 'Dicatat Oleh', key: 'actor', width: 16 },
      { header: 'Status', key: 'status', width: 10 },
    ];
    if (format === 'CSV') {
      exportCsvFile({ fileName: `buku-kas-dapur-${monthKey}.csv`, columns, rows });
    } else if (format === 'EXCEL') {
      exportExcelWorkbook({
        fileName: `buku-kas-dapur-${monthKey}.xls`,
        sheets: [
          {
            sheetName: 'Buku Kas Dapur',
            title: `Buku Besar Kas Dapur ReShoes (${monthKey})`,
            subtitle: 'Ledger internal terpisah dari omzet order pelanggan (Anti-Hapus)',
            summary: [
              { label: 'Saldo Awal Bulan', value: formatRupiah(analytics.monthOpeningBalanceRp) },
              { label: 'Total Pemasukan', value: formatRupiah(analytics.monthTotalIncomeRp) },
              { label: 'Total Pengeluaran', value: formatRupiah(analytics.monthTotalExpenseRp) },
              { label: 'Saldo Akhir Sistem', value: formatRupiah(analytics.monthClosingBalanceRp) },
            ],
            columns,
            rows,
          },
        ],
      });
    } else {
      exportPdfReport({
        fileName: `buku-kas-dapur-${monthKey}.pdf`,
        title: `Buku Kas Dapur & Kas Internal ReShoes (${monthKey})`,
        subtitle: 'Immutable Ledger • SALDO AKHIR = SALDO AWAL + PEMASUKAN - PENGELUARAN',
        generatedBy: activeMember?.displayName || 'Owner',
        summary: [
          { label: 'Saldo Awal', value: formatRupiah(analytics.monthOpeningBalanceRp) },
          { label: 'Pemasukan', value: formatRupiah(analytics.monthTotalIncomeRp) },
          { label: 'Pengeluaran', value: formatRupiah(analytics.monthTotalExpenseRp) },
          { label: 'Saldo Akhir', value: formatRupiah(analytics.monthClosingBalanceRp) },
        ],
        columns,
        rows,
        landscape: true,
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Low Balance / Period Lock Warning */}
      {analytics.currentBalanceRp <= settings.lowBalanceThresholdRp && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Saldo Kas Dapur ({formatRupiah(analytics.currentBalanceRp)}) berada di bawah batas aman {formatRupiah(settings.lowBalanceThresholdRp)}.
            </span>
          </div>
          {canRecordIncome && (
            <button
              type="button"
              onClick={() => setIncomeModalOpen(true)}
              className="rounded-xl bg-amber-600 px-3 py-1.5 font-bold text-white"
            >
              + Top-Up Saldo Owner
            </button>
          )}
        </div>
      )}

      {/* Navigation & Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'LEDGER', label: 'Buku Besar Kas Dapur' },
              { id: 'REQUESTS', label: `Pengajuan Belanja (${analytics.pendingRequestsCount})` },
              { id: 'ANALYTICS', label: 'Grafik & Analisis Kas' },
              { id: 'RECONCILIATION', label: 'Rekonsiliasi & Tutup Periode' },
              ...(isOwner ? ([{ id: 'SETTINGS', label: 'Kebijakan & Kategori' }] as const) : []),
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                  : 'border border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-semibold"
          />
          {canRecordIncome && (
            <button
              type="button"
              onClick={() => setIncomeModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
            >
              <ArrowDownCircle className="h-3.5 w-3.5" /> + Setoran / Pemasukan
            </button>
          )}
          {canRecordExpense && (
            <button
              type="button"
              onClick={() => setExpenseModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
            >
              <ArrowUpCircle className="h-3.5 w-3.5" /> - Catat Pengeluaran
            </button>
          )}
          {canSubmitReq && (
            <button
              type="button"
              onClick={() => setReqModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)]"
            >
              <Plus className="h-3.5 w-3.5" /> Ajukan Belanja
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        <KpiMetricCard
          title="Saldo Kas Dapur Saat Ini"
          value={formatRupiah(analytics.currentBalanceRp)}
          subtitle={
            analytics.estimatedRunwayDays !== null
              ? `Estimasi bertahan ±${analytics.estimatedRunwayDays} hari`
              : 'Belum ada pengeluaran harian'
          }
          accent={analytics.currentBalanceRp > settings.lowBalanceThresholdRp ? 'success' : 'error'}
          icon={<Wallet className="h-4 w-4" />}
        />
        <KpiMetricCard
          title={`Pemasukan (${monthKey})`}
          value={formatRupiah(analytics.monthTotalIncomeRp)}
          subtitle={`Owner ${formatRupiah(analytics.monthOwnerDepositRp)} · Denda ${formatRupiah(analytics.monthPenaltyAllocationRp)}`}
          accent="info"
          icon={<ArrowDownCircle className="h-4 w-4" />}
        />
        <KpiMetricCard
          title={`Pengeluaran (${monthKey})`}
          value={formatRupiah(analytics.monthTotalExpenseRp)}
          subtitle={`Hari ini: ${formatRupiah(analytics.todayExpenseRp)}`}
          accent="warning"
          icon={<ArrowUpCircle className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Pengajuan Pending"
          value={`${analytics.pendingRequestsCount} item`}
          subtitle={`${formatRupiah(analytics.pendingRequestsTotalRp)} (belum potong saldo)`}
          accent={analytics.pendingRequestsCount > 0 ? 'warning' : 'neutral'}
          icon={<FileCheck2 className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Plafon & Status Periode"
          value={existingRecon?.status === 'LOCKED' ? 'TERKUNCI' : 'TERBUKA'}
          subtitle={`Maks/trx ${formatRupiah(settings.maxExpensePerTransactionRp)}`}
          accent={existingRecon?.status === 'LOCKED' ? 'success' : 'neutral'}
          icon={<Lock className="h-4 w-4" />}
        />
      </div>

      {/* TAB 1: IMMUTABLE LEDGER */}
      {tab === 'LEDGER' && (
        <ReShoesCard className="space-y-3">
          <SectionHeader
            title={`Buku Besar Kas Dapur (${monthKey}) — Saldo Awal ${formatRupiah(analytics.monthOpeningBalanceRp)} → Akhir ${formatRupiah(analytics.monthClosingBalanceRp)}`}
            subtitle="Catatan transaksi bersifat permanen (anti-hapus). Koreksi dilakukan via Jurnal Reversal oleh Owner."
            action={
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => handleExportLedger('CSV')}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" /> CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleExportLedger('EXCEL')}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" /> Excel
                </button>
                <button
                  type="button"
                  onClick={() => handleExportLedger('PDF')}
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--primary)] px-2.5 py-1 text-xs font-bold text-[var(--text-inverted)]"
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
              </div>
            }
          />
          <ResponsiveDataView<KasDapurTransaction>
            data={monthTransactions}
            columns={[
              {
                key: 'code',
                header: 'Kode / Tgl',
                render: (t) => (
                  <div>
                    <div className="font-mono-num font-bold text-[var(--text-primary)]">{t.transactionCode}</div>
                    <div className="font-mono-num text-[11px] text-[var(--text-muted)]">{t.transactionDate}</div>
                  </div>
                ),
              },
              {
                key: 'category',
                header: 'Kategori & Uraian',
                render: (t) => (
                  <div>
                    <div className="font-semibold text-[var(--text-primary)]">{t.categoryName}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">{t.description}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {KAS_DAPUR_TXN_TYPE_LABELS[t.transactionType]} • Oleh {t.createdByName}
                    </div>
                  </div>
                ),
              },
              {
                key: 'amount',
                header: 'Nominal',
                align: 'right',
                render: (t) => (
                  <span
                    className={`font-mono-num font-bold ${
                      t.direction === 'CREDIT' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {t.direction === 'CREDIT' ? '+' : '-'}
                    {formatRupiah(t.amountRp)}
                  </span>
                ),
              },
              {
                key: 'balanceAfter',
                header: 'Saldo Sesudah',
                align: 'right',
                render: (t) => <span className="font-mono-num font-semibold">{formatRupiah(t.balanceAfterRp)}</span>,
              },
              {
                key: 'status',
                header: 'Status / Aksi',
                align: 'right',
                render: (t) => (
                  <div className="flex items-center justify-end gap-1.5">
                    <StatusBadge label={t.status} tone={t.status === 'POSTED' ? 'success' : 'warning'} />
                    {isOwner && t.status === 'POSTED' && t.transactionType !== 'REVERSAL_ADJUSTMENT' && !t.isPeriodLocked && (
                      <button
                        type="button"
                        onClick={() => {
                          setReverseTarget(t);
                          setReverseReason('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 px-2 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300"
                      >
                        <RotateCcw className="h-3 w-3" /> Reversal
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
            renderMobileCard={(t) => (
              <ReShoesCard className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono-num text-xs font-bold">{t.transactionCode}</span>
                  <span
                    className={`font-mono-num text-xs font-bold ${
                      t.direction === 'CREDIT' ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {t.direction === 'CREDIT' ? '+' : '-'}
                    {formatRupiah(t.amountRp)}
                  </span>
                </div>
                <div className="text-xs font-semibold">{t.description}</div>
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>{t.transactionDate} · {t.categoryName}</span>
                  <span className="font-mono-num">Saldo {formatRupiah(t.balanceAfterRp)}</span>
                </div>
              </ReShoesCard>
            )}
            emptyState={
              <EmptyStateCard
                title={`Belum ada transaksi Kas Dapur di ${monthKey}`}
                subtitle="Mulai dengan Setoran Modal Owner atau alokasi denda keterlambatan dari modul HRIS."
              />
            }
          />
        </ReShoesCard>
      )}

      {/* TAB 2: EXPENSE REQUESTS */}
      {tab === 'REQUESTS' && (
        <ReShoesCard className="space-y-3">
          <SectionHeader
            title="Antrean Pengajuan Belanja Kas Dapur"
            subtitle="Pengajuan berstatus PENDING TIDAK mengurangi saldo Kas Dapur sebelum disetujui Owner/Admin."
            action={
              canSubmitReq && (
                <button
                  type="button"
                  onClick={() => setReqModalOpen(true)}
                  className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)]"
                >
                  + Buat Pengajuan Baru
                </button>
              )
            }
          />
          {requests.length === 0 ? (
            <EmptyStateCard title="Belum ada pengajuan belanja" subtitle="Teknisi atau Admin dapat mengajukan pembelian galon, kopi, sabun, atau kebutuhan dapur." />
          ) : (
            (() => {
              const pageSize = 6;
              const safePage = Math.min(Math.max(1, reqPage), Math.max(1, Math.ceil(requests.length / pageSize)));
              return (
            <div className="space-y-2.5">
              {requests.slice((safePage - 1) * pageSize, safePage * pageSize).map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-default)] p-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num font-bold">{r.requestCode}</span>
                      <span className="font-bold text-[var(--text-primary)]">{r.title}</span>
                      <StatusBadge
                        label={r.status}
                        tone={
                          r.status === 'APPROVED_AND_POSTED'
                            ? 'success'
                            : r.status === 'REJECTED'
                            ? 'error'
                            : 'warning'
                        }
                      />
                      {r.urgency === 'URGENT' && <StatusBadge label="URGENT" tone="error" />}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {r.categoryName} · Diajukan oleh {r.requestedByName} ({r.requestDate}) • Nominal:{' '}
                      <strong className="font-mono-num text-[var(--text-primary)]">{formatRupiah(r.amountRp)}</strong>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">{r.description}</p>
                    {r.attachmentUrl && (
                      <img src={r.attachmentUrl} alt="Bukti pengajuan" className="mt-1 h-16 w-24 rounded-lg object-cover border border-[var(--border-default)]" />
                    )}
                  </div>
                  {canApproveReq && r.status === 'PENDING' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => kasDapurReviewExpenseRequest(r.id, 'APPROVED', 'Disetujui & diposting')}
                        className="rounded-xl bg-emerald-600 px-3 py-1.5 font-bold text-white"
                      >
                        Setujui & Potong Saldo
                      </button>
                      <button
                        type="button"
                        onClick={() => kasDapurReviewExpenseRequest(r.id, 'REJECTED', 'Ditolak')}
                        className="rounded-xl border border-rose-500/40 px-3 py-1.5 font-bold text-rose-600"
                      >
                        Tolak
                      </button>
                    </div>
                  )}
                </div>
              ))}
              <PaginationBar
                currentPage={safePage}
                totalItems={requests.length}
                pageSize={pageSize}
                onPageChange={setReqPage}
                itemLabel="pengajuan"
              />
            </div>
              );
            })()
          )}
        </ReShoesCard>
      )}

      {/* TAB 3: ANALYTICS */}
      {tab === 'ANALYTICS' && (
        <div className="space-y-4">
          <KasDapurCashflowChart analytics={analytics} />
          <KasDapurCategoryAndSourceCharts analytics={analytics} />
          <ReShoesCard className="space-y-3">
            <SectionHeader title="Rekomendasi Pengelolaan Kas Dapur" subtitle="Deteksi burn rate, plafon bulanan, & dominasi pos konsumsi" />
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {analytics.insights.map((ins) => (
                <div
                  key={ins.id}
                  className={`rounded-xl border p-3 text-xs space-y-1 ${
                    ins.severity === 'CRITICAL'
                      ? 'border-rose-500/40 bg-rose-500/5'
                      : ins.severity === 'WARNING'
                      ? 'border-amber-500/40 bg-amber-500/5'
                      : 'border-sky-500/30 bg-sky-500/5'
                  }`}
                >
                  <div className="font-bold text-[var(--text-primary)]">{ins.title}</div>
                  <p className="text-[var(--text-secondary)]">{ins.summary}</p>
                  <div className="font-semibold text-[var(--text-primary)]">Tindakan: {ins.recommendation}</div>
                </div>
              ))}
            </div>
          </ReShoesCard>
        </div>
      )}

      {/* TAB 4: RECONCILIATION */}
      {tab === 'RECONCILIATION' && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <ReShoesCard className="space-y-3">
            <SectionHeader
              title={`Ringkasan Rekonsiliasi Kas Dapur (${monthKey})`}
              subtitle="Perbandingan otomatis saldo akhir buku besar terhadap uang fisik di kotak kas dapur"
            />
            <div className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3 text-xs">
              <div className="flex justify-between">
                <span>Saldo Awal Periode:</span>
                <span className="font-mono-num font-bold">{formatRupiah(reconSnapshot.openingBalanceRp)}</span>
              </div>
              <div className="flex justify-between">
                <span>(+) Setoran Modal Owner:</span>
                <span className="font-mono-num font-bold text-emerald-600">{formatRupiah(reconSnapshot.ownerDepositRp)}</span>
              </div>
              <div className="flex justify-between">
                <span>(+) Alokasi Denda Absensi:</span>
                <span className="font-mono-num font-bold text-emerald-600">{formatRupiah(reconSnapshot.penaltyAllocationRp)}</span>
              </div>
              <div className="flex justify-between">
                <span>(+) Pemasukan Lainnya:</span>
                <span className="font-mono-num font-bold">{formatRupiah(reconSnapshot.otherIncomeRp)}</span>
              </div>
              <div className="flex justify-between">
                <span>(-) Total Pengeluaran Kas Dapur:</span>
                <span className="font-mono-num font-bold text-rose-600">{formatRupiah(reconSnapshot.totalExpenseRp)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--border-default)] pt-2 text-sm">
                <span className="font-bold">Saldo Akhir Sistem:</span>
                <span className="font-mono-num font-bold text-[var(--text-primary)]">{formatRupiah(reconSnapshot.systemClosingBalanceRp)}</span>
              </div>
            </div>
          </ReShoesCard>

          <ReShoesCard className="space-y-3">
            <SectionHeader title="Hitung Kas Fisik & Kunci Periode" />
            {existingRecon?.status === 'LOCKED' ? (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" /> Periode Kas Dapur {monthKey} Sudah Terkunci
                </div>
                <div>Kas Fisik Dihitung: {formatRupiah(existingRecon.physicalCashCountedRp ?? 0)}</div>
                <div>Selisih: {formatRupiah(existingRecon.varianceRp ?? 0)}</div>
                {existingRecon.varianceNotes && <div>Catatan: {existingRecon.varianceNotes}</div>}
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await kasDapurReconcileMonth({
                    monthKey,
                    physicalCashCountedRp: physicalCashRp,
                    varianceNotes: varianceNotes.trim() || undefined,
                    lockPeriod: lockOnReconcile,
                  });
                }}
                className="space-y-3 text-xs"
              >
                <div>
                  <label className="mb-1 block font-semibold">Uang Tunai Fisik Terhitung (Rp)</label>
                  <NumericInput
                    value={physicalCashRp}
                    onChange={setPhysicalCashRp}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
                  />
                </div>
                <div className="flex items-center justify-between rounded-xl border border-[var(--border-default)] px-3 py-2">
                  <span>Selisih (Fisik − Sistem):</span>
                  <span
                    className={`font-mono-num font-bold ${
                      physicalCashRp - reconSnapshot.systemClosingBalanceRp === 0
                        ? 'text-emerald-600'
                        : 'text-rose-600'
                    }`}
                  >
                    {formatRupiah(physicalCashRp - reconSnapshot.systemClosingBalanceRp)}
                  </span>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">
                    Catatan Selisih {physicalCashRp !== reconSnapshot.systemClosingBalanceRp ? '(Wajib diisi karena ada selisih)' : '(Opsional)'}
                  </label>
                  <textarea
                    rows={2}
                    required={physicalCashRp !== reconSnapshot.systemClosingBalanceRp}
                    value={varianceNotes}
                    onChange={(e) => setVarianceNotes(e.target.value)}
                    placeholder="Jelaskan penyebab selisih jika uang fisik berbeda dengan sistem..."
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
                  />
                </div>
                {isOwner && (
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={lockOnReconcile}
                      onChange={(e) => setLockOnReconcile(e.target.checked)}
                    />
                    Sekaligus Kunci Periode {monthKey} (Cegah transaksi baru di bulan ini)
                  </label>
                )}
                <button
                  type="submit"
                  className="w-full rounded-xl bg-[var(--primary)] px-4 py-2.5 font-bold text-[var(--text-inverted)]"
                >
                  Simpan Rekonsiliasi Kas Dapur
                </button>
              </form>
            )}
          </ReShoesCard>
        </div>
      )}

      {/* TAB 5: SETTINGS & CATEGORIES (OWNER) */}
      {tab === 'SETTINGS' && isOwner && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <ReShoesCard className="space-y-3 text-xs">
            <SectionHeader title="Kebijakan Limit & Hak Akses Kas Dapur" />
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block font-semibold">Maks Per Transaksi (Rp)</label>
                <NumericInput
                  value={draftSettings.maxExpensePerTransactionRp}
                  onChange={(v) => setDraftSettings((s) => ({ ...s, maxExpensePerTransactionRp: v }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Maks Pengeluaran Harian (Rp)</label>
                <NumericInput
                  value={draftSettings.maxDailyExpenseRp}
                  onChange={(v) => setDraftSettings((s) => ({ ...s, maxDailyExpenseRp: v }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Plafon Pengeluaran Bulanan (Rp)</label>
                <NumericInput
                  value={draftSettings.maxMonthlyExpenseRp}
                  onChange={(v) => setDraftSettings((s) => ({ ...s, maxMonthlyExpenseRp: v }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Wajib Foto Struk Di Atas (Rp)</label>
                <NumericInput
                  value={draftSettings.requirePhotoAboveRp}
                  onChange={(v) => setDraftSettings((s) => ({ ...s, requirePhotoAboveRp: v }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Batas Saldo Menipis (Rp)</label>
                <NumericInput
                  value={draftSettings.lowBalanceThresholdRp}
                  onChange={(v) => setDraftSettings((s) => ({ ...s, lowBalanceThresholdRp: v }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
              </div>
            </div>
            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draftSettings.adminCanRecordExpense}
                  onChange={(e) => setDraftSettings((s) => ({ ...s, adminCanRecordExpense: e.target.checked }))}
                />
                Admin boleh mencatat pengeluaran langsung
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draftSettings.adminCanApproveRequests}
                  onChange={(e) => setDraftSettings((s) => ({ ...s, adminCanApproveRequests: e.target.checked }))}
                />
                Admin boleh menyetujui pengajuan belanja staf
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draftSettings.allowNegativeBalance}
                  onChange={(e) => setDraftSettings((s) => ({ ...s, allowNegativeBalance: e.target.checked }))}
                />
                Izinkan saldo minus (default aman: mati)
              </label>
            </div>
            <button
              type="button"
              onClick={() => kasDapurUpdateSettings(draftSettings)}
              className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
            >
              Simpan Kebijakan Kas Dapur
            </button>
          </ReShoesCard>

          <ReShoesCard className="space-y-3 text-xs">
            <SectionHeader title="Kategori Pos Kas Dapur" />
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Nama Kategori Baru..."
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                className="flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
              />
              <select
                value={newCatDir}
                onChange={(e) => setNewCatDir(e.target.value as KasDapurDirection)}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
              >
                <option value="DEBIT">Pengeluaran</option>
                <option value="CREDIT">Pemasukan</option>
              </select>
              <button
                type="button"
                onClick={async () => {
                  if (!newCatName.trim()) return;
                  await kasDapurUpsertCategory({ name: newCatName.trim(), direction: newCatDir });
                  setNewCatName('');
                }}
                className="rounded-xl bg-[var(--primary)] px-3 py-1.5 font-bold text-[var(--text-inverted)]"
              >
                Tambah
              </button>
            </div>
            {(() => {
              const catPageSize = 5;
              const catTotalPages = Math.max(1, Math.ceil(categories.length / catPageSize));
              const safeCatPage = Math.min(Math.max(1, catPage), catTotalPages);
              const catSlice = categories.slice((safeCatPage - 1) * catPageSize, safeCatPage * catPageSize);
              return (
                <>
                  <div className="space-y-1.5">
                    {catSlice.map((c) => (
                      <div key={c.id} className="flex items-center justify-between rounded-xl border border-[var(--border-default)] px-3 py-2">
                        <span>
                          <strong className="font-mono-num">{c.code}</strong> · {c.name}
                        </span>
                        <StatusBadge label={c.direction === 'CREDIT' ? 'Masuk' : 'Keluar'} tone={c.direction === 'CREDIT' ? 'success' : 'warning'} />
                      </div>
                    ))}
                  </div>
                  <PaginationBar
                    currentPage={safeCatPage}
                    totalItems={categories.length}
                    pageSize={catPageSize}
                    onPageChange={setCatPage}
                    itemLabel="kategori"
                  />
                </>
              );
            })()}
          </ReShoesCard>
        </div>
      )}

      {/* Modal: Record Income */}
      <ModalDialog
        open={incomeModalOpen}
        onClose={() => setIncomeModalOpen(false)}
        title="Catat Pemasukan / Setoran Modal Owner"
        subtitle="Dana masuk ke buku besar Kas Dapur (terpisah dari kas transaksi order sepatu)."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!incomeDesc.trim() || incomeAmount <= 0) return;
            setBusy(true);
            try {
              const res = await kasDapurRecordIncome({
                transactionType: incomeType,
                amountRp: incomeAmount,
                transactionDate: incomeDate,
                description: incomeDesc.trim(),
              });
              if (res.ok) {
                setIncomeModalOpen(false);
                setIncomeDesc('');
              }
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-semibold">Sumber Pemasukan</label>
              <select
                value={incomeType}
                onChange={(e) => setIncomeType(e.target.value as typeof incomeType)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              >
                <option value="OWNER_CASH_DEPOSIT">Setoran Modal Owner</option>
                <option value="OPENING_BALANCE_ADJUSTMENT">Saldo Awal Kas Dapur</option>
                <option value="OTHER_INCOME">Pemasukan Lainnya</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Tanggal</label>
              <input
                type="date"
                value={incomeDate}
                onChange={(e) => setIncomeDate(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Nominal (Rp)</label>
            <NumericInput
              value={incomeAmount}
              onChange={setIncomeAmount}
              min={1}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Keterangan</label>
            <input
              type="text"
              required
              value={incomeDesc}
              onChange={(e) => setIncomeDesc(e.target.value)}
              placeholder="Contoh: Setoran modal belanja pantry mingguan..."
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setIncomeModalOpen(false)} className="rounded-xl border border-[var(--border-default)] px-4 py-2">
              Batal
            </button>
            <button type="submit" disabled={busy} className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white">
              Simpan Pemasukan
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Record Direct Expense */}
      <ModalDialog
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Catat Pengeluaran Kas Dapur"
        subtitle={`Pengeluaran > ${formatRupiah(settings.requirePhotoAboveRp)} wajib melampirkan foto struk/nota.`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!expDesc.trim() || expAmount <= 0) return;
            setBusy(true);
            try {
              const res = await kasDapurRecordExpense({
                categoryId: expCatId,
                amountRp: expAmount,
                transactionDate: expDate,
                description: expDesc.trim(),
                notes: expNotes.trim() || undefined,
                attachmentDataUrl: expPhotoDataUrl,
                attachmentFileName: expPhotoName,
              });
              if (res.ok) {
                setExpenseModalOpen(false);
                setExpDesc('');
                setExpNotes('');
                setExpPhotoDataUrl(null);
              }
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-semibold">Kategori Belanja</label>
              <select
                value={expCatId}
                onChange={(e) => setExpCatId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              >
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Tanggal</label>
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Nominal (Rp)</label>
            <NumericInput
              value={expAmount}
              onChange={setExpAmount}
              min={1}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Deskripsi Barang / Kebutuhan</label>
            <input
              type="text"
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="Misal: Beli 2 galon air + kopi sachet"
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 flex items-center gap-1.5 font-semibold">
              <Camera className="h-3.5 w-3.5" /> Bukti Foto Struk / Nota{' '}
              {expAmount > settings.requirePhotoAboveRp ? '(Wajib)' : '(Opsional)'}
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) =>
                void handlePhotoUpload(e.target.files?.[0], (url, name) => {
                  setExpPhotoDataUrl(url);
                  setExpPhotoName(name);
                })
              }
              className="w-full text-[11px]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setExpenseModalOpen(false)} className="rounded-xl border border-[var(--border-default)] px-4 py-2">
              Batal
            </button>
            <button type="submit" disabled={busy} className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white">
              Simpan Pengeluaran
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Submit Expense Request */}
      <ModalDialog
        open={reqModalOpen}
        onClose={() => setReqModalOpen(false)}
        title="Ajukan Belanja Kas Dapur"
        subtitle="Pengajuan tidak memotong saldo sampai disetujui Owner/Admin."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reqTitle.trim() || !reqDesc.trim() || reqAmount <= 0) return;
            setBusy(true);
            try {
              const res = await kasDapurSubmitExpenseRequest({
                categoryId: reqCatId,
                amountRp: reqAmount,
                title: reqTitle.trim(),
                description: reqDesc.trim(),
                urgency: reqUrgency,
                attachmentUrl: reqPhotoDataUrl,
                attachmentName: reqPhotoName,
              });
              if (res.ok) {
                setReqModalOpen(false);
                setReqTitle('');
                setReqDesc('');
                setReqPhotoDataUrl(null);
              }
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-semibold">Kategori</label>
              <select
                value={reqCatId}
                onChange={(e) => setReqCatId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              >
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Prioritas</label>
              <select
                value={reqUrgency}
                onChange={(e) => setReqUrgency(e.target.value as 'NORMAL' | 'URGENT')}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              >
                <option value="NORMAL">Normal</option>
                <option value="URGENT">Mendesak (Urgent)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Judul Pengajuan</label>
            <input
              type="text"
              required
              value={reqTitle}
              onChange={(e) => setReqTitle(e.target.value)}
              placeholder="Contoh: Isi Ulang Gas LPG & Kopi"
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Estimasi Biaya (Rp)</label>
            <NumericInput
              value={reqAmount}
              onChange={setReqAmount}
              min={1}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Rincian Kebutuhan</label>
            <textarea
              rows={2}
              required
              value={reqDesc}
              onChange={(e) => setReqDesc(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Foto Pendukung / Estimasi Nota</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) =>
                void handlePhotoUpload(e.target.files?.[0], (url, name) => {
                  setReqPhotoDataUrl(url);
                  setReqPhotoName(name);
                })
              }
              className="w-full text-[11px]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReqModalOpen(false)} className="rounded-xl border border-[var(--border-default)] px-4 py-2">
              Batal
            </button>
            <button type="submit" disabled={busy} className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">
              Kirim Pengajuan
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Owner Reversal */}
      <ModalDialog
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title="Buat Jurnal Reversal (Koreksi Anti-Hapus)"
        subtitle={
          reverseTarget
            ? `${reverseTarget.transactionCode} • ${formatRupiah(reverseTarget.amountRp)} — Transaksi asli tetap tersimpan untuk audit.`
            : undefined
        }
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reverseTarget || !reverseReason.trim()) return;
            await kasDapurReverseTransaction(reverseTarget.id, reverseReason.trim());
            setReverseTarget(null);
            setReverseReason('');
          }}
          className="space-y-3 text-xs"
        >
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px]">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
            <span>Sistem akan membuat baris jurnal lawan arah secara otomatis tanpa menghapus catatan historis.</span>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Alasan Reversal (Wajib)</label>
            <input
              type="text"
              required
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="Contoh: Salah input nominal nota / transaksi dibatalkan"
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReverseTarget(null)} className="rounded-xl border border-[var(--border-default)] px-4 py-2">
              Batal
            </button>
            <button type="submit" className="rounded-xl bg-amber-600 px-4 py-2 font-bold text-white">
              Posting Jurnal Reversal
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
