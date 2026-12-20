import {
  clearInMemoryGoogleAccessToken,
  getInMemoryGoogleAccessToken,
} from './googleWorkspace';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const folderIdCache = new Map<string, string>();
const sharedPermissionCache = new Set<string>();

export function buildGoogleDriveImageUrl(fileId: string, variant: 'THUMBNAIL' | 'MEDIUM' | 'ORIGINAL'): string {
  const cleanId = encodeURIComponent(fileId.trim());
  const sz = variant === 'THUMBNAIL' ? 'w400' : variant === 'MEDIUM' ? 'w1000' : 'w2000';
  return `https://drive.google.com/thumbnail?id=${cleanId}&sz=${sz}`;
}

export function buildGoogleDriveAltMediaUrl(fileId: string, variant: 'THUMBNAIL' | 'MEDIUM' | 'ORIGINAL'): string {
  const cleanId = encodeURIComponent(fileId.trim());
  const sz = variant === 'THUMBNAIL' ? 'w400' : variant === 'MEDIUM' ? 'w1000' : 'w2000';
  return `https://lh3.googleusercontent.com/d/${cleanId}=${sz}`;
}

export async function grantAnyoneReaderPermission(token: string, fileId: string): Promise<boolean> {
  if (!token || !fileId) return false;
  if (sharedPermissionCache.has(fileId)) return true;
  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          role: 'reader',
          type: 'anyone',
        }),
      }
    );
    if (res.status === 401) {
      clearInMemoryGoogleAccessToken();
      return false;
    }
    if (res.ok || res.status === 409) {
      sharedPermissionCache.add(fileId);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function sanitizeToken(raw: string, fallback: string): string {
  const clean = (raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return clean || fallback;
}

export function buildDriveMediaFileName(params: {
  transactionId: string;
  photoId: string;
  stageType: string;
  timestamp?: number;
  ext?: string;
}): string {
  const tx = sanitizeToken(params.transactionId, 'TRX').toUpperCase();
  const pid = sanitizeToken(params.photoId, 'IMG').toUpperCase();
  const stage = sanitizeToken(params.stageType, 'STAGE').toUpperCase();
  const d = new Date(params.timestamp ?? Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const ext = (params.ext || 'jpg').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
  return `${tx}_${pid}_${stage}_${y}${m}${day}.${ext}`;
}

export function resolveDriveStageFolder(stageType: string): 'BEFORE' | 'PROCESS' | 'AFTER' {
  const upper = (stageType || '').toUpperCase();
  if (upper.includes('BEFORE') || upper.includes('INITIAL') || upper.includes('DAMAGE')) {
    return 'BEFORE';
  }
  if (upper.includes('AFTER') || upper.includes('FINAL') || upper.includes('QC')) {
    return 'AFTER';
  }
  return 'PROCESS';
}

async function driveJsonFetch<T>(url: string, token: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (res.status === 401) {
    clearInMemoryGoogleAccessToken();
    throw new Error('GOOGLE_DRIVE_TOKEN_EXPIRED');
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Google Drive API error HTTP ${res.status}: ${txt.slice(0, 160)}`);
  }
  return (await res.json()) as T;
}

async function findOrCreateFolder(token: string, name: string, parentId?: string): Promise<string> {
  const cacheKey = `${parentId || 'root'}::${name}`;
  const cached = folderIdCache.get(cacheKey);
  if (cached) return cached;

  const escapedName = name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const qParts = [
    `name = '${escapedName}'`,
    `mimeType = '${FOLDER_MIME}'`,
    'trashed = false',
  ];
  if (parentId) {
    qParts.push(`'${parentId}' in parents`);
  }
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    qParts.join(' and ')
  )}&fields=files(id,name)&pageSize=1&spaces=drive`;

  const found = await driveJsonFetch<{ files?: Array<{ id: string }> }>(searchUrl, token, { method: 'GET' });
  if (found.files && found.files.length > 0 && found.files[0].id) {
    folderIdCache.set(cacheKey, found.files[0].id);
    return found.files[0].id;
  }

  const created = await driveJsonFetch<{ id: string }>(
    'https://www.googleapis.com/drive/v3/files?fields=id',
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        name,
        mimeType: FOLDER_MIME,
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    }
  );
  folderIdCache.set(cacheKey, created.id);
  return created.id;
}

async function ensureTransactionHierarchy(params: {
  token: string;
  transactionId: string;
  stageFolder: 'BEFORE' | 'PROCESS' | 'AFTER';
  createdAt: number;
}): Promise<{
  stageFolderId: string;
  thumbnailsFolderId: string;
  mediumFolderId: string;
  originalFolderId: string;
}> {
  const d = new Date(params.createdAt);
  const yearStr = String(d.getFullYear());
  const monthStr = String(d.getMonth() + 1).padStart(2, '0');
  const safeTx = sanitizeToken(params.transactionId, 'TRX');

  const rootId = await findOrCreateFolder(params.token, 'RESHOES_STORAGE');
  const [txRootId, thumbnailsFolderId, mediumFolderId, originalFolderId] = await Promise.all([
    findOrCreateFolder(params.token, 'TRANSACTIONS', rootId),
    findOrCreateFolder(params.token, 'THUMBNAILS', rootId),
    findOrCreateFolder(params.token, 'MEDIUM', rootId),
    findOrCreateFolder(params.token, 'ORIGINAL', rootId),
  ]);
  const yearId = await findOrCreateFolder(params.token, yearStr, txRootId);
  const monthId = await findOrCreateFolder(params.token, monthStr, yearId);
  const txFolderId = await findOrCreateFolder(params.token, safeTx, monthId);
  const stageFolderId = await findOrCreateFolder(params.token, params.stageFolder, txFolderId);

  return {
    stageFolderId,
    thumbnailsFolderId,
    mediumFolderId,
    originalFolderId,
  };
}

async function findExistingFileByIdempotency(
  token: string,
  photoId: string,
  tier: 'THUMBNAIL' | 'MEDIUM' | 'ORIGINAL'
): Promise<{ id: string; webViewLink?: string } | null> {
  const q = `appProperties has { key='reshoesPhotoId' and value='${photoId.replace(/'/g, '')}' } and appProperties has { key='reshoesTier' and value='${tier}' } and trashed = false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    q
  )}&fields=files(id,webViewLink)&pageSize=1&spaces=drive`;
  const res = await driveJsonFetch<{ files?: Array<{ id: string; webViewLink?: string }> }>(url, token, {
    method: 'GET',
  });
  return res.files?.[0] ?? null;
}

async function uploadBlobToDriveFolder(params: {
  token: string;
  fileName: string;
  parentIds: string[];
  blob: Blob;
  photoId: string;
  transactionId: string;
  tier: 'THUMBNAIL' | 'MEDIUM' | 'ORIGINAL';
  checksumSha256: string;
}): Promise<{ fileId: string; webViewLink: string }> {
  const existing = await findExistingFileByIdempotency(params.token, params.photoId, params.tier);
  if (existing?.id) {
    return {
      fileId: existing.id,
      webViewLink: existing.webViewLink || `https://drive.google.com/file/d/${existing.id}/view`,
    };
  }

  const metadata = {
    name: params.fileName,
    mimeType: params.blob.type || 'image/jpeg',
    parents: params.parentIds,
    appProperties: {
      reshoesPhotoId: params.photoId,
      reshoesTxId: params.transactionId,
      reshoesTier: params.tier,
      reshoesSha256: params.checksumSha256.slice(0, 64),
    },
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', params.blob, params.fileName);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.token}`,
      },
      body: form,
    }
  );
  if (uploadRes.status === 401) {
    clearInMemoryGoogleAccessToken();
    throw new Error('GOOGLE_DRIVE_TOKEN_EXPIRED');
  }
  const parsed = (await uploadRes.json()) as { id?: string; webViewLink?: string; error?: { message?: string } };
  if (!uploadRes.ok || !parsed.id) {
    throw new Error(parsed.error?.message || `Gagal upload ${params.tier} ke Google Drive (HTTP ${uploadRes.status}).`);
  }
  return {
    fileId: parsed.id,
    webViewLink: parsed.webViewLink || `https://drive.google.com/file/d/${parsed.id}/view`,
  };
}

export interface DriveMediaUploadResult {
  uploaded: boolean;
  reason?: 'TOKEN_UNAVAILABLE' | 'UPLOADED';
  originalFileId: string | null;
  thumbnailFileId: string | null;
  mediumFileId: string | null;
  driveWebViewLink: string | null;
}

/**
 * Uploads 3-tier shoe photos into Google Drive under:
 * RESHOES_STORAGE/TRANSACTIONS/YEAR/MONTH/TRANSACTION_ID/{BEFORE,PROCESS,AFTER}/
 * plus RESHOES_STORAGE/{THUMBNAILS,MEDIUM,ORIGINAL}/
 * Grants anyone-with-link read-only permission so all workshop roles can view
 * photos inside the app even without signing in to the Owner's Google account.
 */
export async function uploadThreeTierMediaToGoogleDrive(params: {
  photoId: string;
  transactionId: string;
  stageType: string;
  createdAt: number;
  checksumSha256: string;
  thumbnailBlob: Blob;
  mediumBlob: Blob;
  originalBlob: Blob;
}): Promise<DriveMediaUploadResult> {
  const token = getInMemoryGoogleAccessToken();
  if (!token) {
    return {
      uploaded: false,
      reason: 'TOKEN_UNAVAILABLE',
      originalFileId: null,
      thumbnailFileId: null,
      mediumFileId: null,
      driveWebViewLink: null,
    };
  }

  const stageFolder = resolveDriveStageFolder(params.stageType);
  const folders = await ensureTransactionHierarchy({
    token,
    transactionId: params.transactionId,
    stageFolder,
    createdAt: params.createdAt,
  });

  const baseName = buildDriveMediaFileName({
    transactionId: params.transactionId,
    photoId: params.photoId,
    stageType: params.stageType,
    timestamp: params.createdAt,
  });

  const [thumbRes, medRes, origRes] = await Promise.all([
    uploadBlobToDriveFolder({
      token,
      fileName: `THUMB_${baseName}`,
      parentIds: [folders.thumbnailsFolderId],
      blob: params.thumbnailBlob,
      photoId: params.photoId,
      transactionId: params.transactionId,
      tier: 'THUMBNAIL',
      checksumSha256: params.checksumSha256,
    }),
    uploadBlobToDriveFolder({
      token,
      fileName: `MED_${baseName}`,
      parentIds: [folders.mediumFolderId],
      blob: params.mediumBlob,
      photoId: params.photoId,
      transactionId: params.transactionId,
      tier: 'MEDIUM',
      checksumSha256: params.checksumSha256,
    }),
    uploadBlobToDriveFolder({
      token,
      fileName: baseName,
      parentIds: [folders.stageFolderId, folders.originalFolderId],
      blob: params.originalBlob,
      photoId: params.photoId,
      transactionId: params.transactionId,
      tier: 'ORIGINAL',
      checksumSha256: params.checksumSha256,
    }),
  ]);

  // Grant read-only link access so every role in the app can view these photos
  await Promise.all([
    grantAnyoneReaderPermission(token, origRes.fileId),
    grantAnyoneReaderPermission(token, medRes.fileId),
    grantAnyoneReaderPermission(token, thumbRes.fileId),
  ]);

  return {
    uploaded: true,
    reason: 'UPLOADED',
    originalFileId: origRes.fileId,
    thumbnailFileId: thumbRes.fileId,
    mediumFileId: medRes.fileId,
    driveWebViewLink: origRes.webViewLink,
  };
}

export async function shareAllReshoesMediaWithAnyone(): Promise<{
  ok: boolean;
  reason?: string;
  folderShared: boolean;
  sharedCount: number;
  failedCount: number;
}> {
  const token = getInMemoryGoogleAccessToken();
  if (!token) {
    return {
      ok: false,
      reason: 'Google Drive belum terhubung. Silakan hubungkan Google Drive terlebih dahulu.',
      folderShared: false,
      sharedCount: 0,
      failedCount: 0,
    };
  }

  let folderShared = false;
  let sharedCount = 0;
  let failedCount = 0;

  try {
    const rootSearchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      `name = 'RESHOES_STORAGE' and mimeType = '${FOLDER_MIME}' and trashed = false`
    )}&fields=files(id,name)&pageSize=5&spaces=drive`;
    const roots = await driveJsonFetch<{ files?: Array<{ id: string }> }>(rootSearchUrl, token, { method: 'GET' });
    for (const f of roots.files ?? []) {
      const ok = await grantAnyoneReaderPermission(token, f.id);
      if (ok) folderShared = true;
    }

    let pageToken: string | undefined;
    do {
      const q = `mimeType contains 'image/' and trashed = false`;
      const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
        q
      )}&fields=nextPageToken,files(id,name,appProperties)&pageSize=100&spaces=drive${
        pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''
      }`;
      const res = await driveJsonFetch<{
        nextPageToken?: string;
        files?: Array<{ id: string; appProperties?: Record<string, string> }>;
      }>(url, token, {
        method: 'GET',
      });
      const files = (res.files ?? []).filter((f) => Boolean(f.appProperties?.reshoesPhotoId));
      for (const file of files) {
        const ok = await grantAnyoneReaderPermission(token, file.id);
        if (ok) sharedCount += 1;
        else failedCount += 1;
      }
      pageToken = res.nextPageToken;
    } while (pageToken);

    return { ok: true, folderShared, sharedCount, failedCount };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Gagal memperbarui izin akses foto Google Drive.',
      folderShared,
      sharedCount,
      failedCount,
    };
  }
}
