import {
  countCustomizedMemberEmails,
  hasCustomizedMemberDirectory,
  DEFAULT_INVENTORY_ITEMS,
  INV_CUSTOM_KULIT_DOMBA,
  INV_CUSTOM_KULIT_SAPI,
  INV_CUSTOM_SOLE_AMPLIFOAM,
  INV_CUSTOM_SOLE_CLOUDFOAM,
  INV_CUSTOM_SOLE_DREAMSTRIKE,
  INV_CUSTOM_SOLE_LOKAL,
  INV_CUSTOM_SOLE_MUCKBOOTS,
  INV_CUSTOM_SOLE_ORTUSEIGHT,
  INV_CUSTOM_SOLE_VIBRAM,
  INV_CUSTOM_TAPAK,
} from '../data/masterData.ts';
import type {
  MasterServiceItem,
  NewShoeInput,
  Order,
  Partner,
  PaymentTransaction,
  PrinterReceiptSettings,
  ServiceCode,
  ServiceStageConfig,
  ServiceTemplate,
  Shoe,
  ShoeQueueStatus,
  SystemSettings,
  WhatsAppTemplate,
  WhatsAppTemplateKey,
} from '../types/models.ts';
import {
  getServiceCategoryLabel,
  ORDER_ENTITY_TYPE_LABELS,
  ORDER_PAYMENT_STATUS_LABELS,
} from '../types/models.ts';

const MONTH_NAMES_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const SHORT_MONTHS_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const SHORT_DAYS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function formatRupiah(amount: number): string {
  const safe = Math.round(Number.isFinite(amount) ? amount : 0);
  const absFormatted = new Intl.NumberFormat('id-ID').format(Math.abs(safe));
  return safe < 0 ? `-Rp${absFormatted}` : `Rp${absFormatted}`;
}

export function formatCompactRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}Rp${(abs / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${sign}Rp${(abs / 1_000_000).toFixed(1)}jt`;
  if (abs >= 1_000) return `${sign}Rp${Math.round(abs / 1_000)}rb`;
  return formatRupiah(safe);
}

export function formatDate(millis: number): string {
  if (!millis) return '-';
  const d = new Date(millis);
  const day = String(d.getDate()).padStart(2, '0');
  const mon = SHORT_MONTHS_ID[d.getMonth()] ?? 'Jan';
  return `${day} ${mon} ${d.getFullYear()}`;
}

export function formatShortDate(millis: number): string {
  if (!millis) return '-';
  const d = new Date(millis);
  const day = String(d.getDate()).padStart(2, '0');
  const mon = SHORT_MONTHS_ID[d.getMonth()] ?? 'Jan';
  return `${day} ${mon}`;
}

export function getShortDayNameId(millis: number): string {
  return SHORT_DAYS_ID[new Date(millis).getDay()] ?? 'Sen';
}

export function formatDateTime(millis: number): string {
  if (!millis) return '-';
  const d = new Date(millis);
  const day = String(d.getDate()).padStart(2, '0');
  const mon = SHORT_MONTHS_ID[d.getMonth()] ?? 'Jan';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${mon} ${d.getFullYear()}, ${hh}:${mm}`;
}

export function formatCompactNotificationTime(millis: number, nowMillis = Date.now()): string {
  if (!millis) return '-';
  const diffMin = Math.floor((nowMillis - millis) / 60_000);
  if (diffMin < 1) return 'Baru saja';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}j`;
  const d = new Date(millis);
  const day = String(d.getDate()).padStart(2, '0');
  const mon = SHORT_MONTHS_ID[d.getMonth()] ?? 'Jan';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${mon} ${hh}:${mm}`;
}

export function formatDateInput(millis: number): string {
  const d = new Date(millis);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateInput(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return Date.now();
  return new Date(y, m - 1, d, 12, 0, 0, 0).getTime();
}

export function formatDateTimeInput(millis: number): string {
  const d = new Date(millis);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${hh}:${mm}`;
}

export function parseDateTimeInput(dtStr: string): number {
  const parsed = Date.parse(dtStr);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

export type DeadlineUrgency = 'NORMAL' | 'WARNING' | 'NEAR_DEADLINE' | 'CRITICAL' | 'OVERDUE' | 'ON_HOLD';

export interface LiveCountdownInfo {
  label: string;
  urgency: DeadlineUrgency;
  diffMillis: number;
}

export interface DeadlineCardTheme {
  cardClass: string;
  accentBarClass: string;
  badgeText: string;
}

export function getDeadlineCardTheme(
  urgency: DeadlineUrgency,
  isCompleted = false
): DeadlineCardTheme {
  if (isCompleted) {
    return {
      cardClass: 'border-emerald-500/45 bg-emerald-500/[0.08] dark:bg-emerald-950/25',
      accentBarClass: 'bg-emerald-500',
      badgeText: 'Selesai',
    };
  }
  switch (urgency) {
    case 'OVERDUE':
      return {
        cardClass: 'border-red-600/85 bg-red-500/20 dark:bg-red-950/60',
        accentBarClass: 'bg-red-600',
        badgeText: 'Overdue',
      };
    case 'CRITICAL':
      return {
        cardClass: 'border-red-500/80 bg-red-500/14 dark:bg-red-950/45',
        accentBarClass: 'bg-red-500',
        badgeText: 'Deadline',
      };
    case 'NEAR_DEADLINE':
      return {
        cardClass: 'border-orange-500/75 bg-orange-500/14 dark:bg-orange-950/40',
        accentBarClass: 'bg-orange-500',
        badgeText: 'Mendekati Deadline',
      };
    case 'WARNING':
      return {
        cardClass: 'border-amber-500/75 bg-amber-500/14 dark:bg-amber-950/35',
        accentBarClass: 'bg-amber-500',
        badgeText: 'Perhatian',
      };
    case 'ON_HOLD':
      return {
        cardClass: 'border-sky-500/65 bg-sky-500/10 dark:bg-sky-950/35',
        accentBarClass: 'bg-sky-500',
        badgeText: 'On Hold',
      };
    case 'NORMAL':
    default:
      return {
        cardClass: 'border-emerald-500/35 bg-emerald-500/[0.06] dark:bg-emerald-950/20',
        accentBarClass: 'bg-emerald-500',
        badgeText: 'Aman',
      };
  }
}

export function formatLiveCountdown(
  deadlineMillis: number,
  nowMillis = Date.now(),
  queueStatus?: ShoeQueueStatus | string,
  warningHours = 120,
  criticalHours = 24,
  isCompleted = false,
  slaIncludeHoldTime = false,
  nearHours = 72
): LiveCountdownInfo {
  if ((queueStatus === 'HOLD' || queueStatus === 'BLOCKED') && !slaIncludeHoldTime) {
    const diff = deadlineMillis - nowMillis;
    return {
      label: queueStatus === 'HOLD' ? 'On Hold (Menunggu)' : 'Blocked',
      urgency: 'ON_HOLD',
      diffMillis: diff,
    };
  }
  if (isCompleted) {
    return { label: 'Selesai', urgency: 'NORMAL', diffMillis: 0 };
  }
  const DAY_MS = 86_400_000;
  const diff = deadlineMillis - nowMillis;
  const nowDate = new Date(nowMillis);
  const startOfToday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const dlDate = new Date(deadlineMillis);
  const startOfDl = new Date(dlDate.getFullYear(), dlDate.getMonth(), dlDate.getDate()).getTime();
  const calendarDaysDiff = Math.round((startOfDl - startOfToday) / DAY_MS);

  if (diff < 0) {
    const overdueDays = Math.abs(calendarDaysDiff);
    return {
      label: overdueDays >= 1 ? `Overdue ${overdueDays} hari` : 'Overdue Hari Ini',
      urgency: 'OVERDUE',
      diffMillis: diff,
    };
  }

  const remainingHours = diff / 3_600_000;
  const criticalDays = criticalHours >= 24 ? Math.round(criticalHours / 24) : 0;
  const nearDays = nearHours >= 24 ? Math.max(criticalDays, Math.round(nearHours / 24)) : criticalDays;
  const warningDays = warningHours >= 24 ? Math.max(nearDays, Math.round(warningHours / 24)) : nearDays;
  const urgency: DeadlineUrgency =
    criticalHours >= 24
      ? calendarDaysDiff <= criticalDays
        ? 'CRITICAL'
        : calendarDaysDiff <= nearDays
          ? 'NEAR_DEADLINE'
          : calendarDaysDiff <= warningDays
            ? 'WARNING'
            : 'NORMAL'
      : remainingHours <= criticalHours
        ? 'CRITICAL'
        : remainingHours <= nearHours
          ? 'NEAR_DEADLINE'
          : remainingHours <= warningHours
            ? 'WARNING'
            : 'NORMAL';

  const label =
    calendarDaysDiff >= 1
      ? `Sisa ${calendarDaysDiff} hari`
      : 'Deadline Hari Ini';

  return {
    label,
    urgency,
    diffMillis: diff,
  };
}

export function currentPeriodMonth(millis = Date.now()): string {
  const d = new Date(millis);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function recentPeriodMonths(count = 6): string[] {
  const now = new Date();
  const res: string[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    res.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return res;
}

export function formatPeriodMonthLabel(periodMonth: string): string {
  const [yStr, mStr] = periodMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return periodMonth;
  return `${MONTH_NAMES_ID[m - 1]} ${y}`;
}

export function formatMonthYear(millis: number): string {
  const d = new Date(millis);
  return `${MONTH_NAMES_ID[d.getMonth()]} ${d.getFullYear()}`;
}

export function generateId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function sanitizeCode(raw: string, prefix: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned ? `${prefix}_${cleaned}` : `${prefix}_${Date.now() % 100000}`;
}

export function resolveInventoryItemIdForShoe(
  shoe: Pick<NewShoeInput, 'linkedInventoryItemId' | 'serviceCatalogCode' | 'catalogDisplayName'>,
  catalogItems: MasterServiceItem[]
): string | null {
  if (shoe.linkedInventoryItemId) return shoe.linkedInventoryItemId;
  const fromCatalog = catalogItems.find((c) => c.catalogCode === shoe.serviceCatalogCode)?.linkedInventoryItemId;
  if (fromCatalog) return fromCatalog;

  const normalized = `${shoe.serviceCatalogCode} ${shoe.catalogDisplayName}`.toLowerCase();
  if (normalized.includes('muckboots')) return INV_CUSTOM_SOLE_MUCKBOOTS;
  if (normalized.includes('vibram')) return INV_CUSTOM_SOLE_VIBRAM;
  if (normalized.includes('dreamstrike')) return INV_CUSTOM_SOLE_DREAMSTRIKE;
  if (normalized.includes('amplifoam')) return INV_CUSTOM_SOLE_AMPLIFOAM;
  if (normalized.includes('ortuseight')) return INV_CUSTOM_SOLE_ORTUSEIGHT;
  if (normalized.includes('cloudfoam')) return INV_CUSTOM_SOLE_CLOUDFOAM;
  if (normalized.includes('custom sole') && normalized.includes('lokal')) return INV_CUSTOM_SOLE_LOKAL;
  if (normalized.includes('custom tapak')) return INV_CUSTOM_TAPAK;
  if (normalized.includes('kulit') && normalized.includes('sapi')) return INV_CUSTOM_KULIT_SAPI;
  if (normalized.includes('kulit') && normalized.includes('domba')) return INV_CUSTOM_KULIT_DOMBA;
  return null;
}

export function findDefaultInventoryName(itemId: string): string | null {
  return DEFAULT_INVENTORY_ITEMS.find((i) => i.id === itemId)?.name ?? null;
}

export function normalizePhoneNumber(rawPhone?: string | null): string | null {
  if (!rawPhone) return null;
  let digits = rawPhone.replace(/\D+/g, '');
  if (!digits) return null;
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

export function buildWaMeUrl(normalizedPhone: string, message: string): string {
  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}

export function mapStageToWhatsAppTemplateKey(
  stageCode: string,
  stageName: string,
  isFinalApproved = false
): WhatsAppTemplateKey {
  if (isFinalApproved) return 'READY_FOR_PICKUP';
  const key = `${stageCode}_${stageName}`.toUpperCase();
  if (key.includes('IDENTIF') || key.includes('INSPEK_AWAL') || key.includes('PERIKSA_AWAL')) return 'IDENTIFY';
  if (
    key.includes('PREP') ||
    key.includes('BONGKAR') ||
    key.includes('CLEAN') ||
    key.includes('CUCI') ||
    key.includes('SIAP') ||
    key.includes('STRIP') ||
    key.includes('MASK')
  ) {
    return 'PREPARE';
  }
  if (
    key.includes('TREAT') ||
    key.includes('PRIMER') ||
    key.includes('DEOX') ||
    key.includes('WHITEN') ||
    key.includes('CAT') ||
    key.includes('BASE')
  ) {
    return 'TREAT';
  }
  if (key.includes('BOND') || key.includes('LEM') || key.includes('GLUE') || key.includes('PASANG') || key.includes('SWAP')) {
    return 'BOND';
  }
  if (key.includes('PRESS') || key.includes('JEPIT')) return 'PRESS';
  if (key.includes('CURE') || key.includes('KERING') || key.includes('UV') || key.includes('DRY')) return 'CURE';
  if (key.includes('QC') || key.includes('FINISH') || key.includes('FINAL') || key.includes('INSPECT')) return 'INSPECT';
  return 'PREPARE';
}

export function renderWaTemplate(templateBody: string, vars: Record<string, string>): string {
  let result = templateBody;
  for (const [k, v] of Object.entries(vars)) {
    result = result.split(`{{${k}}}`).join(v);
  }
  return result.trim();
}

export function buildReceiptWhatsAppMessage(
  order: Order,
  shoes: Shoe[],
  template?: WhatsAppTemplate
): string {
  const serviceSummary = shoes.length === 0
    ? '-'
    : shoes
        .map((s) => {
          const modelPart = s.model ? ` ${s.model}` : '';
          const priceTxt = order.pricePending || s.pricePending ? 'Belum Ditentukan' : formatRupiah(s.posPriceRp);
          return `• ${s.shoeCode} (${s.brand}${modelPart}) - ${s.serviceName}: ${priceTxt}`;
        })
        .join('\n');

  const body = template?.body ?? `Halo {{nama_pelanggan}},\n\nNo. Order: {{nomor_order}}\nTanggal: {{tanggal_order}}\nTotal: {{total_transaksi}}\nStatus Pembayaran: {{status_pembayaran}}\n\nDetail layanan:\n{{daftar_layanan}}`;

  return renderWaTemplate(body, {
    nama_pelanggan: order.customerName || 'Pelanggan',
    nomor_order: order.orderNumber,
    tanggal_order: formatDateTime(order.createdAt),
    total_transaksi: order.pricePending ? 'Belum Ditentukan' : formatRupiah(order.totalBillRp),
    status_pembayaran: order.pricePending
      ? 'Harga Belum Ditentukan'
      : ORDER_PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus,
    daftar_layanan: serviceSummary,
  });
}

export function buildStageWhatsAppMessage(
  order: Order,
  shoe: Shoe,
  stageName: string,
  template: WhatsAppTemplate
): string {
  const shoeName = `${shoe.shoeCode} (${shoe.brand}${shoe.model ? ` ${shoe.model}` : ''})`.trim();
  return renderWaTemplate(template.body, {
    nama_pelanggan: order.customerName || shoe.customerName || 'Pelanggan',
    nomor_order: order.orderNumber,
    tanggal_order: formatDateTime(order.createdAt),
    total_transaksi: formatRupiah(order.totalBillRp),
    status_pembayaran: ORDER_PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus,
    daftar_layanan: `${shoe.serviceName} - ${formatRupiah(shoe.posPriceRp)}`,
    nama_sepatu: shoeName,
    nama_layanan: shoe.serviceName,
    nama_tahap: stageName,
  });
}

export function buildPlainTextReceipt(
  order: Order,
  shoes: Shoe[],
  settings: PrinterReceiptSettings,
  cashierName: string
): string {
  const maxWidth = settings.paperWidthMm >= 80 ? 46 : 32;
  const divider = '-'.repeat(maxWidth);
  const lines: string[] = [];

  const centerText = (txt: string) => {
    const t = txt.trim().slice(0, maxWidth);
    const pad = Math.max(0, Math.floor((maxWidth - t.length) / 2));
    return ' '.repeat(pad) + t;
  };

  lines.push(centerText((settings.businessName || 'RESHOES BANJARBARU').toUpperCase()));
  if (settings.tagline) lines.push(centerText(settings.tagline));
  if (settings.addressContact) lines.push(centerText(settings.addressContact));
  lines.push(divider);
  lines.push(centerText(settings.receiptTitle));
  lines.push(divider);
  lines.push(`No. Order : ${order.orderNumber}`);
  if (order.partnerOrderNumber) {
    lines.push(`No. Mitra : ${order.partnerOrderNumber}`);
  }
  lines.push(`Jenis     : ${ORDER_ENTITY_TYPE_LABELS[order.entityType ?? 'CUSTOMER']}`);
  lines.push(`Tanggal   : ${formatDateTime(order.createdAt)}`);
  lines.push(`${order.entityType === 'PARTNER' ? 'Mitra' : 'Pelanggan'} : ${order.partnerName || order.customerName}`);
  if (settings.showCustomerPhone && order.customerPhone) {
    lines.push(`Telepon   : ${order.customerPhone}`);
  }
  if (settings.showCashierName) {
    lines.push(`Kasir/Adm : ${cashierName}`);
  }
  if (settings.showDeadlineEstimate && order.deadlineMillis > 0) {
    lines.push(`Est. Jadi : ${formatDate(order.deadlineMillis)}`);
  }
  lines.push(divider);
  lines.push('ITEM LAYANAN:');
  if (shoes.length === 0) {
    lines.push(`- ${order.totalShoes} pasang sepatu`);
  } else {
    shoes.forEach((s) => {
      const qLabel = s.queueCode ? `[${s.queueCode}] ` : '';
      lines.push(`${qLabel}${s.shoeCode} • ${s.brand}${s.model ? ` ${s.model}` : ''}`);
      if (s.serviceLines && s.serviceLines.length > 1) {
        s.serviceLines.forEach((line, lIdx) => {
          const linePriceTxt = order.pricePending || s.pricePending ? 'Belum Ditentukan' : formatRupiah(line.posPriceRp);
          lines.push(`  ${lIdx + 1}. ${line.catalogDisplayName}: ${linePriceTxt}`);
        });
        lines.push(`  Total Pasang: ${order.pricePending || s.pricePending ? 'Belum Ditentukan' : formatRupiah(s.posPriceRp)}`);
      } else {
        lines.push(`  ${s.serviceName}`);
        lines.push(`  Harga: ${order.pricePending || s.pricePending ? 'Belum Ditentukan' : formatRupiah(s.posPriceRp)}`);
      }
    });
  }
  lines.push(divider);
  if (order.pricePending) {
    lines.push('Subtotal   : Belum Ditentukan');
    lines.push('TOTAL      : Belum Ditentukan');
    lines.push('Status     : Harga Belum Ditentukan');
  } else {
    lines.push(`Subtotal   : ${formatRupiah(order.posSubtotalRp)}`);
    if (order.expressFeeRp > 0) lines.push(`Express    : ${formatRupiah(order.expressFeeRp)}`);
    if (order.deliveryFeeRp > 0) lines.push(`Antar/Jmpt : ${formatRupiah(order.deliveryFeeRp)}`);
    if (order.discountRp > 0) lines.push(`Diskon     : -${formatRupiah(order.discountRp)}`);
    lines.push(`TOTAL      : ${formatRupiah(order.totalBillRp)}`);
    lines.push(`DP Awal    : ${formatRupiah(order.downPaymentRp)}`);
    lines.push(`Dibayar    : ${formatRupiah(order.amountPaidRp)} (${order.paymentMethod || 'Tunai'})`);
    const remaining = Math.max(0, order.totalBillRp - order.amountPaidRp);
    lines.push(`Sisa       : ${formatRupiah(remaining)}`);
    lines.push(`Status     : ${ORDER_PAYMENT_STATUS_LABELS[order.paymentStatus]}`);
  }
  if (settings.policyNotes) {
    lines.push(divider);
    lines.push(settings.policyNotes);
  }
  if (settings.closingMessage) {
    lines.push(divider);
    lines.push(settings.closingMessage);
  }
  return lines.join('\n');
}

export function buildPartnerDocumentText(params: {
  docType: 'INVOICE' | 'NOTA' | 'KWITANSI';
  order: Order;
  shoes: Shoe[];
  partner?: Partner | null;
  transactions: PaymentTransaction[];
  cashierName: string;
}): string {
  const { docType, order, shoes, partner, transactions, cashierName } = params;
  const remaining = Math.max(0, order.totalBillRp - order.amountPaidRp);
  const netCash = transactions.reduce((sum, tx) => sum + tx.amountRp, 0);
  const actualCash = transactions.length > 0 ? netCash : order.amountPaidRp;
  const lines: string[] = [
    'RESHOES BANJARBARU',
    `${docType} MITRA B2B / RESELLER`,
    '==========================================',
    `Nomor Dokumen : ${docType.slice(0, 3)}-${order.orderNumber}`,
    `No. Order Mitra: ${order.partnerOrderNumber || order.orderNumber}`,
    `Tanggal       : ${formatDateTime(order.createdAt)}`,
    `Nama Mitra    : ${partner?.partnerName || order.partnerName || order.customerName}`,
    `PIC / Kontak  : ${partner?.contactPerson || '-'} (${partner?.phone || order.customerPhone || '-'})`,
    `Termin Bayar  : ${partner?.paymentTerms || 'Sesuai Kesepakatan'}`,
    `Admin / Kasir : ${cashierName}`,
    '------------------------------------------',
    'DAFTAR SEPATU & LAYANAN:',
  ];
  shoes.forEach((s, idx) => {
    lines.push(
      `${idx + 1}. [${s.queueCode || s.shoeCode}] ${s.shoeCode} | ${s.brand} ${s.model || ''} (${s.color || '-'})`
    );
    lines.push(`   Layanan: ${s.serviceName} -> ${order.pricePending || s.pricePending ? 'Belum Ditentukan' : formatRupiah(s.posPriceRp)}`);
  });
  lines.push('------------------------------------------');
  if (order.pricePending) {
    lines.push('Total Tagihan    : Belum Ditentukan');
    lines.push('Status Pembayaran: Harga Belum Ditentukan');
  } else {
    lines.push(`Total Tagihan    : ${formatRupiah(order.totalBillRp)}`);
    lines.push(`DP Tercatat      : ${formatRupiah(order.downPaymentRp)}`);
    lines.push(`Uang Diterima    : ${formatRupiah(actualCash)}`);
    lines.push(`Sisa Tagihan     : ${formatRupiah(remaining)}`);
    lines.push(`Status Pembayaran: ${ORDER_PAYMENT_STATUS_LABELS[order.paymentStatus]}`);
  }
  if (docType === 'KWITANSI') {
    lines.push('------------------------------------------');
    lines.push('KWITANSI INI MENCERMINKAN UANG YANG BENAR-BENAR DITERIMA:');
    lines.push(`Nominal Kas Diterima: ${formatRupiah(actualCash)}`);
  }
  lines.push('==========================================');
  lines.push('ReShoes Banjarbaru • Refresh Your Shoes');
  return lines.join('\n');
}

export async function compressImageFileToDataUrl(
  file: File,
  maxDimension = 1080,
  quality = 0.78
): Promise<{ dataUrl: string; sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context tidak tersedia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64Len = dataUrl.split(',')[1]?.length ?? 0;
        const sizeBytes = Math.round((base64Len * 3) / 4);
        resolve({ dataUrl, sizeBytes });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function computeIntegrityHash(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).toUpperCase();
  return `RS-${hex}`;
}

const DUMMY_SIM_PARTNER_IDS = new Set(['prt_sim_01', 'prt_sim_02', 'prt_sim_03']);
const DUMMY_SIM_OPEX_IDS = new Set([
  'opex_d1',
  'opex_d2',
  'opex_m1',
  'opex_m2',
  'opex_m3',
  'opex_m4',
  'opex_m5',
  'opex_m6',
  'opex_m7',
  'opex_m8',
]);
const DUMMY_SIM_OTHER_FIN_IDS = new Set(['oth_m1', 'oth_m2']);
const DUMMY_SIM_CUSTOMER_PHONES = new Set([
  '081234509876',
  '081998877665',
  '085611223344',
  '081277889900',
  '085712345678',
  '082198765432',
  '081355667788',
  '085233445566',
  '081290123456',
  '087811223344',
  '081144556677',
  '082211009988',
  '081255001122',
  '081344556677',
  '085266778899',
]);
const DUMMY_QUICK_NOTES = new Set([
  'Sepatu lari & sneaker harian, sol depan renggang',
  'Reglue minor sisi kanan & kiri',
  'Swap sole Vibram + unyellowing midsole Jordan',
]);

export function isDummySimulationOrder(order: Partial<Order> | null | undefined): boolean {
  if (!order) return false;
  const notes = (order.notes ?? '').trim();
  if (/^Order simulasi harian ke-\d+$/i.test(notes)) return true;
  if (/^Batch Mitra (SneakerHub Banjarbaru|Outlet Sepatu Martapura|Komunitas Lari Kalsel) \(\d+ pasang\)$/i.test(notes)) {
    return true;
  }
  if (order.partnerId && DUMMY_SIM_PARTNER_IDS.has(order.partnerId)) return true;
  if (DUMMY_QUICK_NOTES.has(notes) && DUMMY_SIM_CUSTOMER_PHONES.has((order.customerPhone ?? '').trim())) {
    return true;
  }
  return false;
}

export function scrubDummySimulationFromSnapshot<T extends Record<string, unknown>>(
  snapshot: T
): { scrubbed: T; removedOrdersCount: number; hadDummyRecords: boolean } {
  const rawOrders = Array.isArray(snapshot.orders) ? (snapshot.orders as Order[]) : null;
  const removedOrderIds = new Set<string>();
  let filteredOrders: Order[] | null = null;

  if (rawOrders) {
    filteredOrders = [];
    for (const ord of rawOrders) {
      if (isDummySimulationOrder(ord)) {
        removedOrderIds.add(ord.id);
      } else {
        filteredOrders.push(ord);
      }
    }
  }

  const rawShoes = Array.isArray(snapshot.shoes) ? (snapshot.shoes as Shoe[]) : null;
  const removedShoeIds = new Set<string>();
  let filteredShoes: Shoe[] | null = null;
  if (rawShoes) {
    filteredShoes = [];
    for (const sh of rawShoes) {
      if (removedOrderIds.has(sh.orderId)) {
        removedShoeIds.add(sh.id);
      } else {
        filteredShoes.push(sh);
      }
    }
  }

  const rawAssignments = Array.isArray(snapshot.assignments)
    ? (snapshot.assignments as Array<{ id: string; orderId: string; shoeId: string }>)
    : null;
  const removedAssignmentIds = new Set<string>();
  let filteredAssignments: unknown[] | null = null;
  if (rawAssignments) {
    filteredAssignments = [];
    for (const asg of rawAssignments) {
      if (removedOrderIds.has(asg.orderId) || removedShoeIds.has(asg.shoeId)) {
        removedAssignmentIds.add(asg.id);
      } else {
        filteredAssignments.push(asg);
      }
    }
  }

  let hadDummyRecords = removedOrderIds.size > 0 || removedShoeIds.size > 0 || removedAssignmentIds.size > 0;
  const next: Record<string, unknown> = { ...snapshot };

  if (filteredOrders && removedOrderIds.size > 0) {
    next.orders = filteredOrders;
  }
  if (filteredShoes && removedShoeIds.size > 0) {
    next.shoes = filteredShoes;
  }
  if (filteredAssignments && removedAssignmentIds.size > 0) {
    next.assignments = filteredAssignments;
  }

  const filterByOrderShoeAsg = (arr: unknown): unknown => {
    if (!Array.isArray(arr)) return arr;
    const before = arr.length;
    const out = arr.filter((item) => {
      if (!item || typeof item !== 'object') return true;
      const rec = item as Record<string, unknown>;
      if (typeof rec.orderId === 'string' && removedOrderIds.has(rec.orderId)) return false;
      if (typeof rec.shoeId === 'string' && removedShoeIds.has(rec.shoeId)) return false;
      if (typeof rec.workOrderId === 'string' && (removedOrderIds.has(rec.workOrderId) || removedShoeIds.has(rec.workOrderId))) return false;
      if (typeof rec.assignmentId === 'string' && removedAssignmentIds.has(rec.assignmentId)) return false;
      return true;
    });
    if (out.length !== before) hadDummyRecords = true;
    return out;
  };

  for (const key of [
    'workPhotos',
    'orderPhotos',
    'qcInspections',
    'earnings',
    'reworkRecords',
    'stageHistory',
    'notifications',
    'queueOverrides',
    'paymentTransactions',
    'pairInventoryUsage',
    'inventoryMovements',
  ]) {
    if (key in next) {
      next[key] = filterByOrderShoeAsg(next[key]);
    }
  }

  if (Array.isArray(next.partners)) {
    const before = next.partners.length;
    next.partners = (next.partners as Array<{ id?: string }>).filter(
      (p) => !p?.id || !DUMMY_SIM_PARTNER_IDS.has(p.id)
    );
    if ((next.partners as unknown[]).length !== before) hadDummyRecords = true;
  }

  if (Array.isArray(next.operatingExpenses)) {
    const before = next.operatingExpenses.length;
    next.operatingExpenses = (next.operatingExpenses as Array<{ id?: string }>).filter(
      (o) => !o?.id || !DUMMY_SIM_OPEX_IDS.has(o.id)
    );
    if ((next.operatingExpenses as unknown[]).length !== before) hadDummyRecords = true;
  }

  if (Array.isArray(next.otherFinancialEntries)) {
    const before = next.otherFinancialEntries.length;
    next.otherFinancialEntries = (next.otherFinancialEntries as Array<{ id?: string; title?: string }>).filter(
      (e) =>
        (!e?.id || !DUMMY_SIM_OTHER_FIN_IDS.has(e.id)) &&
        !String(e?.title ?? '').includes('(Simulasi Bulanan)')
    );
    if ((next.otherFinancialEntries as unknown[]).length !== before) hadDummyRecords = true;
  }

  if (Array.isArray(next.holdRequests)) {
    const before = next.holdRequests.length;
    next.holdRequests = (next.holdRequests as Array<{ id?: string; orderId?: string; shoeId?: string }>).filter(
      (h) =>
        h?.id !== 'hreq_sim_01' &&
        (!h?.orderId || !removedOrderIds.has(h.orderId)) &&
        (!h?.shoeId || !removedShoeIds.has(h.shoeId))
    );
    if ((next.holdRequests as unknown[]).length !== before) hadDummyRecords = true;
  }

  if (Array.isArray(next.payrollPayments)) {
    const before = next.payrollPayments.length;
    next.payrollPayments = (next.payrollPayments as Array<{ referenceNote?: string }>).filter(
      (p) => p?.referenceNote !== 'Pembayaran bertahap gaji teknisi (simulasi)'
    );
    if ((next.payrollPayments as unknown[]).length !== before) hadDummyRecords = true;
  }

  if (hadDummyRecords && Array.isArray(next.earnings) && (next.earnings as unknown[]).length === 0 && Array.isArray(next.payrolls)) {
    if ((next.payrolls as unknown[]).length > 0) {
      next.payrolls = [];
    }
  }

  if (Array.isArray(next.customers)) {
    const remainingPhones = new Set(
      (filteredOrders ?? []).map((o) => (o.customerPhone ?? '').trim()).filter(Boolean)
    );
    const before = next.customers.length;
    next.customers = (next.customers as Array<{ phone?: string; normalizedPhone?: string }>).filter((c) => {
      const rawPhone = (c?.phone ?? '').trim();
      if (DUMMY_SIM_CUSTOMER_PHONES.has(rawPhone) && !remainingPhones.has(rawPhone)) {
        return false;
      }
      return true;
    });
    if ((next.customers as unknown[]).length !== before) hadDummyRecords = true;
  }

  if (Array.isArray(next.auditLogs)) {
    const before = next.auditLogs.length;
    next.auditLogs = (next.auditLogs as Array<{ action?: string }>).filter(
      (a) => a?.action !== 'LOAD_DEMO_DATA' && a?.action !== 'LOAD_MONTH_SIMULATION'
    );
    if ((next.auditLogs as unknown[]).length !== before) hadDummyRecords = true;
  }

  if (
    hadDummyRecords &&
    filteredOrders &&
    filteredOrders.length === 0 &&
    next.settings &&
    typeof next.settings === 'object'
  ) {
    next.settings = {
      ...(next.settings as Record<string, unknown>),
      orderSequence: 0,
      queueSequenceCounter: 0,
    };
  }

  return {
    scrubbed: next as T,
    removedOrdersCount: removedOrderIds.size,
    hadDummyRecords,
  };
}

export interface SnapshotFreshnessMetrics {
  ordersCount: number;
  shoesCount: number;
  assignmentsCount: number;
  earningsCount: number;
  durableFinanceCount: number;
  customEmailsCount: number;
  invitesCount: number;
  latestMutationAt: number;
  savedAt: number;
  cloudRevision: number;
  stateVersion: number;
  explicitOperationalClearAt: number;
}

export function computeSnapshotFreshness(
  snapshot: Record<string, unknown> | null | undefined,
  fallback?: {
    stateVersion?: number;
    cloudRevision?: number;
    savedAt?: number;
    explicitOperationalClearAt?: number;
  }
): SnapshotFreshnessMetrics {
  if (!snapshot || typeof snapshot !== 'object') {
    return {
      ordersCount: 0,
      shoesCount: 0,
      assignmentsCount: 0,
      earningsCount: 0,
      durableFinanceCount: 0,
      customEmailsCount: 0,
      invitesCount: 0,
      latestMutationAt: 0,
      savedAt: Number(fallback?.savedAt ?? 0) || 0,
      cloudRevision: Number(fallback?.cloudRevision ?? 0) || 0,
      stateVersion: Number(fallback?.stateVersion ?? 0) || 0,
      explicitOperationalClearAt: Number(fallback?.explicitOperationalClearAt ?? 0) || 0,
    };
  }

  const arr = (key: string): unknown[] => (Array.isArray(snapshot[key]) ? (snapshot[key] as unknown[]) : []);
  const orders = arr('orders');
  const shoes = arr('shoes');
  const assignments = arr('assignments');
  const earnings = arr('earnings');
  const invites = arr('invites');
  const members = arr('members') as Array<{ email?: string; updatedAt?: number }>;

  const durableFinanceCount =
    arr('operatingExpenses').length +
    arr('otherFinancialEntries').length +
    arr('cashTransactions').length +
    arr('payrolls').length +
    arr('payrollPayments').length +
    arr('paymentTransactions').length +
    arr('customers').length +
    arr('financialSnapshots').length +
    arr('inventoryMovements').length +
    arr('sopDocuments').length +
    arr('attendanceRecords').length +
    arr('attendancePenalties').length +
    arr('attendanceLeaves').length +
    arr('attendanceCorrections').length +
    arr('kasDapurTransactions').length +
    arr('kasDapurExpenseRequests').length;

  let latestMutationAt = 0;
  const trackTs = (val: unknown) => {
    const n = Number(val);
    if (Number.isFinite(n) && n > latestMutationAt && n < 4_102_444_800_000) {
      latestMutationAt = n;
    }
  };

  for (const key of [
    'orders',
    'shoes',
    'assignments',
    'earnings',
    'operatingExpenses',
    'otherFinancialEntries',
    'cashTransactions',
    'payrolls',
    'payrollPayments',
    'paymentTransactions',
    'customers',
    'workPhotos',
    'orderPhotos',
    'qcInspections',
    'invites',
    'sopDocuments',
    'attendanceRecords',
    'attendancePenalties',
    'attendanceLeaves',
    'attendanceCorrections',
    'kasDapurTransactions',
    'kasDapurExpenseRequests',
  ]) {
    for (const item of arr(key)) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      trackTs(r.updatedAt);
      trackTs(r.createdAt);
      trackTs(r.approvedAtMillis);
      trackTs(r.completedAtMillis);
      trackTs(r.transactionDateMillis);
      trackTs(r.transactionTime);
      trackTs(r.checkInTime);
    }
  }

  for (const m of members) {
    if (m && typeof m === 'object') {
      trackTs(m.updatedAt);
    }
  }
  if (snapshot.settings && typeof snapshot.settings === 'object') {
    trackTs((snapshot.settings as { updatedAt?: number }).updatedAt);
  }

  const savedAt = Number(fallback?.savedAt ?? snapshot.exportedAt ?? snapshot.serverTimestamp ?? 0) || 0;
  const explicitClear =
    Number(snapshot.explicitOperationalClearAt ?? fallback?.explicitOperationalClearAt ?? 0) || 0;

  return {
    ordersCount: orders.length,
    shoesCount: shoes.length,
    assignmentsCount: assignments.length,
    earningsCount: earnings.length,
    durableFinanceCount,
    customEmailsCount: countCustomizedMemberEmails(members as Parameters<typeof countCustomizedMemberEmails>[0]),
    invitesCount: invites.length,
    latestMutationAt,
    savedAt,
    cloudRevision: Number(snapshot.cloudRevision ?? fallback?.cloudRevision ?? 0) || 0,
    stateVersion: Number(snapshot.stateVersion ?? fallback?.stateVersion ?? 0) || 0,
    explicitOperationalClearAt: explicitClear,
  };
}

export function compareSnapshotFreshness(a: SnapshotFreshnessMetrics, b: SnapshotFreshnessMetrics): number {
  if (b.ordersCount !== a.ordersCount) return b.ordersCount - a.ordersCount;
  if (b.shoesCount !== a.shoesCount) return b.shoesCount - a.shoesCount;
  if (b.earningsCount !== a.earningsCount) return b.earningsCount - a.earningsCount;
  if (b.customEmailsCount !== a.customEmailsCount) return b.customEmailsCount - a.customEmailsCount;
  if (b.durableFinanceCount !== a.durableFinanceCount) return b.durableFinanceCount - a.durableFinanceCount;
  if (b.latestMutationAt !== a.latestMutationAt) return b.latestMutationAt - a.latestMutationAt;
  if (b.cloudRevision !== a.cloudRevision) return b.cloudRevision - a.cloudRevision;
  if (b.stateVersion !== a.stateVersion) return b.stateVersion - a.stateVersion;
  return b.savedAt - a.savedAt;
}

export function isCandidateSnapshotFresher(
  current: SnapshotFreshnessMetrics,
  candidate: SnapshotFreshnessMetrics
): boolean {
  const candidateHasDurable =
    candidate.ordersCount > 0 ||
    candidate.durableFinanceCount > 0 ||
    candidate.customEmailsCount > 0 ||
    candidate.invitesCount > 0;
  if (!candidateHasDurable) return false;

  // Respect explicit Owner operational clear if candidate predates the clear action
  if (
    current.explicitOperationalClearAt > 0 &&
    candidate.ordersCount > 0 &&
    candidate.latestMutationAt <= current.explicitOperationalClearAt &&
    candidate.savedAt <= current.explicitOperationalClearAt
  ) {
    return false;
  }

  // Empty/fresh server vs populated backup
  if (current.ordersCount === 0 && candidate.ordersCount > 0) {
    return true;
  }
  if (current.ordersCount > 0 && candidate.ordersCount === 0) {
    return false;
  }

  // Zero-order comparison: custom emails, invites, OPEX, cash accounts/tx
  if (current.ordersCount === 0 && candidate.ordersCount === 0) {
    if (candidate.customEmailsCount > current.customEmailsCount) return true;
    if (candidate.invitesCount > current.invitesCount) return true;
    if (candidate.durableFinanceCount > current.durableFinanceCount) return true;
    if (candidate.latestMutationAt > current.latestMutationAt + 1000) return true;
    return false;
  }

  // Both have orders > 0
  if (candidate.ordersCount > current.ordersCount) {
    const serverExplicitlyNewer =
      current.cloudRevision > candidate.cloudRevision &&
      current.latestMutationAt > candidate.latestMutationAt + 5000;
    return !serverExplicitlyNewer;
  }
  if (candidate.ordersCount === current.ordersCount) {
    if (candidate.shoesCount > current.shoesCount) return true;
    if (candidate.earningsCount > current.earningsCount) return true;
    if (candidate.customEmailsCount > current.customEmailsCount) return true;
    if (candidate.durableFinanceCount > current.durableFinanceCount && candidate.latestMutationAt >= current.latestMutationAt - 5000) {
      return true;
    }
    if (candidate.latestMutationAt > current.latestMutationAt + 1000) return true;
    if (candidate.cloudRevision > current.cloudRevision && candidate.latestMutationAt >= current.latestMutationAt) {
      return true;
    }
  }
  return false;
}

const DEFAULT_WORKSHOP_CASH_ACCOUNT_IDS = new Set([
  'cash_acc_drawer',
  'cash_acc_bank',
  'cash_acc_qris',
]);

export function hasDurableSnapshotData(
  snapshot: Record<string, unknown> | null | undefined,
  pinRecordsCount = 0
): boolean {
  if (!snapshot || typeof snapshot !== 'object') {
    return pinRecordsCount > 0;
  }
  if (pinRecordsCount > 0) return true;

  const hasNonEmptyArray = (key: string): boolean =>
    Array.isArray(snapshot[key]) && (snapshot[key] as unknown[]).length > 0;

  if (
    hasNonEmptyArray('orders') ||
    hasNonEmptyArray('invites') ||
    hasNonEmptyArray('customers') ||
    hasNonEmptyArray('sopDocuments') ||
    hasNonEmptyArray('operatingExpenses') ||
    hasNonEmptyArray('otherFinancialEntries') ||
    hasNonEmptyArray('cashTransactions') ||
    hasNonEmptyArray('financialBudgets') ||
    hasNonEmptyArray('budgetRevisions') ||
    hasNonEmptyArray('financialSnapshots') ||
    hasNonEmptyArray('inventoryMovements') ||
    hasNonEmptyArray('pairInventoryUsage') ||
    hasNonEmptyArray('materialConsumptionRecords') ||
    hasNonEmptyArray('payrolls') ||
    hasNonEmptyArray('payrollPayments') ||
    hasNonEmptyArray('adjustments') ||
    hasNonEmptyArray('paymentTransactions') ||
    hasNonEmptyArray('attendanceRecords') ||
    hasNonEmptyArray('attendancePenalties') ||
    hasNonEmptyArray('attendanceLeaves') ||
    hasNonEmptyArray('attendanceCorrections') ||
    hasNonEmptyArray('kasDapurTransactions') ||
    hasNonEmptyArray('kasDapurExpenseRequests')
  ) {
    return true;
  }

  const cashAccounts = Array.isArray(snapshot.cashAccounts)
    ? (snapshot.cashAccounts as Array<{ id?: string; openingBalanceRp?: number }>)
    : [];
  if (
    cashAccounts.length > 3 ||
    cashAccounts.some(
      (acc) =>
        Boolean(acc?.id && !DEFAULT_WORKSHOP_CASH_ACCOUNT_IDS.has(acc.id)) ||
        Math.round(Number(acc?.openingBalanceRp ?? 0)) > 0
    )
  ) {
    return true;
  }

  if (
    Array.isArray(snapshot.members) &&
    hasCustomizedMemberDirectory(snapshot.members as Parameters<typeof hasCustomizedMemberDirectory>[0])
  ) {
    return true;
  }

  return false;
}

export interface BackupCandidateInput<T = unknown> {
  source: string;
  payload: T | null | undefined;
  savedAtFallback?: number;
}

export function selectFreshestNonEmptyBackupCandidate<T extends Record<string, unknown>>(
  candidates: Array<BackupCandidateInput<T>>
): {
  source: string;
  payload: T;
  freshness: SnapshotFreshnessMetrics;
} | null {
  let best: {
    source: string;
    payload: T;
    freshness: SnapshotFreshnessMetrics;
  } | null = null;

  for (const candidate of candidates) {
    const raw = candidate.payload;
    if (!raw || typeof raw !== 'object') continue;

    const rawSnapshot =
      raw.snapshot && typeof raw.snapshot === 'object'
        ? (raw.snapshot as Record<string, unknown>)
        : (raw as Record<string, unknown>);
    const { scrubbed, hadDummyRecords } = scrubDummySimulationFromSnapshot(rawSnapshot);
    const pinCount = Array.isArray(raw.pinRecords) ? raw.pinRecords.length : 0;
    if (!hasDurableSnapshotData(scrubbed, pinCount)) {
      continue;
    }

    const freshness = computeSnapshotFreshness(scrubbed, {
      stateVersion: Number(raw.stateVersion ?? scrubbed.stateVersion ?? 0) || 0,
      cloudRevision: Number(raw.cloudRevision ?? scrubbed.cloudRevision ?? 0) || 0,
      savedAt:
        Number(
          raw.exportedAt ??
            raw.savedAt ??
            raw.syncedAt ??
            candidate.savedAtFallback ??
            scrubbed.serverTimestamp ??
            0
        ) || 0,
      explicitOperationalClearAt:
        Number(raw.explicitOperationalClearAt ?? scrubbed.explicitOperationalClearAt ?? 0) || 0,
    });

    const normalizedPayload: T = hadDummyRecords
      ? raw.snapshot && typeof raw.snapshot === 'object'
        ? ({
            ...raw,
            ordersCount: Array.isArray(scrubbed.orders) ? scrubbed.orders.length : 0,
            shoesCount: Array.isArray(scrubbed.shoes) ? scrubbed.shoes.length : 0,
            snapshot: scrubbed,
          } as T)
        : (scrubbed as T)
      : raw;

    if (!best || compareSnapshotFreshness(freshness, best.freshness) < 0) {
      best = {
        source: candidate.source,
        payload: normalizedPayload,
        freshness,
      };
    }
  }

  return best;
}

export function getTemplateCategoryDisplay(
  tpl: Pick<ServiceTemplate, 'code' | 'categoryName' | 'name'>,
  settings?: Pick<SystemSettings, 'workflowCategoryLabels'> | null
): string {
  const custom = tpl.categoryName?.trim();
  if (custom) return custom;
  return getServiceCategoryLabel(tpl.code, settings?.workflowCategoryLabels);
}

export function resolveTemplateForService(params: {
  templates: ServiceTemplate[];
  templateId?: string | null;
  serviceCode: ServiceCode;
  serviceCatalogCode?: string | null;
  catalogItems?: MasterServiceItem[];
}): ServiceTemplate | undefined {
  const { templates, templateId, serviceCode, serviceCatalogCode, catalogItems } = params;
  if (!templates || templates.length === 0) return undefined;
  if (templateId) {
    const byId = templates.find((t) => t.id === templateId);
    if (byId) return byId;
  }
  if (serviceCatalogCode && catalogItems?.length) {
    const cat = catalogItems.find((c) => c.catalogCode === serviceCatalogCode);
    if (cat?.templateId) {
      const byCatTpl = templates.find((t) => t.id === cat.templateId);
      if (byCatTpl) return byCatTpl;
    }
  }
  return (
    templates.find((t) => t.code === serviceCode && t.active) ??
    templates.find((t) => t.code === serviceCode) ??
    templates[0]
  );
}

export interface ComputedStageWage {
  stageCode: string;
  wageRp: number;
  wageSourceMode: 'POLICY' | 'PERCENT_OF_PRICE';
  wagePercentSnapshot: number | null;
  serviceLinePriceRp: number;
}

export function computeStageWagesForTemplateLine(params: {
  template: ServiceTemplate;
  stages: ServiceStageConfig[];
  linePosPriceRp: number;
  settings?: Pick<SystemSettings, 'wagePolicyMethod' | 'defaultPriceWagePct'> | null;
}): ComputedStageWage[] {
  const { template, stages, settings } = params;
  const safePrice = Math.max(0, Math.round(Number(params.linePosPriceRp) || 0));
  const useTemplatePct = template.wageCalculationMode === 'PERCENT_OF_PRICE';
  const useGlobalPct = settings?.wagePolicyMethod === 'PERCENTAGE_OF_PRICE';

  if (!useTemplatePct && !useGlobalPct) {
    return stages.map((stg) => ({
      stageCode: stg.stageCode,
      wageRp: Math.max(0, Math.round(Number(stg.tariffRp) || 0)),
      wageSourceMode: 'POLICY',
      wagePercentSnapshot: null,
      serviceLinePriceRp: safePrice,
    }));
  }

  const count = Math.max(1, stages.length);
  const splitMode = useTemplatePct ? (template.wagePctSplitMode ?? 'EQUAL') : 'EQUAL';

  if (splitMode === 'CUSTOM_STAGE_PCT') {
    const stagePcts = stages.map((s) => Math.max(0, Number(s.tariffPct ?? 0)));
    const sumPct = stagePcts.reduce((a, b) => a + b, 0);
    if (sumPct > 0) {
      const targetTotalRp = Math.round((safePrice * sumPct) / 100);
      const rawWages = stagePcts.map((pct) => Math.floor((safePrice * pct) / 100));
      let diff = targetTotalRp - rawWages.reduce((a, b) => a + b, 0);
      let idx = 0;
      while (diff > 0 && stages.length > 0) {
        if (stagePcts[idx % stages.length] > 0) {
          rawWages[idx % stages.length] += 1;
          diff -= 1;
        }
        idx += 1;
        if (idx > stages.length * 10) break;
      }
      return stages.map((stg, i) => ({
        stageCode: stg.stageCode,
        wageRp: Math.max(0, rawWages[i] ?? 0),
        wageSourceMode: 'PERCENT_OF_PRICE',
        wagePercentSnapshot: Math.round(stagePcts[i] * 100) / 100,
        serviceLinePriceRp: safePrice,
      }));
    }
  }

  const totalPct = useTemplatePct
    ? Math.max(0, Number(template.wagePricePct ?? 0))
    : Math.max(0, Number(template.wagePricePct ?? settings?.defaultPriceWagePct ?? 40));
  const totalRp = Math.round((safePrice * totalPct) / 100);
  const base = Math.floor(totalRp / count);
  const rem = totalRp - base * count;
  const perStagePct = Math.round((totalPct / count) * 100) / 100;

  return stages.map((stg, idx) => ({
    stageCode: stg.stageCode,
    wageRp: Math.max(0, base + (idx < rem ? 1 : 0)),
    wageSourceMode: 'PERCENT_OF_PRICE',
    wagePercentSnapshot: perStagePct,
    serviceLinePriceRp: safePrice,
  }));
}

export const PUBLIC_TRACKING_FALLBACK_URL = 'https://reshoesbanjarbaru.ai.studio';

export function buildOrderTrackingUrl(orderNumber: string): string {
  const encoded = encodeURIComponent(orderNumber.trim());
  if (typeof window === 'undefined') {
    return `${PUBLIC_TRACKING_FALLBACK_URL}/?track=${encoded}`;
  }
  const win = window as unknown as { __RESHOES_NATIVE_APK__?: boolean };
  const host = window.location.hostname;
  const isNative =
    host === 'appassets.androidplatform.net' ||
    window.location.protocol === 'file:' ||
    Boolean(win.__RESHOES_NATIVE_APK__);
  const isPrivateDevPreview = host.startsWith('ais-dev-');
  const base = isNative
    ? (import.meta.env.VITE_SERVER_URL || PUBLIC_TRACKING_FALLBACK_URL).trim().replace(/\/+$/, '')
    : isPrivateDevPreview
      ? PUBLIC_TRACKING_FALLBACK_URL
      : window.location.origin.replace(/\/+$/, '');
  return `${base}/?track=${encoded}`;
}

export function buildPickupReadyWhatsAppMessage(
  order: Order,
  shoes: Shoe[],
  shopName = 'ReShoes Banjarbaru'
): string {
  const trackingUrl = buildOrderTrackingUrl(order.orderNumber);
  const remainingRp = Math.max(0, (order.totalBillRp || 0) - (order.amountPaidRp || 0));
  const doneCount = shoes.filter((s) => s.status === 'COMPLETED').length;
  const totalPairs = order.totalShoes || shoes.length;
  const allCompleted = order.status === 'COMPLETED' || (totalPairs > 0 && doneCount >= totalPairs);
  const shoeLines = shoes
    .slice(0, 5)
    .map((s) => {
      const modelPart = s.model ? ` ${s.model}` : '';
      return `• ${s.brand}${modelPart} (${s.serviceName})`;
    })
    .join('\n');
  const extraLine = shoes.length > 5 ? `\n• +${shoes.length - 5} pasang lainnya` : '';

  const billingLines = order.pricePending
    ? ['Status Harga: *BELUM DITENTUKAN* (akan dikonfirmasi lebih lanjut)']
    : remainingRp > 0
      ? [
          `Total Tagihan: ${formatRupiah(order.totalBillRp)}`,
          `Sudah Dibayar: ${formatRupiah(order.amountPaidRp)}`,
          `*Sisa Tagihan: ${formatRupiah(remainingRp)}*`,
        ]
      : ['Status Pembayaran: *LUNAS*'];

  const headerLine = allCompleted
    ? `Kabar baik! Sepatu pesanan *${order.orderNumber}* di ${shopName} sudah *SELESAI & SIAP DIAMBIL*.`
    : `Pengingat pesanan *${order.orderNumber}* di ${shopName} (${doneCount}/${totalPairs} selesai):`;

  return [
    `Halo Kak ${order.partnerName || order.customerName},`,
    headerLine,
    shoeLines ? `\nRingkasan layanan:\n${shoeLines}${extraLine}` : '',
    '',
    ...billingLines,
    '',
    'Cek progres & detail status sepatu:',
    trackingUrl,
    '',
    'Terima kasih!',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export type OrdersQuickFilterPreset = 'ALL' | 'READY_PICKUP' | 'UNPAID' | 'PRICE_PENDING' | 'OPEN' | 'IN_PROGRESS';

const PENDING_ORDERS_FILTER_KEY = 'reshoes_pending_orders_filter_v1';

export function setPendingOrdersFilter(preset: OrdersQuickFilterPreset): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(PENDING_ORDERS_FILTER_KEY, preset);
  } catch {
    // ignore storage restriction
  }
}

export function consumePendingOrdersFilter(): OrdersQuickFilterPreset | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_ORDERS_FILTER_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(PENDING_ORDERS_FILTER_KEY);
    if (
      raw === 'ALL' ||
      raw === 'READY_PICKUP' ||
      raw === 'UNPAID' ||
      raw === 'PRICE_PENDING' ||
      raw === 'OPEN' ||
      raw === 'IN_PROGRESS'
    ) {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}



