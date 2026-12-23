import React, { useMemo, useState } from 'react';
import { CalendarRange, Download, FileSpreadsheet, FileText, Layers, Printer } from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  PaginationBar,
  PrintableDocumentModal,
  ReShoesCard,
  SectionHeader,
} from '../components/SharedComponents';
import { buildOperationalPeriodReport, OperationalPeriodReport } from '../domain/operationalEngine';
import { useReShoes } from '../store/ReShoesContext';
import {
  OPERATIONAL_PERIOD_LABELS,
  OperationalReportPeriod,
  REPORT_TYPE_META,
  ReportType,
} from '../types/models';
import {
  currentPeriodMonth,
  formatDate,
  formatDateTime,
  formatPeriodMonthLabel,
  formatRupiah,
  recentPeriodMonths,
} from '../utils/formatters';
import {
  buildMonthlyShoeProductionReport,
  exportMonthlyShoeProductionExcel,
  exportMonthlyShoeProductionPdf,
} from '../utils/reportExport';

export const ReportsScreen: React.FC = () => {
  const { state, activeMember, isManager, showToast } = useReShoes();
  const [periodMonth, setPeriodMonth] = useState(currentPeriodMonth());
  const [activeTab, setActiveTab] = useState<'PERIODIC' | 'DETAIL'>('PERIODIC');
  const [detailPage, setDetailPage] = useState(1);
  const [previewType, setPreviewType] = useState<ReportType | null>(null);
  const [periodicPreview, setPeriodicPreview] = useState<OperationalReportPeriod | null>(null);
  const [renderTimestamp] = useState(() => Date.now());

  const monthOptions = useMemo(() => {
    const set = new Set(recentPeriodMonths(6));
    state.orders.forEach((o) => set.add(currentPeriodMonth(o.createdAt)));
    return Array.from(set).sort().reverse();
  }, [state.orders]);

  const activePeriodicReport: OperationalPeriodReport | null = useMemo(() => {
    if (!periodicPreview) return null;
    return buildOperationalPeriodReport({
      periodType: periodicPreview,
      orders: state.orders,
      shoes: state.shoes,
      assignments: state.assignments,
      technicians: state.technicians,
      qcInspections: state.qcInspections,
      earnings: state.earnings,
      holdRequests: state.holdRequests,
      reworkRecords: state.reworkRecords,
      pairInventoryUsage: state.pairInventoryUsage,
      paymentTransactions: state.paymentTransactions,
      settings: state.settings,
      nowMillis: renderTimestamp,
    });
  }, [
    periodicPreview,
    state.orders,
    state.shoes,
    state.assignments,
    state.technicians,
    state.qcInspections,
    state.earnings,
    state.holdRequests,
    state.reworkRecords,
    state.pairInventoryUsage,
    state.paymentTransactions,
    state.settings,
    renderTimestamp,
  ]);

  const monthlyShoeReport = useMemo(
    () =>
      buildMonthlyShoeProductionReport({
        monthKey: periodMonth,
        orders: state.orders,
        shoes: state.shoes,
        assignments: state.assignments,
        qcInspections: state.qcInspections,
        earnings: state.earnings,
      }),
    [periodMonth, state.orders, state.shoes, state.assignments, state.qcInspections, state.earnings]
  );

  if (!isManager) {
    return (
      <EmptyStateCard
        icon={<FileText className="h-6 w-6" />}
        title="Akses Khusus Manager"
        subtitle="Laporan operasional & cetak PDF tersedia untuk Owner dan Admin."
      />
    );
  }

  const renderReportBody = (type: ReportType) => {
    const periodOrders = state.orders.filter((o) => currentPeriodMonth(o.createdAt) === periodMonth);
    const periodShoes = state.shoes.filter((s) => currentPeriodMonth(s.createdAt) === periodMonth);
    const periodEarnings = state.earnings.filter((e) => e.periodMonth === periodMonth);
    const periodPayrolls = state.payrolls.filter((p) => p.periodMonth === periodMonth);
    const periodQc = state.qcInspections.filter((q) => currentPeriodMonth(q.createdAt) === periodMonth);

    switch (type) {
      case 'PRODUCTION':
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3 text-center">
              <div>
                <div className="text-[11px] text-slate-500">Order Masuk</div>
                <div className="font-mono text-lg font-bold">{periodOrders.length}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Total Sepatu</div>
                <div className="font-mono text-lg font-bold">{periodShoes.length}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Sepatu Selesai</div>
                <div className="font-mono text-lg font-bold text-emerald-700">
                  {periodShoes.filter((s) => s.status === 'COMPLETED' || s.status === 'ARCHIVED').length}
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-left text-[11px] uppercase text-slate-500">
                    <th className="py-2">Antrean / Kode</th>
                    <th className="py-2">Pelanggan / Mitra</th>
                    <th className="py-2">Sepatu & Layanan</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {periodShoes.map((s) => (
                    <tr key={s.id}>
                      <td className="font-mono py-2 font-bold">
                        {s.queueCode ? `${s.queueCode} • ` : ''}
                        {s.shoeCode}
                      </td>
                      <td className="py-2">{s.partnerName ? `Mitra: ${s.partnerName}` : s.customerName}</td>
                      <td className="py-2">
                        {s.brand} {s.model} • {s.serviceName}
                      </td>
                      <td className="py-2">{s.queueStatus === 'HOLD' ? 'HOLD' : s.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );

      case 'TECHNICIAN_PRODUCTIVITY':
        return (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2">Teknisi</th>
                  <th className="py-2 text-right">Tahap Selesai</th>
                  <th className="py-2 text-right">QC Approve</th>
                  <th className="py-2 text-right">Rework</th>
                  <th className="py-2 text-right">Total Upah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.technicians.map((t) => {
                  const earns = periodEarnings.filter((e) => e.technicianId === t.id);
                  const qcs = periodQc.filter((q) => q.technicianId === t.id);
                  return (
                    <tr key={t.id}>
                      <td className="py-2 font-bold">{t.name}</td>
                      <td className="font-mono py-2 text-right">{earns.length}</td>
                      <td className="font-mono py-2 text-right">{qcs.filter((q) => q.result === 'APPROVED').length}</td>
                      <td className="font-mono py-2 text-right">{qcs.filter((q) => q.result === 'REJECTED').length}</td>
                      <td className="font-mono py-2 text-right font-bold">
                        {formatRupiah(earns.reduce((a, e) => a + e.amountRp, 0))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );

      case 'TECHNICIAN_EARNINGS':
        return (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2">Tanggal</th>
                  <th className="py-2">Teknisi</th>
                  <th className="py-2">Sepatu & Tahap</th>
                  <th className="py-2 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {periodEarnings.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2">{formatDate(e.earnedAtMillis)}</td>
                    <td className="py-2">{e.technicianName}</td>
                    <td className="py-2">
                      {e.shoeCode} • {e.stageName}
                    </td>
                    <td className="font-mono py-2 text-right font-bold">{formatRupiah(e.amountRp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'MONTHLY_PAYROLL':
        return (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2">Teknisi</th>
                  <th className="py-2 text-right">Gross</th>
                  <th className="py-2 text-right">Adjustment</th>
                  <th className="py-2 text-right">Dibayar</th>
                  <th className="py-2 text-right">Sisa</th>
                  <th className="py-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {periodPayrolls.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 font-bold">{p.technicianName}</td>
                    <td className="font-mono py-2 text-right">{formatRupiah(p.grossEarningsRp)}</td>
                    <td className="font-mono py-2 text-right">{formatRupiah(p.adjustmentTotalRp)}</td>
                    <td className="font-mono py-2 text-right">{formatRupiah(p.totalPaidRp)}</td>
                    <td className="font-mono py-2 text-right font-bold">{formatRupiah(p.outstandingRp)}</td>
                    <td className="py-2 text-center">{p.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'QC_REPORT':
        return (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2">Waktu</th>
                  <th className="py-2">Sepatu & Tahap</th>
                  <th className="py-2">Teknisi</th>
                  <th className="py-2">Keputusan</th>
                  <th className="py-2">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {periodQc.map((q) => (
                  <tr key={q.id}>
                    <td className="py-2">{formatDateTime(q.createdAt)}</td>
                    <td className="py-2">
                      {q.shoeCode} • {q.stageName}
                    </td>
                    <td className="py-2">{q.technicianName}</td>
                    <td className="py-2 font-bold">{q.result}</td>
                    <td className="py-2">{q.rejectionReason || q.notes || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'ORDER_HISTORY':
        return (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2">Order</th>
                  <th className="py-2">Tipe & Pelanggan</th>
                  <th className="py-2 text-right">Total Tagihan</th>
                  <th className="py-2 text-right">Dibayar</th>
                  <th className="py-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {periodOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="font-mono py-2 font-bold">{o.orderNumber}</td>
                    <td className="py-2">
                      {o.entityType === 'PARTNER' ? `Mitra: ${o.partnerName || o.customerName}` : `Retail: ${o.customerName}`}
                    </td>
                    <td className="font-mono py-2 text-right">{formatRupiah(o.totalBillRp)}</td>
                    <td className="font-mono py-2 text-right">{formatRupiah(o.amountPaidRp)}</td>
                    <td className="py-2 text-center">{o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'ARCHIVE_REPORT':
        return (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2">Periode</th>
                  <th className="py-2 text-right">Order</th>
                  <th className="py-2 text-right">Sepatu</th>
                  <th className="py-2">Hash Integritas</th>
                  <th className="py-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.archiveBatches.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2 font-bold">{b.periodLabel}</td>
                    <td className="font-mono py-2 text-right">{b.orderCount}</td>
                    <td className="font-mono py-2 text-right">{b.shoeCount}</td>
                    <td className="font-mono py-2">{b.integrityHash}</td>
                    <td className="py-2 text-center">{b.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
    }
  };

  const reportTypes = Object.keys(REPORT_TYPE_META) as ReportType[];
  const detailPageSize = 6;
  const detailTotalPages = Math.max(1, Math.ceil(reportTypes.length / detailPageSize));
  const safeDetailPage = Math.min(Math.max(1, detailPage), detailTotalPages);
  const pagedReportTypes = reportTypes.slice(
    (safeDetailPage - 1) * detailPageSize,
    safeDetailPage * detailPageSize
  );

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Pusat Laporan Operasional & Cetak PDF"
        subtitle="Laporan Bisnis Periodik (Harian, Mingguan, Bulanan) serta 7 laporan detail workshop siap PDF"
        action={
          <select
            value={periodMonth}
            onChange={(e) => {
              setPeriodMonth(e.target.value);
              setDetailPage(1);
            }}
            className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs font-semibold"
          >
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {formatPeriodMonthLabel(m)}
              </option>
            ))}
          </select>
        }
      />

      <CompactTabBar
        ariaLabel="Kategori laporan operasional"
        tabs={[
          { id: 'PERIODIC', label: 'Laporan Periodik & Ekspor Sepatu' },
          { id: 'DETAIL', label: 'Laporan Detail Workshop', count: reportTypes.length },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === 'PERIODIC' && (
        <div className="space-y-3">
          {/* Periodic Business Reports (Daily / Weekly / Monthly) */}
          <ReShoesCard className="space-y-2.5">
            <div className="flex items-center gap-2">
              <CalendarRange className="h-4 w-4 text-[var(--brand-gold)]" />
              <div>
                <h3 className="text-sm font-extrabold">Laporan Bisnis Periodik ReShoes Banjarbaru (Print-Ready PDF)</h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Ringkasan terpadu Retail vs Mitra B2B, Kas Diterima, Revenue Diakui, HPP, SLA, Waiting Queue, dan Narasi 4-Layer.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {(['DAILY', 'WEEKLY', 'MONTHLY'] as OperationalReportPeriod[]).map((p) => (
                <div
                  key={p}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3"
                >
                  <div>
                    <div className="text-sm font-extrabold">{OPERATIONAL_PERIOD_LABELS[p]}</div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {p === 'DAILY'
                        ? 'Ringkasan aktivitas masuk, selesai QC, kas hari ini, dan antrean kritis.'
                        : p === 'WEEKLY'
                          ? 'Performa 7 hari berjalan, SLA tim, dan bottleneck tahapan mingguan.'
                          : 'Rekap bulanan lengkap Retail + Mitra B2B, profit kotor, & produktivitas.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPeriodicPreview(p)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Cetak {OPERATIONAL_PERIOD_LABELS[p]}
                  </button>
                </div>
              ))}
            </div>
          </ReShoesCard>

          {/* Monthly Per-Shoe & Per-Stage Technician Breakdown Export */}
          <ReShoesCard className="space-y-2.5 border-[var(--primary)]/25">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-tint)]/35 text-[var(--primary)]">
                  <Layers className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold">
                    Ekspor PDF Pengerjaan Tiap Pasang Sepatu &amp; Tahapan ({formatPeriodMonthLabel(periodMonth)})
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    Menampilkan detail lengkap setiap pasang sepatu di bulan terpilih, teknisi yang terlibat, hingga rincian tahapan kerja &amp; QC.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const res = exportMonthlyShoeProductionPdf({
                      monthKey: periodMonth,
                      orders: state.orders,
                      shoes: state.shoes,
                      assignments: state.assignments,
                      qcInspections: state.qcInspections,
                      earnings: state.earnings,
                      shopName: state.settings.shopName || 'ReShoes Banjarbaru',
                      generatedBy: activeMember?.displayName || 'Owner / Admin',
                    });
                    showToast(
                      `PDF Pengerjaan ${res.monthLabel} diunduh (${res.totalShoes} pasang, ${res.totalStages} tahap • Total Upah ${formatRupiah(res.totalWageRp)}).`,
                      'success'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)] hover:bg-[var(--primary-hover)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Ekspor PDF Pengerjaan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = exportMonthlyShoeProductionExcel({
                      monthKey: periodMonth,
                      orders: state.orders,
                      shoes: state.shoes,
                      assignments: state.assignments,
                      qcInspections: state.qcInspections,
                      earnings: state.earnings,
                    });
                    showToast(
                      `Excel Pengerjaan ${res.monthLabel} diunduh (${res.totalShoes} pasang, ${res.totalStages} tahap).`,
                      'success'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Excel (.xls)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl bg-[var(--surface-secondary)] px-3 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Sepatu Bulan Ini</div>
                <div className="font-mono-num text-sm font-extrabold">
                  {monthlyShoeReport.totalShoes} psg{' '}
                  <span className="text-[11px] font-semibold text-[var(--success)]">
                    ({monthlyShoeReport.completedShoes} selesai)
                  </span>
                </div>
              </div>
              <div className="rounded-xl bg-[var(--surface-secondary)] px-3 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Order Terkait</div>
                <div className="font-mono-num text-sm font-extrabold">{monthlyShoeReport.totalOrders} order</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-secondary)] px-3 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Total Tahapan</div>
                <div className="font-mono-num text-sm font-extrabold">
                  {monthlyShoeReport.completedStages} / {monthlyShoeReport.totalStages} lulus
                </div>
              </div>
              <div className="rounded-xl bg-[var(--surface-secondary)] px-3 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Teknisi Terlibat</div>
                <div className="font-mono-num text-sm font-extrabold">{monthlyShoeReport.technicianSummary.length} teknisi</div>
              </div>
            </div>

            {monthlyShoeReport.technicianSummary.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-bold text-[var(--text-secondary)]">Kontribusi Tim:</span>
                {monthlyShoeReport.technicianSummary.map((t) => (
                  <span
                    key={t.technicianName}
                    className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-0.5 font-semibold"
                  >
                    {t.technicianName}: <strong className="font-mono-num">{t.stagesCount} tahap</strong> ({t.shoesCount} psg)
                  </span>
                ))}
              </div>
            )}
          </ReShoesCard>
        </div>
      )}

      {activeTab === 'DETAIL' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {pagedReportTypes.map((rt) => (
              <ReShoesCard key={rt} className="flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[var(--primary)]" />
                    <h3 className="text-sm font-extrabold">{REPORT_TYPE_META[rt].title}</h3>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{REPORT_TYPE_META[rt].subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewType(rt)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Pratinjau & Cetak PDF
                </button>
              </ReShoesCard>
            ))}
          </div>
          <PaginationBar
            currentPage={safeDetailPage}
            totalItems={reportTypes.length}
            pageSize={detailPageSize}
            onPageChange={setDetailPage}
            itemLabel="laporan"
          />
        </div>
      )}

      <PrintableDocumentModal
        open={Boolean(previewType)}
        onClose={() => setPreviewType(null)}
        title={previewType ? `${REPORT_TYPE_META[previewType].title} • ${formatPeriodMonthLabel(periodMonth)}` : ''}
        printerSettings={state.printerSettings}
      >
        {previewType && (
          <div className="space-y-4">
            <div className="border-b border-slate-300 pb-3">
              <div className="text-base font-extrabold">{state.settings.shopName || 'ReShoes Banjarbaru'}</div>
              <div className="text-xs font-bold text-slate-700">{REPORT_TYPE_META[previewType].title}</div>
              <div className="text-[11px] text-slate-500">
                Periode: {formatPeriodMonthLabel(periodMonth)} • Dicetak: {formatDateTime(renderTimestamp)}
              </div>
            </div>
            {renderReportBody(previewType)}
          </div>
        )}
      </PrintableDocumentModal>

      <PrintableDocumentModal
        open={Boolean(activePeriodicReport)}
        onClose={() => setPeriodicPreview(null)}
        title={
          activePeriodicReport
            ? `${OPERATIONAL_PERIOD_LABELS[activePeriodicReport.periodType]} • ${activePeriodicReport.periodLabel}`
            : ''
        }
        printerSettings={state.printerSettings}
        thermalText={
          activePeriodicReport
            ? [
                (state.settings.shopName || 'RESHOES BANJARBARU').toUpperCase(),
                OPERATIONAL_PERIOD_LABELS[activePeriodicReport.periodType].toUpperCase(),
                `Periode : ${activePeriodicReport.periodLabel}`,
                '--------------------------------',
                `Order   : ${activePeriodicReport.summary.ordersCount} (${activePeriodicReport.summary.retailOrdersCount} Rtl / ${activePeriodicReport.summary.partnerOrdersCount} Mtr)`,
                `Pasang  : ${activePeriodicReport.summary.pairsReceivedCount} masuk / ${activePeriodicReport.summary.pairsCompletedCount} selesai`,
                `Kas     : ${formatRupiah(activePeriodicReport.summary.cashReceivedRp)}`,
                `Profit  : ${formatRupiah(activePeriodicReport.summary.grossProfitRp)}`,
                '--------------------------------',
                ...activePeriodicReport.technicianRows.map(
                  (t) => `${t.technicianName.slice(0, 14).padEnd(14)} ${String(t.completedStages).padStart(2)}thp ${formatRupiah(t.earningsRp)}`
                ),
                '--------------------------------',
                activePeriodicReport.narrative.descriptive,
              ].join('\n')
            : undefined
        }
      >
        {activePeriodicReport && (
          <div className="space-y-4 text-xs text-slate-900">
            <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
              <div>
                <h1 className="text-lg font-extrabold">{state.settings.shopName || 'ReShoes Banjarbaru'}</h1>
                <p className="text-sm font-bold">{OPERATIONAL_PERIOD_LABELS[activePeriodicReport.periodType]}</p>
                <p className="text-slate-500">Periode: {activePeriodicReport.periodLabel}</p>
              </div>
              <div className="text-right text-[11px] text-slate-500">
                <div>Dicetak: {formatDateTime(activePeriodicReport.generatedAt)}</div>
                <div>
                  SLA Hold: {state.settings.slaIncludeHoldTime ? 'Dihitung' : 'Dikecualikan'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-4">
              <div>
                <div className="text-[10px] text-slate-500">Order (Retail / Mitra)</div>
                <div className="font-mono font-extrabold">
                  {activePeriodicReport.summary.ordersCount} ({activePeriodicReport.summary.retailOrdersCount} /{' '}
                  {activePeriodicReport.summary.partnerOrdersCount})
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Pasang Masuk / Selesai</div>
                <div className="font-mono font-extrabold">
                  {activePeriodicReport.summary.pairsReceivedCount} / {activePeriodicReport.summary.pairsCompletedCount} psg
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Kas Diterima Aktual</div>
                <div className="font-mono font-extrabold">{formatRupiah(activePeriodicReport.summary.cashReceivedRp)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Laba Kotor (Gross Profit)</div>
                <div className="font-mono font-extrabold">{formatRupiah(activePeriodicReport.summary.grossProfitRp)}</div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3 space-y-1">
              <div className="font-extrabold">Ringkasan Analitik 4-Layer</div>
              <p>{activePeriodicReport.narrative.descriptive}</p>
              <p className="text-slate-700">{activePeriodicReport.narrative.diagnostic}</p>
              <p className="text-slate-700">{activePeriodicReport.narrative.predictive}</p>
            </div>

            {activePeriodicReport.overdueShoes.length > 0 && (
              <div>
                <h3 className="mb-1.5 font-extrabold text-red-700">
                  Sepatu Kritis / Overdue ({activePeriodicReport.overdueShoes.length})
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[460px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-300 text-left text-[11px] text-slate-500">
                        <th className="py-1.5">Antrean</th>
                        <th className="py-1.5">Pelanggan / Mitra</th>
                        <th className="py-1.5">Layanan</th>
                        <th className="py-1.5">Status Waktu</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {activePeriodicReport.overdueShoes.map((item) => (
                        <tr key={item.shoeCode}>
                          <td className="font-mono py-1.5 font-bold">{item.queueCode}</td>
                          <td className="py-1.5">{item.customerName}</td>
                          <td className="py-1.5">{item.serviceName}</td>
                          <td className="py-1.5 font-bold text-red-700">{item.countdownLabel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div>
              <h3 className="mb-1.5 font-extrabold">Performa Teknisi Periode</h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 text-left text-[11px] text-slate-500">
                      <th className="py-1.5">Teknisi</th>
                      <th className="py-1.5 text-right">Tahap</th>
                      <th className="py-1.5 text-right">QC Pass</th>
                      <th className="py-1.5 text-right">SLA On-Time</th>
                      <th className="py-1.5 text-right">Upah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {activePeriodicReport.technicianRows.map((t) => (
                      <tr key={t.technicianId}>
                        <td className="py-1.5 font-bold">{t.technicianName}</td>
                        <td className="font-mono py-1.5 text-right">{t.completedStages}</td>
                        <td className="font-mono py-1.5 text-right">
                          {t.qcPassRatePct !== null ? `${t.qcPassRatePct.toFixed(1)}%` : '-'}
                        </td>
                        <td className="font-mono py-1.5 text-right">
                          {t.slaRatePct !== null ? `${t.slaRatePct.toFixed(1)}%` : '-'}
                        </td>
                        <td className="font-mono py-1.5 text-right font-bold">{formatRupiah(t.earningsRp)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </PrintableDocumentModal>
    </div>
  );
};

