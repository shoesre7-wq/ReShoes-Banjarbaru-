import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Layers,
  LayoutGrid,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  Package,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  ShoppingBag,
  Table as TableIcon,
  Trash2,
  UserSquare2,
} from 'lucide-react';
import {
  EmptyStateCard,
  FilterChipRow,
  FullScreenPhotoModal,
  LightboxGalleryItem,
  LiveDeadlineBadge,
  ModalDialog,
  NumericInput,
  PaginationBar,
  PrintableDocumentModal,
  ReShoesCard,
  SectionHeader,
  ShoeQrCodeModal,
  StatusBadge,
  TransitionFlagDot,
  getStatusToneAndLabel,
} from '../components/SharedComponents';
import { SmartMediaImage } from '../components/SmartMediaImage';
import { defaultCatalogForServiceCode } from '../data/masterData';
import { printDirectToThermal } from '../services/thermalPrinter';
import { useReShoes } from '../store/ReShoesContext';
import {
  ASSIGNMENT_STATUS_LABELS,
  AssignmentStatus,
  FINANCIAL_CATEGORY_LABELS,
  InventoryItem,
  MasterServiceItem,
  NewShoeInput,
  ORDER_ENTITY_TYPE_LABELS,
  ORDER_PAYMENT_STATUS_LABELS,
  ORDER_PHOTO_DOC_TYPE_LABELS,
  ORDER_SOURCE_LABELS,
  Order,
  OrderEntityType,
  OrderPhoto,
  OrderPhotoDocType,
  OrderSource,
  OrderUpdateInput,
  PAIR_INVENTORY_USAGE_LABELS,
  PAYMENT_TX_TYPE_LABELS,
  PairInventoryUsageStatus,
  Partner,
  SERVICE_CODE_LABELS,
  ServiceCode,
  ServiceTemplate,
  Shoe,
  ShoeServiceLine,
  ShoeStageEditItem,
  ShoeUpdateInput,
  getServiceCategoryLabel,
} from '../types/models';
import {
  OrdersQuickFilterPreset,
  buildOrderTrackingUrl,
  buildPickupReadyWhatsAppMessage,
  buildPlainTextReceipt,
  buildReceiptWhatsAppMessage,
  buildWaMeUrl,
  compressImageFileToDataUrl,
  consumePendingOrdersFilter,
  currentPeriodMonth,
  formatDate,
  formatDateInput,
  formatDateTime,
  formatLiveCountdown,
  formatRupiah,
  generateId,
  getDeadlineCardTheme,
  getTemplateCategoryDisplay,
  normalizePhoneNumber,
  resolveInventoryItemIdForShoe,
  resolveTemplateForService,
} from '../utils/formatters';
import { exportMonthlyShoeProductionPdf } from '../utils/reportExport';

interface DraftPhoto {
  id: string;
  file?: File;
  dataUrl: string;
  sizeBytes: number;
  docType: OrderPhotoDocType;
  caption: string;
  targetShoeIndex: number;
}

const DAY_MS = 86_400_000;

function computeDeadlineMillisFromDays(days: number, baseMillis = Date.now()): number {
  const safeDays = Math.max(1, Math.round(days || 1));
  const target = new Date(baseMillis + safeDays * DAY_MS);
  target.setHours(20, 0, 0, 0);
  return target.getTime();
}

function parseDeadlineDateInput(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return computeDeadlineMillisFromDays(2);
  return new Date(y, m - 1, d, 20, 0, 0, 0).getTime();
}

function diffDaysFromNow(targetMillis: number, nowMillis = Date.now()): number {
  const nowD = new Date(nowMillis);
  const startToday = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate()).getTime();
  const targetD = new Date(targetMillis);
  const startTarget = new Date(targetD.getFullYear(), targetD.getMonth(), targetD.getDate()).getTime();
  return Math.max(1, Math.round((startTarget - startToday) / DAY_MS));
}

const QUICK_DEADLINE_PRESETS = [1, 2, 3, 5, 7] as const;
const POS_PAYMENT_METHODS = [
  { value: 'QRIS', label: 'QRIS' },
  { value: 'Tunai', label: 'Tunai' },
  { value: 'Transfer Bank', label: 'Transfer' },
  { value: 'Debit / EDC', label: 'EDC' },
] as const;

function resolveCatalogPriceForPartner(
  item: MasterServiceItem,
  entityType: OrderEntityType,
  partner?: Partner | null
): number {
  if (entityType !== 'PARTNER' || !partner) return item.defaultPosPriceRp;
  const exactRule = partner.pricingRules.find(
    (r) => r.catalogCode && r.catalogCode === item.catalogCode
  );
  return exactRule ? exactRule.partnerPriceRp : item.defaultPosPriceRp;
}

function makeServiceLineFromCatalog(
  item: MasterServiceItem,
  entityType: OrderEntityType,
  partner?: Partner | null,
  templates?: ServiceTemplate[]
): ShoeServiceLine {
  const matchedTpl = templates?.length
    ? resolveTemplateForService({
        templates,
        templateId: item.templateId,
        serviceCode: item.workshopServiceCode,
        serviceCatalogCode: item.catalogCode,
      })
    : undefined;
  return {
    id: generateId('svc'),
    serviceCatalogCode: item.catalogCode,
    catalogDisplayName: item.displayName,
    serviceCode: item.workshopServiceCode,
    templateId: item.templateId ?? matchedTpl?.id ?? null,
    financialCategory: item.financialCategory,
    posPriceRp: resolveCatalogPriceForPartner(item, entityType, partner),
    directMaterialCostRp: item.defaultDirectMaterialCostRp,
    linkedInventoryItemId: item.linkedInventoryItemId ?? null,
    inventoryUsageQty: item.inventoryUsageQty || (item.linkedInventoryItemId ? 1 : 0),
  };
}

function syncShoeWithServices(shoe: NewShoeInput, services: ShoeServiceLine[]): NewShoeInput {
  const safeServices = services.length > 0 ? services : [];
  const primary = safeServices[0];
  if (!primary) return { ...shoe, services: [] };
  const totalPos = safeServices.reduce((sum, s) => sum + Math.max(0, s.posPriceRp), 0);
  const totalHpp = safeServices.reduce((sum, s) => sum + Math.max(0, s.directMaterialCostRp), 0);
  return {
    ...shoe,
    serviceCatalogCode: primary.serviceCatalogCode,
    catalogDisplayName: safeServices.map((s) => s.catalogDisplayName).join(' + '),
    serviceCode: primary.serviceCode,
    templateId: primary.templateId ?? null,
    financialCategory: primary.financialCategory,
    posPriceRp: totalPos,
    directMaterialCostRp: totalHpp,
    linkedInventoryItemId: primary.linkedInventoryItemId ?? null,
    inventoryUsageQty: primary.inventoryUsageQty,
    services: safeServices,
  };
}

export const OrdersScreen: React.FC = () => {
  const {
    state,
    activeMember,
    isManager,
    createOrderWithShoes,
    recordOrderPosPayment,
    reverseOrderPayment,
    updateShoeFinancials,
    updateShoeDeadline,
    updateOrderDetails,
    updateShoeStages,
    addPairInventoryUsage,
    updatePairInventoryUsageStatus,
    addPhotosToOrder,
    stageAndUploadOrderPhotos,
    deletePhoto,
    deleteOrder,
    recordWhatsAppLog,
    showToast,
  } = useReShoes();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrdersQuickFilterPreset>(
    () => consumePendingOrdersFilter() ?? 'ALL'
  );
  const [entityFilter, setEntityFilter] = useState<'ALL' | OrderEntityType>('ALL');
  const [orderViewMode, setOrderViewMode] = useState<'table' | 'cards'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table'
  );
  const [exportMonthKey, setExportMonthKey] = useState(() => currentPeriodMonth());
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Anti-Double-Input & Form Validation State
  const [orderIdempotencyKey, setOrderIdempotencyKey] = useState(() => generateId('ord_idem'));
  const createSubmitLockRef = useRef(false);
  const [submitStage, setSubmitStage] = useState<'IDLE' | 'PROCESSING' | 'SUCCESS' | 'ERROR'>('IDLE');
  const [submitErrorMsg, setSubmitErrorMsg] = useState<string | null>(null);
  const [duplicateWarningMsg, setDuplicateWarningMsg] = useState<string | null>(null);
  const [savedOrderSummary, setSavedOrderSummary] = useState<{ order: Order; shoes: Shoe[] } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    customerName?: string;
    selectedPartnerId?: string;
    amountPaidRp?: string;
    shoeBrands?: Record<number, string>;
  }>({});
  const [draftPhotoDocType, setDraftPhotoDocType] = useState<OrderPhotoDocType>('INITIAL_CONDITION');
  const [uploadingDraftShoeIdx, setUploadingDraftShoeIdx] = useState<number | null>(null);
  const [orderPhotoDocType, setOrderPhotoDocType] = useState<OrderPhotoDocType>('INITIAL_CONDITION');
  const [detailPhotoShoeId, setDetailPhotoShoeId] = useState<string>('');
  const [uploadingOrderPhotoId, setUploadingOrderPhotoId] = useState<string | null>(null);

  // Create order form state
  const [entityType, setEntityType] = useState<OrderEntityType>('CUSTOMER');
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const [partnerOrderNumber, setPartnerOrderNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [deadlineDays, setDeadlineDays] = useState(2);
  const [draftBaseTimestamp] = useState(() => Date.now());
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [expressFeeRp, setExpressFeeRp] = useState(0);
  const [deliveryFeeRp, setDeliveryFeeRp] = useState(0);
  const [discountRp, setDiscountRp] = useState(0);
  const [showExtraFees, setShowExtraFees] = useState(false);
  const [amountPaidRp, setAmountPaidRp] = useState(0);
  const [partnerPricePending, setPartnerPricePending] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('QRIS');
  const [orderSource, setOrderSource] = useState<OrderSource>('POS_COUNTER');
  const [draftShoes, setDraftShoes] = useState<NewShoeInput[]>(() => {
    const def = defaultCatalogForServiceCode('DEEP_CLEAN');
    const line = makeServiceLineFromCatalog(def, 'CUSTOMER', null);
    return [
      {
        brand: '',
        model: '',
        color: '',
        material: '',
        serviceCode: def.workshopServiceCode,
        initialConditionNotes: '',
        serviceCatalogCode: def.catalogCode,
        catalogDisplayName: def.displayName,
        financialCategory: def.financialCategory,
        posPriceRp: def.defaultPosPriceRp,
        directMaterialCostRp: def.defaultDirectMaterialCostRp,
        linkedInventoryItemId: def.linkedInventoryItemId ?? null,
        inventoryUsageQty: def.inventoryUsageQty,
        deadlineDays: 2,
        deadlineMillis: computeDeadlineMillisFromDays(2),
        services: [line],
      },
    ];
  });
  const [draftPhotos, setDraftPhotos] = useState<DraftPhoto[]>([]);

  // Detail & Action Modals
  const [paymentModalOrder, setPaymentModalOrder] = useState<Order | null>(null);
  const [paymentAmountVal, setPaymentAmountVal] = useState(0);
  const [paymentMethodInput, setPaymentMethodInput] = useState('QRIS');
  const [paymentNotesInput, setPaymentNotesInput] = useState('');
  const [reverseTxId, setReverseTxId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseMode, setReverseMode] = useState<'REVERSAL' | 'REFUND'>('REVERSAL');

  const [editShoeTarget, setEditShoeTarget] = useState<Shoe | null>(null);
  const [editShoePrice, setEditShoePrice] = useState(0);
  const [editShoeCost, setEditShoeCost] = useState(0);

  const [deadlineTargetShoe, setDeadlineTargetShoe] = useState<Shoe | null>(null);
  const [deadlineDateVal, setDeadlineDateVal] = useState('');
  const [deadlineDaysVal, setDeadlineDaysVal] = useState(2);
  const [deadlineReason, setDeadlineReason] = useState('');

  const [usageTargetShoe, setUsageTargetShoe] = useState<Shoe | null>(null);
  const [usageItemId, setUsageItemId] = useState('');
  const [usageQty, setUsageQty] = useState(1);
  const [usageStatus, setUsageStatus] = useState<PairInventoryUsageStatus>('CONSUMED');
  const [usageNotes, setUsageNotes] = useState('');

  const [qrShoe, setQrShoe] = useState<Shoe | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [receiptShoesOverride, setReceiptShoesOverride] = useState<Shoe[] | null>(null);
  const [waDraftBody, setWaDraftBody] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);
  const [lightbox, setLightbox] = useState<{
    url: string;
    photoId?: string | null;
    recordId?: string | null;
    entityKind?: 'ORDER_PHOTO' | 'WORK_PHOTO' | null;
    uploadedById?: string | null;
    thumbnailUrl?: string | null;
    mediumUrl?: string | null;
    originalUrl?: string | null;
    caption?: string;
    gallery?: LightboxGalleryItem[];
    galleryIndex?: number;
  } | null>(null);
  const [confirmDeletePhoto, setConfirmDeletePhoto] = useState<{
    entityKind: 'ORDER_PHOTO' | 'WORK_PHOTO';
    recordId: string;
    photoId?: string | null;
    label: string;
  } | null>(null);
  const [deletingPhoto, setDeletingPhoto] = useState(false);

  const canDeletePhoto = (uploadedById?: string | null) =>
    isManager || !uploadedById || (Boolean(activeMember?.id) && uploadedById === activeMember?.id);

  const handleConfirmDeletePhoto = async () => {
    if (!confirmDeletePhoto || deletingPhoto) return;
    setDeletingPhoto(true);
    try {
      const res = await deletePhoto({
        entityKind: confirmDeletePhoto.entityKind,
        recordId: confirmDeletePhoto.recordId,
        photoId: confirmDeletePhoto.photoId ?? undefined,
      });
      if (res.ok) {
        setConfirmDeletePhoto(null);
      }
    } finally {
      setDeletingPhoto(false);
    }
  };

  // Edit Order Modal state
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [editOrderEntityType, setEditOrderEntityType] = useState<OrderEntityType>('CUSTOMER');
  const [editOrderCustomerId, setEditOrderCustomerId] = useState<string>('');
  const [editOrderPartnerId, setEditOrderPartnerId] = useState<string>('');
  const [editOrderCustomerName, setEditOrderCustomerName] = useState('');
  const [editOrderCustomerPhone, setEditOrderCustomerPhone] = useState('');
  const [editOrderPartnerOrderNumber, setEditOrderPartnerOrderNumber] = useState('');
  const [editOrderSource, setEditOrderSource] = useState<OrderSource>('POS_COUNTER');
  const [editOrderDeadlineDate, setEditOrderDeadlineDate] = useState('');
  const [editOrderDeadlineDays, setEditOrderDeadlineDays] = useState(2);
  const [editOrderExpressFeeRp, setEditOrderExpressFeeRp] = useState(0);
  const [editOrderDeliveryFeeRp, setEditOrderDeliveryFeeRp] = useState(0);
  const [editOrderDiscountRp, setEditOrderDiscountRp] = useState(0);
  const [editOrderPricePending, setEditOrderPricePending] = useState(false);
  const [editOrderNotes, setEditOrderNotes] = useState('');
  const [editOrderShoes, setEditOrderShoes] = useState<
    Array<
      ShoeUpdateInput & {
        shoeCode: string;
        serviceName: string;
        serviceLines: ShoeServiceLine[];
        initialServiceSig: string;
        regenerateStages: boolean;
      }
    >
  >([]);
  const [editNewShoes, setEditNewShoes] = useState<NewShoeInput[]>([]);
  const [savingOrderEdit, setSavingOrderEdit] = useState(false);

  // Edit Shoe Stages Modal state
  const [stageModalShoe, setStageModalShoe] = useState<Shoe | null>(null);
  const [stageDrafts, setStageDrafts] = useState<
    Array<
      ShoeStageEditItem & {
        keyId: string;
        status: AssignmentStatus;
        lockedApproved: boolean;
        wageMode: 'FIXED_AMOUNT' | 'PERCENT_OF_PRICE';
        wagePercent: number;
        basePriceRp: number;
        editingWage: boolean;
        wageDirty: boolean;
      }
    >
  >([]);
  const [savingShoeStages, setSavingShoeStages] = useState(false);
  const [orderPage, setOrderPage] = useState(1);
  const [orderPageSize, setOrderPageSize] = useState(6);

  const hasAnyModalOpen = Boolean(
    createOpen ||
      editingOrder ||
      detailOrder ||
      stageModalShoe ||
      paymentModalOrder ||
      receiptOrder ||
      usageTargetShoe ||
      deadlineTargetShoe ||
      editShoeTarget ||
      deleteTarget ||
      lightbox ||
      qrShoe
  );

  useEffect(() => {
    if (hasAnyModalOpen) return;
    const t = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [hasAnyModalOpen]);

  const selectedPartner = useMemo(
    () => state.partners.find((p) => p.id === selectedPartnerId) ?? null,
    [state.partners, selectedPartnerId]
  );

  const deferredSearch = useDeferredValue(search);

  const visibleOrders = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return state.orders.filter((o) => {
      if (o.archived) return false;
      if (statusFilter === 'READY_PICKUP' && o.status !== 'COMPLETED') return false;
      if (statusFilter === 'UNPAID' && (o.pricePending || o.totalBillRp - o.amountPaidRp <= 0)) return false;
      if (statusFilter === 'PRICE_PENDING' && !o.pricePending) return false;
      if ((statusFilter === 'OPEN' || statusFilter === 'IN_PROGRESS') && o.status !== statusFilter) return false;
      if (entityFilter !== 'ALL' && (o.entityType ?? 'CUSTOMER') !== entityFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.partnerName ?? '').toLowerCase().includes(q) ||
        (o.partnerOrderNumber ?? '').toLowerCase().includes(q) ||
        (o.customerPhone ?? '').toLowerCase().includes(q)
      );
    });
  }, [state.orders, deferredSearch, statusFilter, entityFilter]);

  const safeOrderTotalPages = Math.max(1, Math.ceil(visibleOrders.length / orderPageSize));
  const safeOrderPage = Math.min(Math.max(1, orderPage), safeOrderTotalPages);
  const displayedOrders = useMemo(() => {
    const start = (safeOrderPage - 1) * orderPageSize;
    return visibleOrders.slice(start, start + orderPageSize);
  }, [visibleOrders, safeOrderPage, orderPageSize]);

  const orderQuickCounts = useMemo(() => {
    let total = 0;
    let readyPickup = 0;
    let unpaid = 0;
    let pricePending = 0;
    let receivablesRp = 0;
    let readyUnpaid = 0;
    for (const o of state.orders) {
      if (o.archived) continue;
      total += 1;
      const isPending = Boolean(o.pricePending);
      const rem = isPending ? 0 : Math.max(0, o.totalBillRp - o.amountPaidRp);
      if (isPending) pricePending += 1;
      if (o.status === 'COMPLETED') {
        readyPickup += 1;
        if (rem > 0) readyUnpaid += 1;
      }
      if (rem > 0) {
        unpaid += 1;
        receivablesRp += rem;
      }
    }
    return { total, readyPickup, unpaid, pricePending, receivablesRp, readyUnpaid };
  }, [state.orders]);

  const shoesByOrderId = useMemo(() => {
    const map = new Map<string, Shoe[]>();
    for (const s of state.shoes) {
      const list = map.get(s.orderId);
      if (list) list.push(s);
      else map.set(s.orderId, [s]);
    }
    return map;
  }, [state.shoes]);

  const photosByOrderId = useMemo(() => {
    const map = new Map<string, OrderPhoto[]>();
    for (const p of state.orderPhotos) {
      const list = map.get(p.orderId);
      if (list) list.push(p);
      else map.set(p.orderId, [p]);
    }
    return map;
  }, [state.orderPhotos]);

  const activeUsageCountByShoeId = useMemo(() => {
    const map = new Map<string, number>();
    for (const u of state.pairInventoryUsage) {
      if (u.status === 'RETURNED' || u.status === 'REVERSED') continue;
      map.set(u.shoeId, (map.get(u.shoeId) ?? 0) + 1);
    }
    return map;
  }, [state.pairInventoryUsage]);

  const inventoryById = useMemo(() => {
    const map = new Map<string, InventoryItem>();
    for (const inv of state.inventoryItems) map.set(inv.id, inv);
    return map;
  }, [state.inventoryItems]);

  const activeCatalogItems = useMemo(
    () => state.catalogItems.filter((c) => c.active),
    [state.catalogItems]
  );

  const activePartners = useMemo(
    () => state.partners.filter((p) => p.status === 'ACTIVE'),
    [state.partners]
  );

  const subtotalDraft = draftShoes.reduce((a, s) => a + Math.max(0, s.posPriceRp), 0);
  const totalBillDraft = Math.max(0, subtotalDraft + expressFeeRp + deliveryFeeRp - discountRp);

  const applyPartnerPricingToDraftShoes = (nextEntity: OrderEntityType, partner: Partner | null) => {
    setDraftShoes((prev) =>
      prev.map((s) => {
        const lines = s.services && s.services.length > 0 ? s.services : [
          {
            id: generateId('svc'),
            serviceCatalogCode: s.serviceCatalogCode,
            catalogDisplayName: s.catalogDisplayName,
            serviceCode: s.serviceCode,
            financialCategory: s.financialCategory,
            posPriceRp: s.posPriceRp,
            directMaterialCostRp: s.directMaterialCostRp,
            linkedInventoryItemId: s.linkedInventoryItemId ?? null,
            inventoryUsageQty: s.inventoryUsageQty,
          },
        ];
        const updatedLines = lines.map((line) => {
          const cat = state.catalogItems.find((c) => c.catalogCode === line.serviceCatalogCode);
          if (!cat) return line;
          return {
            ...line,
            posPriceRp: resolveCatalogPriceForPartner(cat, nextEntity, partner),
          };
        });
        return syncShoeWithServices(s, updatedLines);
      })
    );
  };

  const resetCreateForm = () => {
    const def = defaultCatalogForServiceCode('DEEP_CLEAN');
    const line = makeServiceLineFromCatalog(def, 'CUSTOMER', null);
    setEntityType('CUSTOMER');
    setCustomerSearch('');
    setSelectedCustomerId('');
    setSelectedPartnerId('');
    setPartnerOrderNumber('');
    setCustomerName('');
    setCustomerPhone('');
    setOrderNotes('');
    setDeadlineDays(2);
    setExpressFeeRp(0);
    setDeliveryFeeRp(0);
    setDiscountRp(0);
    setShowExtraFees(false);
    setAmountPaidRp(0);
    setPartnerPricePending(false);
    setPaymentMethod('QRIS');
    setOrderSource('POS_COUNTER');
    setDraftShoes([
      {
        brand: '',
        model: '',
        color: '',
        material: '',
        serviceCode: def.workshopServiceCode,
        initialConditionNotes: '',
        serviceCatalogCode: def.catalogCode,
        catalogDisplayName: def.displayName,
        financialCategory: def.financialCategory,
        posPriceRp: def.defaultPosPriceRp,
        directMaterialCostRp: def.defaultDirectMaterialCostRp,
        linkedInventoryItemId: def.linkedInventoryItemId ?? null,
        inventoryUsageQty: def.inventoryUsageQty,
        deadlineDays: 2,
        deadlineMillis: computeDeadlineMillisFromDays(2),
        services: [line],
      },
    ]);
    setDraftPhotos([]);
    setOrderIdempotencyKey(generateId('ord_idem'));
    createSubmitLockRef.current = false;
    setSubmitStage('IDLE');
    setSubmitErrorMsg(null);
    setDuplicateWarningMsg(null);
    setSavedOrderSummary(null);
    setFieldErrors({});
  };

  const addDraftShoe = () => {
    const def = defaultCatalogForServiceCode('REGLUE');
    const line = makeServiceLineFromCatalog(def, entityType, selectedPartner);
    setDraftShoes((prev) => [
      ...prev,
      {
        brand: '',
        model: '',
        color: '',
        material: '',
        serviceCode: def.workshopServiceCode,
        initialConditionNotes: '',
        serviceCatalogCode: def.catalogCode,
        catalogDisplayName: def.displayName,
        financialCategory: def.financialCategory,
        posPriceRp: line.posPriceRp,
        directMaterialCostRp: line.directMaterialCostRp,
        linkedInventoryItemId: line.linkedInventoryItemId ?? null,
        inventoryUsageQty: line.inventoryUsageQty,
        deadlineDays,
        deadlineMillis: computeDeadlineMillisFromDays(deadlineDays),
        services: [line],
      },
    ]);
  };

  const getShoeServices = (shoe: NewShoeInput): ShoeServiceLine[] => {
    if (shoe.services && shoe.services.length > 0) return shoe.services;
    return [
      {
        id: 'primary',
        serviceCatalogCode: shoe.serviceCatalogCode,
        catalogDisplayName: shoe.catalogDisplayName,
        serviceCode: shoe.serviceCode,
        templateId: shoe.templateId ?? null,
        financialCategory: shoe.financialCategory,
        posPriceRp: shoe.posPriceRp,
        directMaterialCostRp: shoe.directMaterialCostRp,
        linkedInventoryItemId: shoe.linkedInventoryItemId ?? null,
        inventoryUsageQty: shoe.inventoryUsageQty,
      },
    ];
  };

  const addServiceToShoe = (shoeIdx: number) => {
    setDraftShoes((prev) =>
      prev.map((shoe, i) => {
        if (i !== shoeIdx) return shoe;
        const current = getShoeServices(shoe);
        const existingCodes = new Set(current.map((c) => c.serviceCatalogCode));
        const fallbackCatalog =
          state.catalogItems.find((c) => c.active && !existingCodes.has(c.catalogCode)) ??
          defaultCatalogForServiceCode('REGLUE');
        const newLine = makeServiceLineFromCatalog(fallbackCatalog, entityType, selectedPartner, state.templates);
        return syncShoeWithServices(shoe, [...current, newLine]);
      })
    );
  };

  const removeServiceFromShoe = (shoeIdx: number, lineIdx: number) => {
    setDraftShoes((prev) =>
      prev.map((shoe, i) => {
        if (i !== shoeIdx) return shoe;
        const current = getShoeServices(shoe);
        if (current.length <= 1) return shoe;
        return syncShoeWithServices(
          shoe,
          current.filter((_, idx) => idx !== lineIdx)
        );
      })
    );
  };

  const updateShoeServiceCatalog = (shoeIdx: number, lineIdx: number, catalogCode: string) => {
    const item = state.catalogItems.find((c) => c.catalogCode === catalogCode);
    if (!item) return;
    const newLine = makeServiceLineFromCatalog(item, entityType, selectedPartner, state.templates);
    setDraftShoes((prev) =>
      prev.map((shoe, i) => {
        if (i !== shoeIdx) return shoe;
        const current = getShoeServices(shoe);
        const updated = current.map((l, idx) => (idx === lineIdx ? { ...newLine, id: l.id ?? newLine.id } : l));
        return syncShoeWithServices(shoe, updated);
      })
    );
  };

  const updateShoeServiceField = (
    shoeIdx: number,
    lineIdx: number,
    patch: Partial<ShoeServiceLine>
  ) => {
    setDraftShoes((prev) =>
      prev.map((shoe, i) => {
        if (i !== shoeIdx) return shoe;
        const current = getShoeServices(shoe);
        const updated = current.map((l, idx) => (idx === lineIdx ? { ...l, ...patch } : l));
        return syncShoeWithServices(shoe, updated);
      })
    );
  };

  const handleDraftPhotoUpload = async (
    files: File[],
    shoeIndex: number,
    docType: OrderPhotoDocType = draftPhotoDocType
  ) => {
    if (files.length === 0) return;
    setUploadingDraftShoeIdx(shoeIndex);
    try {
      const additions: DraftPhoto[] = [];
      for (const file of files) {
        const { dataUrl, sizeBytes } = await compressImageFileToDataUrl(file);
        additions.push({
          id: `${Date.now()}_${Math.random()}`,
          file,
          dataUrl,
          sizeBytes,
          docType,
          caption: `${ORDER_PHOTO_DOC_TYPE_LABELS[docType]} Sepatu #${shoeIndex + 1}`,
          targetShoeIndex: shoeIndex,
        });
      }
      setDraftPhotos((prev) => [...prev, ...additions]);
      showToast(
        `${additions.length} ${ORDER_PHOTO_DOC_TYPE_LABELS[docType]} siap diunggah otomatis saat order disimpan.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca foto.', 'error');
    } finally {
      setUploadingDraftShoeIdx(null);
    }
  };

  const handleExistingOrderPhotoUpload = useCallback(
    async (orderId: string, files: File[], docType: OrderPhotoDocType, shoeId?: string | null) => {
      if (files.length === 0) return;
      setUploadingOrderPhotoId(orderId);
      try {
        const order = state.orders.find((o) => o.id === orderId);
        if (order) {
          await stageAndUploadOrderPhotos({
            orderId,
            transactionId: order.orderNumber || orderId,
            files: files.map((file) => ({
              file,
              docType,
              shoeId: shoeId ?? null,
              caption: ORDER_PHOTO_DOC_TYPE_LABELS[docType],
            })),
          });
        } else {
          const payload = [];
          for (const file of files) {
            const { dataUrl, sizeBytes } = await compressImageFileToDataUrl(file);
            payload.push({
              dataUrl,
              sizeBytes,
              docType,
              shoeId: shoeId ?? null,
              caption: ORDER_PHOTO_DOC_TYPE_LABELS[docType],
            });
          }
          await addPhotosToOrder(orderId, payload);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal mengunggah foto dokumentasi.', 'error');
      } finally {
        setUploadingOrderPhotoId(null);
      }
    },
    [addPhotosToOrder, showToast, stageAndUploadOrderPhotos, state.orders]
  );

  const copyOrderTrackingLink = useCallback(
    async (orderNumber: string) => {
      const url = buildOrderTrackingUrl(orderNumber);
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url);
        }
        showToast(`Link lacak ${orderNumber} disalin.`, 'success');
      } catch {
        showToast('Gagal menyalin link lacak.', 'error');
      }
    },
    [showToast]
  );

  const buildOrderStatusWhatsAppBody = useCallback((order: Order, shoes: Shoe[]) => {
    const trackingUrl = buildOrderTrackingUrl(order.orderNumber);
    const doneCount = shoes.filter((s) => s.status === 'COMPLETED').length;
    const summaryLines = shoes
      .slice(0, 5)
      .map((s) => {
        const badge = getStatusToneAndLabel(s.status);
        return `• ${s.brand}${s.model ? ` ${s.model}` : ''} (${s.serviceName}) — ${badge.label}`;
      })
      .join('\n');
    const extraCount = shoes.length > 5 ? `\n• +${shoes.length - 5} pasang lainnya` : '';
    return [
      `Halo Kak ${order.partnerName || order.customerName},`,
      `Update status pesanan *${order.orderNumber}* di ReShoes (${doneCount}/${order.totalShoes || shoes.length} selesai):`,
      summaryLines ? `${summaryLines}${extraCount}` : '',
      '',
      'Cek progres sepatu secara real-time:',
      trackingUrl,
      '',
      'Terima kasih!',
    ]
      .filter((line) => line !== undefined)
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }, []);

  const openReceiptModal = useCallback(
    (order: Order, overrideShoes?: Shoe[]) => {
      const orderShoes = overrideShoes ?? shoesByOrderId.get(order.id) ?? [];
      setReceiptShoesOverride(overrideShoes ?? null);
      const tpl = state.whatsappTemplates.find((t) => t.templateKey === 'RECEIPT_POS');
      const baseMsg = buildReceiptWhatsAppMessage(order, orderShoes, tpl);
      const trackingUrl = buildOrderTrackingUrl(order.orderNumber);
      const nextMsg = baseMsg.includes('?track=')
        ? baseMsg
        : `${baseMsg}\n\nCek progres sepatu secara real-time:\n${trackingUrl}`;
      setWaDraftBody(nextMsg);
      setReceiptOrder(order);
    },
    [shoesByOrderId, state.whatsappTemplates]
  );

  const handleExportOrderProductionPdf = useCallback(
    (order: Order) => {
      const orderMonth = currentPeriodMonth(order.createdAt);
      const res = exportMonthlyShoeProductionPdf({
        monthKey: orderMonth,
        orders: state.orders,
        shoes: state.shoes,
        assignments: state.assignments,
        qcInspections: state.qcInspections,
        earnings: state.earnings,
        orderFilter: { orderId: order.id, orderNumber: order.orderNumber },
        shopName: state.settings.shopName || 'ReShoes Banjarbaru',
        generatedBy: activeMember?.displayName || 'Admin / Owner',
      });
      showToast(
        `PDF Pengerjaan ${order.orderNumber} diunduh (${res.totalShoes} psg, ${res.totalStages} tahap • Total Upah ${formatRupiah(res.totalWageRp)}).`,
        'success'
      );
    },
    [
      activeMember?.displayName,
      showToast,
      state.assignments,
      state.earnings,
      state.orders,
      state.qcInspections,
      state.settings.shopName,
      state.shoes,
    ]
  );

  const validateCreateForm = (): boolean => {
    const nextErrors: {
      customerName?: string;
      selectedPartnerId?: string;
      amountPaidRp?: string;
      shoeBrands?: Record<number, string>;
    } = {};
    if (entityType === 'PARTNER' && !selectedPartnerId) {
      nextErrors.selectedPartnerId = 'Pilih Mitra B2B terlebih dahulu untuk order mitra.';
    }
    if (entityType === 'CUSTOMER' && !customerName.trim()) {
      nextErrors.customerName = 'Nama pelanggan retail wajib diisi.';
    }
    const brandErrs: Record<number, string> = {};
    draftShoes.forEach((s, idx) => {
      if (!s.brand.trim()) {
        brandErrs[idx] = `Merk sepatu #${idx + 1} wajib diisi.`;
      }
    });
    if (Object.keys(brandErrs).length > 0) {
      nextErrors.shoeBrands = brandErrs;
    }
    const isPricePendingPartner = entityType === 'PARTNER' && partnerPricePending;
    if (!isPricePendingPartner && (amountPaidRp < 0 || amountPaidRp > totalBillDraft)) {
      nextErrors.amountPaidRp = 'Nominal DP tidak boleh negatif atau melebihi total tagihan.';
    }
    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Prevent immediate duplicate submission for an already-locked or already-saved draft
    if (createSubmitLockRef.current || submitStage === 'PROCESSING') {
      setDuplicateWarningMsg(
        'Order dengan data yang sama sedang diproses atau sudah tersimpan. Silakan periksa daftar transaksi sebelum membuat order baru.'
      );
      return;
    }
    if (submitStage === 'SUCCESS' && savedOrderSummary) {
      setDuplicateWarningMsg(
        'Order dengan data yang sama sedang diproses atau sudah tersimpan. Silakan periksa daftar transaksi sebelum membuat order baru.'
      );
      return;
    }

    setSubmitErrorMsg(null);
    setDuplicateWarningMsg(null);

    // 1. Validate form before locking
    if (!validateCreateForm()) {
      showToast('Periksa kembali field wajib pada form order.', 'warning');
      return;
    }

    // 2. Immediate synchronous button lock before awaiting server response
    createSubmitLockRef.current = true;
    setSubmitStage('PROCESSING');

    const effectiveCustomerName =
      entityType === 'PARTNER'
        ? selectedPartner?.partnerName || customerName || 'Mitra B2B'
        : customerName.trim();
    const effectivePhone =
      entityType === 'PARTNER'
        ? selectedPartner?.phone || customerPhone
        : customerPhone;

    const safeDays = Math.max(1, Math.round(deadlineDays || 2));
    try {
      const res = await createOrderWithShoes({
        idempotencyKey: orderIdempotencyKey,
        customerName: effectiveCustomerName,
        customerPhone: effectivePhone,
        notes: orderNotes,
        deadlineDays: safeDays,
        deadlineHours: safeDays * 24,
        shoes: draftShoes.map((s) => ({
          ...s,
          services: getShoeServices(s),
        })),
        billing: {
          entityType,
          customerId: entityType === 'CUSTOMER' ? selectedCustomerId || null : null,
          partnerId: entityType === 'PARTNER' ? selectedPartnerId || null : null,
          partnerOrderNumber: entityType === 'PARTNER' ? partnerOrderNumber.trim() : '',
          expressFeeRp,
          deliveryFeeRp,
          discountRp,
          amountPaidRp: entityType === 'PARTNER' && partnerPricePending ? 0 : amountPaidRp,
          pricePending: entityType === 'PARTNER' && partnerPricePending,
          paymentMethod,
          orderSource: entityType === 'PARTNER' ? (orderSource === 'POS_COUNTER' ? 'B2B' : orderSource) : orderSource,
        },
        initialPhotos: draftPhotos
          .filter((p) => !p.file)
          .map((p, idx) => ({
            dataUrl: p.dataUrl,
            sizeBytes: p.sizeBytes,
            docType: p.docType,
            caption: p.caption,
            targetShoeIndex: p.targetShoeIndex,
            isPrimary: idx === 0,
          })),
      });

      if (!res.ok) {
        // Keep form inputs and SAME idempotencyKey intact for safe retry!
        setSubmitStage('ERROR');
        if (res.deduplicated) {
          setDuplicateWarningMsg(
            'Order dengan data yang sama sedang diproses atau sudah tersimpan. Silakan periksa daftar transaksi sebelum membuat order baru.'
          );
        }
        setSubmitErrorMsg(res.error || 'Gagal menyimpan order. Silakan coba lagi.');
        showToast(res.error || 'Gagal menyimpan order.', 'error');
        return;
      }

      if (res.deduplicated && !res.verifiedAfterTimeout) {
        setDuplicateWarningMsg(
          'Order dengan data yang sama sedang diproses atau sudah tersimpan. Silakan periksa daftar transaksi sebelum membuat order baru.'
        );
      }
      if (res.order) {
        setSavedOrderSummary({ order: res.order, shoes: res.shoes ?? [] });
        const asyncPhotoFiles = draftPhotos.filter((p) => Boolean(p.file));
        if (asyncPhotoFiles.length > 0) {
          void stageAndUploadOrderPhotos({
            orderId: res.order.id,
            transactionId: res.order.orderNumber || res.order.id,
            files: asyncPhotoFiles.map((p) => ({
              file: p.file!,
              docType: p.docType,
              caption: p.caption,
              shoeId:
                typeof p.targetShoeIndex === 'number'
                  ? res.shoes?.[p.targetShoeIndex]?.id ?? null
                  : null,
            })),
          });
        }
      }
      setSubmitStage('SUCCESS');
    } finally {
      createSubmitLockRef.current = false;
    }
  };

  const openEditOrderModal = useCallback(
    (order: Order) => {
      const orderShoes = shoesByOrderId.get(order.id) ?? [];
      setEditingOrder(order);
    setEditOrderEntityType(order.entityType ?? 'CUSTOMER');
    setEditOrderCustomerId(order.customerId ?? '');
    setEditOrderPartnerId(order.partnerId ?? '');
    setEditOrderCustomerName(order.partnerName || order.customerName);
    setEditOrderCustomerPhone(order.customerPhone ?? '');
    setEditOrderPartnerOrderNumber(order.partnerOrderNumber ?? '');
    setEditOrderSource(order.orderSource);
    setEditOrderDeadlineDate(formatDateInput(order.deadlineMillis));
    setEditOrderDeadlineDays(diffDaysFromNow(order.deadlineMillis));
    setEditOrderExpressFeeRp(order.expressFeeRp ?? 0);
    setEditOrderDeliveryFeeRp(order.deliveryFeeRp ?? 0);
    setEditOrderDiscountRp(order.discountRp ?? 0);
    setEditOrderPricePending(order.entityType === 'PARTNER' && Boolean(order.pricePending));
    setEditOrderNotes(order.notes ?? '');
    setEditOrderShoes(
      orderShoes.map((s) => {
        const lines: ShoeServiceLine[] =
          Array.isArray(s.serviceLines) && s.serviceLines.length > 0
            ? s.serviceLines.map((l) => ({ ...l }))
            : [
                {
                  serviceCatalogCode: s.serviceCatalogCode || defaultCatalogForServiceCode(s.serviceCode).catalogCode,
                  catalogDisplayName: s.serviceName || getServiceCategoryLabel(s.serviceCode, state.settings.workflowCategoryLabels),
                  serviceCode: s.serviceCode,
                  templateId: s.templateId ?? null,
                  financialCategory: s.financialCategory || 'DEEP_CLEANING',
                  posPriceRp: s.posPriceRp,
                  directMaterialCostRp: s.directMaterialCostRp,
                  inventoryUsageQty: 1,
                },
              ];
        const sig = lines.map((l) => `${l.serviceCatalogCode}:${l.serviceCode}:${l.templateId ?? ''}`).join('|');
        return {
          id: s.id,
          shoeCode: s.shoeCode,
          serviceCode: s.serviceCode,
          serviceName: s.serviceName,
          serviceCatalogCode: s.serviceCatalogCode,
          financialCategory: s.financialCategory,
          serviceLines: lines,
          initialServiceSig: sig,
          regenerateStages: true,
          brand: s.brand,
          model: s.model ?? '',
          color: s.color ?? '',
          material: s.material ?? '',
          initialConditionNotes: s.initialConditionNotes ?? '',
          posPriceRp: s.posPriceRp,
          directMaterialCostRp: s.directMaterialCostRp,
          deadlineMillis: s.deadlineMillis,
        };
      })
    );
    setEditNewShoes([]);
  }, [shoesByOrderId, state.settings.workflowCategoryLabels]);

  const addEditNewShoe = useCallback(() => {
    const partnerObj =
      editOrderEntityType === 'PARTNER'
        ? state.partners.find((p) => p.id === editOrderPartnerId) ?? null
        : null;
    const def = activeCatalogItems[0] ?? defaultCatalogForServiceCode('DEEP_CLEAN');
    const line = makeServiceLineFromCatalog(def, editOrderEntityType, partnerObj, state.templates);
    const targetDl = parseDeadlineDateInput(editOrderDeadlineDate);
    setEditNewShoes((prev) => [
      ...prev,
      {
        brand: '',
        model: '',
        color: '',
        material: '',
        serviceCode: def.workshopServiceCode,
        templateId: line.templateId ?? def.templateId ?? null,
        initialConditionNotes: '',
        serviceCatalogCode: def.catalogCode,
        catalogDisplayName: def.displayName,
        financialCategory: def.financialCategory,
        posPriceRp: line.posPriceRp,
        directMaterialCostRp: line.directMaterialCostRp,
        linkedInventoryItemId: line.linkedInventoryItemId ?? null,
        inventoryUsageQty: line.inventoryUsageQty,
        deadlineDays: editOrderDeadlineDays,
        deadlineMillis: targetDl,
        services: [line],
      },
    ]);
  }, [
    activeCatalogItems,
    editOrderDeadlineDate,
    editOrderDeadlineDays,
    editOrderEntityType,
    editOrderPartnerId,
    state.partners,
    state.templates,
  ]);

  const updateEditNewShoeServices = useCallback((newShoeIdx: number, nextLines: ShoeServiceLine[]) => {
    if (nextLines.length === 0) return;
    setEditNewShoes((prev) =>
      prev.map((shoe, idx) => (idx === newShoeIdx ? syncShoeWithServices(shoe, nextLines) : shoe))
    );
  }, []);

  const updateEditShoeServices = useCallback(
    (shoeIndex: number, nextLines: ShoeServiceLine[]) => {
      if (nextLines.length === 0) return;
      const primary = nextLines[0];
      const nextServiceName =
        nextLines.length === 1
          ? primary.catalogDisplayName
          : `${primary.catalogDisplayName} (+${nextLines.length - 1})`;
      const nextPosPrice = nextLines.reduce((sum, l) => sum + Math.max(0, Math.round(l.posPriceRp || 0)), 0);
      const nextDirectMat = nextLines.reduce((sum, l) => sum + Math.max(0, Math.round(l.directMaterialCostRp || 0)), 0);
      setEditOrderShoes((prev) =>
        prev.map((row, idx) =>
          idx !== shoeIndex
            ? row
            : {
                ...row,
                serviceLines: nextLines,
                serviceCode: primary.serviceCode,
                serviceName: nextServiceName,
                serviceCatalogCode: primary.serviceCatalogCode,
                financialCategory: primary.financialCategory,
                posPriceRp: nextPosPrice,
                directMaterialCostRp: nextDirectMat,
              }
        )
      );
    },
    []
  );

  const handleEditOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder || savingOrderEdit) return;
    if (!editOrderCustomerName.trim()) {
      showToast('Nama pelanggan atau mitra wajib diisi.', 'warning');
      return;
    }
    const invalidNewIdx = editNewShoes.findIndex((s) => !s.brand.trim());
    if (invalidNewIdx >= 0) {
      showToast(`Merk sepatu baru #${invalidNewIdx + 1} wajib diisi.`, 'warning');
      return;
    }
    const isEditPricePending = editOrderEntityType === 'PARTNER' && editOrderPricePending;
    const existingShoesTotal = isEditPricePending
      ? 0
      : editOrderShoes.reduce((sum, s) => sum + Math.max(0, s.posPriceRp), 0);
    const addedShoesTotal = isEditPricePending
      ? 0
      : editNewShoes.reduce((sum, s) => sum + Math.max(0, s.posPriceRp), 0);
    const estimatedTotalBill = isEditPricePending
      ? 0
      : Math.max(
          0,
          existingShoesTotal +
            addedShoesTotal +
            editOrderExpressFeeRp +
            editOrderDeliveryFeeRp -
            editOrderDiscountRp
        );
    if (!isEditPricePending && estimatedTotalBill < (editingOrder.amountPaidRp ?? 0)) {
      showToast(
        `Total tagihan baru (${formatRupiah(estimatedTotalBill)}) tidak boleh lebih kecil dari pembayaran tercatat (${formatRupiah(editingOrder.amountPaidRp ?? 0)}).`,
        'error'
      );
      return;
    }
    setSavingOrderEdit(true);
    try {
      const targetDeadlineMs = parseDeadlineDateInput(editOrderDeadlineDate);
      const payload: OrderUpdateInput = {
        entityType: editOrderEntityType,
        customerId: editOrderEntityType === 'CUSTOMER' ? editOrderCustomerId || null : null,
        partnerId: editOrderEntityType === 'PARTNER' ? editOrderPartnerId || null : null,
        customerName: editOrderCustomerName.trim(),
        customerPhone: editOrderCustomerPhone.trim() || null,
        partnerOrderNumber: editOrderEntityType === 'PARTNER' ? editOrderPartnerOrderNumber.trim() || null : null,
        notes: editOrderNotes.trim() || null,
        orderSource: editOrderSource,
        deadlineMillis: targetDeadlineMs,
        expressFeeRp: Math.max(0, editOrderExpressFeeRp),
        deliveryFeeRp: Math.max(0, editOrderDeliveryFeeRp),
        discountRp: Math.max(0, editOrderDiscountRp),
        pricePending: isEditPricePending,
        shoes: editOrderShoes.map((s) => {
          const currentSig = s.serviceLines.map((l) => `${l.serviceCatalogCode}:${l.serviceCode}`).join('|');
          const servicesChanged = currentSig !== s.initialServiceSig;
          return {
            id: s.id,
            brand: s.brand.trim() || 'Sepatu',
            model: s.model?.trim() || null,
            color: s.color?.trim() || null,
            material: s.material?.trim() || null,
            initialConditionNotes: s.initialConditionNotes?.trim() || null,
            serviceCode: s.serviceCode,
            serviceName: s.serviceName,
            serviceCatalogCode: s.serviceCatalogCode,
            financialCategory: s.financialCategory,
            serviceLines: s.serviceLines,
            regenerateStages: servicesChanged && s.regenerateStages,
            posPriceRp: Math.max(0, s.posPriceRp),
            directMaterialCostRp: Math.max(0, s.directMaterialCostRp),
            deadlineMillis: targetDeadlineMs,
          };
        }),
        ...(editNewShoes.length > 0
          ? {
              newShoes: editNewShoes.map((ns) => ({
                ...ns,
                brand: ns.brand.trim(),
                model: ns.model.trim(),
                color: ns.color.trim(),
                material: ns.material.trim(),
                initialConditionNotes: ns.initialConditionNotes.trim(),
                deadlineMillis: targetDeadlineMs,
                deadlineDays: editOrderDeadlineDays,
                services: getShoeServices(ns),
              })),
            }
          : {}),
      };
      const res = await updateOrderDetails(editingOrder.id, payload);
      if (res.ok) {
        setEditingOrder(null);
        setEditNewShoes([]);
      }
    } finally {
      setSavingOrderEdit(false);
    }
  };

  const openStageEditorModal = useCallback(
    (shoe: Shoe) => {
      const shoeAssignments = state.assignments
        .filter((a) => a.shoeId === shoe.id && !a.archived)
        .sort((a, b) => a.stageOrder - b.stageOrder);
      setStageModalShoe(shoe);
      setStageDrafts(
        shoeAssignments.map((a) => {
          const lineMatch = shoe.serviceLines?.find(
            (l) =>
              l.serviceCode === a.serviceCode &&
              (!a.templateId || !l.templateId || l.templateId === a.templateId)
          );
          const basePriceRp = Math.max(
            0,
            Math.round(a.serviceLinePriceRp ?? lineMatch?.posPriceRp ?? shoe.posPriceRp ?? 0)
          );
          const isPercent =
            a.wageSourceMode === 'PERCENT_OF_PRICE' ||
            (a.wagePercentSnapshot !== undefined && a.wagePercentSnapshot !== null && a.wagePercentSnapshot > 0);
          const wagePercent =
            a.wagePercentSnapshot !== undefined && a.wagePercentSnapshot !== null && Number.isFinite(a.wagePercentSnapshot)
              ? Math.round(a.wagePercentSnapshot * 100) / 100
              : basePriceRp > 0
                ? Math.round((a.wageSnapshotRp / basePriceRp) * 10000) / 100
                : 0;
          return {
            keyId: a.id,
            id: a.id,
            serviceCode: a.serviceCode,
            serviceName: a.serviceName,
            stageCode: a.stageCode,
            stageName: a.stageName,
            requiredSkill: a.requiredSkill,
            estimatedMinutes: a.estimatedMinutes,
            wageSnapshotRp: a.wageSnapshotRp,
            wageSourceMode: a.wageSourceMode,
            wagePercentSnapshot: a.wagePercentSnapshot ?? null,
            serviceLinePriceRp: basePriceRp,
            requireQc: a.requireQc,
            requirePhotoBefore: a.requirePhotoBefore,
            requirePhotoProcess: a.requirePhotoProcess,
            requirePhotoAfter: a.requirePhotoAfter,
            status: a.status,
            lockedApproved: a.status === 'APPROVED',
            wageMode: isPercent ? 'PERCENT_OF_PRICE' : 'FIXED_AMOUNT',
            wagePercent,
            basePriceRp,
            editingWage: false,
            wageDirty: false,
          };
        })
      );
    },
    [state.assignments]
  );

  const addDraftShoeStage = () => {
    if (!stageModalShoe) return;
    const nextIdx = stageDrafts.length + 1;
    const defaultBasePrice = Math.max(0, Math.round(stageModalShoe.posPriceRp ?? 0));
    const defaultWageRp = 20_000;
    const defaultPct =
      defaultBasePrice > 0 ? Math.round((defaultWageRp / defaultBasePrice) * 10000) / 100 : 0;
    setStageDrafts((prev) => [
      ...prev,
      {
        keyId: generateId('stg_draft'),
        serviceCode: stageModalShoe.serviceCode,
        serviceName: stageModalShoe.serviceName,
        stageCode: `EXTRA_${nextIdx}_${Date.now().toString().slice(-4)}`,
        stageName: `Tahap Tambahan ${nextIdx}`,
        requiredSkill: stageModalShoe.serviceCode,
        estimatedMinutes: 20,
        wageSnapshotRp: defaultWageRp,
        wageSourceMode: 'FIXED_AMOUNT',
        wagePercentSnapshot: null,
        serviceLinePriceRp: defaultBasePrice,
        requireQc: true,
        requirePhotoBefore: false,
        requirePhotoProcess: false,
        requirePhotoAfter: true,
        status: 'LOCKED',
        lockedApproved: false,
        wageMode: 'FIXED_AMOUNT',
        wagePercent: defaultPct,
        basePriceRp: defaultBasePrice,
        editingWage: false,
        wageDirty: true,
      },
    ]);
  };

  const moveEditableStage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= stageDrafts.length) return;
    if (stageDrafts[idx]?.lockedApproved || stageDrafts[target]?.lockedApproved) return;
    setStageDrafts((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const removeDraftStage = (idx: number) => {
    if (stageDrafts[idx]?.lockedApproved) return;
    if (stageDrafts.length <= 1) {
      showToast('Sepatu wajib memiliki minimal 1 tahapan kerja.', 'warning');
      return;
    }
    setStageDrafts((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveShoeStages = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stageModalShoe || savingShoeStages) return;
    if (stageDrafts.length === 0) {
      showToast('Minimal 1 tahapan wajib tersedia.', 'warning');
      return;
    }
    setSavingShoeStages(true);
    try {
      const payload: ShoeStageEditItem[] = stageDrafts.map((s) => {
        const shouldSendWageOverride = s.wageDirty || !s.id;
        const computedWageRp =
          s.wageMode === 'PERCENT_OF_PRICE'
            ? Math.max(0, Math.round((Math.max(0, s.basePriceRp) * Math.max(0, Math.min(100, s.wagePercent))) / 100))
            : Math.max(0, Math.round(s.wageSnapshotRp || 0));
        return {
          id: s.id,
          serviceCode: s.serviceCode,
          serviceName: s.serviceName,
          stageCode: s.stageCode,
          stageName: s.stageName.trim() || 'Tahap Pengerjaan',
          requiredSkill: s.requiredSkill,
          estimatedMinutes: Math.max(5, s.estimatedMinutes || 15),
          wageSnapshotRp: shouldSendWageOverride ? computedWageRp : Math.max(0, s.wageSnapshotRp || 0),
          ...(shouldSendWageOverride
            ? {
                wageSourceMode: s.wageMode,
                wagePercentSnapshot:
                  s.wageMode === 'PERCENT_OF_PRICE'
                    ? Math.max(0, Math.min(100, Math.round(s.wagePercent * 100) / 100))
                    : null,
                serviceLinePriceRp: Math.max(0, Math.round(s.basePriceRp || 0)),
              }
            : {}),
          requireQc: Boolean(s.requireQc),
          requirePhotoBefore: Boolean(s.requirePhotoBefore),
          requirePhotoProcess: Boolean(s.requirePhotoProcess),
          requirePhotoAfter: Boolean(s.requirePhotoAfter),
        };
      });
      const res = await updateShoeStages(stageModalShoe.id, payload);
      if (res.ok) {
        setStageModalShoe(null);
      }
    } finally {
      setSavingShoeStages(false);
    }
  };

  const activePaymentOrderLive = paymentModalOrder
    ? state.orders.find((o) => o.id === paymentModalOrder.id) ?? paymentModalOrder
    : null;
  const activePaymentTxs = activePaymentOrderLive
    ? state.paymentTransactions.filter((t) => t.orderId === activePaymentOrderLive.id)
    : [];
  const usageTargetRecords = usageTargetShoe
    ? state.pairInventoryUsage.filter((u) => u.shoeId === usageTargetShoe.id)
    : [];

  const ordersListNode = useMemo(() => {
    if (visibleOrders.length === 0) {
      return (
        <EmptyStateCard
          icon={<ShoppingBag className="h-6 w-6" />}
          title="Belum Ada Order Aktif"
          subtitle="Klik Order Baru POS untuk mencatat sepatu masuk Customer Retail maupun Mitra B2B."
          action={
            <button
              type="button"
              onClick={() => {
                if (submitStage === 'SUCCESS') resetCreateForm();
                setCreateOpen(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
            >
              <Plus className="h-4 w-4" />
              Buat Order Pertama
            </button>
          }
        />
      );
    }

    const paginationBar =
      visibleOrders.length > 0 ? (
        <PaginationBar
          currentPage={safeOrderPage}
          totalItems={visibleOrders.length}
          pageSize={orderPageSize}
          onPageChange={setOrderPage}
          onPageSizeChange={setOrderPageSize}
          pageSizeOptions={[6, 8, 15, 30]}
          itemLabel="order"
        />
      ) : null;

    if (orderViewMode === 'table') {
      return (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-3.5 py-2.5">Order & Tanggal</th>
                  <th className="px-3.5 py-2.5">Pelanggan / Mitra</th>
                  <th className="px-3.5 py-2.5">Sepatu & Layanan</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Tagihan & Bayar</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider-subtle)]">
                {displayedOrders.map((order) => {
                  const orderShoes = shoesByOrderId.get(order.id) ?? [];
                  const stBadge = getStatusToneAndLabel(order.status);
                  const payBadge = getStatusToneAndLabel(order.paymentStatus);
                  const remaining = Math.max(0, order.totalBillRp - order.amountPaidRp);
                  const isPartner = order.entityType === 'PARTNER';
                  return (
                    <tr key={order.id} className="hover:bg-[var(--surface-secondary)]/50">
                      <td className="px-3.5 py-2.5 align-top">
                        <div className="font-mono-num font-extrabold text-[var(--text-primary)]">{order.orderNumber}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{formatDate(order.createdAt)}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">Est: {formatDate(order.deadlineMillis)}</div>
                      </td>
                      <td className="px-3.5 py-2.5 align-top">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {isPartner ? order.partnerName || order.customerName : order.customerName}
                          </span>
                          <StatusBadge label={isPartner ? 'Mitra' : 'Retail'} tone={isPartner ? 'gold' : 'neutral'} />
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {isPartner && order.partnerOrderNumber
                            ? `PO: ${order.partnerOrderNumber}`
                            : order.customerPhone || '-'}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 align-top">
                        <div className="font-semibold">{order.totalShoes} pasang</div>
                        <div className="line-clamp-2 max-w-[220px] text-[11px] text-[var(--text-secondary)]">
                          {orderShoes.map((s) => `${s.brand} (${s.serviceName})`).join(', ') || '-'}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 align-top">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge
                            label={order.status === 'COMPLETED' ? 'Siap Diambil' : stBadge.label}
                            tone={stBadge.tone}
                          />
                          <StatusBadge
                            label={order.pricePending ? 'Harga TBD' : payBadge.label}
                            tone={order.pricePending ? 'gold' : payBadge.tone}
                          />
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right align-top">
                        {order.pricePending ? (
                          <>
                            <div className="text-xs font-extrabold text-[var(--brand-gold)]">Belum Ditentukan</div>
                            <div className="text-[10px] font-semibold text-[var(--text-muted)]">Khusus Mitra</div>
                          </>
                        ) : (
                          <>
                            <div className="font-mono-num font-extrabold">{formatRupiah(order.totalBillRp)}</div>
                            <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                              Masuk: {formatRupiah(order.amountPaidRp)}
                            </div>
                            {remaining > 0 && (
                              <div className="font-mono-num text-[10px] font-bold text-[var(--error)]">
                                Sisa: {formatRupiah(remaining)}
                              </div>
                            )}
                          </>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right align-top">
                        <div className="inline-flex flex-wrap justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailOrder(order)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-default)] px-2 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
                            title="Detail Pasang & Foto"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Detail
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const receiptText = buildPlainTextReceipt(
                                order,
                                orderShoes,
                                state.printerSettings,
                                activeMember?.displayName ?? 'Kasir'
                              );
                              const res = await printDirectToThermal(receiptText, state.printerSettings, {
                                title: `Nota ${order.orderNumber}`,
                                allowBrowserFallback: true,
                              });
                              showToast(res.message, res.ok ? 'success' : 'error');
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--text-inverted)] hover:bg-[var(--primary-hover)]"
                            title="Print Thermal"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openReceiptModal(order)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] hover:bg-[var(--surface-secondary)]"
                            title="Kwitansi & WA"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportOrderProductionPdf(order)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] hover:bg-[var(--surface-secondary)]"
                            title="PDF Pengerjaan & Upah Tahapan"
                          >
                            <FileText className="h-3.5 w-3.5 text-[var(--primary)]" />
                          </button>
                          {(() => {
                            const normPhone = normalizePhoneNumber(order.customerPhone);
                            if (!normPhone || (order.status !== 'COMPLETED' && remaining <= 0)) return null;
                            const pickupMsg = buildPickupReadyWhatsAppMessage(
                              order,
                              orderShoes,
                              state.settings.shopName || 'ReShoes Banjarbaru'
                            );
                            return (
                              <a
                                href={buildWaMeUrl(normPhone, pickupMsg)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() =>
                                  void recordWhatsAppLog({
                                    eventKey: `${order.id}_QUICK_PICKUP_${Date.now()}`,
                                    orderId: order.id,
                                    orderNumber: order.orderNumber,
                                    templateKey: 'RECEIPT_POS',
                                    recipientPhone: normPhone,
                                    messageBody: pickupMsg,
                                    status: 'OPENED_IN_WHATSAPP',
                                    isResend: true,
                                  })
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#167942] px-2 text-[11px] font-bold text-white hover:bg-[#126235]"
                                title={order.status === 'COMPLETED' ? 'WA Siap Diambil' : 'WA Tagihan'}
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                {order.status === 'COMPLETED' ? 'WA Ambil' : 'WA Tagih'}
                              </a>
                            );
                          })()}
                          {order.pricePending && !order.archived ? (
                            <button
                              type="button"
                              onClick={() => openEditOrderModal(order)}
                              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-[var(--brand-gold)]/50 bg-[var(--brand-gold)]/15 px-2 text-[11px] font-bold text-[var(--brand-gold)] hover:opacity-90"
                              title="Tentukan Harga Order Mitra"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Atur Harga
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setPaymentModalOrder(order);
                                setPaymentAmountVal(remaining > 0 ? remaining : 0);
                                setPaymentMethodInput(order.paymentMethod || 'QRIS');
                                setPaymentNotesInput('');
                                setReverseTxId(null);
                                setReverseReason('');
                              }}
                              className={`inline-flex h-8 items-center justify-center rounded-lg px-2 text-[11px] font-bold ${
                                remaining > 0
                                  ? 'bg-[#167942]/15 text-[#15803D] border border-[#15803D]/30 hover:bg-[#167942]/25'
                                  : 'w-8 border border-[var(--border-default)] hover:bg-[var(--surface-secondary)]'
                              }`}
                              title={remaining > 0 ? 'Pelunasan' : 'Kas / Reversal'}
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              {remaining > 0 && <span className="ml-1">Lunas</span>}
                            </button>
                          )}
                          {!order.archived && (
                            <button
                              type="button"
                              onClick={() => openEditOrderModal(order)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] hover:bg-[var(--surface-secondary)]"
                              title="Edit Order"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(order)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--error)]/30 text-[var(--error)] hover:bg-[var(--error-bg)]"
                            title="Hapus Order"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {paginationBar}
        </div>
      );
    }

    const urgencyRank: Record<string, number> = {
      OVERDUE: 5,
      CRITICAL: 4,
      NEAR_DEADLINE: 3,
      WARNING: 2,
      ON_HOLD: 1,
      NORMAL: 0,
    };
    const defaultUsageItemId = state.inventoryItems.find((i) => i.active)?.id ?? '';

    return (
      <div className="space-y-3">
        {displayedOrders.map((order) => {
          const orderShoes = shoesByOrderId.get(order.id) ?? [];
          const photos = photosByOrderId.get(order.id) ?? [];
          const stBadge = getStatusToneAndLabel(order.status);
          const payBadge = getStatusToneAndLabel(order.paymentStatus);
          const remaining = Math.max(0, order.totalBillRp - order.amountPaidRp);
          const isPartner = order.entityType === 'PARTNER';
          const worstShoeUrgency = orderShoes.reduce<
            'NORMAL' | 'WARNING' | 'NEAR_DEADLINE' | 'CRITICAL' | 'OVERDUE' | 'ON_HOLD'
          >(
            (acc, s) => {
              if (s.status === 'COMPLETED') return acc;
              const info = formatLiveCountdown(
                s.deadlineMillis,
                nowTick,
                s.queueStatus,
                state.settings.deadlineWarningHours,
                state.settings.deadlineCriticalHours,
                false,
                state.settings.slaIncludeHoldTime,
                state.settings.deadlineNearHours
              );
              return urgencyRank[info.urgency] > urgencyRank[acc] ? info.urgency : acc;
            },
            'NORMAL'
          );
          const allCompleted =
            order.status === 'COMPLETED' || (orderShoes.length > 0 && orderShoes.every((s) => s.status === 'COMPLETED'));
          const orderTheme = getDeadlineCardTheme(worstShoeUrgency, allCompleted);

          return (
            <ReShoesCard
              key={order.id}
              className={`relative space-y-3 overflow-hidden border-2 pl-4 sm:pl-5 ${orderTheme.cardClass}`}
            >
              <div className={`absolute inset-y-0 left-0 w-1.5 ${orderTheme.accentBarClass}`} />
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-num text-sm sm:text-base font-extrabold">{order.orderNumber}</span>
                    <StatusBadge
                      label={ORDER_ENTITY_TYPE_LABELS[order.entityType ?? 'CUSTOMER']}
                      tone={isPartner ? 'gold' : 'neutral'}
                    />
                    <StatusBadge label={stBadge.label} tone={stBadge.tone} />
                    <StatusBadge
                      label={order.pricePending ? 'Harga Belum Ditentukan' : payBadge.label}
                      tone={order.pricePending ? 'gold' : payBadge.tone}
                    />
                    <StatusBadge label={ORDER_SOURCE_LABELS[order.orderSource]} tone="neutral" />
                  </div>
                  <div className="mt-1 truncate text-xs font-bold text-[var(--text-primary)]">
                    {isPartner ? (
                      <>
                        Mitra: {order.partnerName || order.customerName}
                        {order.partnerOrderNumber ? ` • Ref PO: ${order.partnerOrderNumber}` : ''}
                      </>
                    ) : (
                      <>
                        {order.customerName} {order.customerPhone ? `• ${order.customerPhone}` : ''}
                      </>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Masuk: {formatDateTime(order.createdAt)} • Est. Jadi: {formatDate(order.deadlineMillis)}
                  </div>
                </div>

                <div className="flex items-baseline justify-between gap-2 border-t border-[var(--divider-subtle)] pt-1.5 sm:block sm:border-0 sm:pt-0 sm:text-right">
                  {order.pricePending ? (
                    <>
                      <div className="text-sm font-extrabold text-[var(--brand-gold)] sm:text-base">
                        Belum Ditentukan
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Order Mitra • Atur harga di Edit Order
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="font-mono-num text-sm sm:text-base font-extrabold">{formatRupiah(order.totalBillRp)}</div>
                      <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                        DP: {formatRupiah(order.downPaymentRp)} • Masuk: {formatRupiah(order.amountPaidRp)}
                        {remaining > 0 && (
                          <span className="ml-1 font-bold text-[var(--error)]">
                            (Sisa {formatRupiah(remaining)})
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Shoes List */}
              <div className="space-y-1.5 rounded-xl bg-[var(--surface-secondary)] p-2 sm:p-2.5">
                {orderShoes.map((shoe) => {
                  const sBadge = getStatusToneAndLabel(shoe.status);
                  const shoeUsageCount = activeUsageCountByShoeId.get(shoe.id) ?? 0;
                  const shoeDeadline = formatLiveCountdown(
                    shoe.deadlineMillis,
                    nowTick,
                    shoe.queueStatus,
                    state.settings.deadlineWarningHours,
                    state.settings.deadlineCriticalHours,
                    shoe.status === 'COMPLETED',
                    state.settings.slaIncludeHoldTime,
                    state.settings.deadlineNearHours
                  );
                  const shoeCardTheme = getDeadlineCardTheme(
                    shoeDeadline.urgency,
                    shoe.status === 'COMPLETED'
                  );

                  return (
                    <div
                      key={shoe.id}
                      className={`flex flex-col gap-2 rounded-xl border px-2.5 py-2 text-xs sm:flex-row sm:items-center sm:justify-between ${
                        shoeDeadline.urgency === 'OVERDUE' ||
                        shoeDeadline.urgency === 'CRITICAL' ||
                        shoeDeadline.urgency === 'NEAR_DEADLINE' ||
                        shoeDeadline.urgency === 'WARNING' ||
                        shoeDeadline.urgency === 'ON_HOLD'
                          ? shoeCardTheme.cardClass
                          : 'border-[var(--border-default)] bg-[var(--surface-primary)]'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1">
                          {shoe.queueCode && <StatusBadge label={shoe.queueCode} tone="gold" />}
                          <span className="font-mono-num font-extrabold">{shoe.shoeCode}</span>
                          <StatusBadge label={sBadge.label} tone={sBadge.tone} />
                          <TransitionFlagDot active={Boolean(shoe.stageTransitionFlag)} />
                          <LiveDeadlineBadge
                            deadlineMillis={shoe.deadlineMillis}
                            queueStatus={shoe.queueStatus}
                            warningHours={state.settings.deadlineWarningHours}
                            nearHours={state.settings.deadlineNearHours}
                            criticalHours={state.settings.deadlineCriticalHours}
                            isCompleted={shoe.status === 'COMPLETED'}
                            slaIncludeHoldTime={state.settings.slaIncludeHoldTime}
                            nowMillis={nowTick}
                          />
                          <span className="text-[11px] text-[var(--text-muted)]">
                            Tahap {shoe.currentStageIndex}/{shoe.totalStages}
                          </span>
                        </div>
                        <div className="font-semibold">
                          {shoe.brand} {shoe.model} • {shoe.serviceName}
                        </div>
                        {shoe.serviceLines && shoe.serviceLines.length > 1 && (
                          <div className="flex flex-wrap gap-1 text-[10px] text-[var(--text-secondary)]">
                            {shoe.serviceLines.map((line, lineI) => (
                              <span
                                key={line.id ?? lineI}
                                className="rounded-md bg-[var(--surface-secondary)] px-1.5 py-0.5 font-medium"
                              >
                                {lineI + 1}. {line.catalogDisplayName} (
                                {order.pricePending || shoe.pricePending ? 'TBD' : formatRupiah(line.posPriceRp)})
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {FINANCIAL_CATEGORY_LABELS[shoe.financialCategory].shortLabel} • Harga:{' '}
                          <span className="font-mono-num font-bold text-[var(--text-primary)]">
                            {order.pricePending || shoe.pricePending ? 'Belum Ditentukan' : formatRupiah(shoe.posPriceRp)}
                          </span>{' '}
                          • HPP:{' '}
                          <span className="font-mono-num">{formatRupiah(shoe.directMaterialCostRp)}</span>
                          {shoeUsageCount > 0 && (
                            <span className="ml-2 text-[var(--info)]">• {shoeUsageCount} bahan aktif</span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap shrink-0 items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setUsageTargetShoe(shoe);
                            setUsageItemId(defaultUsageItemId);
                            setUsageQty(1);
                            setUsageStatus('CONSUMED');
                            setUsageNotes('');
                          }}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-default)] hover:bg-[var(--surface-secondary)]"
                          title="Pemakaian Bahan per Pasang"
                        >
                          <Package className="h-3.5 w-3.5 text-[var(--info)]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeadlineTargetShoe(shoe);
                            setDeadlineDateVal(formatDateInput(shoe.deadlineMillis));
                            setDeadlineDaysVal(diffDaysFromNow(shoe.deadlineMillis));
                            setDeadlineReason('');
                          }}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-default)] hover:bg-[var(--surface-secondary)]"
                          title="Edit Deadline Pasang Ini"
                        >
                          <Clock className="h-3.5 w-3.5 text-[var(--warning)]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setQrShoe(shoe)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-default)] hover:bg-[var(--surface-secondary)]"
                          title="QR Tag Sepatu"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                        </button>
                        {!shoe.archived && (
                          <button
                            type="button"
                            onClick={() => openStageEditorModal(shoe)}
                            className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-default)] px-2 text-[11px] font-bold hover:bg-[var(--surface-secondary)]"
                            title="Ubah, Tambah, atau Hapus Tahapan Sepatu"
                          >
                            <Layers className="h-3.5 w-3.5 text-[var(--primary)]" />
                            <span>Tahap</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditShoeTarget(shoe);
                            setEditShoePrice(shoe.posPriceRp);
                            setEditShoeCost(shoe.directMaterialCostRp);
                          }}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-default)] hover:bg-[var(--surface-secondary)]"
                          title="Edit Harga & HPP Bahan"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Order Photos Strip */}
              {photos.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
                  {photos.map((ph) => (
                    <button
                      key={ph.id}
                      type="button"
                      onClick={() =>
                        setLightbox({
                          url: ph.originalUrl || ph.mediumUrl || ph.thumbnailUrl || ph.imageDataUrl,
                          photoId: ph.photoId ?? ph.id,
                          recordId: ph.id,
                          entityKind: 'ORDER_PHOTO',
                          uploadedById: ph.uploadedById,
                          thumbnailUrl: ph.thumbnailUrl,
                          mediumUrl: ph.mediumUrl,
                          originalUrl: ph.originalUrl,
                          caption: `${order.orderNumber} • ${ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}${ph.caption ? ` — ${ph.caption}` : ''}`,
                        })
                      }
                      aria-label={`Lihat foto ${ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? 'Order'} layar penuh`}
                      className="group relative aspect-square cursor-zoom-in overflow-hidden rounded-xl border border-[var(--border-default)]"
                    >
                      <SmartMediaImage
                        photoId={ph.photoId ?? ph.id}
                        src={ph.imageDataUrl}
                        thumbnailUrl={ph.thumbnailUrl}
                        mediumUrl={ph.mediumUrl}
                        originalUrl={ph.originalUrl}
                        variant="THUMBNAIL"
                        uploadStatus={ph.uploadStatus}
                        alt={ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? 'Dokumentasi Order'}
                        className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                      />
                      <span className="absolute bottom-1 left-1 max-w-[90%] truncate rounded bg-black/75 px-1 py-0.5 text-[9px] font-bold text-white">
                        {ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Order Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider-subtle)] pt-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={orderPhotoDocType}
                    onChange={(e) => setOrderPhotoDocType(e.target.value as OrderPhotoDocType)}
                    aria-label="Kategori Foto Order"
                    className="min-h-[36px] rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 text-[11px] font-semibold outline-none"
                  >
                    <option value="INITIAL_CONDITION">Foto Awal</option>
                    <option value="DAMAGE_DETAIL">Foto Kerusakan</option>
                    <option value="PROCESS">Foto Proses</option>
                    <option value="FINAL_RESULT">Foto Hasil</option>
                  </select>
                  <label
                    className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)] ${
                      uploadingOrderPhotoId === order.id ? 'pointer-events-none opacity-60' : ''
                    }`}
                  >
                    {uploadingOrderPhotoId === order.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                    <span>{uploadingOrderPhotoId === order.id ? 'Mengunggah...' : 'Unggah Foto'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={uploadingOrderPhotoId === order.id}
                      className="hidden"
                      onChange={async (e) => {
                        const files = Array.from(e.target.files ?? []);
                        if (files.length > 0) {
                          await handleExistingOrderPhotoUpload(order.id, files, orderPhotoDocType);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={async () => {
                      const receiptText = buildPlainTextReceipt(
                        order,
                        orderShoes,
                        state.printerSettings,
                        activeMember?.displayName ?? 'Kasir'
                      );
                      const res = await printDirectToThermal(receiptText, state.printerSettings, {
                        title: `Nota ${order.orderNumber}`,
                        allowBrowserFallback: true,
                      });
                      showToast(res.message, res.ok ? 'success' : 'error');
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-2.5 py-1.5 text-xs font-bold text-[var(--text-inverted)] hover:bg-[var(--primary-hover)]"
                    title="Konek & cetak langsung ke printer thermal"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print Thermal
                  </button>
                  <button
                    type="button"
                    onClick={() => openReceiptModal(order)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Kwitansi & WA
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportOrderProductionPdf(order)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                    title="Unduh PDF pengerjaan order ini lengkap dengan rincian upah tiap tahapan"
                  >
                    <FileText className="h-3.5 w-3.5 text-[var(--primary)]" />
                    PDF Pengerjaan
                  </button>
                  {(() => {
                    const normPhone = normalizePhoneNumber(order.customerPhone);
                    if (!normPhone || (order.status !== 'COMPLETED' && remaining <= 0)) return null;
                    const pickupMsg = buildPickupReadyWhatsAppMessage(
                      order,
                      orderShoes,
                      state.settings.shopName || 'ReShoes Banjarbaru'
                    );
                    return (
                      <a
                        href={buildWaMeUrl(normPhone, pickupMsg)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          void recordWhatsAppLog({
                            eventKey: `${order.id}_QUICK_PICKUP_${Date.now()}`,
                            orderId: order.id,
                            orderNumber: order.orderNumber,
                            templateKey: 'RECEIPT_POS',
                            recipientPhone: normPhone,
                            messageBody: pickupMsg,
                            status: 'OPENED_IN_WHATSAPP',
                            isResend: true,
                          })
                        }
                        className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0F766E] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0D5F59]"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        {order.status === 'COMPLETED' ? 'WA Siap Ambil' : 'WA Tagihan'}
                      </a>
                    );
                  })()}
                  {!order.archived && (
                    <button
                      type="button"
                      onClick={() => openEditOrderModal(order)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-[var(--primary)]" />
                      Edit Order
                    </button>
                  )}
                  {order.pricePending && !order.archived ? (
                    <button
                      type="button"
                      onClick={() => openEditOrderModal(order)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--brand-gold)]/50 bg-[var(--brand-gold)]/15 px-3 py-1.5 text-xs font-bold text-[var(--brand-gold)]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Atur Harga
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentModalOrder(order);
                        setPaymentAmountVal(remaining > 0 ? remaining : 0);
                        setPaymentMethodInput(order.paymentMethod || 'QRIS');
                        setPaymentNotesInput('');
                        setReverseTxId(null);
                        setReverseReason('');
                      }}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold ${
                        remaining > 0
                          ? 'bg-[#167942] text-white'
                          : 'border border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-primary)]'
                      }`}
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      {remaining > 0 ? 'Pelunasan' : 'Kas / Reversal'}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setDeleteTarget(order)}
                  className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-xl border border-[var(--error)]/30 px-2.5 py-1.5 text-xs font-semibold text-[var(--error)] hover:bg-[var(--error-bg)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </button>
              </div>
            </ReShoesCard>
          );
        })}
        {paginationBar}
      </div>
    );
  }, [
    activeMember?.displayName,
    activeUsageCountByShoeId,
    displayedOrders,
    handleExistingOrderPhotoUpload,
    handleExportOrderProductionPdf,
    nowTick,
    openEditOrderModal,
    openReceiptModal,
    openStageEditorModal,
    orderPhotoDocType,
    orderPageSize,
    orderViewMode,
    photosByOrderId,
    recordWhatsAppLog,
    safeOrderPage,
    shoesByOrderId,
    showToast,
    state.inventoryItems,
    state.printerSettings,
    state.settings.deadlineCriticalHours,
    state.settings.deadlineNearHours,
    state.settings.deadlineWarningHours,
    state.settings.shopName,
    state.settings.slaIncludeHoldTime,
    submitStage,
    uploadingOrderPhotoId,
    visibleOrders.length,
  ]);

  if (!isManager) {
    return (
      <EmptyStateCard
        icon={<ShoppingBag className="h-6 w-6" />}
        title="Akses Khusus Admin / Owner"
        subtitle="Pembuatan order POS dan manajemen tagihan dikelola oleh Admin atau Owner."
      />
    );
  }

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Order & Point of Sale (POS)"
        subtitle="Customer Retail / Mitra B2B, multi-layanan per pasang, DP manual fleksibel, & tenggat per hari"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1">
              <input
                type="month"
                aria-label="Pilih bulan ekspor PDF pengerjaan"
                value={exportMonthKey}
                onChange={(e) => setExportMonthKey(e.target.value)}
                className="bg-transparent text-[11px] font-semibold text-[var(--text-primary)] outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const res = exportMonthlyShoeProductionPdf({
                    monthKey: exportMonthKey,
                    orders: state.orders,
                    shoes: state.shoes,
                    assignments: state.assignments,
                    qcInspections: state.qcInspections,
                    earnings: state.earnings,
                    shopName: state.settings.shopName || 'ReShoes Banjarbaru',
                    generatedBy: activeMember?.displayName || 'Admin / Owner',
                  });
                  showToast(
                    `PDF Pengerjaan ${res.monthLabel} diunduh (${res.totalShoes} psg, ${res.totalStages} tahap • Total Upah ${formatRupiah(res.totalWageRp)}).`,
                    'success'
                  );
                }}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-[var(--surface-secondary)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
                title="Ekspor PDF pengerjaan tiap pasang sepatu per bulan hingga per tahapan, teknisi, & upah"
              >
                <FileText className="h-3.5 w-3.5 text-[var(--primary)]" />
                PDF Pengerjaan
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                if (submitStage === 'SUCCESS') {
                  resetCreateForm();
                }
                setCreateOpen(true);
              }}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)] hover:bg-[var(--primary-hover)]"
            >
              <Plus className="h-4 w-4" />
              Order Baru POS
            </button>
          </div>
        }
      />

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOrderPage(1);
            }}
            placeholder="Cari no. order, mitra, PO mitra, nama, HP..."
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] py-2 pl-9 pr-3 text-xs outline-none focus:border-[var(--primary)]"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <FilterChipRow
              options={[
                { value: 'ALL' as const, label: 'Semua Tipe' },
                { value: 'CUSTOMER' as const, label: 'Retail' },
                { value: 'PARTNER' as const, label: 'Mitra B2B' },
              ]}
              selected={entityFilter}
              onSelect={(val) => {
                setEntityFilter(val);
                setOrderPage(1);
              }}
            />
            <FilterChipRow
              options={[
                { value: 'ALL' as const, label: 'Semua', count: orderQuickCounts.total },
                { value: 'READY_PICKUP' as const, label: 'Siap Diambil', count: orderQuickCounts.readyPickup },
                { value: 'UNPAID' as const, label: 'Belum Lunas', count: orderQuickCounts.unpaid },
                ...(orderQuickCounts.pricePending > 0
                  ? [{ value: 'PRICE_PENDING' as const, label: 'Harga TBD', count: orderQuickCounts.pricePending }]
                  : []),
                { value: 'OPEN' as const, label: 'Baru' },
                { value: 'IN_PROGRESS' as const, label: 'Diproses' },
              ]}
              selected={statusFilter}
              onSelect={(val) => {
                setStatusFilter(val);
                setOrderPage(1);
              }}
            />
          </div>

          <div className="inline-flex rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-0.5">
            <button
              type="button"
              onClick={() => setOrderViewMode('table')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                orderViewMode === 'table'
                  ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" />
              Tabel
            </button>
            <button
              type="button"
              onClick={() => setOrderViewMode('cards')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                orderViewMode === 'cards'
                  ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Kartu
            </button>
          </div>
        </div>
      </div>

      {(statusFilter === 'READY_PICKUP' || statusFilter === 'UNPAID' || statusFilter === 'PRICE_PENDING') && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={
                statusFilter === 'READY_PICKUP'
                  ? 'Tab Siap Diambil'
                  : statusFilter === 'PRICE_PENDING'
                    ? 'Tab Harga Belum Ditentukan'
                    : 'Tab Piutang / Belum Lunas'
              }
              tone={statusFilter === 'READY_PICKUP' ? 'success' : statusFilter === 'PRICE_PENDING' ? 'gold' : 'warning'}
            />
            <span className="text-[var(--text-secondary)]">
              {statusFilter === 'READY_PICKUP'
                ? `${orderQuickCounts.readyPickup} order selesai QC siap serah terima (${orderQuickCounts.readyUnpaid} masih ada sisa tagihan).`
                : statusFilter === 'PRICE_PENDING'
                  ? `${orderQuickCounts.pricePending} order mitra menunggu penetapan harga. Klik Atur Harga pada order untuk menetapkan nominal.`
                  : `${orderQuickCounts.unpaid} order belum lunas • Total piutang ${formatRupiah(orderQuickCounts.receivablesRp)}.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setStatusFilter('ALL');
              setOrderPage(1);
            }}
            className="text-[11px] font-bold text-[var(--primary)] hover:underline"
          >
            Tampilkan Semua
          </button>
        </div>
      )}

      {ordersListNode}

      {/* Create POS Order Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Input Order Baru (POS Workshop)"
        subtitle="Customer Retail / Mitra B2B • Multi-layanan per pasang • Tenggat dalam hari"
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-3.5">
          {/* Classification Switch */}
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5">
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              1. Klasifikasi Order (Customer vs Mitra) *
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setEntityType('CUSTOMER');
                  setSelectedPartnerId('');
                  setPartnerOrderNumber('');
                  setPartnerPricePending(false);
                  applyPartnerPricingToDraftShoes('CUSTOMER', null);
                }}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  entityType === 'CUSTOMER'
                    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                    : 'border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)]'
                }`}
              >
                <UserSquare2 className="h-4 w-4 shrink-0" />
                Customer Retail
              </button>
              <button
                type="button"
                onClick={() => {
                  setEntityType('PARTNER');
                  setSelectedCustomerId('');
                  setOrderSource('B2B');
                  applyPartnerPricingToDraftShoes('PARTNER', selectedPartner);
                }}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  entityType === 'PARTNER'
                    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                    : 'border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)]'
                }`}
              >
                <Building2 className="h-4 w-4 shrink-0" />
                Mitra B2B
              </button>
            </div>
          </div>

          {entityType === 'CUSTOMER' ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-[11px] font-bold">Pilih Customer Terdaftar (Opsional)</label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="search"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Cari cepat nama atau no. WhatsApp customer..."
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] py-2 pl-8 pr-3 text-xs outline-none focus:border-[var(--primary)]"
                  />
                </div>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setSelectedCustomerId(cid);
                    const found = state.customers.find((c) => c.id === cid);
                    if (found) {
                      setCustomerName(found.name);
                      setCustomerPhone(found.phone ?? '');
                      if (fieldErrors.customerName) {
                        setFieldErrors((prev) => ({ ...prev, customerName: undefined }));
                      }
                    }
                  }}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none"
                >
                  <option value="">-- Customer Baru / Ketik Manual --</option>
                  {state.customers
                    .filter((c) => {
                      const q = customerSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        c.id === selectedCustomerId ||
                        c.name.toLowerCase().includes(q) ||
                        (c.phone ?? '').toLowerCase().includes(q)
                      );
                    })
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `(${c.phone})` : ''} • {c.segment}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold">
                  Nama Pelanggan <span className="text-[var(--error)]">*</span>
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    if (selectedCustomerId) setSelectedCustomerId('');
                    if (fieldErrors.customerName) {
                      setFieldErrors((prev) => ({ ...prev, customerName: undefined }));
                    }
                  }}
                  placeholder="Contoh: Raka Pratama"
                  className={`w-full rounded-xl border bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)] ${
                    fieldErrors.customerName ? 'border-[var(--error)]' : 'border-[var(--border-default)]'
                  }`}
                />
                {fieldErrors.customerName && (
                  <p className="mt-1 text-[11px] font-semibold text-[var(--error)]">{fieldErrors.customerName}</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold">No. WhatsApp Pelanggan</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[var(--brand-gold)]/40 bg-[var(--primary-tint)]/30 p-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold">
                  Pilih Mitra B2B / Reseller <span className="text-[var(--error)]">*</span>
                </label>
                <select
                  value={selectedPartnerId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setSelectedPartnerId(pid);
                    if (fieldErrors.selectedPartnerId) {
                      setFieldErrors((prev) => ({ ...prev, selectedPartnerId: undefined }));
                    }
                    const p = state.partners.find((x) => x.id === pid) ?? null;
                    applyPartnerPricingToDraftShoes('PARTNER', p);
                  }}
                  className={`w-full rounded-xl border bg-[var(--surface-primary)] px-3 py-2 text-xs outline-none ${
                    fieldErrors.selectedPartnerId ? 'border-[var(--error)]' : 'border-[var(--border-default)]'
                  }`}
                >
                  <option value="">-- Pilih Mitra Aktif --</option>
                  {activePartners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.partnerName} ({p.pricingRules.length} aturan harga)
                      </option>
                    ))}
                </select>
                {fieldErrors.selectedPartnerId && (
                  <p className="mt-1 text-[11px] font-semibold text-[var(--error)]">{fieldErrors.selectedPartnerId}</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold">No. Referensi / Batch Mitra</label>
                <input
                  type="text"
                  value={partnerOrderNumber}
                  onChange={(e) => setPartnerOrderNumber(e.target.value)}
                  placeholder="Contoh: PO-KICKS-014"
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs outline-none"
                />
              </div>
              {selectedPartner && (
                <div className="sm:col-span-2 text-[11px] text-[var(--text-secondary)]">
                  PIC: <strong>{selectedPartner.contactPerson || '-'}</strong> • Telp: {selectedPartner.phone || '-'} • Termin:{' '}
                  <strong>{selectedPartner.paymentTerms || 'Sesuai Kesepakatan'}</strong>
                </div>
              )}
              <label className="sm:col-span-2 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--brand-gold)]/50 bg-[var(--surface-primary)] p-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={partnerPricePending}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setPartnerPricePending(checked);
                    if (checked) {
                      setAmountPaidRp(0);
                      setFieldErrors((prev) => ({ ...prev, amountPaidRp: undefined }));
                    }
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--primary)]"
                />
                <span className="space-y-0.5">
                  <span className="block font-extrabold text-[var(--text-primary)]">
                    Harga Belum Ditentukan (Khusus Mitra)
                  </span>
                  <span className="block text-[11px] leading-snug text-[var(--text-secondary)]">
                    Sepatu tetap langsung masuk antrean produksi. Harga dapat ditetapkan nanti lewat <strong>Edit Order</strong>; pembayaran/DP dikunci sampai harga ditentukan.
                  </span>
                </span>
              </label>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-bold">Sumber Order</label>
              <select
                value={orderSource}
                onChange={(e) => setOrderSource(e.target.value as OrderSource)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none"
              >
                {(Object.keys(ORDER_SOURCE_LABELS) as OrderSource[]).map((src) => (
                  <option key={src} value={src}>
                    {ORDER_SOURCE_LABELS[src]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold">
                Tenggat Default (Hari)
                <span className="ml-1 font-normal text-[var(--text-muted)]">
                  • {formatDate(computeDeadlineMillisFromDays(deadlineDays, draftBaseTimestamp))}
                </span>
              </label>
              <NumericInput
                min={1}
                max={365}
                emptyFallback={2}
                value={deadlineDays}
                onChange={(days) => {
                  const safeDays = Math.max(1, Math.round(days || 1));
                  setDeadlineDays(days);
                  const newDl = computeDeadlineMillisFromDays(safeDays);
                  setDraftShoes((prev) =>
                    prev.map((s) => ({ ...s, deadlineDays: safeDays, deadlineMillis: newDl }))
                  );
                }}
                placeholder="2"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {QUICK_DEADLINE_PRESETS.map((preset) => {
                  const active = Math.round(deadlineDays || 0) === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setDeadlineDays(preset);
                        const newDl = computeDeadlineMillisFromDays(preset);
                        setDraftShoes((prev) =>
                          prev.map((s) => ({ ...s, deadlineDays: preset, deadlineMillis: newDl }))
                        );
                      }}
                      className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors ${
                        active
                          ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                          : 'border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]'
                      }`}
                    >
                      {preset} Hari
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Shoes List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                Daftar Sepatu ({draftShoes.length} Pasang)
              </span>
              <button
                type="button"
                onClick={addDraftShoe}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-[var(--border-strong)] px-3 py-1.5 text-xs font-bold hover:bg-[var(--surface-secondary)]"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Sepatu
              </button>
            </div>

            {draftShoes.map((shoe, idx) => {
              const services = getShoeServices(shoe);
              const shoeDays = shoe.deadlineDays ?? deadlineDays;
              const shoeDeadlineMs =
                shoe.deadlineMillis ?? computeDeadlineMillisFromDays(shoeDays, draftBaseTimestamp);

              return (
                <div
                  key={idx}
                  className="space-y-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5 sm:p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold">Sepatu #{idx + 1}</span>
                      <StatusBadge label={`${services.length} Layanan`} tone="info" />
                      <span className="font-mono-num text-xs font-bold text-[var(--primary)]">
                        {entityType === 'PARTNER' && partnerPricePending
                          ? 'Belum Ditentukan'
                          : formatRupiah(shoe.posPriceRp)}
                      </span>
                    </div>
                    {draftShoes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setDraftShoes((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-xs font-semibold text-[var(--error)]"
                      >
                        Hapus Pasang
                      </button>
                    )}
                  </div>

                  {/* Shoe Identity */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">
                        Merk Sepatu <span className="text-[var(--error)]">*</span>
                      </label>
                      <input
                        type="text"
                        value={shoe.brand}
                        onChange={(e) => {
                          setDraftShoes((prev) => prev.map((s, i) => (i === idx ? { ...s, brand: e.target.value } : s)));
                          if (fieldErrors.shoeBrands?.[idx]) {
                            setFieldErrors((prev) => {
                              const nextBrands = { ...(prev.shoeBrands ?? {}) };
                              delete nextBrands[idx];
                              return { ...prev, shoeBrands: nextBrands };
                            });
                          }
                        }}
                        placeholder="Nike / Adidas / NB"
                        className={`w-full rounded-xl border bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs outline-none ${
                          fieldErrors.shoeBrands?.[idx] ? 'border-[var(--error)]' : 'border-[var(--border-default)]'
                        }`}
                      />
                      {fieldErrors.shoeBrands?.[idx] && (
                        <p className="mt-1 text-[10px] font-semibold text-[var(--error)]">
                          {fieldErrors.shoeBrands[idx]}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">Model / Seri</label>
                      <input
                        type="text"
                        value={shoe.model}
                        onChange={(e) =>
                          setDraftShoes((prev) => prev.map((s, i) => (i === idx ? { ...s, model: e.target.value } : s)))
                        }
                        placeholder="Air Force 1 / Samba"
                        className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs outline-none"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="mb-1 block text-[11px] font-bold">Warna & Material</label>
                      <input
                        type="text"
                        value={shoe.color}
                        onChange={(e) =>
                          setDraftShoes((prev) => prev.map((s, i) => (i === idx ? { ...s, color: e.target.value } : s)))
                        }
                        placeholder="Putih / Mesh & Suede"
                        className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs outline-none"
                      />
                    </div>
                  </div>

                  {/* Multi-Service Lines per Pair */}
                  <div className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                        Layanan Pasang Ini ({services.length} layanan •{' '}
                        {entityType === 'PARTNER' && partnerPricePending
                          ? 'Harga Belum Ditentukan'
                          : `Total ${formatRupiah(shoe.posPriceRp)}`}
                        )
                      </span>
                      <button
                        type="button"
                        onClick={() => addServiceToShoe(idx)}
                        className="inline-flex min-h-[32px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--primary)]/40 bg-[var(--primary-tint)] px-2.5 py-1 text-[11px] font-bold text-[var(--primary)] hover:opacity-90"
                      >
                        <Plus className="h-3 w-3" />
                        Tambah Layanan
                      </button>
                    </div>

                    <div className="space-y-2">
                      {services.map((line, lineIdx) => {
                        const linkedInvId = resolveInventoryItemIdForShoe(
                          {
                            linkedInventoryItemId: line.linkedInventoryItemId,
                            serviceCatalogCode: line.serviceCatalogCode,
                            catalogDisplayName: line.catalogDisplayName,
                          },
                          state.catalogItems
                        );
                        const invItem = linkedInvId ? inventoryById.get(linkedInvId) ?? null : null;

                        return (
                          <div
                            key={line.id ?? lineIdx}
                            className="space-y-1.5 rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-secondary)]/70 p-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                                Layanan #{lineIdx + 1}
                              </span>
                              {services.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeServiceFromShoe(idx, lineIdx)}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--error)] hover:underline"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Hapus
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                              <div className="col-span-2">
                                <label className="mb-0.5 block text-[10px] font-bold">Layanan Katalog POS</label>
                                <select
                                  value={line.serviceCatalogCode}
                                  onChange={(e) => updateShoeServiceCatalog(idx, lineIdx, e.target.value)}
                                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1.5 text-xs outline-none"
                                >
                                  {activeCatalogItems.map((item) => {
                                      const price = resolveCatalogPriceForPartner(item, entityType, selectedPartner);
                                      return (
                                        <option key={item.catalogCode} value={item.catalogCode}>
                                          [{item.groupName}] {item.displayName} — {formatRupiah(price)}
                                          {price !== item.defaultPosPriceRp ? ' (Mitra)' : ''}
                                        </option>
                                      );
                                    })}
                                </select>
                              </div>
                              <div>
                                <label className="mb-0.5 block text-[10px] font-bold">Template / Alur Kerja</label>
                                {(() => {
                                  const activeTpls = state.templates.filter((t) => t.active);
                                  const resolvedTpl = resolveTemplateForService({
                                    templates: state.templates,
                                    templateId: line.templateId,
                                    serviceCode: line.serviceCode,
                                    serviceCatalogCode: line.serviceCatalogCode,
                                    catalogItems: state.catalogItems,
                                  });
                                  const selectVal = resolvedTpl ? `TPL:${resolvedTpl.id}` : `CODE:${line.serviceCode}`;
                                  return (
                                    <select
                                      value={selectVal}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        if (val.startsWith('TPL:')) {
                                          const tplId = val.slice(4);
                                          const chosen = state.templates.find((t) => t.id === tplId);
                                          if (chosen) {
                                            updateShoeServiceField(idx, lineIdx, {
                                              templateId: chosen.id,
                                              serviceCode: chosen.code,
                                            });
                                          }
                                        } else if (val.startsWith('CODE:')) {
                                          updateShoeServiceField(idx, lineIdx, {
                                            templateId: null,
                                            serviceCode: val.slice(5) as ServiceCode,
                                          });
                                        }
                                      }}
                                      className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1.5 text-xs outline-none"
                                    >
                                      {activeTpls.map((tpl) => {
                                        const catLabel = getTemplateCategoryDisplay(tpl, state.settings);
                                        const pctSuffix =
                                          tpl.wageCalculationMode === 'PERCENT_OF_PRICE'
                                            ? ` · Upah ${tpl.wagePricePct ?? 0}%`
                                            : '';
                                        return (
                                          <option key={tpl.id} value={`TPL:${tpl.id}`}>
                                            {tpl.name} [{catLabel}]{pctSuffix}
                                          </option>
                                        );
                                      })}
                                    </select>
                                  );
                                })()}
                              </div>
                              <div>
                                <label className="mb-0.5 block text-[10px] font-bold">Harga Layanan (Rp)</label>
                                {entityType === 'PARTNER' && partnerPricePending ? (
                                  <div className="flex h-[34px] items-center rounded-lg border border-dashed border-[var(--brand-gold)]/60 bg-[var(--brand-gold)]/10 px-2 text-[11px] font-bold text-[var(--brand-gold)]">
                                    Belum Ditentukan
                                  </div>
                                ) : (
                                  <NumericInput
                                    min={0}
                                    value={line.posPriceRp}
                                    onChange={(val) =>
                                      updateShoeServiceField(idx, lineIdx, { posPriceRp: Math.max(0, val) })
                                    }
                                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1.5 text-xs font-bold outline-none"
                                  />
                                )}
                              </div>
                              <div className="col-span-2 sm:col-span-2">
                                <label className="mb-0.5 block text-[10px] font-bold">HPP Bahan Layanan Ini (Rp)</label>
                                <NumericInput
                                  min={0}
                                  value={line.directMaterialCostRp}
                                  onChange={(val) =>
                                    updateShoeServiceField(idx, lineIdx, { directMaterialCostRp: Math.max(0, val) })
                                  }
                                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1.5 text-xs outline-none"
                                />
                              </div>
                              {invItem && (
                                <div className="col-span-2 flex items-center gap-1.5 text-[10px] font-semibold text-[var(--info)]">
                                  <Package className="h-3.5 w-3.5 shrink-0" />
                                  <span className="truncate">
                                    Stok otomatis: {invItem.name} ({invItem.currentStock} {invItem.unit})
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Per-Shoe Day Deadline & Initial Photo */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">Tenggat (Hari)</label>
                      <NumericInput
                        min={1}
                        max={365}
                        emptyFallback={deadlineDays}
                        value={shoeDays}
                        onChange={(days) => {
                          const safeD = Math.max(1, Math.round(days || 1));
                          setDraftShoes((prev) =>
                            prev.map((s, i) =>
                              i === idx
                                ? {
                                    ...s,
                                    deadlineDays: days,
                                    deadlineMillis: computeDeadlineMillisFromDays(safeD),
                                  }
                                : s
                            )
                          );
                        }}
                        className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">Tanggal Jadi</label>
                      <input
                        type="date"
                        value={formatDateInput(shoeDeadlineMs)}
                        onChange={(e) => {
                          const parsed = parseDeadlineDateInput(e.target.value);
                          const calcDays = diffDaysFromNow(parsed);
                          setDraftShoes((prev) =>
                            prev.map((s, i) =>
                              i === idx
                                ? { ...s, deadlineDays: calcDays, deadlineMillis: parsed }
                                : s
                            )
                          );
                        }}
                        className="font-mono-num w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs outline-none"
                      />
                    </div>
                    <div className="col-span-2 flex flex-wrap items-end gap-2 sm:col-span-1">
                      <select
                        value={draftPhotoDocType}
                        onChange={(e) => setDraftPhotoDocType(e.target.value as OrderPhotoDocType)}
                        aria-label="Kategori Foto Sepatu"
                        className="min-h-[34px] rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1 text-[11px] font-semibold outline-none"
                      >
                        <option value="INITIAL_CONDITION">Foto Awal</option>
                        <option value="DAMAGE_DETAIL">Foto Kerusakan</option>
                        <option value="PROCESS">Foto Proses</option>
                        <option value="FINAL_RESULT">Foto Hasil</option>
                      </select>
                      <label
                        className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs font-semibold ${
                          uploadingDraftShoeIdx === idx ? 'pointer-events-none opacity-60' : ''
                        }`}
                      >
                        {uploadingDraftShoeIdx === idx ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Camera className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {uploadingDraftShoeIdx === idx
                            ? 'Mengunggah...'
                            : `Foto (${draftPhotos.filter((p) => p.targetShoeIndex === idx).length})`}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          disabled={uploadingDraftShoeIdx === idx}
                          className="hidden"
                          onChange={(e) => {
                            const files = Array.from(e.target.files ?? []);
                            if (files.length > 0) void handleDraftPhotoUpload(files, idx, draftPhotoDocType);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  {draftPhotos.some((p) => p.targetShoeIndex === idx) && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {draftPhotos
                        .filter((p) => p.targetShoeIndex === idx)
                        .map((p) => (
                          <div
                            key={p.id}
                            className="relative h-12 w-12 overflow-hidden rounded-lg border border-[var(--border-default)]"
                          >
                            <button
                              type="button"
                              onClick={() => setLightbox({ url: p.dataUrl, caption: p.caption })}
                              aria-label="Lihat foto draft layar penuh"
                              className="block h-full w-full cursor-zoom-in"
                            >
                              <img
                                src={p.dataUrl}
                                alt={p.caption}
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDraftPhotos((prev) => prev.filter((item) => item.id !== p.id))}
                              className="absolute right-0.5 top-0.5 rounded bg-black/75 px-1 text-[9px] font-bold text-white"
                              aria-label="Hapus foto draft"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Billing POS */}
          {(() => {
            const isDraftPricePending = entityType === 'PARTNER' && partnerPricePending;
            const hasExtraFeeValues = expressFeeRp > 0 || deliveryFeeRp > 0 || discountRp > 0;
            const extraFeesExpanded = showExtraFees || hasExtraFeeValues;
            const halfBill = Math.round(totalBillDraft / 2);
            return (
              <div className="space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--divider-subtle)] pb-2.5">
                  <div>
                    <span className="block text-[11px] text-[var(--text-muted)]">Total Tagihan POS</span>
                    {isDraftPricePending ? (
                      <span className="text-lg font-extrabold text-[var(--brand-gold)]">
                        Belum Ditentukan (Mitra)
                      </span>
                    ) : (
                      <span className="font-mono-num text-xl font-extrabold text-[var(--text-primary)]">
                        {formatRupiah(totalBillDraft)}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowExtraFees((prev) => !prev)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-secondary)] hover:bg-[var(--surface-tertiary)]"
                  >
                    {extraFeesExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                    Opsi Tambahan (Express / Ongkir / Diskon)
                  </button>
                </div>

                {extraFeesExpanded && (
                  <div className="grid grid-cols-1 gap-2.5 rounded-xl bg-[var(--surface-secondary)] p-2.5 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">Express Fee (Rp)</label>
                      <NumericInput
                        min={0}
                        value={expressFeeRp}
                        onChange={setExpressFeeRp}
                        className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">Antar-Jemput (Rp)</label>
                      <NumericInput
                        min={0}
                        value={deliveryFeeRp}
                        onChange={setDeliveryFeeRp}
                        className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">Diskon (Rp)</label>
                      <NumericInput
                        min={0}
                        value={discountRp}
                        onChange={setDiscountRp}
                        className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2 text-xs"
                      />
                    </div>
                  </div>
                )}

                {isDraftPricePending ? (
                  <div className="rounded-xl border border-dashed border-[var(--brand-gold)]/60 bg-[var(--brand-gold)]/10 px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)]">
                    Pembayaran/DP dikunci sementara karena harga order mitra ini <strong>belum ditentukan</strong>. Anda dapat mengatur harga dan menerima pembayaran setelah harga disepakati lewat menu <strong>Edit Order</strong>.
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold">Metode Pembayaran</label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {POS_PAYMENT_METHODS.map((pm) => {
                          const active = paymentMethod === pm.value;
                          return (
                            <button
                              key={pm.value}
                              type="button"
                              onClick={() => setPaymentMethod(pm.value)}
                              className={`min-h-[40px] rounded-xl border px-2 py-2 text-xs font-bold transition-colors ${
                                active
                                  ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                                  : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-tertiary)]'
                              }`}
                            >
                              {pm.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-[11px] font-bold">DP Manual / Bayar Awal (Rp)</label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setAmountPaidRp(0);
                              if (fieldErrors.amountPaidRp) {
                                setFieldErrors((prev) => ({ ...prev, amountPaidRp: undefined }));
                              }
                            }}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                              amountPaidRp === 0
                                ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]'
                                : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                            }`}
                          >
                            Rp0
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAmountPaidRp(halfBill);
                              if (fieldErrors.amountPaidRp) {
                                setFieldErrors((prev) => ({ ...prev, amountPaidRp: undefined }));
                              }
                            }}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                              totalBillDraft > 0 && amountPaidRp === halfBill
                                ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]'
                                : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                            }`}
                          >
                            DP 50%
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAmountPaidRp(totalBillDraft);
                              if (fieldErrors.amountPaidRp) {
                                setFieldErrors((prev) => ({ ...prev, amountPaidRp: undefined }));
                              }
                            }}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                              totalBillDraft > 0 && amountPaidRp === totalBillDraft
                                ? 'border-[#15803D] bg-[#15803D] text-white'
                                : 'border-[var(--primary)]/40 bg-[var(--primary)]/10 text-[var(--primary)]'
                            }`}
                          >
                            Lunas
                          </button>
                        </div>
                      </div>
                      <NumericInput
                        min={0}
                        max={totalBillDraft}
                        value={amountPaidRp}
                        onChange={(val) => {
                          setAmountPaidRp(Math.max(0, val));
                          if (fieldErrors.amountPaidRp) {
                            setFieldErrors((prev) => ({ ...prev, amountPaidRp: undefined }));
                          }
                        }}
                        className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-sm font-bold"
                      />
                      {fieldErrors.amountPaidRp && (
                        <p className="mt-1 text-[11px] font-semibold text-[var(--error)]">{fieldErrors.amountPaidRp}</p>
                      )}
                      <div className="text-[11px] font-medium text-[var(--text-muted)]">
                        Status:{' '}
                        {amountPaidRp <= 0
                          ? 'Belum Bayar (Rp0)'
                          : amountPaidRp >= totalBillDraft
                            ? 'Lunas'
                            : `DP • Sisa ${formatRupiah(Math.max(0, totalBillDraft - amountPaidRp))}`}
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          <input
            type="text"
            value={orderNotes}
            onChange={(e) => setOrderNotes(e.target.value)}
            placeholder="Catatan umum order (opsional)..."
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none"
          />

          {/* Anti-Double-Input Feedback Banners */}
          {duplicateWarningMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-[var(--warning)]/50 bg-[var(--warning-bg)] p-3 text-xs font-semibold text-[var(--warning)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{duplicateWarningMsg}</span>
            </div>
          )}

          {submitStage === 'PROCESSING' && (
            <div className="flex items-center gap-2 rounded-xl border border-[var(--info)]/40 bg-[var(--info-bg)] px-3 py-2 text-xs font-semibold text-[var(--info)]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              <span>Mohon tunggu, order sedang diproses. Jangan menutup halaman ini.</span>
            </div>
          )}

          {submitStage === 'ERROR' && submitErrorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] p-3 text-xs font-semibold text-[var(--error)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{submitErrorMsg}</span>
            </div>
          )}

          {submitStage === 'SUCCESS' && savedOrderSummary && (
            <div className="space-y-2.5 rounded-xl border border-[#15803D]/40 bg-[var(--success-bg)] p-3 text-xs text-[var(--success)]">
              <div className="flex items-center gap-2 font-extrabold">
                <Check className="h-4 w-4 shrink-0" />
                <span>ORDER BERHASIL DISIMPAN • No. Order: {savedOrderSummary.order.orderNumber}</span>
              </div>
              <p className="text-[11px] opacity-90">
                Order telah tercatat di database workshop & masuk antrean FIFO. Gunakan tombol di bawah untuk mencetak kwitansi atau memulai order baru.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const saved = savedOrderSummary;
                    setCreateOpen(false);
                    resetCreateForm();
                    openReceiptModal(saved.order, saved.shoes);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#06243A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3452]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Buka Kwitansi & WA
                </button>
                <button
                  type="button"
                  onClick={() => void copyOrderTrackingLink(savedOrderSummary.order.orderNumber)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#15803D]/40 bg-white px-3 py-1.5 text-xs font-bold text-[#15803D]"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Salin Link Lacak
                </button>
                <button
                  type="button"
                  onClick={resetCreateForm}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#15803D]/40 bg-white px-3 py-1.5 text-xs font-bold text-[#15803D]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Buat Order Baru
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--divider-subtle)] pt-3">
            <button
              type="button"
              disabled={submitStage === 'PROCESSING'}
              onClick={() => {
                if (submitStage === 'SUCCESS') {
                  resetCreateForm();
                }
                setCreateOpen(false);
              }}
              className="min-h-[40px] rounded-xl border border-[var(--border-default)] px-4 py-2 text-xs font-semibold hover:bg-[var(--surface-secondary)] disabled:opacity-50"
            >
              {submitStage === 'SUCCESS' ? 'Tutup' : 'Batal'}
            </button>
            <button
              type="submit"
              disabled={submitStage === 'PROCESSING' || submitStage === 'SUCCESS'}
              className={`inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                submitStage === 'SUCCESS'
                  ? 'bg-[#15803D] text-white opacity-95'
                  : submitStage === 'ERROR'
                    ? 'bg-[var(--error)] text-white hover:opacity-95'
                    : submitStage === 'PROCESSING'
                      ? 'bg-[var(--primary)] text-[var(--text-inverted)] opacity-75'
                      : 'bg-[var(--primary)] text-[var(--text-inverted)] hover:bg-[var(--primary-hover)]'
              }`}
            >
              {submitStage === 'PROCESSING' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  MENYIMPAN ORDER...
                </>
              ) : submitStage === 'SUCCESS' ? (
                <>
                  <Check className="h-4 w-4" />
                  ORDER BERHASIL DISIMPAN
                </>
              ) : submitStage === 'ERROR' ? (
                <>
                  <AlertTriangle className="h-4 w-4" />
                  GAGAL MENYIMPAN — COBA LAGI
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  SIMPAN ORDER
                </>
              )}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* POS Payment & Transaction Reversal Modal */}
      <ModalDialog
        open={Boolean(activePaymentOrderLive)}
        onClose={() => {
          setPaymentModalOrder(null);
          setReverseTxId(null);
        }}
        title={`Kas POS & Riwayat Transaksi • ${activePaymentOrderLive?.orderNumber ?? ''}`}
        subtitle="Tambahkan pelunasan/cicilan atau lakukan Reversal/Refund dengan audit trail"
        maxWidthClass="max-w-lg"
      >
        {activePaymentOrderLive && (
          <div className="space-y-3.5">
            <div className="rounded-xl bg-[var(--surface-secondary)] p-3 text-xs">
              <div className="flex justify-between">
                <span>Total Tagihan</span>
                <span className="font-mono-num font-bold">
                  {activePaymentOrderLive.pricePending ? 'Belum Ditentukan' : formatRupiah(activePaymentOrderLive.totalBillRp)}
                </span>
              </div>
              <div className="mt-1 flex justify-between">
                <span>Kas Masuk Bersih</span>
                <span className="font-mono-num font-bold text-[var(--success)]">
                  {formatRupiah(activePaymentOrderLive.amountPaidRp)}
                </span>
              </div>
              <div className="mt-1 flex justify-between font-bold text-[var(--error)]">
                <span>Sisa Tagihan</span>
                <span className="font-mono-num">
                  {activePaymentOrderLive.pricePending
                    ? 'Belum Ditentukan'
                    : formatRupiah(Math.max(0, activePaymentOrderLive.totalBillRp - activePaymentOrderLive.amountPaidRp))}
                </span>
              </div>
            </div>

            {activePaymentOrderLive.pricePending ? (
              <div className="space-y-2.5 rounded-xl border border-dashed border-[var(--brand-gold)]/60 bg-[var(--brand-gold)]/10 p-3 text-xs">
                <p className="font-semibold text-[var(--text-primary)]">
                  Harga order mitra ini belum ditentukan. Tetapkan harga layanan melalui <strong>Edit Order</strong> sebelum mencatat pembayaran.
                </p>
                {!activePaymentOrderLive.archived && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = activePaymentOrderLive;
                      setPaymentModalOrder(null);
                      openEditOrderModal(target);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Buka Edit Order & Atur Harga
                  </button>
                )}
              </div>
            ) : activePaymentOrderLive.totalBillRp - activePaymentOrderLive.amountPaidRp > 0 ? (
              <div className="space-y-2.5 rounded-xl border border-[var(--border-default)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">Tambah Pembayaran / Pelunasan</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPaymentAmountVal(
                        Math.max(0, activePaymentOrderLive.totalBillRp - activePaymentOrderLive.amountPaidRp)
                      )
                    }
                    className="rounded-lg border border-[#15803D]/30 bg-[#15803D]/10 px-2.5 py-1 text-[11px] font-bold text-[#15803D]"
                  >
                    Isi Penuh
                  </button>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold">Nominal (Rp)</label>
                  <NumericInput
                    min={1}
                    value={paymentAmountVal}
                    onChange={setPaymentAmountVal}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold">Metode Pembayaran</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {POS_PAYMENT_METHODS.map((pm) => {
                      const active = paymentMethodInput === pm.value;
                      return (
                        <button
                          key={pm.value}
                          type="button"
                          onClick={() => setPaymentMethodInput(pm.value)}
                          className={`min-h-[38px] rounded-xl border px-2 py-1.5 text-xs font-bold transition-colors ${
                            active
                              ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                              : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {pm.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <input
                  type="text"
                  value={paymentNotesInput}
                  onChange={(e) => setPaymentNotesInput(e.target.value)}
                  placeholder="Catatan kasir (opsional)..."
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await recordOrderPosPayment(
                        activePaymentOrderLive.id,
                        paymentAmountVal,
                        paymentMethodInput,
                        paymentNotesInput
                      );
                      if (res.ok) {
                        setPaymentAmountVal(0);
                        setPaymentNotesInput('');
                      }
                    }}
                    className="min-h-[40px] w-full rounded-xl bg-[#167942] px-3 py-2 text-xs font-bold text-white"
                  >
                    Simpan Pembayaran
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const targetOrder = activePaymentOrderLive;
                      const res = await recordOrderPosPayment(
                        targetOrder.id,
                        paymentAmountVal,
                        paymentMethodInput,
                        paymentNotesInput
                      );
                      if (res.ok) {
                        const updatedOrder =
                          state.orders.find((o) => o.id === targetOrder.id) ?? {
                            ...targetOrder,
                            amountPaidRp: targetOrder.amountPaidRp + paymentAmountVal,
                            paymentStatus:
                              targetOrder.amountPaidRp + paymentAmountVal >= targetOrder.totalBillRp
                                ? ('PAID' as const)
                                : ('PARTIAL' as const),
                          };
                        setPaymentModalOrder(null);
                        setPaymentAmountVal(0);
                        setPaymentNotesInput('');
                        openReceiptModal(updatedOrder);
                      }
                    }}
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#06243A] px-3 py-2 text-xs font-bold text-white"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Bayar &amp; Kirim WA
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#15803D]/30 bg-[var(--success-bg)]/50 p-3 text-xs">
                <span className="font-bold text-[#15803D]">Order ini sudah LUNAS.</span>
                <button
                  type="button"
                  onClick={() => {
                    const target = activePaymentOrderLive;
                    setPaymentModalOrder(null);
                    openReceiptModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#167942] px-3 py-1.5 font-bold text-white"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Kirim Kwitansi WA
                </button>
              </div>
            )}

            {/* Payment Transaction History + Reversal */}
            <div className="space-y-2">
              <div className="text-xs font-bold">
                Riwayat Transaksi Pembayaran ({activePaymentTxs.length})
              </div>
              {activePaymentTxs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-default)] py-4 text-center text-xs text-[var(--text-muted)]">
                  Belum ada transaksi pembayaran tercatat (DP Rp0).
                </div>
              ) : (
                activePaymentTxs.map((tx) => {
                  const isNegative = tx.amountRp < 0 || tx.transactionType === 'REFUND' || tx.transactionType === 'REVERSAL';
                  const alreadyReversed = activePaymentTxs.some((other) => other.reversedTransactionId === tx.id);
                  return (
                    <div
                      key={tx.id}
                      className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge
                              label={PAYMENT_TX_TYPE_LABELS[tx.transactionType]}
                              tone={isNegative ? 'error' : 'success'}
                            />
                            <span className="font-bold">{tx.method}</span>
                            {alreadyReversed && <StatusBadge label="Sudah Direverse" tone="neutral" />}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {formatDateTime(tx.createdAt)} • {tx.actorName}
                          </div>
                          {tx.notes && <div className="text-[11px] text-[var(--text-secondary)]">{tx.notes}</div>}
                        </div>
                        <div className="text-right">
                          <div
                            className={`font-mono-num text-sm font-extrabold ${
                              isNegative ? 'text-[var(--error)]' : 'text-[var(--success)]'
                            }`}
                          >
                            {formatRupiah(tx.amountRp)}
                          </div>
                          {!isNegative && !alreadyReversed && (
                            <button
                              type="button"
                              onClick={() => {
                                setReverseTxId(tx.id);
                                setReverseReason('');
                                setReverseMode('REVERSAL');
                              }}
                              className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[var(--error)] hover:underline"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Reversal / Refund
                            </button>
                          )}
                        </div>
                      </div>

                      {reverseTxId === tx.id && (
                        <div className="space-y-2 rounded-lg border border-[var(--error)]/40 bg-[var(--error-bg)]/40 p-2.5">
                          <div className="flex gap-2">
                            <select
                              value={reverseMode}
                              onChange={(e) => setReverseMode(e.target.value as 'REVERSAL' | 'REFUND')}
                              className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1 text-[11px] font-bold"
                            >
                              <option value="REVERSAL">Reversal (Koreksi Salah Input)</option>
                              <option value="REFUND">Refund ke Pelanggan / Mitra</option>
                            </select>
                          </div>
                          <input
                            type="text"
                            value={reverseReason}
                            onChange={(e) => setReverseReason(e.target.value)}
                            placeholder="Alasan wajib reversal/refund..."
                            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setReverseTxId(null)}
                              className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!reverseReason.trim()) {
                                  showToast('Alasan reversal wajib diisi.', 'warning');
                                  return;
                                }
                                const res = await reverseOrderPayment({
                                  orderId: activePaymentOrderLive.id,
                                  transactionId: tx.id,
                                  reason: reverseReason.trim(),
                                  mode: reverseMode,
                                });
                                if (res.ok) {
                                  setReverseTxId(null);
                                  setReverseReason('');
                                }
                              }}
                              className="rounded-lg bg-[var(--error)] px-3 py-1 text-[11px] font-bold text-white"
                            >
                              Eksekusi {reverseMode}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Edit Shoe Price & Cost Modal */}
      <ModalDialog
        open={Boolean(editShoeTarget)}
        onClose={() => setEditShoeTarget(null)}
        title={`Edit Harga & HPP • ${editShoeTarget?.shoeCode ?? ''}`}
        maxWidthClass="max-w-sm"
      >
        {editShoeTarget && (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold">Harga Layanan POS (Rp)</label>
              <NumericInput
                min={0}
                value={editShoePrice}
                onChange={setEditShoePrice}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Biaya Bahan Langsung / HPP (Rp)</label>
              <NumericInput
                min={0}
                value={editShoeCost}
                onChange={setEditShoeCost}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                void updateShoeFinancials(editShoeTarget.id, editShoePrice, editShoeCost);
                setEditShoeTarget(null);
              }}
              className="min-h-[40px] w-full rounded-xl bg-[var(--primary)] py-2.5 text-xs font-bold text-[var(--text-inverted)]"
            >
              Simpan Perubahan
            </button>
          </div>
        )}
      </ModalDialog>

      {/* Edit Shoe Deadline Modal (Day-Based) */}
      <ModalDialog
        open={Boolean(deadlineTargetShoe)}
        onClose={() => setDeadlineTargetShoe(null)}
        title={`Edit Tenggat Pasang • ${deadlineTargetShoe?.queueCode || deadlineTargetShoe?.shoeCode || ''}`}
        subtitle="Atur tenggat per hari atau tanggal target. Dicatat otomatis ke audit produksi."
        maxWidthClass="max-w-sm"
      >
        {deadlineTargetShoe && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-bold">Tenggat (Hari)</label>
                <NumericInput
                  min={1}
                  max={365}
                  emptyFallback={1}
                  value={deadlineDaysVal}
                  onChange={(days) => {
                    const safeD = Math.max(1, Math.round(days || 1));
                    setDeadlineDaysVal(days);
                    setDeadlineDateVal(formatDateInput(computeDeadlineMillisFromDays(safeD)));
                  }}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Tanggal Target</label>
                <input
                  type="date"
                  value={deadlineDateVal}
                  onChange={(e) => {
                    setDeadlineDateVal(e.target.value);
                    const parsed = parseDeadlineDateInput(e.target.value);
                    setDeadlineDaysVal(diffDaysFromNow(parsed));
                  }}
                  className="font-mono-num w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Alasan Perubahan</label>
              <input
                type="text"
                value={deadlineReason}
                onChange={(e) => setDeadlineReason(e.target.value)}
                placeholder="Contoh: Tambahan request repaint / konfirmasi pelanggan"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = await updateShoeDeadline({
                  shoeId: deadlineTargetShoe.id,
                  deadlineMillis: parseDeadlineDateInput(deadlineDateVal),
                  reason: deadlineReason.trim() || 'Penyesuaian tenggat hari oleh admin/owner',
                });
                if (res.ok) setDeadlineTargetShoe(null);
              }}
              className="min-h-[40px] w-full rounded-xl bg-[var(--primary)] py-2.5 text-xs font-bold text-[var(--text-inverted)]"
            >
              Simpan Tenggat Baru
            </button>
          </div>
        )}
      </ModalDialog>

      {/* Pair Inventory Usage Modal */}
      <ModalDialog
        open={Boolean(usageTargetShoe)}
        onClose={() => setUsageTargetShoe(null)}
        title={`Pemakaian Bahan per Pasang • ${usageTargetShoe?.queueCode || usageTargetShoe?.shoeCode || ''}`}
        subtitle="Stok terpotong atomik 1x; perubahan ke RETURNED/REVERSED mengembalikan stok otomatis."
        maxWidthClass="max-w-lg"
      >
        {usageTargetShoe && (
          <div className="space-y-3.5">
            <div className="space-y-2.5 rounded-xl bg-[var(--surface-secondary)] p-3 text-xs">
              <div className="font-bold">Tambah Pemakaian Bahan</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <select
                    value={usageItemId}
                    onChange={(e) => setUsageItemId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                  >
                    {state.inventoryItems
                      .filter((i) => i.active)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} (Stok: {item.currentStock} {item.unit} • {formatRupiah(item.unitCostRp)})
                        </option>
                      ))}
                  </select>
                </div>
                <NumericInput
                  allowDecimal
                  min={0.1}
                  emptyFallback={1}
                  value={usageQty}
                  onChange={setUsageQty}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                />
                <select
                  value={usageStatus}
                  onChange={(e) => setUsageStatus(e.target.value as PairInventoryUsageStatus)}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                >
                  <option value="CONSUMED">CONSUMED (Masuk HPP)</option>
                  <option value="ISSUED">ISSUED (Diambil Teknisi)</option>
                  <option value="RESERVED">RESERVED (Cadangan)</option>
                </select>
                <input
                  type="text"
                  value={usageNotes}
                  onChange={(e) => setUsageNotes(e.target.value)}
                  placeholder="Catatan bahan..."
                  className="sm:col-span-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    if (!usageItemId) return;
                    void addPairInventoryUsage({
                      shoeId: usageTargetShoe.id,
                      inventoryItemId: usageItemId,
                      quantityUsed: Math.max(0.1, usageQty),
                      status: usageStatus,
                      notes: usageNotes,
                    });
                  }}
                  className="min-h-[38px] rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
                >
                  Catat Bahan
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {usageTargetRecords.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-bold">{u.inventoryItemName}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {u.quantityUsed} {u.unit} • HPP {formatRupiah(u.totalCostRp)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge
                      label={PAIR_INVENTORY_USAGE_LABELS[u.status]}
                      tone={u.status === 'CONSUMED' ? 'success' : u.status === 'RETURNED' || u.status === 'REVERSED' ? 'neutral' : 'info'}
                    />
                    {u.status !== 'CONSUMED' && u.status !== 'RETURNED' && u.status !== 'REVERSED' && (
                      <button
                        type="button"
                        onClick={() => void updatePairInventoryUsageStatus({ usageId: u.id, status: 'CONSUMED' })}
                        className="rounded-lg border border-[var(--success)]/40 bg-[var(--success-bg)] px-2 py-1 text-[10px] font-bold text-[var(--success)]"
                      >
                        Consume
                      </button>
                    )}
                    {u.status !== 'RETURNED' && u.status !== 'REVERSED' && (
                      <button
                        type="button"
                        onClick={() => void updatePairInventoryUsageStatus({ usageId: u.id, status: 'RETURNED' })}
                        className="rounded-lg border border-[var(--error)]/40 px-2 py-1 text-[10px] font-bold text-[var(--error)]"
                      >
                        Return/Reverse
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Thermal Receipt & WhatsApp Modal */}
      <PrintableDocumentModal
        open={Boolean(receiptOrder)}
        onClose={() => {
          setReceiptOrder(null);
          setReceiptShoesOverride(null);
        }}
        title={`Kwitansi POS & WhatsApp • ${receiptOrder?.orderNumber ?? ''}`}
        thermalText={
          receiptOrder
            ? buildPlainTextReceipt(
                receiptOrder,
                receiptShoesOverride ?? state.shoes.filter((s) => s.orderId === receiptOrder.id),
                state.printerSettings,
                activeMember?.displayName ?? 'Kasir'
              )
            : undefined
        }
        printerSettings={state.printerSettings}
      >
        {receiptOrder && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="mx-auto w-full max-w-[320px] rounded-xl border border-slate-300 bg-white p-4 font-mono text-[11px] text-slate-900 shadow-xs">
              {state.printerSettings.showLogo && (
                <div className="mb-2 flex justify-center">
                  <img
                    src="/images/reshoes-receipt-silhouette.png"
                    alt="ReShoes Banjarbaru"
                    className="h-12 object-contain"
                  />
                </div>
              )}
              <pre className="whitespace-pre-wrap break-words leading-relaxed">
                {buildPlainTextReceipt(
                  receiptOrder,
                  receiptShoesOverride ?? state.shoes.filter((s) => s.orderId === receiptOrder.id),
                  state.printerSettings,
                  activeMember?.displayName ?? 'Kasir'
                )}
              </pre>
            </div>

            <div className="no-print space-y-3">
              <div className="text-xs font-bold text-slate-800">
                Pesan Kwitansi WhatsApp ({ORDER_PAYMENT_STATUS_LABELS[receiptOrder.paymentStatus]})
              </div>
              <textarea
                rows={11}
                value={waDraftBody}
                onChange={(e) => setWaDraftBody(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs text-slate-900 outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(waDraftBody);
                      showToast('Kwitansi WA disalin ke clipboard.', 'info');
                    }}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    Salin Teks
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyOrderTrackingLink(receiptOrder.orderNumber)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Salin Link Lacak
                  </button>
                </div>
                {(() => {
                  const norm = normalizePhoneNumber(receiptOrder.customerPhone);
                  if (!norm) {
                    return (
                      <span className="text-xs font-semibold text-red-600">
                        Nomor HP pelanggan belum diisi / tidak valid.
                      </span>
                    );
                  }
                  return (
                    <a
                      href={buildWaMeUrl(norm, waDraftBody)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        recordWhatsAppLog({
                          eventKey: `${receiptOrder.id}_RECEIPT_POS`,
                          orderId: receiptOrder.id,
                          orderNumber: receiptOrder.orderNumber,
                          templateKey: 'RECEIPT_POS',
                          recipientPhone: norm,
                          messageBody: waDraftBody,
                          status: 'OPENED_IN_WHATSAPP',
                          isResend: false,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#167942] px-4 py-2 text-xs font-bold text-white"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Kirim ke WhatsApp
                    </a>
                  );
                })()}
              </div>
            </div>
          </div>
        )}
      </PrintableDocumentModal>

      {/* Delete Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Hapus Order ${deleteTarget?.orderNumber ?? ''}?`}
        maxWidthClass="max-w-sm"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--text-secondary)]">
              Order milik <span className="font-bold">{deleteTarget.partnerName || deleteTarget.customerName}</span> beserta seluruh daftar sepatu dan tahapan kerjanya akan dihapus.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  const idToDelete = deleteTarget.id;
                  setDeleteTarget(null);
                  if (detailOrder?.id === idToDelete) {
                    setDetailOrder(null);
                  }
                  await deleteOrder(idToDelete);
                }}
                className="rounded-xl bg-[var(--error)] px-4 py-2 text-xs font-bold text-white hover:opacity-90"
              >
                Ya, Hapus Order
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      <ShoeQrCodeModal shoe={qrShoe} onClose={() => setQrShoe(null)} printerSettings={state.printerSettings} />
      <ModalDialog
        open={Boolean(confirmDeletePhoto)}
        onClose={() => {
          if (!deletingPhoto) setConfirmDeletePhoto(null);
        }}
        title="Hapus Foto?"
        subtitle={confirmDeletePhoto?.label ?? ''}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--text-secondary)]">
            Foto ini akan dihapus dari Web, Android, dan semua perangkat terhubung. Tindakan ini tidak dapat dibatalkan.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deletingPhoto}
              onClick={() => setConfirmDeletePhoto(null)}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3.5 py-2 font-semibold text-[var(--text-primary)] disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deletingPhoto}
              onClick={() => void handleConfirmDeletePhoto()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {deletingPhoto ? 'Menghapus...' : 'Ya, Hapus'}
            </button>
          </div>
        </div>
      </ModalDialog>

      <FullScreenPhotoModal
        imageUrl={lightbox?.url ?? null}
        photoId={lightbox?.photoId}
        thumbnailUrl={lightbox?.thumbnailUrl}
        mediumUrl={lightbox?.mediumUrl}
        originalUrl={lightbox?.originalUrl}
        caption={lightbox?.caption}
        gallery={lightbox?.gallery}
        activeIndex={lightbox?.galleryIndex}
        onNavigate={(nextIdx) =>
          setLightbox((prev) =>
            prev?.gallery && prev.gallery[nextIdx]
              ? { ...prev.gallery[nextIdx], gallery: prev.gallery, galleryIndex: nextIdx }
              : prev
          )
        }
        canDelete={Boolean(lightbox && (lightbox.recordId || lightbox.photoId) && canDeletePhoto(lightbox.uploadedById))}
        onDelete={
          lightbox && (lightbox.recordId || lightbox.photoId)
            ? async () => {
                const res = await deletePhoto({
                  entityKind: lightbox.entityKind ?? undefined,
                  recordId: lightbox.recordId ?? undefined,
                  photoId: lightbox.photoId ?? undefined,
                });
                return res.ok;
              }
            : undefined
        }
        onClose={() => setLightbox(null)}
      />

      {/* Full Edit Order Modal */}
      <ModalDialog
        open={Boolean(editingOrder)}
        onClose={() => {
          setEditingOrder(null);
          setEditNewShoes([]);
        }}
        title={`Edit Order • ${editingOrder?.orderNumber ?? ''}`}
        subtitle="Perbarui data pelanggan/mitra, tenggat, tambah pasang sepatu baru, maupun detail & harga per pasang"
        maxWidthClass="max-w-3xl"
      >
        {editingOrder && (
          <form onSubmit={(e) => void handleEditOrderSubmit(e)} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditOrderEntityType('CUSTOMER');
                  setEditOrderPartnerId('');
                  setEditOrderPricePending(false);
                }}
                className={`min-h-[38px] rounded-xl border px-3 py-2 font-bold ${
                  editOrderEntityType === 'CUSTOMER'
                    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                    : 'border-[var(--border-default)] bg-[var(--surface-secondary)]'
                }`}
              >
                Customer Retail
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditOrderEntityType('PARTNER');
                  setEditOrderCustomerId('');
                }}
                className={`min-h-[38px] rounded-xl border px-3 py-2 font-bold ${
                  editOrderEntityType === 'PARTNER'
                    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                    : 'border-[var(--border-default)] bg-[var(--surface-secondary)]'
                }`}
              >
                Mitra B2B
              </button>
            </div>

            {editOrderEntityType === 'PARTNER' ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold">Mitra Terdaftar</label>
                  <select
                    value={editOrderPartnerId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      setEditOrderPartnerId(pid);
                      const found = state.partners.find((p) => p.id === pid);
                      if (found) {
                        setEditOrderCustomerName(found.partnerName);
                        setEditOrderCustomerPhone(found.phone ?? '');
                      }
                    }}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                  >
                    <option value="">-- Pilih / Ketik Manual --</option>
                    {state.partners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.partnerName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold">No. Referensi PO Mitra</label>
                  <input
                    type="text"
                    value={editOrderPartnerOrderNumber}
                    onChange={(e) => setEditOrderPartnerOrderNumber(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                  />
                </div>
                <label className="sm:col-span-2 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--brand-gold)]/50 bg-[var(--primary-tint)]/25 p-2.5">
                  <input
                    type="checkbox"
                    checked={editOrderPricePending}
                    disabled={(editingOrder.amountPaidRp ?? 0) > 0}
                    onChange={(e) => {
                      setEditOrderPricePending(e.target.checked);
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--primary)] disabled:opacity-50"
                  />
                  <span className="space-y-0.5">
                    <span className="block font-extrabold text-[var(--text-primary)]">
                      Harga Belum Ditentukan (Khusus Mitra)
                    </span>
                    <span className="block text-[11px] leading-snug text-[var(--text-secondary)]">
                      {(editingOrder.amountPaidRp ?? 0) > 0
                        ? 'Tidak dapat diaktifkan karena pembayaran sudah tercatat pada order ini.'
                        : 'Matikan centang ini lalu isi harga tiap layanan ketika harga sudah disepakati bersama mitra.'}
                    </span>
                  </span>
                </label>
                {!editOrderPricePending && editingOrder.pricePending && (
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--info)]/40 bg-[var(--info-bg)]/50 px-3 py-2 text-[11px]">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Silakan isi harga tiap layanan di bawah, atau isi otomatis sesuai tarif mitra/katalog.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const partnerObj = state.partners.find((p) => p.id === editOrderPartnerId) ?? null;
                        setEditOrderShoes((prev) =>
                          prev.map((row) => {
                            const nextLines = row.serviceLines.map((line) => {
                              const cat = state.catalogItems.find((c) => c.catalogCode === line.serviceCatalogCode);
                              if (!cat) return line;
                              return {
                                ...line,
                                posPriceRp: resolveCatalogPriceForPartner(cat, 'PARTNER', partnerObj),
                              };
                            });
                            return {
                              ...row,
                              serviceLines: nextLines,
                              posPriceRp: nextLines.reduce((sum, l) => sum + Math.max(0, l.posPriceRp), 0),
                            };
                          })
                        );
                        setEditNewShoes((prev) =>
                          prev.map((ns) => {
                            const lines = getShoeServices(ns).map((line) => {
                              const cat = state.catalogItems.find((c) => c.catalogCode === line.serviceCatalogCode);
                              if (!cat) return line;
                              return {
                                ...line,
                                posPriceRp: resolveCatalogPriceForPartner(cat, 'PARTNER', partnerObj),
                              };
                            });
                            return syncShoeWithServices(ns, lines);
                          })
                        );
                      }}
                      className="rounded-lg border border-[var(--primary)]/40 bg-[var(--surface-primary)] px-2.5 py-1 font-bold text-[var(--primary)]"
                    >
                      Isi Harga Mitra Otomatis
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div>
                <label className="mb-1 block font-bold">Customer Terdaftar (Opsional)</label>
                <select
                  value={editOrderCustomerId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setEditOrderCustomerId(cid);
                    const found = state.customers.find((c) => c.id === cid);
                    if (found) {
                      setEditOrderCustomerName(found.name);
                      setEditOrderCustomerPhone(found.phone ?? '');
                    }
                  }}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                >
                  <option value="">-- Ketik Manual --</option>
                  {state.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-bold">
                  {editOrderEntityType === 'PARTNER' ? 'Nama Mitra *' : 'Nama Pelanggan *'}
                </label>
                <input
                  type="text"
                  required
                  value={editOrderCustomerName}
                  onChange={(e) => setEditOrderCustomerName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">No. WhatsApp / HP</label>
                <input
                  type="tel"
                  value={editOrderCustomerPhone}
                  onChange={(e) => setEditOrderCustomerPhone(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Sumber Order</label>
                <select
                  value={editOrderSource}
                  onChange={(e) => setEditOrderSource(e.target.value as OrderSource)}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                >
                  {(Object.keys(ORDER_SOURCE_LABELS) as OrderSource[]).map((src) => (
                    <option key={src} value={src}>
                      {ORDER_SOURCE_LABELS[src]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div>
                <label className="mb-1 block font-bold">Tenggat (Hari)</label>
                <NumericInput
                  min={1}
                  max={365}
                  emptyFallback={1}
                  value={editOrderDeadlineDays}
                  onChange={(days) => {
                    const safeDays = Math.max(1, Math.round(days || 1));
                    setEditOrderDeadlineDays(days);
                    setEditOrderDeadlineDate(formatDateInput(computeDeadlineMillisFromDays(safeDays)));
                  }}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Tanggal Target</label>
                <input
                  type="date"
                  value={editOrderDeadlineDate}
                  onChange={(e) => {
                    setEditOrderDeadlineDate(e.target.value);
                    setEditOrderDeadlineDays(diffDaysFromNow(parseDeadlineDateInput(e.target.value)));
                  }}
                  className="font-mono-num w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Express (Rp)</label>
                <NumericInput
                  min={0}
                  value={editOrderExpressFeeRp}
                  onChange={setEditOrderExpressFeeRp}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Antar (Rp)</label>
                <NumericInput
                  min={0}
                  value={editOrderDeliveryFeeRp}
                  onChange={setEditOrderDeliveryFeeRp}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Diskon (Rp)</label>
                <NumericInput
                  min={0}
                  value={editOrderDiscountRp}
                  onChange={setEditOrderDiscountRp}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-2"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bold">Catatan Order</label>
              <input
                type="text"
                value={editOrderNotes}
                onChange={(e) => setEditOrderNotes(e.target.value)}
                placeholder="Catatan khusus order..."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    Detail Sepatu ({editOrderShoes.length + editNewShoes.length} Pasang)
                    {editNewShoes.length > 0 && (
                      <span className="ml-1.5 rounded-md bg-[var(--success-bg)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--success)]">
                        +{editNewShoes.length} Baru
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={addEditNewShoe}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--primary)]/50 bg-[var(--primary-tint)]/30 px-2.5 py-1 text-[11px] font-bold text-[var(--primary)] hover:opacity-90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Sepatu
                  </button>
                </div>
                <span className="font-mono-num text-[var(--primary)]">
                  Estimasi Tagihan Baru:{' '}
                  {editOrderEntityType === 'PARTNER' && editOrderPricePending
                    ? 'Belum Ditentukan'
                    : formatRupiah(
                        Math.max(
                          0,
                          editOrderShoes.reduce((sum, s) => sum + Math.max(0, s.posPriceRp), 0) +
                            editNewShoes.reduce((sum, s) => sum + Math.max(0, s.posPriceRp), 0) +
                            editOrderExpressFeeRp +
                            editOrderDeliveryFeeRp -
                            editOrderDiscountRp
                        )
                      )}
                </span>
              </div>

              {editOrderShoes.map((s, idx) => {
                const editPartnerObj =
                  editOrderEntityType === 'PARTNER'
                    ? state.partners.find((p) => p.id === editOrderPartnerId) ?? null
                    : null;
                const currentSig = s.serviceLines.map((l) => `${l.serviceCatalogCode}:${l.serviceCode}:${l.templateId ?? ''}`).join('|');
                const servicesChanged = currentSig !== s.initialServiceSig;
                return (
                  <div
                    key={s.id}
                    className="space-y-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-num font-extrabold">
                        {s.shoeCode} • {s.serviceName}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const def = activeCatalogItems[0] ?? defaultCatalogForServiceCode('DEEP_CLEAN');
                          const nextLine = makeServiceLineFromCatalog(def, editOrderEntityType, editPartnerObj, state.templates);
                          updateEditShoeServices(idx, [...s.serviceLines, nextLine]);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--primary)]/40 bg-[var(--primary-tint)]/30 px-2 py-1 text-[11px] font-bold text-[var(--primary)] hover:opacity-90"
                      >
                        <Plus className="h-3 w-3" />
                        Tambah Layanan
                      </button>
                    </div>

                    {/* Editable Service Lines inside POS Order */}
                    <div className="space-y-1.5 rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-primary)] p-2">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        <span>Layanan POS pada Pasang Ini ({s.serviceLines.length})</span>
                        {servicesChanged && (
                          <span className="rounded bg-[var(--warning-bg)] px-1.5 py-0.5 text-[9px] font-extrabold text-[var(--warning)]">
                            Layanan Diubah
                          </span>
                        )}
                      </div>
                      {s.serviceLines.map((line, lineIdx) => (
                        <div key={`${line.serviceCatalogCode}-${lineIdx}`} className="grid grid-cols-1 gap-1.5 sm:grid-cols-12 sm:items-center">
                          <div className="sm:col-span-6">
                            <select
                              value={line.serviceCatalogCode}
                              onChange={(e) => {
                                const cat = state.catalogItems.find((c) => c.catalogCode === e.target.value);
                                if (!cat) return;
                                const rebuilt = makeServiceLineFromCatalog(cat, editOrderEntityType, editPartnerObj, state.templates);
                                const nextLines = s.serviceLines.map((row, ri) =>
                                  ri === lineIdx ? { ...rebuilt, id: row.id } : row
                                );
                                updateEditShoeServices(idx, nextLines);
                              }}
                              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-1.5 text-[11px] font-semibold"
                            >
                              {activeCatalogItems.map((cat) => (
                                <option key={cat.catalogCode} value={cat.catalogCode}>
                                  {cat.displayName} ({getServiceCategoryLabel(cat.workshopServiceCode, state.settings.workflowCategoryLabels)}) —{' '}
                                  {formatRupiah(resolveCatalogPriceForPartner(cat, editOrderEntityType, editPartnerObj))}
                                </option>
                              ))}
                              {!activeCatalogItems.some((cat) => cat.catalogCode === line.serviceCatalogCode) && (
                                <option value={line.serviceCatalogCode}>
                                  {line.catalogDisplayName} ({getServiceCategoryLabel(line.serviceCode, state.settings.workflowCategoryLabels)})
                                </option>
                              )}
                            </select>
                          </div>
                          <div className="sm:col-span-3">
                            {editOrderEntityType === 'PARTNER' && editOrderPricePending ? (
                              <div className="flex h-[28px] items-center rounded-lg border border-dashed border-[var(--brand-gold)]/60 bg-[var(--brand-gold)]/10 px-2 text-[10px] font-bold text-[var(--brand-gold)]">
                                Belum Ditentukan
                              </div>
                            ) : (
                              <NumericInput
                                min={0}
                                value={line.posPriceRp}
                                onChange={(val) => {
                                  const nextLines = s.serviceLines.map((row, ri) =>
                                    ri === lineIdx ? { ...row, posPriceRp: val } : row
                                  );
                                  updateEditShoeServices(idx, nextLines);
                                }}
                                className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-1 text-[11px]"
                                placeholder="Harga Rp"
                              />
                            )}
                          </div>
                          <div className="sm:col-span-2">
                            <NumericInput
                              min={0}
                              value={line.directMaterialCostRp}
                              onChange={(val) => {
                                const nextLines = s.serviceLines.map((row, ri) =>
                                  ri === lineIdx ? { ...row, directMaterialCostRp: val } : row
                                );
                                updateEditShoeServices(idx, nextLines);
                              }}
                              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-1 text-[11px]"
                              placeholder="HPP"
                            />
                          </div>
                          <div className="flex justify-end sm:col-span-1">
                            {s.serviceLines.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextLines = s.serviceLines.filter((_, ri) => ri !== lineIdx);
                                  updateEditShoeServices(idx, nextLines);
                                }}
                                className="rounded-lg p-1 text-[var(--error)] hover:bg-[var(--error-bg)]"
                                title="Hapus layanan"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}

                      {servicesChanged && (
                        <label className="mt-1 flex items-center gap-2 rounded-lg bg-[var(--warning-bg)]/45 px-2 py-1.5 text-[11px] font-semibold text-[var(--text-primary)]">
                          <input
                            type="checkbox"
                            checked={s.regenerateStages}
                            onChange={(e) =>
                              setEditOrderShoes((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, regenerateStages: e.target.checked } : row))
                              )
                            }
                            className="h-3.5 w-3.5 rounded"
                          />
                          <span>
                            Perbarui otomatis tahapan antrean yang belum <strong>QC Approved</strong> (tahap yang sudah Approved tetap aman)
                          </span>
                        </label>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Merk *</label>
                        <input
                          type="text"
                          required
                          value={s.brand}
                          onChange={(e) =>
                            setEditOrderShoes((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, brand: e.target.value } : row))
                            )
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Model</label>
                        <input
                          type="text"
                          value={s.model ?? ''}
                          onChange={(e) =>
                            setEditOrderShoes((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, model: e.target.value } : row))
                            )
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Warna</label>
                        <input
                          type="text"
                          value={s.color ?? ''}
                          onChange={(e) =>
                            setEditOrderShoes((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, color: e.target.value } : row))
                            )
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Material</label>
                        <input
                          type="text"
                          value={s.material ?? ''}
                          onChange={(e) =>
                            setEditOrderShoes((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, material: e.target.value } : row))
                            )
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Total Harga POS (Rp)</label>
                        <NumericInput
                          min={0}
                          value={s.posPriceRp}
                          onChange={(val) =>
                            setEditOrderShoes((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, posPriceRp: val } : row))
                            )
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Total HPP Bahan (Rp)</label>
                        <NumericInput
                          min={0}
                          value={s.directMaterialCostRp}
                          onChange={(val) =>
                            setEditOrderShoes((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, directMaterialCostRp: val } : row))
                            )
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Catatan Kondisi Awal</label>
                        <input
                          type="text"
                          value={s.initialConditionNotes ?? ''}
                          onChange={(e) =>
                            setEditOrderShoes((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, initialConditionNotes: e.target.value } : row
                              )
                            )
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
              {editNewShoes.map((ns, newIdx) => {
                const editPartnerObj =
                  editOrderEntityType === 'PARTNER'
                    ? state.partners.find((p) => p.id === editOrderPartnerId) ?? null
                    : null;
                const lines = getShoeServices(ns);
                return (
                  <div
                    key={`edit-new-${newIdx}`}
                    className="space-y-2.5 rounded-xl border-2 border-dashed border-[var(--primary)]/50 bg-[var(--primary-tint)]/15 p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-[var(--primary)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--text-inverted)]">
                          SEPATU BARU #{newIdx + 1}
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {ns.catalogDisplayName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const existingCodes = new Set(lines.map((l) => l.serviceCatalogCode));
                            const nextCat =
                              activeCatalogItems.find((c) => !existingCodes.has(c.catalogCode)) ??
                              activeCatalogItems[0] ??
                              defaultCatalogForServiceCode('REGLUE');
                            const newLine = makeServiceLineFromCatalog(
                              nextCat,
                              editOrderEntityType,
                              editPartnerObj,
                              state.templates
                            );
                            updateEditNewShoeServices(newIdx, [...lines, newLine]);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--primary)]/40 bg-[var(--surface-primary)] px-2 py-1 text-[11px] font-bold text-[var(--primary)]"
                        >
                          <Plus className="h-3 w-3" />
                          Tambah Layanan
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditNewShoes((prev) => prev.filter((_, i) => i !== newIdx))}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--error)]/40 bg-[var(--error-bg)] px-2 py-1 text-[11px] font-bold text-[var(--error)]"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5 rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-primary)] p-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        Layanan POS ({lines.length})
                      </div>
                      {lines.map((line, lineIdx) => (
                        <div key={`${line.serviceCatalogCode}-${lineIdx}`} className="grid grid-cols-1 gap-1.5 sm:grid-cols-12 sm:items-center">
                          <div className="sm:col-span-6">
                            <select
                              value={line.serviceCatalogCode}
                              onChange={(e) => {
                                const cat = state.catalogItems.find((c) => c.catalogCode === e.target.value);
                                if (!cat) return;
                                const rebuilt = makeServiceLineFromCatalog(cat, editOrderEntityType, editPartnerObj, state.templates);
                                const nextLines = lines.map((row, ri) =>
                                  ri === lineIdx ? { ...rebuilt, id: row.id } : row
                                );
                                updateEditNewShoeServices(newIdx, nextLines);
                              }}
                              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-1.5 text-[11px] font-semibold"
                            >
                              {activeCatalogItems.map((cat) => (
                                <option key={cat.catalogCode} value={cat.catalogCode}>
                                  {cat.displayName} ({getServiceCategoryLabel(cat.workshopServiceCode, state.settings.workflowCategoryLabels)}) —{' '}
                                  {formatRupiah(resolveCatalogPriceForPartner(cat, editOrderEntityType, editPartnerObj))}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-3">
                            {editOrderEntityType === 'PARTNER' && editOrderPricePending ? (
                              <div className="flex h-[28px] items-center rounded-lg border border-dashed border-[var(--brand-gold)]/60 bg-[var(--brand-gold)]/10 px-2 text-[10px] font-bold text-[var(--brand-gold)]">
                                Belum Ditentukan
                              </div>
                            ) : (
                              <NumericInput
                                min={0}
                                value={line.posPriceRp}
                                onChange={(val) => {
                                  const nextLines = lines.map((row, ri) =>
                                    ri === lineIdx ? { ...row, posPriceRp: val } : row
                                  );
                                  updateEditNewShoeServices(newIdx, nextLines);
                                }}
                                className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-1 text-[11px]"
                                placeholder="Harga Rp"
                              />
                            )}
                          </div>
                          <div className="sm:col-span-2">
                            <NumericInput
                              min={0}
                              value={line.directMaterialCostRp}
                              onChange={(val) => {
                                const nextLines = lines.map((row, ri) =>
                                  ri === lineIdx ? { ...row, directMaterialCostRp: val } : row
                                );
                                updateEditNewShoeServices(newIdx, nextLines);
                              }}
                              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-1 text-[11px]"
                              placeholder="HPP"
                            />
                          </div>
                          <div className="flex justify-end sm:col-span-1">
                            {lines.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextLines = lines.filter((_, ri) => ri !== lineIdx);
                                  updateEditNewShoeServices(newIdx, nextLines);
                                }}
                                className="rounded-lg p-1 text-[var(--error)] hover:bg-[var(--error-bg)]"
                                title="Hapus layanan"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Merk *</label>
                        <input
                          type="text"
                          required
                          value={ns.brand}
                          placeholder="Nike / Adidas / NB"
                          onChange={(e) =>
                            setEditNewShoes((prev) =>
                              prev.map((row, i) => (i === newIdx ? { ...row, brand: e.target.value } : row))
                            )
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Model</label>
                        <input
                          type="text"
                          value={ns.model}
                          placeholder="Air Force 1 / Samba"
                          onChange={(e) =>
                            setEditNewShoes((prev) =>
                              prev.map((row, i) => (i === newIdx ? { ...row, model: e.target.value } : row))
                            )
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Warna</label>
                        <input
                          type="text"
                          value={ns.color}
                          placeholder="Putih / Hitam"
                          onChange={(e) =>
                            setEditNewShoes((prev) =>
                              prev.map((row, i) => (i === newIdx ? { ...row, color: e.target.value } : row))
                            )
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Material</label>
                        <input
                          type="text"
                          value={ns.material}
                          placeholder="Canvas / Suede / Leather"
                          onChange={(e) =>
                            setEditNewShoes((prev) =>
                              prev.map((row, i) => (i === newIdx ? { ...row, material: e.target.value } : row))
                            )
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Total Harga POS (Rp)</label>
                        <div className="font-mono-num rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-secondary)] px-2.5 py-1.5 font-extrabold text-[var(--primary)]">
                          {formatRupiah(ns.posPriceRp)}
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Total HPP Bahan (Rp)</label>
                        <div className="font-mono-num rounded-lg border border-[var(--divider-subtle)] bg-[var(--surface-secondary)] px-2.5 py-1.5 font-semibold">
                          {formatRupiah(ns.directMaterialCostRp)}
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold">Catatan Kondisi Awal</label>
                        <input
                          type="text"
                          value={ns.initialConditionNotes}
                          placeholder="Noda membandel / sol menguning..."
                          onChange={(e) =>
                            setEditNewShoes((prev) =>
                              prev.map((row, i) =>
                                i === newIdx ? { ...row, initialConditionNotes: e.target.value } : row
                              )
                            )
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={addEditNewShoe}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--primary)]/50 bg-[var(--surface-secondary)] py-2 text-xs font-bold text-[var(--primary)] hover:bg-[var(--primary-tint)]/20"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Pasang Sepatu ke Order Ini
              </button>

              {(() => {
                const newBill = Math.max(
                  0,
                  editOrderShoes.reduce((sum, s) => sum + Math.max(0, s.posPriceRp), 0) +
                    editNewShoes.reduce((sum, s) => sum + Math.max(0, s.posPriceRp), 0) +
                    editOrderExpressFeeRp +
                    editOrderDeliveryFeeRp -
                    editOrderDiscountRp
                );
                const alreadyPaid = editingOrder.amountPaidRp ?? 0;
                if (newBill < alreadyPaid) {
                  return (
                    <div className="rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-3 py-2 text-[11px] font-bold text-[var(--error)]">
                      Perhatian: Estimasi tagihan baru ({formatRupiah(newBill)}) lebih kecil daripada dana sudah dibayar ({formatRupiah(alreadyPaid)}).
                    </div>
                  );
                }
                return null;
              })()}
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--divider-subtle)] pt-3">
              <button
                type="button"
                onClick={() => {
                  setEditingOrder(null);
                  setEditNewShoes([]);
                }}
                className="min-h-[38px] rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingOrderEdit}
                className="min-h-[38px] rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-60"
              >
                {savingOrderEdit ? 'Menyimpan...' : 'Simpan Perubahan Order'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Edit / Add / Remove Shoe Stages Modal */}
      <ModalDialog
        open={Boolean(stageModalShoe)}
        onClose={() => setStageModalShoe(null)}
        title={`Atur Tahapan Sepatu • ${stageModalShoe?.queueCode || stageModalShoe?.shoeCode || ''}`}
        subtitle="Atur ulang upah (nominal atau % harga), estimasi, urutan, atau tambah/hapus tahapan"
        maxWidthClass="max-w-2xl"
      >
        {stageModalShoe && (
          <form onSubmit={(e) => void handleSaveShoeStages(e)} className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
              <div>
                <div className="font-bold">
                  {stageModalShoe.brand} {stageModalShoe.model} ({stageDrafts.length} Tahap)
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Harga Sepatu:{' '}
                  <strong className="font-mono-num text-[var(--text-primary)]">
                    {formatRupiah(stageModalShoe.posPriceRp)}
                  </strong>
                  {' • '}Total Upah Tahapan:{' '}
                  <strong className="font-mono-num text-[var(--success)]">
                    {formatRupiah(stageDrafts.reduce((sum, s) => sum + (s.wageSnapshotRp || 0), 0))}
                  </strong>
                </div>
              </div>
              <button
                type="button"
                onClick={addDraftShoeStage}
                className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg bg-[var(--primary)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-inverted)]"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Tahap
              </button>
            </div>

            <div className="space-y-2.5">
              {stageDrafts.map((st, idx) => {
                const renderWageConfigurator = () => (
                  <div className="space-y-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[var(--text-secondary)]">Metode Upah Teknisi</span>
                      <div className="inline-flex overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] p-0.5 text-[10px] font-bold">
                        <button
                          type="button"
                          onClick={() =>
                            setStageDrafts((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, wageMode: 'FIXED_AMOUNT', wageDirty: true }
                                  : row
                              )
                            )
                          }
                          className={`rounded-md px-2.5 py-1 transition-colors ${
                            st.wageMode === 'FIXED_AMOUNT'
                              ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          Nominal (Rp)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setStageDrafts((prev) =>
                              prev.map((row, i) => {
                                if (i !== idx) return row;
                                const nextBase =
                                  row.basePriceRp > 0
                                    ? row.basePriceRp
                                    : Math.max(0, Math.round(stageModalShoe.posPriceRp ?? 0));
                                const nextPct =
                                  row.wageMode === 'PERCENT_OF_PRICE'
                                    ? row.wagePercent
                                    : nextBase > 0
                                      ? Math.round((row.wageSnapshotRp / nextBase) * 10000) / 100
                                      : row.wagePercent;
                                const computedRp = Math.max(0, Math.round((nextBase * nextPct) / 100));
                                return {
                                  ...row,
                                  wageMode: 'PERCENT_OF_PRICE',
                                  basePriceRp: nextBase,
                                  wagePercent: nextPct,
                                  wageSnapshotRp: computedRp,
                                  wageDirty: true,
                                };
                              })
                            )
                          }
                          className={`rounded-md px-2.5 py-1 transition-colors ${
                            st.wageMode === 'PERCENT_OF_PRICE'
                              ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          Persentase (%)
                        </button>
                      </div>
                    </div>

                    {st.wageMode === 'FIXED_AMOUNT' ? (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:items-end">
                        <div>
                          <label className="mb-1 block text-[11px] font-bold">Nominal Upah (Rp)</label>
                          <NumericInput
                            min={0}
                            emptyFallback={0}
                            value={st.wageSnapshotRp}
                            onChange={(val) =>
                              setStageDrafts((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? {
                                        ...row,
                                        wageSnapshotRp: val,
                                        wagePercent:
                                          row.basePriceRp > 0
                                            ? Math.round((val / row.basePriceRp) * 10000) / 100
                                            : row.wagePercent,
                                        wageDirty: true,
                                      }
                                    : row
                                )
                              )
                            }
                            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5"
                          />
                        </div>
                        <div className="pb-1.5 text-[11px] text-[var(--text-muted)]">
                          {st.basePriceRp > 0 ? (
                            <>
                              Setara{' '}
                              <strong className="font-mono-num text-[var(--text-primary)]">
                                {Math.round((st.wageSnapshotRp / st.basePriceRp) * 10000) / 100}%
                              </strong>{' '}
                              dari harga {formatRupiah(st.basePriceRp)}
                            </>
                          ) : (
                            'Menggunakan tarif nominal tetap'
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[11px] font-bold">Persentase Upah (%)</label>
                            <NumericInput
                              min={0}
                              max={100}
                              allowDecimal
                              emptyFallback={0}
                              value={st.wagePercent}
                              onChange={(val) =>
                                setStageDrafts((prev) =>
                                  prev.map((row, i) => {
                                    if (i !== idx) return row;
                                    const clamped = Math.max(0, Math.min(100, val));
                                    return {
                                      ...row,
                                      wagePercent: clamped,
                                      wageSnapshotRp: Math.max(0, Math.round((row.basePriceRp * clamped) / 100)),
                                      wageDirty: true,
                                    };
                                  })
                                )
                              }
                              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-bold">Harga Dasar Layanan (Rp)</label>
                            <NumericInput
                              min={0}
                              emptyFallback={0}
                              value={st.basePriceRp}
                              onChange={(val) =>
                                setStageDrafts((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          basePriceRp: val,
                                          wageSnapshotRp: Math.max(0, Math.round((val * row.wagePercent) / 100)),
                                          wageDirty: true,
                                        }
                                      : row
                                  )
                                )
                              }
                              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5"
                            />
                          </div>
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Hasil perhitungan:{' '}
                          <strong className="font-mono-num text-[var(--success)]">
                            {formatRupiah(st.wageSnapshotRp)}
                          </strong>{' '}
                          <span className="text-[var(--text-muted)]">
                            ({st.wagePercent}% × {formatRupiah(st.basePriceRp)})
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );

                return (
                  <div
                    key={st.keyId}
                    className={`space-y-2 rounded-xl border p-3 ${
                      st.lockedApproved
                        ? 'border-[var(--success)]/40 bg-[var(--success-bg)]/25'
                        : 'border-[var(--border-default)] bg-[var(--surface-secondary)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-num rounded-md bg-[var(--primary)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--text-inverted)]">
                          Tahap #{idx + 1}
                        </span>
                        <StatusBadge
                          label={st.lockedApproved ? 'Selesai QC · Payroll' : ASSIGNMENT_STATUS_LABELS[st.status]}
                          tone={st.lockedApproved ? 'success' : 'info'}
                        />
                        {st.lockedApproved && st.wageDirty && (
                          <StatusBadge label="Diubah" tone="warning" />
                        )}
                      </div>
                      {st.lockedApproved ? (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--success)]">
                            <Lock className="h-3 w-3" />
                            Tersinkron Payroll
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setStageDrafts((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, editingWage: !row.editingWage } : row
                                )
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1 text-[10px] font-bold text-[var(--text-primary)] hover:border-[var(--primary)]"
                          >
                            <Edit3 className="h-3 w-3" />
                            {st.editingWage ? 'Tutup Edit' : 'Edit Upah'}
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0 || Boolean(stageDrafts[idx - 1]?.lockedApproved)}
                            onClick={() => moveEditableStage(idx, -1)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] disabled:opacity-35"
                            title="Naikkan urutan"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === stageDrafts.length - 1 || Boolean(stageDrafts[idx + 1]?.lockedApproved)}
                            onClick={() => moveEditableStage(idx, 1)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] disabled:opacity-35"
                            title="Turunkan urutan"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={stageDrafts.length <= 1}
                            onClick={() => removeDraftStage(idx)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--error)]/30 bg-[var(--surface-primary)] text-[var(--error)] disabled:opacity-35"
                            title="Hapus tahap"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {st.lockedApproved ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-bold">
                            {st.stageName} ({SERVICE_CODE_LABELS[st.serviceCode]})
                          </span>
                          <span className="font-mono-num font-bold text-[var(--success)]">
                            {formatRupiah(st.wageSnapshotRp)}
                            <span className="ml-1 font-normal text-[var(--text-secondary)]">
                              ({st.wageMode === 'PERCENT_OF_PRICE' ? `${st.wagePercent}%` : 'Nominal'})
                            </span>
                            {' • '}
                            {st.estimatedMinutes} mnt
                          </span>
                        </div>
                        {st.editingWage && (
                          <div className="space-y-2 pt-1">
                            {renderWageConfigurator()}
                            <div className="flex flex-wrap items-end justify-between gap-2">
                              <div className="w-36">
                                <label className="mb-1 block text-[11px] font-bold">Estimasi (Menit)</label>
                                <NumericInput
                                  min={5}
                                  emptyFallback={15}
                                  value={st.estimatedMinutes}
                                  onChange={(val) =>
                                    setStageDrafts((prev) =>
                                      prev.map((row, i) => (i === idx ? { ...row, estimatedMinutes: val } : row))
                                    )
                                  }
                                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                                />
                              </div>
                              <p className="flex-1 text-[10px] leading-snug text-[var(--text-secondary)]">
                                Simpan perubahan di bawah untuk otomatis menyinkronkan upah teknisi &amp; total Payroll terkait.
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-[11px] font-bold">Nama Tahap</label>
                            <input
                              type="text"
                              required
                              value={st.stageName}
                              onChange={(e) =>
                                setStageDrafts((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, stageName: e.target.value } : row))
                                )
                              }
                              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-bold">Estimasi (Menit)</label>
                            <NumericInput
                              min={5}
                              emptyFallback={15}
                              value={st.estimatedMinutes}
                              onChange={(val) =>
                                setStageDrafts((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, estimatedMinutes: val } : row))
                                )
                              }
                              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                            />
                          </div>
                        </div>

                        {renderWageConfigurator()}

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-bold">Kategori Antrean Layanan</label>
                          <select
                            value={st.serviceCode}
                            onChange={(e) => {
                              const nextSc = e.target.value as ServiceCode;
                              setStageDrafts((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, serviceCode: nextSc, requiredSkill: nextSc } : row
                                )
                              );
                            }}
                            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                          >
                            {(Object.keys(SERVICE_CODE_LABELS) as ServiceCode[]).map((sc) => (
                              <option key={sc} value={sc}>
                                {SERVICE_CODE_LABELS[sc]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-bold">Skill Wajib Teknisi</label>
                          <select
                            value={st.requiredSkill}
                            onChange={(e) =>
                              setStageDrafts((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, requiredSkill: e.target.value as ServiceCode } : row
                                )
                              )
                            }
                            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                          >
                            {(Object.keys(SERVICE_CODE_LABELS) as ServiceCode[]).map((sc) => (
                              <option key={sc} value={sc}>
                                {SERVICE_CODE_LABELS[sc]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-3 pt-1">
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={st.requireQc}
                            onChange={(e) =>
                              setStageDrafts((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, requireQc: e.target.checked } : row))
                              )
                            }
                          />
                          Wajib QC
                        </label>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={st.requirePhotoBefore}
                            onChange={(e) =>
                              setStageDrafts((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, requirePhotoBefore: e.target.checked } : row
                                )
                              )
                            }
                          />
                          Foto Before
                        </label>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={st.requirePhotoProcess}
                            onChange={(e) =>
                              setStageDrafts((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, requirePhotoProcess: e.target.checked } : row
                                )
                              )
                            }
                          />
                          Foto Proses
                        </label>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={st.requirePhotoAfter}
                            onChange={(e) =>
                              setStageDrafts((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, requirePhotoAfter: e.target.checked } : row
                                )
                              )
                            }
                          />
                          Foto After
                        </label>
                      </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--divider-subtle)] pt-3">
              <button
                type="button"
                onClick={() => setStageModalShoe(null)}
                className="min-h-[38px] rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingShoeStages}
                className="min-h-[38px] rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-60"
              >
                {savingShoeStages ? 'Menyimpan...' : 'Simpan & Sinkronkan Tahapan'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Order Detail Modal (opened from Desktop Table) */}
      <ModalDialog
        open={Boolean(detailOrder)}
        onClose={() => setDetailOrder(null)}
        title={`Detail Order • ${detailOrder?.orderNumber ?? ''}`}
        subtitle={
          detailOrder
            ? `${detailOrder.partnerName || detailOrder.customerName} • ${detailOrder.totalShoes} pasang`
            : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {detailOrder && (() => {
          const liveOrder = state.orders.find((o) => o.id === detailOrder.id) ?? detailOrder;
          const shoes = state.shoes.filter((s) => s.orderId === liveOrder.id);
          const photos = state.orderPhotos.filter((p) => p.orderId === liveOrder.id);
          return (
            <div className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-[var(--surface-secondary)] p-3 sm:grid-cols-3">
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">Pelanggan / Mitra</div>
                  <div className="font-bold">{liveOrder.partnerName || liveOrder.customerName}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">Total Tagihan</div>
                  <div className="font-mono-num font-extrabold">
                    {liveOrder.pricePending ? (
                      <span className="text-[var(--brand-gold)]">Belum Ditentukan</span>
                    ) : (
                      formatRupiah(liveOrder.totalBillRp)
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">Dibayar / Sisa</div>
                  <div className="font-mono-num font-bold">
                    {liveOrder.pricePending ? (
                      <span className="text-[var(--text-muted)]">Menunggu harga mitra</span>
                    ) : (
                      <>
                        {formatRupiah(liveOrder.amountPaidRp)} /{' '}
                        <span className="text-[var(--error)]">
                          {formatRupiah(Math.max(0, liveOrder.totalBillRp - liveOrder.amountPaidRp))}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {(() => {
                const normPhone = normalizePhoneNumber(liveOrder.customerPhone);
                const statusWaBody = buildOrderStatusWhatsAppBody(liveOrder, shoes);
                const trackingUrl = buildOrderTrackingUrl(liveOrder.orderNumber);
                return (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5">
                    <button
                      type="button"
                      onClick={() => void copyOrderTrackingLink(liveOrder.orderNumber)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--surface-tertiary)]"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Salin Link Lacak
                    </button>
                    <a
                      href={trackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-tertiary)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Lihat Halaman
                    </a>
                    <button
                      type="button"
                      onClick={() => handleExportOrderProductionPdf(liveOrder)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--primary)]/35 bg-[var(--primary-tint)]/20 px-3 py-1.5 text-xs font-bold text-[var(--primary)] hover:bg-[var(--primary-tint)]/35"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      PDF Pengerjaan & Upah
                    </button>
                    {normPhone ? (
                      <a
                        href={buildWaMeUrl(normPhone, statusWaBody)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          recordWhatsAppLog({
                            eventKey: `${liveOrder.id}_TRACKING_STATUS_${Date.now()}`,
                            orderId: liveOrder.id,
                            orderNumber: liveOrder.orderNumber,
                            templateKey: 'RECEIPT_POS',
                            recipientPhone: normPhone,
                            messageBody: statusWaBody,
                            status: 'OPENED_IN_WHATSAPP',
                            isResend: true,
                          })
                        }
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#167942] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#126235]"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Kirim Status WA
                      </a>
                    ) : (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        No. WA belum tersedia untuk kirim status otomatis.
                      </span>
                    )}
                    {!liveOrder.archived && (
                      <button
                        type="button"
                        onClick={() => openEditOrderModal(liveOrder)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-tertiary)]"
                      >
                        <Edit3 className="h-3.5 w-3.5 text-[var(--primary)]" />
                        Edit Order
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(liveOrder)}
                      className="ml-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-3 py-1.5 text-xs font-bold text-[var(--error)] hover:opacity-90"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus Order
                    </button>
                  </div>
                );
              })()}

              <div className="space-y-2">
                {shoes.map((shoe) => {
                  const sBadge = getStatusToneAndLabel(shoe.status);
                  return (
                    <div
                      key={shoe.id}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--border-default)] p-2.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {shoe.queueCode && <StatusBadge label={shoe.queueCode} tone="gold" />}
                          <span className="font-mono-num font-extrabold">{shoe.shoeCode}</span>
                          <StatusBadge label={sBadge.label} tone={sBadge.tone} />
                          <LiveDeadlineBadge
                            deadlineMillis={shoe.deadlineMillis}
                            queueStatus={shoe.queueStatus}
                            warningHours={state.settings.deadlineWarningHours}
                            nearHours={state.settings.deadlineNearHours}
                            criticalHours={state.settings.deadlineCriticalHours}
                            isCompleted={shoe.status === 'COMPLETED'}
                            slaIncludeHoldTime={state.settings.slaIncludeHoldTime}
                          />
                        </div>
                        <div className="font-semibold">
                          {shoe.brand} {shoe.model} • {shoe.serviceName}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Tahap {shoe.currentStageIndex}/{shoe.totalStages} • Harga{' '}
                          {liveOrder.pricePending || shoe.pricePending ? 'Belum Ditentukan' : formatRupiah(shoe.posPriceRp)}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setQrShoe(shoe)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-default)] px-2 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          QR
                        </button>
                        {!shoe.archived && (
                          <button
                            type="button"
                            onClick={() => openStageEditorModal(shoe)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-default)] px-2 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
                          >
                            <Layers className="h-3.5 w-3.5" />
                            Tahap
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {(() => {
                const shoeIdSet = new Set(shoes.map((s) => s.id));
                const orderWorkPhotos = state.workPhotos.filter(
                  (wp) => wp.shoeId && shoeIdSet.has(wp.shoeId)
                );
                const totalPhotos = photos.length + orderWorkPhotos.length;
                const validShoeId = shoeIdSet.has(detailPhotoShoeId) ? detailPhotoShoeId : '';
                const orderGallery: LightboxGalleryItem[] = [
                  ...photos.map((ph) => ({
                    url: ph.originalUrl || ph.mediumUrl || ph.thumbnailUrl || ph.imageDataUrl,
                    photoId: ph.photoId ?? ph.id,
                    recordId: ph.id,
                    entityKind: 'ORDER_PHOTO' as const,
                    uploadedById: ph.uploadedById,
                    thumbnailUrl: ph.thumbnailUrl,
                    mediumUrl: ph.mediumUrl,
                    originalUrl: ph.originalUrl,
                    caption: `${liveOrder.orderNumber} • ${ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}${ph.uploadedByName ? ` • oleh ${ph.uploadedByName}` : ''}`,
                  })),
                  ...orderWorkPhotos.map((wp) => ({
                    url: wp.originalUrl || wp.mediumUrl || wp.thumbnailUrl || wp.imageDataUrl,
                    photoId: wp.photoId ?? wp.id,
                    recordId: wp.id,
                    entityKind: 'WORK_PHOTO' as const,
                    uploadedById: wp.uploadedById,
                    thumbnailUrl: wp.thumbnailUrl,
                    mediumUrl: wp.mediumUrl,
                    originalUrl: wp.originalUrl,
                    caption: `${wp.shoeCode || liveOrder.orderNumber} • ${wp.photoType}${wp.uploadedByName ? ` • oleh ${wp.uploadedByName}` : ''}`,
                  })),
                ];
                return (
                  <div className="space-y-2.5 border-t border-[var(--divider-subtle)] pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        Dokumentasi Foto ({totalPhotos})
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {shoes.length > 1 && (
                          <select
                            value={validShoeId}
                            onChange={(e) => setDetailPhotoShoeId(e.target.value)}
                            aria-label="Pilih Sepatu untuk Foto"
                            className="min-h-[34px] rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 text-[11px] font-semibold outline-none"
                          >
                            <option value="">Semua Sepatu</option>
                            {shoes.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.shoeCode} · {s.brand}
                              </option>
                            ))}
                          </select>
                        )}
                        <select
                          value={orderPhotoDocType}
                          onChange={(e) => setOrderPhotoDocType(e.target.value as OrderPhotoDocType)}
                          aria-label="Kategori Foto Order Detail"
                          className="min-h-[34px] rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 text-[11px] font-semibold outline-none"
                        >
                          <option value="INITIAL_CONDITION">Foto Awal</option>
                          <option value="DAMAGE_DETAIL">Foto Kerusakan</option>
                          <option value="PROCESS">Foto Proses</option>
                          <option value="FINAL_RESULT">Foto Hasil</option>
                        </select>
                        <label
                          className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-inverted)] hover:bg-[var(--primary-hover)] ${
                            uploadingOrderPhotoId === liveOrder.id ? 'pointer-events-none opacity-60' : ''
                          }`}
                        >
                          {uploadingOrderPhotoId === liveOrder.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Camera className="h-3.5 w-3.5" />
                          )}
                          <span>{uploadingOrderPhotoId === liveOrder.id ? 'Mengunggah...' : 'Tambah Foto'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            disabled={uploadingOrderPhotoId === liveOrder.id}
                            className="hidden"
                            onChange={async (e) => {
                              const files = Array.from(e.target.files ?? []);
                              if (files.length > 0) {
                                await handleExistingOrderPhotoUpload(
                                  liveOrder.id,
                                  files,
                                  orderPhotoDocType,
                                  validShoeId || null
                                );
                              }
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    {totalPhotos === 0 ? (
                      <div className="rounded-xl border border-dashed border-[var(--border-default)] py-5 text-center text-[11px] text-[var(--text-muted)]">
                        Belum ada foto pada order ini. Tekan &ldquo;Tambah Foto&rdquo; untuk mengunggah (bisa pilih banyak sekaligus).
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                        {photos.map((ph, idx) => (
                          <div
                            key={`op_${ph.id}`}
                            className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--border-default)]"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setLightbox({
                                  ...orderGallery[idx],
                                  gallery: orderGallery,
                                  galleryIndex: idx,
                                })
                              }
                              aria-label={`Lihat foto ${ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? 'Dokumentasi'} layar penuh`}
                              title={ph.uploadedByName ? `Diunggah oleh ${ph.uploadedByName}` : undefined}
                              className="block h-full w-full cursor-zoom-in"
                            >
                              <SmartMediaImage
                                photoId={ph.photoId ?? ph.id}
                                src={ph.imageDataUrl}
                                thumbnailUrl={ph.thumbnailUrl}
                                mediumUrl={ph.mediumUrl}
                                originalUrl={ph.originalUrl}
                                variant="MEDIUM"
                                uploadStatus={ph.uploadStatus}
                                alt={ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? 'Dokumentasi'}
                                className="h-full w-full object-cover"
                              />
                            </button>
                            {canDeletePhoto(ph.uploadedById) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeletePhoto({
                                    entityKind: 'ORDER_PHOTO',
                                    recordId: ph.id,
                                    photoId: ph.photoId ?? ph.id,
                                    label: `${liveOrder.orderNumber} • ${ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}`,
                                  });
                                }}
                                aria-label="Hapus foto"
                                title="Hapus foto"
                                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-rose-600/90 text-white shadow-sm hover:bg-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <span className="pointer-events-none absolute bottom-1 left-1 max-w-[90%] truncate rounded bg-black/75 px-1 py-0.5 text-[9px] font-bold text-white">
                              {ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}
                            </span>
                          </div>
                        ))}
                        {orderWorkPhotos.map((wp, idx) => (
                          <div
                            key={`wp_${wp.id}`}
                            className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--border-default)]"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                const gIdx = photos.length + idx;
                                setLightbox({
                                  ...orderGallery[gIdx],
                                  gallery: orderGallery,
                                  galleryIndex: gIdx,
                                });
                              }}
                              aria-label={`Lihat foto kerja ${wp.photoType} layar penuh`}
                              title={wp.uploadedByName ? `Diunggah oleh ${wp.uploadedByName}` : undefined}
                              className="block h-full w-full cursor-zoom-in"
                            >
                              <SmartMediaImage
                                photoId={wp.photoId ?? wp.id}
                                src={wp.imageDataUrl}
                                thumbnailUrl={wp.thumbnailUrl}
                                mediumUrl={wp.mediumUrl}
                                originalUrl={wp.originalUrl}
                                variant="MEDIUM"
                                uploadStatus={wp.uploadStatus}
                                alt={wp.photoType}
                                className="h-full w-full object-cover"
                              />
                            </button>
                            {canDeletePhoto(wp.uploadedById) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeletePhoto({
                                    entityKind: 'WORK_PHOTO',
                                    recordId: wp.id,
                                    photoId: wp.photoId ?? wp.id,
                                    label: `${wp.shoeCode || liveOrder.orderNumber} • ${wp.photoType}`,
                                  });
                                }}
                                aria-label="Hapus foto"
                                title="Hapus foto"
                                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-rose-600/90 text-white shadow-sm hover:bg-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <span className="pointer-events-none absolute bottom-1 left-1 max-w-[90%] truncate rounded bg-black/75 px-1 py-0.5 text-[9px] font-bold text-white">
                              {wp.photoType}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          );
        })()}
      </ModalDialog>
    </div>
  );
};
