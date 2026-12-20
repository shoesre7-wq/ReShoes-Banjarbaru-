export interface ThreeTierOptimizedImage {
  thumbnailBlob: Blob;
  mediumBlob: Blob;
  originalBlob: Blob;
  thumbnailDataUrl: string;
  mediumDataUrl: string;
  originalDataUrl: string;
  thumbnailSizeBytes: number;
  mediumSizeBytes: number;
  originalSizeBytes: number;
  imageWidth: number;
  imageHeight: number;
  mimeType: string;
  checksumSha256: string;
  checksumThumbSha256: string;
  checksumMediumSha256: string;
  outputExt: 'webp' | 'jpg';
}

const THUMB_TARGET_MAX_BYTES = 50 * 1024; // 20-50 KB target
const MEDIUM_TARGET_MAX_BYTES = 300 * 1024; // 100-300 KB target
const ORIGINAL_TARGET_MAX_BYTES = 1_800 * 1024; // 1.8 MB target max for optimal archive
const ALREADY_OPTIMAL_ORIGINAL_MAX_BYTES = 750 * 1024;

let cachedPreferredMime: 'image/webp' | 'image/jpeg' | null = null;

function detectPreferredMimeType(): 'image/webp' | 'image/jpeg' {
  if (cachedPreferredMime) return cachedPreferredMime;
  if (typeof document === 'undefined') return 'image/jpeg';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const data = canvas.toDataURL('image/webp', 0.8);
    cachedPreferredMime = data.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  } catch {
    cachedPreferredMime = 'image/jpeg';
  }
  return cachedPreferredMime;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca blob gambar.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(blob);
  });
}

export function estimateBase64Bytes(dataUrl: string): number {
  const b64 = dataUrl.split(',')[1] ?? '';
  return Math.round((b64.length * 3) / 4);
}

export async function computeBlobSha256(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const hashBuf = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash only if WebCrypto subtle is unavailable (e.g. non-secure HTTP LAN)
  const view = new Uint8Array(buf);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < view.length; i += Math.max(1, Math.floor(view.length / 4096))) {
    h1 ^= view[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= view[i] ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}${view.length.toString(16).padStart(8, '0')}`;
}

async function loadBitmapOrImage(file: Blob): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  // Prefer createImageBitmap with EXIF orientation preservation for mobile camera photos
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        width: bitmap.width || 1,
        height: bitmap.height || 1,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            // Ignore close errors
          }
        },
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Format gambar tidak dapat didekode.'));
    };
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width || 1,
        height: img.naturalHeight || img.height || 1,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (!b) {
          reject(new Error('Canvas encoding gagal.'));
          return;
        }
        resolve(b);
      },
      mimeType,
      quality
    );
  });
}

async function encodeScaledTier(params: {
  srcWidth: number;
  srcHeight: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  maxDimension: number;
  targetMaxBytes: number;
  initialQuality: number;
  minQuality: number;
  mimeType: string;
}): Promise<Blob> {
  let w = params.srcWidth;
  let h = params.srcHeight;
  if (w > params.maxDimension || h > params.maxDimension) {
    const ratio = Math.min(params.maxDimension / w, params.maxDimension / h);
    w = Math.max(1, Math.round(w * ratio));
    h = Math.max(1, Math.round(h * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context tidak tersedia.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  params.draw(ctx, w, h);

  let quality = params.initialQuality;
  let blob = await canvasToBlob(canvas, params.mimeType, quality);
  while (blob.size > params.targetMaxBytes && quality > params.minQuality) {
    quality = Math.max(params.minQuality, Number((quality - 0.1).toFixed(2)));
    blob = await canvasToBlob(canvas, params.mimeType, quality);
    if (quality <= params.minQuality) break;
  }
  return blob;
}

/**
 * Generates THUMBNAIL (280px, 20-50 KB), MEDIUM (1080px, 100-300 KB), and OPTIMAL ORIGINAL (<= 2048px)
 * tiers preferring WebP with automatic JPEG fallback, EXIF orientation preservation, and per-variant SHA-256 checksums.
 */
export async function optimizeImageIntoThreeTiers(file: File | Blob): Promise<ThreeTierOptimizedImage> {
  const loaded = await loadBitmapOrImage(file);
  const preferredMime = detectPreferredMimeType();
  const isAlreadyCompactWebpOrJpeg =
    (file.type === 'image/webp' || file.type === 'image/jpeg') &&
    file.size > 0 &&
    file.size <= ALREADY_OPTIMAL_ORIGINAL_MAX_BYTES &&
    loaded.width <= 2048 &&
    loaded.height <= 2048;

  try {
    const [thumbnailBlob, mediumBlob, originalBlob] = await Promise.all([
      encodeScaledTier({
        srcWidth: loaded.width,
        srcHeight: loaded.height,
        draw: loaded.draw,
        maxDimension: 280,
        targetMaxBytes: THUMB_TARGET_MAX_BYTES,
        initialQuality: preferredMime === 'image/webp' ? 0.74 : 0.72,
        minQuality: 0.44,
        mimeType: preferredMime,
      }),
      encodeScaledTier({
        srcWidth: loaded.width,
        srcHeight: loaded.height,
        draw: loaded.draw,
        maxDimension: 1080,
        targetMaxBytes: MEDIUM_TARGET_MAX_BYTES,
        initialQuality: preferredMime === 'image/webp' ? 0.82 : 0.8,
        minQuality: 0.52,
        mimeType: preferredMime,
      }),
      isAlreadyCompactWebpOrJpeg
        ? Promise.resolve(file.slice(0, file.size, file.type))
        : encodeScaledTier({
            srcWidth: loaded.width,
            srcHeight: loaded.height,
            draw: loaded.draw,
            maxDimension: 2048,
            targetMaxBytes: ORIGINAL_TARGET_MAX_BYTES,
            initialQuality: preferredMime === 'image/webp' ? 0.88 : 0.86,
            minQuality: 0.72,
            mimeType: preferredMime,
          }),
    ]);

    const effectiveMime = originalBlob.type || preferredMime;
    const outputExt: 'webp' | 'jpg' = effectiveMime.includes('webp') ? 'webp' : 'jpg';

    const [
      thumbnailDataUrl,
      mediumDataUrl,
      originalDataUrl,
      checksumSha256,
      checksumThumbSha256,
      checksumMediumSha256,
    ] = await Promise.all([
      blobToDataUrl(thumbnailBlob),
      blobToDataUrl(mediumBlob),
      blobToDataUrl(originalBlob),
      computeBlobSha256(originalBlob),
      computeBlobSha256(thumbnailBlob),
      computeBlobSha256(mediumBlob),
    ]);

    return {
      thumbnailBlob,
      mediumBlob,
      originalBlob,
      thumbnailDataUrl,
      mediumDataUrl,
      originalDataUrl,
      thumbnailSizeBytes: thumbnailBlob.size,
      mediumSizeBytes: mediumBlob.size,
      originalSizeBytes: originalBlob.size,
      imageWidth: loaded.width,
      imageHeight: loaded.height,
      mimeType: effectiveMime,
      checksumSha256,
      checksumThumbSha256,
      checksumMediumSha256,
      outputExt,
    };
  } finally {
    loaded.cleanup();
  }
}
