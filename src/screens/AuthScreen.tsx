import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Crown,
  MapPin,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { WORKSHOP_CLOUD_CONSTANTS } from '../data/masterData';
import {
  captureDeviceGpsPosition,
  getDeviceGpsStatus,
  hasAndroidLocationSettingsShortcut,
  openAndroidLocationSettings,
  requestAndroidLocationPermissions,
  type DeviceGpsStatusResult,
  type LiveGpsCaptureResult,
} from '../services/deviceGps';
import { useReShoes } from '../store/ReShoesContext';
import type { AppScreenId } from '../types/models';

const GoogleGIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

export const AuthScreen: React.FC = () => {
  const {
    state,
    toasts,
    showToast,
    dismissToast,
    connectedGmail,
    connectAndLoginWithGmail,
    disconnectGmailAccount,
    setAppearanceMode,
    isStandaloneApp,
    serverUrl,
    defaultApkServerUrl,
    setServerUrl,
    resetServerUrlToDefault,
    testServerConnection,
    connectionStatus,
    needsCloudRestore,
    cloudPreview,
  } = useReShoes();

  const [submittingMode, setSubmittingMode] = useState<'STAFF' | 'OWNER' | 'ATTENDANCE' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Live GPS detection state for Attendance button & active GPS notification
  const [gpsLive, setGpsLive] = useState<LiveGpsCaptureResult>({
    status: 'LOCATING',
    latitude: null,
    longitude: null,
    accuracyMeters: null,
    isMockFlag: false,
    errorMessage: null,
    capturedAt: null,
  });
  const [gpsStatus, setGpsStatus] = useState<DeviceGpsStatusResult | null>(null);
  const gpsNotifiedActiveRef = useRef(false);

  // Collapsible APK server config (kept tucked away so initial page stays clean)
  const [showApkServerPanel, setShowApkServerPanel] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(serverUrl);
  const [testingConn, setTestingConn] = useState(false);
  const [connTestResult, setConnTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const displayedMembers =
    needsCloudRestore && cloudPreview?.members && cloudPreview.members.length > 0
      ? cloudPreview.members
      : state.members;
  const activeMembers = displayedMembers.filter((m) => m.active);
  const ownerMember =
    activeMembers.find((m) => m.role === 'OWNER') ??
    displayedMembers.find((m) => m.role === 'OWNER');
  const ownerEmail = (ownerMember?.email || WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL).toLowerCase();

  const connectedEmailLower = connectedGmail.email?.trim().toLowerCase() ?? '';
  const matchedMember = useMemo(
    () =>
      connectedEmailLower
        ? activeMembers.find((m) => m.email.trim().toLowerCase() === connectedEmailLower) ?? null
        : null,
    [activeMembers, connectedEmailLower]
  );

  const displayPersonName =
    matchedMember?.displayName ||
    connectedGmail.displayName ||
    (connectedEmailLower ? connectedGmail.email : null) ||
    ownerMember?.displayName ||
    'Rio Pratama';

  const refreshGpsStatus = useCallback(
    async (notifyWhenReady = false) => {
      setGpsLive((prev) => ({ ...prev, status: 'LOCATING', errorMessage: null }));
      const [deviceStatus, pos] = await Promise.all([
        getDeviceGpsStatus().catch(() => null),
        captureDeviceGpsPosition(9_000),
      ]);
      if (deviceStatus) setGpsStatus(deviceStatus);
      setGpsLive(pos);
      if (pos.status === 'READY' && (notifyWhenReady || !gpsNotifiedActiveRef.current)) {
        gpsNotifiedActiveRef.current = true;
        showToast(
          `Notif GPS Aktif — Lokasi siap untuk absensi${pos.accuracyMeters ? ` (±${Math.round(pos.accuracyMeters)} m)` : ''}.`,
          'success'
        );
      } else if (pos.status !== 'READY') {
        gpsNotifiedActiveRef.current = false;
      }
      return pos;
    },
    [showToast]
  );

  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      void refreshGpsStatus(false);
    }, 0);
    const onResume = () => {
      void refreshGpsStatus(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshGpsStatus(false);
      }
    };
    window.addEventListener('reshoes:app-resume', onResume);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(initialTimer);
      window.removeEventListener('reshoes:app-resume', onResume);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshGpsStatus]);

  const handleActivateGps = async () => {
    if (hasAndroidLocationSettingsShortcut()) {
      if (gpsStatus?.hasPermission === false || gpsLive.status === 'PERMISSION_DENIED') {
        requestAndroidLocationPermissions();
      } else {
        openAndroidLocationSettings();
      }
    }
    const res = await refreshGpsStatus(true);
    if (res.status !== 'READY') {
      showToast(res.errorMessage || 'Aktifkan GPS perangkat agar absensi dapat diproses.', 'warning');
    }
  };

  const handleLogin = async (
    mode: 'STAFF' | 'OWNER' | 'ATTENDANCE',
    forcePickAccount: boolean,
    nextScreen?: AppScreenId
  ) => {
    setFormError(null);
    setSubmittingMode(mode);
    if (mode === 'ATTENDANCE') {
      if (gpsLive.status === 'READY') {
        showToast(
          `Notif GPS Aktif${gpsLive.accuracyMeters ? ` (±${Math.round(gpsLive.accuracyMeters)} m)` : ''} — Membuka halaman absensi.`,
          'success'
        );
      } else {
        void refreshGpsStatus(true);
      }
    }
    const res = await connectAndLoginWithGmail(forcePickAccount, nextScreen ? { nextScreen } : undefined);
    setSubmittingMode(null);
    if (!res.ok) {
      setFormError(res.error ?? 'Gagal masuk menggunakan akun Gmail.');
    }
  };

  const isBusy = submittingMode !== null;
  const isGpsReady = gpsLive.status === 'READY';
  const isGpsLocating = gpsLive.status === 'LOCATING';
  const isGpsOff =
    gpsLive.status === 'GPS_DISABLED' ||
    gpsLive.status === 'PERMISSION_DENIED' ||
    gpsStatus?.isGpsEnabled === false;

  const isDark =
    state.appearanceMode === 'dark' ||
    (state.appearanceMode === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] px-5 py-6 text-[var(--text-primary)]">
      {/* Live Toast Notifications (also visible before login) */}
      {toasts.length > 0 && (
        <div className="no-print fixed left-4 right-4 top-4 z-50 mx-auto flex max-w-sm flex-col gap-1.5 sm:left-auto sm:right-4 sm:mx-0 sm:w-80">
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              aria-live="polite"
              className={`rn-toast-enter flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold leading-snug shadow-lg ${
                t.tone === 'success'
                  ? 'border-[var(--success)]/35 bg-[var(--success-bg)] text-[var(--success)]'
                  : t.tone === 'error'
                    ? 'border-[var(--error)]/35 bg-[var(--error-bg)] text-[var(--error)]'
                    : t.tone === 'warning'
                      ? 'border-[var(--warning)]/35 bg-[var(--warning-bg)] text-[var(--warning)]'
                      : 'border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-primary)]'
              }`}
            >
              <span className="line-clamp-2">{t.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Tutup notifikasi"
                className="shrink-0 opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Subtle Corner Controls */}
      <div className="fixed right-4 top-4 z-30 flex items-center gap-2">
        {isStandaloneApp && (
          <button
            type="button"
            onClick={() => setShowApkServerPanel((prev) => !prev)}
            title="Pengaturan Server APK"
            aria-label="Pengaturan Server APK"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Settings className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setAppearanceMode(isDark ? 'light' : 'dark')}
          aria-label={isDark ? 'Ubah ke mode terang' : 'Ubah ke mode gelap'}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      {/* Empty Minimal Canvas: Name + 2 Entry Buttons + Attendance Button (with Active GPS Notification) */}
      <main className="flex w-full max-w-xs flex-col items-center space-y-6">
        {/* NAMA */}
        <div className="rn-stagger-1 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            {state.settings.shopName || 'ReShoes Banjarbaru'}
          </h1>
          <p className="mt-1 text-sm font-semibold text-[var(--text-secondary)]">
            {displayPersonName}
          </p>
        </div>

        {formError && (
          <div
            role="alert"
            className="rn-toast-enter w-full rounded-xl border border-[var(--error)]/30 bg-[var(--error-bg)] px-3.5 py-2.5 text-center text-xs font-medium text-[var(--error)]"
          >
            {formError}
          </div>
        )}

        {/* DUA TOMBOL MASUK KE APLIKASI */}
        <div className="rn-stagger-2 w-full space-y-2.5">
          <button
            type="button"
            data-rn-haptic="medium"
            disabled={isBusy || connectedGmail.checking}
            onClick={() => void handleLogin('STAFF', !connectedGmail.connected)}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-4 py-3 text-sm font-bold text-[var(--text-inverted)] hover:bg-[var(--primary-hover)] disabled:opacity-60"
          >
            <GoogleGIcon className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {submittingMode === 'STAFF'
                ? 'Memproses Masuk...'
                : connectedGmail.connected && connectedEmailLower
                  ? `Masuk (${matchedMember?.displayName || connectedGmail.email})`
                  : 'Masuk ke Aplikasi'}
            </span>
          </button>

          <button
            type="button"
            data-rn-haptic="medium"
            disabled={isBusy || connectedGmail.checking}
            onClick={() => void handleLogin('OWNER', connectedEmailLower !== ownerEmail)}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#E5B339]/55 bg-[#E5B339]/15 px-4 py-3 text-sm font-bold text-[var(--text-primary)] hover:bg-[#E5B339]/25 disabled:opacity-60"
          >
            {connectedEmailLower === ownerEmail ? (
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#E5B339]" />
            ) : (
              <Crown className="h-4 w-4 shrink-0 text-[#E5B339]" />
            )}
            <span>
              {submittingMode === 'OWNER' ? 'Membuka Akses Owner...' : 'Masuk sebagai Owner'}
            </span>
          </button>

          {connectedGmail.connected && (
            <div className="flex items-center justify-between px-1 pt-0.5 text-[11px] text-[var(--text-muted)]">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleLogin('STAFF', true)}
                className="font-semibold text-[var(--text-secondary)] underline-offset-2 hover:underline"
              >
                Ganti akun
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setFormError(null);
                  void disconnectGmailAccount();
                }}
                className="font-medium hover:text-[var(--text-primary)]"
              >
                Putus akun
              </button>
            </div>
          )}
        </div>

        {/* TOMBOL ABSENSI + NOTIF GPS AKTIF */}
        <div className="rn-stagger-3 w-full space-y-2 border-t border-[var(--divider-subtle)] pt-4">
          <div
            role="status"
            aria-live="polite"
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors duration-200 ${
              isGpsReady
                ? 'border-[var(--success)]/35 bg-[var(--success-bg)]/60 text-[var(--success)]'
                : isGpsLocating
                  ? 'border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)]'
                  : 'border-[var(--warning)]/40 bg-[var(--warning-bg)]/65 text-[var(--warning)]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              {isGpsReady ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <MapPin className="h-4 w-4 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="truncate font-bold">
                  {isGpsReady
                    ? 'Notif GPS Aktif'
                    : isGpsLocating
                      ? 'Memeriksa GPS...'
                      : isGpsOff
                        ? 'GPS Belum Aktif'
                        : 'GPS Belum Siap'}
                </div>
                <div className="truncate text-[11px] opacity-85">
                  {isGpsReady
                    ? `Siap absen${gpsLive.accuracyMeters ? ` · ±${Math.round(gpsLive.accuracyMeters)} m` : ''}`
                    : isGpsLocating
                      ? 'Mencari koordinat...'
                      : 'Aktifkan lokasi untuk absen'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleActivateGps()}
              title="Periksa status GPS"
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-current/25 px-2.5 text-[11px] font-bold hover:bg-black/5 dark:hover:bg-white/5"
            >
              <RefreshCw className={`h-3 w-3 ${isGpsLocating ? 'animate-spin' : ''}`} />
              <span>{isGpsReady ? 'Cek' : 'Aktifkan'}</span>
            </button>
          </div>

          <button
            type="button"
            data-rn-haptic="medium"
            disabled={isBusy || connectedGmail.checking}
            onClick={() => void handleLogin('ATTENDANCE', !connectedGmail.connected, 'absensi_saya')}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[var(--border-strong)] bg-[var(--surface-primary)] px-4 py-3 text-sm font-bold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-60"
          >
            <Clock className="h-4 w-4 shrink-0 text-[var(--brand-gold)]" />
            <span>
              {submittingMode === 'ATTENDANCE' ? 'Membuka Absensi...' : 'Absensi Kehadiran'}
            </span>
          </button>
        </div>

        {/* Collapsible APK Server Config (only shown if toggled on native APK) */}
        {isStandaloneApp && showApkServerPanel && (
          <div className="w-full space-y-2.5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4 text-xs shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--text-primary)]">Server Workshop (APK)</span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {connectionStatus === 'online' ? 'Terhubung' : 'Offline'}
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Default: <span className="font-mono-num">{defaultApkServerUrl}</span>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const saved = setServerUrl(serverUrlDraft);
                setServerUrlDraft(saved);
                setTestingConn(true);
                const res = await testServerConnection(saved);
                setTestingConn(false);
                setConnTestResult(
                  res.ok
                    ? { ok: true, text: `Terhubung (${res.latencyMs ?? 0} ms)` }
                    : { ok: false, text: res.error ?? 'Gagal terhubung.' }
                );
              }}
              className="space-y-2"
            >
              <input
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={serverUrlDraft}
                onChange={(e) => setServerUrlDraft(e.target.value)}
                placeholder="https://reshoesbanjarbaru.ai.studio"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={testingConn}
                  onClick={async () => {
                    const resetUrl = resetServerUrlToDefault();
                    setServerUrlDraft(resetUrl);
                    setTestingConn(true);
                    const res = await testServerConnection(resetUrl);
                    setTestingConn(false);
                    setConnTestResult(
                      res.ok
                        ? { ok: true, text: `Terhubung (${res.latencyMs ?? 0} ms)` }
                        : { ok: false, text: res.error ?? 'Gagal terhubung.' }
                    );
                  }}
                  className="flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-semibold"
                >
                  Default
                </button>
                <button
                  type="submit"
                  disabled={testingConn}
                  className="flex-1 rounded-xl bg-[var(--primary)] px-3 py-2 font-bold text-[var(--text-inverted)]"
                >
                  {testingConn ? 'Menguji...' : 'Simpan'}
                </button>
              </div>
            </form>
            {connTestResult && (
              <div
                className={`text-[11px] font-semibold ${
                  connTestResult.ok ? 'text-[var(--success)]' : 'text-[var(--error)]'
                }`}
              >
                {connTestResult.text}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
