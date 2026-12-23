import React, { useMemo, useState } from 'react';
import { DollarSign, Edit3, RotateCcw, Search, Wallet } from 'lucide-react';
import {
  EmptyStateCard,
  KpiMetricCard,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ReShoesCard,
  ResponsiveDataView,
  SectionHeader,
  StatusBadge,
  TableColumn,
  getStatusToneAndLabel,
} from '../components/SharedComponents';
import { buildMonthlyPayrollSummary, TechnicianMonthlyPayrollSummaryRow } from '../domain/financialEngine';
import { useReShoes } from '../store/ReShoesContext';
import {
  PAYROLL_STATUS_LABELS,
  Payroll,
  PayrollStatus,
  TECHNICIAN_LEVEL_LABELS,
  TechnicianEarning,
  WAGE_POLICY_METHOD_LABELS,
} from '../types/models';
import { currentPeriodMonth, formatDateTime, formatPeriodMonthLabel, formatRupiah, recentPeriodMonths } from '../utils/formatters';

export const PayrollSummaryScreen: React.FC = () => {
  const {
    state,
    isManager,
    setCurrentScreen,
    generateMonthlyPayroll,
    updatePayroll,
    updateTechnicianEarning,
    resetPayroll,
    resetPeriodPayroll,
  } = useReShoes();
  const [periodMonth, setPeriodMonth] = useState(currentPeriodMonth());
  const [search, setSearch] = useState('');
  const [detailRow, setDetailRow] = useState<TechnicianMonthlyPayrollSummaryRow | null>(null);
  const [detailEarningPage, setDetailEarningPage] = useState(1);
  const [resetPeriodOpen, setResetPeriodOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Direct Edit Payroll modal state
  const [editPayrollModal, setEditPayrollModal] = useState<Payroll | null>(null);
  const [editGross, setEditGross] = useState(0);
  const [editAdj, setEditAdj] = useState(0);
  const [editStages, setEditStages] = useState(0);
  const [editPaid, setEditPaid] = useState(0);
  const [editStatus, setEditStatus] = useState<PayrollStatus>('DRAFT');
  const [editReason, setEditReason] = useState('');

  // Direct Edit Individual Earning modal state
  const [editEarningModal, setEditEarningModal] = useState<TechnicianEarning | null>(null);
  const [editEarningAmount, setEditEarningAmount] = useState(0);
  const [editEarningReason, setEditEarningReason] = useState('');

  // Single Payroll Reset mode modal
  const [resetPayrollModal, setResetPayrollModal] = useState<Payroll | null>(null);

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

  const activeDetailRow = useMemo(() => {
    if (!detailRow) return null;
    return rows.find((r) => r.technicianId === detailRow.technicianId) ?? detailRow;
  }, [detailRow, rows]);

  const shoesById = useMemo(
    () => new Map(state.shoes.map((s) => [s.id, s])),
    [state.shoes]
  );

  const assignmentsById = useMemo(
    () => new Map(state.assignments.map((a) => [a.id, a])),
    [state.assignments]
  );

  const resolveEarningDetails = (e: TechnicianEarning) => {
    const assignment = assignmentsById.get(e.assignmentId);
    const shoe = shoesById.get(e.shoeId);
    const rawStage = (e.stageName || assignment?.stageName || '').trim();
    const rawService = (e.serviceName || assignment?.serviceName || shoe?.serviceName || '').trim();

    let stageLabel = rawStage || '-';
    let serviceLabel = rawService;

    if (rawService) {
      const suffix = `(${rawService})`;
      if (rawStage.endsWith(suffix)) {
        stageLabel = rawStage.slice(0, -suffix.length).trim() || rawStage;
      }
    } else {
      const parenMatch = rawStage.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
      if (parenMatch) {
        stageLabel = parenMatch[1].trim();
        serviceLabel = parenMatch[2].trim();
      }
    }

    const shoeLabel = [shoe?.brand, shoe?.model].filter(Boolean).join(' ').trim();

    return {
      stageLabel,
      serviceLabel: serviceLabel || '-',
      shoeLabel,
    };
  };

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

  const findPayrollForRow = (r: TechnicianMonthlyPayrollSummaryRow): Payroll | undefined =>
    state.payrolls.find((p) => p.technicianId === r.technicianId && p.periodMonth === r.periodMonth);

  const openEditPayrollForRow = (r: TechnicianMonthlyPayrollSummaryRow) => {
    const matched = findPayrollForRow(r);
    if (!matched) {
      setDetailEarningPage(1);
      setDetailRow(r);
      return;
    }
    setEditPayrollModal(matched);
    setEditGross(matched.grossEarningsRp);
    setEditAdj(matched.adjustmentTotalRp);
    setEditStages(matched.stageCount);
    setEditPaid(matched.totalPaidRp);
    setEditStatus(matched.status);
    setEditReason('');
  };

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
      header: 'Aksi',
      align: 'center',
      render: (r) => {
        const matched = findPayrollForRow(r);
        return (
          <div className="flex items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setDetailEarningPage(1);
                setDetailRow(r);
              }}
              className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
            >
              Rincian
            </button>
            {matched && (
              <>
                <button
                  type="button"
                  onClick={() => openEditPayrollForRow(r)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                >
                  <Edit3 className="h-3 w-3" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setResetPayrollModal(matched)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--error)]/30 bg-[var(--error-bg)] px-2.5 py-1 text-xs font-bold text-[var(--error)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Ringkasan Payroll Teknisi"
        subtitle="Edit langsung gaji/upah, reset payroll per teknisi atau periode, & rekap pencairan"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={WAGE_POLICY_METHOD_LABELS[state.settings.wagePolicyMethod ?? 'TECHNICIAN_BASED']}
              tone="gold"
            />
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
              onClick={() => void generateMonthlyPayroll(periodMonth)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-2 text-xs font-bold text-[var(--text-inverted)]"
            >
              Generate Payroll
            </button>
            <button
              type="button"
              onClick={() => setCurrentScreen('finance')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs font-bold hover:bg-[var(--surface-secondary)]"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Halaman Pembayaran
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
          const matched = findPayrollForRow(r);
          return (
            <ReShoesCard className="space-y-2.5">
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
              <div className="flex flex-wrap gap-1.5 border-t border-[var(--divider-subtle)] pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setDetailEarningPage(1);
                    setDetailRow(r);
                  }}
                  className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold"
                >
                  Rincian &amp; Edit Upah
                </button>
                {matched && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditPayrollForRow(r)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit Gaji
                    </button>
                    <button
                      type="button"
                      onClick={() => setResetPayrollModal(matched)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--error)]/30 bg-[var(--error-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--error)]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                  </>
                )}
              </div>
            </ReShoesCard>
          );
        }}
      />

      {/* Detail + Direct Edit Earning Modal */}
      <ModalDialog
        open={Boolean(activeDetailRow)}
        onClose={() => setDetailRow(null)}
        title={`Detail Payroll • ${activeDetailRow?.technicianName ?? ''}`}
        subtitle={activeDetailRow ? formatPeriodMonthLabel(activeDetailRow.periodMonth) : ''}
      >
        {activeDetailRow && (() => {
          const earningPageSize = 4;
          const earningTotalPages = Math.max(1, Math.ceil(activeDetailRow.earnings.length / earningPageSize));
          const safeEarningPage = Math.min(Math.max(1, detailEarningPage), earningTotalPages);
          const pagedEarnings = activeDetailRow.earnings.slice(
            (safeEarningPage - 1) * earningPageSize,
            safeEarningPage * earningPageSize
          );
          return (
          <div className="space-y-3 text-xs">
            <div>
              <div className="mb-2 font-bold">Rincian Tahap Disetujui ({activeDetailRow.earnings.length})</div>
              <div className="space-y-2">
                {pagedEarnings.map((e) => {
                  const { stageLabel, serviceLabel, shoeLabel } = resolveEarningDetails(e);
                  return (
                    <div
                      key={e.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-secondary)] px-3 py-2"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                          <span className="font-mono-num font-bold text-[var(--text-primary)]">{e.shoeCode}</span>
                          {shoeLabel && (
                            <span className="text-[11px] font-medium text-[var(--text-secondary)]">• {shoeLabel}</span>
                          )}
                        </div>
                        <div className="text-[11px] leading-snug text-[var(--text-secondary)]">
                          <span className="font-semibold text-[var(--text-muted)]">Tahap:</span>{' '}
                          <span className="font-semibold text-[var(--text-primary)]">{stageLabel}</span>
                          <span className="mx-1.5 text-[var(--text-muted)]">•</span>
                          <span className="font-semibold text-[var(--text-muted)]">Layanan:</span>{' '}
                          <span className="font-semibold text-[var(--text-primary)]">{serviceLabel}</span>
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {TECHNICIAN_LEVEL_LABELS[e.technicianLevel ?? 'JUNIOR']} • {WAGE_POLICY_METHOD_LABELS[e.wageMethod ?? 'TECHNICIAN_BASED']} • Snapshot {formatRupiah(e.wageRateSnapshotRp ?? e.amountRp)} • {e.approvalStatus ?? 'APPROVED'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold">{formatRupiah(e.amountRp)}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditEarningModal(e);
                            setEditEarningAmount(e.amountRp);
                            setEditEarningReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1 text-[10px] font-bold hover:border-[var(--primary)]"
                        >
                          <Edit3 className="h-3 w-3" />
                          Edit
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <PaginationBar
                className="mt-2"
                currentPage={safeEarningPage}
                totalItems={activeDetailRow.earnings.length}
                pageSize={earningPageSize}
                onPageChange={setDetailEarningPage}
                itemLabel="tahap"
              />
            </div>
            <div>
              <div className="mb-2 font-bold">Riwayat Pencairan ({activeDetailRow.payments.length})</div>
              {activeDetailRow.payments.length === 0 ? (
                <p className="text-[var(--text-muted)]">Belum ada pembayaran tercatat.</p>
              ) : (
                <div className="space-y-1.5">
                  {activeDetailRow.payments.map((p) => (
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
                const matchedPayroll = findPayrollForRow(activeDetailRow);
                if (!matchedPayroll) return null;
                return (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setDetailRow(null);
                        openEditPayrollForRow(activeDetailRow);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-bold"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit Payroll
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setDetailRow(null);
                        setResetPayrollModal(matchedPayroll);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--error)]/35 bg-[var(--error-bg)] px-3 py-1.5 text-xs font-bold text-[var(--error)] disabled:opacity-60"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset Payroll
                    </button>
                  </>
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
                Kelola Pembayaran
              </button>
            </div>
          </div>
          );
        })()}
      </ModalDialog>

      {/* Direct Edit Payroll Modal */}
      <ModalDialog
        open={Boolean(editPayrollModal)}
        onClose={() => setEditPayrollModal(null)}
        title={`Edit Payroll • ${editPayrollModal?.technicianName ?? ''}`}
        subtitle={editPayrollModal ? `Periode ${formatPeriodMonthLabel(editPayrollModal.periodMonth)}` : ''}
        maxWidthClass="max-w-md"
      >
        {editPayrollModal && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              const res = await updatePayroll(editPayrollModal.id, {
                grossEarningsRp: editGross,
                adjustmentTotalRp: editAdj,
                stageCount: editStages,
                totalPaidRp: editPaid,
                status: editStatus,
                reason: editReason.trim() || undefined,
              });
              setBusy(false);
              if (res.ok) setEditPayrollModal(null);
            }}
            className="space-y-3 text-xs"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold">Gross Upah (Rp)</label>
                <NumericInput
                  min={0}
                  value={editGross}
                  onChange={setEditGross}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Bonus / Potongan (Rp)</label>
                <NumericInput
                  allowNegative
                  value={editAdj}
                  onChange={setEditAdj}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold">Jumlah Tahap</label>
                <NumericInput
                  min={0}
                  value={editStages}
                  onChange={setEditStages}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Total Sudah Dibayar (Rp)</label>
                <NumericInput
                  min={0}
                  value={editPaid}
                  onChange={setEditPaid}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-bold">Status Payroll</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as PayrollStatus)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              >
                {(Object.keys(PAYROLL_STATUS_LABELS) as PayrollStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {PAYROLL_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-bold">Catatan Edit (Opsional)</label>
              <input
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Misal: Penyesuaian gaji bulanan"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditPayrollModal(null)}
                className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-60"
              >
                {busy ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Edit Single Technician Earning Modal */}
      <ModalDialog
        open={Boolean(editEarningModal)}
        onClose={() => setEditEarningModal(null)}
        title={`Edit Upah Tahap • ${editEarningModal?.shoeCode ?? ''}`}
        subtitle={
          editEarningModal
            ? (() => {
                const { stageLabel, serviceLabel } = resolveEarningDetails(editEarningModal);
                return `${editEarningModal.technicianName} — Tahap: ${stageLabel} • Layanan: ${serviceLabel}`;
              })()
            : ''
        }
        maxWidthClass="max-w-sm"
      >
        {editEarningModal && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              const res = await updateTechnicianEarning(
                editEarningModal.id,
                editEarningAmount,
                editEarningReason.trim() || undefined
              );
              setBusy(false);
              if (res.ok) setEditEarningModal(null);
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="mb-1 block font-bold">Nominal Upah Tahap (Rp)</label>
              <NumericInput
                min={0}
                value={editEarningAmount}
                onChange={setEditEarningAmount}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold">Alasan Perubahan (Opsional)</label>
              <input
                type="text"
                value={editEarningReason}
                onChange={(e) => setEditEarningReason(e.target.value)}
                placeholder="Misal: Koreksi nominal Rp20.000"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditEarningModal(null)}
                className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-60"
              >
                {busy ? 'Menyimpan...' : 'Simpan Nominal'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Single Payroll Reset Modal */}
      <ModalDialog
        open={Boolean(resetPayrollModal)}
        onClose={() => setResetPayrollModal(null)}
        title={`Reset Payroll • ${resetPayrollModal?.technicianName ?? ''}`}
        maxWidthClass="max-w-sm"
      >
        {resetPayrollModal && (
          <div className="space-y-3 text-xs">
            <p className="text-[var(--text-secondary)]">
              Pilih mode reset payroll untuk <strong>{resetPayrollModal.technicianName}</strong> ({formatPeriodMonthLabel(resetPayrollModal.periodMonth)}).
            </p>
            <div className="space-y-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const res = await resetPayroll(resetPayrollModal.id, 'RECALCULATE');
                  setBusy(false);
                  if (res.ok) setResetPayrollModal(null);
                }}
                className="w-full rounded-xl bg-[var(--primary)] px-4 py-2.5 text-left font-bold text-[var(--text-inverted)] disabled:opacity-60"
              >
                <div>Reset &amp; Hitung Ulang dari Upah QC</div>
                <div className="mt-0.5 text-[10px] font-normal opacity-85">
                  Pembayaran &amp; bonus kembali Rp0, status jadi Draft.
                </div>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const res = await resetPayroll(resetPayrollModal.id, 'DELETE');
                  setBusy(false);
                  if (res.ok) setResetPayrollModal(null);
                }}
                className="w-full rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-4 py-2.5 text-left font-bold text-[var(--error)] disabled:opacity-60"
              >
                <div>Reset &amp; Hapus Dokumen Payroll</div>
                <div className="mt-0.5 text-[10px] font-normal opacity-85">
                  Hapus dokumen payroll ini agar bisa di-Generate ulang.
                </div>
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setResetPayrollModal(null)}
                className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
              >
                Batal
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
