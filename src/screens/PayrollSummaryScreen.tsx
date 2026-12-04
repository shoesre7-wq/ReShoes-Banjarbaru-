import React, { useMemo, useState } from 'react';
import { DollarSign, Edit3, RotateCcw, Search, Wallet } from 'lucide-react';
import {
  EmptyStateCard,
  KpiMetricCard,
  ModalDialog,
  ReShoesCard,
  ResponsiveDataView,
  SectionHeader,
  StatusBadge,
  TableColumn,
  getStatusToneAndLabel,
} from '../components/SharedComponents';
import { buildMonthlyPayrollSummary, TechnicianMonthlyPayrollSummaryRow } from '../domain/financialEngine';
import { useReShoes } from '../store/ReShoesContext';
import { TECHNICIAN_LEVEL_LABELS, WAGE_POLICY_METHOD_LABELS } from '../types/models';
import { currentPeriodMonth, formatDateTime, formatPeriodMonthLabel, formatRupiah, recentPeriodMonths } from '../utils/formatters';

export const PayrollSummaryScreen: React.FC = () => {
  const { state, isManager, setCurrentScreen, resetPayroll, resetPeriodPayroll } = useReShoes();
  const [periodMonth, setPeriodMonth] = useState(currentPeriodMonth());
  const [search, setSearch] = useState('');
  const [detailRow, setDetailRow] = useState<TechnicianMonthlyPayrollSummaryRow | null>(null);
  const [resetPeriodOpen, setResetPeriodOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const monthOptions = useMemo(() => {
    const set = new Set(recentPeriodMonths(6));
    state.payrolls.forEach((p) => set.add(p.periodMonth));
    state.earnings.forEach((e) => set.add(e.periodMonth));
    return Array.from(set).sort().reverse();
  }, [state.payrolls, state.earnings]);

  const rows = useMemo(() => {
    const all = buildMonthlyPayrollSummary({
      periodMonth,
      payrolls: state.payrolls,
      earnings: state.earnings,
      payments: state.payrollPayments,
    });
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter((r) => r.technicianName.toLowerCase().includes(q));
  }, [periodMonth, state.payrolls, state.earnings, state.payrollPayments, search]);

  const totalNet = rows.reduce((a, r) => a + r.netPayableRp, 0);
  const totalPaid = rows.reduce((a, r) => a + r.totalPaidRp, 0);
  const totalOutstanding = rows.reduce((a, r) => a + r.outstandingRp, 0);

  if (!isManager) {
    return (
      <EmptyStateCard
        icon={<Wallet className="h-6 w-6" />}
        title="Akses Khusus Manager"
        subtitle="Ringkasan payroll lintas teknisi hanya tersedia untuk Admin & Owner."
      />
    );
  }

  const columns: TableColumn<TechnicianMonthlyPayrollSummaryRow>[] = [
    {
      key: 'tech',
      header: 'Teknisi',
      render: (r) => <span className="font-bold">{r.technicianName}</span>,
    },
    {
      key: 'stages',
      header: 'Tahap',
      align: 'right',
      render: (r) => <span className="font-mono-num">{r.stageCount}</span>,
    },
    {
      key: 'net',
      header: 'Total Net',
      align: 'right',
      render: (r) => <span className="font-mono-num font-bold">{formatRupiah(r.netPayableRp)}</span>,
    },
    {
      key: 'paid',
      header: 'Dibayar',
      align: 'right',
      render: (r) => <span className="font-mono-num text-[var(--success)]">{formatRupiah(r.totalPaidRp)}</span>,
    },
    {
      key: 'out',
      header: 'Outstanding',
      align: 'right',
      render: (r) => <span className="font-mono-num font-bold text-[var(--warning)]">{formatRupiah(r.outstandingRp)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      render: (r) => {
        const b = getStatusToneAndLabel(r.status);
        return <StatusBadge label={b.label} tone={b.tone} />;
      },
    },
    {
      key: 'act',
      header: 'Detail',
      align: 'center',
      render: (r) => (
        <button
          type="button"
          onClick={() => setDetailRow(r)}
          className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
        >
          Inspeksi
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Ringkasan Payroll Teknisi"
        subtitle="Rekapitulasi total upah bersih, pencairan & sisa saldo per teknisi"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={WAGE_POLICY_METHOD_LABELS[state.settings.wagePolicyMethod ?? 'STAGE_BASED']} tone="gold" />
            <select
              value={periodMonth}
              onChange={(e) => setPeriodMonth(e.target.value)}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs font-semibold"
            >
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatPeriodMonthLabel(m)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setCurrentScreen('finance')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs font-bold hover:bg-[var(--surface-secondary)]"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Kelola &amp; Edit Payroll
            </button>
            {state.payrolls.some((p) => p.periodMonth === periodMonth) && (
              <button
                type="button"
                onClick={() => setResetPeriodOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--error)]/35 bg-[var(--error-bg)] px-3 py-2 text-xs font-bold text-[var(--error)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Periode
              </button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiMetricCard title="Total Net Payable" value={formatRupiah(totalNet)} accent="info" icon={<DollarSign className="h-4 w-4" />} />
        <KpiMetricCard title="Total Terbayar" value={formatRupiah(totalPaid)} accent="success" />
        <KpiMetricCard title="Total Outstanding" value={formatRupiah(totalOutstanding)} accent={totalOutstanding > 0 ? 'warning' : 'success'} />
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama teknisi..."
          className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] py-2 pl-9 pr-3 text-xs outline-none focus:border-[var(--primary)]"
        />
      </div>

      <ResponsiveDataView
        data={rows}
        columns={columns}
        emptyState={
          <EmptyStateCard
            icon={<DollarSign className="h-6 w-6" />}
            title="Belum Ada Data Payroll"
            subtitle={`Tidak ditemukan data upah atau payroll untuk ${formatPeriodMonthLabel(periodMonth)}.`}
          />
        }
        renderMobileCard={(r) => {
          const b = getStatusToneAndLabel(r.status);
          return (
            <ReShoesCard onClick={() => setDetailRow(r)} className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">{r.technicianName}</span>
                <StatusBadge label={b.label} tone={b.tone} />
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[var(--text-muted)]">{r.stageCount} tahap</span>
                <span className="font-mono-num font-bold">{formatRupiah(r.netPayableRp)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Dibayar: {formatRupiah(r.totalPaidRp)}</span>
                <span className="font-bold text-[var(--warning)]">Sisa: {formatRupiah(r.outstandingRp)}</span>
              </div>
            </ReShoesCard>
          );
        }}
      />

      <ModalDialog
        open={Boolean(detailRow)}
        onClose={() => setDetailRow(null)}
        title={`Detail Payroll • ${detailRow?.technicianName ?? ''}`}
        subtitle={detailRow ? formatPeriodMonthLabel(detailRow.periodMonth) : ''}
      >
        {detailRow && (
          <div className="space-y-4 text-xs">
            <div>
              <div className="mb-2 font-bold">Rincian Tahap Disetujui ({detailRow.earnings.length})</div>
              <div className="max-h-48 space-y-1.5 overflow-y-auto">
                {detailRow.earnings.map((e) => (
                  <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-secondary)] px-3 py-2">
                    <div>
                      <div>
                        <span className="font-mono-num font-bold">{e.shoeCode}</span> • {e.stageName}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {TECHNICIAN_LEVEL_LABELS[e.technicianLevel ?? 'JUNIOR']} • {WAGE_POLICY_METHOD_LABELS[e.wageMethod ?? 'STAGE_BASED']} • Snapshot {formatRupiah(e.wageRateSnapshotRp ?? e.amountRp)} • {e.approvalStatus ?? 'APPROVED'}
                      </div>
                    </div>
                    <span className="font-mono-num font-bold">{formatRupiah(e.amountRp)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-2 font-bold">Riwayat Pencairan ({detailRow.payments.length})</div>
              {detailRow.payments.length === 0 ? (
                <p className="text-[var(--text-muted)]">Belum ada pembayaran tercatat.</p>
              ) : (
                <div className="space-y-1.5">
                  {detailRow.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between rounded-xl border border-[var(--border-default)] px-3 py-2">
                      <div>
                        <div className="font-semibold">{p.method}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{formatDateTime(p.createdAt)}</div>
                      </div>
                      <span className="font-mono-num font-bold text-[var(--success)]">{formatRupiah(p.amountRp)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--divider-subtle)] pt-3">
              {(() => {
                const matchedPayroll = state.payrolls.find(
                  (p) => p.technicianId === detailRow.technicianId && p.periodMonth === detailRow.periodMonth
                );
                if (!matchedPayroll) return null;
                return (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      const res = await resetPayroll(matchedPayroll.id, 'RECALCULATE');
                      setBusy(false);
                      if (res.ok) setDetailRow(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--error)]/35 bg-[var(--error-bg)] px-3 py-1.5 text-xs font-bold text-[var(--error)] disabled:opacity-60"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset &amp; Hitung Ulang
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => {
                  setDetailRow(null);
                  setCurrentScreen('finance');
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-[var(--primary)] px-3.5 py-1.5 text-xs font-bold text-[var(--text-inverted)]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit di Keuangan
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        open={resetPeriodOpen}
        onClose={() => setResetPeriodOpen(false)}
        title={`Reset Payroll Periode ${formatPeriodMonthLabel(periodMonth)}`}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-3 text-xs">
          <p className="text-[var(--text-secondary)]">
            Hapus semua dokumen payroll &amp; catatan pencairan periode <strong>{formatPeriodMonthLabel(periodMonth)}</strong> lalu kembalikan status upah teknisi ke <strong>Belum Dibayar</strong>?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetPeriodOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const res = await resetPeriodPayroll(periodMonth);
                setBusy(false);
                if (res.ok) setResetPeriodOpen(false);
              }}
              className="rounded-xl bg-[var(--error)] px-4 py-2 font-bold text-white disabled:opacity-60"
            >
              {busy ? 'Mereset...' : 'Ya, Reset Periode'}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
