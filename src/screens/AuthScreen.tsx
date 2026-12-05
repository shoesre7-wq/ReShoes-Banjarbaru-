import React, { useState } from 'react';
import { Crown, Mail, Monitor, Moon, ShieldCheck, Sun, UserCheck, ArrowRight } from 'lucide-react';
import { ReShoesCard, StatusBadge } from '../components/SharedComponents';
import { WORKSHOP_CLOUD_CONSTANTS } from '../data/masterData';
import { useReShoes } from '../store/ReShoesContext';
import { APP_ROLE_LABELS } from '../types/models';

export const AuthScreen: React.FC = () => {
  const {
    state,
    loginWithEmail,
    setAppearanceMode,
    isStandaloneApp,
    serverUrl,
    defaultApkServerUrl,
    setServerUrl,
    resetServerUrlToDefault,
    testServerConnection,
    connectionStatus,
  } = useReShoes();

  const [emailInput, setEmailInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [serverUrlDraft, setServerUrlDraft] = useState(serverUrl);
  const [testingConn, setTestingConn] = useState(false);
  const [connTestResult, setConnTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const activeMembers = state.members.filter((m) => m.active);
  const pendingInvites = state.invites.filter((inv) => inv.active && !inv.claimedByUid);
  const ownerMember =
    activeMembers.find((m) => m.role === 'OWNER') ??
    state.members.find((m) => m.role === 'OWNER');
  const ownerEmail = ownerMember?.email || WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL;

  const submitEmailLogin = async (targetEmail: string) => {
    setFormError(null);
    const cleaned = targetEmail.trim().toLowerCase();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setFormError('Masukkan alamat email yang valid (contoh: nama@email.com).');
      return;
    }
    setSubmitting(true);
    const res = await loginWithEmail(cleaned);
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error ?? 'Email belum terdaftar atau belum diundang oleh Owner.');
    }
  };

  const handleEmailFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitEmailLogin(emailInput);
  };

  return (
    <div className="bg-grain-canvas min-h-screen bg-[var(--bg)] px-3 py-5 text-[var(--text-primary)] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Hero Brand Card */}
        <div className="bento-hero-glow relative overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[#101C28] text-white shadow-xl">
          <img
            src="/images/hero-workshop.jpg"
            alt="Workshop ReShoes Banjarbaru"
            className="absolute inset-0 h-full w-full object-cover opacity-25"
          />
          <div className="relative z-10 flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-7">
            <div className="flex items-center gap-3.5">
              <img
                src="/images/reshoes-logo.png"
                alt="ReShoes Banjarbaru Logo"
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

            <div className="flex items-center gap-1 self-start rounded-xl border border-white/15 bg-black/30 p-1 sm:self-center">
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

        {/* Email Login + Owner Unrestricted Access */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
          <ReShoesCard className="space-y-4 lg:col-span-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold">Login Sederhana dengan Email</h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Cukup masukkan email Anda yang sudah terdaftar atau diundang Owner di aplikasi (tanpa PIN).
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-bold text-[var(--brand-gold)]">
                <Mail className="h-3.5 w-3.5" />
                Email Login
              </span>
            </div>

            <form onSubmit={(e) => void handleEmailFormSubmit(e)} className="space-y-3">
              <div>
                <label htmlFor="reshoes-login-email" className="mb-1.5 block text-xs font-bold">
                  Email Terdaftar / Undangan
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    id="reshoes-login-email"
                    type="email"
                    list="reshoes-registered-emails"
                    required
                    autoFocus
                    value={emailInput}
                    onChange={(e) => {
                      setEmailInput(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="Ketik atau pilih email terdaftar Anda..."
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[var(--primary)]"
                  />
                  <datalist id="reshoes-registered-emails">
                    {activeMembers.map((m) => (
                      <option key={m.id} value={m.email}>
                        {m.displayName} ({APP_ROLE_LABELS[m.role]})
                      </option>
                    ))}
                    {pendingInvites.map((inv) => (
                      <option key={inv.id} value={inv.email}>
                        {inv.displayName} (Undangan {APP_ROLE_LABELS[inv.role]})
                      </option>
                    ))}
                  </datalist>
                </div>
              </div>

              {formError && (
                <div className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-bg)] px-3 py-2 text-xs font-semibold text-[var(--error)]">
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-extrabold text-[var(--text-inverted)] hover:bg-[var(--primary-hover)] disabled:opacity-60"
              >
                <UserCheck className="h-4 w-4" />
                {submitting ? 'Memverifikasi Email...' : 'Masuk dengan Email'}
              </button>
            </form>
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
                Owner (<span className="font-mono-num font-semibold text-[var(--text-primary)]">{ownerEmail}</span>) dapat masuk langsung, mengundang atau mengatur email user, serta masuk ke akun Admin maupun Teknisi mana pun kapan saja.
              </p>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void submitEmailLogin(ownerEmail)}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#E5B339] px-4 py-2.5 text-xs font-extrabold text-[#101C28] shadow-sm hover:opacity-95 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              Masuk Langsung sebagai Owner
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </ReShoesCard>
        </div>

        {/* Registered Workshop Accounts & Pending Invites Directory */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">Pilih Cepat Email Terdaftar</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Ketuk akun Anda untuk langsung masuk menggunakan email yang terdaftar atau diundang Owner.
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
              return (
                <ReShoesCard
                  key={member.id}
                  onClick={() => {
                    setEmailInput(member.email);
                    void submitEmailLogin(member.email);
                  }}
                  className="flex flex-col justify-between gap-3 hover:bg-[var(--surface-secondary)]/50"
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
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--success)]">
                      <Mail className="h-3 w-3" />
                      Email Terdaftar
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--primary)]">
                      Masuk
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </ReShoesCard>
              );
            })}

            {pendingInvites.map((inv) => (
              <ReShoesCard
                key={inv.id}
                onClick={() => {
                  setEmailInput(inv.email);
                  void submitEmailLogin(inv.email);
                }}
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
                    Diundang Owner (Aktivasi 1x Klik)
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-[var(--primary)]">
                    Masuk
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </ReShoesCard>
            ))}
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
