import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  QueryConstraint,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  getFirestore,
  DocumentData,
  FieldValue,
  QueryDocumentSnapshot,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { WORKSHOP_CLOUD_CONSTANTS } from '../data/masterData';
import type {
  AppRole,
  ArchiveBatch,
  AuditLog,
  Customer,
  FinancialAdjustment,
  FinancialPeriodSnapshot,
  GoogleSyncLog,
  HoldRequest,
  InventoryItem,
  InventoryMovement,
  MasterServiceItem,
  OperatingExpense,
  Order,
  OrderPhoto,
  OtherFinancialEntry,
  OwnerFinancialTarget,
  PairInventoryUsage,
  Partner,
  PaymentTransaction,
  Payroll,
  PayrollPayment,
  PersistedState,
  PrinterReceiptSettings,
  ProductionAuditLog,
  ProductionNotification,
  ProductionQueueOverride,
  QcInspection,
  ReworkRecord,
  ServiceCode,
  ServiceTemplate,
  Shoe,
  ShoeQueueStatus,
  StageProgressHistory,
  SystemSettings,
  Technician,
  TechnicianEarning,
  WhatsAppMessageLog,
  WhatsAppTemplate,
  WorkAssignment,
  WorkPhoto,
  WorkshopInvite,
  WorkshopMember,
} from '../types/models';
import { firebaseApp, firebaseAuth } from './gmailAuth';

// CRITICAL: Connect to the named Firestore database provisioned in firebase-applet-config.json
export const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

export const FIRESTORE_QUOTA_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const user = firebaseAuth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isFirestoreQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /quota exceeded|resource-exhausted|resource_exhausted/i.test(msg);
}

export function isValidFirestoreId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function toSafeFirestoreId(rawId: string, prefix = 'doc'): string {
  const trimmed = String(rawId ?? '').trim();
  if (isValidFirestoreId(trimmed)) {
    return trimmed;
  }
  const cleanedBase = (trimmed || prefix).replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^_+|_+$/g, '') || prefix;
  let hash = 2166136261;
  for (let i = 0; i < trimmed.length; i++) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(16).padStart(8, '0');
  const maxBaseLen = Math.max(1, 128 - suffix.length - 1);
  return `${cleanedBase.slice(0, maxBaseLen)}_${suffix}`;
}

export function clipReqStr(val: unknown, maxLen: number, fallback = '-'): string {
  const s = typeof val === 'string' ? val.trim() : val !== null && val !== undefined ? String(val).trim() : '';
  const nonEmpty = s.length > 0 ? s : fallback;
  return nonEmpty.length > maxLen ? nonEmpty.slice(0, maxLen) : nonEmpty;
}

export function clipOptStr(val: unknown, maxLen: number): string | null {
  if (val === null || val === undefined) return null;
  const s = typeof val === 'string' ? val.trim() : String(val).trim();
  if (!s) return null;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export function finiteNum(val: unknown, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function optNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : null;
}

export function stripUndefinedDeep<T>(value: T): T {
  if (value === undefined) return null as unknown as T;
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      return 0 as unknown as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefinedDeep(v);
    }
  }
  return out as T;
}

export const MAX_FIRESTORE_PHOTO_CHARS = 850_000;
const MAX_RECEIPT_IMAGE_CHARS = 350_000;
const PAGE_SIZE = 500;
const MAX_BATCH_OPS = 350;

const VALID_SERVICE_CODES = new Set<ServiceCode>(['REGLUE', 'DEEP_CLEAN', 'REPAINT', 'UNYELLOWING', 'SWAP_SOLE']);
const VALID_ROLES = new Set<AppRole>(['OWNER', 'ADMIN', 'QC_INSPECTOR', 'TECHNICIAN']);
const VALID_ORDER_STATUSES = new Set(['OPEN', 'IN_PROGRESS', 'COMPLETED', 'ARCHIVED']);
const VALID_PAYMENT_STATUSES = new Set(['UNPAID', 'DP', 'PARTIAL', 'PAID', 'REFUNDED', 'CANCELLED']);
const VALID_ORDER_SOURCES = new Set(['POS_COUNTER', 'WHATSAPP', 'B2B', 'RESELLER']);
const VALID_SHOE_STATUSES = new Set(['WAITING', 'IN_PROGRESS', 'PENDING_QC', 'REWORK', 'COMPLETED', 'ARCHIVED']);
const VALID_QUEUE_STATUSES = new Set<ShoeQueueStatus>(['ACTIVE', 'HOLD', 'BLOCKED', 'COMPLETED']);
const VALID_ASG_STATUSES = new Set([
  'LOCKED',
  'WAITING',
  'READY',
  'CLAIMED',
  'IN_PROGRESS',
  'PENDING_QC',
  'APPROVED',
  'REWORK',
  'ARCHIVED',
]);
const VALID_SEGMENTS = new Set(['NEW', 'REPEAT', 'VIP', 'B2B_PARTNER']);

function safeServiceCode(val: unknown): ServiceCode {
  return typeof val === 'string' && VALID_SERVICE_CODES.has(val as ServiceCode) ? (val as ServiceCode) : 'DEEP_CLEAN';
}

function safeRole(val: unknown): AppRole {
  return typeof val === 'string' && VALID_ROLES.has(val as AppRole) ? (val as AppRole) : 'TECHNICIAN';
}

function safeEmail(val: unknown, fallback = 'staff@reshoes.id'): string {
  const cleaned = typeof val === 'string' ? val.trim().toLowerCase() : '';
  if (cleaned.length >= 3 && cleaned.length <= 200 && /^[^@ ]+@[^@ ]+[.][^@ ]+$/.test(cleaned)) {
    return cleaned;
  }
  return fallback;
}

export type PinRecordEntry = { memberId: string; pinHash: string; updatedAt: number };

export interface WorkshopCloudMeta {
  exists: boolean;
  id: string;
  ownerUid: string;
  ownerEmail: string;
  shopName: string;
  schemaVersion: number;
  cloudRevision: number;
  ordersCount: number;
  shoesCount: number;
  assignmentsCount: number;
  customersCount: number;
  photosCount: number;
  lastSyncedByUid: string;
  lastSyncedByName: string;
  updatedAtMillis: number | null;
}

export type LedgerKind =
  | 'EARNING'
  | 'PAYROLL'
  | 'PAYROLL_PAYMENT'
  | 'ADJUSTMENT'
  | 'QC'
  | 'STAGE_HISTORY'
  | 'NOTIFICATION'
  | 'QUEUE_OVERRIDE'
  | 'PROD_AUDIT'
  | 'AUDIT'
  | 'OPEX'
  | 'OTHER_FIN'
  | 'FIN_SNAPSHOT'
  | 'HOLD_REQUEST'
  | 'REWORK'
  | 'INV_MOVEMENT'
  | 'PAIR_USAGE'
  | 'PAYMENT_TX'
  | 'ARCHIVE_BATCH'
  | 'WA_LOG'
  | 'GOOGLE_SYNC';

const NON_SENSITIVE_LEDGER_KINDS: LedgerKind[] = [
  'EARNING',
  'QC',
  'STAGE_HISTORY',
  'NOTIFICATION',
  'QUEUE_OVERRIDE',
  'PROD_AUDIT',
  'AUDIT',
  'HOLD_REQUEST',
  'REWORK',
  'INV_MOVEMENT',
  'PAIR_USAGE',
  'ARCHIVE_BATCH',
  'GOOGLE_SYNC',
];

const TECH_ALLOWED_LEDGER_SET = new Set<LedgerKind>(NON_SENSITIVE_LEDGER_KINDS);

export type ConfigDocKind =
  | 'settings'
  | 'ownerTarget'
  | 'printerSettings'
  | 'templates'
  | 'catalogItems'
  | 'inventoryItems'
  | 'technicians'
  | 'whatsappTemplates'
  | 'partners'
  | 'invites'
  | 'ownerPinRecords';

const ALL_CONFIG_KINDS: ConfigDocKind[] = [
  'settings',
  'ownerTarget',
  'printerSettings',
  'templates',
  'catalogItems',
  'inventoryItems',
  'technicians',
  'whatsappTemplates',
  'partners',
  'invites',
  'ownerPinRecords',
];

const ADMIN_READABLE_CONFIG_KINDS: ConfigDocKind[] = [
  'settings',
  'ownerTarget',
  'printerSettings',
  'templates',
  'catalogItems',
  'inventoryItems',
  'technicians',
  'whatsappTemplates',
  'partners',
  'invites',
];

const TECH_READABLE_CONFIG_KINDS: ConfigDocKind[] = [
  'settings',
  'ownerTarget',
  'printerSettings',
  'templates',
  'catalogItems',
  'inventoryItems',
  'technicians',
  'whatsappTemplates',
];

let connectionTestRunPromise: Promise<{ ok: boolean; offline: boolean; error?: string }> | null = null;

export async function testFirestoreConnection(): Promise<{ ok: boolean; offline: boolean; error?: string }> {
  if (connectionTestRunPromise) return connectionTestRunPromise;
  connectionTestRunPromise = (async () => {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      return { ok: true, offline: false };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('the client is offline')) {
        console.error('Please check your Firebase configuration (Firestore offline).');
        return { ok: false, offline: true, error: msg };
      }
      // Permission-denied when signed out is expected for protected test doc; network is reachable.
      return { ok: true, offline: false };
    }
  })();
  return connectionTestRunPromise;
}

// =========================================================================
// MAPPERS: STRICTLY ALIGNED WITH firebase-blueprint.json & firestore.rules
// =========================================================================

export function buildMemberRecordFields(
  member: WorkshopMember,
  workshopId: string,
  creatorUid: string
): Record<string, unknown> {
  const safeId = toSafeFirestoreId(member.id, 'acc');
  return {
    id: safeId,
    workshopId,
    uid: clipReqStr(member.firebaseUid || member.uid || safeId, 128, safeId),
    email: safeEmail(member.email),
    displayName: clipReqStr(member.displayName, 160, 'User Workshop'),
    role: safeRole(member.role),
    slotCode: clipReqStr(member.slotCode, 40, 'SLOT'),
    linkedTechnicianId: clipOptStr(member.linkedTechnicianId, 128),
    hasPin: Boolean(member.hasPin),
    pinUpdatedAt: optNum(member.pinUpdatedAt),
    active: Boolean(member.active),
    recordCreatedAt: finiteNum(member.createdAt, Date.now()),
    recordUpdatedAt: finiteNum(member.updatedAt, Date.now()),
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

export function buildCustomerRecordFields(
  customer: Customer,
  workshopId: string,
  creatorUid: string
): Record<string, unknown> {
  const safeId = toSafeFirestoreId(customer.id, 'cust');
  const segment = VALID_SEGMENTS.has(customer.segment) ? customer.segment : 'NEW';
  return {
    id: safeId,
    workshopId,
    customerCode: clipReqStr(customer.customerCode || safeId, 80, safeId),
    name: clipReqStr(customer.name, 160, 'Pelanggan'),
    phone: clipOptStr(customer.phone, 60),
    address: clipOptStr(customer.address, 400),
    firstTxAt: optNum(customer.firstTxAt),
    lastTxAt: optNum(customer.lastTxAt),
    totalOrders: Math.max(0, finiteNum(customer.totalOrders, 0)),
    totalPairs: Math.max(0, finiteNum(customer.totalPairs, 0)),
    totalSpentRp: finiteNum(customer.totalSpentRp, 0),
    segment,
    notes: clipOptStr(customer.notes, 1000),
    recordCreatedAt: finiteNum(customer.createdAt, Date.now()),
    recordUpdatedAt: finiteNum(customer.updatedAt, Date.now()),
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

export function buildOrderRecordFields(
  order: Order,
  workshopId: string,
  creatorUid: string
): Record<string, unknown> {
  const safeId = toSafeFirestoreId(order.id, 'ord');
  const entityType = order.entityType === 'PARTNER' ? 'PARTNER' : 'CUSTOMER';
  const status = VALID_ORDER_STATUSES.has(order.status) ? order.status : 'OPEN';
  const paymentStatus = VALID_PAYMENT_STATUSES.has(order.paymentStatus) ? order.paymentStatus : 'UNPAID';
  const orderSource = VALID_ORDER_SOURCES.has(order.orderSource) ? order.orderSource : 'POS_COUNTER';
  return {
    id: safeId,
    workshopId,
    orderNumber: clipReqStr(order.orderNumber || safeId, 80, safeId),
    entityType,
    customerId: clipOptStr(order.customerId, 128),
    partnerId: clipOptStr(order.partnerId, 128),
    partnerName: clipOptStr(order.partnerName, 160),
    partnerOrderNumber: clipOptStr(order.partnerOrderNumber, 100),
    customerName: clipReqStr(order.customerName, 160, 'Pelanggan'),
    customerPhone: clipOptStr(order.customerPhone, 60),
    notes: clipOptStr(order.notes, 1500),
    status,
    totalShoes: Math.max(0, finiteNum(order.totalShoes, 0)),
    archived: Boolean(order.archived),
    archiveBatchId: clipOptStr(order.archiveBatchId, 128),
    deadlineMillis: finiteNum(order.deadlineMillis, Date.now() + 86_400_000),
    recordCreatedAt: finiteNum(order.createdAt, Date.now()),
    recordUpdatedAt: finiteNum(order.updatedAt, Date.now()),
    posSubtotalRp: finiteNum(order.posSubtotalRp, 0),
    expressFeeRp: finiteNum(order.expressFeeRp, 0),
    deliveryFeeRp: finiteNum(order.deliveryFeeRp, 0),
    discountRp: finiteNum(order.discountRp, 0),
    otherDirectCostRp: finiteNum(order.otherDirectCostRp, 0),
    totalBillRp: finiteNum(order.totalBillRp, 0),
    downPaymentRp: finiteNum(order.downPaymentRp, 0),
    amountPaidRp: finiteNum(order.amountPaidRp, 0),
    paymentStatus,
    paymentMethod: clipOptStr(order.paymentMethod, 80),
    orderSource,
    recognizedAtMillis: optNum(order.recognizedAtMillis),
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

export function buildShoeRecordFields(
  shoe: Shoe,
  workshopId: string,
  creatorUid: string
): Record<string, unknown> {
  const safeId = toSafeFirestoreId(shoe.id, 'shoe');
  const safeOrderId = toSafeFirestoreId(shoe.orderId, 'ord');
  const entityType = shoe.entityType === 'PARTNER' ? 'PARTNER' : 'CUSTOMER';
  const status = VALID_SHOE_STATUSES.has(shoe.status) ? shoe.status : 'WAITING';
  const queueStatus = VALID_QUEUE_STATUSES.has(shoe.queueStatus as ShoeQueueStatus) ? shoe.queueStatus! : 'ACTIVE';
  const safeLines = Array.isArray(shoe.serviceLines)
    ? shoe.serviceLines
        .slice(0, 20)
        .filter((l) => l && typeof l === 'object')
        .map((l) => stripUndefinedDeep(l))
    : [];

  return {
    id: safeId,
    workshopId,
    orderId: safeOrderId,
    orderNumber: clipReqStr(shoe.orderNumber || safeOrderId, 80, safeOrderId),
    shoeCode: clipReqStr(shoe.shoeCode || safeId, 80, safeId),
    queueCode: clipOptStr(shoe.queueCode, 80),
    entityType,
    customerId: clipOptStr(shoe.customerId, 128),
    partnerId: clipOptStr(shoe.partnerId, 128),
    partnerName: clipOptStr(shoe.partnerName, 160),
    customerName: clipReqStr(shoe.customerName, 160, 'Pelanggan'),
    brand: clipReqStr(shoe.brand, 120, 'Sepatu'),
    model: clipOptStr(shoe.model, 120),
    color: clipOptStr(shoe.color, 80),
    material: clipOptStr(shoe.material, 100),
    serviceCode: safeServiceCode(shoe.serviceCode),
    serviceName: clipReqStr(shoe.serviceName, 120, 'Layanan'),
    serviceLines: safeLines,
    templateId: clipReqStr(shoe.templateId, 128, 'tpl_deep_clean'),
    templateVersion: finiteNum(shoe.templateVersion, 1),
    initialConditionNotes: clipOptStr(shoe.initialConditionNotes, 1500),
    qrPayload: clipOptStr(shoe.qrPayload, 400),
    status,
    currentStageIndex: Math.max(0, finiteNum(shoe.currentStageIndex, 0)),
    totalStages: Math.max(1, finiteNum(shoe.totalStages, 1)),
    archived: Boolean(shoe.archived),
    archiveBatchId: clipOptStr(shoe.archiveBatchId, 128),
    deadlineMillis: finiteNum(shoe.deadlineMillis, Date.now() + 86_400_000),
    recordCreatedAt: finiteNum(shoe.createdAt, Date.now()),
    recordUpdatedAt: finiteNum(shoe.updatedAt, Date.now()),
    serviceCatalogCode: clipOptStr(shoe.serviceCatalogCode, 120),
    financialCategory: clipOptStr(shoe.financialCategory, 80),
    posPriceRp: finiteNum(shoe.posPriceRp, 0),
    directMaterialCostRp: finiteNum(shoe.directMaterialCostRp, 0),
    otherDirectCostRp: finiteNum(shoe.otherDirectCostRp, 0),
    recognizedRevenueAtMillis: optNum(shoe.recognizedRevenueAtMillis),
    globalQueueSeq: optNum(shoe.globalQueueSeq),
    queueStatus,
    holdReason: clipOptStr(shoe.holdReason, 500),
    heldById: clipOptStr(shoe.heldById, 128),
    heldAtMillis: optNum(shoe.heldAtMillis),
    stageTransitionFlag: Boolean(shoe.stageTransitionFlag),
    lastStageTransitionAtMillis: optNum(shoe.lastStageTransitionAtMillis),
    isExpressPriority: Boolean(shoe.isExpressPriority),
    priorityReason: clipOptStr(shoe.priorityReason, 300),
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

export function buildAssignmentRecordFields(
  asg: WorkAssignment,
  workshopId: string,
  creatorUid: string
): Record<string, unknown> {
  const safeId = toSafeFirestoreId(asg.id, 'asg');
  const safeOrderId = toSafeFirestoreId(asg.orderId, 'ord');
  const safeShoeId = toSafeFirestoreId(asg.shoeId, 'shoe');
  const rawStatus = String(asg.status ?? 'READY');
  const status = VALID_ASG_STATUSES.has(rawStatus) ? rawStatus : rawStatus === 'AVAILABLE' ? 'READY' : 'WAITING';

  return {
    id: safeId,
    workshopId,
    orderId: safeOrderId,
    orderNumber: clipReqStr(asg.orderNumber || safeOrderId, 80, safeOrderId),
    shoeId: safeShoeId,
    shoeCode: clipReqStr(asg.shoeCode || safeShoeId, 80, safeShoeId),
    shoeSummary: clipOptStr(asg.shoeSummary, 240),
    serviceCode: safeServiceCode(asg.serviceCode),
    serviceName: clipReqStr(asg.serviceName, 120, 'Layanan'),
    stageCode: clipReqStr(asg.stageCode, 80, 'STAGE'),
    stageName: clipReqStr(asg.stageName, 120, 'Tahap'),
    stageOrder: finiteNum(asg.stageOrder, 0),
    requiredSkill: safeServiceCode(asg.requiredSkill),
    estimatedMinutes: finiteNum(asg.estimatedMinutes, 30),
    wageSnapshotRp: finiteNum(asg.wageSnapshotRp, 0),
    requireQc: Boolean(asg.requireQc),
    requirePhotoBefore: Boolean(asg.requirePhotoBefore),
    requirePhotoProcess: Boolean(asg.requirePhotoProcess),
    requirePhotoAfter: Boolean(asg.requirePhotoAfter),
    status,
    technicianId: clipOptStr(asg.technicianId, 128),
    technicianName: clipOptStr(asg.technicianName, 160),
    assignedToAccountId: clipOptStr(asg.assignedToAccountId, 128),
    workNotes: clipOptStr(asg.workNotes, 1500),
    qcRejectionReason: clipOptStr(asg.qcRejectionReason, 1000),
    reworkCount: Math.max(0, finiteNum(asg.reworkCount, 0)),
    photoCount: Math.max(0, finiteNum(asg.photoCount, 0)),
    archived: Boolean(asg.archived),
    archiveBatchId: clipOptStr(asg.archiveBatchId, 128),
    deadlineMillis: finiteNum(asg.deadlineMillis, Date.now() + 86_400_000),
    queueNumber: optNum(asg.queueNumber),
    stageQueueKey: clipOptStr(asg.stageQueueKey, 120),
    claimedAtMillis: optNum(asg.claimedAtMillis),
    startedAtMillis: optNum(asg.startedAtMillis),
    completedAtMillis: optNum(asg.completedAtMillis),
    approvedAtMillis: optNum(asg.approvedAtMillis),
    recordCreatedAt: finiteNum(asg.createdAt, Date.now()),
    recordUpdatedAt: finiteNum(asg.updatedAt, Date.now()),
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

export function buildPhotoRecordFields(
  photo: { kind: 'WORK'; item: WorkPhoto } | { kind: 'ORDER'; item: OrderPhoto },
  workshopId: string,
  creatorUid: string
): Record<string, unknown> | null {
  const dataUrl = String(photo.item.imageDataUrl ?? '');
  if (!dataUrl || dataUrl.length > MAX_FIRESTORE_PHOTO_CHARS) {
    return null;
  }
  if (photo.kind === 'WORK') {
    const wp = photo.item;
    const safeId = toSafeFirestoreId(`wp_${wp.id}`, 'wp');
    return {
      id: safeId,
      workshopId,
      kind: 'WORK',
      assignmentId: clipOptStr(wp.assignmentId, 128),
      orderId: null,
      shoeId: clipOptStr(wp.shoeId, 128),
      shoeCode: clipOptStr(wp.shoeCode, 80),
      photoType: clipOptStr(wp.photoType, 40),
      docType: null,
      isPrimary: false,
      imageDataUrl: dataUrl,
      caption: clipOptStr(wp.caption, 500),
      uploadedById: clipReqStr(wp.uploadedById, 128, 'system'),
      uploadedByName: clipReqStr(wp.uploadedByName, 160, 'Teknisi'),
      fileSizeBytes: Math.max(0, finiteNum(wp.fileSizeBytes, dataUrl.length)),
      recordCreatedAt: finiteNum(wp.createdAt, Date.now()),
      createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
    };
  }
  const op = photo.item;
  const safeId = toSafeFirestoreId(`op_${op.id}`, 'op');
  return {
    id: safeId,
    workshopId,
    kind: 'ORDER',
    assignmentId: null,
    orderId: clipOptStr(op.orderId, 128),
    shoeId: clipOptStr(op.shoeId, 128),
    shoeCode: null,
    photoType: null,
    docType: clipOptStr(op.docType, 40),
    isPrimary: Boolean(op.isPrimary),
    imageDataUrl: dataUrl,
    caption: clipOptStr(op.caption, 500),
    uploadedById: clipReqStr(op.uploadedById, 128, 'system'),
    uploadedByName: clipReqStr(op.uploadedByName, 160, 'Admin'),
    fileSizeBytes: Math.max(0, finiteNum(op.fileSizeBytes, dataUrl.length)),
    recordCreatedAt: finiteNum(op.createdAt, Date.now()),
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

export function buildConfigDocFields(
  docKind: ConfigDocKind,
  workshopId: string,
  creatorUid: string,
  value: { dataMap?: Record<string, unknown> | null; itemsList?: Array<Record<string, unknown>> }
): Record<string, unknown> {
  const safeList = (value.itemsList ?? [])
    .slice(0, 250)
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => stripUndefinedDeep(entry));
  const safeMap = value.dataMap ? stripUndefinedDeep(value.dataMap) : null;
  return {
    id: docKind,
    workshopId,
    docKind,
    dataMap: safeMap,
    itemsList: safeList,
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

export function buildLedgerRecordFields(
  recordKind: LedgerKind,
  rawId: string,
  entityId: string,
  periodMonth: string | null,
  recordCreatedAt: number,
  rawPayload: Record<string, unknown>,
  workshopId: string,
  creatorUid: string
): Record<string, unknown> {
  const safeId = toSafeFirestoreId(`${recordKind.toLowerCase()}_${rawId}`, recordKind.toLowerCase());
  const cleaned = stripUndefinedDeep({ ...rawPayload });
  if (
    typeof cleaned.receiptImageDataUrl === 'string' &&
    cleaned.receiptImageDataUrl.length > MAX_RECEIPT_IMAGE_CHARS
  ) {
    cleaned.receiptImageDataUrl = null;
  }
  return {
    id: safeId,
    workshopId,
    recordKind,
    entityId: clipReqStr(entityId || rawId, 128, safeId),
    periodMonth: clipOptStr(periodMonth, 32),
    recordCreatedAt: finiteNum(recordCreatedAt, Date.now()),
    payload: cleaned,
    createdByUid: toSafeFirestoreId(creatorUid, 'uid'),
  };
}

// =========================================================================
// SESSION HYDRATION CACHE & PAGINATED HELPERS
// =========================================================================

const knownDocPaths = new Set<string>();
const syncedDigests = new Map<string, string>();
let hydratedSessionKey: string | null = null;
let cloudRevisionCounter = 0;

export function resetFirestoreSyncCache(): void {
  knownDocPaths.clear();
  syncedDigests.clear();
  hydratedSessionKey = null;
}

function stableDigest(value: unknown): string {
  return JSON.stringify(value);
}

interface PendingWriteOp {
  kind: 'create' | 'update' | 'delete';
  path: string;
  fields?: Record<string, unknown>;
  updateFields?: Record<string, unknown>;
  digest?: string;
}

async function commitWriteOps(ops: PendingWriteOp[]): Promise<void> {
  if (ops.length === 0) return;
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const segments = op.path.split('/');
      const ref = doc(db, segments[0], ...segments.slice(1));
      if (op.kind === 'delete') {
        batch.delete(ref);
      } else if (op.kind === 'create') {
        batch.set(ref, {
          ...(op.fields ?? {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(ref, {
          ...(op.updateFields ?? {}),
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
      for (const op of chunk) {
        if (op.kind === 'delete') {
          knownDocPaths.delete(op.path);
          syncedDigests.delete(op.path);
        } else {
          knownDocPaths.add(op.path);
          if (op.digest !== undefined) {
            syncedDigests.set(op.path, op.digest);
          }
        }
      }
    } catch (error) {
      const samplePath = chunk[0]?.path ?? 'workshops';
      const opType =
        chunk[0]?.kind === 'delete'
          ? OperationType.DELETE
          : chunk[0]?.kind === 'create'
            ? OperationType.CREATE
            : OperationType.UPDATE;
      handleFirestoreError(error, opType, samplePath);
    }
  }
}

async function fetchPaginatedDocs(
  collectionPath: string,
  extraConstraints: QueryConstraint[] = []
): Promise<Array<QueryDocumentSnapshot<DocumentData>>> {
  const segments = collectionPath.split('/');
  const colRef = collection(db, segments[0], ...segments.slice(1));
  const collected: Array<QueryDocumentSnapshot<DocumentData>> = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

  while (true) {
    const constraints: QueryConstraint[] = [
      ...extraConstraints,
      orderBy(documentId()),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(PAGE_SIZE),
    ];
    try {
      const snap = await getDocs(query(colRef, ...constraints));
      if (snap.empty) break;
      collected.push(...snap.docs);
      if (snap.docs.length < PAGE_SIZE) break;
      cursor = snap.docs[snap.docs.length - 1];
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionPath);
    }
  }
  return collected;
}

// =========================================================================
// PUBLIC API: META, SYNC & CLOUD RESTORE
// =========================================================================

export async function fetchWorkshopCloudMeta(
  workshopId = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): Promise<WorkshopCloudMeta> {
  const path = `workshops/${workshopId}`;
  try {
    const snap = await getDoc(doc(db, 'workshops', workshopId));
    if (!snap.exists()) {
      return {
        exists: false,
        id: workshopId,
        ownerUid: '',
        ownerEmail: WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL,
        shopName: 'ReShoes Banjarbaru',
        schemaVersion: 4,
        cloudRevision: 0,
        ordersCount: 0,
        shoesCount: 0,
        assignmentsCount: 0,
        customersCount: 0,
        photosCount: 0,
        lastSyncedByUid: '',
        lastSyncedByName: '',
        updatedAtMillis: null,
      };
    }
    const d = snap.data() as Record<string, unknown>;
    knownDocPaths.add(path);
    const updatedAt = d.updatedAt as { toMillis?: () => number } | undefined;
    const rev = finiteNum(d.cloudRevision, 0);
    if (rev > cloudRevisionCounter) {
      cloudRevisionCounter = rev;
    }
    return {
      exists: true,
      id: String(d.id || workshopId),
      ownerUid: String(d.ownerUid || ''),
      ownerEmail: String(d.ownerEmail || WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL),
      shopName: String(d.shopName || 'ReShoes Banjarbaru'),
      schemaVersion: finiteNum(d.schemaVersion, 4),
      cloudRevision: rev,
      ordersCount: finiteNum(d.ordersCount, 0),
      shoesCount: finiteNum(d.shoesCount, 0),
      assignmentsCount: finiteNum(d.assignmentsCount, 0),
      customersCount: finiteNum(d.customersCount, 0),
      photosCount: finiteNum(d.photosCount, 0),
      lastSyncedByUid: String(d.lastSyncedByUid || ''),
      lastSyncedByName: String(d.lastSyncedByName || ''),
      updatedAtMillis: typeof updatedAt?.toMillis === 'function' ? updatedAt.toMillis() : null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function resolveVerifiedRoleForCurrentUser(
  workshopId: string
): Promise<{
  uid: string;
  email: string;
  isBootstrappedOwner: boolean;
  effectiveRole: AppRole | null;
  workshopExists: boolean;
}> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.email || !user.emailVerified) {
    return {
      uid: '',
      email: '',
      isBootstrappedOwner: false,
      effectiveRole: null,
      workshopExists: false,
    };
  }
  const email = user.email.trim().toLowerCase();
  const isBootstrappedOwner = email === WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL.toLowerCase();
  const wsPath = `workshops/${workshopId}`;

  let wsExists = false;
  let wsOwnerUid = '';
  try {
    const wsSnap = await getDoc(doc(db, 'workshops', workshopId));
    wsExists = wsSnap.exists();
    if (wsExists) {
      knownDocPaths.add(wsPath);
      const d = wsSnap.data() as { ownerUid?: string; cloudRevision?: number };
      wsOwnerUid = String(d.ownerUid || '');
      if (typeof d.cloudRevision === 'number' && d.cloudRevision > cloudRevisionCounter) {
        cloudRevisionCounter = d.cloudRevision;
      }
    }
  } catch (error) {
    // Non-staff user gets permission-denied on workshops/{workshopId}
    if (!isBootstrappedOwner) {
      // Check staffAccess first before failing
      wsExists = false;
    } else {
      handleFirestoreError(error, OperationType.GET, wsPath);
    }
  }

  if (isBootstrappedOwner || (wsExists && wsOwnerUid === user.uid)) {
    return {
      uid: user.uid,
      email,
      isBootstrappedOwner,
      effectiveRole: 'OWNER',
      workshopExists: wsExists,
    };
  }

  const grantPath = `workshops/${workshopId}/staffAccess/${user.uid}`;
  try {
    const grantSnap = await getDoc(doc(db, 'workshops', workshopId, 'staffAccess', user.uid));
    if (grantSnap.exists()) {
      knownDocPaths.add(grantPath);
      const gd = grantSnap.data() as { active?: boolean; role?: AppRole };
      if (gd.active) {
        return {
          uid: user.uid,
          email,
          isBootstrappedOwner: false,
          effectiveRole: safeRole(gd.role),
          workshopExists: true,
        };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, grantPath);
  }

  return {
    uid: user.uid,
    email,
    isBootstrappedOwner: false,
    effectiveRole: null,
    workshopExists: wsExists,
  };
}

async function ensureUserProfileDoc(
  uid: string,
  email: string,
  displayName: string,
  photoUrl: string | null,
  workshopId: string
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const safeFields = {
    uid: toSafeFirestoreId(uid, 'uid'),
    email: safeEmail(email),
    displayName: clipReqStr(displayName || email, 160, 'User ReShoes'),
    photoUrl: clipOptStr(photoUrl, 500),
    role: 'USER',
    workshopId,
  };
  const digest = stableDigest(safeFields);
  if (knownDocPaths.has(path) && syncedDigests.get(path) === digest) {
    return;
  }
  try {
    const existing = knownDocPaths.has(path) ? null : await getDoc(ref);
    if (existing && existing.exists()) {
      knownDocPaths.add(path);
    }
    if (!knownDocPaths.has(path)) {
      await setDoc(ref, {
        ...safeFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownDocPaths.add(path);
    } else {
      await updateDoc(ref, {
        email: safeFields.email,
        displayName: safeFields.displayName,
        photoUrl: safeFields.photoUrl,
        workshopId: safeFields.workshopId,
        updatedAt: serverTimestamp(),
      });
    }
    syncedDigests.set(path, digest);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function normalizeDocSnapshotForDigest(data: Record<string, unknown>): Record<string, unknown> {
  const { createdAt: _ca, updatedAt: _ua, ...rest } = data;
  void _ca;
  void _ua;
  return rest;
}

async function hydrateKnownDocsForRole(workshopId: string, role: AppRole): Promise<void> {
  const subCollections: string[] = ['orders', 'shoes', 'assignments', 'photos', 'ledgerRecords'];
  if (role === 'OWNER') {
    subCollections.push('staffAccess', 'members', 'customers', 'configDocs');
  } else if (role === 'ADMIN' || role === 'QC_INSPECTOR') {
    subCollections.push('members', 'customers');
  }

  for (const sub of subCollections) {
    const colPath = `workshops/${workshopId}/${sub}`;
    const constraints: QueryConstraint[] = [];
    if (sub === 'ledgerRecords' && role === 'TECHNICIAN') {
      constraints.push(where('recordKind', 'in', NON_SENSITIVE_LEDGER_KINDS.slice(0, 10)));
    }
    const docs = await fetchPaginatedDocs(colPath, constraints);
    for (const d of docs) {
      const p = `${colPath}/${d.id}`;
      knownDocPaths.add(p);
      syncedDigests.set(p, stableDigest(normalizeDocSnapshotForDigest(d.data())));
    }
  }

  if (role === 'TECHNICIAN') {
    // Also check second half of non-sensitive ledger kinds (Firestore IN supports max 30, already single list <=13, kept clean)
    const extraKinds = NON_SENSITIVE_LEDGER_KINDS.slice(10);
    if (extraKinds.length > 0) {
      const colPath = `workshops/${workshopId}/ledgerRecords`;
      const docs = await fetchPaginatedDocs(colPath, [where('recordKind', 'in', extraKinds)]);
      for (const d of docs) {
        const p = `${colPath}/${d.id}`;
        knownDocPaths.add(p);
        syncedDigests.set(p, stableDigest(normalizeDocSnapshotForDigest(d.data())));
      }
    }
  }

  if (role === 'ADMIN' || role === 'QC_INSPECTOR') {
    for (const docKind of ADMIN_READABLE_CONFIG_KINDS) {
      const p = `workshops/${workshopId}/configDocs/${docKind}`;
      try {
        const snap = await getDoc(doc(db, 'workshops', workshopId, 'configDocs', docKind));
        if (snap.exists()) {
          knownDocPaths.add(p);
          syncedDigests.set(p, stableDigest(normalizeDocSnapshotForDigest(snap.data())));
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, p);
      }
    }
  }
}

export interface SyncToFirestoreParams {
  state: PersistedState;
  actorName: string;
  pinRecords?: PinRecordEntry[];
  forceFull?: boolean;
  workshopId?: string;
}

export interface SyncToFirestoreResult {
  synced: boolean;
  reason?: string;
  writtenCount: number;
  deletedCount: number;
  skippedOversizedPhotos: number;
  cloudRevision: number;
  ordersCount: number;
  shoesCount: number;
}

export async function syncWorkshopStateToFirestore(
  params: SyncToFirestoreParams
): Promise<SyncToFirestoreResult> {
  const workshopId = params.workshopId ?? WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID;
  const user = firebaseAuth.currentUser;
  if (!user || !user.email || !user.emailVerified) {
    return {
      synced: false,
      reason: 'AUTH_REQUIRED',
      writtenCount: 0,
      deletedCount: 0,
      skippedOversizedPhotos: 0,
      cloudRevision: cloudRevisionCounter,
      ordersCount: params.state.orders.length,
      shoesCount: params.state.shoes.length,
    };
  }

  await ensureUserProfileDoc(
    user.uid,
    user.email,
    user.displayName || params.actorName || user.email,
    user.photoURL ?? null,
    workshopId
  );

  const access = await resolveVerifiedRoleForCurrentUser(workshopId);
  if (!access.effectiveRole) {
    return {
      synced: false,
      reason: 'NO_STAFF_GRANT',
      writtenCount: 0,
      deletedCount: 0,
      skippedOversizedPhotos: 0,
      cloudRevision: cloudRevisionCounter,
      ordersCount: params.state.orders.length,
      shoesCount: params.state.shoes.length,
    };
  }

  const role = access.effectiveRole;
  const uid = access.uid;

  // Ensure /workshops/{workshopId} root doc exists first (only Bootstrapped Owner can create it)
  const wsPath = `workshops/${workshopId}`;
  const wsRef = doc(db, 'workshops', workshopId);
  if (!access.workshopExists) {
    if (!access.isBootstrappedOwner) {
      return {
        synced: false,
        reason: 'WORKSHOP_NOT_INITIALIZED',
        writtenCount: 0,
        deletedCount: 0,
        skippedOversizedPhotos: 0,
        cloudRevision: cloudRevisionCounter,
        ordersCount: params.state.orders.length,
        shoesCount: params.state.shoes.length,
      };
    }
    try {
      cloudRevisionCounter = Math.max(cloudRevisionCounter + 1, 1);
      await setDoc(wsRef, {
        id: workshopId,
        ownerUid: toSafeFirestoreId(uid, 'uid'),
        ownerEmail: safeEmail(access.email),
        shopName: clipReqStr(params.state.settings.shopName, 160, 'ReShoes Banjarbaru'),
        schemaVersion: 4,
        cloudRevision: cloudRevisionCounter,
        ordersCount: params.state.orders.length,
        shoesCount: params.state.shoes.length,
        assignmentsCount: params.state.assignments.length,
        customersCount: params.state.customers.length,
        photosCount: params.state.workPhotos.length + params.state.orderPhotos.length,
        lastSyncedByUid: toSafeFirestoreId(uid, 'uid'),
        lastSyncedByName: clipReqStr(params.actorName, 160, 'Owner ReShoes'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownDocPaths.add(wsPath);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, wsPath);
    }
  }

  const sessionKey = `${workshopId}:${uid}:${role}`;
  if (hydratedSessionKey !== sessionKey || params.forceFull) {
    await hydrateKnownDocsForRole(workshopId, role);
    hydratedSessionKey = sessionKey;
  }

  const desiredPaths = new Set<string>();
  const ops: PendingWriteOp[] = [];
  let skippedOversizedPhotos = 0;

  const enqueueRecord = (
    path: string,
    fullFields: Record<string, unknown>,
    updateFields: Record<string, unknown>,
    skipIfExists = false
  ) => {
    desiredPaths.add(path);
    const digest = stableDigest(fullFields);
    const exists = knownDocPaths.has(path);
    if (exists && skipIfExists) return;
    if (exists && syncedDigests.get(path) === digest) return;

    if (!exists) {
      ops.push({ kind: 'create', path, fields: fullFields, digest });
    } else {
      ops.push({ kind: 'update', path, updateFields, digest });
    }
  };

  // 1. OWNER: staffAccess + members + ownerPinRecords
  if (role === 'OWNER') {
    const usersByEmail = new Map<string, string>();
    try {
      const userDocs = await fetchPaginatedDocs('users');
      for (const u of userDocs) {
        const ud = u.data() as { email?: string; uid?: string };
        if (ud.email && ud.uid) {
          usersByEmail.set(ud.email.trim().toLowerCase(), ud.uid);
        }
      }
    } catch {
      // Optional enrichment from /users directory
    }

    const grantedUids = new Set<string>();
    const ownerMember = params.state.members.find((m) => m.role === 'OWNER' && m.active) ?? params.state.members[0];
    if (ownerMember) {
      grantedUids.add(uid);
      const ownerGrantPath = `workshops/${workshopId}/staffAccess/${uid}`;
      const ownerGrantFields = {
        uid: toSafeFirestoreId(uid, 'uid'),
        workshopId,
        memberId: toSafeFirestoreId(ownerMember.id, 'acc'),
        email: safeEmail(access.email),
        role: 'OWNER' as AppRole,
        active: true,
        grantedByUid: toSafeFirestoreId(uid, 'uid'),
      };
      enqueueRecord(ownerGrantPath, ownerGrantFields, {
        memberId: ownerGrantFields.memberId,
        email: ownerGrantFields.email,
        role: ownerGrantFields.role,
        active: ownerGrantFields.active,
        grantedByUid: ownerGrantFields.grantedByUid,
      });
    }

    for (const member of params.state.members) {
      const emailLower = member.email.trim().toLowerCase();
      const targetUid = member.firebaseUid || usersByEmail.get(emailLower);
      if (targetUid && isValidFirestoreId(targetUid) && !grantedUids.has(targetUid)) {
        grantedUids.add(targetUid);
        const saPath = `workshops/${workshopId}/staffAccess/${targetUid}`;
        const saFields = {
          uid: targetUid,
          workshopId,
          memberId: toSafeFirestoreId(member.id, 'acc'),
          email: safeEmail(member.email),
          role: safeRole(member.role),
          active: Boolean(member.active),
          grantedByUid: toSafeFirestoreId(uid, 'uid'),
        };
        enqueueRecord(saPath, saFields, {
          memberId: saFields.memberId,
          email: saFields.email,
          role: saFields.role,
          active: saFields.active,
          grantedByUid: saFields.grantedByUid,
        });
      }

      const memberFields = buildMemberRecordFields(member, workshopId, uid);
      const memberPath = `workshops/${workshopId}/members/${memberFields.id}`;
      enqueueRecord(memberPath, memberFields, {
        uid: memberFields.uid,
        email: memberFields.email,
        displayName: memberFields.displayName,
        role: memberFields.role,
        slotCode: memberFields.slotCode,
        linkedTechnicianId: memberFields.linkedTechnicianId,
        hasPin: memberFields.hasPin,
        pinUpdatedAt: memberFields.pinUpdatedAt,
        active: memberFields.active,
        recordUpdatedAt: memberFields.recordUpdatedAt,
      });
    }

    if (params.pinRecords) {
      const pinDocFields = buildConfigDocFields('ownerPinRecords', workshopId, uid, {
        dataMap: { count: params.pinRecords.length },
        itemsList: params.pinRecords.map((p) => ({
          memberId: String(p.memberId),
          pinHash: String(p.pinHash),
          updatedAt: finiteNum(p.updatedAt, Date.now()),
        })),
      });
      enqueueRecord(`workshops/${workshopId}/configDocs/ownerPinRecords`, pinDocFields, {
        dataMap: pinDocFields.dataMap,
        itemsList: pinDocFields.itemsList,
      });
    }
  }

  // 2. OWNER & ADMIN: configDocs + customers
  if (role === 'OWNER' || role === 'ADMIN' || role === 'QC_INSPECTOR') {
    const configPayloads: Array<[ConfigDocKind, { dataMap?: Record<string, unknown> | null; itemsList?: Array<Record<string, unknown>> }]> = [
      ['settings', { dataMap: { ...params.state.settings } as Record<string, unknown>, itemsList: [] }],
      ['ownerTarget', { dataMap: { ...params.state.ownerTarget } as Record<string, unknown>, itemsList: [] }],
      ['printerSettings', { dataMap: { ...params.state.printerSettings } as Record<string, unknown>, itemsList: [] }],
      ['templates', { dataMap: { count: params.state.templates.length }, itemsList: params.state.templates as unknown as Array<Record<string, unknown>> }],
      ['catalogItems', { dataMap: { count: params.state.catalogItems.length }, itemsList: params.state.catalogItems as unknown as Array<Record<string, unknown>> }],
      ['inventoryItems', { dataMap: { count: params.state.inventoryItems.length }, itemsList: params.state.inventoryItems as unknown as Array<Record<string, unknown>> }],
      ['technicians', { dataMap: { count: params.state.technicians.length }, itemsList: params.state.technicians as unknown as Array<Record<string, unknown>> }],
      ['whatsappTemplates', { dataMap: { count: params.state.whatsappTemplates.length }, itemsList: params.state.whatsappTemplates as unknown as Array<Record<string, unknown>> }],
      ['partners', { dataMap: { count: params.state.partners.length }, itemsList: params.state.partners as unknown as Array<Record<string, unknown>> }],
      ['invites', { dataMap: { count: params.state.invites.length }, itemsList: params.state.invites as unknown as Array<Record<string, unknown>> }],
    ];

    for (const [docKind, val] of configPayloads) {
      const cfgFields = buildConfigDocFields(docKind, workshopId, uid, val);
      enqueueRecord(`workshops/${workshopId}/configDocs/${docKind}`, cfgFields, {
        dataMap: cfgFields.dataMap,
        itemsList: cfgFields.itemsList,
      });
    }

    for (const customer of params.state.customers) {
      const cf = buildCustomerRecordFields(customer, workshopId, uid);
      enqueueRecord(`workshops/${workshopId}/customers/${cf.id}`, cf, {
        customerCode: cf.customerCode,
        name: cf.name,
        phone: cf.phone,
        address: cf.address,
        firstTxAt: cf.firstTxAt,
        lastTxAt: cf.lastTxAt,
        totalOrders: cf.totalOrders,
        totalPairs: cf.totalPairs,
        totalSpentRp: cf.totalSpentRp,
        segment: cf.segment,
        notes: cf.notes,
        recordUpdatedAt: cf.recordUpdatedAt,
      });
    }
  }

  // 3. Orders, Shoes, Assignments
  for (const order of params.state.orders) {
    const ofields = buildOrderRecordFields(order, workshopId, uid);
    const oPath = `workshops/${workshopId}/orders/${ofields.id}`;
    if (role === 'TECHNICIAN') {
      if (knownDocPaths.has(oPath) && order.status !== 'ARCHIVED') {
        enqueueRecord(oPath, ofields, {
          status: ofields.status,
          recordUpdatedAt: ofields.recordUpdatedAt,
        });
      } else {
        desiredPaths.add(oPath);
      }
    } else if (role === 'ADMIN' || role === 'QC_INSPECTOR') {
      const isExistingArchived = knownDocPaths.has(oPath) && syncedDigests.get(oPath)?.includes('"status":"ARCHIVED"');
      if (!isExistingArchived) {
        enqueueRecord(oPath, ofields, {
          orderNumber: ofields.orderNumber,
          entityType: ofields.entityType,
          customerId: ofields.customerId,
          partnerId: ofields.partnerId,
          partnerName: ofields.partnerName,
          partnerOrderNumber: ofields.partnerOrderNumber,
          customerName: ofields.customerName,
          customerPhone: ofields.customerPhone,
          notes: ofields.notes,
          status: ofields.status,
          totalShoes: ofields.totalShoes,
          archived: ofields.archived,
          archiveBatchId: ofields.archiveBatchId,
          deadlineMillis: ofields.deadlineMillis,
          recordUpdatedAt: ofields.recordUpdatedAt,
          posSubtotalRp: ofields.posSubtotalRp,
          expressFeeRp: ofields.expressFeeRp,
          deliveryFeeRp: ofields.deliveryFeeRp,
          discountRp: ofields.discountRp,
          otherDirectCostRp: ofields.otherDirectCostRp,
          totalBillRp: ofields.totalBillRp,
          downPaymentRp: ofields.downPaymentRp,
          amountPaidRp: ofields.amountPaidRp,
          paymentStatus: ofields.paymentStatus,
          paymentMethod: ofields.paymentMethod,
          orderSource: ofields.orderSource,
          recognizedAtMillis: ofields.recognizedAtMillis,
        });
      } else {
        desiredPaths.add(oPath);
      }
    } else {
      enqueueRecord(oPath, ofields, {
        orderNumber: ofields.orderNumber,
        entityType: ofields.entityType,
        customerId: ofields.customerId,
        partnerId: ofields.partnerId,
        partnerName: ofields.partnerName,
        partnerOrderNumber: ofields.partnerOrderNumber,
        customerName: ofields.customerName,
        customerPhone: ofields.customerPhone,
        notes: ofields.notes,
        status: ofields.status,
        totalShoes: ofields.totalShoes,
        archived: ofields.archived,
        archiveBatchId: ofields.archiveBatchId,
        deadlineMillis: ofields.deadlineMillis,
        recordUpdatedAt: ofields.recordUpdatedAt,
        posSubtotalRp: ofields.posSubtotalRp,
        expressFeeRp: ofields.expressFeeRp,
        deliveryFeeRp: ofields.deliveryFeeRp,
        discountRp: ofields.discountRp,
        otherDirectCostRp: ofields.otherDirectCostRp,
        totalBillRp: ofields.totalBillRp,
        downPaymentRp: ofields.downPaymentRp,
        amountPaidRp: ofields.amountPaidRp,
        paymentStatus: ofields.paymentStatus,
        paymentMethod: ofields.paymentMethod,
        orderSource: ofields.orderSource,
        recognizedAtMillis: ofields.recognizedAtMillis,
      });
    }
  }

  for (const shoe of params.state.shoes) {
    const sf = buildShoeRecordFields(shoe, workshopId, uid);
    const sPath = `workshops/${workshopId}/shoes/${sf.id}`;
    if (role === 'TECHNICIAN') {
      if (knownDocPaths.has(sPath) && shoe.status !== 'ARCHIVED') {
        enqueueRecord(sPath, sf, {
          status: sf.status,
          currentStageIndex: sf.currentStageIndex,
          queueStatus: sf.queueStatus,
          stageTransitionFlag: sf.stageTransitionFlag,
          lastStageTransitionAtMillis: sf.lastStageTransitionAtMillis,
          recordUpdatedAt: sf.recordUpdatedAt,
        });
      } else {
        desiredPaths.add(sPath);
      }
    } else {
      const isExistingArchived = knownDocPaths.has(sPath) && syncedDigests.get(sPath)?.includes('"status":"ARCHIVED"');
      if (role !== 'OWNER' && isExistingArchived) {
        desiredPaths.add(sPath);
        continue;
      }
      enqueueRecord(sPath, sf, {
        orderId: sf.orderId,
        orderNumber: sf.orderNumber,
        shoeCode: sf.shoeCode,
        queueCode: sf.queueCode,
        entityType: sf.entityType,
        customerId: sf.customerId,
        partnerId: sf.partnerId,
        partnerName: sf.partnerName,
        customerName: sf.customerName,
        brand: sf.brand,
        model: sf.model,
        color: sf.color,
        material: sf.material,
        serviceCode: sf.serviceCode,
        serviceName: sf.serviceName,
        serviceLines: sf.serviceLines,
        templateId: sf.templateId,
        templateVersion: sf.templateVersion,
        initialConditionNotes: sf.initialConditionNotes,
        qrPayload: sf.qrPayload,
        status: sf.status,
        currentStageIndex: sf.currentStageIndex,
        totalStages: sf.totalStages,
        archived: sf.archived,
        archiveBatchId: sf.archiveBatchId,
        deadlineMillis: sf.deadlineMillis,
        recordUpdatedAt: sf.recordUpdatedAt,
        serviceCatalogCode: sf.serviceCatalogCode,
        financialCategory: sf.financialCategory,
        posPriceRp: sf.posPriceRp,
        directMaterialCostRp: sf.directMaterialCostRp,
        otherDirectCostRp: sf.otherDirectCostRp,
        recognizedRevenueAtMillis: sf.recognizedRevenueAtMillis,
        globalQueueSeq: sf.globalQueueSeq,
        queueStatus: sf.queueStatus,
        holdReason: sf.holdReason,
        heldById: sf.heldById,
        heldAtMillis: sf.heldAtMillis,
        stageTransitionFlag: sf.stageTransitionFlag,
        lastStageTransitionAtMillis: sf.lastStageTransitionAtMillis,
        isExpressPriority: sf.isExpressPriority,
        priorityReason: sf.priorityReason,
      });
    }
  }

  for (const asg of params.state.assignments) {
    const af = buildAssignmentRecordFields(asg, workshopId, uid);
    const aPath = `workshops/${workshopId}/assignments/${af.id}`;
    if (role === 'TECHNICIAN') {
      if (knownDocPaths.has(aPath) && asg.status !== 'ARCHIVED') {
        enqueueRecord(aPath, af, {
          status: af.status,
          technicianId: af.technicianId,
          technicianName: af.technicianName,
          assignedToAccountId: af.assignedToAccountId,
          workNotes: af.workNotes,
          photoCount: af.photoCount,
          claimedAtMillis: af.claimedAtMillis,
          startedAtMillis: af.startedAtMillis,
          completedAtMillis: af.completedAtMillis,
          approvedAtMillis: af.approvedAtMillis,
          recordUpdatedAt: af.recordUpdatedAt,
        });
      } else {
        desiredPaths.add(aPath);
      }
    } else {
      const isExistingArchived = knownDocPaths.has(aPath) && syncedDigests.get(aPath)?.includes('"status":"ARCHIVED"');
      if (role !== 'OWNER' && isExistingArchived) {
        desiredPaths.add(aPath);
        continue;
      }
      enqueueRecord(aPath, af, {
        orderId: af.orderId,
        orderNumber: af.orderNumber,
        shoeId: af.shoeId,
        shoeCode: af.shoeCode,
        shoeSummary: af.shoeSummary,
        serviceCode: af.serviceCode,
        serviceName: af.serviceName,
        stageCode: af.stageCode,
        stageName: af.stageName,
        stageOrder: af.stageOrder,
        requiredSkill: af.requiredSkill,
        estimatedMinutes: af.estimatedMinutes,
        wageSnapshotRp: af.wageSnapshotRp,
        requireQc: af.requireQc,
        requirePhotoBefore: af.requirePhotoBefore,
        requirePhotoProcess: af.requirePhotoProcess,
        requirePhotoAfter: af.requirePhotoAfter,
        status: af.status,
        technicianId: af.technicianId,
        technicianName: af.technicianName,
        assignedToAccountId: af.assignedToAccountId,
        workNotes: af.workNotes,
        qcRejectionReason: af.qcRejectionReason,
        reworkCount: af.reworkCount,
        photoCount: af.photoCount,
        archived: af.archived,
        archiveBatchId: af.archiveBatchId,
        deadlineMillis: af.deadlineMillis,
        queueNumber: af.queueNumber,
        stageQueueKey: af.stageQueueKey,
        claimedAtMillis: af.claimedAtMillis,
        startedAtMillis: af.startedAtMillis,
        completedAtMillis: af.completedAtMillis,
        approvedAtMillis: af.approvedAtMillis,
        recordUpdatedAt: af.recordUpdatedAt,
      });
    }
  }

  // 4. Photos (immutable create; owner-only metadata update)
  for (const wp of params.state.workPhotos) {
    const pf = buildPhotoRecordFields({ kind: 'WORK', item: wp }, workshopId, uid);
    if (!pf) {
      skippedOversizedPhotos += 1;
      continue;
    }
    const pPath = `workshops/${workshopId}/photos/${pf.id}`;
    enqueueRecord(pPath, pf, { caption: pf.caption, isPrimary: pf.isPrimary }, role !== 'OWNER');
  }
  for (const op of params.state.orderPhotos) {
    const pf = buildPhotoRecordFields({ kind: 'ORDER', item: op }, workshopId, uid);
    if (!pf) {
      skippedOversizedPhotos += 1;
      continue;
    }
    const pPath = `workshops/${workshopId}/photos/${pf.id}`;
    enqueueRecord(pPath, pf, { caption: pf.caption, isPrimary: pf.isPrimary }, role !== 'OWNER');
  }

  // 5. Normalized Ledger Records
  const ledgerSources: Array<{
    kind: LedgerKind;
    rows: Array<Record<string, unknown>>;
    getId: (r: Record<string, unknown>) => string;
    getEntityId: (r: Record<string, unknown>) => string;
    getPeriodMonth?: (r: Record<string, unknown>) => string | null;
    getCreatedAt: (r: Record<string, unknown>) => number;
  }> = [
    {
      kind: 'EARNING',
      rows: params.state.earnings as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.assignmentId || r.id),
      getPeriodMonth: (r) => String(r.periodMonth || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'PAYROLL',
      rows: params.state.payrolls as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.technicianId || r.id),
      getPeriodMonth: (r) => String(r.periodMonth || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'PAYROLL_PAYMENT',
      rows: params.state.payrollPayments as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.payrollId || r.id),
      getPeriodMonth: (r) => String(r.periodMonth || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'ADJUSTMENT',
      rows: params.state.adjustments as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.payrollId || r.id),
      getPeriodMonth: (r) => String(r.periodMonth || ''),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'QC',
      rows: params.state.qcInspections as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.assignmentId || r.shoeId || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'STAGE_HISTORY',
      rows: params.state.stageHistory.slice(0, 300) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.shoeId || r.assignmentId || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'NOTIFICATION',
      rows: params.state.notifications.slice(0, 200) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.workOrderId || r.userId || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'QUEUE_OVERRIDE',
      rows: params.state.queueOverrides as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.workOrderId || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'PROD_AUDIT',
      rows: params.state.productionAuditLogs.slice(0, 250) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.entityId || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'AUDIT',
      rows: params.state.auditLogs.slice(0, 250) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.entityId || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'OPEX',
      rows: params.state.operatingExpenses as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.categoryCode || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'OTHER_FIN',
      rows: params.state.otherFinancialEntries as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.entryType || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'FIN_SNAPSHOT',
      rows: params.state.financialSnapshots as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.periodLabel || r.id),
      getCreatedAt: (r) => finiteNum(r.lockedAtMillis, Date.now()),
    },
    {
      kind: 'HOLD_REQUEST',
      rows: params.state.holdRequests as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.shoeId || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'REWORK',
      rows: params.state.reworkRecords as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.shoeId || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'INV_MOVEMENT',
      rows: params.state.inventoryMovements.slice(0, 250) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.itemId || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'PAIR_USAGE',
      rows: params.state.pairInventoryUsage as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.shoeId || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'PAYMENT_TX',
      rows: params.state.paymentTransactions as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.orderId || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'ARCHIVE_BATCH',
      rows: params.state.archiveBatches as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.periodLabel || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'WA_LOG',
      rows: params.state.whatsappLogs.slice(0, 200) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.orderId || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
    {
      kind: 'GOOGLE_SYNC',
      rows: params.state.googleSyncLogs.slice(0, 100) as unknown as Array<Record<string, unknown>>,
      getId: (r) => String(r.id),
      getEntityId: (r) => String(r.syncType || r.id),
      getCreatedAt: (r) => finiteNum(r.createdAt, Date.now()),
    },
  ];

  for (const src of ledgerSources) {
    if (role === 'TECHNICIAN' && !TECH_ALLOWED_LEDGER_SET.has(src.kind)) {
      continue;
    }
    for (const row of src.rows) {
      if (!row) continue;
      const rawId = src.getId(row);
      const lf = buildLedgerRecordFields(
        src.kind,
        rawId,
        src.getEntityId(row),
        src.getPeriodMonth ? src.getPeriodMonth(row) : null,
        src.getCreatedAt(row),
        row,
        workshopId,
        uid
      );
      const lPath = `workshops/${workshopId}/ledgerRecords/${lf.id}`;
      enqueueRecord(lPath, lf, {
        periodMonth: lf.periodMonth,
        recordCreatedAt: lf.recordCreatedAt,
        payload: lf.payload,
      });
    }
  }

  // 6. On forceFull or delete by OWNER: prune stale documents removed locally (orders, shoes, assignments, photos, customers, ledgerRecords, members)
  let deletedCount = 0;
  if (role === 'OWNER' && params.forceFull) {
    const deletablePrefixes = [
      `workshops/${workshopId}/orders/`,
      `workshops/${workshopId}/shoes/`,
      `workshops/${workshopId}/assignments/`,
      `workshops/${workshopId}/photos/`,
      `workshops/${workshopId}/customers/`,
      `workshops/${workshopId}/ledgerRecords/`,
      `workshops/${workshopId}/members/`,
    ];
    for (const existingPath of Array.from(knownDocPaths)) {
      if (deletablePrefixes.some((pfx) => existingPath.startsWith(pfx)) && !desiredPaths.has(existingPath)) {
        ops.push({ kind: 'delete', path: existingPath });
        deletedCount += 1;
      }
    }
  }

  const writeOpsCount = ops.filter((o) => o.kind !== 'delete').length;
  await commitWriteOps(ops);

  // 7. Update workshop meta summary counters if Owner/Admin and anything changed or meta not yet synced
  if ((role === 'OWNER' || role === 'ADMIN' || role === 'QC_INSPECTOR') && (ops.length > 0 || !syncedDigests.has(wsPath))) {
    cloudRevisionCounter += 1;
    const metaUpdate: Record<string, FieldValue | string | number> = {
      cloudRevision: cloudRevisionCounter,
      ordersCount: params.state.orders.length,
      shoesCount: params.state.shoes.length,
      assignmentsCount: params.state.assignments.length,
      customersCount: params.state.customers.length,
      photosCount: params.state.workPhotos.length + params.state.orderPhotos.length,
      lastSyncedByUid: toSafeFirestoreId(uid, 'uid'),
      lastSyncedByName: clipReqStr(params.actorName, 160, 'User'),
      updatedAt: serverTimestamp(),
    };
    if (role === 'OWNER') {
      metaUpdate.shopName = clipReqStr(params.state.settings.shopName, 160, 'ReShoes Banjarbaru');
      metaUpdate.schemaVersion = 4;
    }
    try {
      await updateDoc(wsRef, metaUpdate);
      syncedDigests.set(wsPath, stableDigest({ rev: cloudRevisionCounter, orders: params.state.orders.length }));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, wsPath);
    }
  }

  return {
    synced: true,
    writtenCount: writeOpsCount,
    deletedCount,
    skippedOversizedPhotos,
    cloudRevision: cloudRevisionCounter,
    ordersCount: params.state.orders.length,
    shoesCount: params.state.shoes.length,
  };
}

export async function deleteOrderDocsFromFirestore(
  orderId: string,
  shoeIds: string[],
  assignmentIds: string[],
  workshopId = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): Promise<void> {
  const access = await resolveVerifiedRoleForCurrentUser(workshopId);
  if (access.effectiveRole !== 'OWNER') return;
  const ops: PendingWriteOp[] = [];
  const oPath = `workshops/${workshopId}/orders/${toSafeFirestoreId(orderId, 'ord')}`;
  ops.push({ kind: 'delete', path: oPath });
  for (const sid of shoeIds) {
    ops.push({ kind: 'delete', path: `workshops/${workshopId}/shoes/${toSafeFirestoreId(sid, 'shoe')}` });
  }
  for (const aid of assignmentIds) {
    ops.push({ kind: 'delete', path: `workshops/${workshopId}/assignments/${toSafeFirestoreId(aid, 'asg')}` });
  }
  await commitWriteOps(ops);
}

export async function deleteSingleDocFromFirestore(path: string): Promise<void> {
  const segments = path.split('/');
  if (segments.length < 2) return;
  try {
    await deleteDoc(doc(db, segments[0], ...segments.slice(1)));
    knownDocPaths.delete(path);
    syncedDigests.delete(path);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface FirestoreRestorePayload {
  exportedAt: number;
  schemaVersion: number;
  snapshot: Partial<PersistedState>;
  pinRecords?: PinRecordEntry[];
}

export async function loadBackupPayloadFromFirestore(
  workshopId = WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID
): Promise<FirestoreRestorePayload> {
  const access = await resolveVerifiedRoleForCurrentUser(workshopId);
  if (!access.effectiveRole) {
    throw new Error('Akun Gmail Anda belum terdaftar atau belum diberi izin akses Cloud Firestore oleh Owner.');
  }
  const role = access.effectiveRole;

  const configKindsToRead: ConfigDocKind[] =
    role === 'OWNER'
      ? ALL_CONFIG_KINDS
      : role === 'ADMIN' || role === 'QC_INSPECTOR'
        ? ADMIN_READABLE_CONFIG_KINDS
        : TECH_READABLE_CONFIG_KINDS;

  const configResults = new Map<ConfigDocKind, { dataMap: Record<string, unknown> | null; itemsList: Array<Record<string, unknown>> }>();
  for (const kind of configKindsToRead) {
    const p = `workshops/${workshopId}/configDocs/${kind}`;
    try {
      const snap = await getDoc(doc(db, 'workshops', workshopId, 'configDocs', kind));
      if (snap.exists()) {
        knownDocPaths.add(p);
        const d = snap.data() as { dataMap?: Record<string, unknown> | null; itemsList?: Array<Record<string, unknown>> };
        configResults.set(kind, {
          dataMap: d.dataMap ?? null,
          itemsList: Array.isArray(d.itemsList) ? d.itemsList : [],
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, p);
    }
  }

  const membersDocs =
    role === 'OWNER' || role === 'ADMIN' || role === 'QC_INSPECTOR'
      ? await fetchPaginatedDocs(`workshops/${workshopId}/members`)
      : [];
  const customersDocs =
    role === 'OWNER' || role === 'ADMIN' || role === 'QC_INSPECTOR'
      ? await fetchPaginatedDocs(`workshops/${workshopId}/customers`)
      : [];
  const ordersDocs = await fetchPaginatedDocs(`workshops/${workshopId}/orders`);
  const shoesDocs = await fetchPaginatedDocs(`workshops/${workshopId}/shoes`);
  const assignmentsDocs = await fetchPaginatedDocs(`workshops/${workshopId}/assignments`);
  const photosDocs = await fetchPaginatedDocs(`workshops/${workshopId}/photos`);

  const ledgerDocs =
    role === 'TECHNICIAN'
      ? [
          ...(await fetchPaginatedDocs(`workshops/${workshopId}/ledgerRecords`, [
            where('recordKind', 'in', NON_SENSITIVE_LEDGER_KINDS.slice(0, 10)),
          ])),
          ...(await fetchPaginatedDocs(`workshops/${workshopId}/ledgerRecords`, [
            where('recordKind', 'in', NON_SENSITIVE_LEDGER_KINDS.slice(10)),
          ])),
        ]
      : await fetchPaginatedDocs(`workshops/${workshopId}/ledgerRecords`);

  const members: WorkshopMember[] = membersDocs.map((d) => {
    const r = d.data() as Record<string, unknown>;
    return {
      id: String(r.id),
      uid: String(r.id),
      firebaseUid: typeof r.uid === 'string' && r.uid !== r.id ? r.uid : null,
      email: String(r.email),
      displayName: String(r.displayName),
      role: safeRole(r.role),
      slotCode: String(r.slotCode),
      linkedTechnicianId: (r.linkedTechnicianId as string | null) ?? null,
      hasPin: Boolean(r.hasPin),
      pinUpdatedAt: optNum(r.pinUpdatedAt),
      active: Boolean(r.active),
      createdAt: finiteNum(r.recordCreatedAt, Date.now()),
      updatedAt: finiteNum(r.recordUpdatedAt, Date.now()),
    };
  });

  const customers: Customer[] = customersDocs.map((d) => {
    const r = d.data() as Record<string, unknown>;
    return {
      id: String(r.id),
      customerCode: String(r.customerCode),
      name: String(r.name),
      phone: String(r.phone ?? ''),
      address: (r.address as string | null) ?? null,
      firstTxAt: optNum(r.firstTxAt),
      lastTxAt: optNum(r.lastTxAt),
      totalOrders: finiteNum(r.totalOrders, 0),
      totalPairs: finiteNum(r.totalPairs, 0),
      totalSpentRp: finiteNum(r.totalSpentRp, 0),
      segment: (r.segment as Customer['segment']) ?? 'NEW',
      notes: (r.notes as string | null) ?? null,
      createdAt: finiteNum(r.recordCreatedAt, Date.now()),
      updatedAt: finiteNum(r.recordUpdatedAt, Date.now()),
    };
  });

  const orders: Order[] = ordersDocs.map((d) => {
    const r = d.data() as Record<string, unknown>;
    return {
      id: String(r.id),
      orderNumber: String(r.orderNumber),
      entityType: (r.entityType as Order['entityType']) ?? 'CUSTOMER',
      customerId: (r.customerId as string | null) ?? null,
      partnerId: (r.partnerId as string | null) ?? null,
      partnerName: (r.partnerName as string | null) ?? null,
      partnerOrderNumber: (r.partnerOrderNumber as string | null) ?? null,
      customerName: String(r.customerName),
      customerPhone: (r.customerPhone as string | null) ?? null,
      notes: (r.notes as string | null) ?? null,
      status: (r.status as Order['status']) ?? 'OPEN',
      totalShoes: finiteNum(r.totalShoes, 0),
      archived: Boolean(r.archived),
      archiveBatchId: (r.archiveBatchId as string | null) ?? null,
      deadlineMillis: finiteNum(r.deadlineMillis, Date.now()),
      createdAt: finiteNum(r.recordCreatedAt, Date.now()),
      updatedAt: finiteNum(r.recordUpdatedAt, Date.now()),
      posSubtotalRp: finiteNum(r.posSubtotalRp, 0),
      expressFeeRp: finiteNum(r.expressFeeRp, 0),
      deliveryFeeRp: finiteNum(r.deliveryFeeRp, 0),
      discountRp: finiteNum(r.discountRp, 0),
      otherDirectCostRp: finiteNum(r.otherDirectCostRp, 0),
      totalBillRp: finiteNum(r.totalBillRp, 0),
      downPaymentRp: finiteNum(r.downPaymentRp, 0),
      amountPaidRp: finiteNum(r.amountPaidRp, 0),
      paymentStatus: (r.paymentStatus as Order['paymentStatus']) ?? 'UNPAID',
      paymentMethod: (r.paymentMethod as string | null) ?? null,
      orderSource: (r.orderSource as Order['orderSource']) ?? 'POS_COUNTER',
      recognizedAtMillis: optNum(r.recognizedAtMillis),
    };
  });

  const shoes: Shoe[] = shoesDocs.map((d) => {
    const r = d.data() as Record<string, unknown>;
    return {
      id: String(r.id),
      orderId: String(r.orderId),
      orderNumber: String(r.orderNumber),
      shoeCode: String(r.shoeCode),
      queueCode: (r.queueCode as string | undefined) ?? undefined,
      entityType: (r.entityType as Shoe['entityType']) ?? 'CUSTOMER',
      customerId: (r.customerId as string | null) ?? null,
      partnerId: (r.partnerId as string | null) ?? null,
      partnerName: (r.partnerName as string | null) ?? null,
      customerName: String(r.customerName),
      brand: String(r.brand),
      model: (r.model as string | null) ?? null,
      color: (r.color as string | null) ?? null,
      material: (r.material as string | null) ?? null,
      serviceCode: safeServiceCode(r.serviceCode),
      serviceName: String(r.serviceName),
      serviceLines: Array.isArray(r.serviceLines) ? (r.serviceLines as Shoe['serviceLines']) : [],
      templateId: String(r.templateId),
      templateVersion: finiteNum(r.templateVersion, 1),
      initialConditionNotes: (r.initialConditionNotes as string | null) ?? null,
      qrPayload: String(r.qrPayload ?? ''),
      status: (r.status as Shoe['status']) ?? 'WAITING',
      currentStageIndex: finiteNum(r.currentStageIndex, 0),
      totalStages: finiteNum(r.totalStages, 1),
      archived: Boolean(r.archived),
      archiveBatchId: (r.archiveBatchId as string | null) ?? null,
      deadlineMillis: finiteNum(r.deadlineMillis, Date.now()),
      createdAt: finiteNum(r.recordCreatedAt, Date.now()),
      updatedAt: finiteNum(r.recordUpdatedAt, Date.now()),
      serviceCatalogCode: String(r.serviceCatalogCode ?? ''),
      financialCategory: (r.financialCategory as Shoe['financialCategory']) ?? 'DEEP_CLEANING',
      posPriceRp: finiteNum(r.posPriceRp, 0),
      directMaterialCostRp: finiteNum(r.directMaterialCostRp, 0),
      otherDirectCostRp: finiteNum(r.otherDirectCostRp, 0),
      recognizedRevenueAtMillis: optNum(r.recognizedRevenueAtMillis),
      globalQueueSeq: optNum(r.globalQueueSeq) ?? undefined,
      queueStatus: (r.queueStatus as Shoe['queueStatus']) ?? 'ACTIVE',
      holdReason: (r.holdReason as string | null) ?? null,
      heldById: (r.heldById as string | null) ?? null,
      heldAtMillis: optNum(r.heldAtMillis),
      stageTransitionFlag: Boolean(r.stageTransitionFlag),
      lastStageTransitionAtMillis: optNum(r.lastStageTransitionAtMillis),
      isExpressPriority: Boolean(r.isExpressPriority),
      priorityReason: (r.priorityReason as string | null) ?? null,
    };
  });

  const assignments: WorkAssignment[] = assignmentsDocs.map((d) => {
    const r = d.data() as Record<string, unknown>;
    return {
      id: String(r.id),
      orderId: String(r.orderId),
      orderNumber: String(r.orderNumber),
      shoeId: String(r.shoeId),
      shoeCode: String(r.shoeCode),
      shoeSummary: (r.shoeSummary as string | null) ?? null,
      serviceCode: safeServiceCode(r.serviceCode),
      serviceName: String(r.serviceName),
      stageCode: String(r.stageCode),
      stageName: String(r.stageName),
      stageOrder: finiteNum(r.stageOrder, 0),
      requiredSkill: safeServiceCode(r.requiredSkill),
      estimatedMinutes: finiteNum(r.estimatedMinutes, 30),
      wageSnapshotRp: finiteNum(r.wageSnapshotRp, 0),
      requireQc: Boolean(r.requireQc),
      requirePhotoBefore: Boolean(r.requirePhotoBefore),
      requirePhotoProcess: Boolean(r.requirePhotoProcess),
      requirePhotoAfter: Boolean(r.requirePhotoAfter),
      status: (r.status as WorkAssignment['status']) ?? 'READY',
      technicianId: (r.technicianId as string | null) ?? null,
      technicianName: (r.technicianName as string | null) ?? null,
      assignedToAccountId: (r.assignedToAccountId as string | null) ?? null,
      workNotes: (r.workNotes as string | null) ?? null,
      qcRejectionReason: (r.qcRejectionReason as string | null) ?? null,
      reworkCount: finiteNum(r.reworkCount, 0),
      photoCount: finiteNum(r.photoCount, 0),
      archived: Boolean(r.archived),
      archiveBatchId: (r.archiveBatchId as string | null) ?? null,
      deadlineMillis: finiteNum(r.deadlineMillis, Date.now()),
      queueNumber: optNum(r.queueNumber) ?? undefined,
      stageQueueKey: (r.stageQueueKey as string | undefined) ?? undefined,
      claimedAtMillis: optNum(r.claimedAtMillis),
      startedAtMillis: optNum(r.startedAtMillis),
      completedAtMillis: optNum(r.completedAtMillis),
      approvedAtMillis: optNum(r.approvedAtMillis),
      createdAt: finiteNum(r.recordCreatedAt, Date.now()),
      updatedAt: finiteNum(r.recordUpdatedAt, Date.now()),
    };
  });

  const workPhotos: WorkPhoto[] = [];
  const orderPhotos: OrderPhoto[] = [];
  for (const d of photosDocs) {
    const r = d.data() as Record<string, unknown>;
    if (r.kind === 'WORK') {
      workPhotos.push({
        id: String(r.id).replace(/^wp_/, ''),
        assignmentId: String(r.assignmentId ?? ''),
        shoeId: (r.shoeId as string | null) ?? null,
        shoeCode: (r.shoeCode as string | null) ?? null,
        photoType: (r.photoType as WorkPhoto['photoType']) ?? 'PROCESS',
        imageDataUrl: String(r.imageDataUrl ?? ''),
        caption: (r.caption as string | null) ?? null,
        uploadedById: String(r.uploadedById ?? ''),
        uploadedByName: String(r.uploadedByName ?? ''),
        fileSizeBytes: finiteNum(r.fileSizeBytes, 0),
        createdAt: finiteNum(r.recordCreatedAt, Date.now()),
      });
    } else {
      orderPhotos.push({
        id: String(r.id).replace(/^op_/, ''),
        orderId: String(r.orderId ?? ''),
        shoeId: (r.shoeId as string | null) ?? null,
        docType: (r.docType as OrderPhoto['docType']) ?? 'INITIAL_CONDITION',
        imageDataUrl: String(r.imageDataUrl ?? ''),
        isPrimary: Boolean(r.isPrimary),
        caption: (r.caption as string | null) ?? null,
        uploadedById: String(r.uploadedById ?? ''),
        uploadedByName: String(r.uploadedByName ?? ''),
        fileSizeBytes: finiteNum(r.fileSizeBytes, 0),
        createdAt: finiteNum(r.recordCreatedAt, Date.now()),
      });
    }
  }

  const byKind = new Map<LedgerKind, Array<Record<string, unknown>>>();
  for (const d of ledgerDocs) {
    const r = d.data() as { recordKind?: LedgerKind; payload?: Record<string, unknown> };
    if (!r.recordKind || !r.payload) continue;
    const list = byKind.get(r.recordKind) ?? [];
    list.push(r.payload);
    byKind.set(r.recordKind, list);
  }
  const sortNewest = <T extends { createdAt?: number }>(arr: T[]): T[] =>
    arr.sort((a, b) => finiteNum(b.createdAt, 0) - finiteNum(a.createdAt, 0));

  const snapshot: Partial<PersistedState> = {
    settings: (configResults.get('settings')?.dataMap as SystemSettings | undefined) ?? undefined,
    ownerTarget: (configResults.get('ownerTarget')?.dataMap as OwnerFinancialTarget | undefined) ?? undefined,
    printerSettings: (configResults.get('printerSettings')?.dataMap as PrinterReceiptSettings | undefined) ?? undefined,
    templates: configResults.get('templates')?.itemsList as ServiceTemplate[] | undefined,
    catalogItems: configResults.get('catalogItems')?.itemsList as MasterServiceItem[] | undefined,
    inventoryItems: configResults.get('inventoryItems')?.itemsList as InventoryItem[] | undefined,
    technicians: configResults.get('technicians')?.itemsList as Technician[] | undefined,
    whatsappTemplates: configResults.get('whatsappTemplates')?.itemsList as WhatsAppTemplate[] | undefined,
    partners: configResults.get('partners')?.itemsList as Partner[] | undefined,
    invites: configResults.get('invites')?.itemsList as WorkshopInvite[] | undefined,
    members: members.length > 0 ? members : undefined,
    customers,
    orders: orders.sort((a, b) => b.createdAt - a.createdAt),
    shoes,
    assignments,
    workPhotos: sortNewest(workPhotos),
    orderPhotos: sortNewest(orderPhotos),
    earnings: sortNewest((byKind.get('EARNING') ?? []) as unknown as TechnicianEarning[]),
    payrolls: sortNewest((byKind.get('PAYROLL') ?? []) as unknown as Payroll[]),
    payrollPayments: sortNewest((byKind.get('PAYROLL_PAYMENT') ?? []) as unknown as PayrollPayment[]),
    adjustments: sortNewest((byKind.get('ADJUSTMENT') ?? []) as unknown as FinancialAdjustment[]),
    qcInspections: sortNewest((byKind.get('QC') ?? []) as unknown as QcInspection[]),
    stageHistory: sortNewest((byKind.get('STAGE_HISTORY') ?? []) as unknown as StageProgressHistory[]),
    notifications: sortNewest((byKind.get('NOTIFICATION') ?? []) as unknown as ProductionNotification[]),
    queueOverrides: sortNewest((byKind.get('QUEUE_OVERRIDE') ?? []) as unknown as ProductionQueueOverride[]),
    productionAuditLogs: sortNewest((byKind.get('PROD_AUDIT') ?? []) as unknown as ProductionAuditLog[]),
    auditLogs: sortNewest((byKind.get('AUDIT') ?? []) as unknown as AuditLog[]),
    operatingExpenses: sortNewest((byKind.get('OPEX') ?? []) as unknown as OperatingExpense[]),
    otherFinancialEntries: sortNewest((byKind.get('OTHER_FIN') ?? []) as unknown as OtherFinancialEntry[]),
    financialSnapshots: ((byKind.get('FIN_SNAPSHOT') ?? []) as unknown as FinancialPeriodSnapshot[]).sort(
      (a, b) => b.lockedAtMillis - a.lockedAtMillis
    ),
    holdRequests: sortNewest((byKind.get('HOLD_REQUEST') ?? []) as unknown as HoldRequest[]),
    reworkRecords: sortNewest((byKind.get('REWORK') ?? []) as unknown as ReworkRecord[]),
    inventoryMovements: sortNewest((byKind.get('INV_MOVEMENT') ?? []) as unknown as InventoryMovement[]),
    pairInventoryUsage: sortNewest((byKind.get('PAIR_USAGE') ?? []) as unknown as PairInventoryUsage[]),
    paymentTransactions: sortNewest((byKind.get('PAYMENT_TX') ?? []) as unknown as PaymentTransaction[]),
    archiveBatches: sortNewest((byKind.get('ARCHIVE_BATCH') ?? []) as unknown as ArchiveBatch[]),
    whatsappLogs: sortNewest((byKind.get('WA_LOG') ?? []) as unknown as WhatsAppMessageLog[]),
    googleSyncLogs: sortNewest((byKind.get('GOOGLE_SYNC') ?? []) as unknown as GoogleSyncLog[]),
  };

  const pinRecords =
    role === 'OWNER'
      ? ((configResults.get('ownerPinRecords')?.itemsList ?? []) as unknown as PinRecordEntry[])
      : undefined;

  return {
    exportedAt: Date.now(),
    schemaVersion: 4,
    snapshot,
    pinRecords,
  };
}
