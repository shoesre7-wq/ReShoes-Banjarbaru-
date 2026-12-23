import {
  deleteObject,
  getDownloadURL,
  getMetadata,
  getStorage,
  ref,
  uploadBytes,
  type FirebaseStorage,
} from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import { firebaseApp, firebaseAuth } from './gmailAuth';
import { optimizeImageIntoThreeTiers } from '../utils/imageOptimizer';
import type { MediaSourcePlatform, MediaVariant } from '../types/models';

export const DEFAULT_WORKSHOP_ID = 'reshoes-banjarbaru';

export function getConfiguredStorageBucket(): string | null {
  const bucket = (firebaseConfig.storageBucket || '').trim();
  return bucket || null;
}

export function isFirebaseStorageDownloadUrl(url?: string | null): boolean {
  const clean = (url || '').trim();
  return /^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com)\//i.test(clean);
}

let storageInstance: FirebaseStorage | null = null;
let storageBlockedReason: string | null = null;
let storageBlockedUntil = 0;

const STORAGE_BLOCK_COOLDOWN_MS = 10 * 60_000;
const downloadUrlCache = new Map<string, { url: string; expiresAt: number }>();
const URL_CACHE_TTL_MS = 45 * 60_000;

function getFirebaseStorage(): FirebaseStorage | null {
  if (!firebaseConfig.storageBucket) return null;
  if (!storageInstance) {
    storageInstance = getStorage(firebaseApp, `gs://${firebaseConfig.storageBucket}`);
  }
  return storageInstance;
}

export function isFirebaseStorageTemporarilyBlocked(): { blocked: boolean; reason: string | null } {
  if (storageBlockedReason && Date.now() < storageBlockedUntil) {
    return { blocked: true, reason: storageBlockedReason };
  }
  return { blocked: false, reason: null };
}

export function clearFirebaseStorageBlock(): void {
  storageBlockedReason = null;
  storageBlockedUntil = 0;
}

function sanitizeToken(raw: string, fallback: string): string {
  const clean = (raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean || fallback;
}

function extFromMimeType(mimeType: string): 'webp' | 'jpg' | 'png' {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('png')) return 'png';
  return 'jpg';
}

export function buildWorkshopPhotoStoragePaths(params: {
  workshopId?: string;
  photoId: string;
  mimeType: string;
}): { thumbnailPath: string; mediumPath: string; originalPath: string } {
  const workshopId = sanitizeToken(params.workshopId || DEFAULT_WORKSHOP_ID, DEFAULT_WORKSHOP_ID);
  const photoId = sanitizeToken(params.photoId, 'img');
  const ext = extFromMimeType(params.mimeType);
  const base = `workshops/${workshopId}/photos/${photoId}`;
  return {
    thumbnailPath: `${base}/thumbnail.${ext}`,
    mediumPath: `${base}/medium.${ext}`,
    originalPath: `${base}/original.${ext}`,
  };
}

function classifyStorageError(err: unknown): { code: string; message: string; blockTemporarily: boolean } {
  const e = err as { code?: string; message?: string } | null;
  const code = String(e?.code || 'storage/unknown');
  const msg = String(e?.message || 'Firebase Storage tidak dapat diakses.');
  if (
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    /not found|does not exist/i.test(msg)
  ) {
    return {
      code,
      message: 'Bucket Firebase Storage belum aktif atau belum ditemukan di Firebase Console.',
      blockTemporarily: true,
    };
  }
  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
    return {
      code,
      message: 'Izin Firebase Storage ditolak (perlu deploy storage.rules & login Google terverifikasi).',
      blockTemporarily: true,
    };
  }
  if (/cors|preflight/i.test(msg)) {
    return {
      code: 'storage/cors',
      message: 'CORS Firebase Storage belum dikonfigurasi untuk domain aplikasi.',
      blockTemporarily: true,
    };
  }
  return { code, message: msg, blockTemporarily: false };
}

export interface FirebaseStorageUploadResult {
  uploaded: boolean;
  verified: boolean;
  storageBucket: string | null;
  storagePaths: {
    thumbnailPath: string;
    mediumPath: string;
    originalPath: string;
  };
  downloadUrls: {
    thumbnailUrl: string | null;
    mediumUrl: string | null;
    originalUrl: string | null;
  };
  verifiedAt: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  skippedReason: string | null;
}

export async function uploadThreeTierToFirebaseStorage(params: {
  workshopId?: string;
  photoId: string;
  orderId: string;
  mimeType: string;
  checksumSha256: string;
  checksumThumbSha256?: string | null;
  checksumMediumSha256?: string | null;
  sourcePlatform?: MediaSourcePlatform;
  thumbnailBlob: Blob;
  mediumBlob: Blob;
  originalBlob: Blob;
}): Promise<FirebaseStorageUploadResult> {
  const workshopId = sanitizeToken(params.workshopId || DEFAULT_WORKSHOP_ID, DEFAULT_WORKSHOP_ID);
  const photoId = sanitizeToken(params.photoId, 'img');
  const storageBucket = getConfiguredStorageBucket();
  const storagePaths = buildWorkshopPhotoStoragePaths({
    workshopId,
    photoId,
    mimeType: params.mimeType,
  });

  const baseEmpty: FirebaseStorageUploadResult = {
    uploaded: false,
    verified: false,
    storageBucket,
    storagePaths,
    downloadUrls: { thumbnailUrl: null, mediumUrl: null, originalUrl: null },
    verifiedAt: null,
    errorCode: null,
    errorMessage: null,
    skippedReason: null,
  };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ...baseEmpty, skippedReason: 'OFFLINE' };
  }

  const blocked = isFirebaseStorageTemporarilyBlocked();
  if (blocked.blocked) {
    return { ...baseEmpty, skippedReason: blocked.reason || 'STORAGE_BLOCKED' };
  }

  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) {
    return { ...baseEmpty, skippedReason: 'FIREBASE_AUTH_REQUIRED' };
  }

  const storage = getFirebaseStorage();
  if (!storage) {
    return { ...baseEmpty, skippedReason: 'NO_STORAGE_BUCKET' };
  }

  const variants: Array<{
    variant: MediaVariant;
    path: string;
    blob: Blob;
    checksum: string;
  }> = [
    {
      variant: 'THUMBNAIL',
      path: storagePaths.thumbnailPath,
      blob: params.thumbnailBlob,
      checksum: params.checksumThumbSha256 || params.checksumSha256,
    },
    {
      variant: 'MEDIUM',
      path: storagePaths.mediumPath,
      blob: params.mediumBlob,
      checksum: params.checksumMediumSha256 || params.checksumSha256,
    },
    {
      variant: 'ORIGINAL',
      path: storagePaths.originalPath,
      blob: params.originalBlob,
      checksum: params.checksumSha256,
    },
  ];

  try {
    const urls: Record<MediaVariant, string | null> = {
      THUMBNAIL: null,
      MEDIUM: null,
      ORIGINAL: null,
    };

    for (const v of variants) {
      const storageRef = ref(storage, v.path);
      const contentType = v.blob.type || params.mimeType || 'image/webp';
      await uploadBytes(storageRef, v.blob, {
        contentType,
        cacheControl: 'private, max-age=31536000, immutable',
        customMetadata: {
          photoId,
          workshopId,
          orderId: sanitizeToken(params.orderId, 'order'),
          variant: v.variant,
          checksumSha256: v.checksum,
          uploadedByUid: user.uid,
          sourcePlatform: params.sourcePlatform || 'WEB',
        },
      });

      // Strict cloud verification: confirm metadata exists and byte size matches uploaded blob
      const meta = await getMetadata(storageRef);
      if (!meta || Number(meta.size) !== v.blob.size || Number(meta.size) <= 0) {
        return {
          ...baseEmpty,
          uploaded: true,
          verified: false,
          errorCode: 'storage/verify-mismatch',
          errorMessage: `Verifikasi ukuran varian ${v.variant} gagal di Firebase Storage.`,
        };
      }
      const downloadUrl = await getDownloadURL(storageRef);
      urls[v.variant] = downloadUrl;
      downloadUrlCache.set(v.path, { url: downloadUrl, expiresAt: Date.now() + URL_CACHE_TTL_MS });
    }

    return {
      uploaded: true,
      verified: Boolean(urls.THUMBNAIL && urls.MEDIUM && urls.ORIGINAL),
      storageBucket,
      storagePaths,
      downloadUrls: {
        thumbnailUrl: urls.THUMBNAIL,
        mediumUrl: urls.MEDIUM,
        originalUrl: urls.ORIGINAL,
      },
      verifiedAt: Date.now(),
      errorCode: null,
      errorMessage: null,
      skippedReason: null,
    };
  } catch (err) {
    const classified = classifyStorageError(err);
    if (classified.blockTemporarily) {
      storageBlockedReason = classified.message;
      storageBlockedUntil = Date.now() + STORAGE_BLOCK_COOLDOWN_MS;
    }
    return {
      ...baseEmpty,
      errorCode: classified.code,
      errorMessage: classified.message,
    };
  }
}

const inFlightUrlResolutions = new Map<string, Promise<string | null>>();

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('storage/timeout')), timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function resolveFirebaseStorageDownloadUrl(storagePath?: string | null): Promise<string | null> {
  const clean = (storagePath || '').trim();
  if (!clean) return null;

  const cached = downloadUrlCache.get(clean);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  const inFlight = inFlightUrlResolutions.get(clean);
  if (inFlight) return inFlight;

  const blocked = isFirebaseStorageTemporarilyBlocked();
  if (blocked.blocked) return null;

  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) return null;

  const storage = getFirebaseStorage();
  if (!storage) return null;

  const task = (async (): Promise<string | null> => {
    try {
      const url = await withTimeout(getDownloadURL(ref(storage, clean)), 3_000);
      downloadUrlCache.set(clean, { url, expiresAt: Date.now() + URL_CACHE_TTL_MS });
      return url;
    } catch (err) {
      const classified = classifyStorageError(err);
      if (classified.blockTemporarily) {
        storageBlockedReason = classified.message;
        storageBlockedUntil = Date.now() + STORAGE_BLOCK_COOLDOWN_MS;
      }
      return null;
    } finally {
      inFlightUrlResolutions.delete(clean);
    }
  })();

  inFlightUrlResolutions.set(clean, task);
  return task;
}

export interface DataUrlFirebaseUploadResult extends FirebaseStorageUploadResult {
  checksumSha256: string | null;
  mimeType: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  fileSizeBytes: number | null;
}

export async function uploadDataUrlToFirebaseStorage(params: {
  dataUrl: string;
  workshopId?: string;
  photoId: string;
  orderId: string;
  sourcePlatform?: MediaSourcePlatform;
}): Promise<DataUrlFirebaseUploadResult> {
  const emptyFail = (errorMessage: string, skippedReason: string | null = null): DataUrlFirebaseUploadResult => ({
    uploaded: false,
    verified: false,
    storageBucket: getConfiguredStorageBucket(),
    storagePaths: buildWorkshopPhotoStoragePaths({
      workshopId: params.workshopId,
      photoId: params.photoId,
      mimeType: 'image/webp',
    }),
    downloadUrls: { thumbnailUrl: null, mediumUrl: null, originalUrl: null },
    verifiedAt: null,
    errorCode: skippedReason ? `storage/${skippedReason.toLowerCase()}` : 'storage/invalid-data-url',
    errorMessage,
    skippedReason,
    checksumSha256: null,
    mimeType: null,
    imageWidth: null,
    imageHeight: null,
    fileSizeBytes: null,
  });

  if (!params.dataUrl || !params.dataUrl.startsWith('data:image/')) {
    return emptyFail('Data gambar tidak valid untuk diunggah ke Cloud Storage for Firebase.');
  }

  try {
    const resp = await fetch(params.dataUrl);
    const blob = await resp.blob();
    if (!blob || blob.size <= 0) {
      return emptyFail('Blob gambar kosong.');
    }
    const optimized = await optimizeImageIntoThreeTiers(blob);
    const res = await uploadThreeTierToFirebaseStorage({
      workshopId: params.workshopId,
      photoId: params.photoId,
      orderId: params.orderId,
      mimeType: optimized.mimeType,
      checksumSha256: optimized.checksumSha256,
      checksumThumbSha256: optimized.checksumThumbSha256,
      checksumMediumSha256: optimized.checksumMediumSha256,
      sourcePlatform: params.sourcePlatform,
      thumbnailBlob: optimized.thumbnailBlob,
      mediumBlob: optimized.mediumBlob,
      originalBlob: optimized.originalBlob,
    });
    return {
      ...res,
      checksumSha256: optimized.checksumSha256,
      mimeType: optimized.mimeType,
      imageWidth: optimized.imageWidth,
      imageHeight: optimized.imageHeight,
      fileSizeBytes: optimized.originalSizeBytes,
    };
  } catch (err) {
    const classified = classifyStorageError(err);
    return emptyFail(classified.message);
  }
}

export async function deletePhotoFromFirebaseStorage(params: {
  workshopId?: string;
  photoId: string;
  storagePaths?: Array<string | null | undefined>;
}): Promise<{ deletedCount: number; failedCount: number }> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) {
    return { deletedCount: 0, failedCount: 0 };
  }
  const storage = getFirebaseStorage();
  if (!storage) {
    return { deletedCount: 0, failedCount: 0 };
  }

  const workshopId = sanitizeToken(params.workshopId || DEFAULT_WORKSHOP_ID, DEFAULT_WORKSHOP_ID);
  const photoId = sanitizeToken(params.photoId, '');
  const explicitPaths = (params.storagePaths ?? [])
    .map((p) => (p || '').trim())
    .filter((p) => Boolean(p) && p.startsWith('workshops/'));

  const candidatePaths = new Set<string>(explicitPaths);
  if (candidatePaths.size === 0 && photoId) {
    const base = `workshops/${workshopId}/photos/${photoId}`;
    for (const ext of ['webp', 'jpg', 'png']) {
      candidatePaths.add(`${base}/thumbnail.${ext}`);
      candidatePaths.add(`${base}/medium.${ext}`);
      candidatePaths.add(`${base}/original.${ext}`);
    }
  }

  let deletedCount = 0;
  let failedCount = 0;
  for (const path of candidatePaths) {
    try {
      await deleteObject(ref(storage, path));
      downloadUrlCache.delete(path);
      deletedCount += 1;
    } catch (err) {
      const code = String((err as { code?: string } | null)?.code || '');
      if (code === 'storage/object-not-found') {
        downloadUrlCache.delete(path);
        continue;
      }
      failedCount += 1;
    }
  }
  return { deletedCount, failedCount };
}
