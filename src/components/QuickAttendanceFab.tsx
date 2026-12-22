import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  RefreshCw,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import { useReShoes } from '../store/ReShoesContext';
import { ModalDialog, StatusBadge } from './SharedComponents';
import {
  createDefaultAttendanceSettings,
  evaluateGpsVerification,
  formatDateYmd,
  resolveScheduleForMemberOnDate,
} from '../domain/hrisAttendanceEngine';
import {
  ATTENDANCE_STATUS_LABELS,
  GPS_STATUS_LABELS,
} from '../types/models';
import {
  captureDeviceGpsPosition,
  getDeviceGpsStatus,
  hasAndroidLocationSettingsShortcut,
  openAndroidLocationSettings,
  requestAndroidLocationPermissions,
  type LiveGpsCaptureResult,
} from '../services/deviceGps';
import { formatDateTime } from '../utils/formatters';

const INITIAL_GPS: LiveGpsCaptureResult = {
  status: 'IDLE',
  latitude: null,
  longitude: null,
  accuracyMeters: null,
  isMockFlag: false,
  errorMessage: null,
  capturedAt: null,
};

export const QuickAttendanceFab: React.FC = () => {
  const {
    state,
    activeMember,
    currentScreen,
    setCurrentScreen,
    hrisCheckIn,
    hrisCheckOut,
  } = useReShoes();

  const [modalOpen, setModalOpen] = useState(false);
  const [gps, setGps] = useState<LiveGpsCaptureResult>(INITIAL_GPS);
  const [notes, setNotes] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [canOpenAndroidSettings, setCanOpenAndroidSettings] = useState(false);

  const settings = useMemo(
    () => state.attendanceSettings || createDefaultAttendanceSettings(),
    [state.attendanceSettings],
  );

  const todayStr = formatDateYmd(nowMs);

  const todayRecord = useMemo(
    () =>
      (state.attendanceRecords || []).find(
        (r) => r.memberId === activeMember?.id && r.attendanceDate === todayStr,
      ) || null,
    [state.attendanceRecords, activeMember?.id, todayStr],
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

  const refreshGps = useCallback(async (requestPermissionIfNeeded = false) => {
    setNowMs(Date.now());
    setCanOpenAndroidSettings(hasAndroidLocationSettingsShortcut());
    const status = await getDeviceGpsStatus();

    if (status.isNativeAndroid && status.isGpsEnabled === false) {
      setGps({
        status: 'GPS_DISABLED',
        latitude: null,
        longitude: null,
        accuracyMeters: null,
        isMockFlag: false,
        errorMessage: 'GPS perangkat Anda sedang nonaktif. Aktifkan Lokasi/GPS terlebih dahulu untuk absensi.',
        capturedAt: Date.now(),
      });
      return;
    }

    if (requestPermissionIfNeeded && status.isNativeAndroid && status.hasPermission === false) {
      requestAndroidLocationPermissions();
    }

    setGps((prev) => ({ ...prev, status: 'LOCATING', errorMessage: null }));
    const res = await captureDeviceGpsPosition(12_000);
    setGps(res);
  }, []);

  // Quietly verify GPS status when entering the initial dashboard page
  useEffect(() => {
    if (!activeMember || currentScreen !== 'dashboard') return;
    const timer = window.setTimeout(() => {
      void refreshGps(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeMember, currentScreen, refreshGps]);

  // Automatically re-check GPS when user returns from Android Location Settings or switches back to the app
  useEffect(() => {
    if (!activeMember || currentScreen !== 'dashboard') return;
    const handleResume = () => {
      void refreshGps(false);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshGps(false);
      }
    };
    window.addEventListener('reshoes:app-resume', handleResume);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('reshoes:app-resume', handleResume);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [activeMember, currentScreen, refreshGps]);

  if (!activeMember || currentScreen !== 'dashboard') {
    return null;
  }

  const hasCheckedIn = Boolean(todayRecord?.checkInTime);
  const hasCheckedOut = Boolean(todayRecord?.checkOutTime);
  const canCheckOutNow = hasCheckedIn && !hasCheckedOut && settings.allowCheckOut;
  const isCompletedToday = hasCheckedIn && (hasCheckedOut || !settings.allowCheckOut);
  const gpsReady = gps.status === 'READY' && gps.latitude != null && gps.longitude != null;
  const needsOutOfRadiusNote =
    !hasCheckedIn && gpsReady && gpsPreview.gpsStatus === 'OUT_OF_RADIUS' && settings.allowOutOfRadiusWithNote;

  const canSubmitCheckIn =
    !busyAction &&
    gpsReady &&
    !gpsPreview.isBlocked &&
    (!needsOutOfRadiusNote || notes.trim().length > 0);

  const canSubmitCheckOut = !busyAction && gpsReady;

  const handleOpenModal = () => {
    setModalOpen(true);
    void refreshGps(true);
  };

  const handleEnableGpsClick = () => {
    const opened = openAndroidLocationSettings();
    if (!opened) {
      void refreshGps(true);
    }
  };

  const handleCheckIn = async () => {
    if (!gpsReady) {
      void refreshGps(true);
      return;
    }
    setBusyAction(true);
    try {
      const res = await hrisCheckIn({
        latitude: gps.latitude,
        longitude: gps.longitude,
        accuracyMeters: gps.accuracyMeters,
        isMockFlag: gps.isMockFlag,
        notes: notes.trim() || null,
        deviceId: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 80) : null,
        clientTimestampMs: Date.now(),
      });
      if (res.ok) {
        setNotes('');
        setModalOpen(false);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleCheckOut = async () => {
    if (!gpsReady) {
      void refreshGps(true);
      return;
    }
    setBusyAction(true);
    try {
      const res = await hrisCheckOut({
        latitude: gps.latitude,
        longitude: gps.longitude,
        accuracyMeters: gps.accuracyMeters,
        isMockFlag: gps.isMockFlag,
        notes: notes.trim() || null,
        deviceId: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 80) : null,
      });
      if (res.ok) {
        setNotes('');
        setModalOpen(false);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const gpsChipLabel =
    gps.status === 'READY'
      ? gps.accuracyMeters != null
        ? `GPS Aktif • ±${Math.round(gps.accuracyMeters)}m`
        : 'GPS Aktif'
      : gps.status === 'LOCATING'
        ? 'Cek GPS...'
        : gps.status === 'GPS_DISABLED'
          ? 'GPS Mati'
          : gps.status === 'PERMISSION_DENIED'
            ? 'Izin Ditolak'
            : 'GPS Belum Siap';

  const gpsDotClass =
    gps.status === 'READY'
      ? 'bg-emerald-400'
      : gps.status === 'LOCATING'
        ? 'bg-sky-400 animate-pulse'
        : 'bg-amber-400';

  return (
    <>
      {/* Static pinned quick attendance trigger on the initial home screen */}
      <div className="rn-fab-enter no-print fixed bottom-[calc(3.6rem+env(safe-area-inset-bottom))] left-2.5 right-2.5 z-30 lg:bottom-6 lg:left-auto lg:right-6 lg:w-auto">
        <button
          type="button"
          data-rn-haptic="medium"
          onClick={handleOpenModal}
          className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left shadow-xl transition-transform active:scale-[0.99] lg:min-w-[270px] ${
            isCompletedToday
              ? 'border-emerald-500/40 bg-[#031827] text-white hover:bg-[#06243a]'
              : canCheckOutNow
                ? 'border-[#F5C744]/60 bg-[#031827] text-white hover:bg-[#06243a]'
                : gpsReady
                  ? 'border-emerald-400/50 bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border-amber-400/60 bg-[#031827] text-white hover:bg-[#06243a]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                isCompletedToday
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : canCheckOutNow
                    ? 'bg-[#F5C744]/20 text-[#F5C744]'
                    : gpsReady
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {isCompletedToday ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : canCheckOutNow ? (
                <LogOut className="h-5 w-5" />
              ) : gpsReady ? (
                <LogIn className="h-5 w-5" />
              ) : (
                <MapPin className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-extrabold tracking-tight sm:text-sm">
                {isCompletedToday
                  ? 'Absensi Hari Ini Lengkap'
                  : canCheckOutNow
                    ? 'Absen Pulang GPS'
                    : 'Absen Masuk GPS'}
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-semibold opacity-95">
                <span className={`h-2 w-2 shrink-0 rounded-full ${gpsDotClass}`} />
                <span className="truncate">{gpsChipLabel}</span>
              </div>
            </div>
          </div>

          <span
            className={`shrink-0 rounded-xl px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide ${
              isCompletedToday
                ? 'bg-emerald-500/20 text-emerald-200'
                : canCheckOutNow
                  ? 'bg-[#F5C744] text-[#031827]'
                  : gpsReady
                    ? 'bg-white text-emerald-700'
                    : 'bg-amber-400 text-[#031827]'
            }`}
          >
            {isCompletedToday
              ? 'Lihat'
              : canCheckOutNow
                ? 'Pulang'
                : gpsReady
                  ? 'Absen'
                  : 'Aktifkan'}
          </span>
        </button>
      </div>

      {/* Quick Attendance + Mandatory GPS Verification Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          isCompletedToday
            ? 'Status Absensi Hari Ini'
            : canCheckOutNow
              ? 'Absen Pulang dengan Verifikasi GPS'
              : 'Absen Masuk dengan Verifikasi GPS'
        }
        subtitle={`${todayStr} • ${mySchedule ? `${mySchedule.name} (${mySchedule.startTime}–${mySchedule.endTime})` : 'Shift Reguler'}`}
      >
        <div className="space-y-3 text-xs">
          {/* Mandatory GPS Status Panel */}
          <div
            className={`space-y-2 rounded-xl border p-3 ${
              gpsReady
                ? 'border-emerald-500/35 bg-emerald-500/5'
                : gps.status === 'LOCATING'
                  ? 'border-sky-500/35 bg-sky-500/5'
                  : 'border-amber-500/45 bg-amber-500/10'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
                <Navigation className={`h-4 w-4 ${gpsReady ? 'text-emerald-500' : 'text-amber-500'}`} />
                <span>Status GPS Perangkat</span>
              </div>
              <div className="flex items-center gap-1.5">
                <StatusBadge
                  label={
                    gpsReady
                      ? GPS_STATUS_LABELS[gpsPreview.gpsStatus]
                      : gps.status === 'LOCATING'
                        ? 'Mencari...'
                        : gps.status === 'GPS_DISABLED'
                          ? 'GPS Nonaktif'
                          : gps.status === 'PERMISSION_DENIED'
                            ? 'Izin Ditolak'
                            : 'Menunggu GPS'
                  }
                  tone={
                    gpsReady
                      ? gpsPreview.gpsStatus === 'VALID'
                        ? 'success'
                        : gpsPreview.gpsStatus === 'MOCK_LOCATION'
                          ? 'error'
                          : 'warning'
                      : 'warning'
                  }
                />
                <button
                  type="button"
                  onClick={() => void refreshGps(true)}
                  disabled={gps.status === 'LOCATING'}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1 text-[10px] font-bold hover:bg-[var(--surface-secondary)] disabled:opacity-60"
                  title="Cek ulang sinyal GPS"
                >
                  <RefreshCw className={`h-3 w-3 ${gps.status === 'LOCATING' ? 'animate-spin' : ''}`} />
                  Cek
                </button>
              </div>
            </div>

            {gpsReady ? (
              <div className="grid grid-cols-1 gap-1 text-[11px] text-[var(--text-secondary)] sm:grid-cols-3">
                <div>
                  Koordinat:{' '}
                  <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                    {gps.latitude?.toFixed(5)}, {gps.longitude?.toFixed(5)}
                  </span>
                </div>
                <div>
                  Jarak:{' '}
                  <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                    {gpsPreview.distanceMeters ?? '-'} m
                  </span>{' '}
                  (maks {settings.allowedRadiusMeters} m)
                </div>
                <div>
                  Akurasi:{' '}
                  <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                    ±{Math.round(gps.accuracyMeters ?? 0)} m
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-start gap-2 text-[11px] leading-snug text-amber-800 dark:text-amber-300">
                  {gps.status === 'PERMISSION_DENIED' ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span>
                    {gps.errorMessage ||
                      (gps.status === 'LOCATING'
                        ? 'Sedang mengunci sinyal lokasi GPS perangkat Anda...'
                        : 'Pastikan GPS/Lokasi perangkat aktif sebelum melakukan absensi.')}
                  </span>
                </div>

                {gps.status !== 'LOCATING' && (
                  <div className="flex flex-wrap gap-2">
                    {canOpenAndroidSettings && (
                      <button
                        type="button"
                        onClick={handleEnableGpsClick}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700"
                      >
                        <Settings className="h-3.5 w-3.5" />
                        Buka Pengaturan GPS
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void refreshGps(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Cek Ulang GPS
                    </button>
                  </div>
                )}
              </div>
            )}

            {gpsReady && gpsPreview.suspicionReasons.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                {gpsPreview.suspicionReasons.join(' ')}
              </div>
            )}
          </div>

          {/* Today Attendance Info & Primary Action */}
          {todayRecord?.checkInTime && (
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--text-primary)]">
                  Check-In: {formatDateTime(todayRecord.checkInTime)}
                </span>
                <StatusBadge
                  label={ATTENDANCE_STATUS_LABELS[todayRecord.attendanceStatus]}
                  tone={todayRecord.attendanceStatus === 'PRESENT' ? 'success' : 'warning'}
                />
              </div>
              {todayRecord.checkOutTime && (
                <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Check-Out: {formatDateTime(todayRecord.checkOutTime)}
                </div>
              )}
            </div>
          )}

          {!isCompletedToday && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                  {needsOutOfRadiusNote
                    ? 'Alasan di Luar Radius (Wajib)'
                    : canCheckOutNow
                      ? 'Catatan Pulang (Opsional)'
                      : 'Catatan Masuk (Opsional)'}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    needsOutOfRadiusNote
                      ? 'Contoh: Sedang antar sepatu / beli bahan...'
                      : 'Catatan tambahan singkat...'
                  }
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
              </div>

              {!hasCheckedIn ? (
                <button
                  type="button"
                  disabled={!canSubmitCheckIn}
                  onClick={() => void handleCheckIn()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <LogIn className="h-4 w-4" />
                  {busyAction
                    ? 'Menyimpan Absen Masuk...'
                    : !gpsReady
                      ? 'Aktifkan GPS untuk Absen Masuk'
                      : 'ABSEN MASUK SEKARANG'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canSubmitCheckOut}
                  onClick={() => void handleCheckOut()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-3 text-sm font-extrabold text-[var(--text-inverted)] shadow-sm hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" />
                  {busyAction
                    ? 'Menyimpan Absen Pulang...'
                    : !gpsReady
                      ? 'Aktifkan GPS untuk Absen Pulang'
                      : 'ABSEN PULANG SEKARANG'}
                </button>
              )}

              {!hasCheckedIn && gpsReady && gpsPreview.isBlocked && (
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                  Check-in di luar radius diblokir kebijakan Owner. Dekati workshop lalu cek ulang GPS.
                </p>
              )}
            </>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-[var(--border-default)] pt-2.5">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setCurrentScreen('absensi_saya');
              }}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--primary)] hover:underline"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Buka Halaman Absensi Lengkap
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-3 py-1.5 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
            >
              Tutup
            </button>
          </div>
        </div>
      </ModalDialog>
    </>
  );
};
