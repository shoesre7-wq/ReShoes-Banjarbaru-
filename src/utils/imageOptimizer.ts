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
}

const THUMB_TARGET_MAX_BYTES = 50 * 1024; // 20-50 KB target
const MEDIUM_TARGET_MAX_BYTES = 300 * 1024; // 100-300 KB target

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
  // Fallback deterministic FNV-1a 128-bit style hex if WebCrypto subtle unavailable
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

function loadBitmapOrImage(file: Blob): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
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
    quality = Math.max(params.minQuality, Number((quality - 0.12).toFixed(2)));
    blob = await canvasToBlob(canvas, params.mimeType, quality);
    if (quality <= params.minQuality) break;
  }
  return blob;
}

/**
 * Generates THUMBNAIL (20-50 KB), MEDIUM (100-300 KB), and OPTIMAL ORIGINAL tiers
 * plus SHA-256 checksum for duplicate image detection without losing shoe damage detail.
 */
export async function optimizeImageIntoThreeTiers(file: File | Blob): Promise<ThreeTierOptimizedImage> {
  const checksumSha256 = await computeBlobSha256(file);
  const loaded = await loadBitmapOrImage(file);
  const mimeType = 'image/jpeg';

  try {
    const [thumbnailBlob, mediumBlob, originalBlob] = await Promise.all([
      encodeScaledTier({
        srcWidth: loaded.width,
        srcHeight: loaded.height,
        draw: loaded.draw,
        maxDimension: 360,
        targetMaxBytes: THUMB_TARGET_MAX_BYTES,
        initialQuality: 0.72,
        minQuality: 0.42,
        mimeType,
      }),
      encodeScaledTier({
        srcWidth: loaded.width,
        srcHeight: loaded.height,
        draw: loaded.draw,
        maxDimension: 1080,
        targetMaxBytes: MEDIUM_TARGET_MAX_BYTES,
        initialQuality: 0.82,
        minQuality: 0.52,
        mimeType,
      }),
      encodeScaledTier({
        srcWidth: loaded.width,
        srcHeight: loaded.height,
        draw: loaded.draw,
        maxDimension: 2048,
        targetMaxBytes: 1_500 * 1024,
        initialQuality: 0.9,
        minQuality: 0.75,
        mimeType,
      }),
    ]);

    const [thumbnailDataUrl, mediumDataUrl, originalDataUrl] = await Promise.all([
      blobToDataUrl(thumbnailBlob),
      blobToDataUrl(mediumBlob),
      blobToDataUrl(originalBlob),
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
      mimeType,
      checksumSha256,
    };
  } finally {
    loaded.cleanup();
  }
}
