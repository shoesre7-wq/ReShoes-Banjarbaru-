import type { AppRole, SopDocumentCategory, SopDriveFileType } from '../types/models.ts';

export interface ParsedGoogleDriveUrl {
  valid: boolean;
  error?: string;
  driveFileId: string;
  driveFileType: SopDriveFileType;
  canonicalUrl: string;
  previewUrl: string;
  downloadUrl: string;
}

export const SOP_CATEGORY_LABELS: Record<SopDocumentCategory, string> = {
  OPERASIONAL: 'Operasional Produksi',
  QC_KUALITAS: 'QC & Standar Kualitas',
  KASIR_POS: 'Kasir & POS',
  LAYANAN_PELANGGAN: 'Layanan Pelanggan',
  KEUANGAN_ADMIN: 'Keuangan & Admin',
  UMUM_K3: 'Umum & K3',
};

export const SOP_DRIVE_TYPE_LABELS: Record<SopDriveFileType, string> = {
  DRIVE_FILE: 'File Google Drive',
  GOOGLE_DOCS: 'Google Docs',
  GOOGLE_SHEETS: 'Google Sheets',
  GOOGLE_SLIDES: 'Google Slides',
  DRIVE_FOLDER: 'Folder Google Drive',
};

export const SOP_TARGET_ROLE_LABELS: Record<AppRole | 'ALL', string> = {
  ALL: 'Semua Role',
  OWNER: 'Owner',
  ADMIN: 'Admin / Kasir',
  QC_INSPECTOR: 'QC Inspector',
  TECHNICIAN: 'Teknisi',
};

const VALID_DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,128}$/;

function isSafeDriveFileId(id: string): boolean {
  return VALID_DRIVE_ID_RE.test(id);
}

/**
 * Strictly parses and validates Google Drive / Google Docs / Sheets / Slides URLs.
 * Allows ONLY https://drive.google.com and https://docs.google.com to prevent open-redirect
 * or javascript:/data: URL injection inside embedded preview iframes and external links.
 */
export function parseAndValidateGoogleDriveUrl(rawUrl: string): ParsedGoogleDriveUrl {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) {
    return {
      valid: false,
      error: 'Link Google Drive wajib diisi.',
      driveFileId: '',
      driveFileType: 'DRIVE_FILE',
      canonicalUrl: '',
      previewUrl: '',
      downloadUrl: '',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Format URL tidak valid. Pastikan menyalin link lengkap (diawali https://).',
      driveFileId: '',
      driveFileType: 'DRIVE_FILE',
      canonicalUrl: '',
      previewUrl: '',
      downloadUrl: '',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: 'Link Google Drive wajib menggunakan protokol aman https://.',
      driveFileId: '',
      driveFileType: 'DRIVE_FILE',
      canonicalUrl: '',
      previewUrl: '',
      downloadUrl: '',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  if (host === 'drive.google.com') {
    // Pattern 1: /file/d/<ID>/view or /file/d/<ID>/preview
    const fileMatch = pathname.match(/^\/(?:u\/\d+\/)?file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch && isSafeDriveFileId(fileMatch[1])) {
      const id = fileMatch[1];
      return {
        valid: true,
        driveFileId: id,
        driveFileType: 'DRIVE_FILE',
        canonicalUrl: `https://drive.google.com/file/d/${id}/view`,
        previewUrl: `https://drive.google.com/file/d/${id}/preview`,
        downloadUrl: `https://drive.google.com/uc?export=download&id=${id}`,
      };
    }

    // Pattern 2: /drive/folders/<ID> or /drive/u/0/folders/<ID>
    const folderMatch = pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)/);
    if (folderMatch && isSafeDriveFileId(folderMatch[1])) {
      const id = folderMatch[1];
      return {
        valid: true,
        driveFileId: id,
        driveFileType: 'DRIVE_FOLDER',
        canonicalUrl: `https://drive.google.com/drive/folders/${id}`,
        previewUrl: `https://drive.google.com/embeddedfolderview?id=${id}#list`,
        downloadUrl: `https://drive.google.com/drive/folders/${id}`,
      };
    }

    // Pattern 3: /open?id=<ID> or /uc?id=<ID>
    const queryId = parsed.searchParams.get('id')?.trim() ?? '';
    if ((pathname === '/open' || pathname === '/uc') && isSafeDriveFileId(queryId)) {
      return {
        valid: true,
        driveFileId: queryId,
        driveFileType: 'DRIVE_FILE',
        canonicalUrl: `https://drive.google.com/file/d/${queryId}/view`,
        previewUrl: `https://drive.google.com/file/d/${queryId}/preview`,
        downloadUrl: `https://drive.google.com/uc?export=download&id=${queryId}`,
      };
    }

    return {
      valid: false,
      error: 'ID file/folder Google Drive tidak ditemukan di URL tersebut. Salin link berbagi dari Google Drive.',
      driveFileId: '',
      driveFileType: 'DRIVE_FILE',
      canonicalUrl: '',
      previewUrl: '',
      downloadUrl: '',
    };
  }

  if (host === 'docs.google.com') {
    const docMatch = pathname.match(/^\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/);
    if (docMatch && isSafeDriveFileId(docMatch[2])) {
      const kind = docMatch[1];
      const id = docMatch[2];
      const driveFileType: SopDriveFileType =
        kind === 'document'
          ? 'GOOGLE_DOCS'
          : kind === 'spreadsheets'
            ? 'GOOGLE_SHEETS'
            : 'GOOGLE_SLIDES';
      const exportFormat =
        kind === 'document' ? 'pdf' : kind === 'spreadsheets' ? 'xlsx' : 'pdf';
      return {
        valid: true,
        driveFileId: id,
        driveFileType,
        canonicalUrl: `https://docs.google.com/${kind}/d/${id}/view`,
        previewUrl: `https://docs.google.com/${kind}/d/${id}/preview`,
        downloadUrl: `https://docs.google.com/${kind}/d/${id}/export?format=${exportFormat}`,
      };
    }

    return {
      valid: false,
      error: 'Link Google Docs/Sheets/Slides tidak valid. Pastikan URL menyertakan /d/<ID-dokumen>.',
      driveFileId: '',
      driveFileType: 'DRIVE_FILE',
      canonicalUrl: '',
      previewUrl: '',
      downloadUrl: '',
    };
  }

  return {
    valid: false,
    error: 'Hanya link resmi Google Drive (drive.google.com) atau Google Docs/Sheets/Slides (docs.google.com) yang diizinkan.',
    driveFileId: '',
    driveFileType: 'DRIVE_FILE',
    canonicalUrl: '',
    previewUrl: '',
    downloadUrl: '',
  };
}
