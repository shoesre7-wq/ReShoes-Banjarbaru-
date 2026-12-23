import type {
  MediaSourcePlatform,
  MediaStorageProvider,
  MediaUploadQueueItem,
  MediaUploadStatus,
  MediaVariant,
  OfflineMutationRecord,
} from '../types/models';
import { blobToDataUrl, optimizeImageIntoThreeTiers } from '../utils/imageOptimizer';
import { buildDriveMediaFileName } from './googleDriveMedia';
import {
  clearFirebaseStorageBlock,
  getConfiguredStorageBucket,
  uploadThreeTierToFirebaseStorage,
} from './firebaseStorageMedia';
import { firebaseAuth } from './gmailAuth';

const DEFAULT_WORKSHOP_ID = 'reshoes-banjarbaru';

const SYNC_DB_NAME = 'reshoes_enterprise_sync_v1';
const SYNC_DB_VERSION = 1;
const STORE_META = 'sync_meta';
const STORE_OUTBOX = 'mutation_outbox';
const STORE_MEDIA_QUEUE = 'media_upload_queue';
const STORE_MEDIA_CACHE = 'media_cache';

const MAX_MEDIA_CACHE_BYTES = 48 * 1024 * 1024; // 48 MB bounded local cache
const MAX_MEDIA_CACHE_ENTRIES = 280;
const BASE_RETRY_DELAY_MS = 1_500;
const MAX_RETRY_DELAY_MS = 20_000;
const DEFAULT_MAX_UPLOAD_RETRIES = 4;

export function detectSourcePlatform(): MediaSourcePlatform {
  if (typeof window !== 'undefined' && window.__RESHOES_NATIVE_APK__) {
    return 'ANDROID_APK';
  }
  return 'WEB';
}

export function computeRetryBackoffWithJitter(attempt: number, baseMs = BASE_RETRY_DELAY_MS, maxMs = MAX_RETRY_DELAY_MS): number {
  const safeAttempt = Math.max(1, attempt);
  const exp = Math.min(maxMs, baseMs * Math.pow(2, safeAttempt - 1));
  const jitter = Math.round(exp * (0.2 * Math.random()));
  return Math.min(maxMs, exp + jitter);
}

export interface SyncCursorStateMeta {
  id: 'cursor_state';
  deviceId: string;
  lastAppliedCursor: number;
  lastSyncAt: number | null;
  lastDurationMs: number;
  lastBytesTransferred: number;
}

interface MediaCacheEntry {
  cacheKey: string; // `${photoId}:${variant}`
  photoId: string;
  variant: MediaVariant;
  blob: Blob;
  sizeBytes: number;
  lastAccessedAt: number;
}

export interface OfflineSyncEngineStatus {
  deviceId: string;
  lastAppliedCursor: number;
  lastSyncAt: number | null;
  pendingMutationsCount: number;
  conflictMutationsCount: number;
  mediaQueueCounts: {
    localPending: number;
    waitingUpload: number;
    uploading: number;
    retrying: number;
    failed: number;
    completed: number;
    cancelled: number;
  };
  queueItems: Array<Omit<MediaUploadQueueItem, 'thumbnailBlob' | 'mediumBlob' | 'originalBlob'>>;
  outboxItems: OfflineMutationRecord[];
}

let sharedSyncDbPromise: Promise<IDBDatabase | null> | null = null;

function openSyncDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (sharedSyncDbPromise) {
    return sharedSyncDbPromise;
  }
  sharedSyncDbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(SYNC_DB_NAME, SYNC_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
          db.createObjectStore(STORE_OUTBOX, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA_QUEUE)) {
          db.createObjectStore(STORE_MEDIA_QUEUE, { keyPath: 'photoId' });
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA_CACHE)) {
          db.createObjectStore(STORE_MEDIA_CACHE, { keyPath: 'cacheKey' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // Ignore close error
          }
          sharedSyncDbPromise = null;
        };
        db.onclose = () => {
          sharedSyncDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        sharedSyncDbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        sharedSyncDbPromise = null;
        resolve(null);
      };
    } catch {
      sharedSyncDbPromise = null;
      resolve(null);
    }
  });
  return sharedSyncDbPromise;
}

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'device_server';
  const storageKey = 'reshoes_enterprise_device_id_v1';
  try {
    const existing = window.localStorage.getItem(storageKey);
    if (existing && existing.trim().length > 4) return existing.trim();
    const generated = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(storageKey, generated);
    return generated;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

const listeners = new Set<(status: OfflineSyncEngineStatus) => void>();
const memoryObjectUrls = new Map<string, string>();
let uploadWorkerInFlight: Promise<void> | null = null;
let uploadWorkerRerunRequested = false;
let outboxWorkerInFlight: Promise<void> | null = null;

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openSyncDb();
  if (!db) return [];
  try {
    return await new Promise<T[]>((resolve) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => resolve([]);
    });
  } catch {
    sharedSyncDbPromise = null;
    return [];
  }
}

async function idbGetOne<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openSyncDb();
  if (!db) return null;
  try {
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    sharedSyncDbPromise = null;
    return null;
  }
}

async function idbPut<T>(storeName: string, value: T): Promise<boolean> {
  const db = await openSyncDb();
  if (!db) return false;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    sharedSyncDbPromise = null;
    return false;
  }
}

async function idbDelete(storeName: string, key: string): Promise<boolean> {
  const db = await openSyncDb();
  if (!db) return false;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    sharedSyncDbPromise = null;
    return false;
  }
}

export async function getSyncCursorMeta(): Promise<SyncCursorStateMeta> {
  const existing = await idbGetOne<SyncCursorStateMeta>(STORE_META, 'cursor_state');
  if (existing) return existing;
  const fresh: SyncCursorStateMeta = {
    id: 'cursor_state',
    deviceId: getOrCreateDeviceId(),
    lastAppliedCursor: 0,
    lastSyncAt: null,
    lastDurationMs: 0,
    lastBytesTransferred: 0,
  };
  await idbPut(STORE_META, fresh);
  return fresh;
}

export async function updateSyncCursorMeta(patch: Partial<SyncCursorStateMeta>): Promise<SyncCursorStateMeta> {
  const current = await getSyncCursorMeta();
  const next: SyncCursorStateMeta = {
    ...current,
    ...patch,
    id: 'cursor_state',
    lastAppliedCursor: Math.max(current.lastAppliedCursor, patch.lastAppliedCursor ?? current.lastAppliedCursor),
  };
  await idbPut(STORE_META, next);
  void notifyEngineSubscribers();
  return next;
}

export async function getOfflineSyncEngineStatus(): Promise<OfflineSyncEngineStatus> {
  const [meta, queue, outbox] = await Promise.all([
    getSyncCursorMeta(),
    idbGetAll<MediaUploadQueueItem>(STORE_MEDIA_QUEUE),
    idbGetAll<OfflineMutationRecord>(STORE_OUTBOX),
  ]);

  const counts = {
    localPending: 0,
    waitingUpload: 0,
    uploading: 0,
    retrying: 0,
    failed: 0,
    completed: 0,
    cancelled: 0,
  };
  queue.forEach((item) => {
    if (item.status === 'LOCAL_PENDING') counts.localPending += 1;
    else if (item.status === 'WAITING_UPLOAD') counts.waitingUpload += 1;
    else if (item.status === 'UPLOADING') counts.uploading += 1;
    else if (item.status === 'RETRYING') counts.retrying += 1;
    else if (item.status === 'FAILED') counts.failed += 1;
    else if (item.status === 'COMPLETED') counts.completed += 1;
    else if (item.status === 'CANCELLED') counts.cancelled += 1;
  });

  const pendingMutationsCount = outbox.filter(
    (m) => m.status === 'PENDING' || m.status === 'SYNCING' || m.status === 'FAILED'
  ).length;
  const conflictMutationsCount = outbox.filter((m) => m.status === 'CONFLICT').length;

  return {
    deviceId: meta.deviceId,
    lastAppliedCursor: meta.lastAppliedCursor,
    lastSyncAt: meta.lastSyncAt,
    pendingMutationsCount,
    conflictMutationsCount,
    mediaQueueCounts: counts,
    queueItems: queue
      .map(({ thumbnailBlob: _t, mediumBlob: _m, originalBlob: _o, ...rest }) => rest)
      .sort((a, b) => b.createdAt - a.createdAt),
    outboxItems: outbox.sort((a, b) => b.createdAt - a.createdAt),
  };
}

async function notifyEngineSubscribers(): Promise<void> {
  if (listeners.size === 0) return;
  const status = await getOfflineSyncEngineStatus();
  listeners.forEach((fn) => {
    try {
      fn(status);
    } catch {
      // Ignore subscriber error
    }
  });
}

export function subscribeOfflineSyncEngine(fn: (status: OfflineSyncEngineStatus) => void): () => void {
  listeners.add(fn);
  void getOfflineSyncEngineStatus().then(fn);
  return () => {
    listeners.delete(fn);
  };
}

// ============================================================================
// MODULE E: ASYNCHRONOUS 3-TIER IMAGE UPLOAD ENGINE
// ============================================================================

export async function stagePhotoForAsyncUpload(params: {
  file: File | Blob;
  entityKind: 'WORK_PHOTO' | 'ORDER_PHOTO';
  transactionId: string;
  orderId: string;
  shoeId?: string | null;
  assignmentId?: string | null;
  stageType: string;
  caption?: string | null;
  createdBy: string;
}): Promise<{
  item: MediaUploadQueueItem;
  localThumbnailUrl: string;
  localMediumUrl: string;
  deduplicatedLocally: boolean;
}> {
  const now = Date.now();
  const photoId = `img_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const optimized = await optimizeImageIntoThreeTiers(params.file);

  // Local duplicate check by SHA-256 on same assignment/order before even queueing
  const existingQueue = await idbGetAll<MediaUploadQueueItem>(STORE_MEDIA_QUEUE);
  const dupLocal = existingQueue.find(
    (q) =>
      q.checksumSha256 === optimized.checksumSha256 &&
      q.orderId === params.orderId &&
      (q.shoeId ?? null) === (params.shoeId ?? null) &&
      (q.assignmentId ?? null) === (params.assignmentId ?? null) &&
      q.stageType === params.stageType &&
      q.status !== 'CANCELLED'
  );
  if (dupLocal) {
    return {
      item: dupLocal,
      localThumbnailUrl: dupLocal.localPreviewUrl || optimized.thumbnailDataUrl,
      localMediumUrl: optimized.mediumDataUrl,
      deduplicatedLocally: true,
    };
  }

  const fileName = buildDriveMediaFileName({
    transactionId: params.transactionId,
    photoId,
    stageType: params.stageType,
    timestamp: now,
  });

  const item: MediaUploadQueueItem = {
    photoId,
    idempotencyKey: `idem_${photoId}_${optimized.checksumSha256.slice(0, 16)}`,
    entityKind: params.entityKind,
    transactionId: params.transactionId,
    orderId: params.orderId,
    shoeId: params.shoeId ?? null,
    assignmentId: params.assignmentId ?? null,
    stageType: params.stageType,
    caption: params.caption ?? null,
    fileName,
    mimeType: optimized.mimeType,
    checksumSha256: optimized.checksumSha256,
    checksumThumbSha256: optimized.checksumThumbSha256,
    checksumMediumSha256: optimized.checksumMediumSha256,
    imageWidth: optimized.imageWidth,
    imageHeight: optimized.imageHeight,
    fileSize: optimized.originalSizeBytes,
    thumbnailSize: optimized.thumbnailSizeBytes,
    mediumSize: optimized.mediumSizeBytes,
    thumbnailBlob: optimized.thumbnailBlob,
    mediumBlob: optimized.mediumBlob,
    originalBlob: optimized.originalBlob,
    localPreviewUrl: optimized.thumbnailDataUrl,
    status: 'WAITING_UPLOAD',
    progressPct: 15,
    retryCount: 0,
    nextRetryAt: now,
    lastError: null,
    driveUploaded: false,
    originalFileId: null,
    thumbnailFileId: null,
    mediumFileId: null,
    driveWebViewLink: null,
    workshopId: DEFAULT_WORKSHOP_ID,
    sourcePlatform: detectSourcePlatform(),
    storageProvider: null,
    serverReceived: false,
    storageVerified: false,
    metadataCommitted: false,
    verifiedAt: null,
    uploadDurationMs: null,
    createdBy: params.createdBy,
    createdAt: now,
    updatedAt: now,
  };

  await idbPut(STORE_MEDIA_QUEUE, item);
  // Pre-seed local cache so SmartMediaImage renders thumbnail & medium immediately offline!
  await Promise.all([
    putCachedMediaBlob(photoId, 'THUMBNAIL', optimized.thumbnailBlob),
    putCachedMediaBlob(photoId, 'MEDIUM', optimized.mediumBlob),
  ]);
  void notifyEngineSubscribers();

  return {
    item,
    localThumbnailUrl: optimized.thumbnailDataUrl,
    localMediumUrl: optimized.mediumDataUrl,
    deduplicatedLocally: false,
  };
}

export async function processAsyncMediaUploadQueue(params: {
  getAuthToken: () => string | null;
  buildApiUrl: (path: string) => string;
  maxRetries?: number;
  deviceId?: string | null;
  onAssetCompleted?: (payload: { photoId: string; snapshot?: unknown }) => void;
  onPhotoReadyForCloud?: (payload: {
    item: MediaUploadQueueItem;
    mediumDataUrl: string;
    thumbnailDataUrl: string;
    firebaseUrls?: { thumbnailUrl: string | null; mediumUrl: string | null; originalUrl: string | null };
    storagePaths?: { thumbnailPath: string; mediumPath: string; originalPath: string };
    storageBucket?: string | null;
    storageProvider?: MediaStorageProvider;
  }) => boolean | void | Promise<boolean | void>;
}): Promise<void> {
  if (uploadWorkerInFlight) {
    uploadWorkerRerunRequested = true;
    return uploadWorkerInFlight;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const authToken = params.getAuthToken();
  const hasFirebaseUser = Boolean(firebaseAuth.currentUser?.emailVerified);
  if (!authToken && !hasFirebaseUser) return;
  const maxRetries = Math.max(1, params.maxRetries ?? DEFAULT_MAX_UPLOAD_RETRIES);

  uploadWorkerInFlight = (async () => {
    try {
      do {
        uploadWorkerRerunRequested = false;
        const now = Date.now();
        const allItems = await idbGetAll<MediaUploadQueueItem>(STORE_MEDIA_QUEUE);

        // Auto-recover items previously stalled on Firebase Storage (storage/unknown / retry loop)
        // when we now have either a server session for durable failover or active connectivity.
        for (const q of allItems) {
          const isStuckStorageUnknown =
            (q.status === 'RETRYING' || q.status === 'FAILED') &&
            Boolean(q.originalBlob || q.mediumBlob) &&
            /storage\/unknown|server response|firebase storage|bucket|belum aktif|cors|unauthenticated/i.test(
              q.lastError || ''
            ) &&
            Boolean(authToken || hasFirebaseUser);
          if (isStuckStorageUnknown) {
            const healed: MediaUploadQueueItem = {
              ...q,
              status: 'WAITING_UPLOAD',
              retryCount: 0,
              nextRetryAt: now,
              lastError: null,
              updatedAt: now,
            };
            await idbPut(STORE_MEDIA_QUEUE, healed);
            Object.assign(q, healed);
          }
        }

        const candidates = allItems
          .filter(
            (i) =>
              (i.status === 'LOCAL_PENDING' ||
                i.status === 'WAITING_UPLOAD' ||
                i.status === 'SERVER_RECEIVED' ||
                i.status === 'STORAGE_VERIFIED' ||
                i.status === 'METADATA_COMMITTED' ||
                i.status === 'RETRYING' ||
                (i.status === 'FAILED' && i.retryCount < maxRetries)) &&
              (i.nextRetryAt || 0) <= now
          )
          .sort((a, b) => a.createdAt - b.createdAt);

        const processSingleItem = async (item: MediaUploadQueueItem): Promise<void> => {
          if (typeof navigator !== 'undefined' && !navigator.onLine) return;
          const freshToken = params.getAuthToken();
          const fbUserReady = Boolean(firebaseAuth.currentUser?.emailVerified);
          if (!freshToken && !fbUserReady) return;
          const uploadStartedAt = Date.now();

          try {
            const uploadingState: MediaUploadQueueItem = {
              ...item,
              status: 'UPLOADING',
              progressPct: 30,
              updatedAt: Date.now(),
            };
            await idbPut(STORE_MEDIA_QUEUE, uploadingState);
            void notifyEngineSubscribers();

            const [thumbnailDataUrl, mediumDataUrl] = await Promise.all([
              item.thumbnailBlob ? blobToDataUrl(item.thumbnailBlob) : Promise.resolve(item.localPreviewUrl || ''),
              item.mediumBlob ? blobToDataUrl(item.mediumBlob) : Promise.resolve(item.localPreviewUrl || ''),
            ]);

            const existingFbUrls = {
              thumbnailUrl: item.thumbnailUrl && /^https:\/\//i.test(item.thumbnailUrl) ? item.thumbnailUrl : null,
              mediumUrl: item.mediumUrl && /^https:\/\//i.test(item.mediumUrl) ? item.mediumUrl : null,
              originalUrl: item.originalUrl && /^https:\/\//i.test(item.originalUrl) ? item.originalUrl : null,
            };
            const existingFbPaths = {
              thumbnailPath: item.thumbnailPath || '',
              mediumPath: item.mediumPath || '',
              originalPath: item.originalPath || '',
            };
            const alreadyUploadedToFirebase = Boolean(
              item.storageProvider === 'FIREBASE_STORAGE' &&
                item.storageVerified &&
                existingFbUrls.mediumUrl &&
                existingFbUrls.thumbnailUrl &&
                existingFbUrls.originalUrl &&
                existingFbPaths.originalPath
            );

            let firebaseUrls: { thumbnailUrl: string | null; mediumUrl: string | null; originalUrl: string | null } =
              existingFbUrls;
            let storagePaths = existingFbPaths;
            let storageBucket: string | null = item.storageBucket || getConfiguredStorageBucket();
            let verifiedAt = item.verifiedAt || Date.now();
            let resolvedProvider: MediaStorageProvider = 'FIREBASE_STORAGE';
            let serverReceived = Boolean(item.serverReceived);
            let serverSnapshot: unknown = undefined;
            let firebaseFailureReason: string | null = null;

            if (!alreadyUploadedToFirebase) {
              if (!item.thumbnailBlob || !item.mediumBlob || !item.originalBlob) {
                throw new Error('Blob 3-tier gambar lokal tidak lengkap. Silakan unggah ulang foto.');
              }

              const fbRes = await uploadThreeTierToFirebaseStorage({
                workshopId: item.workshopId || DEFAULT_WORKSHOP_ID,
                photoId: item.photoId,
                orderId: item.orderId,
                mimeType: item.mimeType || 'image/webp',
                checksumSha256: item.checksumSha256,
                checksumThumbSha256: item.checksumThumbSha256 ?? null,
                checksumMediumSha256: item.checksumMediumSha256 ?? null,
                sourcePlatform: item.sourcePlatform || detectSourcePlatform(),
                thumbnailBlob: item.thumbnailBlob,
                mediumBlob: item.mediumBlob,
                originalBlob: item.originalBlob,
              });

              const fbSucceeded = Boolean(
                fbRes.uploaded &&
                  fbRes.verified &&
                  fbRes.downloadUrls.thumbnailUrl &&
                  fbRes.downloadUrls.mediumUrl &&
                  fbRes.downloadUrls.originalUrl
              );

              if (fbSucceeded) {
                firebaseUrls = {
                  thumbnailUrl: fbRes.downloadUrls.thumbnailUrl,
                  mediumUrl: fbRes.downloadUrls.mediumUrl,
                  originalUrl: fbRes.downloadUrls.originalUrl,
                };
                storagePaths = fbRes.storagePaths;
                storageBucket = fbRes.storageBucket || storageBucket;
                verifiedAt = fbRes.verifiedAt || Date.now();
                resolvedProvider = 'FIREBASE_STORAGE';
              } else {
                firebaseFailureReason = fbRes.errorMessage || fbRes.skippedReason || 'Firebase Storage tidak tersedia.';
                const canFailoverToServer = Boolean(
                  freshToken &&
                    (fbRes.shouldFailoverToDurableServer ||
                      fbRes.skippedReason === 'FIREBASE_AUTH_REQUIRED' ||
                      fbRes.skippedReason === 'NO_STORAGE_BUCKET' ||
                      fbRes.skippedReason === 'STORAGE_BLOCKED' ||
                      fbRes.skippedReason === 'STORAGE_BUCKET_UNAVAILABLE' ||
                      /storage\/unknown|bucket-not-found|precondition|unauthorized|unauthenticated|cors|timeout/i.test(
                        fbRes.errorCode || fbRes.errorMessage || ''
                      ))
                );

                if (canFailoverToServer) {
                  // Failover: upload verified 3-tier WebP binaries to Express Durable Media Storage
                  const originalDataUrl = await blobToDataUrl(item.originalBlob);
                  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
                  const timeoutHandle = controller ? setTimeout(() => controller.abort(), 25_000) : null;
                  try {
                    const durableRes = await fetch(params.buildApiUrl('/api/media/upload'), {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${freshToken}`,
                      },
                      signal: controller?.signal,
                      body: JSON.stringify({
                        photoId: item.photoId,
                        workshopId: item.workshopId || DEFAULT_WORKSHOP_ID,
                        entityKind: item.entityKind,
                        transactionId: item.transactionId,
                        orderId: item.orderId,
                        shoeId: item.shoeId,
                        assignmentId: item.assignmentId,
                        stageType: item.stageType,
                        caption: item.caption,
                        fileName: item.fileName,
                        mimeType: item.mimeType,
                        imageWidth: item.imageWidth,
                        imageHeight: item.imageHeight,
                        originalDataUrl,
                        thumbnailDataUrl,
                        mediumDataUrl,
                        fileSize: item.fileSize,
                        thumbnailSize: item.thumbnailSize,
                        mediumSize: item.mediumSize,
                        checksumSha256: item.checksumSha256,
                        checksumThumbSha256: item.checksumThumbSha256 ?? null,
                        checksumMediumSha256: item.checksumMediumSha256 ?? null,
                        idempotencyKey: item.idempotencyKey,
                        storageProvider: 'SERVER_DURABLE',
                        sourcePlatform: item.sourcePlatform || detectSourcePlatform(),
                        deviceId: params.deviceId ?? item.deviceId ?? null,
                        uploadDurationMs: Math.max(1, Date.now() - uploadStartedAt),
                        verifiedAt: Date.now(),
                      }),
                    });
                    if (!durableRes.ok) {
                      const errBody = (await durableRes.json().catch(() => ({}))) as { error?: string };
                      throw new Error(
                        errBody.error ||
                          `Failover Server Durable HTTP ${durableRes.status} (${firebaseFailureReason})`
                      );
                    }
                    const durableJson = (await durableRes.json()) as {
                      asset?: {
                        thumbnailUrl?: string;
                        mediumUrl?: string;
                        originalUrl?: string;
                        verifiedAt?: number;
                      };
                      serverVerified?: boolean;
                      snapshot?: unknown;
                    };
                    const pidEncoded = encodeURIComponent(item.photoId);
                    const thumbPath = durableJson.asset?.thumbnailUrl || `/api/media/${pidEncoded}/thumbnail`;
                    const medPath = durableJson.asset?.mediumUrl || `/api/media/${pidEncoded}/medium`;
                    const origPath = durableJson.asset?.originalUrl || `/api/media/${pidEncoded}/original`;
                    resolvedProvider = 'SERVER_DURABLE';
                    storageBucket = null;
                    storagePaths = {
                      thumbnailPath: thumbPath,
                      mediumPath: medPath,
                      originalPath: origPath,
                    };
                    firebaseUrls = {
                      thumbnailUrl: thumbPath,
                      mediumUrl: medPath,
                      originalUrl: origPath,
                    };
                    verifiedAt = durableJson.asset?.verifiedAt || Date.now();
                    serverReceived = true;
                    serverSnapshot = durableJson.snapshot;
                  } finally {
                    if (timeoutHandle) clearTimeout(timeoutHandle);
                  }
                } else if (
                  fbUserReady &&
                  (fbRes.shouldFailoverToDurableServer ||
                    fbRes.skippedReason === 'STORAGE_BLOCKED' ||
                    fbRes.skippedReason === 'STORAGE_BUCKET_UNAVAILABLE' ||
                    fbRes.skippedReason === 'NO_STORAGE_BUCKET') &&
                  (mediumDataUrl.length <= 450_000 || thumbnailDataUrl.length <= 450_000)
                ) {
                  // Cloud-only failover when Firebase Storage bucket isn't active yet & no workshop server token
                  resolvedProvider = 'LEGACY_INLINE';
                  storageBucket = null;
                  storagePaths = { thumbnailPath: '', mediumPath: '', originalPath: '' };
                  firebaseUrls = { thumbnailUrl: null, mediumUrl: null, originalUrl: null };
                  verifiedAt = Date.now();
                } else {
                  if (fbRes.skippedReason === 'FIREBASE_AUTH_REQUIRED') {
                    throw new Error(
                      'Login Google terverifikasi atau sesi server diperlukan untuk mengunggah foto.'
                    );
                  }
                  if (fbRes.skippedReason === 'OFFLINE') {
                    throw new Error('Perangkat sedang offline. Menunggu koneksi untuk unggah foto.');
                  }
                  throw new Error(firebaseFailureReason);
                }
              }
            }

            const uploadDurationMs = Math.max(1, Date.now() - uploadStartedAt);

            await idbPut(STORE_MEDIA_QUEUE, {
              ...uploadingState,
              status: 'STORAGE_VERIFIED',
              storageVerified: true,
              storageProvider: resolvedProvider,
              storageBucket,
              thumbnailPath: storagePaths.thumbnailPath,
              mediumPath: storagePaths.mediumPath,
              originalPath: storagePaths.originalPath,
              thumbnailUrl: firebaseUrls.thumbnailUrl,
              mediumUrl: firebaseUrls.mediumUrl,
              originalUrl: firebaseUrls.originalUrl,
              driveUploaded: false,
              originalFileId: null,
              thumbnailFileId: null,
              mediumFileId: null,
              driveWebViewLink: null,
              verifiedAt,
              progressPct: 62,
              updatedAt: Date.now(),
            });
            void notifyEngineSubscribers();

            // 2. Save download URLs + metadata (or compact failover metadata) to Firestore document
            const firestoreSaved = await params.onPhotoReadyForCloud?.({
              item: {
                ...item,
                storageProvider: resolvedProvider,
                storageBucket,
                thumbnailPath: storagePaths.thumbnailPath,
                mediumPath: storagePaths.mediumPath,
                originalPath: storagePaths.originalPath,
                thumbnailUrl: firebaseUrls.thumbnailUrl,
                mediumUrl: firebaseUrls.mediumUrl,
                originalUrl: firebaseUrls.originalUrl,
                driveUploaded: false,
                originalFileId: null,
                thumbnailFileId: null,
                mediumFileId: null,
                driveWebViewLink: null,
                verifiedAt,
              },
              mediumDataUrl,
              thumbnailDataUrl,
              firebaseUrls,
              storagePaths,
              storageBucket,
              storageProvider: resolvedProvider,
            });
            if (firestoreSaved === false && resolvedProvider !== 'SERVER_DURABLE') {
              throw new Error(
                resolvedProvider === 'FIREBASE_STORAGE'
                  ? 'Foto berhasil masuk Cloud Storage for Firebase, tetapi penyimpanan URL & metadata ke Firestore gagal.'
                  : 'Gagal menyimpan foto ke Firestore.'
              );
            }

            await idbPut(STORE_MEDIA_QUEUE, {
              ...uploadingState,
              status: 'METADATA_COMMITTED',
              storageVerified: true,
              metadataCommitted: Boolean(firestoreSaved !== false || serverReceived),
              storageProvider: resolvedProvider,
              storageBucket,
              thumbnailPath: storagePaths.thumbnailPath,
              mediumPath: storagePaths.mediumPath,
              originalPath: storagePaths.originalPath,
              thumbnailUrl: firebaseUrls.thumbnailUrl,
              mediumUrl: firebaseUrls.mediumUrl,
              originalUrl: firebaseUrls.originalUrl,
              verifiedAt,
              progressPct: 82,
              updatedAt: Date.now(),
            });
            void notifyEngineSubscribers();

            // 3. If Firebase Storage was used, mirror lightweight URL + metadata (NO Base64 binary!) to server ledger
            if (resolvedProvider === 'FIREBASE_STORAGE' && !serverReceived && freshToken) {
              try {
                const res = await fetch(params.buildApiUrl('/api/media/upload'), {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${freshToken}`,
                  },
                  body: JSON.stringify({
                    photoId: item.photoId,
                    workshopId: item.workshopId || DEFAULT_WORKSHOP_ID,
                    entityKind: item.entityKind,
                    transactionId: item.transactionId,
                    orderId: item.orderId,
                    shoeId: item.shoeId,
                    assignmentId: item.assignmentId,
                    stageType: item.stageType,
                    caption: item.caption,
                    fileName: item.fileName,
                    mimeType: item.mimeType,
                    imageWidth: item.imageWidth,
                    imageHeight: item.imageHeight,
                    fileSize: item.fileSize,
                    thumbnailSize: item.thumbnailSize,
                    mediumSize: item.mediumSize,
                    checksumSha256: item.checksumSha256,
                    checksumThumbSha256: item.checksumThumbSha256 ?? null,
                    checksumMediumSha256: item.checksumMediumSha256 ?? null,
                    idempotencyKey: item.idempotencyKey,
                    storageBucket,
                    thumbnailPath: storagePaths.thumbnailPath,
                    mediumPath: storagePaths.mediumPath,
                    originalPath: storagePaths.originalPath,
                    thumbnailUrl: firebaseUrls.thumbnailUrl,
                    mediumUrl: firebaseUrls.mediumUrl,
                    originalUrl: firebaseUrls.originalUrl,
                    storageProvider: resolvedProvider,
                    sourcePlatform: item.sourcePlatform || detectSourcePlatform(),
                    deviceId: params.deviceId ?? item.deviceId ?? null,
                    uploadDurationMs,
                    verifiedAt,
                  }),
                });
                if (res.ok) {
                  const data = (await res.json().catch(() => ({}))) as { snapshot?: unknown };
                  serverReceived = true;
                  serverSnapshot = data.snapshot;
                }
              } catch {
                // Non-fatal: photo & metadata are already safely persisted in Firebase Storage + Firestore
              }
            }

            // 4. Notify UI right away with the verified snapshot
            params.onAssetCompleted?.({ photoId: item.photoId, snapshot: serverSnapshot });

            // 5. Mark queue COMPLETED & purge heavy raw blobs from IndexedDB queue
            const completedItem: MediaUploadQueueItem = {
              ...item,
              status: 'COMPLETED',
              progressPct: 100,
              storageProvider: resolvedProvider,
              storageBucket,
              thumbnailPath: storagePaths.thumbnailPath,
              mediumPath: storagePaths.mediumPath,
              originalPath: storagePaths.originalPath,
              thumbnailUrl: firebaseUrls.thumbnailUrl,
              mediumUrl: firebaseUrls.mediumUrl,
              originalUrl: firebaseUrls.originalUrl,
              serverReceived,
              storageVerified: true,
              metadataCommitted: Boolean(firestoreSaved !== false || serverReceived),
              verifiedAt,
              uploadDurationMs,
              driveUploaded: false,
              originalFileId: null,
              thumbnailFileId: null,
              mediumFileId: null,
              driveWebViewLink: null,
              thumbnailBlob: null,
              mediumBlob: null,
              originalBlob: null,
              lastError: null,
              updatedAt: Date.now(),
            };
            await idbPut(STORE_MEDIA_QUEUE, completedItem);
            void notifyEngineSubscribers();
          } catch (err) {
            const nextRetry = item.retryCount + 1;
            const backoffMs = computeRetryBackoffWithJitter(nextRetry);
            const status: MediaUploadStatus = nextRetry >= maxRetries ? 'FAILED' : 'RETRYING';
            await idbPut(STORE_MEDIA_QUEUE, {
              ...item,
              status,
              retryCount: nextRetry,
              nextRetryAt: Date.now() + backoffMs,
              lastError: err instanceof Error ? err.message : 'Gagal mengunggah foto.',
              updatedAt: Date.now(),
            });
            void notifyEngineSubscribers();
          }
        };

        // Run up to 2 uploads concurrently so queued photos don't bottleneck behind one item
        const concurrency = Math.min(2, Math.max(1, candidates.length));
        let cursorIdx = 0;
        await Promise.all(
          Array.from({ length: concurrency }, async () => {
            while (cursorIdx < candidates.length) {
              const nextItem = candidates[cursorIdx];
              cursorIdx += 1;
              if (!nextItem) break;
              await processSingleItem(nextItem);
            }
          })
        );
      } while (uploadWorkerRerunRequested);
    } finally {
      uploadWorkerRerunRequested = false;
      uploadWorkerInFlight = null;
    }
  })();

  return uploadWorkerInFlight;
}

export async function retryFailedMediaUploads(): Promise<number> {
  clearFirebaseStorageBlock();
  const all = await idbGetAll<MediaUploadQueueItem>(STORE_MEDIA_QUEUE);
  let count = 0;
  for (const item of all) {
    if (
      item.status === 'FAILED' ||
      item.status === 'RETRYING' ||
      item.status === 'LOCAL_PENDING' ||
      item.status === 'SERVER_RECEIVED' ||
      item.status === 'STORAGE_VERIFIED'
    ) {
      await idbPut(STORE_MEDIA_QUEUE, {
        ...item,
        status: 'WAITING_UPLOAD',
        retryCount: 0,
        nextRetryAt: Date.now(),
        lastError: null,
        updatedAt: Date.now(),
      });
      count += 1;
    }
  }
  void notifyEngineSubscribers();
  return count;
}

export async function retrySelectedMediaUploads(photoIds: string[]): Promise<number> {
  const targetSet = new Set(photoIds.map((id) => id.trim()).filter(Boolean));
  if (targetSet.size === 0) return 0;
  const all = await idbGetAll<MediaUploadQueueItem>(STORE_MEDIA_QUEUE);
  let count = 0;
  for (const item of all) {
    if (!targetSet.has(item.photoId) || item.status === 'COMPLETED') continue;
    await idbPut(STORE_MEDIA_QUEUE, {
      ...item,
      status: 'WAITING_UPLOAD',
      retryCount: 0,
      nextRetryAt: Date.now(),
      lastError: null,
      updatedAt: Date.now(),
    });
    count += 1;
  }
  void notifyEngineSubscribers();
  return count;
}

export async function cancelPendingMediaUpload(photoId: string): Promise<boolean> {
  const item = await idbGetOne<MediaUploadQueueItem>(STORE_MEDIA_QUEUE, photoId);
  if (!item || item.status === 'COMPLETED') return false;
  await idbPut(STORE_MEDIA_QUEUE, {
    ...item,
    status: 'CANCELLED',
    thumbnailBlob: null,
    mediumBlob: null,
    originalBlob: null,
    updatedAt: Date.now(),
  });
  void notifyEngineSubscribers();
  return true;
}

export async function clearCompletedMediaQueueHistory(): Promise<number> {
  const all = await idbGetAll<MediaUploadQueueItem>(STORE_MEDIA_QUEUE);
  let removed = 0;
  for (const item of all) {
    if (item.status === 'COMPLETED' || item.status === 'CANCELLED') {
      await idbDelete(STORE_MEDIA_QUEUE, item.photoId);
      removed += 1;
    }
  }
  void notifyEngineSubscribers();
  return removed;
}

// ============================================================================
// MODULE F: OFFLINE MUTATION OUTBOX
// ============================================================================

export async function enqueueOfflineMutation(params: {
  mutationType: OfflineMutationRecord['mutationType'];
  endpoint: string;
  method?: 'POST' | 'PATCH' | 'PUT';
  payload: Record<string, unknown>;
  expectedVersion?: number;
  recordId?: string;
  idempotencyKey?: string;
}): Promise<OfflineMutationRecord> {
  const now = Date.now();
  const idemKey =
    params.idempotencyKey ||
    `mut_${params.mutationType.toLowerCase()}_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const record: OfflineMutationRecord = {
    id: idemKey,
    idempotencyKey: idemKey,
    mutationType: params.mutationType,
    endpoint: params.endpoint,
    method: params.method ?? 'POST',
    payload: { ...params.payload, idempotencyKey: idemKey },
    expectedVersion: params.expectedVersion,
    recordId: params.recordId,
    status: 'PENDING',
    retryCount: 0,
    nextRetryAt: now,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };
  await idbPut(STORE_OUTBOX, record);
  void notifyEngineSubscribers();
  return record;
}

export async function flushOfflineMutationOutbox(params: {
  getAuthToken: () => string | null;
  buildApiUrl: (path: string) => string;
  onSnapshotApplied?: (snapshot: unknown) => void;
}): Promise<{ flushed: number; conflicts: number; failed: number }> {
  if (outboxWorkerInFlight) {
    await outboxWorkerInFlight;
    return { flushed: 0, conflicts: 0, failed: 0 };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { flushed: 0, conflicts: 0, failed: 0 };
  }
  const token = params.getAuthToken();
  if (!token) return { flushed: 0, conflicts: 0, failed: 0 };

  let flushed = 0;
  let conflicts = 0;
  let failed = 0;

  outboxWorkerInFlight = (async () => {
    try {
      const now = Date.now();
      const all = await idbGetAll<OfflineMutationRecord>(STORE_OUTBOX);
      const pending = all
        .filter((m) => (m.status === 'PENDING' || m.status === 'FAILED') && (m.nextRetryAt || 0) <= now)
        .sort((a, b) => a.createdAt - b.createdAt);

      for (const mut of pending) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) break;
        const freshToken = params.getAuthToken();
        if (!freshToken) break;

        try {
          await idbPut(STORE_OUTBOX, { ...mut, status: 'SYNCING', updatedAt: Date.now() });
          const res = await fetch(params.buildApiUrl(mut.endpoint), {
            method: mut.method,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${freshToken}`,
            },
            body: JSON.stringify(mut.payload),
          });
          if (res.status === 409) {
            const body = (await res.json().catch(() => ({}))) as { error?: string };
            await idbPut(STORE_OUTBOX, {
              ...mut,
              status: 'CONFLICT',
              lastError: body.error || 'Konflik versi data saat sinkronisasi offline.',
              updatedAt: Date.now(),
            });
            conflicts += 1;
            continue;
          }
          if (!res.ok) {
            const body = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(body.error || `HTTP ${res.status}`);
          }
          const json = (await res.json().catch(() => ({}))) as { snapshot?: unknown };
          if (json.snapshot) {
            params.onSnapshotApplied?.(json.snapshot);
          }
          await idbDelete(STORE_OUTBOX, mut.id);
          flushed += 1;
        } catch (err) {
          const nextRetry = mut.retryCount + 1;
          const backoffMs = Math.min(MAX_RETRY_DELAY_MS, BASE_RETRY_DELAY_MS * Math.pow(2, nextRetry - 1));
          await idbPut(STORE_OUTBOX, {
            ...mut,
            status: 'FAILED',
            retryCount: nextRetry,
            nextRetryAt: Date.now() + backoffMs,
            lastError: err instanceof Error ? err.message : 'Gagal sinkronisasi.',
            updatedAt: Date.now(),
          });
          failed += 1;
        }
      }
      void notifyEngineSubscribers();
    } finally {
      outboxWorkerInFlight = null;
    }
  })();

  await outboxWorkerInFlight;
  return { flushed, conflicts, failed };
}

// ============================================================================
// MODULE D: BOUNDED LRU MEDIA CACHE (THUMBNAIL & MEDIUM CACHING + CLEANUP)
// ============================================================================

const LRU_TOUCH_INTERVAL_MS = 10 * 60_000;
const PRUNE_MIN_INTERVAL_MS = 30_000;
const PRUNE_WRITE_BATCH = 16;
let cacheWritesSincePrune = 0;
let lastCachePruneAt = 0;
let pruneTimerHandle: ReturnType<typeof setTimeout> | null = null;
const inFlightMediaFetches = new Map<string, Promise<Blob | null>>();

function scheduleMediaCachePrune(): void {
  cacheWritesSincePrune += 1;
  if (cacheWritesSincePrune < PRUNE_WRITE_BATCH) return;
  if (Date.now() - lastCachePruneAt < PRUNE_MIN_INTERVAL_MS) return;
  if (pruneTimerHandle) return;
  pruneTimerHandle = setTimeout(() => {
    pruneTimerHandle = null;
    cacheWritesSincePrune = 0;
    lastCachePruneAt = Date.now();
    void pruneMediaCacheIfNeeded();
  }, 1_500);
}

export function getMemoryCachedMediaObjectUrl(photoId: string, variant: MediaVariant): string | null {
  return memoryObjectUrls.get(`${photoId}:${variant}`) ?? null;
}

export function fetchMediaBlobDeduped(key: string, loader: () => Promise<Blob | null>): Promise<Blob | null> {
  const existing = inFlightMediaFetches.get(key);
  if (existing) return existing;
  const p = loader().finally(() => {
    inFlightMediaFetches.delete(key);
  });
  inFlightMediaFetches.set(key, p);
  return p;
}

export async function putCachedMediaBlob(photoId: string, variant: MediaVariant, blob: Blob): Promise<string> {
  const cacheKey = `${photoId}:${variant}`;
  let objUrl = memoryObjectUrls.get(cacheKey);
  if (!objUrl) {
    objUrl = URL.createObjectURL(blob);
    memoryObjectUrls.set(cacheKey, objUrl);
  }

  // Persist to IndexedDB asynchronously so Android displays the image immediately without waiting for flash I/O
  const entry: MediaCacheEntry = {
    cacheKey,
    photoId,
    variant,
    blob,
    sizeBytes: blob.size,
    lastAccessedAt: Date.now(),
  };
  void idbPut(STORE_MEDIA_CACHE, entry).then(() => {
    scheduleMediaCachePrune();
  });

  return objUrl;
}

export async function getCachedMediaObjectUrl(photoId: string, variant: MediaVariant): Promise<string | null> {
  const cacheKey = `${photoId}:${variant}`;
  const mem = memoryObjectUrls.get(cacheKey);
  if (mem) return mem;

  const entry = await idbGetOne<MediaCacheEntry>(STORE_MEDIA_CACHE, cacheKey);
  if (!entry || !entry.blob) return null;

  const now = Date.now();
  if (now - (entry.lastAccessedAt || 0) > LRU_TOUCH_INTERVAL_MS) {
    void idbPut(STORE_MEDIA_CACHE, { ...entry, lastAccessedAt: now });
  }
  const objUrl = URL.createObjectURL(entry.blob);
  memoryObjectUrls.set(cacheKey, objUrl);
  return objUrl;
}

export async function pruneMediaCacheIfNeeded(): Promise<{ removedEntries: number; remainingBytes: number }> {
  const entries = await idbGetAll<MediaCacheEntry>(STORE_MEDIA_CACHE);
  if (entries.length === 0) return { removedEntries: 0, remainingBytes: 0 };

  let totalBytes = entries.reduce((sum, e) => sum + (e.sizeBytes || 0), 0);
  if (entries.length <= MAX_MEDIA_CACHE_ENTRIES && totalBytes <= MAX_MEDIA_CACHE_BYTES) {
    return { removedEntries: 0, remainingBytes: totalBytes };
  }

  // Evict least-recently accessed entries first
  const sorted = [...entries].sort((a, b) => (a.lastAccessedAt || 0) - (b.lastAccessedAt || 0));
  let removedEntries = 0;
  let remainingCount = sorted.length;
  for (const item of sorted) {
    if (remainingCount <= MAX_MEDIA_CACHE_ENTRIES && totalBytes <= MAX_MEDIA_CACHE_BYTES) {
      break;
    }
    await idbDelete(STORE_MEDIA_CACHE, item.cacheKey);
    const oldUrl = memoryObjectUrls.get(item.cacheKey);
    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
      memoryObjectUrls.delete(item.cacheKey);
    }
    totalBytes = Math.max(0, totalBytes - (item.sizeBytes || 0));
    remainingCount -= 1;
    removedEntries += 1;
  }
  return { removedEntries, remainingBytes: totalBytes };
}

export async function clearAllLocalMediaCache(): Promise<void> {
  const entries = await idbGetAll<MediaCacheEntry>(STORE_MEDIA_CACHE);
  for (const entry of entries) {
    await idbDelete(STORE_MEDIA_CACHE, entry.cacheKey);
    const oldUrl = memoryObjectUrls.get(entry.cacheKey);
    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
      memoryObjectUrls.delete(entry.cacheKey);
    }
  }
}

export async function removeCachedMediaBlob(photoId: string): Promise<void> {
  const cleanId = (photoId || '').trim();
  if (!cleanId) return;
  const variants: MediaVariant[] = ['THUMBNAIL', 'MEDIUM', 'ORIGINAL'];
  await Promise.all(
    variants.map(async (variant) => {
      const cacheKey = `${cleanId}:${variant}`;
      const oldUrl = memoryObjectUrls.get(cacheKey);
      if (oldUrl) {
        try {
          URL.revokeObjectURL(oldUrl);
        } catch {
          // Ignore revoke error
        }
        memoryObjectUrls.delete(cacheKey);
      }
      await idbDelete(STORE_MEDIA_CACHE, cacheKey);
    }),
  );
}

export async function removeQueuedMediaUpload(photoId: string): Promise<void> {
  const cleanId = (photoId || '').trim();
  if (!cleanId) return;
  await idbDelete(STORE_MEDIA_QUEUE, cleanId);
  void notifyEngineSubscribers();
}
