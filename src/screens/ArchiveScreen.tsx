import React, { useMemo, useState } from 'react';
import { AlertTriangle, Archive, CheckCircle2, Trash2 } from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  KpiMetricCard,
  ModalDialog,
  PaginationBar,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
  getStatusToneAndLabel,
} from '../components/SharedComponents';
import { buildBatchResetPlan, groupOrdersByMonth } from '../domain/financialEngine';
import { useReShoes } from '../store/ReShoesContext';
import { currentPeriodMonth, formatDateTime, formatRupiah } from '../utils/formatters';

export const ArchiveScreen: React.FC = () => {
  const {
    state,
    isManager,
    isOwner,
    computeDryRunSummary,
    generateArchiveBatch,
    verifyArchiveBatch,
    approveArchiveBatch,
    executeArchiveReset,
    executeMonthlyBatchReset,
    showToast,
  } = useReShoes();

  const [archiveTab, setArchiveTab] = useState<'BATCH' | 'MONTHLY'>('BATCH');
  const [batchPage, setBatchPage] = useState(1);
  const [monthPage, setMonthPage] = useState(1);
  const [startMonth, setStartMonth] = useState(currentPeriodMonth());
  const [endMonth, setEndMonth] = useState(currentPeriodMonth());
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [includeActiveAndUnpaid, setIncludeActiveAndUnpaid] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmPhraseInput, setConfirmPhraseInput] = useState('');

  const dryRun = useMemo(() => computeDryRunSummary(), [computeDryRunSummary]);
  const monthlyBuckets = useMemo(
    () => groupOrdersByMonth(state.orders, state.shoes, state.assignments),
    [state.orders, state.shoes, state.assignments]
  );

  const batchPlan = useMemo(
    () =>
      buildBatchResetPlan({
        selectedMonths,
        orders: state.orders,
        shoes: state.shoes,
        assignments: state.assignments,
        photos: state.workPhotos,
        includeActiveAndUnpaid,
      }),
    [selectedMonths, state.orders, state.shoes, state.assignments, state.workPhotos, includeActiveAndUnpaid]
  );

  if (!isManager) {
    return (
      <EmptyStateCard
        icon={<Archive className="h-6 w-6" />}
        title="Akses Khusus Manager"
        subtitle="Pengarsipan dua bulanan & reset order hanya dapat diakses Admin / Owner."
      />
    );
  }

  const toggleMonth = (pm: string) => {
    setSelectedMonths((prev) => (prev.includes(pm) ? prev.filter((m) => m !== pm) : [...prev, pm]));
  };

  const pageSize = 6;
  const safeBatchPage = Math.min(Math.max(1, batchPage), Math.max(1, Math.ceil(state.archiveBatches.length / pageSize)));
  const pagedBatches = state.archiveBatches.slice((safeBatchPage - 1) * pageSize, safeBatchPage * pageSize);

  const safeMonthPage = Math.min(Math.max(1, monthPage), Math.max(1, Math.ceil(monthlyBuckets.length / pageSize)));
  const pagedMonths = monthlyBuckets.slice((safeMonthPage - 1) * pageSize, safeMonthPage * pageSize);

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Arsip Dua Bulanan & Reset Order"
        subtitle="Arsipkan order selesai dengan hash integritas. Data keuangan akrual Owner tetap tersimpan utuh."
      />

      {/* Dry-run summary */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KpiMetricCard title="Order Siap Arsip" value={String(dryRun.eligibleOrders)} accent="info" />
        <KpiMetricCard title="Pasang Sepatu" value={String(dryRun.eligibleShoes)} accent="info" />
        <KpiMetricCard
          title="Blokir QC / Rework"
          value={String(dryRun.blockedPendingQc + dryRun.blockedRework)}
          accent={dryRun.blockedPendingQc + dryRun.blockedRework > 0 ? 'error' : 'success'}
        />
        <KpiMetricCard
          title="Payroll Belum Lunas"
          value={String(dryRun.blockedUnpaidPayrolls)}
          accent={dryRun.blockedUnpaidPayrolls > 0 ? 'warning' : 'success'}
        />
      </div>

      <CompactTabBar
        ariaLabel="Tab arsip dan reset"
        activeTab={archiveTab}
        onChange={setArchiveTab}
        tabs={[
          { id: 'BATCH', label: 'Arsip Dua Bulanan', icon: <Archive className="h-3.5 w-3.5" />, count: state.archiveBatches.length },
          { id: 'MONTHLY', label: 'Reset Selektif Per Bulan', icon: <Trash2 className="h-3.5 w-3.5" />, count: monthlyBuckets.length },
        ]}
      />

      {/* Bi-Monthly Archive Generator */}
      {archiveTab === 'BATCH' && (
      <ReShoesCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold">Buat Batch Arsip Periode</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Tahapan wajib: Buat Arsip → Verifikasi Hash → Persetujuan Owner → Eksekusi Reset Operasional
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="month"
              value={startMonth}
              onChange={(e) => setStartMonth(e.target.value)}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5"
            />
            <span>s/d</span>
            <input
              type="month"
              value={endMonth}
              onChange={(e) => setEndMonth(e.target.value)}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5"
            />
            <button
              type="button"
              onClick={() => generateArchiveBatch(startMonth, endMonth)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
            >
              <Archive className="h-4 w-4" />
              Buat Arsip
            </button>
          </div>
        </div>

        {state.archiveBatches.length > 0 && (
          <div className="space-y-2.5 pt-2">
            {pagedBatches.map((b) => {
              const badge = getStatusToneAndLabel(b.status);
              return (
                <div
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 text-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold">{b.periodLabel}</span>
                      <StatusBadge label={badge.label} tone={badge.tone} />
                    </div>
                    <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      {b.orderCount} order • {b.shoeCount} sepatu • Hash:{' '}
                      <span className="font-mono-num font-bold">{b.integrityHash}</span>
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">{formatDateTime(b.createdAt)}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {b.status === 'GENERATED' && (
                      <button
                        type="button"
                        onClick={() => verifyArchiveBatch(b.id)}
                        className="rounded-xl border border-[var(--info)]/30 bg-[var(--info-bg)] px-3 py-1.5 font-bold text-[var(--info)]"
                      >
                        Verifikasi Hash
                      </button>
                    )}
                    {b.status === 'VERIFIED' && isOwner && (
                      <button
                        type="button"
                        onClick={() => approveArchiveBatch(b.id)}
                        className="rounded-xl bg-[#E5B339] px-3 py-1.5 font-bold text-[#101C28]"
                      >
                        Setujui Owner
                      </button>
                    )}
                    {b.status === 'APPROVED' && isOwner && (
                      <button
                        type="button"
                        onClick={() => executeArchiveReset(b.id)}
                        className="rounded-xl bg-[#167942] px-3 py-1.5 font-bold text-white"
                      >
                        Eksekusi Arsip & Reset
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            <PaginationBar
              currentPage={safeBatchPage}
              totalItems={state.archiveBatches.length}
              pageSize={pageSize}
              onPageChange={setBatchPage}
              itemLabel="batch arsip"
            />
          </div>
        )}
      </ReShoesCard>
      )}

      {/* Monthly Order Batch Reset Section */}
      {archiveTab === 'MONTHLY' && (
      <ReShoesCard className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold">Reset Batch Order Per Bulan (Pembersihan Selektif)</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Pilih bulan tertentu untuk membersihkan data order lama dengan proteksi frasa konfirmasi.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold">
            <input
              type="checkbox"
              checked={includeActiveAndUnpaid}
              onChange={(e) => setIncludeActiveAndUnpaid(e.target.checked)}
            />
            Izinkan reset order aktif / belum lunas
          </label>
        </div>

        {monthlyBuckets.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">Belum ada data order yang dikelompokkan per bulan.</p>
        ) : (
          <div className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {pagedMonths.map((mb) => {
              const checked = selectedMonths.includes(mb.periodMonth);
              return (
                <div
                  key={mb.periodMonth}
                  onClick={() => toggleMonth(mb.periodMonth)}
                  className={`cursor-pointer rounded-xl border p-3 text-xs transition-colors ${
                    checked
                      ? 'border-[var(--primary)] bg-[var(--primary-tint)]/30'
                      : 'border-[var(--border-default)] bg-[var(--surface-secondary)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold">{mb.monthLabel}</span>
                    <input type="checkbox" checked={checked} readOnly />
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    {mb.totalOrders} order • {mb.totalShoes} pasang • {mb.completedOrders} selesai
                  </div>
                  <div className="font-mono-num mt-1 text-[11px] font-bold">
                    Tagihan: {formatRupiah(mb.totalBillRp)}
                  </div>
                </div>
              );
            })}
          </div>
          <PaginationBar
            currentPage={safeMonthPage}
            totalItems={monthlyBuckets.length}
            pageSize={pageSize}
            onPageChange={setMonthPage}
            itemLabel="bulan"
          />
          </div>
        )}

        {selectedMonths.length > 0 && (
          <div className="space-y-2 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-bg)] p-3 text-xs">
            <div className="flex items-center gap-2 font-bold text-[var(--warning)]">
              <AlertTriangle className="h-4 w-4" />
              Rencana Reset: {batchPlan.ordersToReset} Order ({batchPlan.shoesToReset} Sepatu, {batchPlan.assignmentsToReset} Tahap)
            </div>
            {batchPlan.blockerReason && <p className="text-[var(--error)]">{batchPlan.blockerReason}</p>}
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!batchPlan.canExecute || !isOwner}
                onClick={() => {
                  setConfirmPhraseInput('');
                  setConfirmResetOpen(true);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-bold ${
                  batchPlan.canExecute && isOwner
                    ? 'bg-[var(--error)] text-white'
                    : 'cursor-not-allowed bg-[var(--surface-elevated)] text-[var(--text-muted)]'
                }`}
              >
                <Trash2 className="h-4 w-4" />
                {isOwner ? 'Jalankan Reset Bulan Terpilih' : 'Hanya Owner Dapat Reset'}
              </button>
            </div>
          </div>
        )}
      </ReShoesCard>
      )}

      <ModalDialog
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        title="Konfirmasi Reset Batch Bulanan"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-3 text-xs">
          <p className="text-[var(--text-secondary)]">
            Ketik frasa persis berikut untuk melanjutkan penghapusan {batchPlan.ordersToReset} order:
          </p>
          <div className="font-mono-num rounded-xl bg-[var(--surface-secondary)] px-3 py-2 text-center font-extrabold">
            {batchPlan.confirmationPhrase}
          </div>
          <input
            type="text"
            value={confirmPhraseInput}
            onChange={(e) => setConfirmPhraseInput(e.target.value)}
            placeholder="Ketik frasa konfirmasi..."
            className="font-mono-num w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmResetOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirmPhraseInput.trim().toUpperCase() !== batchPlan.confirmationPhrase) {
                  showToast('Frasa konfirmasi tidak cocok.', 'error');
                  return;
                }
                const targetIds = monthlyBuckets
                  .filter((b) => selectedMonths.includes(b.periodMonth))
                  .flatMap((b) => b.orderIds);
                executeMonthlyBatchReset(targetIds);
                setSelectedMonths([]);
                setConfirmResetOpen(false);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-[var(--error)] px-4 py-2 font-bold text-white"
            >
              <CheckCircle2 className="h-4 w-4" />
              Hapus Permanen
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
