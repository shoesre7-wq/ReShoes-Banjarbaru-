import crypto from 'node:crypto';
import type {
  Order,
  Shoe,
  WhatsAppAgentConfig,
  WhatsAppAgentEnvStatus,
} from '../src/types/models';

const DEFAULT_GRAPH_API_VERSION = 'v21.0';
const DEFAULT_SEND_TIMEOUT_MS = 15_000;

export function createDefaultWhatsAppAgentConfig(now = Date.now()): WhatsAppAgentConfig {
  return {
    enabled: false,
    autoSendOnAllCompleted: true,
    autoReplyInbound: true,
    sendToPartners: true,
    templateKey: 'READY_FOR_PICKUP',
    useMetaTemplate: false,
    metaTemplateName: '',
    metaTemplateLanguage: 'id',
    shopNameOverride: 'ReShoes Banjarbaru',
    updatedById: 'system',
    updatedByName: 'Sistem',
    updatedAt: now,
  };
}

export interface WhatsAppEnvRuntime {
  accessToken?: string;
  phoneNumberId?: string;
  businessAccountId?: string;
  graphApiVersion?: string;
  webhookVerifyToken?: string;
  appSecret?: string;
  autoTemplateName?: string;
}

export function readWhatsAppEnv(source: NodeJS.ProcessEnv = process.env): WhatsAppEnvRuntime {
  return {
    accessToken: (source.WHATSAPP_CLOUD_ACCESS_TOKEN || '').trim() || undefined,
    phoneNumberId: (source.WHATSAPP_PHONE_NUMBER_ID || '').trim() || undefined,
    businessAccountId: (source.WHATSAPP_BUSINESS_ACCOUNT_ID || '').trim() || undefined,
    graphApiVersion: normalizeGraphVersion(source.WHATSAPP_GRAPH_API_VERSION),
    webhookVerifyToken: (source.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim() || undefined,
    appSecret: (source.WHATSAPP_APP_SECRET || '').trim() || undefined,
    autoTemplateName: (source.WHATSAPP_AUTO_TEMPLATE_NAME || '').trim() || undefined,
  };
}

function normalizeGraphVersion(raw?: string | null): string {
  const cleaned = (raw || '').trim();
  if (/^v\d+\.\d+$/.test(cleaned)) return cleaned;
  return DEFAULT_GRAPH_API_VERSION;
}

function maskIdentifier(val?: string): string | null {
  if (!val) return null;
  if (val.length <= 4) return '****';
  return `***${val.slice(-4)}`;
}

export function getWhatsAppAgentEnvStatus(
  source: NodeJS.ProcessEnv = process.env
): WhatsAppAgentEnvStatus {
  const env = readWhatsAppEnv(source);
  const missingEnvVars: string[] = [];
  if (!env.accessToken) missingEnvVars.push('WHATSAPP_CLOUD_ACCESS_TOKEN');
  if (!env.phoneNumberId) missingEnvVars.push('WHATSAPP_PHONE_NUMBER_ID');

  return {
    configured: Boolean(env.accessToken && env.phoneNumberId),
    graphApiVersion: env.graphApiVersion || DEFAULT_GRAPH_API_VERSION,
    phoneNumberIdMasked: maskIdentifier(env.phoneNumberId),
    hasBusinessAccountId: Boolean(env.businessAccountId),
    hasWebhookVerifyToken: Boolean(env.webhookVerifyToken),
    hasAppSecret: Boolean(env.appSecret),
    defaultMetaTemplateName: env.autoTemplateName || null,
    missingEnvVars,
  };
}

export function normalizeE164Phone(rawPhone?: string | null): string | null {
  if (!rawPhone) return null;
  let digits = String(rawPhone).replace(/[^\d]/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }
  if (digits.length < 9 || digits.length > 15) return null;
  return digits;
}

function formatRp(amount?: number | null): string {
  const safe = Number.isFinite(Number(amount)) ? Math.max(0, Math.round(Number(amount))) : 0;
  return `Rp${safe.toLocaleString('id-ID')}`;
}

function formatDateId(ms?: number | null): string {
  if (!ms) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

export function buildServerOrderTrackingUrl(
  orderNumber: string,
  baseUrl?: string | null
): string {
  const fallback =
    (process.env.VITE_SERVER_URL || '').trim() || 'https://reshoesbanjarbaru.ai.studio';
  const safeBase = (baseUrl || fallback).trim().replace(/\/+$/, '');
  return `${safeBase}/?track=${encodeURIComponent(orderNumber.trim())}`;
}

export function buildOrderCompletedAgentMessage(params: {
  order: Order;
  shoes: Shoe[];
  shopName?: string;
  customTemplateBody?: string | null;
  trackingBaseUrl?: string | null;
}): { messageBody: string; trackingUrl: string; billingSummary: string } {
  const { order, shoes, shopName = 'ReShoes Banjarbaru', customTemplateBody, trackingBaseUrl } = params;
  const activeShoes = shoes.filter((s) => s.status !== 'ARCHIVED');
  const displayShoes = activeShoes.length > 0 ? activeShoes : shoes;
  const trackingUrl = buildServerOrderTrackingUrl(order.orderNumber, trackingBaseUrl);

  const remainingRp = Math.max(0, (order.totalBillRp || 0) - (order.amountPaidRp || 0));
  const isPricePending = Boolean(order.pricePending);

  const billingSummary = isPricePending
    ? 'Belum Ditentukan (menunggu konfirmasi harga)'
    : remainingRp > 0
      ? `Sisa Tagihan ${formatRp(remainingRp)} (Total ${formatRp(order.totalBillRp)}, Dibayar ${formatRp(order.amountPaidRp)})`
      : 'LUNAS';

  const paymentStatusLabel = isPricePending
    ? 'BELUM DITENTUKAN'
    : remainingRp > 0
      ? order.amountPaidRp > 0
        ? 'DP / BELUM LUNAS'
        : 'BELUM LUNAS'
      : 'LUNAS';

  const totalTxLabel = isPricePending ? 'Belum Ditentukan' : formatRp(order.totalBillRp);

  const shoeLines = displayShoes
    .slice(0, 6)
    .map((s) => {
      const modelPart = s.model ? ` ${s.model}` : '';
      return `• ${s.brand}${modelPart} (${s.serviceName})`;
    })
    .join('\n');
  const extraLine =
    displayShoes.length > 6 ? `\n• +${displayShoes.length - 6} pasang lainnya` : '';
  const serviceListText = shoeLines ? `${shoeLines}${extraLine}` : '-';
  const recipientName = (order.partnerName || order.customerName || 'Pelanggan').trim();

  if (customTemplateBody && customTemplateBody.trim().length > 0) {
    let rendered = customTemplateBody
      .replace(/\{\{nama_pelanggan\}\}/g, recipientName)
      .replace(/\{\{nomor_order\}\}/g, order.orderNumber)
      .replace(/\{\{tanggal_order\}\}/g, formatDateId(order.createdAt))
      .replace(/\{\{total_transaksi\}\}/g, totalTxLabel)
      .replace(/\{\{status_pembayaran\}\}/g, paymentStatusLabel)
      .replace(/\{\{daftar_layanan\}\}/g, serviceListText)
      .replace(/\{\{nama_sepatu\}\}/g, displayShoes[0] ? `${displayShoes[0].brand} ${displayShoes[0].model}`.trim() : '-')
      .replace(/\{\{nama_layanan\}\}/g, displayShoes[0]?.serviceName || '-')
      .replace(/\{\{nama_tahap\}\}/g, 'Selesai & Siap Diambil')
      .replace(/\{\{link_lacak\}\}/g, trackingUrl)
      .replace(/\{\{nama_toko\}\}/g, shopName);

    if (isPricePending) {
      rendered = rendered.replace(/\*?LUNAS\*?/gi, 'BELUM DITENTUKAN');
    }
    if (!rendered.includes(trackingUrl)) {
      rendered = `${rendered.trim()}\n\nCek progres & detail status sepatu:\n${trackingUrl}`;
    }
    return {
      messageBody: rendered.trim(),
      trackingUrl,
      billingSummary,
    };
  }

  const billingLines = isPricePending
    ? ['Status Harga: *BELUM DITENTUKAN* (akan dikonfirmasi lebih lanjut)']
    : remainingRp > 0
      ? [
          `Total Tagihan: ${formatRp(order.totalBillRp)}`,
          `Sudah Dibayar: ${formatRp(order.amountPaidRp)}`,
          `*Sisa Tagihan: ${formatRp(remainingRp)}*`,
        ]
      : ['Status Pembayaran: *LUNAS*'];

  const messageBody = [
    `Halo Kak ${recipientName},`,
    `Kabar baik! Semua sepatu pada pesanan *${order.orderNumber}* di ${shopName} sudah *SELESAI & SIAP DIAMBIL*.`,
    shoeLines ? `\nRingkasan layanan:\n${shoeLines}${extraLine}` : '',
    '',
    ...billingLines,
    '',
    'Cek progres & detail status sepatu:',
    trackingUrl,
    '',
    'Terima kasih telah mempercayakan sepatu Anda kepada kami!',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    messageBody,
    trackingUrl,
    billingSummary,
  };
}

export interface SendWhatsAppCloudResult {
  outcome: 'SENT' | 'SKIPPED_UNCONFIGURED' | 'FAILED';
  providerMessageId: string | null;
  providerStatus: string | null;
  httpStatus: number | null;
  errorMessage: string | null;
}

export async function sendWhatsAppCloudMessage(params: {
  toPhone: string;
  bodyText: string;
  orderNumber: string;
  customerName: string;
  billingSummary: string;
  trackingUrl: string;
  config: WhatsAppAgentConfig;
  envOverride?: WhatsAppEnvRuntime;
  fetchImpl?: typeof fetch;
}): Promise<SendWhatsAppCloudResult> {
  const env = params.envOverride ?? readWhatsAppEnv();
  if (!env.accessToken || !env.phoneNumberId) {
    return {
      outcome: 'SKIPPED_UNCONFIGURED',
      providerMessageId: null,
      providerStatus: 'UNCONFIGURED',
      httpStatus: null,
      errorMessage:
        'Secret server WhatsApp Business Cloud API belum lengkap (WHATSAPP_CLOUD_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID).',
    };
  }

  const normalizedPhone = normalizeE164Phone(params.toPhone);
  if (!normalizedPhone) {
    return {
      outcome: 'FAILED',
      providerMessageId: null,
      providerStatus: 'INVALID_PHONE',
      httpStatus: null,
      errorMessage: `Nomor WhatsApp tidak valid: ${params.toPhone || '(kosong)'}`,
    };
  }

  const apiVersion = normalizeGraphVersion(env.graphApiVersion);
  // Hardcoded Graph API host prevents SSRF from any user-controlled input.
  const endpoint = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(env.phoneNumberId)}/messages`;
  const templateName = (
    params.config.metaTemplateName ||
    env.autoTemplateName ||
    ''
  ).trim();
  const useTemplate = Boolean(params.config.useMetaTemplate && templateName);

  const payload = useTemplate
    ? {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizedPhone,
        type: 'template',
        template: {
          name: templateName,
          language: {
            code: (params.config.metaTemplateLanguage || 'id').trim() || 'id',
          },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: params.customerName || 'Pelanggan' },
                { type: 'text', text: params.orderNumber },
                { type: 'text', text: params.billingSummary },
                { type: 'text', text: params.trackingUrl },
              ],
            },
          ],
        },
      }
    : {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizedPhone,
        type: 'text',
        text: {
          preview_url: true,
          body: params.bodyText.slice(0, 4096),
        },
      };

  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_SEND_TIMEOUT_MS);

  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    let parsed: {
      messages?: Array<{ id?: string; message_status?: string }>;
      error?: { message?: string; code?: number; error_user_msg?: string };
    } = {};
    try {
      parsed = (await response.json()) as typeof parsed;
    } catch {
      parsed = {};
    }

    if (!response.ok) {
      const errMsg =
        parsed.error?.error_user_msg ||
        parsed.error?.message ||
        `Meta Cloud API menolak permintaan (HTTP ${response.status}).`;
      return {
        outcome: 'FAILED',
        providerMessageId: null,
        providerStatus: parsed.error?.code ? `ERROR_${parsed.error.code}` : `HTTP_${response.status}`,
        httpStatus: response.status,
        errorMessage: errMsg,
      };
    }

    const firstMsg = parsed.messages?.[0];
    return {
      outcome: 'SENT',
      providerMessageId: firstMsg?.id || null,
      providerStatus: firstMsg?.message_status || 'accepted',
      httpStatus: response.status,
      errorMessage: null,
    };
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'Koneksi ke Meta WhatsApp Cloud API timeout.'
        : err instanceof Error
          ? err.message
          : 'Gagal terhubung ke Meta WhatsApp Cloud API.';
    return {
      outcome: 'FAILED',
      providerMessageId: null,
      providerStatus: 'NETWORK_ERROR',
      httpStatus: null,
      errorMessage: message,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function verifyMetaWebhookToken(
  providedToken: string | undefined | null,
  expectedToken: string | undefined | null
): boolean {
  if (!providedToken || !expectedToken) return false;
  const a = Buffer.from(providedToken);
  const b = Buffer.from(expectedToken);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyMetaWebhookSignature(
  rawBody: Buffer | string | undefined | null,
  signatureHeader: string | undefined | null,
  appSecret: string | undefined | null
): boolean {
  if (!rawBody || !signatureHeader || !appSecret) return false;
  if (!signatureHeader.startsWith('sha256=')) return false;
  const receivedHex = signatureHeader.slice('sha256='.length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(receivedHex)) return false;

  const expectedHex = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex');

  const receivedBuf = Buffer.from(receivedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (receivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}

export interface WhatsAppWebhookStatusEvent {
  providerMessageId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  timestampMillis: number;
  errorMessage: string | null;
}

export function extractWebhookStatusEvents(payload: unknown): WhatsAppWebhookStatusEvent[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          statuses?: Array<{
            id?: string;
            status?: string;
            timestamp?: string;
            errors?: Array<{ title?: string; message?: string }>;
          }>;
        };
      }>;
    }>;
  };
  const out: WhatsAppWebhookStatusEvent[] = [];
  for (const entry of root.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const st of change.value?.statuses ?? []) {
        const id = typeof st.id === 'string' ? st.id.trim() : '';
        const status = typeof st.status === 'string' ? st.status.trim().toLowerCase() : '';
        if (!id) continue;
        if (status !== 'sent' && status !== 'delivered' && status !== 'read' && status !== 'failed') {
          continue;
        }
        const rawTs = Number(st.timestamp);
        const timestampMillis =
          Number.isFinite(rawTs) && rawTs > 0 ? Math.round(rawTs * 1000) : Date.now();
        const firstErr = st.errors?.[0];
        const errorMessage = firstErr ? (firstErr.message || firstErr.title || 'Pengiriman gagal di Meta.') : null;
        out.push({
          providerMessageId: id,
          status,
          timestampMillis,
          errorMessage,
        });
      }
    }
  }
  return out;
}

export interface WhatsAppWebhookInboundMessage {
  messageId: string;
  fromPhone: string;
  textBody: string;
  timestampMillis: number;
}

export function extractWebhookInboundMessages(payload: unknown): WhatsAppWebhookInboundMessage[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          messages?: Array<{
            id?: string;
            from?: string;
            type?: string;
            timestamp?: string;
            text?: { body?: string };
            button?: { text?: string; payload?: string };
            interactive?: {
              button_reply?: { title?: string; id?: string };
              list_reply?: { title?: string; id?: string };
            };
          }>;
        };
      }>;
    }>;
  };
  const out: WhatsAppWebhookInboundMessage[] = [];
  for (const entry of root.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const msg of change.value?.messages ?? []) {
        const messageId = typeof msg.id === 'string' ? msg.id.trim() : '';
        const fromPhone = typeof msg.from === 'string' ? msg.from.trim() : '';
        if (!messageId || !fromPhone) continue;
        let textBody = '';
        if (msg.type === 'text' && typeof msg.text?.body === 'string') {
          textBody = msg.text.body.trim();
        } else if (msg.type === 'button' && typeof msg.button?.text === 'string') {
          textBody = msg.button.text.trim();
        } else if (msg.type === 'interactive') {
          textBody = (
            msg.interactive?.button_reply?.title ||
            msg.interactive?.list_reply?.title ||
            ''
          ).trim();
        }
        if (!textBody) continue;
        const rawTs = Number(msg.timestamp);
        const timestampMillis =
          Number.isFinite(rawTs) && rawTs > 0 ? Math.round(rawTs * 1000) : Date.now();
        out.push({
          messageId,
          fromPhone,
          textBody: textBody.slice(0, 500),
          timestampMillis,
        });
      }
    }
  }
  return out;
}

export function parseOrderNumberFromInboundText(text: string): string | null {
  const cleaned = String(text || '').toUpperCase();
  const match = cleaned.match(/\b(ORD[-_\s]?\d{3,8})\b/);
  if (match?.[1]) {
    return match[1].replace(/[\s_]+/g, '-').replace(/^ORD(\d)/, 'ORD-$1');
  }
  return null;
}

export interface InboundOrderMatch {
  orderNumber: string;
  customerName: string;
  partnerName?: string | null;
  status: string;
  pricePending: boolean;
  totalBillRp: number;
  amountPaidRp: number;
  completedShoes: number;
  totalShoes: number;
  shoeSummaries: Array<{
    label: string;
    stageLabel: string;
    status: string;
  }>;
}

function statusIndonesianLabel(status: string): string {
  switch (status) {
    case 'COMPLETED':
      return 'SELESAI & SIAP DIAMBIL';
    case 'IN_PROGRESS':
      return 'SEDANG DIKERJAKAN';
    case 'OPEN':
      return 'DALAM ANTREAN';
    case 'CANCELLED':
      return 'DIBATALKAN';
    default:
      return status;
  }
}

export function buildInboundStatusReply(params: {
  matches: InboundOrderMatch[];
  requestedOrderNumber: string | null;
  shopName?: string;
  trackingBaseUrl?: string | null;
}): string {
  const shopName = params.shopName || 'ReShoes Banjarbaru';
  if (params.matches.length === 0) {
    if (params.requestedOrderNumber) {
      return [
        `Halo Kak! Maaf, nomor order *${params.requestedOrderNumber}* belum ditemukan di sistem ${shopName}.`,
        'Pastikan penulisan nomor order sesuai nota (contoh: *ORD-0123*).',
        'Atau ketik *STATUS* dari nomor WhatsApp yang terdaftar saat order.',
      ].join('\n');
    }
    return [
      `Halo Kak! Selamat datang di layanan cek status otomatis *${shopName}*.`,
      'Kami belum menemukan order aktif untuk nomor WhatsApp ini.',
      'Ketik nomor order Anda (contoh: *ORD-0123*) untuk mengecek progres sepatu secara langsung.',
    ].join('\n');
  }

  if (params.matches.length === 1) {
    const o = params.matches[0];
    const trackingUrl = buildServerOrderTrackingUrl(o.orderNumber, params.trackingBaseUrl);
    const remainingRp = Math.max(0, (o.totalBillRp || 0) - (o.amountPaidRp || 0));
    const paymentLine = o.pricePending
      ? 'Status Harga: *BELUM DITENTUKAN* (menunggu konfirmasi)'
      : remainingRp > 0
        ? `Sisa Tagihan: *${formatRp(remainingRp)}*`
        : 'Status Pembayaran: *LUNAS*';
    const shoeLines = o.shoeSummaries
      .slice(0, 6)
      .map((s) => `• ${s.label} — ${s.stageLabel}`)
      .join('\n');
    const extraLine =
      o.shoeSummaries.length > 6 ? `\n• +${o.shoeSummaries.length - 6} pasang lainnya` : '';

    return [
      `Status Order *${o.orderNumber}* (${shopName})`,
      `Status: *${statusIndonesianLabel(o.status)}* (${o.completedShoes}/${o.totalShoes} pasang selesai)`,
      shoeLines ? `\nProgres sepatu:\n${shoeLines}${extraLine}` : '',
      '',
      paymentLine,
      '',
      'Detail lengkap:',
      trackingUrl,
    ]
      .filter((l) => l !== undefined)
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const lines = params.matches.slice(0, 5).map((o) => {
    const trackingUrl = buildServerOrderTrackingUrl(o.orderNumber, params.trackingBaseUrl);
    const priceNote = o.pricePending ? ' • Harga Belum Ditentukan' : '';
    return `• *${o.orderNumber}* — ${statusIndonesianLabel(o.status)} (${o.completedShoes}/${o.totalShoes})${priceNote}\n  ${trackingUrl}`;
  });
  return [
    `Halo Kak! Berikut status order terbaru Anda di *${shopName}*:`,
    '',
    ...lines,
    '',
    'Balas dengan nomor order (contoh: *ORD-0123*) untuk melihat detail tiap sepatu.',
  ].join('\n');
}

export function createPartnerPortalToken(partnerId: string, secret: string): string {
  const safeId = partnerId.trim();
  const payloadB64 = Buffer.from(safeId, 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', secret)
    .update(`partner_portal:${safeId}`)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function verifyPartnerPortalToken(
  token: string | undefined | null,
  secret: string,
): string | null {
  if (!token || typeof token !== 'string' || !secret) return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;
  let partnerId: string;
  try {
    partnerId = Buffer.from(payloadB64, 'base64url').toString('utf8').trim();
  } catch {
    return null;
  }
  if (!partnerId || partnerId.length > 128) return null;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`partner_portal:${partnerId}`)
    .digest('base64url');
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;
  return partnerId;
}
