import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Crown,
  Mail,
  Monitor,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  UserCheck,
} from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstall';
import { ReShoesCard, StatusBadge } from '../components/SharedComponents';
import { WORKSHOP_CLOUD_CONSTANTS } from '../data/masterData';
import { isAndroidGoogleBridgeAvailable } from '../services/gmailAuth';
import { useReShoes } from '../store/ReShoesContext';
import { APP_ROLE_LABELS } from '../types/models';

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

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [serverUrlDraft, setServerUrlDraft] = useState(serverUrl);
  const [testingConn, setTestingConn] = useState(false);
  const [connTestResult, setConnTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const displayedMembers =
    needsCloudRestore && cloudPreview?.members && cloudPreview.members.length > 0
      ? cloudPreview.members
      : state.members;
  const displayedInvites =
    needsCloudRestore && cloudPreview?.invites && cloudPreview.invites.length > 0
      ? cloudPreview.invites
      : state.invites;

  const activeMembers = displayedMembers.filter((m) => m.active);
  const pendingInvites = displayedInvites.filter((inv) => inv.active && !inv.claimedByUid);
  const ownerMember =
    activeMembers.find((m) => m.role === 'OWNER') ??
    displayedMembers.find((m) => m.role === 'OWNER');
  const ownerEmail = (ownerMember?.email || WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL).toLowerCase();
  const usingNativePhoneBridge = isAndroidGoogleBridgeAvailable();

  const connectedEmailLower = connectedGmail.email?.toLowerCase() ?? '';
  const connectedIsRegistered = Boolean(
    connectedEmailLower &&
      (activeMembers.some((m) => m.email.trim().toLowerCase() === connectedEmailLower) ||
        pendingInvites.some((inv) => inv.email.trim().toLowerCase() === connectedEmailLower) ||
        Boolean(cloudPreview))
  );

  const handleGmailConnectAndLogin = async (forcePickAccount: boolean) => {
    setFormError(null);
    setSubmitting(true);
    const res = await connectAndLoginWithGmail(forcePickAccount);
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error ?? 'Gagal masuk menggunakan akun Gmail perangkat.');
    }
  };

  return (
    <div className="bg-grain-canvas min-h-screen bg-[var(--bg)] px-3 py-5 text-[var(--text-primary)] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Hero Brand Card */}
        <div className="bento-hero-glow relative overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[#101C28] text-white shadow-xl">
          <img
            src="/images/hero-workshop.jpg"
            alt="Workshop ReShoes Banjarbaru"
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover opacity-25"
          />
          <div className="relative z-10 flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-7">
            <div className="flex items-center gap-3.5">
              <img
                src="/images/reshoes-logo.png"
                alt="ReShoes Banjarbaru Logo"
                decoding="async"
                className="h-14 w-14 rounded-2xl border border-white/15 bg-[#101C28] object-cover shadow-md sm:h-16 sm:w-16"
              />
              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-[#FACC15]">
                  Workshop Operations &amp; Financial OS
                </div>
                <h1 className="mt-0.5 text-xl font-extrabold tracking-tight sm:text-3xl">
                  ReShoes Banjarbaru
                </h1>
                <p className="mt-1 text-xs text-slate-300 sm:text-sm">
                  Sistem produksi per-tahap, POS &amp; printer thermal langsung, QC, payroll teknisi, dan analitik Owner.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
              <PWAInstallButton variant="hero" />
              <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-black/30 p-1">
                {(
                  [
                    { mode: 'light', icon: <Sun className="h-3.5 w-3.5" />, label: 'Terang' },
                    { mode: 'dark', icon: <Moon className="h-3.5 w-3.5" />, label: 'Gelap' },
                    { mode: 'system', icon: <Monitor className="h-3.5 w-3.5" />, label: 'Sistem' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.mode}
                    type="button"
                    onClick={() => setAppearanceMode(item.mode)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                      state.appearanceMode === item.mode
                        ? 'bg-[#E5B339] text-[#101C28]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Connected Phone Gmail Login + Owner Unrestricted Access */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
          <ReShoesCard className="space-y-4 lg:col-span-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold">Login Wajib Terhubung Akun Gmail di HP</h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Hubungkan akun Gmail yang aktif di perangkat Anda untuk masuk ke workshop secara aman (tanpa PIN).
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-bold text-[var(--brand-gold)]">
                <Smartphone className="h-3.5 w-3.5" />
                {usingNativePhoneBridge ? 'Gmail HP Android' : 'Google Sign-In'}
              </span>
            </div>

            {/* Connection Status Box */}
            <div
              className={`rounded-2xl border p-3.5 text-xs ${
                connectedGmail.connected
                  ? 'border-[var(--success)]/40 bg-[var(--success-bg)]/50'
                  : 'border-[var(--border-default)] bg-[var(--surface-secondary)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm">
                    <GoogleGIcon className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 font-extrabold text-[var(--text-primary)]">
                      {connectedGmail.checking ? (
                        'Memeriksa koneksi Gmail perangkat...'
                      ) : connectedGmail.connected ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
                          <span>Akun Gmail Terhubung</span>
                        </>
                      ) : (
                        'Belum Terhubung ke Akun Gmail'
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {connectedGmail.connected && connectedGmail.email ? (
                        <span className="font-mono-num font-bold text-[var(--text-primary)]">
                          {connectedGmail.email}
                        </span>
                      ) : (
                        'Ketuk tombol di bawah untuk memilih & menghubungkan Gmail di HP Anda.'
                      )}
                    </div>
                  </div>
                </div>

                {connectedGmail.connected && (
                  <StatusBadge
                    label={connectedIsRegistered ? 'Terdaftar di Workshop' : 'Belum Diundang'}
                    tone={connectedIsRegistered ? 'success' : 'warning'}
                  />
                )}
              </div>
            </div>

            {needsCloudRestore && (
              <div className="rounded-xl border border-[var(--brand-gold)]/40 bg-[var(--brand-gold)]/10 px-3 py-2.5 text-xs text-[var(--text-primary)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[var(--brand-gold)]">Pemulihan Cloud Siap Dijalankan</span>
                  {cloudPreview && (
                    <StatusBadge
                      label={`Cloud: ${cloudPreview.ordersCount} order · ${cloudPreview.shoesCount} sepatu`}
                      tone="gold"
                    />
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  Server baru aktif kembali. Masuk menggunakan Gmail Owner (
                  <span className="font-mono-num font-semibold">{ownerEmail}</span>), Admin, atau Teknisi terdaftar untuk memulihkan data workshop &amp; antrean dari Single Source of Truth (Live Database Google Drive &amp; Server SSOT) secara otomatis.
                </p>
              </div>
            )}

            {formError && (
              <div className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-bg)] px-3 py-2 text-xs font-semibold text-[var(--error)]">
                {formError}
              </div>
            )}

            <div className="space-y-2.5">
              {connectedGmail.connected && connectedGmail.email ? (
                <>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleGmailConnectAndLogin(false)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-extrabold text-[var(--text-inverted)] hover:bg-[var(--primary-hover)] disabled:opacity-60"
                  >
                    <UserCheck className="h-4 w-4" />
                    {submitting
                      ? 'Memverifikasi Koneksi Gmail...'
                      : `Masuk dengan ${connectedGmail.email}`}
                  </button>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleGmailConnectAndLogin(true)}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-white px-3.5 py-2 text-xs font-bold text-[#1F2937] shadow-sm hover:bg-slate-50 disabled:opacity-60"
                    >
                      <GoogleGIcon className="h-4 w-4" />
                      Ganti / Pilih Akun Gmail Lain di HP
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setFormError(null);
                        void disconnectGmailAccount();
                      }}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Putus
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  disabled={submitting || connectedGmail.checking}
                  onClick={() => void handleGmailConnectAndLogin(true)}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-[#1F2937] shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-60"
                >
                  <GoogleGIcon className="h-5 w-5" />
                  <span>
                    {submitting
                      ? 'Menghubungkan Akun Gmail...'
                      : 'Hubungkan & Masuk dengan Akun Gmail'}
                  </span>
                </button>
              )}
            </div>
          </ReShoesCard>

          <ReShoesCard className="flex flex-col justify-between gap-4 border-[var(--brand-gold)]/40 bg-[var(--primary-tint)]/20 lg:col-span-2">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E5B339] text-[#101C28]">
                  <Crown className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold">Akses Penuh Owner</h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">Masuk semua user tanpa halangan</p>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Setelah terhubung dengan Gmail Owner (
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">{ownerEmail}</span>
                ), Owner dapat mengundang user via Gmail dan berpindah masuk ke seluruh akun Admin maupun Teknisi kapan saja.
              </p>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                void handleGmailConnectAndLogin(connectedEmailLower !== ownerEmail)
              }
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#E5B339] px-4 py-2.5 text-xs font-extrabold text-[#101C28] shadow-sm hover:opacity-95 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {connectedEmailLower === ownerEmail
                ? 'Masuk Langsung sebagai Owner'
                : 'Hubungkan Gmail Owner'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </ReShoesCard>
        </div>

        {/* Registered & Invited Email Directory (Informational) */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">Daftar Email Terdaftar &amp; Undangan Workshop</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Pastikan HP Anda terhubung ke salah satu akun Gmail di bawah ini saat login.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <StatusBadge label={`${activeMembers.length} Terdaftar`} tone="info" />
              {pendingInvites.length > 0 && (
                <StatusBadge label={`${pendingInvites.length} Undangan Baru`} tone="warning" />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeMembers.map((member) => {
              const isOwnerRole = member.role === 'OWNER';
              const isAdminRole = member.role === 'ADMIN' || member.role === 'QC_INSPECTOR';
              const isThisConnected =
                connectedEmailLower !== '' && member.email.trim().toLowerCase() === connectedEmailLower;
              return (
                <ReShoesCard
                  key={member.id}
                  onClick={() => void handleGmailConnectAndLogin(!isThisConnected)}
                  className={`flex flex-col justify-between gap-3 ${
                    isThisConnected
                      ? 'border-2 border-[var(--success)]/70 bg-[var(--success-bg)]/35'
                      : 'hover:bg-[var(--surface-secondary)]/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${
                          isOwnerRole
                            ? 'bg-[#E5B339] text-[#101C28]'
                            : isAdminRole
                              ? 'bg-[var(--info-bg)] text-[var(--info)]'
                              : 'bg-[var(--surface-secondary)] text-[var(--text-primary)]'
                        }`}
                      >
                        {member.slotCode}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[var(--text-primary)]">{member.displayName}</div>
                        <div className="truncate text-[11px] text-[var(--text-muted)]">{member.email}</div>
                      </div>
                    </div>
                    <StatusBadge
                      label={APP_ROLE_LABELS[member.role]}
                      tone={isOwnerRole ? 'gold' : isAdminRole ? 'info' : 'neutral'}
                    />
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--divider-subtle)] pt-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                        isThisConnected ? 'text-[var(--success)]' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      <Mail className="h-3 w-3" />
                      {isThisConnected ? 'Gmail Terhubung di HP' : 'Wajib Login Gmail'}
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--primary)]">
                      {isThisConnected ? 'Masuk' : 'Hubungkan'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </ReShoesCard>
              );
            })}

            {pendingInvites.map((inv) => {
              const isThisConnected =
                connectedEmailLower !== '' && inv.email.trim().toLowerCase() === connectedEmailLower;
              return (
                <ReShoesCard
                  key={inv.id}
                  onClick={() => void handleGmailConnectAndLogin(!isThisConnected)}
                  className="flex flex-col justify-between gap-3 border-[var(--brand-gold)]/40 bg-[var(--primary-tint)]/15 hover:bg-[var(--primary-tint)]/25"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--warning-bg)] text-xs font-extrabold text-[var(--warning)]">
                        {inv.slotCode}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[var(--text-primary)]">{inv.displayName}</div>
                        <div className="truncate text-[11px] text-[var(--text-muted)]">{inv.email}</div>
                      </div>
                    </div>
                    <StatusBadge label={APP_ROLE_LABELS[inv.role]} tone="warning" />
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--divider-subtle)] pt-2 text-xs">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--warning)]">
                      <Mail className="h-3 w-3" />
                      {isThisConnected ? 'Undangan Siap Diaktifkan' : 'Diundang Owner (Gmail)'}
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--primary)]">
                      {isThisConnected ? 'Aktivasi' : 'Hubungkan'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </ReShoesCard>
              );
            })}
          </div>
        </div>

        {/* Standalone APK Server Config */}
        {isStandaloneApp && (
          <ReShoesCard className="space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-extrabold">Koneksi Server Workshop (Mode APK)</span>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  Server bawaan Android: <span className="font-mono-num">{defaultApkServerUrl}</span>
                </div>
              </div>
              <StatusBadge
                label={
                  connectionStatus === 'online'
                    ? 'Terhubung'
                    : !serverUrl
                      ? 'Belum Diatur'
                      : connectionStatus === 'offline'
                        ? 'Offline'
                        : 'Menghubungkan'
                }
                tone={connectionStatus === 'online' ? 'success' : 'warning'}
              />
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
                    ? { ok: true, text: `Terhubung ke ${res.normalizedUrl || 'server'} (${res.latencyMs ?? 0} ms)` }
                    : { ok: false, text: res.error ?? 'Gagal terhubung ke server.' }
                );
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={serverUrlDraft}
                onChange={(e) => setServerUrlDraft(e.target.value)}
                placeholder="http://192.168.1.10:3000 atau https://server-anda.com"
                className="min-w-0 flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
              />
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
                      ? { ok: true, text: `Terhubung ke ${res.normalizedUrl || 'server'} (${res.latencyMs ?? 0} ms)` }
                      : { ok: false, text: res.error ?? 'Gagal terhubung ke server.' }
                  );
                }}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-semibold disabled:opacity-50"
              >
                Server Default
              </button>
              <button
                type="button"
                disabled={testingConn}
                onClick={async () => {
                  setTestingConn(true);
                  const res = await testServerConnection(serverUrlDraft);
                  setTestingConn(false);
                  if (res.normalizedUrl) {
                    setServerUrlDraft(res.normalizedUrl);
                  }
                  setConnTestResult(
                    res.ok
                      ? { ok: true, text: `Terhubung ke ${res.normalizedUrl || 'server'} (${res.latencyMs ?? 0} ms)` }
                      : { ok: false, text: res.error ?? 'Gagal terhubung ke server.' }
                  );
                }}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-semibold disabled:opacity-50"
              >
                {testingConn ? 'Menguji...' : 'Uji Koneksi'}
              </button>
              <button
                type="submit"
                disabled={testingConn}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-50"
              >
                Simpan Server
              </button>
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
          </ReShoesCard>
        )}

        <footer className="border-t border-[var(--divider-subtle)] pt-4 text-center text-[11px] text-[var(--text-muted)]">
          ReShoes Banjarbaru • Workshop Operations &amp; Financial OS • Created by{' '}
          <span className="font-semibold text-[var(--text-secondary)]">Rio Pratama</span>
        </footer>
      </div>
    </div>
  );
};
