import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Copy,
  MessageCircle,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import {
  EmptyStateCard,
  ReShoesCard,
  StatusBadge,
  getStatusToneAndLabel,
} from './SharedComponents';
import { useReShoes } from '../store/ReShoesContext';
import {
  WA_TEMPLATE_META,
  type WhatsAppAgentConfig,
  type WhatsAppAgentStatusResponse,
  type WhatsAppTemplateKey,
} from '../types/models';
import { buildWaMeUrl, formatDateTime, normalizePhoneNumber } from '../utils/formatters';

export const WhatsAppBusinessAgentPanel: React.FC = () => {
  const { authToken, serverUrl, showToast } = useReShoes();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [dispatchingOrderId, setDispatchingOrderId] = useState<string | null>(null);
  const [data, setData] = useState<WhatsAppAgentStatusResponse | null>(null);
  const [draft, setDraft] = useState<WhatsAppAgentConfig | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const apiBase = useMemo(() => (serverUrl || '').trim().replace(/\/+$/, ''), [serverUrl]);
  const apiUrl = useCallback((path: string) => `${apiBase}${path}`, [apiBase]);

  const webhookFullUrl = useMemo(() => {
    const origin = apiBase || (typeof window !== 'undefined' ? window.location.origin : '');
    return `${origin}${data?.webhookPath || '/api/webhooks/whatsapp'}`;
  }, [apiBase, data?.webhookPath]);

  const loadStatus = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(apiUrl('/api/whatsapp-agent/status'), {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = (await res.json()) as WhatsAppAgentStatusResponse & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || `Gagal memuat status agent (HTTP ${res.status}).`);
      }
      setData(json);
      setDraft(json.config);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat status Agent WA Business.');
    } finally {
      setLoading(false);
    }
  }, [authToken, apiUrl]);

  useEffect(() => {
    if (!authToken) return;
    let active = true;
    const url = apiUrl('/api/whatsapp-agent/status');
    fetch(url, { headers: { Authorization: `Bearer ${authToken}` } })
      .then(async (res) => {
        const json = (await res.json()) as WhatsAppAgentStatusResponse & { error?: string };
        if (!res.ok) {
          throw new Error(json.error || `Gagal memuat status agent (HTTP ${res.status}).`);
        }
        return json;
      })
      .then((json) => {
        if (!active) return;
        setData(json);
        setDraft(json.config);
        setErrorMsg(null);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat status Agent WA Business.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authToken, apiUrl]);

  const handleSaveConfig = async () => {
    if (!authToken || !draft) return;
    setSaving(true);
    try {
      const res = await fetch(apiUrl('/api/whatsapp-agent/config'), {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(draft),
      });
      const json = (await res.json()) as {
        config?: WhatsAppAgentConfig;
        env?: WhatsAppAgentStatusResponse['env'];
        error?: string;
      };
      if (!res.ok || !json.config) {
        throw new Error(json.error || 'Gagal menyimpan pengaturan agent.');
      }
      setDraft(json.config);
      setData((prev) =>
        prev
          ? {
              ...prev,
              config: json.config!,
              env: json.env ?? prev.env,
            }
          : prev
      );
      showToast('Pengaturan Agent WhatsApp Business tersimpan.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDispatch = async (opts?: { orderId?: string; forceResend?: boolean }) => {
    if (!authToken) return;
    if (opts?.orderId) setDispatchingOrderId(opts.orderId);
    else setDispatching(true);
    try {
      const res = await fetch(apiUrl('/api/whatsapp-agent/dispatch'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          orderId: opts?.orderId,
          forceResend: Boolean(opts?.forceResend),
        }),
      });
      const json = (await res.json()) as {
        results?: Array<{ outcome: string; orderNumber: string; errorMessage?: string | null }>;
        status?: WhatsAppAgentStatusResponse;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || 'Gagal menjalankan pengiriman otomatis.');
      }
      if (json.status) {
        setData(json.status);
        setDraft(json.status.config);
      }
      const results = json.results ?? [];
      const sentCount = results.filter((r) => r.outcome === 'SENT').length;
      const skippedUnconf = results.filter((r) => r.outcome === 'SKIPPED_UNCONFIGURED').length;
      const failedCount = results.filter((r) => r.outcome === 'FAILED').length;
      if (results.length === 0) {
        showToast('Semua order selesai sudah pernah dikirimi notifikasi.', 'info');
      } else if (skippedUnconf > 0) {
        showToast(
          `${skippedUnconf} order dicatat menunggu konfigurasi WA API server. Anda tetap bisa kirim manual lewat tombol Buka WA.`,
          'warning'
        );
      } else if (sentCount > 0 && failedCount === 0) {
        showToast(`${sentCount} pesan WhatsApp Business berhasil dikirim.`, 'success');
      } else if (failedCount > 0) {
        const firstErr = results.find((r) => r.outcome === 'FAILED')?.errorMessage;
        showToast(
          `${sentCount} terkirim, ${failedCount} gagal${firstErr ? `: ${firstErr}` : ''}`,
          'error'
        );
      } else {
        showToast('Tidak ada pesan baru yang dikirim (sudah terkirim sebelumnya).', 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim pesan otomatis.', 'error');
    } finally {
      setDispatching(false);
      setDispatchingOrderId(null);
    }
  };

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookFullUrl);
      showToast('URL callback webhook berhasil disalin.', 'success');
    } catch {
      showToast('Tidak bisa menyalin otomatis. Silakan salin manual dari kotak URL.', 'warning');
    }
  };

  if (loading && !data) {
    return (
      <ReShoesCard className="p-6 text-center text-xs text-[var(--text-secondary)]">
        Memuat status Agent WhatsApp Business...
      </ReShoesCard>
    );
  }

  if (errorMsg && !data) {
    return (
      <ReShoesCard className="space-y-3 border-[var(--error)]/40">
        <p className="text-xs font-semibold text-[var(--error)]">{errorMsg}</p>
        <button
          type="button"
          onClick={() => void loadStatus()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Coba Lagi
        </button>
      </ReShoesCard>
    );
  }

  const env = data?.env;
  const counts = data?.counts;

  return (
    <div className="space-y-4">
      {/* Connection Status Card */}
      <ReShoesCard className="space-y-3 border-[var(--primary)]/40">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="rounded-xl bg-[var(--primary)]/15 p-2 text-[var(--primary)]">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold">Agent Otomatis WhatsApp Business</h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Menghubungi pelanggan atau mitra secara otomatis begitu <strong>semua sepatu</strong> dalam satu order selesai &amp; lolos QC, lengkap dengan link lacak dan status pembayaran aman.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={env?.configured ? 'Terhubung ke WA Business API' : 'Menunggu Secret Server'}
              tone={env?.configured ? 'success' : 'warning'}
            />
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {!env?.configured ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-[11px] text-[var(--text-primary)] space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Koneksi otomatis menunggu pengaturan environment di server
            </div>
            <p className="text-[var(--text-secondary)]">
              Demi keamanan, token dan rahasia Meta WhatsApp Business tidak disimpan di layar aplikasi. Tambahkan variabel berikut pada <strong>Settings → Secrets / Environment Server</strong> lalu deploy ulang:
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5 font-mono-num text-[10px]">
              {(env?.missingEnvVars ?? []).map((key) => (
                <span
                  key={key}
                  className="rounded-lg border border-amber-500/40 bg-[var(--surface-primary)] px-2 py-0.5 font-semibold"
                >
                  {key}
                </span>
              ))}
              <span className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-0.5">
                WHATSAPP_WEBHOOK_VERIFY_TOKEN (opsional status baca)
              </span>
              <span className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-0.5">
                WHATSAPP_APP_SECRET (opsional status baca)
              </span>
            </div>
            <p className="text-[10px] text-[var(--text-muted)]">
              Selama secret belum diisi, setiap order selesai tetap dicatat dan tersedia tombol <strong>Buka WA Manual</strong> di bawah.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px]">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>
              Nomor Pengirim ID: <strong className="font-mono-num">{env.phoneNumberIdMasked ?? '-'}</strong> • Graph API{' '}
              <strong className="font-mono-num">{env.graphApiVersion}</strong>
            </span>
            <span className="text-[var(--text-secondary)]">
              • Webhook Status Baca: {env.hasWebhookVerifyToken && env.hasAppSecret ? 'Aktif' : 'Belum Lengkap'}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-secondary)] px-3 py-2 text-[11px]">
          <div className="min-w-0 flex-1">
            <span className="font-semibold text-[var(--text-secondary)]">Webhook Callback URL (Meta App Dashboard): </span>
            <span className="break-all font-mono-num font-bold">{webhookFullUrl}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyWebhook()}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
          >
            <Copy className="h-3 w-3" />
            Salin URL
          </button>
        </div>
      </ReShoesCard>

      {/* Summary Stats */}
      {counts && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <ReShoesCard className="p-3">
            <div className="text-[10px] font-semibold text-[var(--text-muted)]">Order Selesai</div>
            <div className="font-mono-num text-lg font-extrabold">{counts.completedOrders}</div>
          </ReShoesCard>
          <ReShoesCard className="p-3">
            <div className="text-[10px] font-semibold text-[var(--text-muted)]">Siap Kirim / Antrean</div>
            <div className="font-mono-num text-lg font-extrabold text-amber-600 dark:text-amber-400">
              {counts.readyToSend + counts.queued}
            </div>
          </ReShoesCard>
          <ReShoesCard className="p-3">
            <div className="text-[10px] font-semibold text-[var(--text-muted)]">Terkirim / Dibaca</div>
            <div className="font-mono-num text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
              {counts.sent + counts.delivered + counts.read}
            </div>
          </ReShoesCard>
          <ReShoesCard className="p-3">
            <div className="text-[10px] font-semibold text-[var(--text-muted)]">Gagal / Belum Setup</div>
            <div className="font-mono-num text-lg font-extrabold text-rose-600 dark:text-rose-400">
              {counts.failed + counts.skippedUnconfigured}
            </div>
          </ReShoesCard>
        </div>
      )}

      {/* Agent Configuration */}
      {draft && (
        <ReShoesCard className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">Pengaturan Otomatisasi Agent</h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Setiap order hanya dihubungi <strong>satu kali</strong> saat seluruh sepatunya selesai agar tidak mengirim pesan ganda.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveConfig()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-bold">Aktifkan Agent WA Business</span>
                <span className="block text-[10px] text-[var(--text-secondary)]">
                  Mengizinkan server mengirim pesan WhatsApp otomatis.
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
              <input
                type="checkbox"
                checked={draft.autoSendOnAllCompleted}
                onChange={(e) => setDraft({ ...draft, autoSendOnAllCompleted: e.target.checked })}
                className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-bold">Kirim Saat Semua Sepatu Selesai</span>
                <span className="block text-[10px] text-[var(--text-secondary)]">
                  Menunggu sepatu terakhir lolos QC sebelum menghubungi.
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
              <input
                type="checkbox"
                checked={draft.autoReplyInbound !== false}
                onChange={(e) => setDraft({ ...draft, autoReplyInbound: e.target.checked })}
                className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-bold">Bot Balas Cek Status WA</span>
                <span className="block text-[10px] text-[var(--text-secondary)]">
                  Otomatis membalas chat pelanggan dengan progres order (ORD-xxxx atau via nomor WA).
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
              <input
                type="checkbox"
                checked={draft.sendToPartners}
                onChange={(e) => setDraft({ ...draft, sendToPartners: e.target.checked })}
                className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-bold">Sertakan Order Mitra B2B</span>
                <span className="block text-[10px] text-[var(--text-secondary)]">
                  Jika harga belum ditentukan, pesan otomatis menulis “Belum Ditentukan”.
                </span>
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-[var(--text-secondary)]">
                Template Pesan Lokal
              </label>
              <select
                value={draft.templateKey}
                onChange={(e) =>
                  setDraft({ ...draft, templateKey: e.target.value as WhatsAppTemplateKey })
                }
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
              >
                {Object.entries(WA_TEMPLATE_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-[var(--text-secondary)]">
                Nama Toko di Pesan
              </label>
              <input
                type="text"
                value={draft.shopNameOverride}
                onChange={(e) => setDraft({ ...draft, shopNameOverride: e.target.value })}
                placeholder="ReShoes Banjarbaru"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
            <label className="flex cursor-pointer items-center gap-2 font-bold">
              <input
                type="checkbox"
                checked={draft.useMetaTemplate}
                onChange={(e) => setDraft({ ...draft, useMetaTemplate: e.target.checked })}
                className="h-4 w-4 accent-[var(--primary)]"
              />
              Gunakan Template Resmi Meta (Disarankan untuk chat pertama ke pelanggan)
            </label>
            {draft.useMetaTemplate && (
              <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[10px] font-semibold text-[var(--text-secondary)]">
                    Nama Template Disetujui Meta (contoh: order_selesai_siap_ambil)
                  </label>
                  <input
                    type="text"
                    value={draft.metaTemplateName}
                    onChange={(e) => setDraft({ ...draft, metaTemplateName: e.target.value })}
                    placeholder={env?.defaultMetaTemplateName || 'order_selesai_siap_ambil'}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 font-mono-num text-xs outline-none focus:border-[var(--primary)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-semibold text-[var(--text-secondary)]">
                    Kode Bahasa
                  </label>
                  <input
                    type="text"
                    value={draft.metaTemplateLanguage}
                    onChange={(e) => setDraft({ ...draft, metaTemplateLanguage: e.target.value })}
                    placeholder="id"
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 font-mono-num text-xs outline-none focus:border-[var(--primary)]"
                  />
                </div>
                <p className="sm:col-span-3 text-[10px] text-[var(--text-muted)]">
                  Urutan parameter body template Meta: {'{{1}}'} Nama Pelanggan/Mitra, {'{{2}}'} Nomor Order, {'{{3}}'} Status Pembayaran/Tagihan, {'{{4}}'} Link Lacak.
                </p>
              </div>
            )}
          </div>
        </ReShoesCard>
      )}

      {/* Completed Orders Dispatch Queue */}
      <ReShoesCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold">Status Notifikasi Order Selesai</h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Pantau order yang seluruh sepatunya sudah selesai. Klik tombol kirim otomatis atau buka WA manual sebagai cadangan.
            </p>
          </div>
          <button
            type="button"
            disabled={dispatching || (data?.orders.length ?? 0) === 0}
            onClick={() => void handleDispatch()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#167942] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {dispatching ? 'Memproses...' : 'Kirim Semua yang Belum Terkirim'}
          </button>
        </div>

        {!data || data.orders.length === 0 ? (
          <EmptyStateCard
            icon={<CheckCircle2 className="h-6 w-6" />}
            title="Belum Ada Order yang Selesai Semua"
            subtitle="Begitu seluruh sepatu dalam satu order selesai dikerjakan & lolos QC, order akan muncul otomatis di daftar ini."
          />
        ) : (
          <div className="space-y-2.5">
            {data.orders.map((item) => {
              const badge =
                item.autoStatus === 'READY_TO_SEND'
                  ? { label: 'Siap Dikirim', tone: 'info' as const }
                  : getStatusToneAndLabel(item.autoStatus);
              const norm = normalizePhoneNumber(item.recipientPhone);
              const isBusy = dispatchingOrderId === item.orderId;
              const isExpanded = expandedOrderId === item.orderId;
              const alreadySent =
                item.autoStatus === 'SENT_AUTO' ||
                item.autoStatus === 'DELIVERED' ||
                item.autoStatus === 'READ';
              return (
                <div
                  key={item.orderId}
                  className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num font-extrabold">{item.orderNumber}</span>
                      <span className="font-semibold">
                        {item.partnerName || item.customerName}
                      </span>
                      {item.pricePending && (
                        <StatusBadge label="Harga Belum Ditentukan" tone="warning" />
                      )}
                      <StatusBadge label={badge.label} tone={badge.tone} />
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {item.completedShoes}/{item.totalShoes} pasang •{' '}
                      {item.lastUpdatedAt ? formatDateTime(item.lastUpdatedAt) : '-'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                    <span>
                      WA Tujuan:{' '}
                      <span className="font-mono-num font-semibold">
                        {item.recipientPhone || '(nomor belum diisi)'}
                      </span>
                      {item.lastError ? (
                        <span className="ml-2 text-[var(--error)]">• {item.lastError}</span>
                      ) : null}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedOrderId(isExpanded ? null : item.orderId)}
                        className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
                      >
                        {isExpanded ? 'Tutup Preview' : 'Preview Pesan'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || !norm}
                        onClick={() =>
                          void handleDispatch({
                            orderId: item.orderId,
                            forceResend: alreadySent,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-inverted)] disabled:opacity-50"
                      >
                        <Send className="h-3 w-3" />
                        {isBusy ? 'Mengirim...' : alreadySent ? 'Kirim Ulang API' : 'Kirim Otomatis'}
                      </button>
                      {norm && (
                        <a
                          href={buildWaMeUrl(norm, item.previewMessage)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-[#167942] px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          <MessageCircle className="h-3 w-3" />
                          Buka WA Manual
                        </a>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <pre className="whitespace-pre-wrap rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3 font-sans text-[11px] text-[var(--text-secondary)]">
                      {item.previewMessage}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </ReShoesCard>
    </div>
  );
};
