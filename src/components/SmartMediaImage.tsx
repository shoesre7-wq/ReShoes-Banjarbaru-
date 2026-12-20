import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import type { MediaUploadStatus, MediaVariant } from '../types/models';
import { getCachedMediaObjectUrl, putCachedMediaBlob } from '../services/offlineSyncEngine';
import { buildGoogleDriveAltMediaUrl, buildGoogleDriveImageUrl } from '../services/googleDriveMedia';

interface SmartMediaAuthConfig {
  getAuthToken: () => string | null;
  buildApiUrl: (path: string) => string;
}

interface SmartMediaFirestoreConfig {
  fetchPhotoFromFirestore: (photoId: string) => Promise<string | null>;
  healServerMedia?: (photoId: string, dataUrl: string) => Promise<void>;
}

let mediaAuthConfig: SmartMediaAuthConfig = {
  getAuthToken: () => null,
  buildApiUrl: (path: string) => path,
};

let mediaFirestoreConfig: SmartMediaFirestoreConfig | null = null;
const healedPhotoIds = new Set<string>();

export function setSmartMediaFirestoreConfig(config: SmartMediaFirestoreConfig | null): void {
  mediaFirestoreConfig = config;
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
  return Boolean(url && (url.startsWith('data:') || url.startsWith('blob:')));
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
  thumbnailUrl?: string | null;
  mediumUrl?: string | null;
  originalUrl?: string | null;
  driveFileId?: string | null;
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

  const requestKey = useMemo(
    () =>
      `${effectivePhotoId ?? ''}|${variant}|${candidates.map((c) => c.url).join('||')}|${authToken ?? ''}|${authTick}|${retryNonce}`,
    [effectivePhotoId, variant, candidates, authToken, authTick, retryNonce]
  );

  const [resolved, setResolved] = useState<ResolvedState>({
    key: requestKey,
    url: primaryInlineUrl,
    loading: false,
    errored: false,
  });

  const isCurrentKey = resolved.key === requestKey;
  const resolvedUrl = isCurrentKey ? resolved.url : primaryInlineUrl;
  const loading = isCurrentKey ? resolved.loading : !primaryInlineUrl && inView && candidates.length > 0;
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
    return () => {
      window.removeEventListener('online', triggerRetry);
      window.removeEventListener('reshoes:media-synced', triggerRetry);
    };
  }, [primaryInlineUrl, errored, effectivePhotoId]);

  // Lazy load via IntersectionObserver for grids/lists; original modal loads immediately
  useEffect(() => {
    if (inView || primaryInlineUrl) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [inView, primaryInlineUrl]);

  useEffect(() => {
    if (primaryInlineUrl || !inView || candidates.length === 0) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const retryDelaysMs = [900, 2200, 4500];

    const loadMedia = async (attempt = 0) => {
      let previewUrl: string | null = null;
      if (attempt === 0) {
        setResolved({ key: requestKey, url: null, loading: true, errored: false });
      }

      // 1. Check local bounded IndexedDB LRU media cache first
      if (effectivePhotoId) {
        try {
          const cached = await getCachedMediaObjectUrl(effectivePhotoId, variant);
          if (!cancelled && cached) {
            setResolved({ key: requestKey, url: cached, loading: false, errored: false });
            return;
          }
          // For ORIGINAL modal, show medium/thumbnail cached preview immediately while original fetches
          if (variant === 'ORIGINAL') {
            previewUrl =
              (await getCachedMediaObjectUrl(effectivePhotoId, 'MEDIUM')) ||
              (await getCachedMediaObjectUrl(effectivePhotoId, 'THUMBNAIL'));
            if (!cancelled && previewUrl) {
              setResolved({ key: requestKey, url: previewUrl, loading: true, errored: false });
            }
          }
        } catch {
          // Continue to network fetch
        }
      }

      // 2. Fetch private authenticated endpoint across ordered variant fallbacks
      const token = authToken ?? mediaAuthConfig.getAuthToken();
      let loaded = false;
      let shouldRetry = false;

      for (const candidate of candidates) {
        if (cancelled) return;
        if (isInlineUrl(candidate.url)) {
          setResolved({ key: requestKey, url: candidate.url, loading: false, errored: false });
          loaded = true;
          break;
        }

        const isExternalDrive = /^https:\/\/(drive\.google\.com|lh3\.googleusercontent\.com)\//i.test(candidate.url);
        if (isExternalDrive) {
          // Cross-origin Drive image URLs work best directly in <img> without Bearer headers
          try {
            const imgOk = await new Promise<boolean>((resolve) => {
              const probe = new Image();
              probe.referrerPolicy = 'no-referrer';
              probe.onload = () => resolve(true);
              probe.onerror = () => resolve(false);
              probe.src = candidate.url;
            });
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

        const apiUrl = mediaAuthConfig.buildApiUrl(candidate.url);
        try {
          const res = await fetch(apiUrl, {
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          });
          if (!res.ok) {
            if (res.status >= 500 || res.status === 404 || res.status === 429 || (res.status === 401 && !token)) {
              shouldRetry = true;
            }
            continue;
          }
          const blob = await res.blob();
          if (cancelled) return;
          if (!blob || blob.size === 0) {
            shouldRetry = true;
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
  }, [inView, requestKey, primaryInlineUrl, candidates, effectivePhotoId, variant, authToken, anyInlineFallback]);

  const effectiveUrl = primaryInlineUrl || resolvedUrl;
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
