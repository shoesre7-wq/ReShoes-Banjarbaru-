import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  Layers,
  Lock,
  MessageCircle,
  Package,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  UserSquare2,
} from 'lucide-react';
import {
  EmptyStateCard,
  FilterChipRow,
  FullScreenPhotoModal,
  LiveDeadlineBadge,
  ModalDialog,
  NumericInput,
  PrintableDocumentModal,
  ReShoesCard,
  SectionHeader,
  ShoeQrCodeModal,
  StatusBadge,
  TransitionFlagDot,
  getStatusToneAndLabel,
} from '../components/SharedComponents';
import { defaultCatalogForServiceCode } from '../data/masterData';
import { printDirectToThermal } from '../services/thermalPrinter';
import { useReShoes } from '../store/ReShoesContext';
import {
  ASSIGNMENT_STATUS_LABELS,
  AssignmentStatus,
  FINANCIAL_CATEGORY_LABELS,
  MasterServiceItem,
  NewShoeInput,
  ORDER_ENTITY_TYPE_LABELS,
  ORDER_PAYMENT_STATUS_LABELS,
  ORDER_SOURCE_LABELS,
  Order,
  OrderEntityType,
  OrderPhotoDocType,
  OrderSource,
  OrderStatus,
  OrderUpdateInput,
  PAIR_INVENTORY_USAGE_LABELS,
  PAYMENT_TX_TYPE_LABELS,
  PairInventoryUsageStatus,
  Partner,
  SERVICE_CODE_LABELS,
  ServiceCode,
  Shoe,
  ShoeServiceLine,
  ShoeStageEditItem,
  ShoeUpdateInput,
} from '../types/models';
import {
  buildPlainTextReceipt,
  buildReceiptWhatsAppMessage,
  buildWaMeUrl,
  compressImageFileToDataUrl,
  formatDate,
  formatDateInput,
  formatDateTime,
  formatLiveCountdown,
  formatRupiah,
  generateId,
  getDeadlineCardTheme,
  normalizePhoneNumber,
  resolveInventoryItemIdForShoe,
} from '../utils/formatters';

interface DraftPhoto {
  id: string;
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
  partner?: Partner | null
): ShoeServiceLine {
  return {
    id: generateId('svc'),
    serviceCatalogCode: item.catalogCode,
    catalogDisplayName: item.displayName,
    serviceCode: item.workshopServiceCode,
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
    deleteOrder,
    recordWhatsAppLog,
    showToast,
  } = useReShoes();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [entityFilter, setEntityFilter] = useState<'ALL' | OrderEntityType>('ALL');
  const [createOpen, setCreateOpen] = useState(false);

  // Create order form state
  const [entityType, setEntityType] = useState<OrderEntityType>('CUSTOMER');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const [partnerOrderNumber, setPartnerOrderNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [deadlineDays, setDeadlineDays] = useState(2);
  const [draftBaseTimestamp] = useState(() => Date.now());
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const [expressFeeRp, setExpressFeeRp] = useState(0);
  const [deliveryFeeRp, setDeliveryFeeRp] = useState(0);
  const [discountRp, setDiscountRp] = useState(0);
  const [amountPaidRp, setAmountPaidRp] = useState(0);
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
  const [lightbox, setLightbox] = useState<{ url: string; caption?: string } | null>(null);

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
  const [editOrderNotes, setEditOrderNotes] = useState('');
  const [editOrderShoes, setEditOrderShoes] = useState<Array<ShoeUpdateInput & { shoeCode: string; serviceName: string }>>([]);
  const [savingOrderEdit, setSavingOrderEdit] = useState(false);

  // Edit Shoe Stages Modal state
  const [stageModalShoe, setStageModalShoe] = useState<Shoe | null>(null);
  const [stageDrafts, setStageDrafts] = useState<
    Array<ShoeStageEditItem & { keyId: string; status: AssignmentStatus; lockedApproved: boolean }>
  >([]);
  const [savingShoeStages, setSavingShoeStages] = useState(false);

  const selectedPartner = useMemo(
    () => state.partners.find((p) => p.id === selectedPartnerId) ?? null,
    [state.partners, selectedPartnerId]
  );

  const visibleOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.orders.filter((o) => {
      if (o.archived) return false;
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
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
  }, [state.orders, search, statusFilter, entityFilter]);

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
    setAmountPaidRp(0);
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
        const newLine = makeServiceLineFromCatalog(fallbackCatalog, entityType, selectedPartner);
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
    const newLine = makeServiceLineFromCatalog(item, entityType, selectedPartner);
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

  const handleDraftPhotoUpload = async (file: File, shoeIndex: number) => {
    try {
      const { dataUrl, sizeBytes } = await compressImageFileToDataUrl(file);
      setDraftPhotos((prev) => [
        ...prev,
        {
          id: `${Date.now()}_${Math.random()}`,
          dataUrl,
          sizeBytes,
          docType: 'INITIAL_CONDITION',
          caption: `Kondisi Awal Sepatu #${shoeIndex + 1}`,
          targetShoeIndex: shoeIndex,
        },
      ]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca foto.', 'error');
    }
  };

  const openReceiptModal = (order: Order, overrideShoes?: Shoe[]) => {
    const orderShoes = overrideShoes ?? state.shoes.filter((s) => s.orderId === order.id);
    setReceiptShoesOverride(overrideShoes ?? null);
    const tpl = state.whatsappTemplates.find((t) => t.templateKey === 'RECEIPT_POS');
    setWaDraftBody(buildReceiptWhatsAppMessage(order, orderShoes, tpl));
    setReceiptOrder(order);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (entityType === 'PARTNER' && !selectedPartnerId) {
      showToast('Pilih Mitra B2B terlebih dahulu untuk order mitra.', 'warning');
      return;
    }
    if (entityType === 'CUSTOMER' && !customerName.trim()) {
      showToast('Nama pelanggan retail wajib diisi.', 'warning');
      return;
    }
    if (draftShoes.some((s) => !s.brand.trim())) {
      showToast('Merk setiap pasang sepatu wajib diisi.', 'warning');
      return;
    }
    if (amountPaidRp < 0 || amountPaidRp > totalBillDraft) {
      showToast('Nominal DP tidak boleh negatif atau melebihi total tagihan.', 'warning');
      return;
    }

    const effectiveCustomerName =
      entityType === 'PARTNER'
        ? selectedPartner?.partnerName || customerName || 'Mitra B2B'
        : customerName.trim();
    const effectivePhone =
      entityType === 'PARTNER'
        ? selectedPartner?.phone || customerPhone
        : customerPhone;

    const safeDays = Math.max(1, Math.round(deadlineDays || 2));
    const res = await createOrderWithShoes({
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
        amountPaidRp,
        paymentMethod,
        orderSource: entityType === 'PARTNER' ? (orderSource === 'POS_COUNTER' ? 'B2B' : orderSource) : orderSource,
      },
      initialPhotos: draftPhotos.map((p, idx) => ({
        dataUrl: p.dataUrl,
        sizeBytes: p.sizeBytes,
        docType: p.docType,
        caption: p.caption,
        targetShoeIndex: p.targetShoeIndex,
        isPrimary: idx === 0,
      })),
    });
    if (!res.ok) {
      showToast(res.error || 'Gagal membuat order.', 'error');
      return;
    }
    setCreateOpen(false);
    resetCreateForm();
    if (res.order) {
      openReceiptModal(res.order, res.shoes);
    }
  };

  const openEditOrderModal = (order: Order) => {
    const orderShoes = state.shoes.filter((s) => s.orderId === order.id);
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
    setEditOrderNotes(order.notes ?? '');
    setEditOrderShoes(
      orderShoes.map((s) => ({
        id: s.id,
        shoeCode: s.shoeCode,
        serviceName: s.serviceName,
        brand: s.brand,
        model: s.model ?? '',
        color: s.color ?? '',
        material: s.material ?? '',
        initialConditionNotes: s.initialConditionNotes ?? '',
        posPriceRp: s.posPriceRp,
        directMaterialCostRp: s.directMaterialCostRp,
        deadlineMillis: s.deadlineMillis,
      }))
    );
  };

  const handleEditOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder || savingOrderEdit) return;
    if (!editOrderCustomerName.trim()) {
      showToast('Nama pelanggan atau mitra wajib diisi.', 'warning');
      return;
    }
    setSavingOrderEdit(true);
    try {
      const payload: OrderUpdateInput = {
        entityType: editOrderEntityType,
        customerId: editOrderEntityType === 'CUSTOMER' ? editOrderCustomerId || null : null,
        partnerId: editOrderEntityType === 'PARTNER' ? editOrderPartnerId || null : null,
        customerName: editOrderCustomerName.trim(),
        customerPhone: editOrderCustomerPhone.trim() || null,
        partnerOrderNumber: editOrderEntityType === 'PARTNER' ? editOrderPartnerOrderNumber.trim() || null : null,
        notes: editOrderNotes.trim() || null,
        orderSource: editOrderSource,
        deadlineMillis: parseDeadlineDateInput(editOrderDeadlineDate),
        expressFeeRp: Math.max(0, editOrderExpressFeeRp),
        deliveryFeeRp: Math.max(0, editOrderDeliveryFeeRp),
        discountRp: Math.max(0, editOrderDiscountRp),
        shoes: editOrderShoes.map((s) => ({
          id: s.id,
          brand: s.brand.trim() || 'Sepatu',
          model: s.model?.trim() || null,
          color: s.color?.trim() || null,
          material: s.material?.trim() || null,
          initialConditionNotes: s.initialConditionNotes?.trim() || null,
          posPriceRp: Math.max(0, s.posPriceRp),
          directMaterialCostRp: Math.max(0, s.directMaterialCostRp),
          deadlineMillis: parseDeadlineDateInput(editOrderDeadlineDate),
        })),
      };
      const res = await updateOrderDetails(editingOrder.id, payload);
      if (res.ok) {
        setEditingOrder(null);
      }
    } finally {
      setSavingOrderEdit(false);
    }
  };

  const openStageEditorModal = (shoe: Shoe) => {
    const shoeAssignments = state.assignments
      .filter((a) => a.shoeId === shoe.id && !a.archived)
      .sort((a, b) => a.stageOrder - b.stageOrder);
    setStageModalShoe(shoe);
    setStageDrafts(
      shoeAssignments.map((a) => ({
        keyId: a.id,
        id: a.id,
        serviceCode: a.serviceCode,
        serviceName: a.serviceName,
        stageCode: a.stageCode,
        stageName: a.stageName,
        requiredSkill: a.requiredSkill,
        estimatedMinutes: a.estimatedMinutes,
        wageSnapshotRp: a.wageSnapshotRp,
        requireQc: a.requireQc,
        requirePhotoBefore: a.requirePhotoBefore,
        requirePhotoProcess: a.requirePhotoProcess,
        requirePhotoAfter: a.requirePhotoAfter,
        status: a.status,
        lockedApproved: a.status === 'APPROVED',
      }))
    );
  };

  const addDraftShoeStage = () => {
    if (!stageModalShoe) return;
    const nextIdx = stageDrafts.length + 1;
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
        wageSnapshotRp: 20_000,
        requireQc: true,
        requirePhotoBefore: false,
        requirePhotoProcess: false,
        requirePhotoAfter: true,
        status: 'LOCKED',
        lockedApproved: false,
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
      const payload: ShoeStageEditItem[] = stageDrafts.map((s) => ({
        id: s.id,
        serviceCode: s.serviceCode,
        serviceName: s.serviceName,
        stageCode: s.stageCode,
        stageName: s.stageName.trim() || 'Tahap Pengerjaan',
        requiredSkill: s.requiredSkill,
        estimatedMinutes: Math.max(5, s.estimatedMinutes || 15),
        wageSnapshotRp: Math.max(0, s.wageSnapshotRp || 0),
        requireQc: Boolean(s.requireQc),
        requirePhotoBefore: Boolean(s.requirePhotoBefore),
        requirePhotoProcess: Boolean(s.requirePhotoProcess),
        requirePhotoAfter: Boolean(s.requirePhotoAfter),
      }));
      const res = await updateShoeStages(stageModalShoe.id, payload);
      if (res.ok) {
        setStageModalShoe(null);
      }
    } finally {
      setSavingShoeStages(false);
    }
  };

  if (!isManager) {
    return (
      <EmptyStateCard
        icon={<ShoppingBag className="h-6 w-6" />}
        title="Akses Khusus Admin / Owner"
        subtitle="Pembuatan order POS dan manajemen tagihan dikelola oleh Admin atau Owner."
      />
    );
  }

  const activePaymentOrderLive = paymentModalOrder
    ? state.orders.find((o) => o.id === paymentModalOrder.id) ?? paymentModalOrder
    : null;
  const activePaymentTxs = activePaymentOrderLive
    ? state.paymentTransactions.filter((t) => t.orderId === activePaymentOrderLive.id)
    : [];
  const usageTargetRecords = usageTargetShoe
    ? state.pairInventoryUsage.filter((u) => u.shoeId === usageTargetShoe.id)
    : [];

  return (
    <div className="space-y-3.5 sm:space-y-4">
      <SectionHeader
        title="Order & Point of Sale (POS)"
        subtitle="Customer Retail / Mitra B2B, multi-layanan per pasang, DP manual fleksibel, & tenggat per hari"
        action={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)] hover:bg-[var(--primary-hover)]"
          >
            <Plus className="h-4 w-4" />
            Order Baru POS
          </button>
        }
      />

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari no. order, mitra, PO mitra, nama, HP..."
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] py-2 pl-9 pr-3 text-xs outline-none focus:border-[var(--primary)]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <FilterChipRow
            options={[
              { value: 'ALL' as const, label: 'Semua Tipe' },
              { value: 'CUSTOMER' as const, label: 'Retail' },
              { value: 'PARTNER' as const, label: 'Mitra B2B' },
            ]}
            selected={entityFilter}
            onSelect={setEntityFilter}
          />
          <FilterChipRow
            options={[
              { value: 'ALL' as const, label: 'Semua Status', count: state.orders.filter((o) => !o.archived).length },
              { value: 'OPEN' as const, label: 'Baru Masuk' },
              { value: 'IN_PROGRESS' as const, label: 'Diproses' },
              { value: 'COMPLETED' as const, label: 'Selesai' },
            ]}
            selected={statusFilter}
            onSelect={setStatusFilter}
          />
        </div>
      </div>

      {visibleOrders.length === 0 ? (
        <EmptyStateCard
          icon={<ShoppingBag className="h-6 w-6" />}
          title="Belum Ada Order Aktif"
          subtitle="Klik Order Baru POS untuk mencatat sepatu masuk Customer Retail maupun Mitra B2B."
          action={
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
            >
              <Plus className="h-4 w-4" />
              Buat Order Pertama
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {visibleOrders.map((order) => {
            const orderShoes = state.shoes.filter((s) => s.orderId === order.id);
            const photos = state.orderPhotos.filter((p) => p.orderId === order.id);
            const stBadge = getStatusToneAndLabel(order.status);
            const payBadge = getStatusToneAndLabel(order.paymentStatus);
            const remaining = Math.max(0, order.totalBillRp - order.amountPaidRp);
            const isPartner = order.entityType === 'PARTNER';
            const urgencyRank: Record<string, number> = {
              OVERDUE: 4,
              CRITICAL: 3,
              WARNING: 2,
              ON_HOLD: 1,
              NORMAL: 0,
            };
            const worstShoeUrgency = orderShoes.reduce<'NORMAL' | 'WARNING' | 'CRITICAL' | 'OVERDUE' | 'ON_HOLD'>(
              (acc, s) => {
                if (s.status === 'COMPLETED') return acc;
                const info = formatLiveCountdown(
                  s.deadlineMillis,
                  nowTick,
                  s.queueStatus,
                  state.settings.deadlineWarningHours,
                  state.settings.deadlineCriticalHours,
                  false,
                  state.settings.slaIncludeHoldTime
                );
                return urgencyRank[info.urgency] > urgencyRank[acc] ? info.urgency : acc;
              },
              'NORMAL'
            );
            const allCompleted = order.status === 'COMPLETED' || (orderShoes.length > 0 && orderShoes.every((s) => s.status === 'COMPLETED'));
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
                      <StatusBadge label={payBadge.label} tone={payBadge.tone} />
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
                    <div className="font-mono-num text-sm sm:text-base font-extrabold">{formatRupiah(order.totalBillRp)}</div>
                    <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                      DP: {formatRupiah(order.downPaymentRp)} • Masuk: {formatRupiah(order.amountPaidRp)}
                      {remaining > 0 && (
                        <span className="ml-1 font-bold text-[var(--error)]">
                          (Sisa {formatRupiah(remaining)})
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Shoes List */}
                <div className="space-y-1.5 rounded-xl bg-[var(--surface-secondary)] p-2 sm:p-2.5">
                  {orderShoes.map((shoe) => {
                    const sBadge = getStatusToneAndLabel(shoe.status);
                    const shoeUsageCount = state.pairInventoryUsage.filter(
                      (u) => u.shoeId === shoe.id && u.status !== 'RETURNED' && u.status !== 'REVERSED'
                    ).length;
                    const shoeDeadline = formatLiveCountdown(
                      shoe.deadlineMillis,
                      nowTick,
                      shoe.queueStatus,
                      state.settings.deadlineWarningHours,
                      state.settings.deadlineCriticalHours,
                      shoe.status === 'COMPLETED',
                      state.settings.slaIncludeHoldTime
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
                              criticalHours={state.settings.deadlineCriticalHours}
                              isCompleted={shoe.status === 'COMPLETED'}
                              slaIncludeHoldTime={state.settings.slaIncludeHoldTime}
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
                                  {lineI + 1}. {line.catalogDisplayName} ({formatRupiah(line.posPriceRp)})
                                </span>
                              ))}
                            </div>
                          )}
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {FINANCIAL_CATEGORY_LABELS[shoe.financialCategory].shortLabel} • Harga:{' '}
                            <span className="font-mono-num font-bold text-[var(--text-primary)]">
                              {formatRupiah(shoe.posPriceRp)}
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
                              setUsageItemId(state.inventoryItems.find((i) => i.active)?.id ?? '');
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
                  <div className="flex flex-wrap gap-1.5">
                    {photos.map((ph) => (
                      <button
                        key={ph.id}
                        type="button"
                        onClick={() => setLightbox({ url: ph.imageDataUrl, caption: `${order.orderNumber} • ${ph.caption ?? ''}` })}
                        className="h-12 w-12 overflow-hidden rounded-xl border border-[var(--border-default)] sm:h-14 sm:w-14"
                      >
                        <img src={ph.imageDataUrl} alt="Order" className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Order Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider-subtle)] pt-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]">
                      <Camera className="h-3.5 w-3.5" />
                      <span>Foto</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const { dataUrl, sizeBytes } = await compressImageFileToDataUrl(file);
                          await addPhotosToOrder(order.id, [
                            { dataUrl, sizeBytes, docType: 'INITIAL_CONDITION', caption: 'Dokumentasi Tambahan' },
                          ]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={async () => {
                        const orderShoes = state.shoes.filter((s) => s.orderId === order.id);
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
        </div>
      )}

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
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-bold">Pilih Customer Terdaftar (Opsional)</label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setSelectedCustomerId(cid);
                    const found = state.customers.find((c) => c.id === cid);
                    if (found) {
                      setCustomerName(found.name);
                      setCustomerPhone(found.phone ?? '');
                    }
                  }}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none"
                >
                  <option value="">-- Customer Baru / Ketik Manual --</option>
                  {state.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ''} • {c.segment}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold">Nama Pelanggan *</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    if (selectedCustomerId) setSelectedCustomerId('');
                  }}
                  placeholder="Contoh: Raka Pratama"
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
                />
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
                <label className="mb-1 block text-[11px] font-bold">Pilih Mitra B2B / Reseller *</label>
                <select
                  required
                  value={selectedPartnerId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setSelectedPartnerId(pid);
                    const p = state.partners.find((x) => x.id === pid) ?? null;
                    applyPartnerPricingToDraftShoes('PARTNER', p);
                  }}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs outline-none"
                >
                  <option value="">-- Pilih Mitra Aktif --</option>
                  {state.partners
                    .filter((p) => p.status === 'ACTIVE')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.partnerName} ({p.pricingRules.length} aturan harga)
                      </option>
                    ))}
                </select>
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
                        {formatRupiah(shoe.posPriceRp)}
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
                      <label className="mb-1 block text-[11px] font-bold">Merk Sepatu *</label>
                      <input
                        type="text"
                        required
                        value={shoe.brand}
                        onChange={(e) =>
                          setDraftShoes((prev) => prev.map((s, i) => (i === idx ? { ...s, brand: e.target.value } : s)))
                        }
                        placeholder="Nike / Adidas / NB"
                        className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs outline-none"
                      />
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
                        Layanan Pasang Ini ({services.length} layanan • Total {formatRupiah(shoe.posPriceRp)})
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
                        const invItem = linkedInvId
                          ? state.inventoryItems.find((inv) => inv.id === linkedInvId)
                          : null;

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
                                  {state.catalogItems
                                    .filter((c) => c.active)
                                    .map((item) => {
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
                                <label className="mb-0.5 block text-[10px] font-bold">Workflow Teknisi</label>
                                <select
                                  value={line.serviceCode}
                                  onChange={(e) =>
                                    updateShoeServiceField(idx, lineIdx, {
                                      serviceCode: e.target.value as ServiceCode,
                                    })
                                  }
                                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1.5 text-xs outline-none"
                                >
                                  {(Object.keys(SERVICE_CODE_LABELS) as ServiceCode[]).map((sc) => (
                                    <option key={sc} value={sc}>
                                      {SERVICE_CODE_LABELS[sc]}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="mb-0.5 block text-[10px] font-bold">Harga Layanan (Rp)</label>
                                <NumericInput
                                  min={0}
                                  value={line.posPriceRp}
                                  onChange={(val) =>
                                    updateShoeServiceField(idx, lineIdx, { posPriceRp: Math.max(0, val) })
                                  }
                                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1.5 text-xs font-bold outline-none"
                                />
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
                    <div className="col-span-2 flex items-end justify-between gap-2 sm:col-span-1">
                      <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs font-semibold">
                        <Camera className="h-3.5 w-3.5" />
                        <span>Foto Awal ({draftPhotos.filter((p) => p.targetShoeIndex === idx).length})</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleDraftPhotoUpload(file, idx);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Billing POS */}
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[var(--border-default)] p-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-bold">Express Fee (Rp)</label>
              <NumericInput
                min={0}
                value={expressFeeRp}
                onChange={setExpressFeeRp}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold">Antar-Jemput (Rp)</label>
              <NumericInput
                min={0}
                value={deliveryFeeRp}
                onChange={setDeliveryFeeRp}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold">Diskon (Rp)</label>
              <NumericInput
                min={0}
                value={discountRp}
                onChange={setDiscountRp}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold">Metode Bayar</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5 text-xs"
              >
                <option value="QRIS">QRIS</option>
                <option value="Tunai">Tunai</option>
                <option value="Transfer Bank">Transfer Bank</option>
                <option value="Debit / EDC">Debit / EDC</option>
              </select>
            </div>

            <div className="col-span-2 flex flex-col justify-center sm:col-span-2">
              <span className="text-[11px] text-[var(--text-muted)]">Total Tagihan POS</span>
              <span className="font-mono-num text-lg font-extrabold text-[var(--text-primary)]">
                {formatRupiah(totalBillDraft)}
              </span>
            </div>

            <div className="col-span-2 sm:col-span-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold">DP Manual / Bayar Awal (Rp)</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAmountPaidRp(0)}
                    className="text-[11px] font-semibold text-[var(--text-muted)] hover:underline"
                  >
                    Rp0
                  </button>
                  <button
                    type="button"
                    onClick={() => setAmountPaidRp(totalBillDraft)}
                    className="text-[11px] font-bold text-[var(--primary)] hover:underline"
                  >
                    Set Lunas
                  </button>
                </div>
              </div>
              <NumericInput
                min={0}
                max={totalBillDraft}
                value={amountPaidRp}
                onChange={(val) => setAmountPaidRp(Math.max(0, val))}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-bold"
              />
              <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                Status:{' '}
                {amountPaidRp <= 0
                  ? 'Belum Bayar (Rp0)'
                  : amountPaidRp >= totalBillDraft
                    ? 'Lunas'
                    : `DP • Sisa ${formatRupiah(Math.max(0, totalBillDraft - amountPaidRp))}`}
              </div>
            </div>
          </div>

          <input
            type="text"
            value={orderNotes}
            onChange={(e) => setOrderNotes(e.target.value)}
            placeholder="Catatan umum order (opsional)..."
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none"
          />

          <div className="flex justify-end gap-2 border-t border-[var(--divider-subtle)] pt-3">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="min-h-[40px] rounded-xl border border-[var(--border-default)] px-4 py-2 text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
            >
              <CheckCircle2 className="h-4 w-4" />
              Simpan Order & Buat Tiket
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
                <span className="font-mono-num font-bold">{formatRupiah(activePaymentOrderLive.totalBillRp)}</span>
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
                  {formatRupiah(Math.max(0, activePaymentOrderLive.totalBillRp - activePaymentOrderLive.amountPaidRp))}
                </span>
              </div>
            </div>

            {activePaymentOrderLive.totalBillRp - activePaymentOrderLive.amountPaidRp > 0 && (
              <div className="space-y-2.5 rounded-xl border border-[var(--border-default)] p-3">
                <div className="text-xs font-bold">Tambah Pembayaran / Cicilan</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold">Nominal (Rp)</label>
                    <NumericInput
                      min={1}
                      value={paymentAmountVal}
                      onChange={setPaymentAmountVal}
                      className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold">Metode</label>
                    <select
                      value={paymentMethodInput}
                      onChange={(e) => setPaymentMethodInput(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                    >
                      <option value="QRIS">QRIS</option>
                      <option value="Tunai">Tunai</option>
                      <option value="Transfer Bank">Transfer Bank</option>
                      <option value="Debit / EDC">Debit / EDC</option>
                    </select>
                  </div>
                </div>
                <input
                  type="text"
                  value={paymentNotesInput}
                  onChange={(e) => setPaymentNotesInput(e.target.value)}
                  placeholder="Catatan kasir (opsional)..."
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs"
                />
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
                  className="min-h-[40px] w-full rounded-xl bg-[#167942] py-2 text-xs font-bold text-white"
                >
                  Simpan Pembayaran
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
                onClick={() => {
                  void deleteOrder(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="rounded-xl bg-[var(--error)] px-4 py-2 text-xs font-bold text-white"
              >
                Ya, Hapus Order
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      <ShoeQrCodeModal shoe={qrShoe} onClose={() => setQrShoe(null)} printerSettings={state.printerSettings} />
      <FullScreenPhotoModal
        imageUrl={lightbox?.url ?? null}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />

      {/* Full Edit Order Modal */}
      <ModalDialog
        open={Boolean(editingOrder)}
        onClose={() => setEditingOrder(null)}
        title={`Edit Order • ${editingOrder?.orderNumber ?? ''}`}
        subtitle="Perbarui data pelanggan/mitra, tenggat, biaya tambahan, maupun detail & harga per pasang sepatu"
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

            <div className="space-y-2">
              <div className="flex items-center justify-between font-bold">
                <span>Detail Sepatu ({editOrderShoes.length} Pasang)</span>
                <span className="font-mono-num text-[var(--primary)]">
                  Estimasi Tagihan Baru:{' '}
                  {formatRupiah(
                    Math.max(
                      0,
                      editOrderShoes.reduce((sum, s) => sum + Math.max(0, s.posPriceRp), 0) +
                        editOrderExpressFeeRp +
                        editOrderDeliveryFeeRp -
                        editOrderDiscountRp
                    )
                  )}
                </span>
              </div>

              {editOrderShoes.map((s, idx) => (
                <div
                  key={s.id}
                  className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num font-extrabold">
                      {s.shoeCode} • {s.serviceName}
                    </span>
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
                      <label className="mb-1 block text-[11px] font-bold">Harga POS (Rp)</label>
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
                      <label className="mb-1 block text-[11px] font-bold">HPP Bahan (Rp)</label>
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
              ))}
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--divider-subtle)] pt-3">
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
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
        subtitle="Tambah tahap baru, ubah upah/estimasi, atur urutan, atau hapus tahap yang belum QC Approved"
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
                  Total Upah Tahapan:{' '}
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
              {stageDrafts.map((st, idx) => (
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
                        label={st.lockedApproved ? 'Selesai QC · Terkunci' : ASSIGNMENT_STATUS_LABELS[st.status]}
                        tone={st.lockedApproved ? 'success' : 'info'}
                      />
                    </div>
                    {st.lockedApproved ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--success)]">
                        <Lock className="h-3 w-3" />
                        Upah Sudah Masuk Payroll
                      </span>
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
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold">
                        {st.stageName} ({SERVICE_CODE_LABELS[st.serviceCode]})
                      </span>
                      <span className="font-mono-num font-bold text-[var(--success)]">
                        {formatRupiah(st.wageSnapshotRp)} • {st.estimatedMinutes} mnt
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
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
                          <label className="mb-1 block text-[11px] font-bold">Upah Teknisi (Rp)</label>
                          <NumericInput
                            min={0}
                            emptyFallback={0}
                            value={st.wageSnapshotRp}
                            onChange={(val) =>
                              setStageDrafts((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, wageSnapshotRp: val } : row))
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
              ))}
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
    </div>
  );
};
