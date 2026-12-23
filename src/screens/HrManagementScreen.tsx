import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Clock,
  MapPin,
  AlertTriangle,
  CheckCircle2,
  CalendarDays,
  ShieldCheck,
  Lock,
  Download,
  ScanSearch,
  Settings2,
  Coins,
  Plus,
  Trash2,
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
  type BadgeTone,
} from '../components/SharedComponents';
import {
  DailyAttendanceStackedChart,
  GpsRadiusRadarChart,
  MonthlyAttendanceTrendLineChart,
  PenaltyFunnelCard,
  WeekdayLateChart,
} from '../components/HrisCashCharts';
import {
  ATTENDANCE_STATUS_LABELS,
  GPS_STATUS_LABELS,
  PENALTY_STATUS_LABELS,
  type AttendancePenalty,
  type AttendanceRecord,
  type AttendanceSettings,
  type AttendanceStatus,
  type CalendarDayColor,
  type PenaltyPaymentMethod,
  type PenaltySchemeType,
} from '../types/models';
import {
  buildHrisAnalytics,
  buildMonthlyLockSummary,
  canLockAttendanceMonth,
  formatDateYmd,
  formatMonthKey,
  resolveCalendarDayColor,
  resolveScheduleForMemberOnDate,
} from '../domain/hrisAttendanceEngine';
import { exportCsvFile, exportExcelWorkbook, exportPdfReport } from '../utils/reportExport';
import { formatDateTime, formatRupiah } from '../utils/formatters';

type HrTab =
  | 'OVERVIEW'
  | 'DAILY'
  | 'CALENDAR'
  | 'GPS'
  | 'SCHEDULES'
  | 'APPROVALS'
  | 'PENALTIES'
  | 'SETTINGS_LOCK';

const CALENDAR_DOT: Record<CalendarDayColor, string> = {
  GREEN: 'bg-emerald-500 text-white',
  YELLOW: 'bg-amber-500 text-white',
  RED: 'bg-rose-500 text-white',
  BLUE: 'bg-sky-500 text-white',
  PURPLE: 'bg-purple-500 text-white',
  GRAY: 'bg-slate-400/50 text-[var(--text-primary)]',
  ORANGE: 'bg-orange-500 text-white',
};

function attendanceStatusTone(status: AttendanceStatus): BadgeTone {
  switch (status) {
    case 'PRESENT':
      return 'success';
    case 'LATE':
    case 'POTENTIAL_ABSENT':
    case 'PENDING_VERIFICATION':
      return 'warning';
    case 'ABSENT_WITHOUT_NOTICE':
      return 'error';
    case 'LEAVE_PERMIT':
    case 'ANNUAL_LEAVE':
      return 'info';
    case 'SICK':
      return 'purple';
    default:
      return 'neutral';
  }
}

export const HrManagementScreen: React.FC = () => {
  const {
    state,
    activeMember,
    isOwner,
    isManager,
    fetchHrisKasOverview,
    hrisUpdateSettings,
    hrisUpsertWorkSchedule,
    hrisAssignWorkSchedule,
    hrisUpsertHoliday,
    hrisDeleteHoliday,
    hrisVerifyAttendance,
    hrisReviewLeave,
    hrisReviewCorrection,
    hrisReviewPenalty,
    hrisCollectPenaltyToKasDapur,
    hrisScanEodAbsences,
    hrisLockMonth,
  } = useReShoes();

  const [tab, setTab] = useState<HrTab>('OVERVIEW');
  const [gpsPage, setGpsPage] = useState(1);
  const [leavePage, setLeavePage] = useState(1);
  const [corrPage, setCorrPage] = useState(1);
  const [penaltyPage, setPenaltyPage] = useState(1);
  const [monthKey, setMonthKey] = useState(() => formatMonthKey(Date.now()));
  const [dailyDate, setDailyDate] = useState(() => formatDateYmd(Date.now()));
  const [busy, setBusy] = useState(false);

  // Override / Verify attendance modal
  const [verifyTarget, setVerifyTarget] = useState<AttendanceRecord | null>(null);
  const [overrideStatus, setOverrideStatus] = useState<AttendanceStatus>('PRESENT');
  const [verifyNotes, setVerifyNotes] = useState('');

  // Penalty review / collect modals
  const [penaltyReviewTarget, setPenaltyReviewTarget] = useState<AttendancePenalty | null>(null);
  const [penaltyAdjustRp, setPenaltyAdjustRp] = useState(0);
  const [penaltyReviewNotes, setPenaltyReviewNotes] = useState('');
  const [collectTarget, setCollectTarget] = useState<AttendancePenalty | null>(null);
  const [collectMethod, setCollectMethod] = useState<PenaltyPaymentMethod>('CASH_TO_KAS_DAPUR');
  const [collectNotes, setCollectNotes] = useState('');

  // Schedule & Holiday form states
  const [schedName, setSchedName] = useState('');
  const [schedStart, setSchedStart] = useState('09:00');
  const [schedEnd, setSchedEnd] = useState('18:00');
  const [schedGrace, setSchedGrace] = useState(10);
  const [schedDays, setSchedDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [assignMemberId, setAssignMemberId] = useState('');
  const [assignSchedId, setAssignSchedId] = useState('');

  const [holidayDate, setHolidayDate] = useState(() => formatDateYmd(Date.now()));
  const [holidayTitle, setHolidayTitle] = useState('');
  const [holidayClosed, setHolidayClosed] = useState(true);

  // Lock month modal/notes
  const [lockNotes, setLockNotes] = useState('');

  const settings = state.attendanceSettings!;
  const [draftState, setDraftState] = useState<{ base: AttendanceSettings; draft: AttendanceSettings }>(() => ({
    base: settings,
    draft: settings,
  }));
  const draftSettings = draftState.base === settings ? draftState.draft : settings;
  const setDraftSettings = useCallback(
    (updater: AttendanceSettings | ((prev: AttendanceSettings) => AttendanceSettings)) => {
      setDraftState((prev) => {
        const current = prev.base === settings ? prev.draft : settings;
        const next = typeof updater === 'function' ? updater(current) : updater;
        return { base: settings, draft: next };
      });
    },
    [settings],
  );
  const [rateChangeReason, setRateChangeReason] = useState('');

  useEffect(() => {
    void fetchHrisKasOverview(monthKey);
  }, [fetchHrisKasOverview, monthKey]);

  const analytics = useMemo(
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
        settings,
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
      settings,
    ],
  );

  const staffMembers = useMemo(
    () => (state.members || []).filter((m) => m.active && m.role !== 'OWNER'),
    [state.members],
  );

  const dailyRecords = useMemo(
    () =>
      (state.attendanceRecords || [])
        .filter((r) => r.attendanceDate === dailyDate)
        .sort((a, b) => (a.checkInTime ?? 0) - (b.checkInTime ?? 0)),
    [state.attendanceRecords, dailyDate],
  );

  const gpsFlaggedLogs = useMemo(
    () =>
      (state.attendanceRecords || [])
        .filter((r) => r.attendanceDate.startsWith(monthKey))
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [state.attendanceRecords, monthKey],
  );

  const lockEligibility = useMemo(
    () =>
      canLockAttendanceMonth({
        monthKey,
        records: state.attendanceRecords || [],
        penalties: state.attendancePenalties || [],
        corrections: state.attendanceCorrections || [],
        leaves: state.attendanceLeaves || [],
      }),
    [monthKey, state.attendanceRecords, state.attendancePenalties, state.attendanceCorrections, state.attendanceLeaves],
  );

  const existingLock = useMemo(
    () => (state.attendanceMonthlyLocks || []).find((l) => l.monthKey === monthKey) || null,
    [state.attendanceMonthlyLocks, monthKey],
  );

  const previewLockSummary = useMemo(
    () =>
      buildMonthlyLockSummary({
        monthKey,
        members: state.members || [],
        records: state.attendanceRecords || [],
        penalties: state.attendancePenalties || [],
        existingLock,
      }),
    [monthKey, state.members, state.attendanceRecords, state.attendancePenalties, existingLock],
  );

  const monthDaysCount = useMemo(() => {
    const [yStr, mStr] = monthKey.split('-');
    return new Date(Number(yStr), Number(mStr), 0).getDate();
  }, [monthKey]);

  const handleExportMonthly = (format: 'CSV' | 'EXCEL' | 'PDF') => {
    const rows = analytics.perTechStats.map((t) => ({
      memberName: t.memberName,
      memberRole: t.memberRole,
      presentDays: t.presentDays,
      lateDays: t.lateDays,
      totalLateMinutes: t.totalLateMinutes,
      absentDays: t.absentDays,
      leaveDays: t.leaveDays + t.sickDays,
      disciplineRatePct: `${t.disciplineRatePct}%`,
      totalPenaltiesRp: t.totalPenaltiesRp,
      collectedPenaltiesRp: t.collectedPenaltiesRp,
      pendingPenaltiesRp: t.pendingPenaltiesRp,
    }));
    const columns = [
      { header: 'Nama Anggota', key: 'memberName', width: 22 },
      { header: 'Peran', key: 'memberRole', width: 14 },
      { header: 'Hadir', key: 'presentDays', width: 10 },
      { header: 'Telat', key: 'lateDays', width: 10 },
      { header: 'Menit Telat', key: 'totalLateMinutes', width: 12 },
      { header: 'Alpa', key: 'absentDays', width: 10 },
      { header: 'Izin/Sakit', key: 'leaveDays', width: 12 },
      { header: 'Disiplin', key: 'disciplineRatePct', width: 12 },
      { header: 'Total Denda (Rp)', key: 'totalPenaltiesRp', width: 16 },
      { header: 'Sudah Setor (Rp)', key: 'collectedPenaltiesRp', width: 16 },
      { header: 'Sisa Tagihan (Rp)', key: 'pendingPenaltiesRp', width: 16 },
    ];

    if (format === 'CSV') {
      exportCsvFile({ fileName: `rekap-absensi-${monthKey}.csv`, columns, rows });
    } else if (format === 'EXCEL') {
      exportExcelWorkbook({
        fileName: `rekap-absensi-${monthKey}.xls`,
        sheets: [
          {
            sheetName: 'Rekap Disiplin',
            title: `Rekap Absensi & Disiplin Tim ReShoes (${monthKey})`,
            subtitle: 'Denda terpisah total dari upah komisi sepatu per pasang',
            summary: [
              { label: 'Tingkat Kehadiran Bulan Ini', value: `${analytics.monthPresenceRatePct}%` },
              { label: 'Total Denda Disetor ke Kas Dapur', value: formatRupiah(analytics.totalPenaltiesCollectedRp) },
            ],
            columns,
            rows,
          },
        ],
      });
    } else {
      exportPdfReport({
        fileName: `rekap-absensi-${monthKey}.pdf`,
        title: `Rekap Absensi & Disiplin Tim ReShoes (${monthKey})`,
        subtitle: 'Sumber Kebenaran Tunggal HRIS • Denda Tidak Memotong Payroll Komisi',
        generatedBy: activeMember?.displayName || 'Owner',
        summary: [
          { label: 'Tingkat Kehadiran', value: `${analytics.monthPresenceRatePct}%` },
          { label: 'Telat / Alpa', value: `${analytics.monthLateCount} / ${analytics.monthAbsentCount}` },
          { label: 'Denda Terkumpul', value: formatRupiah(analytics.totalPenaltiesCollectedRp) },
        ],
        columns,
        rows,
        landscape: true,
      });
    }
  };

  if (!isManager) {
    return (
      <EmptyStateCard
        title="Akses Terbatas"
        subtitle="Halaman Manajemen HRIS & Absensi Tim hanya dapat dibuka oleh Owner dan Admin."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Month Picker */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'OVERVIEW', label: 'Overview & Insights' },
              { id: 'DAILY', label: 'Absensi Harian' },
              { id: 'CALENDAR', label: 'Kalender 7-Warna & Rekap' },
              { id: 'GPS', label: `GPS Monitoring (${analytics.monthGpsFlaggedCount})` },
              { id: 'SCHEDULES', label: 'Jadwal Kerja & Libur' },
              {
                id: 'APPROVALS',
                label: `Izin & Koreksi (${analytics.pendingLeavesCount + analytics.pendingCorrectionsCount})`,
              },
              { id: 'PENALTIES', label: `Denda & Setoran (${analytics.disputedPenaltiesCount} sengketa)` },
              { id: 'SETTINGS_LOCK', label: 'Pengaturan & Tutup Bulan' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === item.id
                  ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                  : 'border border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await hrisScanEodAbsences(dailyDate);
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-300"
          >
            <ScanSearch className="h-3.5 w-3.5" />
            Pindai Potensi Alpa EOD
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        <KpiMetricCard
          title="Hadir Hari Ini"
          value={`${analytics.todayPresent + analytics.todayLate} / ${analytics.activeStaffCount}`}
          subtitle={`${analytics.todayPresent} tepat waktu · ${analytics.todayLate} telat`}
          accent="success"
          icon={<Users className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Belum Absen / Verifikasi"
          value={`${analytics.todayNotCheckedIn} / ${analytics.todayPendingVerification}`}
          subtitle="Belum check-in / perlu review"
          accent={analytics.todayPendingVerification > 0 ? 'warning' : 'neutral'}
          icon={<Clock className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Kehadiran Bulanan"
          value={`${analytics.monthPresenceRatePct}%`}
          subtitle={`Telat ${analytics.monthLateCount}x · Alpa ${analytics.monthAbsentCount}x`}
          accent={analytics.monthPresenceRatePct >= 90 ? 'success' : 'warning'}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Denda Disetor Kas Dapur"
          value={formatRupiah(analytics.totalPenaltiesCollectedRp)}
          subtitle={`Sisa belum setor: ${formatRupiah(analytics.totalPenaltiesPendingRp)}`}
          accent="info"
          icon={<Coins className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Anomali GPS & Sengketa"
          value={`${analytics.monthGpsFlaggedCount} GPS / ${analytics.disputedPenaltiesCount} Keberatan`}
          subtitle={existingLock?.status === 'LOCKED' ? `Bulan ${monthKey} TERKUNCI` : `Periode ${monthKey} OPEN`}
          accent={analytics.disputedPenaltiesCount > 0 || analytics.monthGpsFlaggedCount > 0 ? 'warning' : 'success'}
          icon={<MapPin className="h-4 w-4" />}
        />
      </div>

      {/* TAB 1: OVERVIEW & INSIGHTS */}
      {tab === 'OVERVIEW' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <DailyAttendanceStackedChart series={analytics.dailyTrend} />
            <MonthlyAttendanceTrendLineChart series={analytics.dailyTrend} />
            <WeekdayLateChart weekdayLateCounts={analytics.weekdayLateCounts} />
            <PenaltyFunnelCard analytics={analytics} />
          </div>

          <ReShoesCard className="space-y-3">
            <SectionHeader
              title="Rekomendasi Tindakan & Intelijen Disiplin SDM"
              subtitle="Analisis otomatis berbasis sinyal GPS, frekuensi keterlambatan, dan status approval"
            />
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {analytics.insights.map((ins) => (
                <div
                  key={ins.id}
                  className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                    ins.severity === 'CRITICAL'
                      ? 'border-rose-500/40 bg-rose-500/5'
                      : ins.severity === 'WARNING'
                      ? 'border-amber-500/40 bg-amber-500/5'
                      : 'border-sky-500/30 bg-sky-500/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--text-primary)]">{ins.title}</span>
                    <StatusBadge
                      label={ins.severity}
                      tone={ins.severity === 'CRITICAL' ? 'error' : ins.severity === 'WARNING' ? 'warning' : 'info'}
                    />
                  </div>
                  <p className="text-[var(--text-secondary)]">{ins.summary}</p>
                  <div className="font-semibold text-[var(--text-primary)]">Saran: {ins.recommendation}</div>
                </div>
              ))}
            </div>
          </ReShoesCard>
        </div>
      )}

      {/* TAB 2: ABSENSI HARIAN */}
      {tab === 'DAILY' && (
        <ReShoesCard className="space-y-3">
          <SectionHeader
            title="Monitoring Absensi Harian Tim"
            subtitle="Verifikasi sinyal GPS, catatan check-in, dan override status bila diperlukan"
            action={
              <input
                type="date"
                value={dailyDate}
                onChange={(e) => setDailyDate(e.target.value)}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-semibold"
              />
            }
          />
          <ResponsiveDataView<AttendanceRecord>
            data={dailyRecords}
            columns={[
              {
                key: 'name',
                header: 'Anggota',
                render: (r) => (
                  <div>
                    <div className="font-bold text-[var(--text-primary)]">{r.memberName}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {r.memberRole} • {r.scheduleName} ({r.scheduledStartTime})
                    </div>
                  </div>
                ),
              },
              {
                key: 'time',
                header: 'Masuk / Pulang',
                render: (r) => (
                  <div className="font-mono-num text-[11px]">
                    <div>In: {r.checkInTime ? formatDateTime(r.checkInTime) : '-'}</div>
                    <div className="text-[var(--text-muted)]">
                      Out: {r.checkOutTime ? formatDateTime(r.checkOutTime) : r.missingCheckOutFlag ? 'Belum Check-Out' : '-'}
                    </div>
                  </div>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => (
                  <div className="flex flex-wrap items-center gap-1">
                    <StatusBadge label={ATTENDANCE_STATUS_LABELS[r.attendanceStatus]} tone={attendanceStatusTone(r.attendanceStatus)} />
                    {r.lateMinutes > 0 && <span className="font-mono-num text-[11px] text-amber-600">+{r.lateMinutes}m</span>}
                    {r.approvalStatus === 'PENDING' && <StatusBadge label="Perlu Verifikasi" tone="warning" />}
                  </div>
                ),
              },
              {
                key: 'gps',
                header: 'GPS',
                render: (r) => (
                  <div className="text-[11px]">
                    <StatusBadge
                      label={GPS_STATUS_LABELS[r.checkInGpsStatus]}
                      tone={r.checkInGpsStatus === 'VALID' ? 'success' : r.checkInGpsStatus === 'MOCK_LOCATION' ? 'error' : 'warning'}
                    />
                    {r.checkInDistanceM != null && <div className="font-mono-num text-[var(--text-muted)]">{Math.round(r.checkInDistanceM)}m</div>}
                  </div>
                ),
              },
              {
                key: 'action',
                header: 'Aksi',
                align: 'right',
                render: (r) => (
                  <button
                    type="button"
                    onClick={() => {
                      setVerifyTarget(r);
                      setOverrideStatus(r.attendanceStatus === 'POTENTIAL_ABSENT' ? 'ABSENT_WITHOUT_NOTICE' : 'PRESENT');
                      setVerifyNotes('');
                    }}
                    className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
                  >
                    Verifikasi / Ubah
                  </button>
                ),
              },
            ]}
            renderMobileCard={(r) => (
              <ReShoesCard className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs">{r.memberName}</span>
                  <StatusBadge label={ATTENDANCE_STATUS_LABELS[r.attendanceStatus]} tone={attendanceStatusTone(r.attendanceStatus)} />
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Masuk: {r.checkInTime ? formatDateTime(r.checkInTime) : '-'} • {GPS_STATUS_LABELS[r.checkInGpsStatus]}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setVerifyTarget(r);
                    setOverrideStatus('PRESENT');
                    setVerifyNotes('');
                  }}
                  className="w-full rounded-lg border border-[var(--border-default)] py-1.5 text-xs font-semibold"
                >
                  Verifikasi / Ubah Status
                </button>
              </ReShoesCard>
            )}
            emptyState={
              <EmptyStateCard
                title={`Belum ada catatan absensi tanggal ${dailyDate}`}
                subtitle="Teknisi/Admin dapat menekan ABSEN MASUK pada menu Absensi Saya, atau gunakan Pindai Potensi Alpa EOD."
              />
            }
          />
        </ReShoesCard>
      )}

      {/* TAB 3: KALENDER 7-WARNA & REKAP BULANAN */}
      {tab === 'CALENDAR' && (
        <div className="space-y-4">
          <ReShoesCard className="space-y-3">
            <SectionHeader
              title={`Matriks Kalender Kehadiran 7-Warna (${monthKey})`}
              subtitle="Hijau=Hadir, Kuning=Telat, Merah=Alpa, Biru=Izin/Cuti, Ungu=Sakit, Abu=Libur, Oranye=Perlu Review"
              action={
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleExportMonthly('CSV')}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1 text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5" /> CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportMonthly('EXCEL')}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1 text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5" /> Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportMonthly('PDF')}
                    className="inline-flex items-center gap-1 rounded-xl bg-[var(--primary)] px-2.5 py-1 text-xs font-bold text-[var(--text-inverted)]"
                  >
                    <Download className="h-3.5 w-3.5" /> PDF
                  </button>
                </div>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)]">
                    <th className="sticky left-0 bg-[var(--surface-secondary)] px-2.5 py-2 font-bold">Karyawan</th>
                    {Array.from({ length: monthDaysCount }, (_, idx) => (
                      <th key={idx} className="px-1 py-2 text-center font-mono-num">
                        {idx + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--divider-subtle)]">
                  {staffMembers.map((member) => (
                    <tr key={member.id}>
                      <td className="sticky left-0 bg-[var(--surface-primary)] px-2.5 py-2 font-semibold whitespace-nowrap">
                        {member.displayName}
                      </td>
                      {Array.from({ length: monthDaysCount }, (_, idx) => {
                        const dYmd = `${monthKey}-${String(idx + 1).padStart(2, '0')}`;
                        const rec = (state.attendanceRecords || []).find(
                          (r) => r.memberId === member.id && r.attendanceDate === dYmd,
                        );
                        const hol = (state.holidayCalendar || []).find((h) => h.holidayDate === dYmd && h.isWorkshopClosed);
                        const sched = resolveScheduleForMemberOnDate({
                          memberId: member.id,
                          dateYmd: dYmd,
                          schedules: state.workSchedules || [],
                          assignments: state.workScheduleAssignments || [],
                          settings,
                        });
                        const dow = new Date(`${dYmd}T00:00:00`).getDay();
                        let st: AttendanceStatus | null = rec?.attendanceStatus ?? null;
                        if (!st) {
                          if (hol) st = 'PUBLIC_HOLIDAY';
                          else if (!sched.workingDays.includes(dow)) st = 'WEEKLY_OFF';
                        }
                        const color = st ? resolveCalendarDayColor(st, rec?.approvalStatus === 'PENDING') : 'GRAY';
                        const code =
                          st === 'PRESENT'
                            ? 'H'
                            : st === 'LATE'
                            ? 'T'
                            : st === 'ABSENT_WITHOUT_NOTICE'
                            ? 'A'
                            : st === 'SICK'
                            ? 'S'
                            : st === 'LEAVE_PERMIT' || st === 'ANNUAL_LEAVE'
                            ? 'I'
                            : st === 'WEEKLY_OFF' || st === 'PUBLIC_HOLIDAY'
                            ? 'L'
                            : st
                            ? '!'
                            : '·';
                        return (
                          <td key={dYmd} className="p-0.5 text-center">
                            <span
                              title={`${member.displayName} · ${dYmd}: ${st ? ATTENDANCE_STATUS_LABELS[st] : 'Belum ada data'}`}
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-md font-bold ${CALENDAR_DOT[color]}`}
                            >
                              {code}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ReShoesCard>

          <ReShoesCard className="space-y-3">
            <SectionHeader title={`Rekap Disiplin & Denda Per Anggota (${monthKey})`} />
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[11px]">
                    <th className="px-3 py-2">Anggota</th>
                    <th className="px-3 py-2 text-right">Hadir</th>
                    <th className="px-3 py-2 text-right">Telat</th>
                    <th className="px-3 py-2 text-right">Menit Telat</th>
                    <th className="px-3 py-2 text-right">Alpa</th>
                    <th className="px-3 py-2 text-right">Disiplin</th>
                    <th className="px-3 py-2 text-right">Total Denda</th>
                    <th className="px-3 py-2 text-right">Sudah Setor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--divider-subtle)]">
                  {analytics.perTechStats.map((row) => (
                    <tr key={row.memberId}>
                      <td className="px-3 py-2 font-semibold">{row.memberName}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{row.presentDays}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{row.lateDays}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{row.totalLateMinutes}m</td>
                      <td className="px-3 py-2 text-right font-mono-num">{row.absentDays}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{row.disciplineRatePct}%</td>
                      <td className="px-3 py-2 text-right font-mono-num">{formatRupiah(row.totalPenaltiesRp)}</td>
                      <td className="px-3 py-2 text-right font-mono-num text-emerald-600 dark:text-emerald-400">
                        {formatRupiah(row.collectedPenaltiesRp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ReShoesCard>
        </div>
      )}

      {/* TAB 4: GPS MONITORING */}
      {tab === 'GPS' && (
        <div className="space-y-4">
          <GpsRadiusRadarChart
            officeLat={settings.officeLatitude}
            officeLng={settings.officeLongitude}
            allowedRadiusMeters={settings.allowedRadiusMeters}
            records={gpsFlaggedLogs}
          />
          <ReShoesCard className="space-y-3">
            <SectionHeader
              title="Log Koordinat GPS & Deteksi Anti-Manipulasi"
              subtitle="Check-in di luar radius, akurasi rendah, mock location, atau lompatan jarak cepat otomatis ditandai"
            />
            <div className="space-y-2">
              {gpsFlaggedLogs.length === 0 ? (
                <EmptyStateCard title="Belum ada log GPS bulan ini" subtitle="Log koordinat akan muncul setiap ada absen masuk." />
              ) : (
                <>
                {(() => {
                  const pageSize = 6;
                  const safePage = Math.min(Math.max(1, gpsPage), Math.max(1, Math.ceil(gpsFlaggedLogs.length / pageSize)));
                  return (
                    <>
                      {gpsFlaggedLogs.slice((safePage - 1) * pageSize, safePage * pageSize).map((rec) => (
                  <div
                    key={rec.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] p-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold">{rec.memberName}</span>
                        <span className="font-mono-num text-[11px] text-[var(--text-muted)]">{rec.attendanceDate}</span>
                        <StatusBadge
                          label={GPS_STATUS_LABELS[rec.checkInGpsStatus]}
                          tone={
                            rec.checkInGpsStatus === 'VALID'
                              ? 'success'
                              : rec.checkInGpsStatus === 'MOCK_LOCATION' || rec.checkInGpsStatus === 'NEEDS_REVIEW'
                              ? 'error'
                              : 'warning'
                          }
                        />
                        <StatusBadge label={`Risk ${rec.checkInSuspicionLevel}`} tone={rec.checkInSuspicionLevel === 'HIGH' ? 'error' : 'neutral'} />
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {rec.checkInLat != null && rec.checkInLng != null
                          ? `Koordinat ${rec.checkInLat.toFixed(5)}, ${rec.checkInLng.toFixed(5)} · Jarak ${Math.round(rec.checkInDistanceM ?? 0)}m · Akurasi ±${Math.round(rec.checkInAccuracyM ?? 0)}m`
                          : 'Koordinat tidak tersedia'}
                      </div>
                      {rec.checkInSuspicionReasons.length > 0 && (
                        <div className="text-[11px] text-amber-600 dark:text-amber-400">
                          {rec.checkInSuspicionReasons.join(' ')}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {rec.checkInLat != null && rec.checkInLng != null && (
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${rec.checkInLat}&mlon=${rec.checkInLng}#map=18/${rec.checkInLat}/${rec.checkInLng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
                        >
                          Lihat Peta
                        </a>
                      )}
                      {rec.approvalStatus === 'PENDING' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await hrisVerifyAttendance(rec.id, { decision: 'APPROVE_GPS', notes: 'Disetujui via GPS Monitoring' });
                          }}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          Setujui Lokasi
                        </button>
                      )}
                    </div>
                  </div>
                      ))}
                      <PaginationBar
                        currentPage={safePage}
                        totalItems={gpsFlaggedLogs.length}
                        pageSize={pageSize}
                        onPageChange={setGpsPage}
                        itemLabel="log GPS"
                      />
                    </>
                  );
                })()}
                </>
              )}
            </div>
          </ReShoesCard>
        </div>
      )}

      {/* TAB 5: JADWAL KERJA & HARI LIBUR */}
      {tab === 'SCHEDULES' && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <ReShoesCard className="space-y-3">
            <SectionHeader title="Shift Kerja & Penugasan Anggota" subtitle="Atur jam masuk/pulang standar dan shift tiap staf" />
            <div className="space-y-2">
              {(state.workSchedules || []).map((s) => (
                <div key={s.id} className="rounded-xl border border-[var(--border-default)] p-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{s.name}</span>
                    {s.isDefault && <StatusBadge label="Default" tone="info" />}
                  </div>
                  <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                    Jam {s.startTime}–{s.endTime} · Toleransi {s.graceMinutes} mnt · Hari kerja: {s.workingDays.join(',')}
                  </div>
                </div>
              ))}
            </div>

            {isOwner && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!schedName.trim()) return;
                  await hrisUpsertWorkSchedule({
                    name: schedName.trim(),
                    startTime: schedStart,
                    endTime: schedEnd,
                    graceMinutes: schedGrace,
                    workingDays: schedDays,
                  });
                  setSchedName('');
                }}
                className="space-y-2 border-t border-[var(--border-default)] pt-3 text-xs"
              >
                <div className="font-bold">Tambah Shift Baru</div>
                <input
                  type="text"
                  placeholder="Nama Shift (misal: Shift Pagi / Shift Siang)"
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  required
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="time"
                    value={schedStart}
                    onChange={(e) => setSchedStart(e.target.value)}
                    className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                  />
                  <input
                    type="time"
                    value={schedEnd}
                    onChange={(e) => setSchedEnd(e.target.value)}
                    className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                  />
                  <NumericInput
                    value={schedGrace}
                    onChange={setSchedGrace}
                    placeholder="Grace mnt"
                    className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((lbl, dow) => {
                    const active = schedDays.includes(dow);
                    return (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() =>
                          setSchedDays((prev) => (prev.includes(dow) ? prev.filter((x) => x !== dow) : [...prev, dow]))
                        }
                        className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
                          active ? 'bg-[var(--primary)] text-[var(--text-inverted)]' : 'border border-[var(--border-default)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--primary)] px-3 py-1.5 font-bold text-[var(--text-inverted)]"
                >
                  <Plus className="h-3.5 w-3.5" /> Simpan Shift
                </button>
              </form>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!assignMemberId || !assignSchedId) return;
                await hrisAssignWorkSchedule(assignMemberId, assignSchedId, dailyDate);
              }}
              className="space-y-2 border-t border-[var(--border-default)] pt-3 text-xs"
            >
              <div className="font-bold">Tetapkan Shift Karyawan</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  value={assignMemberId}
                  onChange={(e) => setAssignMemberId(e.target.value)}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                >
                  <option value="">Pilih Anggota...</option>
                  {staffMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName} ({m.role})
                    </option>
                  ))}
                </select>
                <select
                  value={assignSchedId}
                  onChange={(e) => setAssignSchedId(e.target.value)}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                >
                  <option value="">Pilih Shift...</option>
                  {(state.workSchedules || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="rounded-xl border border-[var(--border-default)] px-3 py-1.5 font-semibold hover:bg-[var(--surface-secondary)]"
              >
                Terapkan Penugasan Shift
              </button>
            </form>
          </ReShoesCard>

          <ReShoesCard className="space-y-3">
            <SectionHeader title="Kalender Hari Libur Bengkel & Nasional" subtitle="Tanggal pada daftar ini tidak dihitung alpa" />
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!holidayTitle.trim()) return;
                await hrisUpsertHoliday({
                  holidayDate,
                  title: holidayTitle.trim(),
                  isWorkshopClosed: holidayClosed,
                  isNationalHoliday: true,
                });
                setHolidayTitle('');
              }}
              className="space-y-2 text-xs"
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="date"
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                  required
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                />
                <input
                  type="text"
                  placeholder="Nama Hari Libur"
                  value={holidayTitle}
                  onChange={(e) => setHolidayTitle(e.target.value)}
                  required
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                />
              </div>
              <label className="flex items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={holidayClosed}
                  onChange={(e) => setHolidayClosed(e.target.checked)}
                />
                Bengkel Tutup Penuh (Bebas Absensi)
              </label>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-[var(--primary)] px-3 py-1.5 font-bold text-[var(--text-inverted)]"
              >
                <CalendarDays className="h-3.5 w-3.5" /> Tambah Hari Libur
              </button>
            </form>

            <div className="space-y-2 pt-2">
              {(state.holidayCalendar || []).length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">Belum ada hari libur terdaftar.</p>
              ) : (
                (state.holidayCalendar || []).map((h) => (
                  <div key={h.id} className="flex items-center justify-between rounded-xl border border-[var(--border-default)] px-3 py-2 text-xs">
                    <div>
                      <span className="font-mono-num font-bold">{h.holidayDate}</span> · {h.title}{' '}
                      {h.isWorkshopClosed && <StatusBadge label="Bengkel Tutup" tone="neutral" />}
                    </div>
                    <button
                      type="button"
                      onClick={() => hrisDeleteHoliday(h.id)}
                      className="text-rose-500 hover:text-rose-600"
                      aria-label="Hapus hari libur"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </ReShoesCard>
        </div>
      )}

      {/* TAB 6: IZIN, CUTI & KOREKSI */}
      {tab === 'APPROVALS' && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <ReShoesCard className="space-y-3">
            <SectionHeader title="Antrean Izin, Sakit & Cuti" subtitle="Menyetujui izin otomatis memperbarui kalender & membatalkan status potensi alpa" />
            {(state.attendanceLeaves || []).length === 0 ? (
              <EmptyStateCard title="Belum ada pengajuan izin" subtitle="Semua pengajuan izin/sakit/cuti tim akan tampil di sini." />
            ) : (
              (() => {
                const leaves = state.attendanceLeaves || [];
                const pageSize = 5;
                const safePage = Math.min(Math.max(1, leavePage), Math.max(1, Math.ceil(leaves.length / pageSize)));
                return (
              <div className="space-y-2">
                {leaves.slice((safePage - 1) * pageSize, safePage * pageSize).map((lv) => (
                  <div key={lv.id} className="rounded-xl border border-[var(--border-default)] p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">
                        {lv.memberName} · {lv.leaveType}
                      </span>
                      <StatusBadge
                        label={lv.status}
                        tone={lv.status === 'APPROVED' ? 'success' : lv.status === 'REJECTED' ? 'error' : 'warning'}
                      />
                    </div>
                    <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      {lv.startDate} s/d {lv.endDate} ({lv.totalDays} hari)
                    </div>
                    <p className="text-[var(--text-secondary)]">{lv.reason}</p>
                    {lv.status === 'PENDING' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => hrisReviewLeave(lv.id, 'APPROVED', 'Disetujui')}
                          className="rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white"
                        >
                          Setujui
                        </button>
                        <button
                          type="button"
                          onClick={() => hrisReviewLeave(lv.id, 'REJECTED', 'Ditolak')}
                          className="rounded-lg border border-rose-500/40 px-3 py-1 font-bold text-rose-600"
                        >
                          Tolak
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                <PaginationBar
                  currentPage={safePage}
                  totalItems={leaves.length}
                  pageSize={pageSize}
                  onPageChange={setLeavePage}
                  itemLabel="izin"
                />
              </div>
                );
              })()
            )}
          </ReShoesCard>

          <ReShoesCard className="space-y-3">
            <SectionHeader title="Antrean Koreksi Absensi" subtitle="Lupa absen masuk, koreksi jam, atau kendala GPS" />
            {(state.attendanceCorrections || []).length === 0 ? (
              <EmptyStateCard title="Belum ada koreksi absensi" subtitle="Pengajuan koreksi staf akan muncul di sini." />
            ) : (
              (() => {
                const corrections = state.attendanceCorrections || [];
                const pageSize = 5;
                const safePage = Math.min(Math.max(1, corrPage), Math.max(1, Math.ceil(corrections.length / pageSize)));
                return (
              <div className="space-y-2">
                {corrections.slice((safePage - 1) * pageSize, safePage * pageSize).map((c) => (
                  <div key={c.id} className="rounded-xl border border-[var(--border-default)] p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">
                        {c.memberName} · {c.targetDate} ({c.correctionType})
                      </span>
                      <StatusBadge
                        label={c.status}
                        tone={c.status === 'APPROVED' ? 'success' : c.status === 'REJECTED' ? 'error' : 'warning'}
                      />
                    </div>
                    <p className="text-[var(--text-secondary)]">{c.reason}</p>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Jam diajukan: In {c.requestedCheckInTime || '-'} · Out {c.requestedCheckOutTime || '-'}
                    </div>
                    {c.status === 'PENDING' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => hrisReviewCorrection(c.id, 'APPROVED', 'Koreksi disetujui')}
                          className="rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white"
                        >
                          Setujui Koreksi
                        </button>
                        <button
                          type="button"
                          onClick={() => hrisReviewCorrection(c.id, 'REJECTED', 'Ditolak')}
                          className="rounded-lg border border-rose-500/40 px-3 py-1 font-bold text-rose-600"
                        >
                          Tolak
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                <PaginationBar
                  currentPage={safePage}
                  totalItems={corrections.length}
                  pageSize={pageSize}
                  onPageChange={setCorrPage}
                  itemLabel="koreksi"
                />
              </div>
                );
              })()
            )}
          </ReShoesCard>
        </div>
      )}

      {/* TAB 7: DENDA & SETORAN KAS DAPUR */}
      {tab === 'PENALTIES' && (
        <ReShoesCard className="space-y-3">
          <SectionHeader
            title="Kontrol Denda Keterlambatan / Alpa & Setoran ke Kas Dapur"
            subtitle="Denda tidak memotong payroll komisi. Pembayaran denda yang disetor otomatis mencatat kredit ATTENDANCE_PENALTY_ALLOCATION ke Kas Dapur."
          />
          {(state.attendancePenalties || []).length === 0 ? (
            <EmptyStateCard title="Belum ada denda tercatat" subtitle="Denda keterlambatan atau alpa akan muncul di sini." />
          ) : (
            (() => {
              const penalties = state.attendancePenalties || [];
              const pageSize = 6;
              const safePage = Math.min(Math.max(1, penaltyPage), Math.max(1, Math.ceil(penalties.length / pageSize)));
              return (
            <div className="space-y-2">
              {penalties.slice((safePage - 1) * pageSize, safePage * pageSize).map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-default)] p-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">{p.memberName}</span>
                      <span className="font-mono-num text-[var(--text-muted)]">{p.attendanceDate}</span>
                      <StatusBadge
                        label={PENALTY_STATUS_LABELS[p.status]}
                        tone={
                          p.status === 'COLLECTED' || p.status === 'RECONCILED' || p.status === 'WAIVED'
                            ? 'success'
                            : p.status === 'DISPUTED'
                            ? 'error'
                            : 'warning'
                        }
                      />
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {p.penaltyReason} ({p.lateMinutes} mnt · v{p.rateVersion} {p.schemeUsed}) • Tagihan:{' '}
                      <strong className="font-mono-num text-[var(--text-primary)]">{formatRupiah(p.finalAmountRp)}</strong>
                    </div>
                    {p.disputeReason && (
                      <div className="text-[11px] text-rose-600 dark:text-rose-400">Keberatan Staf: {p.disputeReason}</div>
                    )}
                    {p.kasDapurTransactionId && (
                      <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                        Tautan Kas Dapur ID: {p.kasDapurTransactionId}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {isOwner && p.status !== 'COLLECTED' && p.status !== 'RECONCILED' && p.status !== 'WAIVED' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPenaltyReviewTarget(p);
                          setPenaltyAdjustRp(p.finalAmountRp);
                          setPenaltyReviewNotes('');
                        }}
                        className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
                      >
                        Review / Bebaskan
                      </button>
                    )}
                    {(p.status === 'DETECTED' || p.status === 'APPROVED' || p.status === 'PENDING_REVIEW') &&
                      p.finalAmountRp > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCollectTarget(p);
                            setCollectNotes('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white"
                        >
                          <Coins className="h-3.5 w-3.5" /> Setor ke Kas Dapur
                        </button>
                      )}
                  </div>
                </div>
              ))}
              <PaginationBar
                currentPage={safePage}
                totalItems={penalties.length}
                pageSize={pageSize}
                onPageChange={setPenaltyPage}
                itemLabel="denda"
              />
            </div>
              );
            })()
          )}
        </ReShoesCard>
      )}

      {/* TAB 8: PENGATURAN & TUTUP BULAN */}
      {tab === 'SETTINGS_LOCK' && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <ReShoesCard className="space-y-3 lg:col-span-7">
            <SectionHeader
              title="Pengaturan Lokasi GPS, Shift Standar & Skema Denda"
              subtitle={isOwner ? 'Perubahan tarif denda mencatat versi baru agar histori lama tetap konsisten.' : 'Mode baca saja (hanya Owner dapat mengubah kebijakan).'}
              action={<Settings2 className="h-4 w-4 text-[var(--text-muted)]" />}
            />

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold">Latitude Bengkel</label>
                <NumericInput
                  allowDecimal
                  allowNegative
                  disabled={!isOwner}
                  value={draftSettings.officeLatitude}
                  onChange={(v) => setDraftSettings((s) => ({ ...s, officeLatitude: v }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Longitude Bengkel</label>
                <NumericInput
                  allowDecimal
                  allowNegative
                  disabled={!isOwner}
                  value={draftSettings.officeLongitude}
                  onChange={(v) => setDraftSettings((s) => ({ ...s, officeLongitude: v }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Radius Izin (Meter)</label>
                <NumericInput
                  disabled={!isOwner}
                  value={draftSettings.allowedRadiusMeters}
                  onChange={(v) => setDraftSettings((s) => ({ ...s, allowedRadiusMeters: v }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Toleransi Telat (Menit)</label>
                <NumericInput
                  disabled={!isOwner}
                  value={draftSettings.lateGraceMinutes}
                  onChange={(v) => setDraftSettings((s) => ({ ...s, lateGraceMinutes: v }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Skema Denda Keterlambatan</label>
                <select
                  disabled={!isOwner}
                  value={draftSettings.penaltySchemeType}
                  onChange={(e) => setDraftSettings((s) => ({ ...s, penaltySchemeType: e.target.value as PenaltySchemeType }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                >
                  <option value="TIERED">Tiered (Bertingkat per durasi telat)</option>
                  <option value="PER_MINUTE">Per Menit</option>
                  <option value="FLAT_PER_LATE">Flat Per Kejadian Telat</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Denda Alpa Tanpa Keterangan (Rp)</label>
                <NumericInput
                  disabled={!isOwner}
                  value={draftSettings.absentPenaltyPerDayRp}
                  onChange={(v) => setDraftSettings((s) => ({ ...s, absentPenaltyPerDayRp: v }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Plafon Denda Maks / Hari (Rp)</label>
                <NumericInput
                  disabled={!isOwner}
                  value={draftSettings.maxDailyLatePenaltyRp}
                  onChange={(v) => setDraftSettings((s) => ({ ...s, maxDailyLatePenaltyRp: v }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Plafon Denda Maks / Bulan (Rp)</label>
                <NumericInput
                  disabled={!isOwner}
                  value={draftSettings.maxMonthlyTotalPenaltyRp}
                  onChange={(v) => setDraftSettings((s) => ({ ...s, maxMonthlyTotalPenaltyRp: v }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
              </div>
            </div>

            {isOwner && (
              <div className="space-y-2 border-t border-[var(--border-default)] pt-3 text-xs">
                <input
                  type="text"
                  placeholder="Alasan perubahan pengaturan/tarif (tercatat di audit log)..."
                  value={rateChangeReason}
                  onChange={(e) => setRateChangeReason(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await hrisUpdateSettings({
                      ...draftSettings,
                      changeReason: rateChangeReason.trim() || 'Pembaruan kebijakan HRIS oleh Owner',
                    });
                    setRateChangeReason('');
                  }}
                  className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
                >
                  Simpan Pengaturan HRIS (Aktif v{settings.activeRateVersion})
                </button>
              </div>
            )}
          </ReShoesCard>

          <ReShoesCard className="space-y-3 lg:col-span-5">
            <SectionHeader
              title={`Tutup & Kunci Bulan Absensi (${monthKey})`}
              subtitle="Memastikan tidak ada potensi alpa, izin pending, atau sengketa denda sebelum bulan dikunci."
              action={<Lock className="h-4 w-4 text-[var(--text-muted)]" />}
            />

            <div className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3 text-xs">
              <div className="flex justify-between">
                <span>Status Bulan {monthKey}:</span>
                <StatusBadge label={existingLock?.status === 'LOCKED' ? 'TERKUNCI' : 'TERBUKA'} tone={existingLock?.status === 'LOCKED' ? 'success' : 'info'} />
              </div>
              <div className="flex justify-between">
                <span>Hadir / Telat / Alpa / Izin:</span>
                <span className="font-mono-num font-bold">
                  {previewLockSummary.totalPresentDays}H / {previewLockSummary.totalLateDays}T / {previewLockSummary.totalAbsentDays}A / {previewLockSummary.totalLeaveDays}I
                </span>
              </div>
              <div className="flex justify-between">
                <span>Denda Terbentuk / Terkumpul:</span>
                <span className="font-mono-num font-bold">
                  {formatRupiah(previewLockSummary.totalPenaltiesDetectedRp)} / {formatRupiah(previewLockSummary.totalPenaltiesCollectedRp)}
                </span>
              </div>
            </div>

            {!lockEligibility.allowed ? (
              <div className="space-y-1.5 rounded-xl border border-rose-500/40 bg-rose-500/5 p-3 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-rose-600 dark:text-rose-400">
                  <AlertTriangle className="h-4 w-4" />
                  Tutup Bulan Diblokir (Selesaikan Item Berikut):
                </div>
                <ul className="list-disc pl-4 text-[11px] text-[var(--text-secondary)] space-y-1">
                  {lockEligibility.blockers.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
            ) : existingLock?.status === 'LOCKED' ? (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                <div className="flex items-center gap-1.5 font-bold">
                  <ShieldCheck className="h-4 w-4" /> Rekap Bulan {monthKey} Sudah Dikunci
                </div>
                {existingLock.lockedByName && <div className="mt-1 text-[11px]">Oleh: {existingLock.lockedByName}</div>}
              </div>
            ) : (
              isOwner && (
                <div className="space-y-2 text-xs">
                  <input
                    type="text"
                    placeholder="Catatan penutupan bulan (opsional)..."
                    value={lockNotes}
                    onChange={(e) => setLockNotes(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() => hrisLockMonth(monthKey, lockNotes.trim() || undefined)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 font-bold text-white"
                  >
                    <Lock className="h-4 w-4" /> TUTUP & KUNCI BULAN {monthKey}
                  </button>
                </div>
              )
            )}
          </ReShoesCard>
        </div>
      )}

      {/* Verify / Override Attendance Modal */}
      <ModalDialog
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        title="Verifikasi / Ubah Status Kehadiran"
        subtitle={verifyTarget ? `${verifyTarget.memberName} · ${verifyTarget.attendanceDate}` : undefined}
      >
        {verifyTarget && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-2.5">
              GPS: {GPS_STATUS_LABELS[verifyTarget.checkInGpsStatus]} • Jarak {verifyTarget.checkInDistanceM ?? '-'}m
            </div>
            <div>
              <label className="mb-1 block font-semibold">Pilih Status Final</label>
              <select
                value={overrideStatus}
                onChange={(e) => setOverrideStatus(e.target.value as AttendanceStatus)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              >
                <option value="PRESENT">Hadir Tepat Waktu</option>
                <option value="LATE">Terlambat</option>
                <option value="LEAVE_PERMIT">Izin</option>
                <option value="SICK">Sakit</option>
                <option value="ABSENT_WITHOUT_NOTICE">Alpa Tanpa Keterangan</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Catatan Verifikasi</label>
              <input
                type="text"
                value={verifyNotes}
                onChange={(e) => setVerifyNotes(e.target.value)}
                placeholder="Alasan persetujuan GPS atau perubahan status..."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={async () => {
                  await hrisVerifyAttendance(verifyTarget.id, { decision: 'APPROVE_GPS', notes: verifyNotes });
                  setVerifyTarget(null);
                }}
                className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 font-bold text-emerald-700 dark:text-emerald-300"
              >
                Setujui Lokasi GPS Saja
              </button>
              <button
                type="button"
                onClick={async () => {
                  await hrisVerifyAttendance(verifyTarget.id, {
                    decision: 'OVERRIDE_STATUS',
                    newStatus: overrideStatus,
                    notes: verifyNotes,
                  });
                  setVerifyTarget(null);
                }}
                className="rounded-xl bg-[var(--primary)] px-3 py-2 font-bold text-[var(--text-inverted)]"
              >
                Terapkan Status Dipilih
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Penalty Review Modal (Owner) */}
      <ModalDialog
        open={Boolean(penaltyReviewTarget)}
        onClose={() => setPenaltyReviewTarget(null)}
        title="Keputusan Owner atas Denda"
        subtitle={
          penaltyReviewTarget
            ? `${penaltyReviewTarget.memberName} (${penaltyReviewTarget.attendanceDate}) • Awal ${formatRupiah(penaltyReviewTarget.calculatedAmountRp)}`
            : undefined
        }
      >
        {penaltyReviewTarget && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-semibold">Nominal Penyesuaian (jika Adjust)</label>
              <NumericInput
                value={penaltyAdjustRp}
                onChange={setPenaltyAdjustRp}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Catatan Keputusan</label>
              <input
                type="text"
                value={penaltyReviewNotes}
                onChange={(e) => setPenaltyReviewNotes(e.target.value)}
                placeholder="Misal: Hujan deras / toleransi Owner..."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  await hrisReviewPenalty(penaltyReviewTarget.id, { decision: 'WAIVE', notes: penaltyReviewNotes || 'Dibebaskan Owner' });
                  setPenaltyReviewTarget(null);
                }}
                className="rounded-xl bg-emerald-600 px-3 py-2 font-bold text-white"
              >
                Bebaskan (Rp0)
              </button>
              <button
                type="button"
                onClick={async () => {
                  await hrisReviewPenalty(penaltyReviewTarget.id, {
                    decision: 'ADJUST',
                    adjustedAmountRp: penaltyAdjustRp,
                    notes: penaltyReviewNotes,
                  });
                  setPenaltyReviewTarget(null);
                }}
                className="rounded-xl border border-[var(--border-default)] px-3 py-2 font-bold"
              >
                Sesuaikan Nominal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await hrisReviewPenalty(penaltyReviewTarget.id, { decision: 'APPROVE', notes: penaltyReviewNotes });
                  setPenaltyReviewTarget(null);
                }}
                className="rounded-xl bg-[var(--primary)] px-3 py-2 font-bold text-[var(--text-inverted)]"
              >
                Tetapkan Berlaku
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Collect Penalty to Kas Dapur Modal */}
      <ModalDialog
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        title="Catat Setoran Denda ke Kas Dapur"
        subtitle={
          collectTarget
            ? `${collectTarget.memberName} · ${formatRupiah(collectTarget.finalAmountRp)} (Otomatis Kredit Kas Dapur)`
            : undefined
        }
      >
        {collectTarget && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-semibold">Metode Penyetoran</label>
              <select
                value={collectMethod}
                onChange={(e) => setCollectMethod(e.target.value as PenaltyPaymentMethod)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              >
                <option value="CASH_TO_KAS_DAPUR">Tunai Langsung ke Kas Dapur</option>
                <option value="TRANSFER_TO_KAS_DAPUR">Transfer ke Rekening Kas Dapur</option>
                <option value="DIRECT_OWNER_SETTLEMENT">Diserahkan ke Owner lalu Masuk Kas Dapur</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Catatan Penerimaan</label>
              <input
                type="text"
                value={collectNotes}
                onChange={(e) => setCollectNotes(e.target.value)}
                placeholder="Misal: Diterima tunai oleh Admin"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCollectTarget(null)}
                className="rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await hrisCollectPenaltyToKasDapur(collectTarget.id, {
                    paymentMethod: collectMethod,
                    notes: collectNotes.trim() || undefined,
                  });
                  setCollectTarget(null);
                }}
                className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white"
              >
                Konfirmasi Setor ke Kas Dapur
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
