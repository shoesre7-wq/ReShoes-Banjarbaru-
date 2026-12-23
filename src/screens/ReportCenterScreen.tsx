import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Download, Users, MapPin, Coins, Wallet, ShieldCheck, Layers } from 'lucide-react';
import { useReShoes } from '../store/ReShoesContext';
import { ReShoesCard, SectionHeader, KpiMetricCard, EmptyStateCard, PaginationBar } from '../components/SharedComponents';
import { ATTENDANCE_STATUS_LABELS, GPS_STATUS_LABELS, KAS_DAPUR_TXN_TYPE_LABELS, PENALTY_STATUS_LABELS } from '../types/models';
import { buildHrisAnalytics, formatMonthKey } from '../domain/hrisAttendanceEngine';
import { computeKasDapurLedgerState } from '../domain/kasDapurEngine';
import {
  buildMonthlyShoeProductionReport,
  exportCsvFile,
  exportExcelWorkbook,
  exportMonthlyShoeProductionExcel,
  exportMonthlyShoeProductionPdf,
  exportPdfReport,
} from '../utils/reportExport';
import { formatDateTime, formatRupiah } from '../utils/formatters';

export const ReportCenterScreen: React.FC = () => {
  const { state, activeMember, isManager } = useReShoes();
  const [monthKey, setMonthKey] = useState(() => formatMonthKey(Date.now()));
  const [packagePage, setPackagePage] = useState(1);

  const hrisAnalytics = useMemo(
    () =>
      buildHrisAnalytics({
        monthKey,
        members: state.members || [],
        records: state.attendanceRecords || [],
        penalties: state.attendancePenalties || [],
        leaves: state.attendanceLeaves || [],
        corrections: state.attendanceCorrections || [],
        schedules: state.workSchedules || [],
        assignments: state.workScheduleAssignments || [],
        holidays: state.holidayCalendar || [],
        settings: state.attendanceSettings!,
      }),
    [
      monthKey,
      state.members,
      state.attendanceRecords,
      state.attendancePenalties,
      state.attendanceLeaves,
      state.attendanceCorrections,
      state.workSchedules,
      state.workScheduleAssignments,
      state.holidayCalendar,
      state.attendanceSettings,
    ],
  );

  const kasAnalytics = useMemo(
    () =>
      computeKasDapurLedgerState({
        transactions: state.kasDapurTransactions || [],
        expenseRequests: state.kasDapurExpenseRequests || [],
        categories: state.kasDapurCategories || [],
        settings: state.kasDapurSettings!,
        monthKey,
      }),
    [state.kasDapurTransactions, state.kasDapurExpenseRequests, state.kasDapurCategories, state.kasDapurSettings, monthKey],
  );

  const monthlyShoeReport = useMemo(
    () =>
      buildMonthlyShoeProductionReport({
        monthKey,
        orders: state.orders || [],
        shoes: state.shoes || [],
        assignments: state.assignments || [],
        qcInspections: state.qcInspections || [],
        earnings: state.earnings || [],
      }),
    [monthKey, state.orders, state.shoes, state.assignments, state.qcInspections, state.earnings],
  );

  if (!isManager) {
    return (
      <EmptyStateCard
        title="Akses Terbatas"
        subtitle="Pusat Ekspor Laporan (PDF/Excel/CSV) hanya tersedia untuk Owner dan Admin."
      />
    );
  }

  const exportAttendanceRecap = (fmt: 'PDF' | 'EXCEL' | 'CSV') => {
    const rows = hrisAnalytics.perTechStats.map((t) => ({
      name: t.memberName,
      role: t.memberRole,
      present: t.presentDays,
      late: t.lateDays,
      lateMinutes: t.totalLateMinutes,
      absent: t.absentDays,
      leave: t.leaveDays + t.sickDays,
      discipline: `${t.disciplineRatePct}%`,
      totalPenaltyRp: t.totalPenaltiesRp,
      collectedRp: t.collectedPenaltiesRp,
    }));
    const columns = [
      { header: 'Nama', key: 'name', width: 20 },
      { header: 'Peran', key: 'role', width: 12 },
      { header: 'Hadir', key: 'present', width: 9 },
      { header: 'Telat', key: 'late', width: 9 },
      { header: 'Menit Telat', key: 'lateMinutes', width: 12 },
      { header: 'Alpa', key: 'absent', width: 9 },
      { header: 'Izin/Sakit', key: 'leave', width: 11 },
      { header: 'Disiplin', key: 'discipline', width: 10 },
      { header: 'Total Denda', key: 'totalPenaltyRp', width: 15 },
      { header: 'Sudah Setor', key: 'collectedRp', width: 15 },
    ];
    if (fmt === 'CSV') exportCsvFile({ fileName: `hris-rekap-${monthKey}.csv`, columns, rows });
    else if (fmt === 'EXCEL')
      exportExcelWorkbook({
        fileName: `hris-rekap-${monthKey}.xls`,
        sheets: [
          {
            sheetName: 'Rekap Absensi',
            title: `Rekap Absensi Bulanan & Disiplin Tim (${monthKey})`,
            summary: [
              { label: 'Tingkat Kehadiran', value: `${hrisAnalytics.monthPresenceRatePct}%` },
              { label: 'Total Denda Disetor', value: formatRupiah(hrisAnalytics.totalPenaltiesCollectedRp) },
            ],
            columns,
            rows,
          },
        ],
      });
    else
      exportPdfReport({
        fileName: `hris-rekap-${monthKey}.pdf`,
        title: `Rekap Absensi Bulanan & Disiplin Tim (${monthKey})`,
        subtitle: 'ReShoes HRIS • Denda Tidak Memotong Payroll Komisi Sepatu',
        generatedBy: activeMember?.displayName || 'Owner',
        summary: [
          { label: 'Kehadiran', value: `${hrisAnalytics.monthPresenceRatePct}%` },
          { label: 'Telat / Alpa', value: `${hrisAnalytics.monthLateCount} / ${hrisAnalytics.monthAbsentCount}` },
        ],
        columns,
        rows,
        landscape: true,
      });
  };

  const exportDailyGpsLogs = (fmt: 'PDF' | 'EXCEL' | 'CSV') => {
    const rows = (state.attendanceRecords || [])
      .filter((r) => r.attendanceDate.startsWith(monthKey))
      .map((r) => ({
        date: r.attendanceDate,
        name: r.memberName,
        status: ATTENDANCE_STATUS_LABELS[r.attendanceStatus],
        checkIn: r.checkInTime ? formatDateTime(r.checkInTime) : '-',
        checkOut: r.checkOutTime ? formatDateTime(r.checkOutTime) : r.missingCheckOutFlag ? 'Belum Check-Out' : '-',
        lateMin: r.lateMinutes,
        gpsStatus: GPS_STATUS_LABELS[r.checkInGpsStatus],
        distanceM: r.checkInDistanceM != null ? `${Math.round(r.checkInDistanceM)}m` : '-',
        coords: r.checkInLat != null && r.checkInLng != null ? `${r.checkInLat.toFixed(5)},${r.checkInLng.toFixed(5)}` : '-',
      }));
    const columns = [
      { header: 'Tanggal', key: 'date', width: 12 },
      { header: 'Nama', key: 'name', width: 18 },
      { header: 'Status', key: 'status', width: 16 },
      { header: 'Check-In', key: 'checkIn', width: 18 },
      { header: 'Check-Out', key: 'checkOut', width: 18 },
      { header: 'Telat (mnt)', key: 'lateMin', width: 10 },
      { header: 'Status GPS', key: 'gpsStatus', width: 20 },
      { header: 'Jarak', key: 'distanceM', width: 10 },
      { header: 'Koordinat', key: 'coords', width: 20 },
    ];
    if (fmt === 'CSV') exportCsvFile({ fileName: `hris-log-gps-${monthKey}.csv`, columns, rows });
    else if (fmt === 'EXCEL')
      exportExcelWorkbook({
        fileName: `hris-log-gps-${monthKey}.xls`,
        sheets: [{ sheetName: 'Log Absensi GPS', title: `Log Absensi Harian & GPS (${monthKey})`, columns, rows }],
      });
    else
      exportPdfReport({
        fileName: `hris-log-gps-${monthKey}.pdf`,
        title: `Log Absensi Harian & Verifikasi GPS (${monthKey})`,
        generatedBy: activeMember?.displayName || 'Owner',
        columns,
        rows,
        landscape: true,
      });
  };

  const exportPenalties = (fmt: 'PDF' | 'EXCEL' | 'CSV') => {
    const rows = (state.attendancePenalties || [])
      .filter((p) => p.attendanceDate.startsWith(monthKey))
      .map((p) => ({
        date: p.attendanceDate,
        name: p.memberName,
        reason: p.penaltyReason,
        lateMin: p.lateMinutes,
        scheme: `${p.schemeUsed} v${p.rateVersion}`,
        finalAmountRp: p.finalAmountRp,
        status: PENALTY_STATUS_LABELS[p.status],
        kasTxnId: p.kasDapurTransactionId || '-',
      }));
    const columns = [
      { header: 'Tanggal', key: 'date', width: 12 },
      { header: 'Nama', key: 'name', width: 18 },
      { header: 'Jenis', key: 'reason', width: 18 },
      { header: 'Telat (mnt)', key: 'lateMin', width: 10 },
      { header: 'Skema', key: 'scheme', width: 16 },
      { header: 'Nominal (Rp)', key: 'finalAmountRp', width: 15 },
      { header: 'Status', key: 'status', width: 22 },
      { header: 'Ref Kas Dapur', key: 'kasTxnId', width: 20 },
    ];
    if (fmt === 'CSV') exportCsvFile({ fileName: `hris-denda-${monthKey}.csv`, columns, rows });
    else if (fmt === 'EXCEL')
      exportExcelWorkbook({
        fileName: `hris-denda-${monthKey}.xls`,
        sheets: [{ sheetName: 'Daftar Denda', title: `Daftar Denda & Setoran ke Kas Dapur (${monthKey})`, columns, rows }],
      });
    else
      exportPdfReport({
        fileName: `hris-denda-${monthKey}.pdf`,
        title: `Daftar Denda Keterlambatan/Alpa & Setoran Kas Dapur (${monthKey})`,
        generatedBy: activeMember?.displayName || 'Owner',
        summary: [
          { label: 'Total Terbentuk', value: formatRupiah(hrisAnalytics.totalPenaltiesCreatedRp) },
          { label: 'Disetor Kas Dapur', value: formatRupiah(hrisAnalytics.totalPenaltiesCollectedRp) },
          { label: 'Dibebaskan', value: formatRupiah(hrisAnalytics.totalPenaltiesWaivedRp) },
        ],
        columns,
        rows,
        landscape: true,
      });
  };

  const exportKasDapurLedger = (fmt: 'PDF' | 'EXCEL' | 'CSV') => {
    const rows = (state.kasDapurTransactions || [])
      .filter((t) => t.transactionDate.startsWith(monthKey))
      .map((t) => ({
        code: t.transactionCode,
        date: t.transactionDate,
        type: KAS_DAPUR_TXN_TYPE_LABELS[t.transactionType] || t.transactionType,
        category: t.categoryName,
        direction: t.direction,
        amountRp: t.amountRp,
        balanceAfterRp: t.balanceAfterRp,
        description: t.description,
        actor: t.createdByName,
      }));
    const columns = [
      { header: 'Kode', key: 'code', width: 16 },
      { header: 'Tanggal', key: 'date', width: 12 },
      { header: 'Tipe', key: 'type', width: 22 },
      { header: 'Kategori', key: 'category', width: 18 },
      { header: 'Arah', key: 'direction', width: 8 },
      { header: 'Nominal (Rp)', key: 'amountRp', width: 14 },
      { header: 'Saldo Akhir (Rp)', key: 'balanceAfterRp', width: 15 },
      { header: 'Keterangan', key: 'description', width: 24 },
      { header: 'Petugas', key: 'actor', width: 14 },
    ];
    if (fmt === 'CSV') exportCsvFile({ fileName: `kas-dapur-${monthKey}.csv`, columns, rows });
    else if (fmt === 'EXCEL')
      exportExcelWorkbook({
        fileName: `kas-dapur-${monthKey}.xls`,
        sheets: [
          {
            sheetName: 'Buku Kas Dapur',
            title: `Buku Besar Kas Dapur ReShoes (${monthKey})`,
            summary: [
              { label: 'Saldo Awal', value: formatRupiah(kasAnalytics.monthOpeningBalanceRp) },
              { label: 'Pemasukan', value: formatRupiah(kasAnalytics.monthTotalIncomeRp) },
              { label: 'Pengeluaran', value: formatRupiah(kasAnalytics.monthTotalExpenseRp) },
              { label: 'Saldo Akhir', value: formatRupiah(kasAnalytics.monthClosingBalanceRp) },
            ],
            columns,
            rows,
          },
        ],
      });
    else
      exportPdfReport({
        fileName: `kas-dapur-${monthKey}.pdf`,
        title: `Laporan Buku Kas Dapur & Rekonsiliasi (${monthKey})`,
        generatedBy: activeMember?.displayName || 'Owner',
        summary: [
          { label: 'Saldo Awal', value: formatRupiah(kasAnalytics.monthOpeningBalanceRp) },
          { label: 'Total Masuk', value: formatRupiah(kasAnalytics.monthTotalIncomeRp) },
          { label: 'Total Keluar', value: formatRupiah(kasAnalytics.monthTotalExpenseRp) },
          { label: 'Saldo Akhir', value: formatRupiah(kasAnalytics.monthClosingBalanceRp) },
        ],
        columns,
        rows,
        landscape: true,
      });
  };

  const exportAuditLogs = (fmt: 'PDF' | 'EXCEL' | 'CSV') => {
    const rows = (state.auditLogs || []).slice(0, 200).map((a) => ({
      time: formatDateTime(a.createdAt),
      actor: a.actorName,
      role: a.actorRole,
      action: a.action,
      entity: `${a.entityType}:${a.entityId}`,
      details: a.details,
    }));
    const columns = [
      { header: 'Waktu', key: 'time', width: 18 },
      { header: 'Pengguna', key: 'actor', width: 16 },
      { header: 'Peran', key: 'role', width: 12 },
      { header: 'Aksi', key: 'action', width: 22 },
      { header: 'Entitas', key: 'entity', width: 20 },
      { header: 'Rincian', key: 'details', width: 32 },
    ];
    if (fmt === 'CSV') exportCsvFile({ fileName: `audit-log-${monthKey}.csv`, columns, rows });
    else if (fmt === 'EXCEL')
      exportExcelWorkbook({
        fileName: `audit-log-${monthKey}.xls`,
        sheets: [{ sheetName: 'Audit Log', title: `Log Audit Sistem ReShoes (${monthKey})`, columns, rows }],
      });
    else
      exportPdfReport({
        fileName: `audit-log-${monthKey}.pdf`,
        title: `Log Audit Aktivitas HRIS & Keuangan (${monthKey})`,
        generatedBy: activeMember?.displayName || 'Owner',
        columns,
        rows,
        landscape: true,
      });
  };

    const exportShoeProductionByStage = (fmt: 'PDF' | 'EXCEL' | 'CSV') => {
      if (fmt === 'PDF') {
        exportMonthlyShoeProductionPdf({
          monthKey,
          orders: state.orders || [],
          shoes: state.shoes || [],
          assignments: state.assignments || [],
          qcInspections: state.qcInspections || [],
          earnings: state.earnings || [],
          shopName: state.settings.shopName || 'ReShoes Banjarbaru',
          generatedBy: activeMember?.displayName || 'Owner / Admin',
        });
        return;
      }
      if (fmt === 'EXCEL') {
        exportMonthlyShoeProductionExcel({
          monthKey,
          orders: state.orders || [],
          shoes: state.shoes || [],
          assignments: state.assignments || [],
          qcInspections: state.qcInspections || [],
          earnings: state.earnings || [],
        });
        return;
      }
      const rows = monthlyShoeReport.shoes.flatMap((s) =>
        s.stages.map((st) => ({
          orderNumber: s.orderNumber,
          shoeCode: s.shoeCode,
          shoeDisplay: s.shoeDisplay,
          customerLabel: s.customerLabel,
          serviceName: s.serviceName,
          pairTechnicians: s.techniciansSummary,
          stageNumber: st.stageNumber,
          stageName: st.stageName,
          requiredSkill: st.requiredSkill,
          technicianName: st.technicianName,
          wageRp: st.wageRp,
          wageStatusLabel: st.wageStatusLabel,
          statusLabel: st.statusLabel,
          activityLabel: st.activityLabel,
          qcNote: st.qcNote,
        })),
      );
      exportCsvFile({
        fileName: `pengerjaan-sepatu-per-tahap-${monthKey}.csv`,
        columns: [
          { header: 'No Order', key: 'orderNumber', width: 14 },
          { header: 'Kode Sepatu', key: 'shoeCode', width: 14 },
          { header: 'Sepatu', key: 'shoeDisplay', width: 22 },
          { header: 'Pelanggan / Mitra', key: 'customerLabel', width: 20 },
          { header: 'Layanan', key: 'serviceName', width: 22 },
          { header: 'Tim Pasang Ini', key: 'pairTechnicians', width: 24 },
          { header: 'Tahap Ke', key: 'stageNumber', width: 8 },
          { header: 'Nama Tahapan', key: 'stageName', width: 24 },
          { header: 'Skill', key: 'requiredSkill', width: 14 },
          { header: 'Teknisi Tahap', key: 'technicianName', width: 20 },
          { header: 'Upah Tahap (Rp)', key: 'wageRp', width: 16 },
          { header: 'Status Upah', key: 'wageStatusLabel', width: 12 },
          { header: 'Status Tahap', key: 'statusLabel', width: 18 },
          { header: 'Waktu Aktivitas', key: 'activityLabel', width: 18 },
          { header: 'QC / Keterangan', key: 'qcNote', width: 20 },
        ],
        rows,
      });
    };

    const packages = [
    {
      id: 'att-recap',
      title: '1. Rekap Absensi Bulanan & Disiplin Teknisi',
      subtitle: 'Ringkasan hadir, terlambat, alpa, izin, persentase disiplin, dan total denda per anggota.',
      icon: <Users className="h-5 w-5 text-emerald-500" />,
      countLabel: `${hrisAnalytics.perTechStats.length} anggota`,
      onExport: exportAttendanceRecap,
    },
    {
      id: 'gps-log',
      title: '2. Log Absensi Harian & Verifikasi GPS',
      subtitle: 'Catatan jam masuk/pulang server-authoritative, jarak radius Haversine, akurasi, dan status GPS.',
      icon: <MapPin className="h-5 w-5 text-sky-500" />,
      countLabel: `${(state.attendanceRecords || []).filter((r) => r.attendanceDate.startsWith(monthKey)).length} catatan`,
      onExport: exportDailyGpsLogs,
    },
    {
      id: 'penalty-list',
      title: '3. Daftar Denda Keterlambatan / Alpa & Setoran',
      subtitle: 'Transparansi denda terpisah dari komisi, status keberatan, pembebasan Owner, dan tautan Kas Dapur.',
      icon: <Coins className="h-5 w-5 text-amber-500" />,
      countLabel: `${(state.attendancePenalties || []).filter((p) => p.attendanceDate.startsWith(monthKey)).length} denda`,
      onExport: exportPenalties,
    },
    {
      id: 'kas-dapur',
      title: '4. Buku Kas Dapur & Rekonsiliasi Internal',
      subtitle: 'Buku besar pemasukan Owner, alokasi denda, pengeluaran pantry, saldo berjalan, & rekonsiliasi.',
      icon: <Wallet className="h-5 w-5 text-purple-500" />,
      countLabel: `${(state.kasDapurTransactions || []).filter((t) => t.transactionDate.startsWith(monthKey)).length} transaksi`,
      onExport: exportKasDapurLedger,
    },
    {
      id: 'audit-log',
      title: '5. Log Audit Aktivitas & Perubahan Kebijakan',
      subtitle: 'Jejak audit terpusat untuk verifikasi absensi, pembebasan denda, reversal kas, dan kunci bulan.',
      icon: <ShieldCheck className="h-5 w-5 text-rose-500" />,
      countLabel: `${Math.min(200, (state.auditLogs || []).length)} entri terbaru`,
      onExport: exportAuditLogs,
    },
    {
      id: 'shoe-stage-production',
      title: '6. Pengerjaan Tiap Pasang Sepatu & Tahapan per Teknisi',
      subtitle: 'Rincian lengkap setiap pasang sepatu per bulan, siapa saja yang mengerjakan, hingga detail teknisi & QC per tahapan.',
      icon: <Layers className="h-5 w-5 text-[var(--primary)]" />,
      countLabel: `${monthlyShoeReport.totalShoes} pasang • ${monthlyShoeReport.totalStages} tahap`,
      onExport: exportShoeProductionByStage,
    },
  ];

  const packagePageSize = 4;
  const packageTotalPages = Math.max(1, Math.ceil(packages.length / packagePageSize));
  const safePackagePage = Math.min(Math.max(1, packagePage), packageTotalPages);
  const pagedPackages = packages.slice(
    (safePackagePage - 1) * packagePageSize,
    safePackagePage * packagePageSize
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeader
          title="Pusat Ekspor Laporan (PDF, Excel & CSV)"
          subtitle="Unduh dokumen laporan siap arsip untuk Owner & Admin tanpa popup eksternal"
        />
        <input
          type="month"
          value={monthKey}
          onChange={(e) => {
            setMonthKey(e.target.value);
            setPackagePage(1);
          }}
          className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-semibold"
        />
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KpiMetricCard
          title="Kehadiran Periode"
          value={`${hrisAnalytics.monthPresenceRatePct}%`}
          subtitle={`${hrisAnalytics.activeStaffCount} staf aktif`}
          accent="success"
        />
        <KpiMetricCard
          title="Denda Disetor Kas Dapur"
          value={formatRupiah(hrisAnalytics.totalPenaltiesCollectedRp)}
          subtitle={`Terbentuk ${formatRupiah(hrisAnalytics.totalPenaltiesCreatedRp)}`}
          accent="info"
        />
        <KpiMetricCard
          title="Saldo Kas Dapur"
          value={formatRupiah(kasAnalytics.currentBalanceRp)}
          subtitle={`Keluar bulan ini: ${formatRupiah(kasAnalytics.monthTotalExpenseRp)}`}
          accent="warning"
        />
        <KpiMetricCard
          title="Format Tersedia"
          value="PDF / XLS / CSV"
          subtitle="Multi-page & Multi-sheet siap olah"
          accent="neutral"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {pagedPackages.map((pkg) => (
          <ReShoesCard key={pkg.id} className="flex flex-col justify-between gap-2.5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-secondary)]">
                {pkg.icon}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">{pkg.title}</h3>
                  <span className="font-mono-num text-[11px] font-semibold text-[var(--text-muted)]">({pkg.countLabel})</span>
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">{pkg.subtitle}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-[var(--border-default)] pt-2">
              <button
                type="button"
                onClick={() => pkg.onExport('PDF')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)]"
              >
                <FileText className="h-3.5 w-3.5" /> Download PDF
              </button>
              <button
                type="button"
                onClick={() => pkg.onExport('EXCEL')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" /> Download Excel (.xls)
              </button>
              <button
                type="button"
                onClick={() => pkg.onExport('CSV')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
              >
                <Download className="h-3.5 w-3.5" /> Download CSV
              </button>
            </div>
          </ReShoesCard>
        ))}
      </div>

      <PaginationBar
        currentPage={safePackagePage}
        totalItems={packages.length}
        pageSize={packagePageSize}
        onPageChange={setPackagePage}
        itemLabel="paket ekspor"
      />
    </div>
  );
};
