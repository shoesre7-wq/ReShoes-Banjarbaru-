import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import type { MediaUploadStatus, MediaVariant } from '../types/models';
import { getCachedMediaObjectUrl, putCachedMediaBlob } from '../services/offlineSyncEngine';

interface SmartMediaAuthConfig {
  getAuthToken: () => string | null;
  buildApiUrl: (path: string) => string;
}

let mediaAuthConfig: SmartMediaAuthConfig = {
  getAuthToken: () => null,
  buildApiUrl: (path: string) => path,
};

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
  variant = 'THUMBNAIL',
  alt,
  className = '',
  transparentBackground = false,
  uploadStatus,
  authToken,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [authTick, setAuthTick] = useState<number>(mediaAuthVersion);
  const [inView, setInView] = useState<boolean>(
    variant === 'ORIGINAL' || typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    return subscribeMediaAuthConfig(() => {
      setAuthTick(mediaAuthVersion);
    });
  }, []);

  const candidates = useMemo(
    () => buildVariantCandidates(variant, { src, thumbnailUrl, mediumUrl, originalUrl }),
    [variant, src, thumbnailUrl, mediumUrl, originalUrl]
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
      `${effectivePhotoId ?? ''}|${variant}|${candidates.map((c) => c.url).join('||')}|${authToken ?? ''}|${authTick}`,
    [effectivePhotoId, variant, candidates, authToken, authTick]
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

    const loadMedia = async () => {
      let previewUrl: string | null = null;
      setResolved({ key: requestKey, url: null, loading: true, errored: false });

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

      for (const candidate of candidates) {
        if (cancelled) return;
        if (isInlineUrl(candidate.url)) {
          setResolved({ key: requestKey, url: candidate.url, loading: false, errored: false });
          loaded = true;
          break;
        }

        const apiUrl = mediaAuthConfig.buildApiUrl(candidate.url);
        try {
          const res = await fetch(apiUrl, {
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          });
          if (!res.ok) {
            continue;
          }
          const blob = await res.blob();
          if (cancelled) return;
          if (!blob || blob.size === 0) {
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
          // Try next fallback variant
        }
      }

      if (!loaded && !cancelled) {
        if (previewUrl) {
          setResolved({ key: requestKey, url: previewUrl, loading: false, errored: false });
        } else if (anyInlineFallback) {
          setResolved({ key: requestKey, url: anyInlineFallback, loading: false, errored: false });
        } else {
          setResolved({ key: requestKey, url: null, loading: false, errored: true });
        }
      }
    };

    void loadMedia();
    return () => {
      cancelled = true;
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
