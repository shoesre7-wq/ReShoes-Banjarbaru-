import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  LogIn,
  LogOut,
  RefreshCw,
  CalendarDays,
  FileText,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Clock,
  Send,
  Settings,
} from 'lucide-react';
import {
  captureDeviceGpsPosition,
  hasAndroidLocationSettingsShortcut,
  openAndroidLocationSettings,
  requestAndroidLocationPermissions,
  type LiveGpsCaptureResult,
} from '../services/deviceGps';
import { useReShoes } from '../store/ReShoesContext';
import { CheckMorph, LocationPinPulse } from '../components/InteractiveUiEffects';
import {
  CompactTabBar,
  EmptyStateCard,
  KpiMetricCard,
  ModalDialog,
  PaginationBar,
  ReShoesCard,
  ResponsiveDataView,
  SectionHeader,
  StatusBadge,
  type BadgeTone,
} from '../components/SharedComponents';
import {
  ATTENDANCE_STATUS_LABELS,
  GPS_STATUS_LABELS,
  PENALTY_STATUS_LABELS,
  type AttendanceCorrectionType,
  type AttendancePenalty,
  type AttendanceRecord,
  type AttendanceStatus,
  type CalendarDayColor,
  type LeaveRequestType,
} from '../types/models';
import {
  evaluateGpsVerification,
  formatDateYmd,
  formatMonthKey,
  resolveCalendarDayColor,
  resolveScheduleForMemberOnDate,
} from '../domain/hrisAttendanceEngine';
import { formatDateTime, formatRupiah } from '../utils/formatters';

type LiveGpsState = LiveGpsCaptureResult;

const DAY_COLOR_CLASSES: Record<CalendarDayColor, string> = {
  GREEN: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40',
  YELLOW: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40',
  RED: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40',
  BLUE: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40',
  PURPLE: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/40',
  GRAY: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/25',
  ORANGE: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/40',
};

function statusTone(status: AttendanceStatus): BadgeTone {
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

export const AttendanceSelfServiceScreen: React.FC = () => {
  const {
    state,
    activeMember,
    hrisCheckIn,
    hrisCheckOut,
    hrisSubmitLeave,
    hrisSubmitCorrection,
    hrisDisputePenalty,
    fetchHrisKasOverview,
  } = useReShoes();

  const [monthKey, setMonthKey] = useState(() => formatMonthKey(Date.now()));
  const [subTab, setSubTab] = useState<'ABSENSI' | 'RIWAYAT' | 'KALENDER' | 'IZIN_KOREKSI' | 'DENDA'>('ABSENSI');
  const [leavePage, setLeavePage] = useState(1);
  const [corrPage, setCorrPage] = useState(1);
  const [penaltyPage, setPenaltyPage] = useState(1);
  const [gps, setGps] = useState<LiveGpsState>({
    status: 'IDLE',
    latitude: null,
    longitude: null,
    accuracyMeters: null,
    isMockFlag: false,
    errorMessage: null,
    capturedAt: null,
  });
  const [checkInNotes, setCheckInNotes] = useState('');
  const [checkOutNotes, setCheckOutNotes] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  // Leave Modal
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveType, setLeaveType] = useState<LeaveRequestType>('IZIN');
  const [leaveStart, setLeaveStart] = useState(() => formatDateYmd(Date.now()));
  const [leaveEnd, setLeaveEnd] = useState(() => formatDateYmd(Date.now()));
  const [leaveReason, setLeaveReason] = useState('');

  // Correction Modal
  const [corrModalOpen, setCorrModalOpen] = useState(false);
  const [corrTargetDate, setCorrTargetDate] = useState(() => formatDateYmd(Date.now()));
  const [corrType, setCorrType] = useState<AttendanceCorrectionType>('FORGOT_CHECK_IN');
  const [corrInTime, setCorrInTime] = useState('09:00');
  const [corrOutTime, setCorrOutTime] = useState('');
  const [corrReason, setCorrReason] = useState('');

  // Dispute Modal
  const [disputeTarget, setDisputeTarget] = useState<AttendancePenalty | null>(null);
  const [disputeReason, setDisputeReason] = useState('');

  const settings = state.attendanceSettings!;
  const [nowMs] = useState(() => Date.now());
  const todayStr = formatDateYmd(nowMs);

  const captureLiveGps = useCallback(() => {
    setGps((prev) => ({ ...prev, status: 'LOCATING', errorMessage: null }));
    void captureDeviceGpsPosition(12_000).then((res) => {
      setGps(res);
    });
  }, []);

  const canOpenAndroidGpsSettings = hasAndroidLocationSettingsShortcut();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      captureLiveGps();
    }, 0);
    const onResume = () => captureLiveGps();
    window.addEventListener('reshoes:app-resume', onResume);
    void fetchHrisKasOverview(monthKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('reshoes:app-resume', onResume);
    };
  }, [captureLiveGps, fetchHrisKasOverview, monthKey]);

  const gpsPreview = useMemo(
    () =>
      evaluateGpsVerification({
        latitude: gps.latitude,
        longitude: gps.longitude,
        accuracyMeters: gps.accuracyMeters,
        isMockFlag: gps.isMockFlag,
        capturedAtMs: gps.capturedAt ?? nowMs,
        settings,
      }),
    [gps, nowMs, settings],
  );

  const myRecords = useMemo(
    () =>
      (state.attendanceRecords || [])
        .filter((r) => r.memberId === activeMember?.id)
        .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate)),
    [state.attendanceRecords, activeMember?.id],
  );

  const todayRecord = useMemo(
    () => myRecords.find((r) => r.attendanceDate === todayStr) || null,
    [myRecords, todayStr],
  );

  const mySchedule = useMemo(() => {
    if (!activeMember) return null;
    return resolveScheduleForMemberOnDate({
      memberId: activeMember.id,
      dateYmd: todayStr,
      schedules: state.workSchedules || [],
      assignments: state.workScheduleAssignments || [],
      settings,
    });
  }, [activeMember, todayStr, state.workSchedules, state.workScheduleAssignments, settings]);

  const myLeaves = useMemo(
    () =>
      (state.attendanceLeaves || [])
        .filter((l) => l.memberId === activeMember?.id)
        .sort((a, b) => b.createdAt - a.createdAt),
    [state.attendanceLeaves, activeMember?.id],
  );

  const myCorrections = useMemo(
    () =>
      (state.attendanceCorrections || [])
        .filter((c) => c.memberId === activeMember?.id)
        .sort((a, b) => b.createdAt - a.createdAt),
    [state.attendanceCorrections, activeMember?.id],
  );

  const myPenalties = useMemo(
    () =>
      (state.attendancePenalties || [])
        .filter((p) => p.memberId === activeMember?.id)
        .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate)),
    [state.attendancePenalties, activeMember?.id],
  );

  const myMonthSummary = useMemo(() => {
    const mRecs = myRecords.filter((r) => r.attendanceDate.startsWith(monthKey));
    const mPens = myPenalties.filter((p) => p.attendanceDate.startsWith(monthKey));
    return {
      present: mRecs.filter((r) => r.attendanceStatus === 'PRESENT').length,
      late: mRecs.filter((r) => r.attendanceStatus === 'LATE').length,
      absent: mRecs.filter((r) => r.attendanceStatus === 'ABSENT_WITHOUT_NOTICE').length,
      leave: mRecs.filter(
        (r) => r.attendanceStatus === 'LEAVE_PERMIT' || r.attendanceStatus === 'SICK' || r.attendanceStatus === 'ANNUAL_LEAVE',
      ).length,
      activePenaltyRp: mPens
        .filter((p) => p.status !== 'WAIVED' && p.status !== 'COLLECTED' && p.status !== 'RECONCILED')
        .reduce((s, p) => s + p.finalAmountRp, 0),
    };
  }, [myRecords, myPenalties, monthKey]);

  const calendarDays = useMemo(() => {
    const [yStr, mStr] = monthKey.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const totalDays = new Date(year, month, 0).getDate();
    const list: Array<{
      day: number;
      dateYmd: string;
      status: AttendanceStatus | null;
      color: CalendarDayColor;
      label: string;
    }> = [];

    for (let day = 1; day <= totalDays; day += 1) {
      const dateYmd = `${monthKey}-${String(day).padStart(2, '0')}`;
      const rec = myRecords.find((r) => r.attendanceDate === dateYmd);
      const holiday = (state.holidayCalendar || []).find((h) => h.holidayDate === dateYmd && h.isWorkshopClosed);
      const dow = new Date(`${dateYmd}T00:00:00`).getDay();
      const sched = activeMember
        ? resolveScheduleForMemberOnDate({
            memberId: activeMember.id,
            dateYmd,
            schedules: state.workSchedules || [],
            assignments: state.workScheduleAssignments || [],
            settings,
          })
        : null;

      let status: AttendanceStatus | null = rec?.attendanceStatus ?? null;
      if (!status) {
        if (holiday) status = 'PUBLIC_HOLIDAY';
        else if (sched && !sched.workingDays.includes(dow)) status = 'WEEKLY_OFF';
      }

      const needsAttention = Boolean(rec && rec.approvalStatus === 'PENDING');
      const color = status ? resolveCalendarDayColor(status, needsAttention) : 'GRAY';
      const label = status ? ATTENDANCE_STATUS_LABELS[status] : dateYmd <= todayStr ? 'Belum Ada Catatan' : 'Terjadwal';
      list.push({ day, dateYmd, status, color, label });
    }
    return list;
  }, [monthKey, myRecords, state.holidayCalendar, state.workSchedules, state.workScheduleAssignments, activeMember, settings, todayStr]);

  const handleCheckIn = async () => {
    setBusyAction(true);
    try {
      const res = await hrisCheckIn({
        latitude: gps.latitude,
        longitude: gps.longitude,
        accuracyMeters: gps.accuracyMeters,
        isMockFlag: gps.isMockFlag,
        notes: checkInNotes.trim() || null,
        deviceId: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 80) : null,
        clientTimestampMs: Date.now(),
      });
      if (res.ok) {
        setCheckInNotes('');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleCheckOut = async () => {
    setBusyAction(true);
    try {
      const res = await hrisCheckOut({
        latitude: gps.latitude,
        longitude: gps.longitude,
        accuracyMeters: gps.accuracyMeters,
        isMockFlag: gps.isMockFlag,
        notes: checkOutNotes.trim() || null,
        deviceId: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 80) : null,
      });
      if (res.ok) {
        setCheckOutNotes('');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveReason.trim()) return;
    setBusyAction(true);
    try {
      const res = await hrisSubmitLeave({
        leaveType,
        startDate: leaveStart,
        endDate: leaveEnd,
        reason: leaveReason.trim(),
      });
      if (res.ok) {
        setLeaveModalOpen(false);
        setLeaveReason('');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corrReason.trim()) return;
    setBusyAction(true);
    try {
      const matched = myRecords.find((r) => r.attendanceDate === corrTargetDate);
      const res = await hrisSubmitCorrection({
        attendanceId: matched?.id ?? null,
        targetDate: corrTargetDate,
        correctionType: corrType,
        requestedCheckInTime: corrInTime || null,
        requestedCheckOutTime: corrOutTime || null,
        reason: corrReason.trim(),
      });
      if (res.ok) {
        setCorrModalOpen(false);
        setCorrReason('');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeTarget || !disputeReason.trim()) return;
    setBusyAction(true);
    try {
      const res = await hrisDisputePenalty(disputeTarget.id, disputeReason.trim());
      if (res.ok) {
        setDisputeTarget(null);
        setDisputeReason('');
      }
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <CompactTabBar
            ariaLabel="Tab absensi pribadi"
            activeTab={subTab}
            onChange={setSubTab}
            tabs={[
              { id: 'ABSENSI', label: 'Check-In GPS' },
              { id: 'RIWAYAT', label: 'Riwayat Absen', count: myRecords.length },
              { id: 'KALENDER', label: 'Kalender 7-Warna' },
              { id: 'IZIN_KOREKSI', label: 'Izin & Koreksi', count: myLeaves.length + myCorrections.length },
              { id: 'DENDA', label: 'Denda Saya', count: myPenalties.length },
            ]}
          />
        </div>

        <input
          type="month"
          value={monthKey}
          onChange={(e) => setMonthKey(e.target.value)}
          className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
        />
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KpiMetricCard
          title="Hadir Tepat Waktu"
          value={`${myMonthSummary.present} hari`}
          subtitle={`Periode ${monthKey}`}
          accent="success"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Terlambat / Alpa"
          value={`${myMonthSummary.late}T / ${myMonthSummary.absent}A`}
          subtitle={`Izin & Sakit: ${myMonthSummary.leave} hari`}
          accent={myMonthSummary.absent > 0 ? 'error' : myMonthSummary.late > 0 ? 'warning' : 'neutral'}
          icon={<Clock className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Denda Belum Selesai"
          value={formatRupiah(myMonthSummary.activePenaltyRp)}
          subtitle="Terpisah total dari komisi sepatu"
          accent={myMonthSummary.activePenaltyRp > 0 ? 'warning' : 'success'}
          icon={<AlertTriangle className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Status GPS Sekarang"
          value={
            gpsPreview.distanceMeters != null
              ? `${Math.round(gpsPreview.distanceMeters)} m`
              : gps.status === 'LOCATING'
              ? 'Mencari...'
              : 'Tidak Terbaca'
          }
          subtitle={GPS_STATUS_LABELS[gpsPreview.gpsStatus]}
          accent={gpsPreview.gpsStatus === 'VALID' ? 'success' : 'warning'}
          icon={<MapPin className="h-4 w-4" />}
        />
      </div>

      {subTab === 'ABSENSI' && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <ReShoesCard className="space-y-3 lg:col-span-7">
            <SectionHeader
              title="Presensi Hari Ini & Verifikasi GPS"
              subtitle={`${todayStr} • ${mySchedule ? `${mySchedule.name} (${mySchedule.startTime}–${mySchedule.endTime}, toleransi ${mySchedule.graceMinutes} mnt)` : 'Shift Reguler'}`}
              action={
                <button
                  type="button"
                  onClick={captureLiveGps}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${gps.status === 'LOCATING' ? 'animate-spin' : ''}`} />
                  Refresh GPS
                </button>
              }
            />

            {/* Live GPS Box */}
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/60 p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <LocationPinPulse
                    ready={gps.status === 'READY' && gpsPreview.gpsStatus === 'VALID'}
                    locating={gps.status === 'LOCATING'}
                    size="sm"
                  />
                  <span className="font-bold text-[var(--text-primary)]">Sinyal Lokasi Perangkat</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckMorph
                    checked={gps.status === 'READY' && gpsPreview.gpsStatus === 'VALID'}
                    size={16}
                    accent="emerald"
                  />
                  <StatusBadge
                    label={GPS_STATUS_LABELS[gpsPreview.gpsStatus]}
                    tone={gpsPreview.gpsStatus === 'VALID' ? 'success' : gpsPreview.gpsStatus === 'MOCK_LOCATION' ? 'error' : 'warning'}
                  />
                </div>
              </div>
              {gps.status === 'READY' && gps.latitude != null && gps.longitude != null ? (
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-3 text-[11px] text-[var(--text-secondary)]">
                  <div>
                    Koordinat: <span className="font-mono-num font-semibold text-[var(--text-primary)]">{gps.latitude.toFixed(5)}, {gps.longitude.toFixed(5)}</span>
                  </div>
                  <div>
                    Jarak ke Bengkel: <span className="font-mono-num font-semibold text-[var(--text-primary)]">{gpsPreview.distanceMeters ?? '-'} m</span> (maks {settings.allowedRadiusMeters} m)
                  </div>
                  <div>
                    Akurasi GPS: <span className="font-mono-num font-semibold text-[var(--text-primary)]">±{Math.round(gps.accuracyMeters || 0)} m</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">
                    {gps.errorMessage || 'Menunggu pembacaan koordinat GPS perangkat...'}
                  </p>
                  {gps.status !== 'LOCATING' && (
                    <div className="flex flex-wrap gap-2">
                      {canOpenAndroidGpsSettings && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!openAndroidLocationSettings()) captureLiveGps();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
                        >
                          <Settings className="h-3.5 w-3.5" />
                          Buka Pengaturan GPS
                        </button>
                      )}
                      {gps.status === 'PERMISSION_DENIED' && (
                        <button
                          type="button"
                          onClick={() => {
                            requestAndroidLocationPermissions();
                            captureLiveGps();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-primary)]"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          Izinkan Lokasi
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
              {gpsPreview.suspicionReasons.length > 0 && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                  {gpsPreview.suspicionReasons.join(' ')}
                </div>
              )}
            </div>

            {!todayRecord?.checkInTime ? (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">
                    Catatan Check-In {gpsPreview.gpsStatus === 'OUT_OF_RADIUS' ? '(Wajib diisi jika di luar radius)' : '(Opsional)'}
                  </label>
                  <input
                    type="text"
                    value={checkInNotes}
                    onChange={(e) => setCheckInNotes(e.target.value)}
                    placeholder="Contoh: Sudah di meja kerja / kurir antar bahan..."
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </div>
                <button
                  type="button"
                  disabled={busyAction || gps.status !== 'READY' || gpsPreview.isBlocked}
                  onClick={handleCheckIn}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <LogIn className="h-4 w-4" />
                  {busyAction
                    ? 'Memproses Absen Masuk...'
                    : gps.status !== 'READY'
                      ? 'Aktifkan GPS untuk Absen Masuk'
                      : 'ABSEN MASUK SEKARANG'}
                </button>
                {gps.status !== 'READY' && gps.status !== 'LOCATING' && (
                  <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                    GPS wajib aktif dan terbaca sebelum tombol Absen Masuk dapat digunakan.
                  </p>
                )}
                {gps.status === 'READY' && gpsPreview.isBlocked && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    Check-in di luar radius diblokir oleh kebijakan Owner. Dekati lokasi workshop lalu Refresh GPS.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[var(--text-primary)]">
                      Check-In Tercatat: {formatDateTime(todayRecord.checkInTime)}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {todayRecord.lateMinutes > 0
                        ? `Terlambat ${todayRecord.lateMinutes} menit (setelah toleransi ${todayRecord.graceMinutesApplied} mnt)`
                        : 'Tepat waktu'}
                    </div>
                  </div>
                  <StatusBadge
                    label={ATTENDANCE_STATUS_LABELS[todayRecord.attendanceStatus]}
                    tone={statusTone(todayRecord.attendanceStatus)}
                  />
                </div>

                {settings.allowCheckOut && !todayRecord.checkOutTime ? (
                  <div className="space-y-2 border-t border-[var(--border-default)] pt-3">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                      <span>Absen Pulang Bersifat Opsional (tidak akan dianggap alpa jika terlewat)</span>
                      <StatusBadge label="BELUM CHECK-OUT" tone="neutral" />
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={checkOutNotes}
                        onChange={(e) => setCheckOutNotes(e.target.value)}
                        placeholder="Catatan pulang opsional..."
                        className="flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs text-[var(--text-primary)]"
                      />
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={handleCheckOut}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)] hover:opacity-90 disabled:opacity-50"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        ABSEN PULANG
                      </button>
                    </div>
                  </div>
                ) : todayRecord.checkOutTime ? (
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    Check-Out Tercatat: {formatDateTime(todayRecord.checkOutTime)}
                  </div>
                ) : null}
              </div>
            )}
          </ReShoesCard>

          <ReShoesCard className="space-y-3 lg:col-span-5">
            <SectionHeader title="Aksi Cepat Staf" subtitle="Ajukan izin/sakit/cuti atau koreksi jika ada kendala absen" />
            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => setLeaveModalOpen(true)}
                className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3 text-left hover:border-[var(--border-strong)]"
              >
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">Ajukan Izin / Sakit / Cuti</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">Sinkron otomatis ke kalender & mencegah label alpa</div>
                </div>
                <CalendarDays className="h-4 w-4 text-sky-500" />
              </button>

              <button
                type="button"
                onClick={() => setCorrModalOpen(true)}
                className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3 text-left hover:border-[var(--border-strong)]"
              >
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">Ajukan Koreksi Absensi</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">Lupa check-in, kendala GPS, atau jam masuk salah</div>
                </div>
                <FileText className="h-4 w-4 text-amber-500" />
              </button>

              <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3 text-[11px] text-[var(--text-secondary)]">
                <strong className="text-[var(--text-primary)]">Catatan Fair-Payroll ReShoes:</strong> Denda keterlambatan tidak pernah memotong upah komisi per pasang sepatu Anda secara otomatis.
              </div>
            </div>
          </ReShoesCard>

        </div>
      )}

      {subTab === 'RIWAYAT' && (
        <ReShoesCard className="space-y-3">
          <SectionHeader title="Riwayat Kehadiran Saya" subtitle="Daftar check-in, check-out, dan status verifikasi GPS pribadi" />
          <ResponsiveDataView<AttendanceRecord>
            data={myRecords}
            defaultPageSize={5}
            itemLabel="riwayat absen"
            columns={[
              {
                key: 'date',
                header: 'Tanggal',
                render: (r) => <span className="font-mono-num font-semibold">{r.attendanceDate}</span>,
              },
              {
                key: 'in',
                header: 'Masuk / Pulang',
                render: (r) => (
                  <div className="text-[11px]">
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
                    <StatusBadge label={ATTENDANCE_STATUS_LABELS[r.attendanceStatus]} tone={statusTone(r.attendanceStatus)} />
                    {r.lateMinutes > 0 && <span className="font-mono-num text-[11px] text-amber-600">+{r.lateMinutes}m</span>}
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
                      tone={r.checkInGpsStatus === 'VALID' ? 'success' : 'warning'}
                    />
                    {r.checkInDistanceM != null && (
                      <div className="font-mono-num text-[var(--text-muted)]">Jarak {Math.round(r.checkInDistanceM)}m</div>
                    )}
                  </div>
                ),
              },
            ]}
            renderMobileCard={(r) => (
              <ReShoesCard className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono-num text-xs font-bold">{r.attendanceDate}</span>
                  <StatusBadge label={ATTENDANCE_STATUS_LABELS[r.attendanceStatus]} tone={statusTone(r.attendanceStatus)} />
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Masuk: {r.checkInTime ? formatDateTime(r.checkInTime) : '-'} • GPS: {GPS_STATUS_LABELS[r.checkInGpsStatus]}
                </div>
              </ReShoesCard>
            )}
            emptyState={
              <EmptyStateCard
                title="Belum ada riwayat absensi"
                subtitle="Tekan tombol ABSEN MASUK di tab Check-In GPS untuk memulai pencatatan kehadiran hari ini."
              />
            }
          />
        </ReShoesCard>
      )}

      {subTab === 'KALENDER' && (
        <ReShoesCard className="space-y-3">
          <SectionHeader
            title={`Kalender Kehadiran 7-Warna (${monthKey})`}
            subtitle="Hijau=Hadir, Kuning=Telat, Merah=Alpa, Biru=Izin/Cuti, Ungu=Sakit, Abu=Libur, Oranye=Perlu Review"
          />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7">
            {calendarDays.map((d) => (
              <div key={d.dateYmd} className={`rounded-xl border p-2.5 text-xs ${DAY_COLOR_CLASSES[d.color]}`}>
                <div className="flex items-center justify-between">
                  <span className="font-mono-num text-sm font-bold">{d.day}</span>
                  <span className="text-[10px] font-bold uppercase">{d.color}</span>
                </div>
                <div className="mt-1 truncate text-[11px] font-medium">{d.label}</div>
              </div>
            ))}
          </div>
        </ReShoesCard>
      )}

      {subTab === 'IZIN_KOREKSI' && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <ReShoesCard className="space-y-3">
            <SectionHeader
              title="Pengajuan Izin, Sakit & Cuti Saya"
              action={
                <button
                  type="button"
                  onClick={() => setLeaveModalOpen(true)}
                  className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)]"
                >
                  + Ajukan Izin/Cuti
                </button>
              }
            />
            {myLeaves.length === 0 ? (
              <EmptyStateCard title="Belum ada pengajuan izin/cuti" subtitle="Gunakan tombol di atas untuk mengajukan izin atau cuti." />
            ) : (() => {
              const pageSize = 4;
              const safePage = Math.min(Math.max(1, leavePage), Math.max(1, Math.ceil(myLeaves.length / pageSize)));
              const slice = myLeaves.slice((safePage - 1) * pageSize, safePage * pageSize);
              return (
                <>
                  <div className="space-y-2">
                    {slice.map((lv) => (
                      <div key={lv.id} className="rounded-xl border border-[var(--border-default)] p-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[var(--text-primary)]">
                            {lv.leaveType} ({lv.startDate} s/d {lv.endDate} · {lv.totalDays} hr)
                          </span>
                          <StatusBadge
                            label={lv.status}
                            tone={lv.status === 'APPROVED' ? 'success' : lv.status === 'REJECTED' ? 'error' : 'warning'}
                          />
                        </div>
                        <p className="text-[var(--text-secondary)]">{lv.reason}</p>
                        {lv.reviewNotes && <p className="text-[11px] text-[var(--text-muted)]">Catatan: {lv.reviewNotes}</p>}
                      </div>
                    ))}
                  </div>
                  <PaginationBar
                    currentPage={safePage}
                    totalItems={myLeaves.length}
                    pageSize={pageSize}
                    onPageChange={setLeavePage}
                    itemLabel="izin"
                  />
                </>
              );
            })()}
          </ReShoesCard>

          <ReShoesCard className="space-y-3">
            <SectionHeader
              title="Pengajuan Koreksi Absensi Saya"
              action={
                <button
                  type="button"
                  onClick={() => setCorrModalOpen(true)}
                  className="rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)]"
                >
                  + Ajukan Koreksi
                </button>
              }
            />
            {myCorrections.length === 0 ? (
              <EmptyStateCard title="Belum ada koreksi absensi" subtitle="Ajukan koreksi jika lupa check-in atau sinyal GPS bermasalah." />
            ) : (() => {
              const pageSize = 4;
              const safePage = Math.min(Math.max(1, corrPage), Math.max(1, Math.ceil(myCorrections.length / pageSize)));
              const slice = myCorrections.slice((safePage - 1) * pageSize, safePage * pageSize);
              return (
                <>
                  <div className="space-y-2">
                    {slice.map((c) => (
                      <div key={c.id} className="rounded-xl border border-[var(--border-default)] p-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[var(--text-primary)]">
                            {c.targetDate} · {c.correctionType}
                          </span>
                          <StatusBadge
                            label={c.status}
                            tone={c.status === 'APPROVED' ? 'success' : c.status === 'REJECTED' ? 'error' : 'warning'}
                          />
                        </div>
                        <p className="text-[var(--text-secondary)]">{c.reason}</p>
                        {c.reviewNotes && <p className="text-[11px] text-[var(--text-muted)]">Review: {c.reviewNotes}</p>}
                      </div>
                    ))}
                  </div>
                  <PaginationBar
                    currentPage={safePage}
                    totalItems={myCorrections.length}
                    pageSize={pageSize}
                    onPageChange={setCorrPage}
                    itemLabel="koreksi"
                  />
                </>
              );
            })()}
          </ReShoesCard>
        </div>
      )}

      {subTab === 'DENDA' && (
        <ReShoesCard className="space-y-3">
          <SectionHeader
            title="Daftar Denda Keterlambatan & Keberatan Saya"
            subtitle="Pembayaran denda disetor ke Kas Dapur dan TIDAK memotong gaji/komisi sepatu Anda"
          />
          {myPenalties.length === 0 ? (
            <EmptyStateCard title="Tidak ada catatan denda" subtitle="Pertahankan ketepatan waktu absen masuk Anda!" />
          ) : (() => {
            const pageSize = 4;
            const safePage = Math.min(Math.max(1, penaltyPage), Math.max(1, Math.ceil(myPenalties.length / pageSize)));
            const slice = myPenalties.slice((safePage - 1) * pageSize, safePage * pageSize);
            return (
              <>
                <div className="space-y-2">
                  {slice.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-default)] p-2.5 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num font-bold text-[var(--text-primary)]">{p.attendanceDate}</span>
                          <StatusBadge
                            label={PENALTY_STATUS_LABELS[p.status]}
                            tone={
                              p.status === 'WAIVED' || p.status === 'COLLECTED' || p.status === 'RECONCILED'
                                ? 'success'
                                : p.status === 'DISPUTED'
                                ? 'error'
                                : 'warning'
                            }
                          />
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Alasan: {p.penaltyReason} {p.lateMinutes > 0 ? `(${p.lateMinutes} mnt telat)` : ''} · Nominal:{' '}
                          <strong className="font-mono-num text-[var(--text-primary)]">{formatRupiah(p.finalAmountRp)}</strong>
                        </div>
                        {p.disputeReason && (
                          <div className="text-[11px] text-amber-600 dark:text-amber-400">Keberatan Anda: {p.disputeReason}</div>
                        )}
                        {p.waiveReason && (
                          <div className="text-[11px] text-emerald-600 dark:text-emerald-400">Catatan Owner: {p.waiveReason}</div>
                        )}
                      </div>
                      {(p.status === 'DETECTED' || p.status === 'PENDING_REVIEW' || p.status === 'APPROVED') && (
                        <button
                          type="button"
                          onClick={() => {
                            setDisputeTarget(p);
                            setDisputeReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-300"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Ajukan Keberatan
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <PaginationBar
                  currentPage={safePage}
                  totalItems={myPenalties.length}
                  pageSize={pageSize}
                  onPageChange={setPenaltyPage}
                  itemLabel="denda"
                />
              </>
            );
          })()}
        </ReShoesCard>
      )}

      {/* Leave Modal */}
      <ModalDialog
        open={leaveModalOpen}
        onClose={() => setLeaveModalOpen(false)}
        title="Ajukan Izin / Sakit / Cuti"
        subtitle="Pengajuan akan ditinjau Owner/Admin dan otomatis menyinkronkan kalender kehadiran."
      >
        <form onSubmit={handleSubmitLeave} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Jenis Pengajuan</label>
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value as LeaveRequestType)}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
            >
              <option value="IZIN">Izin Keperluan Pribadi</option>
              <option value="SAKIT">Sakit</option>
              <option value="CUTI_TAHUNAN">Cuti Tahunan</option>
              <option value="PULANG_CEPAT">Izin Pulang Cepat</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-semibold">Tanggal Mulai</label>
              <input
                type="date"
                value={leaveStart}
                onChange={(e) => setLeaveStart(e.target.value)}
                required
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Tanggal Selesai</label>
              <input
                type="date"
                value={leaveEnd}
                onChange={(e) => setLeaveEnd(e.target.value)}
                required
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Alasan Lengkap</label>
            <textarea
              rows={3}
              required
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              placeholder="Jelaskan alasan izin/sakit/cuti secara jelas..."
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLeaveModalOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busyAction}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
            >
              <Send className="h-3.5 w-3.5" />
              Kirim Pengajuan
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Correction Modal */}
      <ModalDialog
        open={corrModalOpen}
        onClose={() => setCorrModalOpen(false)}
        title="Ajukan Koreksi Absensi"
        subtitle="Gunakan jika lupa check-in, sinyal GPS error, atau perlu penyesuaian jam masuk/pulang."
      >
        <form onSubmit={handleSubmitCorrection} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-semibold">Tanggal Absensi</label>
              <input
                type="date"
                required
                value={corrTargetDate}
                onChange={(e) => setCorrTargetDate(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Tipe Koreksi</label>
              <select
                value={corrType}
                onChange={(e) => setCorrType(e.target.value as AttendanceCorrectionType)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              >
                <option value="FORGOT_CHECK_IN">Lupa Check-In</option>
                <option value="GPS_ISSUE">Kendala Sinyal GPS</option>
                <option value="WRONG_CHECK_IN_TIME">Jam Masuk Keliru</option>
                <option value="ADD_CHECK_OUT">Tambah Jam Pulang</option>
                <option value="STATUS_FIX">Perbaikan Status</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-semibold">Jam Masuk Diajukan (HH:mm)</label>
              <input
                type="time"
                value={corrInTime}
                onChange={(e) => setCorrInTime(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Jam Pulang Opsional (HH:mm)</label>
              <input
                type="time"
                value={corrOutTime}
                onChange={(e) => setCorrOutTime(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Alasan Koreksi</label>
            <textarea
              rows={3}
              required
              value={corrReason}
              onChange={(e) => setCorrReason(e.target.value)}
              placeholder="Contoh: HP mati baterai saat tiba di bengkel pukul 08:55..."
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCorrModalOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busyAction}
              className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
            >
              Kirim Koreksi
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Penalty Dispute Modal */}
      <ModalDialog
        open={Boolean(disputeTarget)}
        onClose={() => setDisputeTarget(null)}
        title="Ajukan Keberatan Denda"
        subtitle={
          disputeTarget
            ? `Tanggal ${disputeTarget.attendanceDate} • Nominal ${formatRupiah(disputeTarget.finalAmountRp)}`
            : undefined
        }
      >
        <form onSubmit={handleDispute} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Alasan Keberatan / Bukti Pendukung</label>
            <textarea
              rows={3}
              required
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Jelaskan alasan keterlambatan atau kendala teknis untuk dipertimbangkan Owner..."
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDisputeTarget(null)}
              className="rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busyAction}
              className="rounded-xl bg-amber-600 px-4 py-2 font-bold text-white"
            >
              Kirim Keberatan
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
