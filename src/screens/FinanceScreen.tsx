import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Camera,
  CheckCircle2,
  DollarSign,
  Edit3,
  FileSpreadsheet,
  Plus,
  Printer,
  RotateCcw,
  Wallet,
} from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  KpiMetricCard,
  ModalDialog,
  NumericInput,
  PaginationBar,
  PrintableDocumentModal,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
  getStatusToneAndLabel,
} from '../components/SharedComponents';
import { useReShoes } from '../store/ReShoesContext';
import {
  PAYROLL_STATUS_LABELS,
  Payroll,
  PayrollStatus,
  TECHNICIAN_LEVEL_LABELS,
  TechnicianEarning,
  WAGE_POLICY_METHOD_LABELS,
} from '../types/models';
import {
  compressImageFileToDataUrl,
  currentPeriodMonth,
  formatDateTime,
  formatPeriodMonthLabel,
  formatRupiah,
  recentPeriodMonths,
} from '../utils/formatters';

export const FinanceScreen: React.FC = () => {
  const {
    state,
    activeTechnician,
    isManager,
    isOwner,
    setCurrentScreen,
    generateMonthlyPayroll,
    advancePayrollStatus,
    addFinancialAdjustment,
    recordPayrollPayment,
    updatePayroll,
    updateTechnicianEarning,
    resetPayroll,
    resetPeriodPayroll,
    showToast,
  } = useReShoes();

  const [selectedMonth, setSelectedMonth] = useState(currentPeriodMonth());
  const [financeTab, setFinanceTab] = useState<'PAYROLL' | 'EARNINGS'>('PAYROLL');
  const [payrollPage, setPayrollPage] = useState(1);
  const [earningPage, setEarningPage] = useState(1);
  const [financePageSize, setFinancePageSize] = useState(6);
  const [adjModalPayroll, setAdjModalPayroll] = useState<Payroll | null>(null);
  const [adjAmount, setAdjAmount] = useState(0);
  const [adjReason, setAdjReason] = useState('');
  const [payModalPayroll, setPayModalPayroll] = useState<Payroll | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState('Transfer Bank');
  const [payRef, setPayRef] = useState('');
  const [payReceiptUrl, setPayReceiptUrl] = useState<string | null>(null);
  const [slipPayroll, setSlipPayroll] = useState<Payroll | null>(null);

  const [editPayrollModal, setEditPayrollModal] = useState<Payroll | null>(null);
  const [editGross, setEditGross] = useState(0);
  const [editAdj, setEditAdj] = useState(0);
  const [editStages, setEditStages] = useState(0);
  const [editPaid, setEditPaid] = useState(0);
  const [editStatus, setEditStatus] = useState<PayrollStatus>('DRAFT');
  const [editReason, setEditReason] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [resetPayrollModal, setResetPayrollModal] = useState<Payroll | null>(null);
  const [resetPeriodConfirmOpen, setResetPeriodConfirmOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const [editEarningModal, setEditEarningModal] = useState<TechnicianEarning | null>(null);
  const [editEarningAmount, setEditEarningAmount] = useState(0);
  const [editEarningReason, setEditEarningReason] = useState('');

  const monthOptions = useMemo(() => {
    const set = new Set(recentPeriodMonths(6));
    state.earnings.forEach((e) => set.add(e.periodMonth));
    state.payrolls.forEach((p) => set.add(p.periodMonth));
    return Array.from(set).sort().reverse();
  }, [state.earnings, state.payrolls]);

  const scopedEarnings = useMemo(() => {
    return state.earnings.filter((e) => {
      if (e.periodMonth !== selectedMonth) return false;
      if (!isManager && activeTechnician) return e.technicianId === activeTechnician.id;
      return true;
    });
  }, [state.earnings, selectedMonth, isManager, activeTechnician]);

  const scopedPayrolls = useMemo(() => {
    return state.payrolls.filter((p) => {
      if (p.periodMonth !== selectedMonth) return false;
      if (!isManager && activeTechnician) return p.technicianId === activeTechnician.id;
      return true;
    });
  }, [state.payrolls, selectedMonth, isManager, activeTechnician]);

  const totalGross = scopedEarnings.reduce((a, e) => a + e.amountRp, 0);
  const totalPaid = scopedPayrolls.reduce((a, p) => a + p.totalPaidRp, 0);
  const totalOutstanding = scopedPayrolls.length > 0
    ? scopedPayrolls.reduce((a, p) => a + p.outstandingRp, 0)
    : totalGross;

  const safePayrollPage = Math.min(Math.max(1, payrollPage), Math.max(1, Math.ceil(scopedPayrolls.length / financePageSize)));
  const pagedPayrolls = scopedPayrolls.slice((safePayrollPage - 1) * financePageSize, safePayrollPage * financePageSize);

  const safeEarningPage = Math.min(Math.max(1, earningPage), Math.max(1, Math.ceil(scopedEarnings.length / financePageSize)));
  const pagedEarnings = scopedEarnings.slice((safeEarningPage - 1) * financePageSize, safeEarningPage * financePageSize);

  return (
    <div className="space-y-3">
      <SectionHeader
        title={isManager ? 'Keuangan & Payroll Teknisi' : 'Upah & Slip Gaji Saya'}
        subtitle={`Periode ${formatPeriodMonthLabel(selectedMonth)} • Upah terbit otomatis saat QC disetujui (${WAGE_POLICY_METHOD_LABELS[state.settings.wagePolicyMethod ?? 'TECHNICIAN_BASED']})`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs font-semibold outline-none"
            >
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatPeriodMonthLabel(m)}
                </option>
              ))}
            </select>
            {isManager && (
              <>
                <button
                  type="button"
                  onClick={() => setCurrentScreen('payroll_summary')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs font-bold hover:bg-[var(--surface-secondary)]"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Ringkasan
                </button>
                {scopedPayrolls.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setResetPeriodConfirmOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--error)]/35 bg-[var(--error-bg)] px-3 py-2 text-xs font-bold text-[var(--error)] hover:opacity-90"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Periode
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => generateMonthlyPayroll(selectedMonth)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)]"
                >
                  <Plus className="h-4 w-4" />
                  Generate Payroll
                </button>
              </>
            )}
            {isOwner && (
              <button
                type="button"
                onClick={() => setCurrentScreen('owner_financial_center')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B339] px-3.5 py-2 text-xs font-bold text-[#101C28]"
              >
                <BarChart3 className="h-4 w-4" />
                Owner Financial
              </button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiMetricCard
          title="Total Upah Tahap"
          value={formatRupiah(totalGross)}
          subtitle={`${scopedEarnings.length} tahap disetujui QC`}
          accent="info"
          icon={<DollarSign className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Sudah Dibayarkan"
          value={formatRupiah(totalPaid)}
          subtitle="Total pencairan tercatat"
          accent="success"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Sisa Belum Dibayar"
          value={formatRupiah(totalOutstanding)}
          subtitle="Saldo menunggu pelunasan"
          accent={totalOutstanding > 0 ? 'warning' : 'success'}
          icon={<Wallet className="h-4 w-4" />}
        />
      </div>

      <CompactTabBar
        ariaLabel="Navigasi keuangan dan payroll"
        activeTab={financeTab}
        onChange={setFinanceTab}
        tabs={[
          { id: 'PAYROLL', label: 'Payroll Bulanan', icon: <Wallet className="h-3.5 w-3.5" />, count: scopedPayrolls.length },
          { id: 'EARNINGS', label: 'Rincian Upah Tahap', icon: <DollarSign className="h-3.5 w-3.5" />, count: scopedEarnings.length },
        ]}
      />

      {/* Payroll Batches */}
      {financeTab === 'PAYROLL' && (
      <div className="space-y-3">
        {scopedPayrolls.length === 0 ? (
          <EmptyStateCard
            icon={<Wallet className="h-6 w-6" />}
            title="Belum Ada Payroll Digenerate"
            subtitle={
              scopedEarnings.length > 0
                ? 'Klik Generate Payroll untuk merangkum upah periode ini menjadi dokumen payroll.'
                : 'Belum ada upah yang disetujui QC pada periode terpilih.'
            }
          />
        ) : (
          <div className="space-y-2.5">
            {pagedPayrolls.map((pay) => {
              const badge = getStatusToneAndLabel(pay.status);
              const netPayable = Math.max(0, pay.grossEarningsRp + pay.adjustmentTotalRp);
              return (
                <ReShoesCard key={pay.id} className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold">{pay.technicianName}</span>
                        <StatusBadge label={PAYROLL_STATUS_LABELS[pay.status]} tone={badge.tone} />
                      </div>
                      <div className="mt-1 text-xs text-[var(--text-secondary)]">
                        {pay.stageCount} tahap selesai • Periode {formatPeriodMonthLabel(pay.periodMonth)}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="font-mono-num text-sm font-extrabold">{formatRupiah(netPayable)}</div>
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        Dibayar: {formatRupiah(pay.totalPaidRp)} • Sisa: {formatRupiah(pay.outstandingRp)}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--surface-secondary)] p-2.5 text-xs">
                    <div>
                      <span className="text-[10px] text-[var(--text-muted)]">Gross Upah</span>
                      <div className="font-mono-num font-bold">{formatRupiah(pay.grossEarningsRp)}</div>
                    </div>
                    <div>
                      <span className="text-[10px] text-[var(--text-muted)]">Bonus / Potongan</span>
                      <div className="font-mono-num font-bold">{formatRupiah(pay.adjustmentTotalRp)}</div>
                    </div>
                    <div>
                      <span className="text-[10px] text-[var(--text-muted)]">Outstanding</span>
                      <div className="font-mono-num font-bold text-[var(--warning)]">
                        {formatRupiah(pay.outstandingRp)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider-subtle)] pt-3">
                    <button
                      type="button"
                      onClick={() => setSlipPayroll(pay)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Slip Payroll
                    </button>

                    {isManager && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditPayrollModal(pay);
                            setEditGross(pay.grossEarningsRp);
                            setEditAdj(pay.adjustmentTotalRp);
                            setEditStages(pay.stageCount);
                            setEditPaid(pay.totalPaidRp);
                            setEditStatus(pay.status);
                            setEditReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit Gaji
                        </button>
                        <button
                          type="button"
                          onClick={() => setResetPayrollModal(pay)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--error)]/30 bg-[var(--error-bg)] px-3 py-1.5 text-xs font-bold text-[var(--error)] hover:opacity-90"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reset
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdjModalPayroll(pay);
                            setAdjAmount(0);
                            setAdjReason('');
                          }}
                          className="rounded-xl border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                        >
                          + Bonus / Potongan
                        </button>
                        {pay.status === 'DRAFT' && (
                          <button
                            type="button"
                            onClick={() => advancePayrollStatus(pay.id, 'REVIEWED')}
                            className="rounded-xl border border-[var(--info)]/30 bg-[var(--info-bg)] px-3 py-1.5 text-xs font-bold text-[var(--info)]"
                          >
                            Tandai Ditinjau
                          </button>
                        )}
                        {(pay.status === 'DRAFT' || pay.status === 'REVIEWED') && isOwner && (
                          <button
                            type="button"
                            onClick={() => advancePayrollStatus(pay.id, 'APPROVED')}
                            className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)]"
                          >
                            Setujui Owner
                          </button>
                        )}
                        {pay.outstandingRp > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayModalPayroll(pay);
                              setPayAmount(pay.outstandingRp);
                              setPayMethod('Transfer Bank');
                              setPayRef('');
                              setPayReceiptUrl(null);
                            }}
                            className="rounded-xl bg-[#167942] px-3.5 py-1.5 text-xs font-bold text-white"
                          >
                            Catat Pembayaran
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </ReShoesCard>
              );
            })}
            <PaginationBar
              currentPage={safePayrollPage}
              totalItems={scopedPayrolls.length}
              pageSize={financePageSize}
              onPageChange={setPayrollPage}
              onPageSizeChange={(s) => {
                setFinancePageSize(s);
                setPayrollPage(1);
                setEarningPage(1);
              }}
              pageSizeOptions={[6, 10, 20]}
              itemLabel="payroll"
            />
          </div>
        )}
      </div>
      )}

      {/* Detailed Earnings Breakdown */}
      {financeTab === 'EARNINGS' && (
      <div className="space-y-3">
        {scopedEarnings.length === 0 ? (
          <EmptyStateCard
            icon={<DollarSign className="h-6 w-6" />}
            title="Belum Ada Catatan Upah"
            subtitle="Upah akan otomatis muncul setiap kali tahap pengerjaan disetujui Quality Control."
          />
        ) : (
          <div className="space-y-2.5">
          <div className="overflow-x-auto rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[11px] font-bold uppercase text-[var(--text-muted)]">
                  <th className="px-3.5 py-2.5">Sepatu</th>
                  <th className="px-3.5 py-2.5">Layanan & Tahap</th>
                  <th className="px-3.5 py-2.5">Teknisi & Level</th>
                  <th className="px-3.5 py-2.5">Metode & Snapshot</th>
                  <th className="px-3.5 py-2.5">Tanggal</th>
                  <th className="px-3.5 py-2.5 text-right">Nominal</th>
                  <th className="px-3.5 py-2.5 text-center">Approval / Bayar</th>
                  {isManager && <th className="px-3.5 py-2.5 text-center">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider-subtle)]">
                {pagedEarnings.map((e) => {
                  const badge = getStatusToneAndLabel(e.paidStatus);
                  return (
                    <tr key={e.id} className="hover:bg-[var(--surface-secondary)]/40">
                      <td className="font-mono-num px-4 py-3 font-bold">{e.shoeCode}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{e.stageName}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{e.serviceName}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{e.technicianName}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {TECHNICIAN_LEVEL_LABELS[e.technicianLevel ?? 'JUNIOR']}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-[11px] font-semibold">
                          {WAGE_POLICY_METHOD_LABELS[e.wageMethod ?? 'TECHNICIAN_BASED']}
                        </div>
                        <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                          Snapshot: {formatRupiah(e.wageRateSnapshotRp ?? e.amountRp)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[var(--text-muted)]">{formatDateTime(e.earnedAtMillis)}</td>
                      <td className="font-mono-num px-4 py-3 text-right font-bold">{formatRupiah(e.amountRp)}</td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <StatusBadge
                            label={e.approvalStatus ?? 'APPROVED'}
                            tone={e.approvalStatus === 'PENDING_APPROVAL' ? 'warning' : 'info'}
                          />
                          <StatusBadge label={badge.label} tone={badge.tone} />
                        </div>
                      </td>
                      {isManager && (
                        <td className="px-4 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setEditEarningModal(e);
                              setEditEarningAmount(e.amountRp);
                              setEditEarningReason('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
                          >
                            <Edit3 className="h-3 w-3" />
                            Edit
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationBar
            currentPage={safeEarningPage}
            totalItems={scopedEarnings.length}
            pageSize={financePageSize}
            onPageChange={setEarningPage}
            onPageSizeChange={(s) => {
              setFinancePageSize(s);
              setPayrollPage(1);
              setEarningPage(1);
            }}
            pageSizeOptions={[6, 10, 20]}
            itemLabel="upah tahap"
          />
          </div>
        )}
      </div>
      )}

      {/* Adjustment Modal */}
      <ModalDialog
        open={Boolean(adjModalPayroll)}
        onClose={() => setAdjModalPayroll(null)}
        title={`Penyesuaian Payroll • ${adjModalPayroll?.technicianName ?? ''}`}
        maxWidthClass="max-w-sm"
      >
        {adjModalPayroll && (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold">Nominal (Positif = Bonus, Negatif = Potongan)</label>
              <NumericInput
                allowNegative
                emptyFallback={0}
                value={adjAmount}
                onChange={setAdjAmount}
                placeholder="Contoh: 50000 atau -25000"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Alasan Penyesuaian</label>
              <input
                type="text"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Contoh: Bonus target lembur / potongan bahan"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const amt = adjAmount;
                if (!amt || !adjReason.trim()) {
                  showToast('Nominal dan alasan wajib diisi.', 'warning');
                  return;
                }
                addFinancialAdjustment(adjModalPayroll.id, amt, adjReason);
                setAdjModalPayroll(null);
              }}
              className="w-full rounded-xl bg-[var(--primary)] py-2.5 text-xs font-bold text-[var(--text-inverted)]"
            >
              Simpan Penyesuaian
            </button>
          </div>
        )}
      </ModalDialog>

      {/* Payment Modal */}
      <ModalDialog
        open={Boolean(payModalPayroll)}
        onClose={() => setPayModalPayroll(null)}
        title={`Bayar Payroll • ${payModalPayroll?.technicianName ?? ''}`}
        maxWidthClass="max-w-sm"
      >
        {payModalPayroll && (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold">Nominal Dibayar (Rp)</label>
              <NumericInput
                min={0}
                emptyFallback={0}
                value={payAmount}
                onChange={setPayAmount}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Metode Pembayaran</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
              >
                <option value="Transfer Bank">Transfer Bank</option>
                <option value="Tunai">Tunai</option>
                <option value="E-Wallet / QRIS">E-Wallet / QRIS</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Catatan Referensi</label>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="No. referensi transfer..."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-default)] px-3 py-2 text-xs font-semibold">
                <Camera className="h-3.5 w-3.5" />
                <span>{payReceiptUrl ? 'Bukti Transfer Terlampir ✓' : 'Unggah Bukti Transfer (Opsional)'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const { dataUrl } = await compressImageFileToDataUrl(file);
                    setPayReceiptUrl(dataUrl);
                  }}
                />
              </label>
            </div>
            <button
              type="button"
              onClick={() => {
                const amt = payAmount;
                if (!amt || amt <= 0) {
                  showToast('Nominal pembayaran harus lebih dari Rp0.', 'warning');
                  return;
                }
                recordPayrollPayment({
                  payrollId: payModalPayroll.id,
                  amountRp: amt,
                  method: payMethod,
                  referenceNote: payRef,
                  receiptImageDataUrl: payReceiptUrl,
                });
                setPayModalPayroll(null);
              }}
              className="w-full rounded-xl bg-[#167942] py-2.5 text-xs font-bold text-white"
            >
              Konfirmasi Pembayaran
            </button>
          </div>
        )}
      </ModalDialog>

      {/* Edit Payroll Modal */}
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
              setSavingEdit(true);
              const res = await updatePayroll(editPayrollModal.id, {
                grossEarningsRp: editGross,
                adjustmentTotalRp: editAdj,
                stageCount: editStages,
                totalPaidRp: editPaid,
                status: editStatus,
                reason: editReason.trim() || undefined,
              });
              setSavingEdit(false);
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
                placeholder="Misal: Koreksi nominal upah bulanan"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5 text-[11px]">
              <div className="flex justify-between">
                <span>Total Net Payroll</span>
                <span className="font-mono-num font-bold">
                  {formatRupiah(Math.max(0, editGross + editAdj))}
                </span>
              </div>
              <div className="mt-1 flex justify-between">
                <span>Sisa Outstanding</span>
                <span className="font-mono-num font-bold text-[var(--warning)]">
                  {formatRupiah(Math.max(0, Math.max(0, editGross + editAdj) - editPaid))}
                </span>
              </div>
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
                disabled={savingEdit}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-60"
              >
                {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Reset Single Payroll Modal */}
      <ModalDialog
        open={Boolean(resetPayrollModal)}
        onClose={() => setResetPayrollModal(null)}
        title={`Reset Payroll • ${resetPayrollModal?.technicianName ?? ''}`}
        maxWidthClass="max-w-sm"
      >
        {resetPayrollModal && (
          <div className="space-y-3 text-xs">
            <p className="text-[var(--text-secondary)]">
              Pilih mode reset payroll untuk <strong>{resetPayrollModal.technicianName}</strong> ({formatPeriodMonthLabel(resetPayrollModal.periodMonth)}). Riwayat pembayaran &amp; penyesuaian pada dokumen ini akan dibersihkan dan status upah dikembalikan ke <strong>Belum Dibayar</strong>.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                disabled={resetting}
                onClick={async () => {
                  setResetting(true);
                  const res = await resetPayroll(resetPayrollModal.id, 'RECALCULATE');
                  setResetting(false);
                  if (res.ok) setResetPayrollModal(null);
                }}
                className="w-full rounded-xl bg-[var(--primary)] px-4 py-2.5 text-left font-bold text-[var(--text-inverted)] disabled:opacity-60"
              >
                <div>Reset &amp; Hitung Ulang dari Upah QC</div>
                <div className="mt-0.5 text-[10px] font-normal opacity-85">
                  Status kembali ke Draft, pembayaran &amp; bonus jadi Rp0, gross dihitung ulang dari tahapan QC.
                </div>
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={async () => {
                  setResetting(true);
                  const res = await resetPayroll(resetPayrollModal.id, 'DELETE');
                  setResetting(false);
                  if (res.ok) setResetPayrollModal(null);
                }}
                className="w-full rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-4 py-2.5 text-left font-bold text-[var(--error)] disabled:opacity-60"
              >
                <div>Reset &amp; Hapus Dokumen Payroll</div>
                <div className="mt-0.5 text-[10px] font-normal opacity-85">
                  Hapus dokumen payroll ini agar bisa di-Generate ulang dari awal.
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

      {/* Reset Period Payroll Modal */}
      <ModalDialog
        open={resetPeriodConfirmOpen}
        onClose={() => setResetPeriodConfirmOpen(false)}
        title={`Reset Seluruh Payroll • ${formatPeriodMonthLabel(selectedMonth)}`}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-3 text-xs">
          <p className="text-[var(--text-secondary)]">
            Semua dokumen payroll, pembayaran, dan bonus/potongan pada periode{' '}
            <strong>{formatPeriodMonthLabel(selectedMonth)}</strong> akan direset ke awal. Catatan upah tahapan QC tetap tersimpan dengan status <strong>Belum Dibayar</strong> sehingga Anda dapat mengedit upah lalu klik Generate Payroll lagi.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetPeriodConfirmOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={async () => {
                setResetting(true);
                const res = await resetPeriodPayroll(selectedMonth);
                setResetting(false);
                if (res.ok) setResetPeriodConfirmOpen(false);
              }}
              className="rounded-xl bg-[var(--error)] px-4 py-2 font-bold text-white disabled:opacity-60"
            >
              {resetting ? 'Mereset...' : 'Ya, Reset Periode'}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Edit Single Technician Earning Modal */}
      <ModalDialog
        open={Boolean(editEarningModal)}
        onClose={() => setEditEarningModal(null)}
        title={`Edit Upah Tahap • ${editEarningModal?.shoeCode ?? ''}`}
        subtitle={editEarningModal ? `${editEarningModal.technicianName} — ${editEarningModal.stageName}` : ''}
        maxWidthClass="max-w-sm"
      >
        {editEarningModal && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingEdit(true);
              const res = await updateTechnicianEarning(
                editEarningModal.id,
                editEarningAmount,
                editEarningReason.trim() || undefined
              );
              setSavingEdit(false);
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
                placeholder="Misal: Penyesuaian standar Rp20.000"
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
                disabled={savingEdit}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-60"
              >
                {savingEdit ? 'Menyimpan...' : 'Simpan Nominal'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Printable Payroll Slip */}
      <PrintableDocumentModal
        open={Boolean(slipPayroll)}
        onClose={() => setSlipPayroll(null)}
        title={`Slip Payroll • ${slipPayroll?.technicianName ?? ''}`}
        printerSettings={state.printerSettings}
        thermalText={
          slipPayroll
            ? [
                (state.settings.shopName || 'RESHOES BANJARBARU').toUpperCase(),
                'SLIP GAJI TEKNISI',
                '--------------------------------',
                `Periode : ${formatPeriodMonthLabel(slipPayroll.periodMonth)}`,
                `Teknisi : ${slipPayroll.technicianName}`,
                `Tahap QC: ${slipPayroll.stageCount} tahap`,
                `Status  : ${PAYROLL_STATUS_LABELS[slipPayroll.status as PayrollStatus]}`,
                '--------------------------------',
                `Gross   : ${formatRupiah(slipPayroll.grossEarningsRp)}`,
                `Adjust  : ${formatRupiah(slipPayroll.adjustmentTotalRp)}`,
                `TOTAL   : ${formatRupiah(Math.max(0, slipPayroll.grossEarningsRp + slipPayroll.adjustmentTotalRp))}`,
                `Dibayar : ${formatRupiah(slipPayroll.totalPaidRp)}`,
                `Sisa    : ${formatRupiah(slipPayroll.outstandingRp)}`,
                '--------------------------------',
                'Terima kasih atas kerja kerasnya.',
              ].join('\n')
            : undefined
        }
      >
        {slipPayroll && (
          <div className="space-y-4 text-xs text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-300 pb-4">
              <div>
                <h2 className="text-lg font-extrabold">{state.settings.shopName}</h2>
                <p className="text-slate-500">SLIP GAJI &amp; UPAH PRODUKSI TEKNISI</p>
              </div>
              <div className="text-right">
                <div className="font-bold">{formatPeriodMonthLabel(slipPayroll.periodMonth)}</div>
                <div className="text-slate-500">Status: {PAYROLL_STATUS_LABELS[slipPayroll.status as PayrollStatus]}</div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4">
              <div>
                <div className="text-slate-500">Nama Teknisi</div>
                <div className="text-sm font-bold">{slipPayroll.technicianName}</div>
              </div>
              <div>
                <div className="text-slate-500">Total Tahap Disetujui QC</div>
                <div className="font-mono text-sm font-bold">{slipPayroll.stageCount} tahap</div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-slate-300 text-left text-[11px] uppercase text-slate-500">
                    <th className="py-2">Komponen</th>
                    <th className="py-2 text-right">Jumlah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-2">Total Upah Tahap Produksi</td>
                    <td className="font-mono py-2 text-right font-semibold">{formatRupiah(slipPayroll.grossEarningsRp)}</td>
                  </tr>
                  <tr>
                    <td className="py-2">Penyesuaian (Bonus / Potongan)</td>
                    <td className="font-mono py-2 text-right font-semibold">{formatRupiah(slipPayroll.adjustmentTotalRp)}</td>
                  </tr>
                  <tr className="font-bold">
                    <td className="py-2">Total Net Payroll</td>
                    <td className="font-mono py-2 text-right">
                      {formatRupiah(Math.max(0, slipPayroll.grossEarningsRp + slipPayroll.adjustmentTotalRp))}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2">Sudah Dibayarkan</td>
                    <td className="font-mono py-2 text-right text-emerald-700">{formatRupiah(slipPayroll.totalPaidRp)}</td>
                  </tr>
                  <tr className="font-extrabold">
                    <td className="py-2">Sisa Saldo (Outstanding)</td>
                    <td className="font-mono py-2 text-right text-amber-700">{formatRupiah(slipPayroll.outstandingRp)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </PrintableDocumentModal>
    </div>
  );
};
