export type AppRole = 'OWNER' | 'ADMIN' | 'QC_INSPECTOR' | 'TECHNICIAN';

export const APP_ROLE_LABELS: Record<AppRole, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  QC_INSPECTOR: 'QC Inspector',
  TECHNICIAN: 'Teknisi',
};

export type ServiceCode = 'REGLUE' | 'DEEP_CLEAN' | 'REPAINT' | 'UNYELLOWING' | 'SWAP_SOLE';

export const SERVICE_CODE_LABELS: Record<ServiceCode, string> = {
  REGLUE: 'Reglue',
  DEEP_CLEAN: 'Deep Clean',
  REPAINT: 'Repaint',
  UNYELLOWING: 'Unyellowing',
  SWAP_SOLE: 'Swap Sole',
};

export function getServiceCategoryLabel(
  code: ServiceCode,
  workflowCategoryLabels?: Partial<Record<ServiceCode, string>> | null
): string {
  const custom = workflowCategoryLabels?.[code]?.trim();
  return custom || SERVICE_CODE_LABELS[code] || code;
}

export type OrderStatus = 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'ARCHIVED';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  OPEN: 'Baru Masuk',
  IN_PROGRESS: 'Diproses',
  COMPLETED: 'Selesai',
  ARCHIVED: 'Diarsipkan',
};

export type ShoeStatus = 'WAITING' | 'IN_PROGRESS' | 'PENDING_QC' | 'REWORK' | 'COMPLETED' | 'ARCHIVED';

export const SHOE_STATUS_LABELS: Record<ShoeStatus, string> = {
  WAITING: 'Waiting List',
  IN_PROGRESS: 'Dikerjakan',
  PENDING_QC: 'Menunggu QC',
  REWORK: 'Rework',
  COMPLETED: 'Selesai',
  ARCHIVED: 'Diarsipkan',
};

export type AssignmentStatus =
  | 'LOCKED'
  | 'WAITING'
  | 'READY'
  | 'CLAIMED'
  | 'IN_PROGRESS'
  | 'PENDING_QC'
  | 'APPROVED'
  | 'REWORK'
  | 'ARCHIVED';

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  LOCKED: 'Belum Dapat Dimulai',
  WAITING: 'Menunggu Giliran',
  READY: 'Siap Diambil',
  CLAIMED: 'Diambil Teknisi',
  IN_PROGRESS: 'Sedang Dikerjakan',
  PENDING_QC: 'Menunggu Persetujuan',
  APPROVED: 'Tahapan Selesai',
  REWORK: 'Perlu Perbaikan',
  ARCHIVED: 'Diarsipkan',
};

export type PhotoType = 'BEFORE' | 'PROCESS' | 'AFTER' | 'QC_EVIDENCE' | 'SHOE_INITIAL' | 'PAYROLL_RECEIPT';

export const PHOTO_TYPE_LABELS: Record<PhotoType, string> = {
  BEFORE: 'Foto Before',
  PROCESS: 'Foto Proses',
  AFTER: 'Foto After',
  QC_EVIDENCE: 'Bukti QC',
  SHOE_INITIAL: 'Kondisi Awal',
  PAYROLL_RECEIPT: 'Bukti Pembayaran',
};

export type OrderPhotoDocType = 'INITIAL_CONDITION' | 'DAMAGE_DETAIL' | 'PROCESS' | 'FINAL_RESULT';

export const ORDER_PHOTO_DOC_TYPE_LABELS: Record<OrderPhotoDocType, string> = {
  INITIAL_CONDITION: 'Kondisi Awal',
  DAMAGE_DETAIL: 'Foto Kerusakan',
  PROCESS: 'Proses',
  FINAL_RESULT: 'Hasil Akhir',
};

export type PayrollStatus = 'DRAFT' | 'REVIEWED' | 'APPROVED' | 'PARTIALLY_PAID' | 'PAID';

export const PAYROLL_STATUS_LABELS: Record<PayrollStatus, string> = {
  DRAFT: 'Draft',
  REVIEWED: 'Ditinjau',
  APPROVED: 'Disetujui',
  PARTIALLY_PAID: 'Dibayar Sebagian',
  PAID: 'Lunas',
};

export type PaidStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';

export const PAID_STATUS_LABELS: Record<PaidStatus, string> = {
  UNPAID: 'Belum Dibayar',
  PARTIALLY_PAID: 'Sebagian',
  PAID: 'Sudah Dibayar',
};

export type ArchiveStatus = 'GENERATED' | 'VERIFIED' | 'APPROVED' | 'RESET_EXECUTED';

export const ARCHIVE_STATUS_LABELS: Record<ArchiveStatus, string> = {
  GENERATED: 'Arsip Dibuat',
  VERIFIED: 'Terverifikasi',
  APPROVED: 'Disetujui Owner',
  RESET_EXECUTED: 'Reset Selesai',
};

export type ReportType =
  | 'PRODUCTION'
  | 'TECHNICIAN_PRODUCTIVITY'
  | 'TECHNICIAN_EARNINGS'
  | 'MONTHLY_PAYROLL'
  | 'QC_REPORT'
  | 'ORDER_HISTORY'
  | 'ARCHIVE_REPORT';

export const REPORT_TYPE_META: Record<ReportType, { title: string; subtitle: string }> = {
  PRODUCTION: {
    title: 'Laporan Produksi',
    subtitle: 'Ringkasan sepatu masuk, selesai, antrean & tahapan',
  },
  TECHNICIAN_PRODUCTIVITY: {
    title: 'Produktivitas Teknisi',
    subtitle: 'Total tahap, rata-rata waktu, QC pass & rework',
  },
  TECHNICIAN_EARNINGS: {
    title: 'Pendapatan Teknisi',
    subtitle: 'Rincian upah per tahap, pembayaran & outstanding',
  },
  MONTHLY_PAYROLL: {
    title: 'Laporan Payroll Bulanan',
    subtitle: 'Gross earnings, adjustment, dibayar & status payroll',
  },
  QC_REPORT: {
    title: 'Laporan Quality Control',
    subtitle: 'Statistik inspeksi, approve, reject & catatan QC',
  },
  ORDER_HISTORY: {
    title: 'Riwayat Order & Sepatu',
    subtitle: 'Histori pengerjaan lengkap per kode sepatu',
  },
  ARCHIVE_REPORT: {
    title: 'Laporan Arsip Dua Bulanan',
    subtitle: 'Ringkasan periode arsip, order & status reset',
  },
};

export type FinancialCategory =
  | 'BASIC_CLEANING'
  | 'DEEP_CLEANING'
  | 'SPECIALTY_MATERIAL_CARE'
  | 'RESTORATION_RECOLORING'
  | 'REPAIR_STRUCTURAL'
  | 'CUSTOM_ARTWORK'
  | 'ADDON_TREATMENTS'
  | 'EXPRESS_PRIORITY_FEES'
  | 'PICKUP_DELIVERY_FEES'
  | 'OTHER_OPERATIONAL_REVENUE';

export const FINANCIAL_CATEGORIES: FinancialCategory[] = [
  'BASIC_CLEANING',
  'DEEP_CLEANING',
  'SPECIALTY_MATERIAL_CARE',
  'RESTORATION_RECOLORING',
  'REPAIR_STRUCTURAL',
  'CUSTOM_ARTWORK',
  'ADDON_TREATMENTS',
  'EXPRESS_PRIORITY_FEES',
  'PICKUP_DELIVERY_FEES',
  'OTHER_OPERATIONAL_REVENUE',
];

export const FINANCIAL_CATEGORY_LABELS: Record<FinancialCategory, { label: string; shortLabel: string }> = {
  BASIC_CLEANING: { label: 'Cleaning Dasar', shortLabel: 'Basic Clean' },
  DEEP_CLEANING: { label: 'Deep Cleaning & Khusus', shortLabel: 'Deep Clean' },
  SPECIALTY_MATERIAL_CARE: { label: 'Perawatan Material Khusus', shortLabel: 'Material Care' },
  RESTORATION_RECOLORING: { label: 'Restorasi & Recoloring', shortLabel: 'Restorasi' },
  REPAIR_STRUCTURAL: { label: 'Perbaikan & Struktural', shortLabel: 'Repair' },
  CUSTOM_ARTWORK: { label: 'Custom & Artwork', shortLabel: 'Custom Art' },
  ADDON_TREATMENTS: { label: 'Add-on & Proteksi', shortLabel: 'Add-on' },
  EXPRESS_PRIORITY_FEES: { label: 'Biaya Express & Prioritas', shortLabel: 'Express' },
  PICKUP_DELIVERY_FEES: { label: 'Biaya Antar-Jemput', shortLabel: 'Antar-Jemput' },
  OTHER_OPERATIONAL_REVENUE: { label: 'Pendapatan Operasional Lainnya', shortLabel: 'Lainnya' },
};

export type OrderEntityType = 'CUSTOMER' | 'PARTNER';

export const ORDER_ENTITY_TYPE_LABELS: Record<OrderEntityType, string> = {
  CUSTOMER: 'Customer Retail',
  PARTNER: 'Mitra B2B / Reseller',
};

export type OrderPaymentStatus = 'UNPAID' | 'DP' | 'PARTIAL' | 'PAID' | 'REFUNDED' | 'CANCELLED';

export const ORDER_PAYMENT_STATUS_LABELS: Record<OrderPaymentStatus, string> = {
  UNPAID: 'Belum Bayar',
  DP: 'DP / Sebagian',
  PARTIAL: 'Cicilan / Sebagian',
  PAID: 'Lunas',
  REFUNDED: 'Refund',
  CANCELLED: 'Dibatalkan',
};

export type OrderSource = 'POS_COUNTER' | 'WHATSAPP' | 'B2B' | 'RESELLER';

export const ORDER_SOURCE_LABELS: Record<OrderSource, string> = {
  POS_COUNTER: 'POS Counter',
  WHATSAPP: 'WhatsApp / Online',
  B2B: 'B2B / Korporat',
  RESELLER: 'Reseller / Partner',
};

export type OpexStatus = 'DRAFT' | 'APPROVED' | 'REJECTED';

export const OPEX_STATUS_LABELS: Record<OpexStatus, string> = {
  DRAFT: 'Draft',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
};

export type OtherFinancialType = 'OTHER_INCOME' | 'OTHER_EXPENSE' | 'TAX_EXPENSE';

export const OTHER_FINANCIAL_TYPE_LABELS: Record<OtherFinancialType, string> = {
  OTHER_INCOME: 'Pendapatan Lainnya',
  OTHER_EXPENSE: 'Beban Lainnya (Bank/Bunga)',
  TAX_EXPENSE: 'Pajak Penghasilan',
};

export type OpexCategoryCode =
  | 'RENT_UTILITIES'
  | 'NON_TECH_PAYROLL'
  | 'MARKETING_PROMO'
  | 'ADMIN_OFFICE'
  | 'EQUIPMENT_MAINTENANCE'
  | 'PACKAGING_CONSUMABLES'
  | 'DELIVERY_TRANSPORT'
  | 'SOFTWARE_TECH'
  | 'MISCELLANEOUS_OPEX'
  | 'DEPRECIATION_AMORTIZATION';

export const OPEX_CATEGORIES: Array<{ code: OpexCategoryCode; label: string; examples: string }> = [
  { code: 'RENT_UTILITIES', label: 'Sewa & Utilitas', examples: 'Sewa ruko, listrik, air, internet, keamanan, sampah' },
  { code: 'NON_TECH_PAYROLL', label: 'Gaji & Tunjangan Non-Teknisi', examples: 'Gaji kasir, admin, CS, kurir, supervisor non-piece-rate' },
  { code: 'MARKETING_PROMO', label: 'Marketing & Promosi', examples: 'Meta/TikTok/Google Ads, KOL, voucher, brosur' },
  { code: 'ADMIN_OFFICE', label: 'Administrasi & Kantor', examples: 'ATK, cetak nota, biaya bank/QRIS, legal, akuntansi' },
  { code: 'EQUIPMENT_MAINTENANCE', label: 'Pemeliharaan Peralatan', examples: 'Servis UV box, pengering, kompresor, airbrush' },
  { code: 'PACKAGING_CONSUMABLES', label: 'Packaging & Perlengkapan', examples: 'Paper bag, box, tag sepatu, silica gel, lakban' },
  { code: 'DELIVERY_TRANSPORT', label: 'Transportasi & Antar-Jemput', examples: 'BBM, parkir, kurir pihak ketiga, tol' },
  { code: 'SOFTWARE_TECH', label: 'Software & Teknologi', examples: 'Langganan POS, cloud, domain, WA bisnis' },
  { code: 'MISCELLANEOUS_OPEX', label: 'Operasional Lainnya', examples: 'Konsumsi tim, kebersihan toko, perlengkapan darurat' },
  { code: 'DEPRECIATION_AMORTIZATION', label: 'Depresiasi & Amortisasi', examples: 'Penyusutan mesin, renovasi & aset tetap' },
];

export type FinancialPeriodFilter =
  | 'TODAY'
  | 'YESTERDAY'
  | 'THIS_WEEK'
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'THIS_QUARTER'
  | 'THIS_YEAR'
  | 'CUSTOM';

export const FINANCIAL_PERIOD_LABELS: Record<FinancialPeriodFilter, string> = {
  TODAY: 'Hari Ini',
  YESTERDAY: 'Kemarin',
  THIS_WEEK: 'Minggu Ini',
  THIS_MONTH: 'Bulan Ini',
  LAST_MONTH: 'Bulan Lalu',
  THIS_QUARTER: 'Kuartal Ini',
  THIS_YEAR: 'Tahun Ini',
  CUSTOM: 'Kustom',
};

export type OwnerFinancialReportType =
  | 'PNL_MONTHLY'
  | 'PNL_ANNUAL'
  | 'DAILY_OPERATION'
  | 'OPEX_DETAIL'
  | 'SERVICE_PROFITABILITY'
  | 'FINANCIAL_PERFORMANCE'
  | 'OWNER_EXECUTIVE_SUMMARY';

export const OWNER_REPORT_META: Record<OwnerFinancialReportType, { title: string; subtitle: string }> = {
  PNL_MONTHLY: {
    title: 'Laporan Laba Rugi (Bulanan / Periode)',
    subtitle: 'Pendapatan diakui, biaya bahan, upah teknisi, OPEX & laba bersih',
  },
  PNL_ANNUAL: {
    title: 'Laporan Laba Rugi Tahunan',
    subtitle: 'Rekapitulasi performa keuangan tahun berjalan vs periode sebelumnya',
  },
  DAILY_OPERATION: {
    title: 'Laporan Operasional Harian',
    subtitle: 'Order baru, pasang sepatu, pendapatan diakui & kontribusi harian',
  },
  OPEX_DETAIL: {
    title: 'Laporan Pengeluaran Operasional (OPEX)',
    subtitle: 'Rincian biaya operasional per kategori, status & rasio OPEX',
  },
  SERVICE_PROFITABILITY: {
    title: 'Laporan Profitabilitas Layanan',
    subtitle: 'Kontribusi margin per layanan, kuadran performa & rekomendasi harga',
  },
  FINANCIAL_PERFORMANCE: {
    title: 'Laporan Kinerja & Target Keuangan',
    subtitle: 'Pencapaian terhadap target Owner, efisiensi unit & kesehatan margin',
  },
  OWNER_EXECUTIVE_SUMMARY: {
    title: 'Ringkasan Eksekutif Owner & Analisis AI',
    subtitle: 'KPI inti, narasi eksekutif, risiko bisnis & rencana aksi prioritas',
  },
};

export type InventoryMovementType =
  | 'STOCK_IN'
  | 'STOCK_OUT_ORDER'
  | 'STOCK_OUT_MANUAL'
  | 'REORDER_RESTOCK'
  | 'ADJUSTMENT';

export const INVENTORY_MOVEMENT_LABELS: Record<InventoryMovementType, string> = {
  STOCK_IN: 'Stok Masuk',
  STOCK_OUT_ORDER: 'Keluar Otomatis (Order)',
  STOCK_OUT_MANUAL: 'Stok Keluar Manual',
  REORDER_RESTOCK: 'Reorder / Restock',
  ADJUSTMENT: 'Penyesuaian Stok',
};

export type PrinterConnectionType = 'BROWSER_PRINT' | 'THERMAL_BRIDGE';

export const PRINTER_CONNECTION_LABELS: Record<PrinterConnectionType, { label: string; description: string }> = {
  BROWSER_PRINT: {
    label: 'Cetak Sistem / Browser Print (Wi-Fi / LAN / USB / PDF)',
    description: 'Menggunakan dialog cetak browser/sistem dengan layout thermal 58mm/80mm siap cetak atau simpan PDF',
  },
  THERMAL_BRIDGE: {
    label: 'Printer Thermal ESC/POS (58mm/80mm)',
    description: 'Layout teks & ESC/POS ringkas untuk printer thermal atau jembatan cetak lokal',
  },
};

export type ReceiptFontSize = 'SMALL' | 'NORMAL' | 'LARGE';

export const RECEIPT_FONT_SIZE_LABELS: Record<ReceiptFontSize, string> = {
  SMALL: 'Kecil (Compact)',
  NORMAL: 'Normal (Standar)',
  LARGE: 'Besar (Tegas)',
};

export type WhatsAppTemplateKey =
  | 'RECEIPT_POS'
  | 'ORDER_RECEIVED'
  | 'IDENTIFY'
  | 'PREPARE'
  | 'TREAT'
  | 'BOND'
  | 'PRESS'
  | 'CURE'
  | 'INSPECT'
  | 'READY_FOR_PICKUP';

export const WA_TEMPLATE_META: Record<WhatsAppTemplateKey, { label: string; category: 'POS' | 'TAHAP' }> = {
  RECEIPT_POS: { label: 'Kwitansi / Bukti Order POS', category: 'POS' },
  ORDER_RECEIVED: { label: 'A. Order Telah Diterima', category: 'TAHAP' },
  IDENTIFY: { label: 'B. Pemeriksaan Selesai (IDENTIFY)', category: 'TAHAP' },
  PREPARE: { label: 'C. Persiapan Selesai (PREPARE)', category: 'TAHAP' },
  TREAT: { label: 'C2. Perawatan Material (TREAT)', category: 'TAHAP' },
  BOND: { label: 'D. Bonding / Perekatan Selesai (BOND)', category: 'TAHAP' },
  PRESS: { label: 'E. Pressing Selesai (PRESS)', category: 'TAHAP' },
  CURE: { label: 'F. Curing / Pengeringan Selesai (CURE)', category: 'TAHAP' },
  INSPECT: { label: 'G. Pemeriksaan Akhir / QC Selesai (INSPECT)', category: 'TAHAP' },
  READY_FOR_PICKUP: { label: 'H. Order Siap Diambil / Dikirim', category: 'TAHAP' },
};

export type WhatsAppDeliveryStatus =
  | 'NOT_SENT'
  | 'PENDING_APPROVAL'
  | 'OPENED_IN_WHATSAPP'
  | 'QUEUED_AGENT'
  | 'SENT_AUTO'
  | 'DELIVERED'
  | 'READ'
  | 'SKIPPED_UNCONFIGURED'
  | 'FAILED_AUTO'
  | 'FAILED';

export const WA_DELIVERY_STATUS_LABELS: Record<WhatsAppDeliveryStatus, string> = {
  NOT_SENT: 'Belum Dikirim',
  PENDING_APPROVAL: 'Menunggu Persetujuan Admin',
  OPENED_IN_WHATSAPP: 'Dibuka di WhatsApp',
  QUEUED_AGENT: 'Antrean Agent WA',
  SENT_AUTO: 'Terkirim Otomatis',
  DELIVERED: 'Diterima',
  READ: 'Dibaca',
  SKIPPED_UNCONFIGURED: 'Menunggu Konfigurasi WA API',
  FAILED_AUTO: 'Gagal Kirim Otomatis',
  FAILED: 'Gagal',
};

export type AppearanceMode = 'light' | 'dark' | 'system';

export type ImageStorageProvider = 'GOOGLE_DRIVE' | 'LOCAL_ARCHIVE';

export interface WorkshopMember {
  id: string;
  uid: string;
  firebaseUid?: string | null;
  email: string;
  displayName: string;
  role: AppRole;
  slotCode: string;
  linkedTechnicianId?: string | null;
  pinCode?: string;
  hasPin?: boolean;
  pinUpdatedAt?: number | null;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WorkshopInvite {
  id: string;
  email: string;
  displayName: string;
  role: AppRole;
  slotCode: string;
  linkedTechnicianId?: string | null;
  active: boolean;
  claimedByUid?: string | null;
  createdByUid: string;
  createdAt: number;
}

export type TechnicianLevelCode = 'JUNIOR' | 'INTERMEDIATE' | 'SENIOR' | 'SPECIALIST';

export const TECHNICIAN_LEVEL_LABELS: Record<TechnicianLevelCode, string> = {
  JUNIOR: 'Junior',
  INTERMEDIATE: 'Intermediate',
  SENIOR: 'Senior',
  SPECIALIST: 'Specialist',
};

export type WagePolicyMethod =
  | 'STAGE_BASED'
  | 'TECHNICIAN_BASED'
  | 'HYBRID'
  | 'PERCENTAGE_OF_PRICE';

export const WAGE_POLICY_METHOD_LABELS: Record<WagePolicyMethod, string> = {
  STAGE_BASED: 'Stage-Based (Tarif Tahapan)',
  TECHNICIAN_BASED: 'Technician-Based (Tarif Level Teknisi)',
  HYBRID: 'Hybrid (Kombinasi Tahap + Level)',
  PERCENTAGE_OF_PRICE: 'Persentase Harga Layanan (%)',
};

export type TemplateWageCalculationMode = 'FIXED_RP' | 'PERCENT_OF_PRICE';

export type EarningApprovalStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'PAID';

export interface Technician {
  id: string;
  linkedAccountId?: string | null;
  name: string;
  phone?: string | null;
  roleTitle: AppRole;
  skills: ServiceCode[];
  level?: TechnicianLevelCode;
  baseWageRateRp?: number;
  active: boolean;
  maxActiveTasks: number;
  createdAt: number;
  updatedAt: number;
}

export interface ServiceStageConfig {
  stageCode: string;
  name: string;
  description: string;
  orderIndex: number;
  tariffRp: number;
  /** Persentase upah dari harga layanan POS pada tahap ini (opsional, digunakan saat mode persentase) */
  tariffPct?: number;
  estimatedMinutes: number;
  requiredSkill: ServiceCode;
  requirePhotoBefore: boolean;
  requirePhotoProcess: boolean;
  requirePhotoAfter: boolean;
  requireQc: boolean;
  active: boolean;
}

export interface ServiceTemplate {
  id: string;
  code: ServiceCode;
  /** Nama kategori alur kerja yang dapat diedit / disinkronkan dengan template */
  categoryName?: string | null;
  name: string;
  description?: string | null;
  /** Mode perhitungan upah template: FIXED_RP (default) atau PERCENT_OF_PRICE (misal 40% dari harga layanan) */
  wageCalculationMode?: TemplateWageCalculationMode;
  /** Total persentase upah teknisi dari harga layanan POS (misal 40 = 40%) */
  wagePricePct?: number;
  /** Cara pembagian persentase ke tahapan aktif */
  wagePctSplitMode?: 'EQUAL' | 'CUSTOM_STAGE_PCT';
  version: number;
  active: boolean;
  stageConfigs: ServiceStageConfig[];
  createdAt: number;
  updatedAt: number;
}

export interface MasterServiceItem {
  catalogCode: string;
  displayName: string;
  groupName: string;
  financialCategory: FinancialCategory;
  workshopServiceCode: ServiceCode;
  /** Referensi langsung ke template alur kerja spesifik yang dikonfigurasi */
  templateId?: string | null;
  defaultPosPriceRp: number;
  defaultDirectMaterialCostRp: number;
  isAddon?: boolean;
  linkedInventoryItemId?: string | null;
  inventoryUsageQty: number;
  active: boolean;
  sortOrder: number;
}

export interface InventoryItem {
  id: string;
  skuCode: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  reorderLevel: number;
  reorderTargetQty: number;
  unitCostRp: number;
  supplierName?: string | null;
  notes?: string | null;
  active: boolean;
  updatedAt: number;
}

export interface InventoryMovement {
  id: string;
  itemId: string;
  itemName: string;
  movementType: InventoryMovementType;
  quantityDelta: number;
  stockBefore: number;
  stockAfter: number;
  unitCostRp: number;
  referenceOrderId?: string | null;
  referenceOrderNumber?: string | null;
  referenceShoeCode?: string | null;
  notes?: string | null;
  actorUid: string;
  actorName: string;
  createdAt: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  entityType?: OrderEntityType;
  customerId?: string | null;
  partnerId?: string | null;
  partnerName?: string | null;
  partnerOrderNumber?: string | null;
  customerName: string;
  customerPhone?: string | null;
  notes?: string | null;
  status: OrderStatus;
  totalShoes: number;
  archived: boolean;
  archiveBatchId?: string | null;
  deadlineMillis: number;
  createdAt: number;
  updatedAt: number;
  posSubtotalRp: number;
  expressFeeRp: number;
  deliveryFeeRp: number;
  discountRp: number;
  otherDirectCostRp?: number;
  totalBillRp: number;
  downPaymentRp: number;
  amountPaidRp: number;
  paymentStatus: OrderPaymentStatus;
  pricePending?: boolean;
  paymentMethod?: string | null;
  orderSource: OrderSource;
  recognizedAtMillis?: number | null;
  version?: number;
  updatedBy?: string | null;
  deletedAt?: number | null;
  syncStatus?: string | null;
}

export type ShoeQueueStatus = 'ACTIVE' | 'HOLD' | 'BLOCKED' | 'COMPLETED';

export const SHOE_QUEUE_STATUS_LABELS: Record<ShoeQueueStatus, string> = {
  ACTIVE: 'Aktif di Antrean',
  HOLD: 'Ditahan (Hold)',
  BLOCKED: 'Tertahan (Blocked)',
  COMPLETED: 'Selesai',
};

export interface Shoe {
  id: string;
  orderId: string;
  orderNumber: string;
  shoeCode: string;
  queueCode?: string;
  entityType?: OrderEntityType;
  customerId?: string | null;
  partnerId?: string | null;
  partnerName?: string | null;
  customerName: string;
  brand: string;
  model?: string | null;
  color?: string | null;
  material?: string | null;
  serviceCode: ServiceCode;
  serviceName: string;
  serviceLines?: ShoeServiceLine[];
  templateId: string;
  templateVersion: number;
  initialConditionNotes?: string | null;
  qrPayload: string;
  status: ShoeStatus;
  currentStageIndex: number;
  totalStages: number;
  archived: boolean;
  archiveBatchId?: string | null;
  deadlineMillis: number;
  createdAt: number;
  updatedAt: number;
  serviceCatalogCode: string;
  financialCategory: FinancialCategory;
  posPriceRp: number;
  pricePending?: boolean;
  directMaterialCostRp: number;
  otherDirectCostRp?: number;
  recognizedRevenueAtMillis?: number | null;
  globalQueueSeq?: number;
  queueStatus?: ShoeQueueStatus;
  holdReason?: string | null;
  heldById?: string | null;
  heldAtMillis?: number | null;
  stageTransitionFlag?: boolean;
  lastStageTransitionAtMillis?: number | null;
  isExpressPriority?: boolean;
  priorityReason?: string | null;
  version?: number;
  updatedBy?: string | null;
  deletedAt?: number | null;
  syncStatus?: string | null;
}

export interface WorkAssignment {
  id: string;
  orderId: string;
  orderNumber: string;
  shoeId: string;
  shoeCode: string;
  shoeSummary?: string | null;
  serviceCode: ServiceCode;
  serviceName: string;
  templateId?: string | null;
  stageCode: string;
  stageName: string;
  stageOrder: number;
  requiredSkill: ServiceCode;
  estimatedMinutes: number;
  wageSnapshotRp: number;
  wageSourceMode?: 'POLICY' | 'FIXED_AMOUNT' | 'PERCENT_OF_PRICE';
  wagePercentSnapshot?: number | null;
  serviceLinePriceRp?: number | null;
  requireQc: boolean;
  requirePhotoBefore: boolean;
  requirePhotoProcess: boolean;
  requirePhotoAfter: boolean;
  status: AssignmentStatus;
  technicianId?: string | null;
  technicianName?: string | null;
  assignedToAccountId?: string | null;
  workNotes?: string | null;
  qcRejectionReason?: string | null;
  reworkCount: number;
  photoCount: number;
  archived: boolean;
  archiveBatchId?: string | null;
  deadlineMillis: number;
  queueNumber?: number;
  stageQueueKey?: string;
  claimedAtMillis?: number | null;
  startedAtMillis?: number | null;
  completedAtMillis?: number | null;
  approvedAtMillis?: number | null;
  ownerForceUnlocked?: boolean;
  ownerUnlockedById?: string | null;
  ownerUnlockedByName?: string | null;
  ownerUnlockedAtMillis?: number | null;
  ownerUnlockReason?: string | null;
  createdAt: number;
  updatedAt: number;
  version?: number;
  updatedBy?: string | null;
  deletedAt?: number | null;
  syncStatus?: string | null;
}

export type MediaUploadStatus =
  | 'LOCAL_PENDING'
  | 'WAITING_UPLOAD'
  | 'UPLOADING'
  | 'SERVER_RECEIVED'
  | 'STORAGE_VERIFIED'
  | 'METADATA_COMMITTED'
  | 'COMPLETED'
  | 'FAILED'
  | 'RETRYING'
  | 'CANCELLED';

export type MediaVariant = 'THUMBNAIL' | 'MEDIUM' | 'ORIGINAL';
export type MediaStorageProvider = 'FIREBASE_STORAGE' | 'SERVER_DURABLE' | 'GOOGLE_DRIVE' | 'LEGACY_INLINE' | 'MISSING';
export type MediaSourcePlatform = 'ANDROID_APK' | 'WEB' | 'SERVER';
export type MediaMigrationStatus = 'PENDING' | 'MIGRATED' | 'MISSING_SOURCE' | 'FAILED' | 'NOT_NEEDED';

export interface WorkPhoto {
  id: string;
  photoId?: string;
  workshopId?: string | null;
  assignmentId: string;
  orderId?: string | null;
  shoeId?: string | null;
  shoeCode?: string | null;
  photoType: PhotoType;
  imageDataUrl: string;
  thumbnailPath?: string | null;
  mediumPath?: string | null;
  originalPath?: string | null;
  thumbnailUrl?: string | null;
  mediumUrl?: string | null;
  originalUrl?: string | null;
  storageProvider?: MediaStorageProvider | null;
  storageBucket?: string | null;
  sourcePlatform?: MediaSourcePlatform | null;
  deviceId?: string | null;
  uploadStatus?: MediaUploadStatus;
  driveFileId?: string | null;
  checksumSha256?: string | null;
  mimeType?: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  verifiedAt?: number | null;
  caption?: string | null;
  uploadedById: string;
  uploadedByName: string;
  fileSizeBytes: number;
  version?: number;
  updatedAt?: number;
  createdAt: number;
  deletedAt?: number | null;
}

export interface OrderPhoto {
  id: string;
  photoId?: string;
  workshopId?: string | null;
  orderId: string;
  shoeId?: string | null;
  assignmentId?: string | null;
  docType: OrderPhotoDocType;
  imageDataUrl: string;
  thumbnailPath?: string | null;
  mediumPath?: string | null;
  originalPath?: string | null;
  thumbnailUrl?: string | null;
  mediumUrl?: string | null;
  originalUrl?: string | null;
  storageProvider?: MediaStorageProvider | null;
  storageBucket?: string | null;
  sourcePlatform?: MediaSourcePlatform | null;
  deviceId?: string | null;
  uploadStatus?: MediaUploadStatus;
  driveFileId?: string | null;
  checksumSha256?: string | null;
  mimeType?: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  verifiedAt?: number | null;
  isPrimary: boolean;
  caption?: string | null;
  uploadedById: string;
  uploadedByName: string;
  fileSizeBytes: number;
  version?: number;
  updatedAt?: number;
  createdAt: number;
  deletedAt?: number | null;
}

export interface QcInspection {
  id: string;
  assignmentId: string;
  shoeId: string;
  shoeCode: string;
  serviceName: string;
  stageName: string;
  technicianId: string;
  technicianName: string;
  inspectorId: string;
  inspectorName: string;
  result: 'APPROVED' | 'REJECTED';
  notes?: string | null;
  rejectionReason?: string | null;
  createdAt: number;
}

export interface TechnicianEarning {
  id: string;
  technicianId: string;
  technicianName: string;
  technicianLevel?: TechnicianLevelCode;
  wageMethod?: WagePolicyMethod;
  wageRateSnapshotRp?: number;
  wagePercentSnapshot?: number | null;
  serviceLinePriceRp?: number | null;
  approvalStatus?: EarningApprovalStatus;
  assignmentId: string;
  shoeId: string;
  shoeCode: string;
  serviceName: string;
  stageName: string;
  amountRp: number;
  periodMonth: string;
  payrollId?: string | null;
  paidStatus: PaidStatus;
  earnedAtMillis: number;
  createdAt: number;
}

export interface Payroll {
  id: string;
  technicianId: string;
  technicianName: string;
  periodMonth: string;
  stageCount: number;
  grossEarningsRp: number;
  adjustmentTotalRp: number;
  totalPaidRp: number;
  outstandingRp: number;
  status: PayrollStatus;
  approvedById?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PayrollPayment {
  id: string;
  payrollId: string;
  technicianId: string;
  technicianName: string;
  periodMonth: string;
  amountRp: number;
  method: string;
  referenceNote?: string | null;
  receiptImageDataUrl?: string | null;
  recordedById: string;
  recordedByName: string;
  createdAt: number;
}

export interface FinancialAdjustment {
  id: string;
  payrollId: string;
  technicianId: string;
  technicianName: string;
  periodMonth: string;
  amountRp: number;
  reason: string;
  createdById: string;
  createdByName: string;
  createdAt: number;
}

export interface ArchiveBatch {
  id: string;
  periodLabel: string;
  startMonth: string;
  endMonth: string;
  orderCount: number;
  shoeCount: number;
  assignmentCount: number;
  photoCount: number;
  totalEarningsRp: number;
  totalPaidRp: number;
  payrollClear: boolean;
  qcClear: boolean;
  integrityHash: string;
  status: ArchiveStatus;
  approvedById?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: AppRole;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: number;
}

export type BackupPhotoResolutionMode = 'ALL_VARIANTS' | 'ORIGINAL_ONLY' | 'MEDIUM_COMPACT';

export interface BackupSettings {
  includeAllPhotos: boolean;
  photoResolutionMode: BackupPhotoResolutionMode;
  includeOrderAndWorkPhotos: boolean;
  includeFinanceReceipts: boolean;
  includeKasDapurAttachments: boolean;
  includeHrisAttendancePhotos: boolean;
  includePhotosInCheckpoint: boolean;
  includePhotosInDrive: boolean;
  includePhotosInSupabase: boolean;
  retentionCheckpointCount: number;
  autoBackupIntervalMinutes: number;
  updatedAt: number;
}

export interface BackupMediaPayloadEntry {
  photoId: string;
  asset: MediaAsset;
  localOriginalPath?: string | null;
  localMediumPath?: string | null;
  localThumbnailPath?: string | null;
  originalDataUrl?: string | null;
  mediumDataUrl?: string | null;
  thumbnailDataUrl?: string | null;
}

export interface BackupPhotoInventorySummary {
  totalPhotosCount: number;
  mediaAssetsCount: number;
  mediaAssetsBytes: number;
  orderPhotosCount: number;
  workPhotosCount: number;
  payrollReceiptsCount: number;
  opexReceiptsCount: number;
  kasDapurAttachmentsCount: number;
  kasDapurRequestAttachmentsCount: number;
  hrisSelfiesCount: number;
  hrisLeaveAttachmentsCount: number;
  hrisCorrectionEvidencesCount: number;
  inlineLegacyPhotosCount: number;
  estimatedTotalBytes: number;
  missingBinaryVariantsCount: number;
}

export interface BackupClientPreferences {
  appearanceMode?: AppearanceMode;
  uiPrefs?: Record<string, unknown> | null;
  sidebarGroups?: Record<string, boolean> | null;
  navFocusMode?: boolean | null;
  serverUrl?: string | null;
  exportedFrom?: 'WEB' | 'ANDROID_APK';
}

export interface PortableBackupManifest {
  includePhotos: boolean;
  forceAll?: boolean;
  photoResolutionMode: BackupPhotoResolutionMode | 'NONE';
  mediaPayloadsCount: number;
  mediaPayloadsBytes: number;
  photoInventory: BackupPhotoInventorySummary;
  categoriesIncluded: {
    orderAndWorkPhotos: boolean;
    financeReceipts: boolean;
    kasDapurAttachments: boolean;
    hrisAttendancePhotos: boolean;
  };
  dataCounts?: {
    orders: number;
    shoes: number;
    assignments: number;
    customers: number;
    partners: number;
    members: number;
    invites: number;
    pinRecords: number;
    templates: number;
    catalogItems: number;
    inventoryItems: number;
    operatingExpenses: number;
    payrollPayments: number;
    kasDapurTransactions: number;
    attendanceRecords: number;
    sopDocuments: number;
    whatsappTemplates: number;
    settingsIncluded: boolean;
  };
}

export interface SystemSettings {
  id: string;
  shopName: string;
  maxActiveTasksPerTech: number;
  orderSequence: number;
  queueSequenceCounter?: number;
  biMonthlyCycleMonths: number;
  lastArchivePeriod?: string | null;
  nextArchiveSchedule?: string | null;
  imageStorageProvider: ImageStorageProvider;
  driveWebAppUrl?: string | null;
  driveRootFolderId?: string | null;
  googleSheetId?: string | null;
  wagePolicyMethod?: WagePolicyMethod;
  levelRatesRp?: Record<TechnicianLevelCode, number>;
  hybridStageSharePct?: number;
  defaultPriceWagePct?: number;
  workflowCategoryLabels?: Partial<Record<ServiceCode, string>>;
  deadlineWarningHours?: number;
  deadlineNearHours?: number;
  deadlineCriticalHours?: number;
  slaIncludeHoldTime?: boolean;
  autoBackupSupabase?: boolean;
  autoSyncFirestore?: boolean;
  backupSettings?: BackupSettings;
  updatedAt: number;
}

export interface OperatingExpense {
  id: string;
  expenseDateMillis: number;
  categoryCode: OpexCategoryCode;
  categoryName: string;
  title: string;
  description?: string | null;
  amountRp: number;
  paymentMethod: string;
  vendorName?: string | null;
  paymentAccount?: string | null;
  receiptImageDataUrl?: string | null;
  status: OpexStatus;
  createdById: string;
  createdByName: string;
  approvedById?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface OwnerFinancialTarget {
  id: string;
  periodLabel: string;
  targetMonthlyRevenueRp: number;
  targetContributionMarginPct: number;
  targetOperatingProfitMarginPct: number;
  maxOpexRatioPct: number;
  updatedById: string;
  updatedAt: number;
}

export interface FinancialPeriodSnapshot {
  id: string;
  periodLabel: string;
  periodStartMillis: number;
  periodEndMillis: number;
  recognizedRevenueRp: number;
  directMaterialCostRp: number;
  approvedTechnicianWagesRp: number;
  contributionProfitRp: number;
  totalOpexRp: number;
  operatingProfitRp: number;
  otherIncomeRp: number;
  otherExpenseRp: number;
  taxExpenseRp: number;
  netProfitRp: number;
  totalOrdersCount: number;
  totalPairsCount: number;
  lockedById: string;
  lockedByName: string;
  lockedAtMillis: number;
}

export interface OtherFinancialEntry {
  id: string;
  entryDateMillis: number;
  entryType: OtherFinancialType;
  title: string;
  notes?: string | null;
  amountRp: number;
  createdById: string;
  createdByName: string;
  createdAt: number;
}

export interface PrinterReceiptSettings {
  id: string;
  connectionType: PrinterConnectionType;
  printerDeviceLabel: string;
  paperWidthMm: number;
  fontSize: ReceiptFontSize;
  marginMm: number;
  lineSpacingPx: number;
  copies: number;
  businessName: string;
  tagline: string;
  addressContact: string;
  receiptTitle: string;
  policyNotes: string;
  closingMessage: string;
  showLogo: boolean;
  showCustomerPhone: boolean;
  showCashierName: boolean;
  showDeadlineEstimate: boolean;
  updatedById: string;
  updatedAt: number;
}

export interface WhatsAppTemplate {
  templateKey: WhatsAppTemplateKey;
  title: string;
  body: string;
  active: boolean;
  requireAdminApproval: boolean;
  updatedById: string;
  updatedAt: number;
}

export interface WhatsAppMessageLog {
  id: string;
  eventKey: string;
  orderId: string;
  orderNumber: string;
  shoeId?: string | null;
  stageCode?: string | null;
  templateKey: WhatsAppTemplateKey;
  recipientPhone: string;
  messageBody: string;
  status: WhatsAppDeliveryStatus;
  isResend: boolean;
  errorMessage?: string | null;
  provider?: 'WA_ME' | 'META_CLOUD_API';
  providerMessageId?: string | null;
  providerStatus?: string | null;
  autoTriggered?: boolean;
  deliveredAt?: number | null;
  readAt?: number | null;
  updatedAt?: number | null;
  sentById: string;
  sentByName: string;
  createdAt: number;
}

export interface WhatsAppAgentConfig {
  enabled: boolean;
  autoSendOnAllCompleted: boolean;
  autoReplyInbound?: boolean;
  sendToPartners: boolean;
  templateKey: WhatsAppTemplateKey;
  useMetaTemplate: boolean;
  metaTemplateName: string;
  metaTemplateLanguage: string;
  shopNameOverride: string;
  updatedById: string;
  updatedByName: string;
  updatedAt: number;
}

export interface WhatsAppAgentEnvStatus {
  configured: boolean;
  graphApiVersion: string;
  phoneNumberIdMasked: string | null;
  hasBusinessAccountId: boolean;
  hasWebhookVerifyToken: boolean;
  hasAppSecret: boolean;
  defaultMetaTemplateName: string | null;
  missingEnvVars: string[];
}

export interface WhatsAppAgentOrderItem {
  orderId: string;
  orderNumber: string;
  customerName: string;
  partnerName?: string | null;
  recipientPhone: string;
  totalShoes: number;
  completedShoes: number;
  pricePending: boolean;
  orderStatus: OrderStatus;
  autoStatus: WhatsAppDeliveryStatus | 'READY_TO_SEND';
  lastLogId: string | null;
  lastError: string | null;
  lastUpdatedAt: number | null;
  providerMessageId: string | null;
  previewMessage: string;
}

export interface WhatsAppAgentStatusResponse {
  config: WhatsAppAgentConfig;
  env: WhatsAppAgentEnvStatus;
  webhookPath: string;
  counts: {
    completedOrders: number;
    queued: number;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    skippedUnconfigured: number;
    readyToSend: number;
  };
  orders: WhatsAppAgentOrderItem[];
  recentLogs: WhatsAppMessageLog[];
}

export interface StageProgressHistory {
  id: string;
  orderId: string;
  orderNumber: string;
  shoeId: string;
  shoeCode: string;
  assignmentId: string;
  stageCode: string;
  stageName: string;
  previousStageName?: string | null;
  nextStageName?: string | null;
  previousStatus: string;
  newStatus: string;
  actorId: string;
  actorName: string;
  notes?: string | null;
  whatsappEventKey?: string | null;
  createdAt: number;
}

export interface ShoeServiceLine {
  id?: string;
  serviceCatalogCode: string;
  catalogDisplayName: string;
  serviceCode: ServiceCode;
  templateId?: string | null;
  financialCategory: FinancialCategory;
  posPriceRp: number;
  directMaterialCostRp: number;
  otherDirectCostRp?: number;
  linkedInventoryItemId?: string | null;
  inventoryUsageQty: number;
}

export interface NewShoeInput {
  brand: string;
  model: string;
  color: string;
  material: string;
  serviceCode: ServiceCode;
  templateId?: string | null;
  initialConditionNotes: string;
  serviceCatalogCode: string;
  catalogDisplayName: string;
  financialCategory: FinancialCategory;
  posPriceRp: number;
  directMaterialCostRp: number;
  otherDirectCostRp?: number;
  deadlineMillis?: number;
  deadlineDays?: number;
  linkedInventoryItemId?: string | null;
  inventoryUsageQty: number;
  services?: ShoeServiceLine[];
}

export interface PosOrderBillingInput {
  entityType?: OrderEntityType;
  customerId?: string | null;
  partnerId?: string | null;
  partnerOrderNumber?: string | null;
  expressFeeRp: number;
  deliveryFeeRp: number;
  discountRp: number;
  otherDirectCostRp?: number;
  amountPaidRp: number;
  pricePending?: boolean;
  paymentMethod: string;
  paymentNotes?: string | null;
  orderSource: OrderSource;
}

export interface DryRunResetSummary {
  eligibleOrders: number;
  eligibleShoes: number;
  eligibleAssignments: number;
  blockedPendingQc: number;
  blockedRework: number;
  blockedUnpaidPayrolls: number;
  canExecute: boolean;
}

export interface MonthlyOrderBucket {
  periodMonth: string;
  monthLabel: string;
  totalOrders: number;
  totalShoes: number;
  completedOrders: number;
  activeOrders: number;
  archivedOrders: number;
  totalBillRp: number;
  paidBillRp: number;
  hasPendingQcOrRework: boolean;
  orderIds: string[];
  hasUnpaidOrders: boolean;
}

export interface MonthlyOrderBatchResetPlan {
  selectedMonths: string[];
  ordersToReset: number;
  shoesToReset: number;
  assignmentsToReset: number;
  photosToReset: number;
  activeOrdersIncluded: number;
  pendingQcOrReworkCount: number;
  unpaidOrdersCount: number;
  totalReceivablesAtRiskRp: number;
  archivedOrdersIncluded: number;
  confirmationPhrase: string;
  canExecute: boolean;
  blockerReason?: string | null;
}

export type ProductionNotificationType =
  | 'NEW_ORDER'
  | 'TECHNICIAN_TURN'
  | 'STAGE_COMPLETED'
  | 'REMINDER'
  | 'OVERDUE'
  | 'REWORK'
  | 'HOLD'
  | 'HOLD_APPROVED'
  | 'HOLD_REJECTED'
  | 'QC_APPROVED'
  | 'ATTENDANCE_CHECKIN'
  | 'ATTENDANCE_LATE'
  | 'ATTENDANCE_ABSENT_ALERT'
  | 'ATTENDANCE_GPS_ALERT'
  | 'ATTENDANCE_LEAVE'
  | 'ATTENDANCE_CORRECTION'
  | 'ATTENDANCE_PENALTY'
  | 'KAS_DAPUR_INCOME'
  | 'KAS_DAPUR_EXPENSE'
  | 'KAS_DAPUR_REQUEST'
  | 'KAS_DAPUR_APPROVED'
  | 'KAS_DAPUR_LOW_BALANCE'
  | 'KAS_DAPUR_LIMIT_ALERT'
  | 'KAS_DAPUR_UNRECONCILED';

export const PRODUCTION_NOTIFICATION_LABELS: Record<ProductionNotificationType, string> = {
  NEW_ORDER: 'Order Baru',
  TECHNICIAN_TURN: 'Giliran Teknisi',
  STAGE_COMPLETED: 'Tahapan Selesai',
  REMINDER: 'Pengingat',
  OVERDUE: 'Keterlambatan',
  REWORK: 'Rework',
  HOLD: 'Permintaan Hold',
  HOLD_APPROVED: 'Hold Disetujui',
  HOLD_REJECTED: 'Hold Ditolak',
  QC_APPROVED: 'QC Disetujui',
  ATTENDANCE_CHECKIN: 'Absen Masuk',
  ATTENDANCE_LATE: 'Terlambat Absen',
  ATTENDANCE_ABSENT_ALERT: 'Potensi Mangkir',
  ATTENDANCE_GPS_ALERT: 'Peringatan GPS',
  ATTENDANCE_LEAVE: 'Pengajuan Izin/Cuti',
  ATTENDANCE_CORRECTION: 'Koreksi Absensi',
  ATTENDANCE_PENALTY: 'Denda Absensi',
  KAS_DAPUR_INCOME: 'Pemasukan Kas Dapur',
  KAS_DAPUR_EXPENSE: 'Pengeluaran Kas Dapur',
  KAS_DAPUR_REQUEST: 'Pengajuan Kas Dapur',
  KAS_DAPUR_APPROVED: 'Kas Dapur Disetujui',
  KAS_DAPUR_LOW_BALANCE: 'Saldo Kas Minimum',
  KAS_DAPUR_LIMIT_ALERT: 'Melebihi Batas Kas',
  KAS_DAPUR_UNRECONCILED: 'Kas Belum Rekonsiliasi',
};

export interface ProductionNotification {
  id: string;
  userId: string;
  workOrderId: string;
  shoeCode: string;
  notificationType: ProductionNotificationType;
  title: string;
  message: string;
  isRead: boolean;
  idempotencyKey: string;
  deepLinkScreen: AppScreenId;
  createdAt: number;
}

export interface ProductionQueueOverride {
  id: string;
  workOrderId: string;
  shoeCode: string;
  stageId: string;
  stageName: string;
  oldQueueNumber: number;
  newQueueNumber: number;
  supervisorId: string;
  supervisorName: string;
  reason: string;
  createdAt: number;
}

export interface ProductionAuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: AppRole;
  action: string;
  entityType: string;
  entityId: string;
  workOrderCode?: string | null;
  stageName?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  reason?: string | null;
  createdAt: number;
}

export type CustomerSegment = 'NEW' | 'REPEAT' | 'VIP' | 'B2B_PARTNER';

export const CUSTOMER_SEGMENT_LABELS: Record<CustomerSegment, string> = {
  NEW: 'Pelanggan Baru',
  REPEAT: 'Repeat Customer',
  VIP: 'Pelanggan VIP',
  B2B_PARTNER: 'Mitra / Reseller',
};

export interface Customer {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  address?: string | null;
  firstTxAt?: number | null;
  lastTxAt?: number | null;
  totalOrders: number;
  totalPairs: number;
  totalSpentRp: number;
  segment: CustomerSegment;
  notes?: string | null;
  createdAt: number;
  updatedAt: number;
}

export type PartnerType = 'RESELLER' | 'CORPORATE' | 'COMMUNITY' | 'LAUNDRY_PARTNER';

export const PARTNER_TYPE_LABELS: Record<PartnerType, string> = {
  RESELLER: 'Reseller / Titip Sepatu',
  CORPORATE: 'Korporat / Instansi',
  COMMUNITY: 'Komunitas / Klub',
  LAUNDRY_PARTNER: 'Mitra Laundry / Retail',
};

export type PartnerStatus = 'ACTIVE' | 'INACTIVE';

export interface PartnerPricingRule {
  id: string;
  partnerId: string;
  catalogCode: string;
  serviceName: string;
  partnerPriceRp: number;
  notes?: string | null;
}

export interface Partner {
  id: string;
  partnerCode: string;
  partnerName: string;
  contactPerson: string;
  phone: string;
  address?: string | null;
  partnerType: PartnerType;
  paymentTerms: string;
  status: PartnerStatus;
  notes?: string | null;
  pricingRules: PartnerPricingRule[];
  createdAt: number;
  updatedAt: number;
}

export type PairInventoryUsageStatus = 'RESERVED' | 'ISSUED' | 'CONSUMED' | 'RETURNED' | 'REVERSED';

export const PAIR_INVENTORY_USAGE_LABELS: Record<PairInventoryUsageStatus, string> = {
  RESERVED: 'Dipesan (Reserved)',
  ISSUED: 'Dikeluarkan (Issued)',
  CONSUMED: 'Terpakai (Consumed)',
  RETURNED: 'Dikembalikan (Returned)',
  REVERSED: 'Dibatalkan (Reversed)',
};

export interface PairInventoryUsage {
  id: string;
  orderId: string;
  orderNumber: string;
  shoeId: string;
  shoeCode: string;
  inventoryItemId: string;
  inventoryItemName: string;
  unit: string;
  quantityUsed: number;
  unitCostRp: number;
  totalCostRp: number;
  stockBefore: number;
  stockAfter: number;
  status: PairInventoryUsageStatus;
  notes?: string | null;
  actorId: string;
  actorName: string;
  createdAt: number;
  updatedAt: number;
}

export type PaymentTransactionType = 'DP' | 'PAYMENT' | 'REFUND' | 'REVERSAL';

export const PAYMENT_TX_TYPE_LABELS: Record<PaymentTransactionType, string> = {
  DP: 'Down Payment (DP)',
  PAYMENT: 'Pembayaran / Pelunasan',
  REFUND: 'Refund',
  REVERSAL: 'Reversal Pembatalan',
};

export interface PaymentTransaction {
  id: string;
  orderId: string;
  orderNumber: string;
  entityType: OrderEntityType;
  customerId?: string | null;
  partnerId?: string | null;
  transactionType: PaymentTransactionType;
  amountRp: number;
  method: string;
  paymentDateMillis: number;
  notes?: string | null;
  reversedTransactionId?: string | null;
  actorId: string;
  actorName: string;
  createdAt: number;
}

export type HoldRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'RELEASED';

export const HOLD_REQUEST_STATUS_LABELS: Record<HoldRequestStatus, string> = {
  PENDING: 'Menunggu Review Owner/Admin',
  APPROVED: 'Disetujui (On Hold)',
  REJECTED: 'Ditolak',
  CANCELLED: 'Dibatalkan',
  RELEASED: 'Dilanjutkan (Released)',
};

export interface HoldRequest {
  id: string;
  shoeId: string;
  shoeCode: string;
  orderId: string;
  orderNumber: string;
  technicianId: string;
  technicianName: string;
  requestedByAccountId: string;
  reason: string;
  requestedDurationMinutes: number;
  status: HoldRequestStatus;
  reviewedById?: string | null;
  reviewedByName?: string | null;
  reviewNotes?: string | null;
  reviewedAt?: number | null;
  releasedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export type ReworkDefectCategory =
  | 'WORKMANSHIP'
  | 'MATERIAL_QUALITY'
  | 'PRIOR_DAMAGE'
  | 'DIAGNOSIS_ERROR'
  | 'EXTERNAL_FACTOR'
  | 'CUSTOMER_REQUEST';

export const REWORK_DEFECT_LABELS: Record<ReworkDefectCategory, string> = {
  WORKMANSHIP: 'Kesalahan Pengerjaan',
  MATERIAL_QUALITY: 'Kualitas Material',
  PRIOR_DAMAGE: 'Kerusakan Sebelumnya',
  DIAGNOSIS_ERROR: 'Kesalahan Diagnosis',
  EXTERNAL_FACTOR: 'Faktor Eksternal',
  CUSTOMER_REQUEST: 'Permintaan Customer',
};

export interface ReworkRecord {
  id: string;
  shoeId: string;
  shoeCode: string;
  orderId: string;
  originalServiceName: string;
  originalTechnicianId?: string | null;
  originalTechnicianName?: string | null;
  reworkReason: string;
  defectCategory: ReworkDefectCategory;
  responsibleTechnicianId?: string | null;
  responsibleTechnicianName?: string | null;
  additionalMaterialCostRp: number;
  additionalLaborCostRp: number;
  reworkDateMillis: number;
  inspectorId: string;
  inspectorName: string;
  createdAt: number;
}

export interface GoogleSyncLog {
  id: string;
  syncType: 'DOCS_CUSTOMER' | 'DOCS_DOCUMENT' | 'SHEETS_CUSTOMERS';
  targetLabel: string;
  resourceUrl?: string | null;
  status: 'SUCCESS' | 'ERROR';
  rowsSynced?: number;
  message: string;
  actorId: string;
  actorName: string;
  createdAt: number;
}

export type OperationalReportPeriod = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export const OPERATIONAL_PERIOD_LABELS: Record<OperationalReportPeriod, string> = {
  DAILY: 'Laporan Harian',
  WEEKLY: 'Laporan Mingguan',
  MONTHLY: 'Laporan Bulanan',
};

export type AppScreenId =
  | 'dashboard'
  | 'production_queue'
  | 'production_control_center'
  | 'waiting_list'
  | 'tasks'
  | 'qc'
  | 'finance'
  | 'payroll_summary'
  | 'orders'
  | 'customers'
  | 'partners'
  | 'services'
  | 'inventory'
  | 'technicians'
  | 'pos_printer_wa'
  | 'reports'
  | 'archive'
  | 'audit_profile'
  | 'owner_financial_center'
  | 'owner_marketing'
  | 'uwsae_audit'
  | 'system_architecture'
  | 'company_vision_mission'
  | 'sop_library'
  | 'hr_management'
  | 'absensi_saya'
  | 'kas_dapur'
  | 'report_center';

export interface ShoeUpdateInput {
  id: string;
  brand: string;
  model?: string | null;
  color?: string | null;
  material?: string | null;
  initialConditionNotes?: string | null;
  posPriceRp: number;
  directMaterialCostRp: number;
  deadlineMillis?: number;
  // Editable POS service catalog lines on already-created orders
  serviceCode?: ServiceCode;
  serviceName?: string;
  serviceCatalogCode?: string;
  financialCategory?: FinancialCategory;
  serviceLines?: ShoeServiceLine[];
  regenerateStages?: boolean;
}

export interface OrderUpdateInput {
  entityType?: OrderEntityType;
  customerId?: string | null;
  partnerId?: string | null;
  customerName: string;
  customerPhone?: string | null;
  partnerOrderNumber?: string | null;
  notes?: string | null;
  orderSource?: OrderSource;
  deadlineMillis?: number;
  expressFeeRp?: number;
  deliveryFeeRp?: number;
  discountRp?: number;
  otherDirectCostRp?: number;
  pricePending?: boolean;
  shoes?: ShoeUpdateInput[];
  newShoes?: NewShoeInput[];
}

export interface ShoeStageEditItem {
  id?: string;
  serviceCode: ServiceCode;
  serviceName: string;
  stageCode: string;
  stageName: string;
  requiredSkill: ServiceCode;
  estimatedMinutes: number;
  wageSnapshotRp: number;
  wageSourceMode?: 'POLICY' | 'FIXED_AMOUNT' | 'PERCENT_OF_PRICE';
  wagePercentSnapshot?: number | null;
  serviceLinePriceRp?: number | null;
  requireQc: boolean;
  requirePhotoBefore: boolean;
  requirePhotoProcess: boolean;
  requirePhotoAfter: boolean;
}

// =========================================================================
// OWNER BUSINESS INTELLIGENCE & OPERATIONAL ECOSYSTEM TYPES
// =========================================================================

export type CashAccountType = 'CASH_DRAWER' | 'BANK_TRANSFER' | 'QRIS_WALLET' | 'RESERVE';

export interface CashAccount {
  id: string;
  name: string;
  accountType: CashAccountType;
  openingBalanceRp: number;
  currentBalanceRp: number;
  active: boolean;
  notes?: string | null;
  createdAt: number;
  updatedAt: number;
}

export type CashTransactionDirection = 'INFLOW' | 'OUTFLOW';

export type CashTransactionCategory =
  | 'ORDER_PAYMENT'
  | 'ORDER_REFUND'
  | 'OPEX_PAYMENT'
  | 'PAYROLL_PAYMENT'
  | 'MATERIAL_PURCHASE'
  | 'OWNER_CAPITAL_IN'
  | 'OWNER_DRAWING'
  | 'OTHER_INFLOW'
  | 'OTHER_OUTFLOW';

export interface CashTransaction {
  id: string;
  accountId: string;
  accountName: string;
  direction: CashTransactionDirection;
  category: CashTransactionCategory;
  amountRp: number;
  transactionDateMillis: number;
  referenceId?: string | null;
  notes: string;
  actorId: string;
  actorName: string;
  createdAt: number;
}

export type BudgetPeriodType = 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
export type BudgetTargetType = 'EXPENSE' | 'REVENUE' | 'PROFIT';
export type BudgetStatus = 'DRAFT' | 'APPROVED' | 'LOCKED';

export interface FinancialBudget {
  id: string;
  title: string;
  periodKey: string; // e.g. 2026-12, 2026-Q4, 2026
  periodType: BudgetPeriodType;
  targetType: BudgetTargetType;
  categoryCode: string; // e.g. RENT_UTILITIES, ALL_REVENUE, TOTAL_OPEX, etc.
  costCenter: string; // e.g. WORKSHOP, MARKETING, ADMIN
  budgetAmountRp: number;
  status: BudgetStatus;
  approvedById?: string | null;
  approvedByName?: string | null;
  approvedAt?: number | null;
  notes?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface BudgetRevision {
  id: string;
  budgetId: string;
  previousAmountRp: number;
  newAmountRp: number;
  reason: string;
  revisedById: string;
  revisedByName: string;
  createdAt: number;
}

export interface TechScoreWeights {
  productivityWeight: number; // default 25
  qualityWeight: number; // default 35
  onTimeWeight: number; // default 20
  reworkControlWeight: number; // default 20
  excludeHoldTime: boolean;
  excludeExternalDefects: boolean;
  updatedAt: number;
}

export interface CapacityConfig {
  workHoursPerDay: number;
  workDaysPerWeek: number;
  utilizationTargetPct: number;
  maxOvertimePct: number;
  updatedAt: number;
}

export type BomConsumptionPolicy = 'ON_STAGE_START' | 'ON_STAGE_COMPLETE' | 'ON_QC_APPROVED';

export interface ServiceMaterialRecipe {
  id: string;
  serviceCatalogCode: string;
  serviceName: string;
  stageCode?: string | null; // null = applies when first primary stage triggers
  inventoryItemId: string;
  inventoryItemName: string;
  standardQtyPerPair: number;
  unit: string;
  consumptionPolicy: BomConsumptionPolicy;
  active: boolean;
  updatedAt: number;
}

export type MaterialConsumptionStatus = 'CONSUMED' | 'REVERSED';

export interface MaterialConsumptionRecord {
  id: string;
  recipeId?: string | null;
  orderId: string;
  orderNumber: string;
  shoeId: string;
  shoeCode: string;
  assignmentId?: string | null;
  stageCode?: string | null;
  inventoryItemId: string;
  inventoryItemName: string;
  standardQty: number;
  actualQty: number;
  varianceQty: number;
  unitCostRp: number;
  totalCostRp: number;
  isRework: boolean;
  status: MaterialConsumptionStatus;
  idempotencyKey: string;
  adjustmentNotes?: string | null;
  adjustedAt?: number | null;
  reversedById?: string | null;
  reverseReason?: string | null;
  reversedAt?: number | null;
  createdAt: number;
}

export interface SopChecklistItem {
  id: string;
  label: string;
  mandatory: boolean;
  requiresPhoto: boolean;
  requiresNote: boolean;
}

export interface SopTemplate {
  id: string;
  serviceCode: ServiceCode;
  stageCode: string;
  title: string;
  version: number;
  items: SopChecklistItem[];
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SopExecutionCheckResult {
  itemId: string;
  label: string;
  mandatory: boolean;
  checked: boolean;
  note?: string | null;
  photoAttached?: boolean;
}

export interface SopExecutionRecord {
  id: string;
  templateId: string;
  templateVersion: number;
  orderId: string;
  shoeId: string;
  shoeCode: string;
  assignmentId: string;
  stageCode: string;
  technicianId: string;
  technicianName: string;
  checks: SopExecutionCheckResult[];
  completed: boolean;
  completedAt?: number | null;
  qcVerified: boolean;
  qcVerifiedById?: string | null;
  qcVerifiedByName?: string | null;
  qcVerifiedAt?: number | null;
  snapshotLocked: boolean;
  createdAt: number;
}

export type SopDocumentCategory =
  | 'OPERASIONAL'
  | 'QC_KUALITAS'
  | 'KASIR_POS'
  | 'LAYANAN_PELANGGAN'
  | 'KEUANGAN_ADMIN'
  | 'UMUM_K3';

export type SopDriveFileType =
  | 'DRIVE_FILE'
  | 'GOOGLE_DOCS'
  | 'GOOGLE_SHEETS'
  | 'GOOGLE_SLIDES'
  | 'DRIVE_FOLDER';

export interface SopLibraryDocument {
  id: string;
  code: string;
  title: string;
  category: SopDocumentCategory;
  targetRoles: Array<AppRole | 'ALL'>;
  version: string;
  summary: string;
  driveUrl: string;
  driveFileId: string;
  driveFileType: SopDriveFileType;
  previewUrl: string;
  fileName?: string | null;
  mimeType?: string | null;
  createdById: string;
  createdByName: string;
  createdByRole: AppRole;
  updatedById: string;
  updatedByName: string;
  createdAt: number;
  updatedAt: number;
}

export interface SopLibraryDocumentInput {
  id?: string;
  code?: string;
  title: string;
  category: SopDocumentCategory;
  targetRoles?: Array<AppRole | 'ALL'>;
  version?: string;
  summary?: string;
  driveUrl: string;
  fileName?: string | null;
  mimeType?: string | null;
}

export type DeliveryJobStatus =
  | 'REQUESTED'
  | 'SCHEDULED'
  | 'ASSIGNED'
  | 'PICKUP_IN_PROGRESS'
  | 'PICKED_UP'
  | 'IN_TRANSIT_TO_WORKSHOP'
  | 'AT_WORKSHOP'
  | 'READY_FOR_DELIVERY'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'FAILED'
  | 'CANCELLED';

export type DeliveryCourierType = 'INTERNAL_STAFF' | 'THIRD_PARTY_COURIER';

export interface DeliveryStatusHistoryItem {
  status: DeliveryJobStatus;
  timestamp: number;
  actorName: string;
  notes?: string | null;
}

export interface DeliveryJob {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId?: string | null;
  customerName: string;
  pickupAddress: string;
  deliveryAddress: string;
  zoneLabel?: string | null;
  courierType: DeliveryCourierType;
  courierName: string;
  courierPhone?: string | null;
  trackingCode: string;
  deliveryFeeRp: number;
  status: DeliveryJobStatus;
  statusHistory?: DeliveryStatusHistoryItem[];
  scheduledAtMillis?: number | null;
  pickedUpAtMillis?: number | null;
  deliveredAtMillis?: number | null;
  proofNotes?: string | null;
  failureReason?: string | null;
  updatedByName?: string | null;
  createdAt: number;
  updatedAt: number;
}

export type LoyaltyTierCode = 'REGULAR' | 'SILVER' | 'GOLD' | 'VIP';

export interface LoyaltyConfig {
  enabled: boolean;
  pointsPerRp: number; // e.g., 10000 => 1 pt per Rp10.000 paid
  rpValuePerPoint: number; // e.g., 500 => 1 pt = Rp500 discount
  minSpendForPointsRp: number;
  pointExpiryDays: number;
  silverMinPoints: number;
  goldMinPoints: number;
  vipMinPoints: number;
  excludeDiscountedOrders: boolean;
  updatedAt: number;
}

export interface CustomerMembership {
  customerId: string;
  customerName: string;
  tier: LoyaltyTierCode;
  pointsBalance: number;
  lifetimePointsEarned: number;
  lifetimePointsRedeemed: number;
  lastEarnedAt?: number | null;
  expiresAt?: number | null;
  updatedAt: number;
}

export type LoyaltyTxType = 'EARN_PAID_ORDER' | 'REDEEM' | 'REVERSAL_DEDUCT' | 'EXPIRE' | 'OWNER_ADJUST';

export interface LoyaltyTransaction {
  id: string;
  customerId: string;
  orderId?: string | null;
  paymentTransactionId?: string | null;
  txType: LoyaltyTxType;
  pointsDelta: number;
  balanceAfter: number;
  notes: string;
  idempotencyKey: string;
  actorName: string;
  createdAt: number;
}

export type FeedbackComplaintCategory =
  | 'NONE'
  | 'QUALITY'
  | 'DELAY'
  | 'COMMUNICATION'
  | 'DELIVERY'
  | 'PRICING';

export type FeedbackResolutionStatus = 'NEW' | 'RESPONDED' | 'RESOLVED' | 'ESCALATED' | 'HIDDEN';

export interface CustomerFeedback {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId?: string | null;
  customerName: string;
  rating: number; // 1..5
  reviewText: string;
  complaintCategory: FeedbackComplaintCategory;
  status: FeedbackResolutionStatus;
  adminResponse?: string | null;
  internalNotes?: string | null;
  serviceTags?: string[];
  moderatedByName?: string | null;
  moderatedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export type ReferralStatus = 'CREATED' | 'REGISTERED' | 'QUALIFIED' | 'REWARDED' | 'EXPIRED' | 'REJECTED';

export interface ReferralRecord {
  id: string;
  referralCode: string;
  referrerCustomerId: string;
  referrerName: string;
  referrerPhone: string;
  referredCustomerId?: string | null;
  referredName?: string | null;
  referredPhone?: string | null;
  qualifyingOrderId?: string | null;
  qualifyingOrderNumber?: string | null;
  minQualifyingOrderRp: number;
  referrerRewardRp: number;
  referredRewardRp: number;
  status: ReferralStatus;
  rewardIdempotencyKey?: string | null;
  rejectionReason?: string | null;
  qualifiedAt?: number | null;
  rewardedAt?: number | null;
  expiresAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export type AnomalySeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type AnomalyCategory =
  | 'REFUND_SPIKE'
  | 'EXCESSIVE_DISCOUNT'
  | 'PAYMENT_REVERSAL'
  | 'MATERIAL_OVERUSE'
  | 'INVENTORY_ADJUSTMENT'
  | 'PAYROLL_EDIT'
  | 'OPEX_SPIKE'
  | 'MARGIN_DROP';
export type AnomalyAlertStatus = 'OPEN' | 'INVESTIGATING' | 'CONFIRMED' | 'FALSE_POSITIVE' | 'RESOLVED';

export interface AnomalyAlert {
  id: string;
  category: AnomalyCategory;
  severity: AnomalySeverity;
  title: string;
  observation: string;
  entityType: string;
  entityId: string;
  metricValueRpOrPct: number;
  baselineValueRpOrPct: number;
  status: AnomalyAlertStatus;
  investigationNotes?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: number | null;
  detectedAt: number;
}

export interface AiShoeSuggestedService {
  serviceCatalogCode: string;
  serviceName: string;
  estimatedPriceRp: number;
  confidencePct: number;
  rationale: string;
}

export interface AiShoeAssessment {
  id: string;
  orderId?: string | null;
  shoeId?: string | null;
  brandHint: string;
  materialObserved: string;
  stainSeverity: 'LOW' | 'MODERATE' | 'HIGH';
  soleSeparationRisk: 'NONE' | 'MILD' | 'SEVERE';
  discolorationPresent: boolean;
  structuralNotes: string;
  confidencePct: number;
  additionalPhotoRequested: string[];
  suggestedServices: AiShoeSuggestedService[];
  modelVersion: string;
  humanVerified: boolean;
  pricingApproved: boolean;
  verifiedByName?: string | null;
  verifiedAt?: number | null;
  humanNotes?: string | null;
  createdAt: number;
}

export interface BiOutboxEvent {
  id: string;
  eventType:
    | 'PAYMENT_RECEIVED'
    | 'PAYMENT_REVERSED'
    | 'ORDER_CREATED'
    | 'ORDER_UPDATED'
    | 'ORDER_COMPLETED'
    | 'PRODUCTION_STARTED'
    | 'STAGE_COMPLETED'
    | 'QC_APPROVED'
    | 'EXPENSE_RECORDED'
    | 'DELIVERY_COMPLETED';
  aggregateId: string;
  idempotencyKey: string;
  payloadSummary: string;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
  processedAt?: number | null;
  createdAt: number;
}

export interface PersistedState {
  activeMemberId: string | null;
  appearanceMode: AppearanceMode;
  settings: SystemSettings;
  members: WorkshopMember[];
  invites: WorkshopInvite[];
  technicians: Technician[];
  templates: ServiceTemplate[];
  catalogItems: MasterServiceItem[];
  inventoryItems: InventoryItem[];
  inventoryMovements: InventoryMovement[];
  customers: Customer[];
  partners: Partner[];
  pairInventoryUsage: PairInventoryUsage[];
  paymentTransactions: PaymentTransaction[];
  holdRequests: HoldRequest[];
  reworkRecords: ReworkRecord[];
  googleSyncLogs: GoogleSyncLog[];
  orders: Order[];
  shoes: Shoe[];
  assignments: WorkAssignment[];
  workPhotos: WorkPhoto[];
  orderPhotos: OrderPhoto[];
  qcInspections: QcInspection[];
  earnings: TechnicianEarning[];
  payrolls: Payroll[];
  payrollPayments: PayrollPayment[];
  adjustments: FinancialAdjustment[];
  archiveBatches: ArchiveBatch[];
  auditLogs: AuditLog[];
  operatingExpenses: OperatingExpense[];
  otherFinancialEntries: OtherFinancialEntry[];
  ownerTarget: OwnerFinancialTarget;
  financialSnapshots: FinancialPeriodSnapshot[];
  printerSettings: PrinterReceiptSettings;
  whatsappTemplates: WhatsAppTemplate[];
  whatsappLogs: WhatsAppMessageLog[];
  whatsappAgentConfig?: WhatsAppAgentConfig;
  stageHistory: StageProgressHistory[];
  notifications: ProductionNotification[];
  queueOverrides: ProductionQueueOverride[];
  productionAuditLogs: ProductionAuditLog[];
  // Business Intelligence & Operational Ecosystem (Owner-Controlled)
  cashAccounts?: CashAccount[];
  cashTransactions?: CashTransaction[];
  financialBudgets?: FinancialBudget[];
  budgetRevisions?: BudgetRevision[];
  techScoreWeights?: TechScoreWeights;
  capacityConfig?: CapacityConfig;
  serviceMaterialRecipes?: ServiceMaterialRecipe[];
  materialConsumptionRecords?: MaterialConsumptionRecord[];
  sopTemplates?: SopTemplate[];
  sopExecutionRecords?: SopExecutionRecord[];
  deliveryJobs?: DeliveryJob[];
  loyaltyConfig?: LoyaltyConfig;
  customerMemberships?: CustomerMembership[];
  loyaltyTransactions?: LoyaltyTransaction[];
  customerFeedback?: CustomerFeedback[];
  referralRecords?: ReferralRecord[];
  anomalyAlerts?: AnomalyAlert[];
  aiAssessments?: AiShoeAssessment[];
  outboxEvents?: BiOutboxEvent[];
  // AI Marketing Intelligence Agent (Strictly OWNER-Only)
  marketingResearchJobs?: MarketingResearchJob[];
  marketingResearchSources?: MarketingResearchSource[];
  marketingReports?: MarketingReport[];
  marketingInsights?: MarketingInsight[];
  marketingRecommendations?: MarketingRecommendation[];
  marketingCampaigns?: MarketingCampaignDraft[];
  marketingExperiments?: MarketingExperiment[];
  marketingAgentSettings?: MarketingAgentSettings;
  marketingAgentLogs?: MarketingAgentLog[];
  marketingEconomicAnalyses?: MarketingEconomicFrameworkReport[];
  // All-Role Company SOP Library (Google Drive backed)
  sopDocuments?: SopLibraryDocument[];
  // MODUL 1: HRIS & Attendance Management System + GPS Tracking
  attendanceSettings?: AttendanceSettings;
  attendanceRateHistory?: AttendanceRateChangeLog[];
  workSchedules?: WorkSchedule[];
  workScheduleAssignments?: WorkScheduleAssignment[];
  holidayCalendar?: HolidayCalendarItem[];
  attendanceRecords?: AttendanceRecord[];
  attendanceLocationLogs?: AttendanceLocationLog[];
  attendanceLeaves?: AttendanceLeaveRequest[];
  attendanceCorrections?: AttendanceCorrectionRequest[];
  attendancePenalties?: AttendancePenalty[];
  attendancePenaltyPayments?: AttendancePenaltyPayment[];
  attendanceMonthlyLocks?: AttendanceMonthlySummary[];
  // MODUL 2: Kas Dapur & Internal Cash Management
  kasDapurSettings?: KasDapurSettings;
  kasDapurCategories?: KasDapurCategory[];
  kasDapurTransactions?: KasDapurTransaction[];
  kasDapurAttachments?: KasDapurAttachment[];
  kasDapurExpenseRequests?: KasDapurExpenseRequest[];
  kasDapurReconciliations?: KasDapurReconciliation[];
}

// =========================================================================
// RESHOES AI MARKETING INTELLIGENCE AGENT TYPES (STRICTLY OWNER-ONLY)
// =========================================================================

export type MarketingJobType =
  | 'SCHEDULED_DAILY'
  | 'SCHEDULED_WEEKLY'
  | 'SCHEDULED_MONTHLY'
  | 'TRIGGER_ALERT'
  | 'MANUAL_QUERY';

export type MarketingJobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'PARTIAL_DATA' | 'FAILED';

export interface MarketingResearchJob {
  id: string;
  jobType: MarketingJobType;
  focusTopic: string;
  queryText: string;
  status: MarketingJobStatus;
  webResearchRequested: boolean;
  webResearchUsed: boolean;
  internalConnectorStatus: 'OK' | 'EMPTY_DB';
  webConnectorStatus: 'OK' | 'DISABLED_BY_OWNER' | 'UNCONFIGURED' | 'NO_RESULTS' | 'ERROR';
  summary: string;
  idempotencyKey: string;
  triggeredById: string;
  triggeredByName: string;
  createdAt: number;
  completedAt?: number | null;
  errorMessage?: string | null;
}

export type MarketingSourceType = 'INTERNAL_DB' | 'WEB_SEARCH' | 'WEB_URL';
export type MarketingSourceVerificationStatus = 'VERIFIED' | 'REACHABLE' | 'UNVERIFIED' | 'BLOCKED_OR_FAILED';
export type MarketingSourceTrustTier = 'PRIMARY_DATA' | 'OFFICIAL_MARKET' | 'GENERAL_WEB';

export interface MarketingResearchSource {
  id: string;
  jobId: string;
  sourceType: MarketingSourceType;
  title: string;
  url?: string | null;
  domain?: string | null;
  snippet: string;
  accessedAt: number;
  verificationStatus: MarketingSourceVerificationStatus;
  trustTier: MarketingSourceTrustTier;
  relevanceNotes?: string | null;
}

export type MarketingClaimLabel =
  | 'FACT'
  | 'INFERENCE'
  | 'ASSUMPTION'
  | 'HYPOTHESIS'
  | 'DATA_NEEDED'
  | 'NEED_OWNER_APPROVAL';

export type MarketingAnalysisLayer = 'DESCRIPTIVE' | 'DIAGNOSTIC' | 'PREDICTIVE' | 'PRESCRIPTIVE';

export type MarketingInsightCategory =
  | 'MARKET'
  | 'CUSTOMER'
  | 'COMPETITOR'
  | 'PRICING'
  | 'FUNNEL'
  | 'CAPACITY'
  | 'RETENTION'
  | 'PROMO';

export interface MarketingInsight {
  id: string;
  reportId: string;
  jobId: string;
  category: MarketingInsightCategory;
  claimLabel: MarketingClaimLabel;
  analysisLayer: MarketingAnalysisLayer;
  title: string;
  finding: string;
  evidenceSummary: string;
  sourceIds: string[];
  priorityScore: number;
  createdAt: number;
}

export type MarketingReportType = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'ON_DEMAND' | 'TRIGGERED';
export type MarketingConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW';
export type MarketingPredictiveStatus = 'READY' | 'INSUFFICIENT_HISTORY';

export interface MarketingReportSection {
  layer: MarketingAnalysisLayer;
  heading: string;
  narrative: string;
}

export interface MarketingReport {
  id: string;
  jobId: string;
  title: string;
  periodLabel: string;
  reportType: MarketingReportType;
  confidenceLevel: MarketingConfidenceLevel;
  dataCoverageScore: number; // 0..100
  predictiveStatus: MarketingPredictiveStatus;
  narrativeMarkdown: string;
  sections: MarketingReportSection[];
  metricsSummary: Record<string, string | number | boolean | null>;
  sourceIds: string[];
  createdByName: string;
  createdAt: number;
}

export type MarketingCostLevel = 'ZERO_COST' | 'LOW' | 'MEDIUM' | 'HIGH';
export type MarketingUrgencyLevel = 'IMMEDIATE' | 'THIS_WEEK' | 'THIS_MONTH';
export type MarketingOperationalFeasibility = 'SAFE' | 'MONITOR_CAPACITY' | 'HOLD_UNTIL_CAPACITY_FREE';
export type MarketingRecommendationStatus =
  | 'PROPOSED'
  | 'NEED_OWNER_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'IN_PROGRESS'
  | 'IMPLEMENTED';

export interface MarketingRecommendation {
  id: string;
  reportId: string;
  insightId?: string | null;
  title: string;
  category: MarketingInsightCategory;
  rationale: string;
  targetMetrics: string[];
  impactScore: number; // 1..10
  confidenceScore: number; // 1..10
  easeScore: number; // 1..10
  iceScore: number; // rounded ICE score
  estimatedCostLevel: MarketingCostLevel;
  estimatedCostRp: number;
  urgency: MarketingUrgencyLevel;
  operationalFeasibility: MarketingOperationalFeasibility;
  requiresOwnerApproval: boolean;
  status: MarketingRecommendationStatus;
  ownerNotes?: string | null;
  decidedById?: string | null;
  decidedByName?: string | null;
  decidedAt?: number | null;
  implementedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export type MarketingChannelType =
  | 'WHATSAPP'
  | 'INSTAGRAM'
  | 'TIKTOK'
  | 'GOOGLE_MAPS'
  | 'OFFLINE_POS'
  | 'REFERRAL'
  | 'B2B_OUTREACH';

export type MarketingCampaignStatus =
  | 'DRAFT'
  | 'PENDING_OWNER_APPROVAL'
  | 'APPROVED'
  | 'ACTIVE'
  | 'PAUSED'
  | 'COMPLETED'
  | 'REJECTED';

export interface MarketingCampaignDraft {
  id: string;
  recommendationId?: string | null;
  title: string;
  channel: MarketingChannelType;
  targetSegment: string;
  objective: string;
  headline: string;
  copyText: string;
  ctaText: string;
  promoOffer?: string | null;
  budgetRp: number;
  status: MarketingCampaignStatus;
  ownerApprovedBy?: string | null;
  ownerApprovedAt?: number | null;
  notes?: string | null;
  createdAt: number;
  updatedAt: number;
}

export type MarketingExperimentStatus = 'PLANNED' | 'RUNNING' | 'WON' | 'LOST' | 'INCONCLUSIVE';

export interface MarketingExperiment {
  id: string;
  campaignId?: string | null;
  recommendationId?: string | null;
  title: string;
  hypothesis: string;
  metricTarget: string;
  baselineValue: string;
  targetValue: string;
  actualValue?: string | null;
  sampleSize: number;
  startDateMillis?: number | null;
  endDateMillis?: number | null;
  status: MarketingExperimentStatus;
  learnings?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface MarketingAgentSettings {
  webResearchEnabled: boolean;
  searchProvider: 'GEMINI_GOOGLE_SEARCH' | 'DISABLED';
  allowedSourceDomains: string[];
  marketRegion: string;
  scheduleDailyEnabled: boolean;
  scheduleWeeklyEnabled: boolean;
  scheduleMonthlyEnabled: boolean;
  autoTriggerScansEnabled: boolean;
  minPredictiveDaysCoverage: number;
  minPredictiveOrdersCount: number;
  piiMaskingEnabled: boolean;
  dataRetentionDays: number;
  updatedById?: string | null;
  updatedAt: number;
}

export interface MarketingAgentLog {
  id: string;
  jobId?: string | null;
  actorId: string;
  actorName: string;
  action: string;
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'BLOCKED';
  message: string;
  createdAt: number;
}

export type EconomicImpactDirection = 'PELUANG' | 'RISIKO' | 'NETRAL';

export interface EconomicIndicatorInsight {
  id: string;
  indicatorName: string;
  category: string;
  currentCondition: string;
  direction: EconomicImpactDirection;
  economicPressureScore: number;
  businessImpactScore: number;
  businessLinkageNarrative: string;
  recommendedResponse: string;
}

export interface EconomicStrategicInsight {
  id: string;
  title: string;
  horizon: 'JANGKA_PENDEK' | 'JANGKA_MENENGAH' | 'JANGKA_PANJANG';
  horizonLabel: string;
  priorityScore: number;
  economicDriver: string;
  strategicRationale: string;
  concreteAction: string;
  expectedImpactMetric: string;
}

export interface Marketing7PItem {
  pillar: 'Product' | 'Price' | 'Place' | 'Promotion' | 'People' | 'Process' | 'Physical Evidence';
  indonesianLabel: string;
  currentScore: number;
  targetScore: number;
  liveContextMetric: string;
  currentDiagnosisNarrative: string;
  actionPlanNarrative: string;
}

export interface MarketingStpFramework {
  segmentation: string;
  targeting: string;
  positioning: string;
  valuePropositionNarrative: string;
}

export interface MarketingSwotTows {
  strengths: string[];
  weaknesses: string[];
  opportunities: string[];
  threats: string[];
  soStrategy: string;
  stStrategy: string;
  woStrategy: string;
  wtStrategy: string;
}

export interface MarketingAidaStage {
  stage: 'Awareness' | 'Interest' | 'Desire' | 'Action' | 'Retention';
  indonesianLabel: string;
  currentHealthScore: number;
  bottleneck: string;
  tacticalPlay: string;
  targetKpi: string;
}

export interface AiScenarioProjectionPoint {
  scenario: 'Konservatif' | 'Moderat' | 'Ekspansif';
  projectedOrders: number;
  projectedRevenueRp: number;
  projectedMarginPct: number;
  keyAssumption: string;
}

export interface AiVisualFlowNode {
  stage: 'EKONOMI' | 'KONDISI_BISNIS' | 'FRAMEWORK_7P' | 'DAMPAK_STRATEGIS';
  title: string;
  metricBadge: string;
  summary: string;
}

export interface AiGeneratedCustomVisual {
  id: string;
  visualType: '7P_RADAR_BLUEPRINT' | 'ECONOMIC_IMPACT_MATRIX' | 'SWOT_TOWS_MAP' | 'GROWTH_SCENARIO_CHART' | 'CUSTOMER_AIDA_FUNNEL';
  headline: string;
  subtitle: string;
  executiveCallout: string;
  keyMetrics: Array<{ label: string; value: string; tone: 'gold' | 'success' | 'info' | 'warning' }>;
  chartBars: Array<{ label: string; currentVal: number; targetVal: number; note: string }>;
  strategicTakeaways: string[];
  generatedAt: number;
}

export interface EconomicGroundedSource {
  title: string;
  url: string;
  domain: string;
}

export interface MarketingEconomicFrameworkReport {
  id: string;
  periodFilter: FinancialPeriodFilter;
  periodLabel: string;
  regionFocus: string;
  economicFocus: string;
  generatedAt: number;
  modelUsed: string;
  liveBusinessSnapshot: {
    ordersCount: number;
    shoesCount: number;
    recognizedRevenueRp: number;
    averageOrderValueRp: number;
    contributionMarginPct: number | null;
    repeatRatePct: number | null;
    utilizationPct: number;
    reworkRatePct: number;
    activeTechniciansCount: number;
    topServiceName: string;
  };
  executiveEconomicSummary: string;
  businessConnectionSynthesis: string;
  economicIndicators: EconomicIndicatorInsight[];
  strategicInsights: EconomicStrategicInsight[];
  marketingMix7P: Marketing7PItem[];
  stpFramework: MarketingStpFramework;
  swotTows: MarketingSwotTows;
  aidaJourney: MarketingAidaStage[];
  aiVisualFlowNodes: AiVisualFlowNode[];
  scenarioProjections: AiScenarioProjectionPoint[];
  customVisuals: AiGeneratedCustomVisual[];
  groundedSources: EconomicGroundedSource[];
}

export type SyncOperationType = 'INSERT' | 'UPDATE' | 'DELETE';

export type SyncEntityType =
  | 'ORDER'
  | 'SHOE'
  | 'ASSIGNMENT'
  | 'WORK_PHOTO'
  | 'ORDER_PHOTO'
  | 'MEDIA_ASSET'
  | 'PAYMENT'
  | 'QC_INSPECTION'
  | 'EARNING'
  | 'HOLD_REQUEST'
  | 'NOTIFICATION'
  | 'SYSTEM_KV';

export interface MediaAsset {
  photoId: string;
  workshopId?: string | null;
  transactionId: string;
  orderId: string;
  shoeId?: string | null;
  assignmentId?: string | null;
  entityKind: 'WORK_PHOTO' | 'ORDER_PHOTO' | 'GENERAL';
  stageType: string;
  ownerId: string;
  ownerName: string;
  uploadedById?: string | null;
  uploadedByName?: string | null;
  fileName: string;
  checksumSha256: string;
  checksumThumbSha256?: string | null;
  checksumMediumSha256?: string | null;
  originalFileId: string | null;
  thumbnailFileId: string | null;
  mediumFileId: string | null;
  thumbnailPath?: string | null;
  mediumPath?: string | null;
  originalPath?: string | null;
  mimeType: string;
  fileSize: number;
  originalSizeBytes?: number;
  thumbnailSize: number;
  thumbnailSizeBytes?: number;
  mediumSize: number;
  mediumSizeBytes?: number;
  imageWidth: number;
  imageHeight: number;
  uploadStatus: MediaUploadStatus;
  storageProvider?: MediaStorageProvider | null;
  storageBucket?: string | null;
  sourcePlatform?: MediaSourcePlatform | null;
  deviceId?: string | null;
  migrationStatus?: MediaMigrationStatus | null;
  uploadDurationMs?: number | null;
  idempotencyKey?: string | null;
  retryCount: number;
  lastError?: string | null;
  thumbnailUrl: string;
  mediumUrl: string;
  originalUrl: string;
  driveWebViewLink?: string | null;
  verifiedAt?: number | null;
  version?: number;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
}

export interface RealtimeMediaEventPayload {
  eventType:
    | 'MEDIA_UPLOADED'
    | 'MEDIA_VERIFIED'
    | 'MEDIA_DRIVE_LINKED'
    | 'MEDIA_METADATA_REPAIRED'
    | 'MEDIA_RESTORED'
    | 'MEDIA_SOFT_DELETED';
  photoId: string;
  orderId: string | null;
  entityId: string | null;
  entityKind: 'WORK_PHOTO' | 'ORDER_PHOTO' | 'GENERAL';
  version: number;
  uploadStatus: MediaUploadStatus;
  updatedAt: number;
}

export interface MediaReconciliationIssue {
  issueType:
    | 'MISSING_FILE'
    | 'MISSING_VARIANT'
    | 'ORPHAN_FILE'
    | 'BROKEN_REFERENCE'
    | 'DUPLICATE_CHECKSUM'
    | 'STUCK_UPLOAD'
    | 'WRONG_ORDER_LINK'
    | 'CHECKSUM_MISMATCH'
    | 'MISSING_METADATA';
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  photoId: string;
  orderId?: string | null;
  entityKind?: 'WORK_PHOTO' | 'ORDER_PHOTO' | 'GENERAL';
  detail: string;
  detectedAt: number;
  recommendedAction: string;
}

export interface MediaReconciliationReport {
  checkedAt: number;
  totalReferencesChecked: number;
  totalAssetsChecked: number;
  totalBlobKeysChecked: number;
  healthyAssetsCount: number;
  missingFilesCount: number;
  missingVariantsCount: number;
  orphanFilesCount: number;
  brokenReferencesCount: number;
  duplicateChecksumsCount: number;
  stuckUploadsCount: number;
  wrongOrderLinksCount: number;
  checksumMismatchesCount: number;
  missingMetadataCount: number;
  issues: MediaReconciliationIssue[];
}

export interface MediaMigrationReport {
  runAt: number;
  dryRun: boolean;
  totalScanned: number;
  migratedCount: number;
  alreadyMigratedCount: number;
  pendingCount: number;
  failedCount: number;
  missingSourceCount: number;
  deduplicatedCount: number;
  bytesMigrated: number;
  items: Array<{
    photoId: string;
    entityKind: 'WORK_PHOTO' | 'ORDER_PHOTO';
    orderId: string;
    status: MediaMigrationStatus;
    storageProvider: MediaStorageProvider;
    reason: string;
  }>;
}

export interface MediaControlCenterSummary {
  generatedAt: number;
  totalImages: number;
  totalCompleted: number;
  totalPending: number;
  totalFailed: number;
  totalRetrying: number;
  totalStuck: number;
  totalCorrupt: number;
  totalMissingMetadata: number;
  totalOrphanFiles: number;
  totalMissingFromCloud: number;
  totalBrokenReferences: number;
  totalDuplicateChecksums: number;
  storageUsageBytes: {
    original: number;
    medium: number;
    thumbnail: number;
    total: number;
    mediaBlobsTableBytes: number;
  };
  averageUploadDurationMs: number;
  uploadSuccessRatePct: number;
  failureRatePct: number;
  lastSuccessfulSyncAt: number | null;
  activeDevicesCount: number;
  providerBreakdown: Array<{ provider: string; count: number }>;
  platformBreakdown: Array<{ platform: string; count: number }>;
  statusBreakdown: Array<{ status: string; count: number }>;
  dailyUploadSeries: Array<{ label: string; count: number; failed: number; bytesKb: number }>;
  sizeDistribution: Array<{ label: string; count: number }>;
  recentFailures: Array<{
    photoId: string;
    orderId: string;
    stageType: string;
    status: MediaUploadStatus;
    retryCount: number;
    lastError: string | null;
    updatedAt: number;
    sourcePlatform: string;
  }>;
  assets: MediaAsset[];
  lastReconciliation: MediaReconciliationReport | null;
  lastMigration: MediaMigrationReport | null;
}

export interface SyncChangeRecord {
  changeId: number;
  entityType: SyncEntityType;
  recordId: string;
  operation: SyncOperationType;
  version: number;
  updatedBy: string | null;
  actorName?: string | null;
  payload: Record<string, unknown> | null;
  createdAt: number;
}

export interface SyncCursorInfo {
  deviceId: string;
  memberId: string | null;
  memberName: string | null;
  role: AppRole | string | null;
  lastCursor: number;
  lastSyncAt: number | null;
  lastDurationMs: number;
  bytesTransferred: number;
  connectionStatus: 'ONLINE' | 'OFFLINE' | 'SYNCING' | 'ERROR';
  pendingLocalChanges: number;
  pendingMediaUploads: number;
  failedMediaUploads: number;
  lastError?: string | null;
  updatedAt: number;
}

export interface SyncConflictRecord {
  id: string;
  entityType: SyncEntityType;
  recordId: string;
  actorId: string;
  actorName: string;
  expectedVersion: number;
  serverVersion: number;
  resolution: 'REJECTED_CONFLICT' | 'MERGED_SAFE_FIELDS' | 'SERVER_AUTHORITATIVE';
  conflictFields: string[];
  createdAt: number;
}

export type SyncHealthColor = 'GREEN' | 'YELLOW' | 'RED';

export interface SyncDashboardSummary {
  healthStatus: SyncHealthColor;
  healthLabel: string;
  healthReason: string;
  latestCursor: number;
  totalChangesLogged: number;
  last24hChangesCount: number;
  lastSyncAt: number | null;
  avgSyncDurationMs: number;
  p95SyncDurationMs: number;
  totalBytesTransferred24h: number;
  databaseStats: {
    engine: string;
    walMode: boolean;
    dbSizeBytes: number;
    ordersCount: number;
    shoesCount: number;
    assignmentsCount: number;
    inlineBase64PhotosRemaining: number;
    indexesCount: number;
  };
  mediaStats: {
    totalAssets: number;
    completedCount: number;
    driveSyncedCount: number;
    localPendingCount: number;
    waitingUploadCount: number;
    uploadingCount: number;
    retryingCount: number;
    failedCount: number;
    cancelledCount: number;
    deduplicatedCount: number;
    totalOriginalBytes: number;
    totalThumbnailBytes: number;
    totalMediumBytes: number;
    bandwidthSavedPct: number;
  };
  googleDriveStatus: {
    folderHierarchy: string;
    authMode: string;
    driveSyncedAssets: number;
    pendingDriveMirrorAssets: number;
  };
  devices: SyncCursorInfo[];
  recentConflicts: SyncConflictRecord[];
  recentSyncLogs: Array<{
    id: string;
    deviceId: string;
    memberId: string | null;
    syncType: string;
    cursorFrom: number;
    cursorTo: number;
    changesCount: number;
    bytesTransferred: number;
    durationMs: number;
    status: string;
    errorMessage?: string | null;
    createdAt: number;
  }>;
  recentMediaAssets: MediaAsset[];
  hourlyTransferSeries: Array<{
    label: string;
    changes: number;
    bytesKb: number;
    avgDurationMs: number;
  }>;
}

export interface OfflineMutationRecord {
  id: string;
  idempotencyKey: string;
  mutationType:
    | 'CREATE_ORDER'
    | 'ADD_PAYMENT'
    | 'CLAIM_TASK'
    | 'START_TASK'
    | 'COMPLETE_TASK'
    | 'UPDATE_ORDER_STATUS'
    | 'DELTA_PUSH';
  endpoint: string;
  method: 'POST' | 'PATCH' | 'PUT';
  payload: Record<string, unknown>;
  expectedVersion?: number;
  recordId?: string;
  status: 'PENDING' | 'SYNCING' | 'CONFLICT' | 'FAILED' | 'COMPLETED';
  retryCount: number;
  nextRetryAt: number;
  lastError?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface MediaUploadQueueItem {
  photoId: string;
  idempotencyKey: string;
  entityKind: 'WORK_PHOTO' | 'ORDER_PHOTO';
  transactionId: string;
  orderId: string;
  shoeId?: string | null;
  assignmentId?: string | null;
  stageType: string;
  caption?: string | null;
  fileName: string;
  mimeType: string;
  checksumSha256: string;
  imageWidth: number;
  imageHeight: number;
  fileSize: number;
  thumbnailSize: number;
  mediumSize: number;
  thumbnailBlob?: Blob | null;
  mediumBlob?: Blob | null;
  originalBlob?: Blob | null;
  localPreviewUrl?: string | null;
  status: MediaUploadStatus;
  progressPct: number;
  retryCount: number;
  nextRetryAt: number;
  lastError?: string | null;
  driveUploaded: boolean;
  originalFileId?: string | null;
  thumbnailFileId?: string | null;
  mediumFileId?: string | null;
  driveWebViewLink?: string | null;
  workshopId?: string | null;
  thumbnailPath?: string | null;
  mediumPath?: string | null;
  originalPath?: string | null;
  thumbnailUrl?: string | null;
  mediumUrl?: string | null;
  originalUrl?: string | null;
  storageProvider?: MediaStorageProvider | null;
  storageBucket?: string | null;
  sourcePlatform?: MediaSourcePlatform | null;
  deviceId?: string | null;
  checksumThumbSha256?: string | null;
  checksumMediumSha256?: string | null;
  verifiedAt?: number | null;
  uploadDurationMs?: number | null;
  serverReceived?: boolean;
  storageVerified?: boolean;
  metadataCommitted?: boolean;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

// =========================================================================
// MODUL 1: HRIS & ATTENDANCE MANAGEMENT SYSTEM + GPS TRACKING
// =========================================================================

export type AttendanceStatus =
  | 'PRESENT'
  | 'LATE'
  | 'POTENTIAL_ABSENT'
  | 'ABSENT_WITHOUT_NOTICE'
  | 'LEAVE_PERMIT'
  | 'SICK'
  | 'ANNUAL_LEAVE'
  | 'WEEKLY_OFF'
  | 'PUBLIC_HOLIDAY'
  | 'PENDING_VERIFICATION';

export type AttendanceApprovalStatus =
  | 'AUTO_RECORDED'
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'OVERRIDDEN_BY_OWNER';

export type GpsVerificationStatus =
  | 'VALID'
  | 'OUT_OF_RADIUS'
  | 'LOW_ACCURACY'
  | 'MOCK_LOCATION'
  | 'GPS_OFF'
  | 'NEEDS_REVIEW';

export type GpsSuspicionLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export type PenaltySchemeType = 'PER_MINUTE' | 'FLAT_PER_LATE' | 'TIERED' | 'ABSENT_FLAT';

export type PenaltyRoundingMode = 'ACTUAL_MINUTES' | 'CEIL_5_MIN' | 'CEIL_15_MIN';

export type PenaltyWorkflowStatus =
  | 'DETECTED'
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'DISPUTED'
  | 'WAIVED'
  | 'COLLECTED'
  | 'RECONCILED';

export type PenaltyPaymentMethod = 'CASH_TO_KAS_DAPUR' | 'TRANSFER_TO_KAS_DAPUR' | 'DIRECT_OWNER_SETTLEMENT';

export type LeaveRequestType = 'IZIN' | 'SAKIT' | 'CUTI_TAHUNAN' | 'PULANG_CEPAT';

export type LeaveRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export type AttendanceCorrectionType =
  | 'FORGOT_CHECK_IN'
  | 'WRONG_CHECK_IN_TIME'
  | 'ADD_CHECK_OUT'
  | 'GPS_ISSUE'
  | 'STATUS_FIX';

export type CalendarDayColor =
  | 'GREEN'
  | 'YELLOW'
  | 'RED'
  | 'BLUE'
  | 'PURPLE'
  | 'GRAY'
  | 'ORANGE';

export interface AttendanceTierRule {
  id: string;
  label: string;
  minMinutesLate: number;
  maxMinutesLate: number | null;
  penaltyAmountRp: number;
}

export interface AttendanceSettings {
  id: string;
  workshopName: string;
  workshopAddress: string;
  officeLatitude: number;
  officeLongitude: number;
  allowedRadiusMeters: number;
  maxGpsAccuracyMeters: number;
  gpsRequiredOnCheckIn: boolean;
  gpsOptionalOnCheckOut: boolean;
  allowOutOfRadiusWithNote: boolean;
  blockCheckInOutOfRadius: boolean;
  allowCheckOut: boolean;
  autoMarkMissingCheckOutLabel: boolean;
  defaultStartTime: string; // HH:mm
  defaultEndTime: string; // HH:mm
  lateGraceMinutes: number;
  lateRoundingMode: PenaltyRoundingMode;
  penaltySchemeType: PenaltySchemeType;
  latePenaltyPerMinuteRp: number;
  latePenaltyFlatRp: number;
  absentPenaltyPerDayRp: number;
  latePenaltyTiers: AttendanceTierRule[];
  maxDailyLatePenaltyRp: number;
  maxMonthlyTotalPenaltyRp: number;
  repeatLateThresholdPerMonth: number;
  repeatLateMultiplierPct: number;
  autoCreatePenaltyOnLate: boolean;
  autoCreatePenaltyOnAbsent: boolean;
  eodAbsentScanTime: string; // HH:mm
  absentCountsAsLeaveOnlyIfApproved: boolean;
  annualLeaveQuotaDays: number;
  monthlyLockEnforceZeroPending: boolean;
  activeRateVersion: number;
  updatedById?: string | null;
  updatedByName?: string | null;
  updatedAt: number;
}

export interface AttendanceRateChangeLog {
  id: string;
  rateVersion: number;
  effectiveFromDate: string; // YYYY-MM-DD
  penaltySchemeType: PenaltySchemeType;
  lateGraceMinutes: number;
  latePenaltyPerMinuteRp: number;
  latePenaltyFlatRp: number;
  absentPenaltyPerDayRp: number;
  latePenaltyTiers: AttendanceTierRule[];
  maxDailyLatePenaltyRp: number;
  maxMonthlyTotalPenaltyRp: number;
  changeReason: string;
  changedById: string;
  changedByName: string;
  createdAt: number;
}

export interface WorkSchedule {
  id: string;
  name: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  graceMinutes: number;
  workingDays: number[]; // 0=Sun..6=Sat
  isDefault: boolean;
  isActive: boolean;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface WorkScheduleAssignment {
  id: string;
  memberId: string;
  scheduleId: string;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string | null;
  createdAt: number;
}

export interface HolidayCalendarItem {
  id: string;
  holidayDate: string; // YYYY-MM-DD
  title: string;
  isNationalHoliday: boolean;
  isWorkshopClosed: boolean;
  createdBy: string;
  createdAt: number;
}

export interface AttendanceRecord {
  id: string;
  memberId: string;
  memberName: string;
  memberRole: AppRole;
  attendanceDate: string; // YYYY-MM-DD
  scheduleId: string;
  scheduleName: string;
  scheduledStartTime: string; // HH:mm
  scheduledEndTime?: string | null;
  checkInTime: number | null; // epoch ms (server authoritative)
  checkOutTime: number | null; // epoch ms optional
  checkInServerOffsetSec: number;
  attendanceStatus: AttendanceStatus;
  approvalStatus: AttendanceApprovalStatus;
  lateMinutes: number;
  graceMinutesApplied: number;
  penaltyRateVersion: number;
  // GPS Check-in fields
  checkInLat: number | null;
  checkInLng: number | null;
  checkInAccuracyM: number | null;
  checkInDistanceM: number | null;
  checkInGpsStatus: GpsVerificationStatus;
  checkInSuspicionLevel: GpsSuspicionLevel;
  checkInSuspicionReasons: string[];
  checkInMockFlag: boolean;
  checkInNotes?: string | null;
  checkInPhotoDataUrl?: string | null;
  // Optional GPS Check-out fields
  checkOutLat?: number | null;
  checkOutLng?: number | null;
  checkOutAccuracyM?: number | null;
  checkOutDistanceM?: number | null;
  checkOutGpsStatus?: GpsVerificationStatus | null;
  checkOutNotes?: string | null;
  missingCheckOutFlag: boolean;
  deviceId?: string | null;
  isPeriodLocked: boolean;
  verifiedById?: string | null;
  verifiedByName?: string | null;
  verifiedAt?: number | null;
  verificationNotes?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AttendanceLocationLog {
  id: string;
  attendanceId: string;
  memberId: string;
  memberName: string;
  eventType: 'CHECK_IN' | 'CHECK_OUT' | 'CORRECTION_GPS' | 'PREVIEW_PROBE';
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  distanceFromOfficeMeters: number | null;
  gpsStatus: GpsVerificationStatus;
  suspicionLevel: GpsSuspicionLevel;
  suspicionReasons: string[];
  isMockFlag: boolean;
  userAgent?: string | null;
  deviceId?: string | null;
  capturedAt: number;
}

export interface AttendanceLeaveRequest {
  id: string;
  memberId: string;
  memberName: string;
  memberRole: AppRole;
  leaveType: LeaveRequestType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  totalDays: number;
  reason: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  status: LeaveRequestStatus;
  reviewedById?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: number | null;
  reviewNotes?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AttendanceCorrectionRequest {
  id: string;
  attendanceId?: string | null;
  memberId: string;
  memberName: string;
  memberRole: AppRole;
  targetDate: string; // YYYY-MM-DD
  correctionType: AttendanceCorrectionType;
  requestedCheckInTime?: string | null; // HH:mm
  requestedCheckOutTime?: string | null; // HH:mm
  requestedStatus?: AttendanceStatus | null;
  reason: string;
  evidenceUrl?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedById?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: number | null;
  reviewNotes?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AttendancePenalty {
  id: string;
  attendanceId: string;
  memberId: string;
  memberName: string;
  memberRole: AppRole;
  attendanceDate: string; // YYYY-MM-DD
  penaltyReason: 'LATE' | 'ABSENT_WITHOUT_NOTICE' | 'MANUAL_DISCIPLINE';
  lateMinutes: number;
  schemeUsed: PenaltySchemeType;
  rateVersion: number;
  calculatedAmountRp: number;
  finalAmountRp: number;
  status: PenaltyWorkflowStatus;
  disputeReason?: string | null;
  disputedAt?: number | null;
  waiveReason?: string | null;
  reviewedById?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: number | null;
  kasDapurTransactionId?: string | null;
  collectedAt?: number | null;
  reconciledAt?: number | null;
  notes?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AttendancePenaltyPayment {
  id: string;
  penaltyId: string;
  attendanceId: string;
  memberId: string;
  memberName: string;
  amountRp: number;
  paymentMethod: PenaltyPaymentMethod;
  kasDapurTransactionId: string;
  idempotencyKey: string;
  receivedById: string;
  receivedByName: string;
  notes?: string | null;
  paidAt: number;
}

export interface AttendanceMonthlySummary {
  id: string; // monthKey e.g. 2026-12
  monthKey: string;
  status: 'OPEN' | 'LOCKED';
  totalEmployees: number;
  totalPresentDays: number;
  totalLateDays: number;
  totalAbsentDays: number;
  totalLeaveDays: number;
  totalPenaltiesDetectedRp: number;
  totalPenaltiesCollectedRp: number;
  totalPenaltiesWaivedRp: number;
  lockedById?: string | null;
  lockedByName?: string | null;
  lockedAt?: number | null;
  lockNotes?: string | null;
  updatedAt: number;
}

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: 'Hadir',
  LATE: 'Terlambat',
  POTENTIAL_ABSENT: 'Potensi Alpa (Verifikasi)',
  ABSENT_WITHOUT_NOTICE: 'Alpa Tanpa Keterangan',
  LEAVE_PERMIT: 'Izin',
  SICK: 'Sakit',
  ANNUAL_LEAVE: 'Cuti Tahunan',
  WEEKLY_OFF: 'Libur Mingguan',
  PUBLIC_HOLIDAY: 'Libur Nasional / Bengkel Tutup',
  PENDING_VERIFICATION: 'Menunggu Verifikasi',
};

export const GPS_STATUS_LABELS: Record<GpsVerificationStatus, string> = {
  VALID: 'Valid Dalam Radius',
  OUT_OF_RADIUS: 'Di Luar Radius Bengkel',
  LOW_ACCURACY: 'Akurasi GPS Rendah',
  MOCK_LOCATION: 'Terindikasi Mock Location',
  GPS_OFF: 'GPS Tidak Aktif / Ditolak',
  NEEDS_REVIEW: 'Perlu Review Owner/Admin',
};

export const PENALTY_STATUS_LABELS: Record<PenaltyWorkflowStatus, string> = {
  DETECTED: 'Terdeteksi Sistem',
  PENDING_REVIEW: 'Menunggu Review',
  APPROVED: 'Disetujui (Belum Dibayar)',
  DISPUTED: 'Diajukan Keberatan',
  WAIVED: 'Dibebaskan / Dimaafkan',
  COLLECTED: 'Sudah Disetor ke Kas Dapur',
  RECONCILED: 'Terekonsiliasi Tutup Bulan',
};

// =========================================================================
// MODUL 2: KAS DAPUR & INTERNAL CASH MANAGEMENT SYSTEM
// =========================================================================

export type KasDapurDirection = 'CREDIT' | 'DEBIT';

export type KasDapurTransactionType =
  | 'OWNER_CASH_DEPOSIT'
  | 'ATTENDANCE_PENALTY_ALLOCATION'
  | 'KAS_DAPUR_EXPENSE'
  | 'REVERSAL_ADJUSTMENT'
  | 'OPENING_BALANCE_ADJUSTMENT'
  | 'OTHER_INCOME';

export type KasDapurTxnStatus = 'POSTED' | 'REVERSED';

export type KasDapurExpenseRequestStatus =
  | 'PENDING'
  | 'APPROVED_AND_POSTED'
  | 'REJECTED'
  | 'CANCELLED';

export type KasDapurPeriodLockStatus = 'OPEN' | 'LOCKED';

export interface KasDapurSettings {
  id: string;
  allowNegativeBalance: boolean;
  maxExpensePerTransactionRp: number;
  maxDailyExpenseRp: number;
  maxMonthlyExpenseRp: number;
  requirePhotoAboveRp: number;
  adminCanRecordExpense: boolean;
  adminCanRecordDeposit: boolean;
  adminCanApproveRequests: boolean;
  technicianCanSubmitRequest: boolean;
  technicianCanViewSummary: boolean;
  autoCreditApprovedPenaltyToKasDapur: boolean;
  lowBalanceThresholdRp: number;
  updatedById?: string | null;
  updatedByName?: string | null;
  updatedAt: number;
}

export interface KasDapurCategory {
  id: string;
  code: string;
  name: string;
  direction: KasDapurDirection;
  description: string;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface KasDapurAttachment {
  id: string;
  transactionId?: string | null;
  expenseRequestId?: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  dataUrl: string;
  uploadedById: string;
  uploadedByName: string;
  createdAt: number;
}

export interface KasDapurTransaction {
  id: string;
  transactionCode: string; // e.g. KD-20261217-001
  transactionDate: string; // YYYY-MM-DD
  transactionTime: number; // epoch ms
  direction: KasDapurDirection;
  transactionType: KasDapurTransactionType;
  categoryId: string;
  categoryName: string;
  amountRp: number;
  balanceBeforeRp: number;
  balanceAfterRp: number;
  description: string;
  notes?: string | null;
  sourceModule: 'OWNER_DEPOSIT' | 'PENALTY_PAYMENT' | 'DIRECT_EXPENSE' | 'EXPENSE_REQUEST' | 'REVERSAL' | 'OPENING_BALANCE';
  linkedPenaltyPaymentId?: string | null;
  linkedPenaltyId?: string | null;
  linkedAttendanceId?: string | null;
  linkedExpenseRequestId?: string | null;
  reversedTransactionId?: string | null;
  reversalReason?: string | null;
  attachmentIds: string[];
  status: KasDapurTxnStatus;
  idempotencyKey?: string | null;
  createdById: string;
  createdByName: string;
  createdByRole: AppRole;
  approvedById?: string | null;
  approvedByName?: string | null;
  isPeriodLocked: boolean;
  createdAt: number;
}

export interface KasDapurExpenseRequest {
  id: string;
  requestCode: string;
  requestDate: string; // YYYY-MM-DD
  categoryId: string;
  categoryName: string;
  amountRp: number;
  title: string;
  description: string;
  urgency: 'NORMAL' | 'URGENT';
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  requestedById: string;
  requestedByName: string;
  requestedByRole: AppRole;
  status: KasDapurExpenseRequestStatus;
  reviewedById?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: number | null;
  reviewNotes?: string | null;
  postedTransactionId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface KasDapurReconciliation {
  id: string; // monthKey or id
  monthKey: string; // YYYY-MM
  openingBalanceRp: number;
  totalIncomeRp: number;
  ownerDepositRp: number;
  penaltyAllocationRp: number;
  otherIncomeRp: number;
  totalExpenseRp: number;
  systemClosingBalanceRp: number;
  physicalCashCountedRp: number | null;
  varianceRp: number | null;
  varianceNotes?: string | null;
  status: KasDapurPeriodLockStatus;
  reconciledById?: string | null;
  reconciledByName?: string | null;
  reconciledAt?: number | null;
  updatedAt: number;
}

export const KAS_DAPUR_TXN_TYPE_LABELS: Record<KasDapurTransactionType, string> = {
  OWNER_CASH_DEPOSIT: 'Setoran Modal Owner',
  ATTENDANCE_PENALTY_ALLOCATION: 'Alokasi Denda Absensi',
  KAS_DAPUR_EXPENSE: 'Pengeluaran Kas Dapur',
  REVERSAL_ADJUSTMENT: 'Jurnal Koreksi / Reversal',
  OPENING_BALANCE_ADJUSTMENT: 'Penyesuaian Saldo Awal',
  OTHER_INCOME: 'Pemasukan Lainnya',
};
