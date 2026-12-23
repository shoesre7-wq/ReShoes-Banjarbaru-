import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ImageOff, Loader2, RefreshCw } from 'lucide-react';
import type { MediaStorageProvider, MediaUploadStatus, MediaVariant } from '../types/models';
import {
  fetchMediaBlobDeduped,
  getCachedMediaObjectUrl,
  getMemoryCachedMediaObjectUrl,
  putCachedMediaBlob,
} from '../services/offlineSyncEngine';
import { buildGoogleDriveAltMediaUrl, buildGoogleDriveImageUrl } from '../services/googleDriveMedia';

const verifiedExternalUrls = new Set<string>();
const failedExternalUrls = new Map<string, number>();
const FAILED_EXTERNAL_TTL_MS = 60_000;

interface SmartMediaAuthConfig {
  getAuthToken: () => string | null;
  buildApiUrl: (path: string) => string;
}

interface SmartMediaFirestoreConfig {
  fetchPhotoFromFirestore: (photoId: string) => Promise<string | null>;
  healServerMedia?: (photoId: string, dataUrl: string) => Promise<void>;
}

interface SmartMediaStorageResolver {
  resolveStorageUrl: (storagePath: string) => Promise<string | null>;
}

let mediaAuthConfig: SmartMediaAuthConfig = {
  getAuthToken: () => null,
  buildApiUrl: (path: string) => path,
};

let mediaFirestoreConfig: SmartMediaFirestoreConfig | null = null;
let mediaStorageResolver: SmartMediaStorageResolver | null = null;
const healedPhotoIds = new Set<string>();

export function setSmartMediaFirestoreConfig(config: SmartMediaFirestoreConfig | null): void {
  mediaFirestoreConfig = config;
}

export function setSmartMediaStorageResolver(resolver: SmartMediaStorageResolver | null): void {
  mediaStorageResolver = resolver;
}

let mediaAuthVersion = 0;
const mediaAuthListeners = new Set<() => void>();

export function setSmartMediaAuthConfig(config: SmartMediaAuthConfig): void {
  mediaAuthConfig = config;
  mediaAuthVersion += 1;
  mediaAuthListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  });
}

function subscribeMediaAuthConfig(listener: () => void): () => void {
  mediaAuthListeners.add(listener);
  return () => {
    mediaAuthListeners.delete(listener);
  };
}

function extractPhotoIdFromUrl(url?: string | null): string | null {
  if (!url) return null;
  const match = url.match(/\/api\/media\/([^/?#]+)/i);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function isInlineUrl(url?: string | null): boolean {
  return Boolean(url && (url.startsWith('data:image/') || url.startsWith('blob:')));
}

function isExternalHttpsUrl(url?: string | null): boolean {
  return Boolean(url && /^https:\/\//i.test(url.trim()));
}

function buildVariantCandidates(
  variant: MediaVariant,
  urls: {
    src?: string | null;
    thumbnailUrl?: string | null;
    mediumUrl?: string | null;
    originalUrl?: string | null;
    driveFileId?: string | null;
  }
): Array<{ url: string; variant: MediaVariant }> {
  const ordered: Array<{ url: string | null | undefined; variant: MediaVariant }> =
    variant === 'THUMBNAIL'
      ? [
          { url: urls.thumbnailUrl, variant: 'THUMBNAIL' },
          { url: urls.src, variant: 'THUMBNAIL' },
          { url: urls.mediumUrl, variant: 'MEDIUM' },
          { url: urls.originalUrl, variant: 'ORIGINAL' },
        ]
      : variant === 'MEDIUM'
        ? [
            { url: urls.mediumUrl, variant: 'MEDIUM' },
            { url: urls.src, variant: 'MEDIUM' },
            { url: urls.originalUrl, variant: 'ORIGINAL' },
            { url: urls.thumbnailUrl, variant: 'THUMBNAIL' },
          ]
        : [
            { url: urls.originalUrl, variant: 'ORIGINAL' },
            { url: urls.mediumUrl, variant: 'MEDIUM' },
            { url: urls.src, variant: 'ORIGINAL' },
            { url: urls.thumbnailUrl, variant: 'THUMBNAIL' },
          ];

  if (urls.driveFileId && urls.driveFileId.trim()) {
    const cleanId = urls.driveFileId.trim();
    ordered.push({ url: buildGoogleDriveImageUrl(cleanId, variant), variant });
    ordered.push({ url: buildGoogleDriveAltMediaUrl(cleanId, variant), variant });
  }

  const seen = new Set<string>();
  const result: Array<{ url: string; variant: MediaVariant }> = [];
  for (const item of ordered) {
    const trimmed = item.url?.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push({ url: trimmed, variant: item.variant });
  }
  return result;
}

export interface SmartMediaImageProps {
  photoId?: string | null;
  src: string;
  thumbnailPath?: string | null;
  mediumPath?: string | null;
  originalPath?: string | null;
  thumbnailUrl?: string | null;
  mediumUrl?: string | null;
  originalUrl?: string | null;
  driveFileId?: string | null;
  storageProvider?: MediaStorageProvider | null;
  variant?: MediaVariant;
  alt: string;
  className?: string;
  transparentBackground?: boolean;
  uploadStatus?: MediaUploadStatus;
  authToken?: string | null;
}

const ACTIVE_UPLOAD_LABELS: Partial<Record<MediaUploadStatus, string>> = {
  LOCAL_PENDING: 'Lokal',
  WAITING_UPLOAD: 'Antre Upload',
  UPLOADING: 'Mengunggah...',
  SERVER_RECEIVED: 'Memverifikasi...',
  STORAGE_VERIFIED: 'Menyimpan Meta...',
  METADATA_COMMITTED: 'Finalisasi...',
  RETRYING: 'Coba Ulang...',
  FAILED: 'Gagal Upload',
};

interface ResolvedState {
  key: string;
  url: string | null;
  loading: boolean;
  errored: boolean;
}

export const SmartMediaImage: React.FC<SmartMediaImageProps> = ({
  photoId,
  src,
  thumbnailPath,
  mediumPath,
  originalPath,
  thumbnailUrl,
  mediumUrl,
  originalUrl,
  driveFileId,
  variant = 'THUMBNAIL',
  alt,
  className = '',
  transparentBackground = false,
  uploadStatus,
  authToken,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [authTick, setAuthTick] = useState<number>(mediaAuthVersion);
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [inView, setInView] = useState<boolean>(
    variant === 'ORIGINAL' || typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    return subscribeMediaAuthConfig(() => {
      setAuthTick(mediaAuthVersion);
    });
  }, []);

  const orderedStoragePaths = useMemo(() => {
    const raw =
      variant === 'THUMBNAIL'
        ? [thumbnailPath, mediumPath, originalPath]
        : variant === 'MEDIUM'
          ? [mediumPath, originalPath, thumbnailPath]
          : [originalPath, mediumPath, thumbnailPath];
    return Array.from(new Set(raw.filter((p): p is string => Boolean(p && p.trim()))));
  }, [variant, thumbnailPath, mediumPath, originalPath]);

  const candidates = useMemo(
    () => buildVariantCandidates(variant, { src, thumbnailUrl, mediumUrl, originalUrl, driveFileId }),
    [variant, src, thumbnailUrl, mediumUrl, originalUrl, driveFileId]
  );

  const primaryCandidate = candidates[0] ?? null;
  const primaryInlineUrl = primaryCandidate && isInlineUrl(primaryCandidate.url) ? primaryCandidate.url : null;
  const anyInlineFallback = useMemo(
    () => candidates.find((c) => isInlineUrl(c.url))?.url ?? null,
    [candidates]
  );

  const effectivePhotoId = useMemo(
    () =>
      photoId ||
      extractPhotoIdFromUrl(originalUrl) ||
      extractPhotoIdFromUrl(mediumUrl) ||
      extractPhotoIdFromUrl(thumbnailUrl) ||
      extractPhotoIdFromUrl(src),
    [photoId, originalUrl, mediumUrl, thumbnailUrl, src]
  );

  const syncMemoryUrl = useMemo(() => {
    if (primaryInlineUrl) return primaryInlineUrl;
    if (!effectivePhotoId) return null;
    return getMemoryCachedMediaObjectUrl(effectivePhotoId, variant);
  }, [primaryInlineUrl, effectivePhotoId, variant]);

  const syncPreviewUrl = useMemo(() => {
    if (syncMemoryUrl || !effectivePhotoId) return null;
    if (variant === 'ORIGINAL') {
      return (
        getMemoryCachedMediaObjectUrl(effectivePhotoId, 'MEDIUM') ||
        getMemoryCachedMediaObjectUrl(effectivePhotoId, 'THUMBNAIL')
      );
    }
    if (variant === 'MEDIUM') {
      return getMemoryCachedMediaObjectUrl(effectivePhotoId, 'THUMBNAIL');
    }
    return null;
  }, [syncMemoryUrl, effectivePhotoId, variant]);

  const requestKey = useMemo(
    () =>
      `${effectivePhotoId ?? ''}|${variant}|${orderedStoragePaths.join(',')}|${candidates.map((c) => c.url).join('||')}|${authToken ?? ''}|${authTick}|${retryNonce}`,
    [effectivePhotoId, variant, orderedStoragePaths, candidates, authToken, authTick, retryNonce]
  );

  const [resolved, setResolved] = useState<ResolvedState>(() => ({
    key: requestKey,
    url: syncMemoryUrl || syncPreviewUrl,
    loading: false,
    errored: false,
  }));

  const isCurrentKey = resolved.key === requestKey;
  const resolvedUrl = isCurrentKey ? (resolved.url || syncMemoryUrl || syncPreviewUrl) : (syncMemoryUrl || syncPreviewUrl);
  const loading =
    isCurrentKey
      ? resolved.loading
      : !syncMemoryUrl && !syncPreviewUrl && inView && (candidates.length > 0 || orderedStoragePaths.length > 0);
  const errored = isCurrentKey ? resolved.errored : false;

  // Automatically re-attempt loading if connectivity returns or server broadcasts fresh media
  useEffect(() => {
    if (primaryInlineUrl || !errored) return;
    const triggerRetry = (ev?: Event) => {
      const detail = (ev as CustomEvent<{ photoId?: string | null }> | undefined)?.detail;
      if (detail?.photoId && effectivePhotoId && detail.photoId !== effectivePhotoId) return;
      setRetryNonce((n) => n + 1);
    };
    window.addEventListener('online', triggerRetry);
    window.addEventListener('reshoes:media-synced', triggerRetry);
    window.addEventListener('reshoes:app-resume', triggerRetry);
    return () => {
      window.removeEventListener('online', triggerRetry);
      window.removeEventListener('reshoes:media-synced', triggerRetry);
      window.removeEventListener('reshoes:app-resume', triggerRetry);
    };
  }, [primaryInlineUrl, errored, effectivePhotoId]);

  // Lazy load with generous Android preload margin so images are already ready when scrolled into view
  useEffect(() => {
    if (inView || syncMemoryUrl) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '450px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [inView, syncMemoryUrl]);

  useEffect(() => {
    if (syncMemoryUrl || !inView || (candidates.length === 0 && orderedStoragePaths.length === 0)) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const retryDelaysMs = [900, 2200, 4500];

    const probeExternalImage = (url: string): Promise<boolean> => {
      if (verifiedExternalUrls.has(url)) return Promise.resolve(true);
      const failedAt = failedExternalUrls.get(url);
      if (failedAt && Date.now() - failedAt < FAILED_EXTERNAL_TTL_MS) return Promise.resolve(false);
      return new Promise((resolve) => {
        const probe = new Image();
        probe.referrerPolicy = 'no-referrer';
        probe.decoding = 'async';
        const timer = setTimeout(() => {
          probe.onload = null;
          probe.onerror = null;
          failedExternalUrls.set(url, Date.now());
          resolve(false);
        }, 6_000);
        probe.onload = () => {
          clearTimeout(timer);
          verifiedExternalUrls.add(url);
          failedExternalUrls.delete(url);
          resolve(true);
        };
        probe.onerror = () => {
          clearTimeout(timer);
          failedExternalUrls.set(url, Date.now());
          resolve(false);
        };
        probe.src = url;
      });
    };

    const loadMedia = async (attempt = 0) => {
      let previewUrl: string | null = syncPreviewUrl;
      if (attempt === 0) {
        setResolved({ key: requestKey, url: previewUrl, loading: !previewUrl, errored: false });
      }

      // Priority 1: Local bounded IndexedDB LRU media cache
      if (effectivePhotoId) {
        try {
          const cached = await getCachedMediaObjectUrl(effectivePhotoId, variant);
          if (!cancelled && cached) {
            setResolved({ key: requestKey, url: cached, loading: false, errored: false });
            return;
          }
          if (!previewUrl) {
            if (variant === 'ORIGINAL') {
              previewUrl =
                (await getCachedMediaObjectUrl(effectivePhotoId, 'MEDIUM')) ||
                (await getCachedMediaObjectUrl(effectivePhotoId, 'THUMBNAIL'));
            } else if (variant === 'MEDIUM') {
              previewUrl = await getCachedMediaObjectUrl(effectivePhotoId, 'THUMBNAIL');
            }
            if (!cancelled && previewUrl) {
              setResolved({ key: requestKey, url: previewUrl, loading: true, errored: false });
            }
          }
        } catch {
          // Continue to centralized object storage
        }
      }

      let loaded = false;
      let shouldRetry = false;

      // Priority 2: Direct verified Cloud Storage for Firebase download URL from Firestore metadata (no extra getDownloadURL RPC)
      const isDirectFirebaseUrl = (url: string) =>
        /^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com)\//i.test(url);

      const directFirebaseCandidates = candidates.filter((c) => isDirectFirebaseUrl(c.url));
      for (const candidate of directFirebaseCandidates) {
        if (cancelled) return;
        try {
          if (verifiedExternalUrls.has(candidate.url)) {
            setResolved({ key: requestKey, url: candidate.url, loading: false, errored: false });
            loaded = true;
            break;
          }
          const blob = await fetchMediaBlobDeduped(`ext:${candidate.url}`, async () => {
            const res = await fetch(candidate.url).catch(() => null);
            if (!res || !res.ok) return null;
            const b = await res.blob();
            return b && b.size > 0 ? b : null;
          });
          if (!cancelled && blob) {
            if (effectivePhotoId) {
              const cachedObjUrl = await putCachedMediaBlob(effectivePhotoId, candidate.variant, blob);
              if (!cancelled) {
                setResolved({ key: requestKey, url: cachedObjUrl, loading: false, errored: false });
              }
            } else {
              verifiedExternalUrls.add(candidate.url);
              setResolved({ key: requestKey, url: candidate.url, loading: false, errored: false });
            }
            loaded = true;
            break;
          }
          const ok = await probeExternalImage(candidate.url);
          if (cancelled) return;
          if (ok) {
            setResolved({ key: requestKey, url: candidate.url, loading: false, errored: false });
            loaded = true;
            break;
          }
        } catch {
          // Fall through to storagePath resolution
        }
      }

      // Priority 3: Resolve fresh Cloud Storage download URL via canonical storagePath (fast-cached & 3s timeout guarded)
      if (!loaded && orderedStoragePaths.length > 0 && mediaStorageResolver?.resolveStorageUrl) {
        for (const storagePath of orderedStoragePaths) {
          if (cancelled) return;
          try {
            const downloadUrl = await mediaStorageResolver.resolveStorageUrl(storagePath);
            if (!downloadUrl || cancelled) continue;
            if (verifiedExternalUrls.has(downloadUrl)) {
              setResolved({ key: requestKey, url: downloadUrl, loading: false, errored: false });
              loaded = true;
              break;
            }
            const blob = await fetchMediaBlobDeduped(`ext:${downloadUrl}`, async () => {
              const res = await fetch(downloadUrl).catch(() => null);
              if (!res || !res.ok) return null;
              const b = await res.blob();
              return b && b.size > 0 ? b : null;
            });
            if (!cancelled && blob) {
              if (effectivePhotoId) {
                const cachedObjUrl = await putCachedMediaBlob(effectivePhotoId, variant, blob);
                if (!cancelled) {
                  setResolved({ key: requestKey, url: cachedObjUrl, loading: false, errored: false });
                }
              } else {
                verifiedExternalUrls.add(downloadUrl);
                setResolved({ key: requestKey, url: downloadUrl, loading: false, errored: false });
              }
              loaded = true;
              break;
            }
            const ok = await probeExternalImage(downloadUrl);
            if (cancelled) return;
            if (ok) {
              setResolved({ key: requestKey, url: downloadUrl, loading: false, errored: false });
              loaded = true;
              break;
            }
          } catch {
            // Fall through to remaining compatibility candidates
          }
        }
      }

      // Priority 4: Remaining ordered URL candidates (authenticated /api/media/* server API, legacy Google Drive backup)
      if (!loaded) {
        const token = authToken ?? mediaAuthConfig.getAuthToken();
        for (const candidate of candidates) {
          if (cancelled) return;
          if (isDirectFirebaseUrl(candidate.url)) continue;
          if (isInlineUrl(candidate.url)) {
            setResolved({ key: requestKey, url: candidate.url, loading: false, errored: false });
            loaded = true;
            break;
          }

          if (isExternalHttpsUrl(candidate.url)) {
            const isExternal =
              /^https:\/\/(drive\.google\.com|lh3\.googleusercontent\.com)\//i.test(candidate.url);
            if (isExternal) {
              try {
                const imgOk = await probeExternalImage(candidate.url);
                if (cancelled) return;
                if (imgOk) {
                  setResolved({ key: requestKey, url: candidate.url, loading: false, errored: false });
                  loaded = true;
                  break;
                }
              } catch {
                // Try next fallback candidate
              }
              continue;
            }
          }

          const apiUrl = mediaAuthConfig.buildApiUrl(candidate.url);
          const dedupKey = effectivePhotoId ? `api:${effectivePhotoId}:${candidate.variant}` : `api:${apiUrl}`;
          try {
            let candidateShouldRetry = false;
            const blob = await fetchMediaBlobDeduped(dedupKey, async () => {
              const res = await fetch(apiUrl, {
                headers: token ? { Authorization: `Bearer ${token}` } : undefined,
                cache: 'force-cache',
              });
              if (!res.ok) {
                if (res.status >= 500 || res.status === 404 || res.status === 429 || (res.status === 401 && !token)) {
                  candidateShouldRetry = true;
                }
                return null;
              }
              const b = await res.blob();
              if (!b || b.size === 0) {
                candidateShouldRetry = true;
                return null;
              }
              return b;
            });
            if (cancelled) return;
            if (!blob) {
              if (candidateShouldRetry) shouldRetry = true;
              continue;
            }
            if (effectivePhotoId) {
              const cachedObjUrl = await putCachedMediaBlob(effectivePhotoId, candidate.variant, blob);
              if (!cancelled) {
                setResolved({ key: requestKey, url: cachedObjUrl, loading: false, errored: false });
              }
            } else {
              const objUrl = URL.createObjectURL(blob);
              if (!cancelled) {
                setResolved({ key: requestKey, url: objUrl, loading: false, errored: false });
              }
            }
            loaded = true;
            break;
          } catch {
            shouldRetry = true;
          }
        }
      }

      // Priority 4: Legacy Firestore recovery (for pre-migration sharded/inline records)
      if (!loaded && !cancelled && effectivePhotoId && mediaFirestoreConfig?.fetchPhotoFromFirestore) {
        try {
          const recoveredUrl = await mediaFirestoreConfig.fetchPhotoFromFirestore(effectivePhotoId);
          if (!cancelled && recoveredUrl) {
            if (recoveredUrl.startsWith('data:image/')) {
              try {
                const resp = await fetch(recoveredUrl);
                const blob = await resp.blob();
                if (!cancelled && blob && blob.size > 0) {
                  const cachedObjUrl = await putCachedMediaBlob(effectivePhotoId, variant, blob);
                  setResolved({ key: requestKey, url: cachedObjUrl, loading: false, errored: false });
                } else if (!cancelled) {
                  setResolved({ key: requestKey, url: recoveredUrl, loading: false, errored: false });
                }
              } catch {
                if (!cancelled) {
                  setResolved({ key: requestKey, url: recoveredUrl, loading: false, errored: false });
                }
              }
              if (mediaFirestoreConfig.healServerMedia && !healedPhotoIds.has(effectivePhotoId)) {
                healedPhotoIds.add(effectivePhotoId);
                void mediaFirestoreConfig.healServerMedia(effectivePhotoId, recoveredUrl).catch(() => {
                  healedPhotoIds.delete(effectivePhotoId);
                });
              }
            } else {
              setResolved({ key: requestKey, url: recoveredUrl, loading: false, errored: false });
            }
            loaded = true;
          }
        } catch {
          // Proceed to retry / fallback state below
        }
      }

      if (!loaded && !cancelled) {
        if (shouldRetry && attempt < retryDelaysMs.length) {
          retryTimer = setTimeout(() => {
            if (!cancelled) void loadMedia(attempt + 1);
          }, retryDelaysMs[attempt]);
          return;
        }
        if (previewUrl) {
          setResolved({ key: requestKey, url: previewUrl, loading: false, errored: false });
        } else if (anyInlineFallback) {
          setResolved({ key: requestKey, url: anyInlineFallback, loading: false, errored: false });
        } else {
          setResolved({ key: requestKey, url: null, loading: false, errored: true });
        }
      }
    };

    void loadMedia(0);
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [
    inView,
    requestKey,
    syncMemoryUrl,
    syncPreviewUrl,
    orderedStoragePaths,
    candidates,
    effectivePhotoId,
    variant,
    authToken,
    anyInlineFallback,
  ]);

  const effectiveUrl = syncMemoryUrl || resolvedUrl;
  const uploadLabel = uploadStatus ? ACTIVE_UPLOAD_LABELS[uploadStatus] : undefined;

  return (
    <div
      ref={containerRef}
      className={`relative flex h-full w-full items-center justify-center overflow-hidden ${
        transparentBackground ? 'bg-transparent' : 'bg-[var(--surface-secondary)]'
      }`}
    >
      {effectiveUrl && !errored ? (
        <img
          src={effectiveUrl}
          alt={alt}
          loading={variant === 'ORIGINAL' ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={variant === 'ORIGINAL' ? 'high' : 'auto'}
          referrerPolicy="no-referrer"
          onError={() => {
            if (anyInlineFallback && effectiveUrl !== anyInlineFallback) {
              setResolved({ key: requestKey, url: anyInlineFallback, loading: false, errored: false });
            } else {
              setResolved({ key: requestKey, url: null, loading: false, errored: true });
            }
          }}
          className={className}
        />
      ) : loading ? (
        <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-[10px] text-[var(--text-muted)]">
          <ImageOff className="h-4 w-4" />
          <span>Foto belum tersedia</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRetryNonce((n) => n + 1);
            }}
            className="mt-0.5 inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--surface-primary)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <RefreshCw className="h-2.5 w-2.5" />
            Muat Ulang
          </button>
        </div>
      )}

      {uploadLabel && (
        <span
          className={`absolute right-1 top-1 rounded px-1.5 py-0.5 text-[9px] font-bold ${
            uploadStatus === 'FAILED'
              ? 'bg-[var(--error)] text-white'
              : 'bg-black/75 text-amber-300'
          }`}
        >
          {uploadLabel}
        </span>
      )}
    </div>
  );
};
