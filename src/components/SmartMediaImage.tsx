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

export function setSmartMediaAuthConfig(config: SmartMediaAuthConfig): void {
  mediaAuthConfig = config;
}

function extractPhotoIdFromUrl(url?: string | null): string | null {
  if (!url) return null;
  const match = url.match(/\/api\/media\/([^/?#]+)/i);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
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

export const SmartMediaImage: React.FC<SmartMediaImageProps> = ({
  photoId,
  src,
  thumbnailUrl,
  mediumUrl,
  originalUrl,
  variant = 'THUMBNAIL',
  alt,
  className = '',
  uploadStatus,
  authToken,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState<boolean>(
    variant === 'ORIGINAL' || typeof IntersectionObserver === 'undefined'
  );
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() => {
    if (src?.startsWith('data:') || src?.startsWith('blob:')) return src;
    return null;
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [errored, setErrored] = useState<boolean>(false);

  const targetRawUrl = useMemo(() => {
    if (variant === 'THUMBNAIL') {
      return thumbnailUrl || src || mediumUrl || originalUrl || '';
    }
    if (variant === 'MEDIUM') {
      return mediumUrl || src || thumbnailUrl || originalUrl || '';
    }
    return originalUrl || mediumUrl || src || thumbnailUrl || '';
  }, [variant, thumbnailUrl, mediumUrl, originalUrl, src]);

  const isDirectInlineUrl = Boolean(
    targetRawUrl && (targetRawUrl.startsWith('data:') || targetRawUrl.startsWith('blob:'))
  );
  const effectivePhotoId = useMemo(
    () => photoId || extractPhotoIdFromUrl(targetRawUrl) || extractPhotoIdFromUrl(src),
    [photoId, targetRawUrl, src]
  );

  // Lazy load via IntersectionObserver for grids/lists; original modal loads immediately
  useEffect(() => {
    if (inView || isDirectInlineUrl) return;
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
  }, [inView, isDirectInlineUrl]);

  useEffect(() => {
    if (isDirectInlineUrl || !inView || !targetRawUrl) return;
    let cancelled = false;

    const loadMedia = async () => {
      setLoading(true);
      setErrored(false);

      // 1. Check local bounded IndexedDB LRU media cache first
      if (effectivePhotoId) {
        try {
          const cached = await getCachedMediaObjectUrl(effectivePhotoId, variant);
          if (!cancelled && cached) {
            setResolvedUrl(cached);
            setLoading(false);
            return;
          }
          // For ORIGINAL modal, show medium/thumbnail cached preview immediately while original fetches
          if (variant === 'ORIGINAL') {
            const preview =
              (await getCachedMediaObjectUrl(effectivePhotoId, 'MEDIUM')) ||
              (await getCachedMediaObjectUrl(effectivePhotoId, 'THUMBNAIL'));
            if (!cancelled && preview) {
              setResolvedUrl(preview);
            }
          }
        } catch {
          // Continue to network fetch
        }
      }

      // 2. Fetch private authenticated endpoint with Bearer token
      const token = authToken ?? mediaAuthConfig.getAuthToken();
      const apiUrl = mediaAuthConfig.buildApiUrl(targetRawUrl);

      try {
        const res = await fetch(apiUrl, {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const blob = await res.blob();
        if (cancelled) return;
        if (effectivePhotoId) {
          const cachedObjUrl = await putCachedMediaBlob(effectivePhotoId, variant, blob);
          if (!cancelled) {
            setResolvedUrl(cachedObjUrl);
            setErrored(false);
            setLoading(false);
          }
        } else {
          const objUrl = URL.createObjectURL(blob);
          if (!cancelled) {
            setResolvedUrl(objUrl);
            setErrored(false);
            setLoading(false);
          }
        }
      } catch {
        if (cancelled) return;
        // Graceful fallback to inline src if available, otherwise mark errored
        if (src && (src.startsWith('data:') || src.startsWith('blob:'))) {
          setResolvedUrl(src);
          setErrored(false);
        } else {
          setErrored(true);
        }
        setLoading(false);
      }
    };

    void loadMedia();
    return () => {
      cancelled = true;
    };
  }, [inView, targetRawUrl, isDirectInlineUrl, effectivePhotoId, variant, authToken, src]);

  const effectiveUrl = isDirectInlineUrl ? targetRawUrl : resolvedUrl;
  const uploadLabel = uploadStatus ? ACTIVE_UPLOAD_LABELS[uploadStatus] : undefined;

  return (
    <div ref={containerRef} className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[var(--surface-secondary)]">
      {effectiveUrl && !errored ? (
        <img
          src={effectiveUrl}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setErrored(true)}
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
