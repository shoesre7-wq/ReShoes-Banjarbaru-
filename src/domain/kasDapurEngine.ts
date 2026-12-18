import type {
  KasDapurCategory,
  KasDapurExpenseRequest,
  KasDapurReconciliation,
  KasDapurSettings,
  KasDapurTransaction,
} from '../types/models.ts';
import { formatDateYmd, formatMonthKey } from './hrisAttendanceEngine.ts';

export function createDefaultKasDapurSettings(now = Date.now()): KasDapurSettings {
  return {
    id: 'default',
    allowNegativeBalance: false,
    maxExpensePerTransactionRp: 500000,
    maxDailyExpenseRp: 1000000,
    maxMonthlyExpenseRp: 6000000,
    requirePhotoAboveRp: 50000,
    adminCanRecordExpense: true,
    adminCanRecordDeposit: false,
    adminCanApproveRequests: true,
    technicianCanSubmitRequest: true,
    technicianCanViewSummary: true,
    autoCreditApprovedPenaltyToKasDapur: false,
    lowBalanceThresholdRp: 150000,
    updatedById: 'system',
    updatedByName: 'Sistem ReShoes',
    updatedAt: now,
  };
}

export function createDefaultKasDapurCategories(now = Date.now()): KasDapurCategory[] {
  const list: Array<Omit<KasDapurCategory, 'createdAt' | 'updatedAt'>> = [
    {
      id: 'kdc_owner_deposit',
      code: 'KD-IN-OWNER',
      name: 'Setoran Modal Owner',
      direction: 'CREDIT',
      description: 'Top-up saldo kas dapur langsung dari Owner workshop.',
      isDefault: true,
      isActive: true,
      sortOrder: 1,
    },
    {
      id: 'kdc_penalty_alloc',
      code: 'KD-IN-DENDA',
      name: 'Alokasi Denda Absensi',
      direction: 'CREDIT',
      description: 'Pemasukan kas dapur dari denda keterlambatan/alpa yang sudah dibayar & diverifikasi.',
      isDefault: true,
      isActive: true,
      sortOrder: 2,
    },
    {
      id: 'kdc_other_income',
      code: 'KD-IN-LAIN',
      name: 'Pemasukan Kas Lainnya',
      direction: 'CREDIT',
      description: 'Pengembalian sisa belanja atau pemasukan kas internal non-penjualan.',
      isDefault: true,
      isActive: true,
      sortOrder: 3,
    },
    {
      id: 'kdc_galon',
      code: 'KD-OUT-GALON',
      name: 'Air Galon & Minum',
      direction: 'DEBIT',
      description: 'Isi ulang air galon, air mineral, dan minuman harian bengkel.',
      isDefault: true,
      isActive: true,
      sortOrder: 10,
    },
    {
      id: 'kdc_kopi_snack',
      code: 'KD-OUT-KOPI',
      name: 'Kopi, Gula, Teh & Snack',
      direction: 'DEBIT',
      description: 'Belanja kopi, teh, gula, susu, dan camilan teknisi.',
      isDefault: true,
      isActive: true,
      sortOrder: 11,
    },
    {
      id: 'kdc_makan',
      code: 'KD-OUT-MAKAN',
      name: 'Konsumsi / Makan Tim',
      direction: 'DEBIT',
      description: 'Makan siang bersama atau konsumsi lembur tim teknisi.',
      isDefault: true,
      isActive: true,
      sortOrder: 12,
    },
    {
      id: 'kdc_gas',
      code: 'KD-OUT-GAS',
      name: 'Gas & Kebutuhan Dapur',
      direction: 'DEBIT',
      description: 'Gas LPG, perlengkapan seduh, gelas, dan peralatan pantry.',
      isDefault: true,
      isActive: true,
      sortOrder: 13,
    },
    {
      id: 'kdc_kebersihan',
      code: 'KD-OUT-BERSIH',
      name: 'Sabun, Tisu & Kebersihan Pantry',
      direction: 'DEBIT',
      description: 'Sabun cuci piring, tisu, lap dapur, kantong sampah.',
      isDefault: true,
      isActive: true,
      sortOrder: 14,
    },
    {
      id: 'kdc_atk',
      code: 'KD-OUT-ATK',
      name: 'ATK & Perlengkapan Harian',
      direction: 'DEBIT',
      description: 'Pulpen, spidol, lakban, nota, atau kebutuhan ringan harian.',
      isDefault: true,
      isActive: true,
      sortOrder: 15,
    },
    {
      id: 'kdc_darurat',
      code: 'KD-OUT-DARURAT',
      name: 'Kebutuhan Operasional Darurat',
      direction: 'DEBIT',
      description: 'Pembelian mendadak penunjang kenyamanan & operasional bengkel.',
      isDefault: true,
      isActive: true,
      sortOrder: 16,
    },
  ];
  return list.map((item) => ({ ...item, createdAt: now, updatedAt: now }));
}

export interface KasDapurLedgerAnalytics {
  currentBalanceRp: number;
  todayStr: string;
  monthKey: string;
  todayIncomeRp: number;
  todayExpenseRp: number;
  monthOpeningBalanceRp: number;
  monthTotalIncomeRp: number;
  monthOwnerDepositRp: number;
  monthPenaltyAllocationRp: number;
  monthOtherIncomeRp: number;
  monthTotalExpenseRp: number;
  monthNetCashflowRp: number;
  monthClosingBalanceRp: number;
  pendingRequestsCount: number;
  pendingRequestsTotalRp: number;
  avgDailyBurnRp: number;
  estimatedRunwayDays: number | null;
  categoryBreakdown: Array<{
    categoryId: string;
    categoryName: string;
    direction: 'CREDIT' | 'DEBIT';
    totalRp: number;
    count: number;
    sharePct: number;
  }>;
  sourceComposition: {
    ownerDepositPct: number;
    penaltyAllocationPct: number;
    otherIncomePct: number;
  };
  dailyCashflowSeries: Array<{
    date: string;
    label: string;
    incomeRp: number;
    expenseRp: number;
    closingBalanceRp: number;
  }>;
  insights: Array<{
    id: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
    title: string;
    summary: string;
    recommendation: string;
  }>;
}

export function computeKasDapurLedgerState(params: {
  transactions: KasDapurTransaction[];
  expenseRequests: KasDapurExpenseRequest[];
  categories: KasDapurCategory[];
  settings: KasDapurSettings;
  monthKey?: string;
  nowMs?: number;
}): KasDapurLedgerAnalytics {
  const { transactions, expenseRequests, settings, nowMs = Date.now() } = params;
  const todayStr = formatDateYmd(nowMs);
  const monthKey = params.monthKey || formatMonthKey(nowMs);

  const ordered = [...transactions].sort(
    (a, b) => a.transactionTime - b.transactionTime || a.createdAt - b.createdAt,
  );

  let runningBalance = 0;
  let monthOpeningBalanceRp = 0;
  let beforeMonthProcessed = false;

  for (const txn of ordered) {
    if (txn.transactionDate < `${monthKey}-01`) {
      runningBalance += txn.direction === 'CREDIT' ? txn.amountRp : -txn.amountRp;
      monthOpeningBalanceRp = runningBalance;
      beforeMonthProcessed = true;
    } else {
      runningBalance += txn.direction === 'CREDIT' ? txn.amountRp : -txn.amountRp;
    }
  }
  if (!beforeMonthProcessed) monthOpeningBalanceRp = 0;

  const currentBalanceRp = runningBalance;
  const todayTxns = ordered.filter((t) => t.transactionDate === todayStr);
  const todayIncomeRp = todayTxns
    .filter((t) => t.direction === 'CREDIT' && t.transactionType !== 'REVERSAL_ADJUSTMENT')
    .reduce((s, t) => s + t.amountRp, 0);
  const todayExpenseRp = todayTxns
    .filter((t) => t.direction === 'DEBIT' && t.transactionType !== 'REVERSAL_ADJUSTMENT')
    .reduce((s, t) => s + t.amountRp, 0);

  const monthTxns = ordered.filter((t) => t.transactionDate.startsWith(monthKey));
  const netCredit = monthTxns.reduce((s, t) => {
    if (t.status === 'REVERSED') return s; // original cancelled out by reversal
    if (t.transactionType === 'REVERSAL_ADJUSTMENT') return s;
    return t.direction === 'CREDIT' ? s + t.amountRp : s;
  }, 0);
  const netDebit = monthTxns.reduce((s, t) => {
    if (t.status === 'REVERSED') return s;
    if (t.transactionType === 'REVERSAL_ADJUSTMENT') return s;
    return t.direction === 'DEBIT' ? s + t.amountRp : s;
  }, 0);

  // Also capture exact ledger totals including unlinked reversals cleanly:
  const totalMonthCredits = monthTxns
    .filter((t) => t.direction === 'CREDIT')
    .reduce((s, t) => s + t.amountRp, 0);
  const totalMonthDebits = monthTxns
    .filter((t) => t.direction === 'DEBIT')
    .reduce((s, t) => s + t.amountRp, 0);

  const monthOwnerDepositRp = monthTxns
    .filter((t) => t.status !== 'REVERSED' && t.transactionType === 'OWNER_CASH_DEPOSIT')
    .reduce((s, t) => s + t.amountRp, 0);
  const monthPenaltyAllocationRp = monthTxns
    .filter((t) => t.status !== 'REVERSED' && t.transactionType === 'ATTENDANCE_PENALTY_ALLOCATION')
    .reduce((s, t) => s + t.amountRp, 0);
  const monthOtherIncomeRp = Math.max(0, netCredit - monthOwnerDepositRp - monthPenaltyAllocationRp);

  const monthTotalIncomeRp = netCredit;
  const monthTotalExpenseRp = netDebit;
  const monthNetCashflowRp = totalMonthCredits - totalMonthDebits;
  const monthClosingBalanceRp = monthOpeningBalanceRp + monthNetCashflowRp;

  const pendingReqs = expenseRequests.filter((r) => r.status === 'PENDING');
  const pendingRequestsCount = pendingReqs.length;
  const pendingRequestsTotalRp = pendingReqs.reduce((s, r) => s + r.amountRp, 0);

  // Category breakdown (active non-reversed expenses & credits)
  const catMap = new Map<string, { categoryId: string; categoryName: string; direction: 'CREDIT' | 'DEBIT'; totalRp: number; count: number }>();
  for (const t of monthTxns) {
    if (t.status === 'REVERSED' || t.transactionType === 'REVERSAL_ADJUSTMENT') continue;
    const key = `${t.direction}:${t.categoryId}`;
    const prev = catMap.get(key) || {
      categoryId: t.categoryId,
      categoryName: t.categoryName,
      direction: t.direction,
      totalRp: 0,
      count: 0,
    };
    prev.totalRp += t.amountRp;
    prev.count += 1;
    catMap.set(key, prev);
  }

  const categoryBreakdown = Array.from(catMap.values())
    .map((c) => {
      const base = c.direction === 'DEBIT' ? Math.max(1, monthTotalExpenseRp) : Math.max(1, monthTotalIncomeRp);
      return {
        ...c,
        sharePct: Math.round((c.totalRp / base) * 100),
      };
    })
    .sort((a, b) => b.totalRp - a.totalRp);

  const totalSource = Math.max(1, monthOwnerDepositRp + monthPenaltyAllocationRp + monthOtherIncomeRp);
  const sourceComposition = {
    ownerDepositPct: Math.round((monthOwnerDepositRp / totalSource) * 100),
    penaltyAllocationPct: Math.round((monthPenaltyAllocationRp / totalSource) * 100),
    otherIncomePct: Math.round((monthOtherIncomeRp / totalSource) * 100),
  };

  // Daily series for current month
  const [yStr, mStr] = monthKey.split('-');
  const yNum = Number(yStr) || new Date(nowMs).getFullYear();
  const mNum = Number(mStr) || new Date(nowMs).getMonth() + 1;
  const daysInMonth = new Date(yNum, mNum, 0).getDate();
  const dailyCashflowSeries: KasDapurLedgerAnalytics['dailyCashflowSeries'] = [];
  let cursorBal = monthOpeningBalanceRp;

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dStr = `${monthKey}-${String(day).padStart(2, '0')}`;
    if (dStr > todayStr) break;
    const dTxns = monthTxns.filter((t) => t.transactionDate === dStr);
    const inc = dTxns.filter((t) => t.direction === 'CREDIT').reduce((s, t) => s + t.amountRp, 0);
    const exp = dTxns.filter((t) => t.direction === 'DEBIT').reduce((s, t) => s + t.amountRp, 0);
    cursorBal += inc - exp;
    dailyCashflowSeries.push({
      date: dStr,
      label: String(day),
      incomeRp: inc,
      expenseRp: exp,
      closingBalanceRp: cursorBal,
    });
  }

  const elapsedDays = Math.max(1, dailyCashflowSeries.length);
  const avgDailyBurnRp = Math.round(monthTotalExpenseRp / elapsedDays);
  const estimatedRunwayDays =
    avgDailyBurnRp > 0 ? Math.max(0, Math.floor(currentBalanceRp / avgDailyBurnRp)) : null;

  const insights: KasDapurLedgerAnalytics['insights'] = [];
  if (currentBalanceRp <= settings.lowBalanceThresholdRp) {
    insights.push({
      id: 'low-balance',
      severity: 'CRITICAL',
      title: `Saldo Kas Dapur Menipis (Rp${currentBalanceRp.toLocaleString('id-ID')})`,
      summary: `Berada di bawah batas minimum aman Rp${settings.lowBalanceThresholdRp.toLocaleString('id-ID')}.`,
      recommendation: 'Lakukan Setoran Modal Owner atau verifikasi denda keterlambatan yang belum disetor.',
    });
  }
  if (pendingRequestsCount > 0) {
    insights.push({
      id: 'pending-requests',
      severity: pendingRequestsTotalRp > currentBalanceRp ? 'CRITICAL' : 'WARNING',
      title: `${pendingRequestsCount} Pengajuan Belanja Menunggu Persetujuan (Rp${pendingRequestsTotalRp.toLocaleString('id-ID')})`,
      summary:
        pendingRequestsTotalRp > currentBalanceRp
          ? 'Total pengajuan melebihi saldo kas dapur saat ini.'
          : 'Saldo mencukupi untuk menyetujui seluruh pengajuan yang masuk.',
      recommendation:
        pendingRequestsTotalRp > currentBalanceRp
          ? 'Top-up saldo terlebih dahulu atau setujui pengajuan prioritas tinggi saja.'
          : 'Review bukti kebutuhan dan setujui pengajuan pada tab Pengajuan.',
    });
  }
  if (settings.maxMonthlyExpenseRp > 0 && monthTotalExpenseRp > settings.maxMonthlyExpenseRp * 0.8) {
    const pct = Math.round((monthTotalExpenseRp / settings.maxMonthlyExpenseRp) * 100);
    insights.push({
      id: 'budget-cap-near',
      severity: pct >= 100 ? 'CRITICAL' : 'WARNING',
      title: `Realisasi Belanja Kas Dapur Sudah ${pct}% dari Plafon Bulanan`,
      summary: `Total pengeluaran Rp${monthTotalExpenseRp.toLocaleString('id-ID')} dari batas Rp${settings.maxMonthlyExpenseRp.toLocaleString('id-ID')}.`,
      recommendation: 'Evaluasi pos konsumsi terbesar dan batasi belanja non-prioritas hingga akhir bulan.',
    });
  }
  const topExpenseCat = categoryBreakdown.find((c) => c.direction === 'DEBIT');
  if (topExpenseCat && topExpenseCat.sharePct >= 45) {
    insights.push({
      id: 'dominant-expense',
      severity: 'INFO',
      title: `Pos "${topExpenseCat.categoryName}" Mendominasi ${topExpenseCat.sharePct}% Pengeluaran`,
      summary: `Total terpakai Rp${topExpenseCat.totalRp.toLocaleString('id-ID')} dalam ${topExpenseCat.count} transaksi bulan ini.`,
      recommendation: 'Pertimbangkan pembelian grosir/mingguan untuk menekan biaya per unit.',
    });
  }
  if (insights.length === 0) {
    insights.push({
      id: 'kas-healthy',
      severity: 'INFO',
      title: 'Arus Kas Dapur Stabil & Terkendali',
      summary: `Saldo aktif Rp${currentBalanceRp.toLocaleString('id-ID')}${estimatedRunwayDays !== null ? ` (estimasi cukup ±${estimatedRunwayDays} hari)` : ''}.`,
      recommendation: 'Lanjutkan pencatatan nota/struk dan rekonsiliasi fisik akhir bulan.',
    });
  }

  return {
    currentBalanceRp,
    todayStr,
    monthKey,
    todayIncomeRp,
    todayExpenseRp,
    monthOpeningBalanceRp,
    monthTotalIncomeRp,
    monthOwnerDepositRp,
    monthPenaltyAllocationRp,
    monthOtherIncomeRp,
    monthTotalExpenseRp,
    monthNetCashflowRp,
    monthClosingBalanceRp,
    pendingRequestsCount,
    pendingRequestsTotalRp,
    avgDailyBurnRp,
    estimatedRunwayDays,
    categoryBreakdown,
    sourceComposition,
    dailyCashflowSeries,
    insights,
  };
}

export function buildKasDapurReconciliationSnapshot(params: {
  monthKey: string;
  transactions: KasDapurTransaction[];
  existing?: KasDapurReconciliation | null;
}): KasDapurReconciliation {
  const { monthKey, transactions, existing } = params;
  const analytics = computeKasDapurLedgerState({
    transactions,
    expenseRequests: [],
    categories: [],
    settings: createDefaultKasDapurSettings(),
    monthKey,
  });

  return {
    id: monthKey,
    monthKey,
    openingBalanceRp: analytics.monthOpeningBalanceRp,
    totalIncomeRp: analytics.monthTotalIncomeRp,
    ownerDepositRp: analytics.monthOwnerDepositRp,
    penaltyAllocationRp: analytics.monthPenaltyAllocationRp,
    otherIncomeRp: analytics.monthOtherIncomeRp,
    totalExpenseRp: analytics.monthTotalExpenseRp,
    systemClosingBalanceRp: analytics.monthClosingBalanceRp,
    physicalCashCountedRp: existing?.physicalCashCountedRp ?? null,
    varianceRp:
      existing?.physicalCashCountedRp != null
        ? existing.physicalCashCountedRp - analytics.monthClosingBalanceRp
        : null,
    varianceNotes: existing?.varianceNotes ?? null,
    status: existing?.status ?? 'OPEN',
    reconciledById: existing?.reconciledById ?? null,
    reconciledByName: existing?.reconciledByName ?? null,
    reconciledAt: existing?.reconciledAt ?? null,
    updatedAt: Date.now(),
  };
}
