import type {
  BackupSettings,
  InventoryItem,
  MasterServiceItem,
  OwnerFinancialTarget,
  PrinterReceiptSettings,
  ServiceCode,
  ServiceStageConfig,
  ServiceTemplate,
  SystemSettings,
  Technician,
  TechnicianLevelCode,
  WhatsAppTemplate,
  WorkshopMember,
} from '../types/models.ts';

export const CATALOG_GROUP_NAMES = [
  'Deep Clean & Care',
  'Reglue & Repair',
  'Custom Sole & Kulit',
  'Paket, Add-On & B2B',
] as const;

export const INV_CUSTOM_SOLE_MUCKBOOTS = 'INV_CUSTOM_SOLE_MUCKBOOTS';
export const INV_CUSTOM_SOLE_VIBRAM = 'INV_CUSTOM_SOLE_VIBRAM';
export const INV_CUSTOM_SOLE_DREAMSTRIKE = 'INV_CUSTOM_SOLE_DREAMSTRIKE';
export const INV_CUSTOM_SOLE_AMPLIFOAM = 'INV_CUSTOM_SOLE_AMPLIFOAM';
export const INV_CUSTOM_SOLE_ORTUSEIGHT = 'INV_CUSTOM_SOLE_ORTUSEIGHT';
export const INV_CUSTOM_SOLE_CLOUDFOAM = 'INV_CUSTOM_SOLE_CLOUDFOAM';
export const INV_CUSTOM_SOLE_LOKAL = 'INV_CUSTOM_SOLE_LOKAL';
export const INV_CUSTOM_TAPAK = 'INV_CUSTOM_TAPAK';
export const INV_CUSTOM_KULIT_SAPI = 'INV_CUSTOM_KULIT_SAPI';
export const INV_CUSTOM_KULIT_DOMBA = 'INV_CUSTOM_KULIT_DOMBA';
export const INV_TALI_SEPATU = 'INV_TALI_SEPATU';
export const INV_STROBEL = 'INV_STROBEL';
export const INV_INSOLE = 'INV_INSOLE';

export const WORKSHOP_CLOUD_CONSTANTS = {
  WORKSHOP_ID: 'reshoes_main',
  OWNER_BOOTSTRAP_EMAIL: 'shoesre7@gmail.com',
  MAX_ACTIVE_ACCOUNTS: 20,
  MAX_ADMIN_ACCOUNTS: 5,
  MAX_TECHNICIAN_ACCOUNTS: 12,
};

export function createDefaultServiceTemplates(now = Date.now()): ServiceTemplate[] {
  const templates: Array<{
    code: ServiceCode;
    name: string;
    description: string;
    stages: ServiceStageConfig[];
  }> = [
    {
      code: 'REGLUE',
      name: 'Reglue',
      description: 'Perekatan ulang sol dengan persiapan permukaan & pressing',
      stages: [
        {
          stageCode: 'BUFFING',
          name: 'Buffing',
          description: 'Menghilangkan lem lama dan mempersiapkan permukaan',
          orderIndex: 0,
          tariffRp: 20_000,
          estimatedMinutes: 30,
          requiredSkill: 'REGLUE',
          requirePhotoBefore: true,
          requirePhotoProcess: false,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'BONDING',
          name: 'Bonding',
          description: 'Aplikasi primer dan perekat khusus sepatu',
          orderIndex: 1,
          tariffRp: 20_000,
          estimatedMinutes: 25,
          requiredSkill: 'REGLUE',
          requirePhotoBefore: true,
          requirePhotoProcess: true,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'ASSEMBLING',
          name: 'Assembling',
          description: 'Menyatukan sol dengan upper dan melakukan pressing',
          orderIndex: 2,
          tariffRp: 20_000,
          estimatedMinutes: 40,
          requiredSkill: 'REGLUE',
          requirePhotoBefore: true,
          requirePhotoProcess: false,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
      ],
    },
    {
      code: 'DEEP_CLEAN',
      name: 'Deep Clean',
      description: 'Pembersihan menyeluruh upper, midsole, insole & outsole',
      stages: [
        {
          stageCode: 'INSPECTION',
          name: 'Inspection',
          description: 'Pemeriksaan material, noda, dan kondisi awal sepatu',
          orderIndex: 0,
          tariffRp: 20_000,
          estimatedMinutes: 10,
          requiredSkill: 'DEEP_CLEAN',
          requirePhotoBefore: true,
          requirePhotoProcess: false,
          requirePhotoAfter: false,
          requireQc: false,
          active: true,
        },
        {
          stageCode: 'DRY_CLEANING',
          name: 'Dry Cleaning',
          description: 'Pembersihan debu kering dan penyikatan awal',
          orderIndex: 1,
          tariffRp: 20_000,
          estimatedMinutes: 15,
          requiredSkill: 'DEEP_CLEAN',
          requirePhotoBefore: false,
          requirePhotoProcess: false,
          requirePhotoAfter: false,
          requireQc: false,
          active: true,
        },
        {
          stageCode: 'WET_CLEANING',
          name: 'Wet Cleaning',
          description: 'Pencucian basah dengan cleaner sesuai material',
          orderIndex: 2,
          tariffRp: 20_000,
          estimatedMinutes: 25,
          requiredSkill: 'DEEP_CLEAN',
          requirePhotoBefore: false,
          requirePhotoProcess: true,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'DRYING',
          name: 'Drying',
          description: 'Pengeringan terkontrol di ruang khusus',
          orderIndex: 3,
          tariffRp: 20_000,
          estimatedMinutes: 60,
          requiredSkill: 'DEEP_CLEAN',
          requirePhotoBefore: false,
          requirePhotoProcess: false,
          requirePhotoAfter: false,
          requireQc: false,
          active: true,
        },
        {
          stageCode: 'FINISHING',
          name: 'Finishing',
          description: 'Deodorizing, detail akhir, dan pemeriksaan kualitas',
          orderIndex: 4,
          tariffRp: 20_000,
          estimatedMinutes: 15,
          requiredSkill: 'DEEP_CLEAN',
          requirePhotoBefore: false,
          requirePhotoProcess: false,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
      ],
    },
    {
      code: 'REPAINT',
      name: 'Repaint',
      description: 'Pengecatan ulang warna upper atau midsole secara presisi',
      stages: [
        {
          stageCode: 'PREPARATION',
          name: 'Preparation',
          description: 'Masking area dan persiapan permukaan sebelum cat',
          orderIndex: 0,
          tariffRp: 20_000,
          estimatedMinutes: 20,
          requiredSkill: 'REPAINT',
          requirePhotoBefore: true,
          requirePhotoProcess: false,
          requirePhotoAfter: false,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'STRIPPING',
          name: 'Stripping',
          description: 'Pengelupasan lapisan cat atau finisher lama',
          orderIndex: 1,
          tariffRp: 20_000,
          estimatedMinutes: 25,
          requiredSkill: 'REPAINT',
          requirePhotoBefore: false,
          requirePhotoProcess: true,
          requirePhotoAfter: false,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'PAINTING',
          name: 'Painting',
          description: 'Aplikasi cat berlapis tipis dan merata',
          orderIndex: 2,
          tariffRp: 20_000,
          estimatedMinutes: 45,
          requiredSkill: 'REPAINT',
          requirePhotoBefore: false,
          requirePhotoProcess: true,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'DRYING',
          name: 'Drying',
          description: 'Pengeringan cat agar daya rekat maksimal',
          orderIndex: 3,
          tariffRp: 20_000,
          estimatedMinutes: 60,
          requiredSkill: 'REPAINT',
          requirePhotoBefore: false,
          requirePhotoProcess: false,
          requirePhotoAfter: false,
          requireQc: false,
          active: true,
        },
        {
          stageCode: 'FINISHING',
          name: 'Finishing',
          description: 'Lapisan finisher pelindung & pelepasan masking',
          orderIndex: 4,
          tariffRp: 20_000,
          estimatedMinutes: 20,
          requiredSkill: 'REPAINT',
          requirePhotoBefore: false,
          requirePhotoProcess: false,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
      ],
    },
    {
      code: 'UNYELLOWING',
      name: 'Unyellowing',
      description: 'Pemutihan ulang midsole atau outsole yang menguning',
      stages: [
        {
          stageCode: 'PREPARATION',
          name: 'Preparation',
          description: 'Pembersihan permukaan sol dan perlindungan upper',
          orderIndex: 0,
          tariffRp: 20_000,
          estimatedMinutes: 15,
          requiredSkill: 'UNYELLOWING',
          requirePhotoBefore: true,
          requirePhotoProcess: false,
          requirePhotoAfter: false,
          requireQc: false,
          active: true,
        },
        {
          stageCode: 'CHEMICAL_TREATMENT',
          name: 'Chemical Treatment',
          description: 'Aplikasi formula unyellowing secara merata',
          orderIndex: 1,
          tariffRp: 20_000,
          estimatedMinutes: 20,
          requiredSkill: 'UNYELLOWING',
          requirePhotoBefore: false,
          requirePhotoProcess: true,
          requirePhotoAfter: false,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'PROCESSING',
          name: 'Processing',
          description: 'Proses UV box dan monitoring tingkat kecerahan',
          orderIndex: 2,
          tariffRp: 20_000,
          estimatedMinutes: 60,
          requiredSkill: 'UNYELLOWING',
          requirePhotoBefore: false,
          requirePhotoProcess: true,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'FINISHING',
          name: 'Finishing',
          description: 'Pembilasan residu dan inspeksi akhir',
          orderIndex: 3,
          tariffRp: 20_000,
          estimatedMinutes: 15,
          requiredSkill: 'UNYELLOWING',
          requirePhotoBefore: false,
          requirePhotoProcess: false,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
      ],
    },
    {
      code: 'SWAP_SOLE',
      name: 'Swap Sole',
      description: 'Penggantian sol baru dengan QC ketat di setiap tahapan',
      stages: [
        {
          stageCode: 'INSPECTION',
          name: 'Inspection',
          description: 'Ukur kecocokan donor sol & kondisi upper',
          orderIndex: 0,
          tariffRp: 20_000,
          estimatedMinutes: 15,
          requiredSkill: 'SWAP_SOLE',
          requirePhotoBefore: true,
          requirePhotoProcess: false,
          requirePhotoAfter: false,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'REMOVAL',
          name: 'Removal',
          description: 'Pelepasan sol lama secara aman tanpa merusak upper',
          orderIndex: 1,
          tariffRp: 20_000,
          estimatedMinutes: 35,
          requiredSkill: 'SWAP_SOLE',
          requirePhotoBefore: true,
          requirePhotoProcess: true,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'PREPARATION',
          name: 'Preparation',
          description: 'Buffing, pembersihan sisa lem & fitting sol donor',
          orderIndex: 2,
          tariffRp: 20_000,
          estimatedMinutes: 25,
          requiredSkill: 'SWAP_SOLE',
          requirePhotoBefore: false,
          requirePhotoProcess: true,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'BONDING',
          name: 'Bonding',
          description: 'Aplikasi primer dan lem industri pada upper & donor sol',
          orderIndex: 3,
          tariffRp: 20_000,
          estimatedMinutes: 30,
          requiredSkill: 'SWAP_SOLE',
          requirePhotoBefore: false,
          requirePhotoProcess: true,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'ASSEMBLING',
          name: 'Assembling',
          description: 'Penyatuan sol baru dengan mesin press presisi',
          orderIndex: 4,
          tariffRp: 20_000,
          estimatedMinutes: 45,
          requiredSkill: 'SWAP_SOLE',
          requirePhotoBefore: false,
          requirePhotoProcess: true,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
        {
          stageCode: 'FINISHING',
          name: 'Finishing',
          description: 'Pembersihan residu lem, jahit tepi jika perlu & QC akhir',
          orderIndex: 5,
          tariffRp: 20_000,
          estimatedMinutes: 20,
          requiredSkill: 'SWAP_SOLE',
          requirePhotoBefore: false,
          requirePhotoProcess: false,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
      ],
    },
  ];

  return templates.map((t) => ({
    id: `tpl_${t.code.toLowerCase()}`,
    code: t.code,
    name: t.name,
    description: t.description,
    version: 1,
    active: true,
    stageConfigs: t.stages,
    createdAt: now,
    updatedAt: now,
  }));
}

export const DEFAULT_INVENTORY_ITEMS: InventoryItem[] = [
  { id: INV_CUSTOM_SOLE_MUCKBOOTS, skuCode: INV_CUSTOM_SOLE_MUCKBOOTS, name: 'Custom Sole - Muckboots', category: 'Custom Sole', unit: 'pasang', currentStock: 6, reorderLevel: 2, reorderTargetQty: 5, unitCostRp: 130_000, active: true, updatedAt: 1 },
  { id: INV_CUSTOM_SOLE_VIBRAM, skuCode: INV_CUSTOM_SOLE_VIBRAM, name: 'Custom Sole - Vibram', category: 'Custom Sole', unit: 'pasang', currentStock: 4, reorderLevel: 2, reorderTargetQty: 6, unitCostRp: 210_000, active: true, updatedAt: 1 },
  { id: INV_CUSTOM_SOLE_DREAMSTRIKE, skuCode: INV_CUSTOM_SOLE_DREAMSTRIKE, name: 'Custom Sole - Dreamstrike', category: 'Custom Sole', unit: 'pasang', currentStock: 5, reorderLevel: 2, reorderTargetQty: 5, unitCostRp: 145_000, active: true, updatedAt: 1 },
  { id: INV_CUSTOM_SOLE_AMPLIFOAM, skuCode: INV_CUSTOM_SOLE_AMPLIFOAM, name: 'Custom Sole - Amplifoam', category: 'Custom Sole', unit: 'pasang', currentStock: 4, reorderLevel: 2, reorderTargetQty: 5, unitCostRp: 125_000, active: true, updatedAt: 1 },
  { id: INV_CUSTOM_SOLE_ORTUSEIGHT, skuCode: INV_CUSTOM_SOLE_ORTUSEIGHT, name: 'Custom Sole - Ortuseight', category: 'Custom Sole', unit: 'pasang', currentStock: 5, reorderLevel: 2, reorderTargetQty: 5, unitCostRp: 110_000, active: true, updatedAt: 1 },
  { id: INV_CUSTOM_SOLE_CLOUDFOAM, skuCode: INV_CUSTOM_SOLE_CLOUDFOAM, name: 'Custom Sole - Cloudfoam', category: 'Custom Sole', unit: 'pasang', currentStock: 3, reorderLevel: 2, reorderTargetQty: 5, unitCostRp: 120_000, active: true, updatedAt: 1 },
  { id: INV_CUSTOM_SOLE_LOKAL, skuCode: INV_CUSTOM_SOLE_LOKAL, name: 'Custom Sole - Lokal', category: 'Custom Sole', unit: 'pasang', currentStock: 8, reorderLevel: 3, reorderTargetQty: 8, unitCostRp: 80_000, active: true, updatedAt: 1 },
  { id: INV_CUSTOM_TAPAK, skuCode: INV_CUSTOM_TAPAK, name: 'Custom Tapak', category: 'Custom Sole', unit: 'pasang', currentStock: 7, reorderLevel: 3, reorderTargetQty: 8, unitCostRp: 65_000, active: true, updatedAt: 1 },
  { id: INV_CUSTOM_KULIT_SAPI, skuCode: INV_CUSTOM_KULIT_SAPI, name: 'Custom Kulit - Sapi', category: 'Custom Kulit', unit: 'lembar', currentStock: 4, reorderLevel: 2, reorderTargetQty: 5, unitCostRp: 95_000, active: true, updatedAt: 1 },
  { id: INV_CUSTOM_KULIT_DOMBA, skuCode: INV_CUSTOM_KULIT_DOMBA, name: 'Custom Kulit - Domba', category: 'Custom Kulit', unit: 'lembar', currentStock: 2, reorderLevel: 2, reorderTargetQty: 5, unitCostRp: 110_000, active: true, updatedAt: 1 },
  { id: INV_TALI_SEPATU, skuCode: INV_TALI_SEPATU, name: 'Tali Sepatu', category: 'Komponen & Aksesoris', unit: 'pasang', currentStock: 14, reorderLevel: 5, reorderTargetQty: 15, unitCostRp: 10_000, active: true, updatedAt: 1 },
  { id: INV_STROBEL, skuCode: INV_STROBEL, name: 'Strobel', category: 'Komponen & Aksesoris', unit: 'pasang', currentStock: 12, reorderLevel: 5, reorderTargetQty: 15, unitCostRp: 15_000, active: true, updatedAt: 1 },
  { id: INV_INSOLE, skuCode: INV_INSOLE, name: 'Insole', category: 'Komponen & Aksesoris', unit: 'pasang', currentStock: 10, reorderLevel: 5, reorderTargetQty: 15, unitCostRp: 20_000, active: true, updatedAt: 1 },
];

export const RESHOES_MASTER_CATALOG: MasterServiceItem[] = [
  // 1. Deep Clean & Care
  { catalogCode: 'DEEP_CLEAN_WARNA_REDUP', displayName: 'Deep Clean - Sepatu Warna Redup', groupName: 'Deep Clean & Care', financialCategory: 'DEEP_CLEANING', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 65_000, defaultDirectMaterialCostRp: 10_000, inventoryUsageQty: 0, active: true, sortOrder: 1 },
  { catalogCode: 'DEEP_CLEAN_COLOURFUL', displayName: 'Deep Clean - Colourful', groupName: 'Deep Clean & Care', financialCategory: 'DEEP_CLEANING', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 70_000, defaultDirectMaterialCostRp: 11_000, inventoryUsageQty: 0, active: true, sortOrder: 2 },
  { catalogCode: 'DEEP_CLEAN_WHITE_MESH', displayName: 'Deep Clean - White Mesh', groupName: 'Deep Clean & Care', financialCategory: 'DEEP_CLEANING', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 80_000, defaultDirectMaterialCostRp: 14_000, inventoryUsageQty: 0, active: true, sortOrder: 3 },
  { catalogCode: 'DEEP_CLEAN_WHITE_CANVAS', displayName: 'Deep Clean - White Canvas', groupName: 'Deep Clean & Care', financialCategory: 'DEEP_CLEANING', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 80_000, defaultDirectMaterialCostRp: 14_000, inventoryUsageQty: 0, active: true, sortOrder: 4 },
  { catalogCode: 'DEEP_CLEAN_WHITE_LEATHER', displayName: 'Deep Clean - White Leather', groupName: 'Deep Clean & Care', financialCategory: 'SPECIALTY_MATERIAL_CARE', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 85_000, defaultDirectMaterialCostRp: 16_000, inventoryUsageQty: 0, active: true, sortOrder: 5 },
  { catalogCode: 'DEEP_CLEAN_BOOTS', displayName: 'Deep Clean - Boots', groupName: 'Deep Clean & Care', financialCategory: 'DEEP_CLEANING', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 95_000, defaultDirectMaterialCostRp: 16_000, inventoryUsageQty: 0, active: true, sortOrder: 6 },
  { catalogCode: 'UNYELLOWING', displayName: 'Unyellowing', groupName: 'Deep Clean & Care', financialCategory: 'RESTORATION_RECOLORING', workshopServiceCode: 'UNYELLOWING', defaultPosPriceRp: 90_000, defaultDirectMaterialCostRp: 22_000, inventoryUsageQty: 0, active: true, sortOrder: 7 },
  { catalogCode: 'REPAINT', displayName: 'Repaint', groupName: 'Deep Clean & Care', financialCategory: 'RESTORATION_RECOLORING', workshopServiceCode: 'REPAINT', defaultPosPriceRp: 150_000, defaultDirectMaterialCostRp: 35_000, inventoryUsageQty: 0, active: true, sortOrder: 8 },

  // 2. Reglue & Repair
  { catalogCode: 'REGLUE_TOTAL', displayName: 'Reglue Total', groupName: 'Reglue & Repair', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'REGLUE', defaultPosPriceRp: 125_000, defaultDirectMaterialCostRp: 26_000, inventoryUsageQty: 0, active: true, sortOrder: 9 },
  { catalogCode: 'REGLUE_MINOR', displayName: 'Reglue Minor', groupName: 'Reglue & Repair', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'REGLUE', defaultPosPriceRp: 65_000, defaultDirectMaterialCostRp: 12_000, inventoryUsageQty: 0, active: true, sortOrder: 10 },
  { catalogCode: 'REGLUE_VULCANIZED', displayName: 'Reglue Vulcanized', groupName: 'Reglue & Repair', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'REGLUE', defaultPosPriceRp: 110_000, defaultDirectMaterialCostRp: 22_000, inventoryUsageQty: 0, active: true, sortOrder: 11 },
  { catalogCode: 'REGLUE_TAPAK', displayName: 'Reglue Tapak', groupName: 'Reglue & Repair', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'REGLUE', defaultPosPriceRp: 85_000, defaultDirectMaterialCostRp: 18_000, inventoryUsageQty: 0, active: true, sortOrder: 12 },
  { catalogCode: 'REGLUE_2_LAYER', displayName: 'Reglue 2 Layer', groupName: 'Reglue & Repair', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'REGLUE', defaultPosPriceRp: 100_000, defaultDirectMaterialCostRp: 20_000, inventoryUsageQty: 0, active: true, sortOrder: 13 },
  { catalogCode: 'REGLUE_3_LAYER', displayName: 'Reglue 3 Layer', groupName: 'Reglue & Repair', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'REGLUE', defaultPosPriceRp: 120_000, defaultDirectMaterialCostRp: 25_000, inventoryUsageQty: 0, active: true, sortOrder: 14 },
  { catalogCode: 'REGLUE_4_LAYER', displayName: 'Reglue 4 Layer', groupName: 'Reglue & Repair', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'REGLUE', defaultPosPriceRp: 145_000, defaultDirectMaterialCostRp: 32_000, inventoryUsageQty: 0, active: true, sortOrder: 15 },
  { catalogCode: 'REGLUE_TAPAK_SENDAL', displayName: 'Reglue Tapak Sendal', groupName: 'Reglue & Repair', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'REGLUE', defaultPosPriceRp: 60_000, defaultDirectMaterialCostRp: 12_000, inventoryUsageQty: 0, active: true, sortOrder: 16 },
  { catalogCode: 'SWAP_SOLE', displayName: 'Swap Sole', groupName: 'Reglue & Repair', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'SWAP_SOLE', defaultPosPriceRp: 250_000, defaultDirectMaterialCostRp: 85_000, inventoryUsageQty: 0, active: true, sortOrder: 17 },

  // 3. Custom Sole & Kulit (Auto-linked to Inventory SKUs)
  { catalogCode: 'CUSTOM_SOLE_MUCKBOOTS', displayName: 'Custom Sole - Muckboots', groupName: 'Custom Sole & Kulit', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'SWAP_SOLE', defaultPosPriceRp: 320_000, defaultDirectMaterialCostRp: 130_000, linkedInventoryItemId: INV_CUSTOM_SOLE_MUCKBOOTS, inventoryUsageQty: 1, active: true, sortOrder: 18 },
  { catalogCode: 'CUSTOM_SOLE_VIBRAM', displayName: 'Custom Sole - Vibram', groupName: 'Custom Sole & Kulit', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'SWAP_SOLE', defaultPosPriceRp: 450_000, defaultDirectMaterialCostRp: 210_000, linkedInventoryItemId: INV_CUSTOM_SOLE_VIBRAM, inventoryUsageQty: 1, active: true, sortOrder: 19 },
  { catalogCode: 'CUSTOM_SOLE_DREAMSTRIKE', displayName: 'Custom Sole - Dreamstrike', groupName: 'Custom Sole & Kulit', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'SWAP_SOLE', defaultPosPriceRp: 340_000, defaultDirectMaterialCostRp: 145_000, linkedInventoryItemId: INV_CUSTOM_SOLE_DREAMSTRIKE, inventoryUsageQty: 1, active: true, sortOrder: 20 },
  { catalogCode: 'CUSTOM_SOLE_AMPLIFOAM', displayName: 'Custom Sole - Amplifoam', groupName: 'Custom Sole & Kulit', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'SWAP_SOLE', defaultPosPriceRp: 310_000, defaultDirectMaterialCostRp: 125_000, linkedInventoryItemId: INV_CUSTOM_SOLE_AMPLIFOAM, inventoryUsageQty: 1, active: true, sortOrder: 21 },
  { catalogCode: 'CUSTOM_SOLE_ORTUSEIGHT', displayName: 'Custom Sole - Ortuseight', groupName: 'Custom Sole & Kulit', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'SWAP_SOLE', defaultPosPriceRp: 280_000, defaultDirectMaterialCostRp: 110_000, linkedInventoryItemId: INV_CUSTOM_SOLE_ORTUSEIGHT, inventoryUsageQty: 1, active: true, sortOrder: 22 },
  { catalogCode: 'CUSTOM_SOLE_CLOUDFOAM', displayName: 'Custom Sole - Cloudfoam', groupName: 'Custom Sole & Kulit', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'SWAP_SOLE', defaultPosPriceRp: 300_000, defaultDirectMaterialCostRp: 120_000, linkedInventoryItemId: INV_CUSTOM_SOLE_CLOUDFOAM, inventoryUsageQty: 1, active: true, sortOrder: 23 },
  { catalogCode: 'CUSTOM_SOLE_LOKAL', displayName: 'Custom Sole - Lokal', groupName: 'Custom Sole & Kulit', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'SWAP_SOLE', defaultPosPriceRp: 220_000, defaultDirectMaterialCostRp: 80_000, linkedInventoryItemId: INV_CUSTOM_SOLE_LOKAL, inventoryUsageQty: 1, active: true, sortOrder: 24 },
  { catalogCode: 'CUSTOM_TAPAK', displayName: 'Custom Tapak', groupName: 'Custom Sole & Kulit', financialCategory: 'REPAIR_STRUCTURAL', workshopServiceCode: 'SWAP_SOLE', defaultPosPriceRp: 185_000, defaultDirectMaterialCostRp: 65_000, linkedInventoryItemId: INV_CUSTOM_TAPAK, inventoryUsageQty: 1, active: true, sortOrder: 25 },
  { catalogCode: 'CUSTOM_KULIT_SAPI', displayName: 'Custom Kulit - Sapi', groupName: 'Custom Sole & Kulit', financialCategory: 'CUSTOM_ARTWORK', workshopServiceCode: 'REGLUE', defaultPosPriceRp: 260_000, defaultDirectMaterialCostRp: 95_000, linkedInventoryItemId: INV_CUSTOM_KULIT_SAPI, inventoryUsageQty: 1, active: true, sortOrder: 26 },
  { catalogCode: 'CUSTOM_KULIT_DOMBA', displayName: 'Custom Kulit - Domba', groupName: 'Custom Sole & Kulit', financialCategory: 'CUSTOM_ARTWORK', workshopServiceCode: 'REGLUE', defaultPosPriceRp: 290_000, defaultDirectMaterialCostRp: 110_000, linkedInventoryItemId: INV_CUSTOM_KULIT_DOMBA, inventoryUsageQty: 1, active: true, sortOrder: 27 },

  // 4. Paket, Add-On & B2B
  { catalogCode: 'PICKUP_DELIVERY', displayName: 'Pickup and Delivery', groupName: 'Paket, Add-On & B2B', financialCategory: 'PICKUP_DELIVERY_FEES', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 25_000, defaultDirectMaterialCostRp: 0, isAddon: true, inventoryUsageQty: 0, active: true, sortOrder: 28 },
  { catalogCode: 'EXPRESS_SURCHARGE', displayName: 'Express Surcharge', groupName: 'Paket, Add-On & B2B', financialCategory: 'EXPRESS_PRIORITY_FEES', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 35_000, defaultDirectMaterialCostRp: 0, isAddon: true, inventoryUsageQty: 0, active: true, sortOrder: 29 },
  { catalogCode: 'CLEANING_MEMBERSHIP_4X', displayName: 'Cleaning Membership (4 kunjungan/bulan)', groupName: 'Paket, Add-On & B2B', financialCategory: 'DEEP_CLEANING', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 220_000, defaultDirectMaterialCostRp: 40_000, inventoryUsageQty: 0, active: true, sortOrder: 30 },
  { catalogCode: 'MULTI_PAIR_PACKAGE_3X', displayName: 'Multi-Pair Package (3 pasang)', groupName: 'Paket, Add-On & B2B', financialCategory: 'DEEP_CLEANING', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 180_000, defaultDirectMaterialCostRp: 32_000, inventoryUsageQty: 0, active: true, sortOrder: 31 },
  { catalogCode: 'PERIODIC_MAINTENANCE', displayName: 'Periodic Maintenance', groupName: 'Paket, Add-On & B2B', financialCategory: 'SPECIALTY_MATERIAL_CARE', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 95_000, defaultDirectMaterialCostRp: 18_000, inventoryUsageQty: 0, active: true, sortOrder: 32 },
  { catalogCode: 'B2B_SHOE_CARE', displayName: 'B2B Shoe Care (kontrak)', groupName: 'Paket, Add-On & B2B', financialCategory: 'OTHER_OPERATIONAL_REVENUE', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 500_000, defaultDirectMaterialCostRp: 90_000, inventoryUsageQty: 0, active: true, sortOrder: 33 },
  { catalogCode: 'RESELLER_KEMITRAAN', displayName: 'Reseller / Kemitraan Komunitas', groupName: 'Paket, Add-On & B2B', financialCategory: 'OTHER_OPERATIONAL_REVENUE', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 150_000, defaultDirectMaterialCostRp: 25_000, inventoryUsageQty: 0, active: true, sortOrder: 34 },
  { catalogCode: 'SALE_SHOE_CARE_KIT', displayName: 'Sale of Shoe Care Product (Kit)', groupName: 'Paket, Add-On & B2B', financialCategory: 'ADDON_TREATMENTS', workshopServiceCode: 'DEEP_CLEAN', defaultPosPriceRp: 125_000, defaultDirectMaterialCostRp: 55_000, isAddon: true, inventoryUsageQty: 0, active: true, sortOrder: 35 },
];

export function defaultCatalogForServiceCode(serviceCode: ServiceCode): MasterServiceItem {
  switch (serviceCode) {
    case 'DEEP_CLEAN':
      return RESHOES_MASTER_CATALOG.find((x) => x.catalogCode === 'DEEP_CLEAN_WARNA_REDUP') ?? RESHOES_MASTER_CATALOG[0];
    case 'REGLUE':
      return RESHOES_MASTER_CATALOG.find((x) => x.catalogCode === 'REGLUE_TOTAL') ?? RESHOES_MASTER_CATALOG[0];
    case 'REPAINT':
      return RESHOES_MASTER_CATALOG.find((x) => x.catalogCode === 'REPAINT') ?? RESHOES_MASTER_CATALOG[0];
    case 'UNYELLOWING':
      return RESHOES_MASTER_CATALOG.find((x) => x.catalogCode === 'UNYELLOWING') ?? RESHOES_MASTER_CATALOG[0];
    case 'SWAP_SOLE':
      return RESHOES_MASTER_CATALOG.find((x) => x.catalogCode === 'SWAP_SOLE') ?? RESHOES_MASTER_CATALOG[0];
  }
}

export function createDefaultWhatsAppTemplates(now = Date.now()): WhatsAppTemplate[] {
  return [
    {
      templateKey: 'RECEIPT_POS',
      title: 'Kwitansi / Bukti Order POS',
      body: `Halo *{{nama_pelanggan}}*, terima kasih sudah order di *ReShoes Banjarbaru*.

No. Order: *{{nomor_order}}*
Tanggal: {{tanggal_order}}
Total: *{{total_transaksi}}* ({{status_pembayaran}})

Layanan:
{{daftar_layanan}}

Simpan pesan ini sebagai bukti order.`,
      active: true,
      requireAdminApproval: false,
      updatedById: 'system_seed',
      updatedAt: now,
    },
    {
      templateKey: 'ORDER_RECEIVED',
      title: 'Order Telah Diterima',
      body: `Halo *{{nama_pelanggan}}*, sepatu Anda telah kami terima.
No. Order: *{{nomor_order}}*
Sepatu: {{nama_sepatu}}
Layanan: {{nama_layanan}}
Akan kami info progres pengerjaannya.`,
      active: true,
      requireAdminApproval: false,
      updatedById: 'system_seed',
      updatedAt: now,
    },
    {
      templateKey: 'IDENTIFY',
      title: 'Pemeriksaan Selesai (IDENTIFY)',
      body: `Halo *{{nama_pelanggan}}*, pemeriksaan awal *{{nama_sepatu}}* ({{nomor_order}}) sudah selesai. Pengerjaan segera dimulai.`,
      active: true,
      requireAdminApproval: false,
      updatedById: 'system_seed',
      updatedAt: now,
    },
    {
      templateKey: 'PREPARE',
      title: 'Persiapan Selesai (PREPARE)',
      body: `Halo *{{nama_pelanggan}}*, tahap *{{nama_tahap}}* untuk *{{nama_sepatu}}* ({{nomor_order}}) telah selesai dan lanjut ke tahap berikutnya.`,
      active: true,
      requireAdminApproval: false,
      updatedById: 'system_seed',
      updatedAt: now,
    },
    {
      templateKey: 'TREAT',
      title: 'Treatment Material Selesai (TREAT)',
      body: `Halo *{{nama_pelanggan}}*, treatment *{{nama_tahap}}* untuk *{{nama_sepatu}}* ({{nomor_order}}) sudah selesai dan lanjut ke tahap berikutnya.`,
      active: true,
      requireAdminApproval: false,
      updatedById: 'system_seed',
      updatedAt: now,
    },
    {
      templateKey: 'BOND',
      title: 'Bonding Selesai (BOND)',
      body: `Halo *{{nama_pelanggan}}*, tahap bonding *{{nama_sepatu}}* ({{nomor_order}}) selesai. Lanjut proses press & curing.`,
      active: true,
      requireAdminApproval: false,
      updatedById: 'system_seed',
      updatedAt: now,
    },
    {
      templateKey: 'PRESS',
      title: 'Pressing Selesai (PRESS)',
      body: `Halo *{{nama_pelanggan}}*, tahap pressing *{{nama_sepatu}}* ({{nomor_order}}) selesai dan lanjut ke tahap akhir.`,
      active: true,
      requireAdminApproval: false,
      updatedById: 'system_seed',
      updatedAt: now,
    },
    {
      templateKey: 'CURE',
      title: 'Curing Selesai (CURE)',
      body: `Halo *{{nama_pelanggan}}*, tahap curing *{{nama_sepatu}}* ({{nomor_order}}) selesai dan segera masuk pemeriksaan QC.`,
      active: true,
      requireAdminApproval: false,
      updatedById: 'system_seed',
      updatedAt: now,
    },
    {
      templateKey: 'INSPECT',
      title: 'Pemeriksaan Akhir Selesai (INSPECT)',
      body: `Halo *{{nama_pelanggan}}*, pemeriksaan akhir (QC) *{{nama_sepatu}}* ({{nomor_order}}) telah selesai. Info pengambilan segera kami kabari.`,
      active: true,
      requireAdminApproval: false,
      updatedById: 'system_seed',
      updatedAt: now,
    },
    {
      templateKey: 'READY_FOR_PICKUP',
      title: 'Order Siap Diambil / Dikirim',
      body: `Halo *{{nama_pelanggan}}*, sepatu Anda *SIAP DIAMBIL*!
No. Order: *{{nomor_order}}*
Sepatu: {{nama_sepatu}} ({{nama_layanan}})
Silakan hubungi admin ReShoes untuk pengambilan/pengiriman.`,
      active: true,
      requireAdminApproval: false,
      updatedById: 'system_seed',
      updatedAt: now,
    },
  ];
}

export function createDefaultPrinterSettings(now = Date.now()): PrinterReceiptSettings {
  return {
    id: 'default_printer_receipt',
    connectionType: 'THERMAL_BRIDGE',
    printerDeviceLabel: 'Thermal Printer 58mm',
    paperWidthMm: 58,
    fontSize: 'NORMAL',
    marginMm: 4,
    lineSpacingPx: 4,
    copies: 1,
    businessName: 'RESHOES BANJARBARU',
    tagline: 'Refresh Your Shoes • Care & Repair',
    addressContact: 'Workshop ReShoes Banjarbaru • WA Admin ReShoes Banjarbaru',
    receiptTitle: 'KWITANSI / BUKTI ORDER',
    policyNotes: 'Kondisi awal sepatu telah didokumentasikan. Kerusakan bawaan material di luar tanggung jawab pengerjaan.',
    closingMessage: 'Terima kasih telah mempercayakan perawatan dan perbaikan sepatu Anda kepada ReShoes Banjarbaru. Simpan bukti order ini untuk referensi transaksi.',
    showLogo: true,
    showCustomerPhone: true,
    showCashierName: true,
    showDeadlineEstimate: true,
    updatedById: 'system_seed',
    updatedAt: now,
  };
}

export const DEFAULT_TECHNICIAN_LEVEL_RATES_RP: Record<TechnicianLevelCode, number> = {
  JUNIOR: 20_000,
  INTERMEDIATE: 20_000,
  SENIOR: 20_000,
  SPECIALIST: 20_000,
};

export function createDefaultTechnicians(now = Date.now()): Technician[] {
  return [
    {
      id: 'tech_01',
      linkedAccountId: 'acc_tek_01',
      name: 'Andi (Reglue & Swap Sole)',
      phone: '08123456701',
      roleTitle: 'TECHNICIAN',
      skills: ['REGLUE', 'SWAP_SOLE', 'DEEP_CLEAN'],
      level: 'SENIOR',
      baseWageRateRp: DEFAULT_TECHNICIAN_LEVEL_RATES_RP.SENIOR,
      active: true,
      maxActiveTasks: 3,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tech_02',
      linkedAccountId: 'acc_tek_02',
      name: 'Budi (Deep Clean & Unyellowing)',
      phone: '08123456702',
      roleTitle: 'TECHNICIAN',
      skills: ['DEEP_CLEAN', 'UNYELLOWING'],
      level: 'INTERMEDIATE',
      baseWageRateRp: DEFAULT_TECHNICIAN_LEVEL_RATES_RP.INTERMEDIATE,
      active: true,
      maxActiveTasks: 3,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tech_03',
      linkedAccountId: 'acc_tek_03',
      name: 'Citra (Repaint & Finishing)',
      phone: '08123456703',
      roleTitle: 'TECHNICIAN',
      skills: ['REPAINT', 'DEEP_CLEAN', 'UNYELLOWING'],
      level: 'SENIOR',
      baseWageRateRp: DEFAULT_TECHNICIAN_LEVEL_RATES_RP.SENIOR,
      active: true,
      maxActiveTasks: 3,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tech_04',
      linkedAccountId: 'acc_tek_04',
      name: 'Dimas (Multi-Service Specialist)',
      phone: '08123456704',
      roleTitle: 'TECHNICIAN',
      skills: ['REGLUE', 'DEEP_CLEAN', 'REPAINT', 'UNYELLOWING', 'SWAP_SOLE'],
      level: 'SPECIALIST',
      baseWageRateRp: DEFAULT_TECHNICIAN_LEVEL_RATES_RP.SPECIALIST,
      active: true,
      maxActiveTasks: 4,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createDefaultWorkshopMembers(now = Date.now()): WorkshopMember[] {
  return [
    {
      id: 'acc_owner',
      uid: 'acc_owner',
      email: WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL,
      displayName: 'Owner ReShoes',
      role: 'OWNER',
      slotCode: 'OWNER',
      linkedTechnicianId: null,
      hasPin: false,
      pinUpdatedAt: null,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'acc_admin',
      uid: 'acc_admin',
      email: 'admin@reshoes.id',
      displayName: 'Admin Workshop & QC',
      role: 'ADMIN',
      slotCode: 'ADMIN',
      linkedTechnicianId: null,
      hasPin: false,
      pinUpdatedAt: null,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'acc_tek_01',
      uid: 'acc_tek_01',
      email: 'andi@reshoes.id',
      displayName: 'Andi',
      role: 'TECHNICIAN',
      slotCode: 'TEK-01',
      linkedTechnicianId: 'tech_01',
      hasPin: false,
      pinUpdatedAt: null,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'acc_tek_02',
      uid: 'acc_tek_02',
      email: 'budi@reshoes.id',
      displayName: 'Budi',
      role: 'TECHNICIAN',
      slotCode: 'TEK-02',
      linkedTechnicianId: 'tech_02',
      hasPin: false,
      pinUpdatedAt: null,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'acc_tek_03',
      uid: 'acc_tek_03',
      email: 'citra@reshoes.id',
      displayName: 'Citra',
      role: 'TECHNICIAN',
      slotCode: 'TEK-03',
      linkedTechnicianId: 'tech_03',
      hasPin: false,
      pinUpdatedAt: null,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'acc_tek_04',
      uid: 'acc_tek_04',
      email: 'dimas@reshoes.id',
      displayName: 'Dimas',
      role: 'TECHNICIAN',
      slotCode: 'TEK-04',
      linkedTechnicianId: 'tech_04',
      hasPin: false,
      pinUpdatedAt: null,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

/**
 * Canonical set of factory-seeded placeholder staff emails (current & legacy).
 * Used everywhere (server SQLite, local SSOT mirror, IndexedDB Vault, Firestore sync)
 * to distinguish untouched factory placeholders from real user emails configured by Owner.
 */
export const DEFAULT_PLACEHOLDER_STAFF_EMAILS: ReadonlySet<string> = new Set([
  'admin@reshoes.id',
  'andi@reshoes.id',
  'budi@reshoes.id',
  'citra@reshoes.id',
  'dimas@reshoes.id',
  // Legacy factory placeholder seeds
  'admin.reshoes@gmail.com',
  'qc.reshoes@gmail.com',
  'agus.reshoes@gmail.com',
  'budi.reshoes@gmail.com',
  'citra.reshoes@gmail.com',
]);

export const DEFAULT_BOOTSTRAP_MEMBER_EMAILS: ReadonlySet<string> = new Set([
  WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL.toLowerCase(),
  ...DEFAULT_PLACEHOLDER_STAFF_EMAILS,
]);

export function isPlaceholderStaffEmail(email: string | null | undefined): boolean {
  const clean = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return clean.length > 0 && DEFAULT_PLACEHOLDER_STAFF_EMAILS.has(clean);
}

export function isDefaultBootstrapEmail(email: string | null | undefined): boolean {
  const clean = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return clean.length > 0 && DEFAULT_BOOTSTRAP_MEMBER_EMAILS.has(clean);
}

export function hasCustomizedMemberDirectory(
  members: Array<Partial<WorkshopMember>> | null | undefined
): boolean {
  if (!Array.isArray(members) || members.length === 0) return false;
  return members.some((m) => {
    if (!m || typeof m !== 'object') return false;
    const em = typeof m.email === 'string' ? m.email.trim().toLowerCase() : '';
    return Boolean(
      (em && !isDefaultBootstrapEmail(em)) ||
        m.hasPin ||
        (typeof m.firebaseUid === 'string' && m.firebaseUid.trim().length > 0)
    );
  });
}

export function countCustomizedMemberEmails(
  members: Array<Partial<WorkshopMember>> | null | undefined
): number {
  if (!Array.isArray(members) || members.length === 0) return 0;
  let count = 0;
  for (const m of members) {
    if (!m || typeof m !== 'object') continue;
    const em = typeof m.email === 'string' ? m.email.trim().toLowerCase() : '';
    if (em && !isDefaultBootstrapEmail(em)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Merges incoming member list against existing members so factory placeholder emails
 * (@reshoes.id / legacy seeds) NEVER downgrade or reset real custom user emails.
 */
export function mergePreservingCustomMemberEmails(
  incoming: WorkshopMember[],
  existing: WorkshopMember[]
): WorkshopMember[] {
  if (!Array.isArray(existing) || existing.length === 0) {
    return Array.isArray(incoming) ? [...incoming] : [];
  }
  if (!Array.isArray(incoming) || incoming.length === 0) {
    return [...existing];
  }

  const existingById = new Map<string, WorkshopMember>();
  for (const m of existing) {
    if (m?.id) existingById.set(m.id, m);
  }

  const incomingHasCustom = hasCustomizedMemberDirectory(incoming);
  const existingHasCustom = hasCustomizedMemberDirectory(existing);

  const merged: WorkshopMember[] = incoming.map((inc) => {
    const prev = existingById.get(inc.id);
    if (!prev) return inc;

    const prevEmail = (prev.email ?? '').trim().toLowerCase();
    const incEmail = (inc.email ?? '').trim().toLowerCase();
    const prevIsReal = prevEmail.length > 0 && !isPlaceholderStaffEmail(prevEmail);
    const incIsPlaceholder = isPlaceholderStaffEmail(incEmail);

    // Never allow a factory placeholder email to overwrite a real customized user email
    if (prevIsReal && incIsPlaceholder) {
      return {
        ...inc,
        email: prev.email,
        displayName: prev.displayName || inc.displayName,
        firebaseUid: prev.firebaseUid ?? inc.firebaseUid ?? null,
        hasPin: prev.hasPin || inc.hasPin,
        pinUpdatedAt: prev.pinUpdatedAt ?? inc.pinUpdatedAt ?? null,
        updatedAt: Math.max(prev.updatedAt ?? 0, inc.updatedAt ?? 0),
      };
    }

    // Preserve linked firebaseUid if incoming record omitted it for the same email
    if (prevEmail === incEmail && prev.firebaseUid && !inc.firebaseUid) {
      return {
        ...inc,
        firebaseUid: prev.firebaseUid,
      };
    }
    return inc;
  });

  // If incoming is purely factory defaults while existing already has extra custom-email users, preserve them
  if (!incomingHasCustom && existingHasCustom) {
    const mergedIds = new Set(merged.map((m) => m.id));
    const mergedEmails = new Set(merged.map((m) => (m.email ?? '').trim().toLowerCase()));
    for (const prev of existing) {
      const prevEmail = (prev.email ?? '').trim().toLowerCase();
      if (
        prev.id &&
        !mergedIds.has(prev.id) &&
        prevEmail &&
        !isPlaceholderStaffEmail(prevEmail) &&
        !mergedEmails.has(prevEmail)
      ) {
        merged.push(prev);
        mergedIds.add(prev.id);
        mergedEmails.add(prevEmail);
      }
    }
  }

  return merged;
}

export function createDefaultOwnerTarget(now = Date.now()): OwnerFinancialTarget {
  return {
    id: 'target_default',
    periodLabel: 'DEFAULT',
    targetMonthlyRevenueRp: 25_000_000,
    targetContributionMarginPct: 55,
    targetOperatingProfitMarginPct: 30,
    maxOpexRatioPct: 25,
    updatedById: 'system_seed',
    updatedAt: now,
  };
}

export function createDefaultBackupSettings(now = Date.now()): BackupSettings {
  return {
    includeAllPhotos: true,
    photoResolutionMode: 'ALL_VARIANTS',
    includeOrderAndWorkPhotos: true,
    includeFinanceReceipts: true,
    includeKasDapurAttachments: true,
    includeHrisAttendancePhotos: true,
    includePhotosInCheckpoint: true,
    includePhotosInDrive: true,
    includePhotosInSupabase: true,
    retentionCheckpointCount: 5,
    autoBackupIntervalMinutes: 5,
    updatedAt: now,
  };
}

export function createDefaultSystemSettings(now = Date.now()): SystemSettings {
  return {
    id: 'settings_default',
    shopName: 'ReShoes Banjarbaru',
    maxActiveTasksPerTech: 3,
    orderSequence: 0,
    queueSequenceCounter: 0,
    biMonthlyCycleMonths: 2,
    lastArchivePeriod: null,
    nextArchiveSchedule: 'Akhir Periode 2 Bulanan',
    imageStorageProvider: 'GOOGLE_DRIVE',
    driveWebAppUrl: '',
    driveRootFolderId: '',
    googleSheetId: '',
    wagePolicyMethod: 'TECHNICIAN_BASED',
    levelRatesRp: { ...DEFAULT_TECHNICIAN_LEVEL_RATES_RP },
    hybridStageSharePct: 50,
    defaultPriceWagePct: 40,
    deadlineWarningHours: 120,
    deadlineNearHours: 72,
    deadlineCriticalHours: 24,
    slaIncludeHoldTime: false,
    autoBackupSupabase: true,
    autoSyncFirestore: true,
    backupSettings: createDefaultBackupSettings(now),
    updatedAt: now,
  };
}
