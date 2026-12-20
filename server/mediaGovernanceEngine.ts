import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  MediaAsset,
  MediaControlCenterSummary,
  MediaMigrationReport,
  MediaReconciliationIssue,
  MediaReconciliationReport,
  MediaUploadStatus,
  OrderPhoto,
  WorkPhoto,
  WorkshopMember,
} from '../src/types/models.ts';
import type { EnterpriseSyncMediaEngine } from './syncAndMediaEngine.ts';

const STUCK_UPLOAD_THRESHOLD_MS = 10 * 60_000;

export class MediaGovernanceEngine {
  private db: DatabaseSync;
  private syncMedia: EnterpriseSyncMediaEngine;
  private lastReconciliation: MediaReconciliationReport | null = null;
  private lastMigration: MediaMigrationReport | null = null;

  constructor(db: DatabaseSync, syncMedia: EnterpriseSyncMediaEngine) {
    this.db = db;
    this.syncMedia = syncMedia;
  }

  private getKv<T>(key: string, fallback: T): T {
    const row = this.db.prepare('SELECT value_json FROM app_kv WHERE key = ?').get(key) as
      | { value_json: string }
      | undefined;
    if (!row?.value_json) return fallback;
    try {
      return JSON.parse(row.value_json) as T;
    } catch {
      return fallback;
    }
  }

  private setKv(key: string, value: unknown): void {
    this.db
      .prepare(
        `INSERT INTO app_kv (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(key, JSON.stringify(value), Date.now());
  }

  runReconciliation(): MediaReconciliationReport {
    const now = Date.now();
    const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
    const orderPhotos = this.getKv<OrderPhoto[]>('orderPhotos', []);
    const validOrderIds = new Set(
      (this.db.prepare('SELECT id FROM orders').all() as Array<{ id: string }>).map((r) => r.id)
    );
    const validAssignmentIds = new Set(
      (this.db.prepare('SELECT id FROM work_assignments').all() as Array<{ id: string }>).map((r) => r.id)
    );
    const assetRows = this.db
      .prepare('SELECT * FROM media_assets WHERE deleted_at IS NULL')
      .all() as Array<Record<string, unknown>>;
    const blobKeys = (
      this.db.prepare('SELECT rel_key FROM media_blobs').all() as Array<{ rel_key: string }>
    ).map((r) => r.rel_key.replace(/\\/g, '/'));

    const assetById = new Map<string, Record<string, unknown>>();
    const referencedBlobKeys = new Set<string>();
    const checksumBuckets = new Map<string, string[]>();
    const issues: MediaReconciliationIssue[] = [];

    let missingFilesCount = 0;
    let missingVariantsCount = 0;
    let orphanFilesCount = 0;
    let brokenReferencesCount = 0;
    let duplicateChecksumsCount = 0;
    let stuckUploadsCount = 0;
    let wrongOrderLinksCount = 0;
    let checksumMismatchesCount = 0;
    let missingMetadataCount = 0;
    let healthyAssetsCount = 0;

    for (const row of assetRows) {
      const pid = String(row.photo_id);
      assetById.set(pid, row);
      const localOrig = (row.local_original_path as string | null)?.replace(/\\/g, '/') ?? null;
      const localMed = (row.local_medium_path as string | null)?.replace(/\\/g, '/') ?? null;
      const localThumb = (row.local_thumbnail_path as string | null)?.replace(/\\/g, '/') ?? null;
      if (localOrig) referencedBlobKeys.add(localOrig);
      if (localMed) referencedBlobKeys.add(localMed);
      if (localThumb) referencedBlobKeys.add(localThumb);

      const status = String(row.upload_status || 'WAITING_UPLOAD');
      const updatedAt = Number(row.updated_at || row.created_at || 0);
      if (
        (status === 'UPLOADING' || status === 'WAITING_UPLOAD' || status === 'SERVER_RECEIVED' || status === 'STORAGE_VERIFIED') &&
        now - updatedAt > STUCK_UPLOAD_THRESHOLD_MS
      ) {
        stuckUploadsCount += 1;
        issues.push({
          issueType: 'STUCK_UPLOAD',
          severity: 'MEDIUM',
          photoId: pid,
          orderId: (row.order_id as string | null) ?? null,
          entityKind: (row.entity_kind as 'WORK_PHOTO' | 'ORDER_PHOTO' | 'GENERAL') ?? 'GENERAL',
          detail: `Upload tertahan di status ${status} lebih dari 10 menit.`,
          detectedAt: now,
          recommendedAction: 'Verifikasi ulang atau retry upload.',
        });
      }

      const orderId = String(row.order_id || '');
      if (orderId && !validOrderIds.has(orderId)) {
        wrongOrderLinksCount += 1;
        issues.push({
          issueType: 'WRONG_ORDER_LINK',
          severity: 'LOW',
          photoId: pid,
          orderId,
          entityKind: (row.entity_kind as 'WORK_PHOTO' | 'ORDER_PHOTO' | 'GENERAL') ?? 'GENERAL',
          detail: `order_id "${orderId}" tidak ditemukan di tabel orders.`,
          detectedAt: now,
          recommendedAction: 'Periksa referensi order atau arsipkan lunak.',
        });
      }

      const vp = this.syncMedia.verifyMediaVariantPresence(pid);
      if (!vp.original && !vp.medium && !vp.thumbnail) {
        missingFilesCount += 1;
        issues.push({
          issueType: 'MISSING_FILE',
          severity: 'HIGH',
          photoId: pid,
          orderId,
          entityKind: (row.entity_kind as 'WORK_PHOTO' | 'ORDER_PHOTO' | 'GENERAL') ?? 'GENERAL',
          detail: 'Ketiga varian file gambar tidak ditemukan di storage server maupun media_blobs.',
          detectedAt: now,
          recommendedAction: 'Pulihkan dari Firebase Storage / Google Drive / unggah ulang.',
        });
      } else if (!vp.original || !vp.medium || !vp.thumbnail) {
        missingVariantsCount += 1;
        issues.push({
          issueType: 'MISSING_VARIANT',
          severity: 'MEDIUM',
          photoId: pid,
          orderId,
          entityKind: (row.entity_kind as 'WORK_PHOTO' | 'ORDER_PHOTO' | 'GENERAL') ?? 'GENERAL',
          detail: `Varian tidak lengkap (thumb:${vp.thumbnail ? 'OK' : 'HILANG'}, med:${vp.medium ? 'OK' : 'HILANG'}, orig:${vp.original ? 'OK' : 'HILANG'}).`,
          detectedAt: now,
          recommendedAction: 'Jalankan rebuild thumbnail / repair varian.',
        });
      } else if (vp.originalChecksumMatch === false) {
        checksumMismatchesCount += 1;
        issues.push({
          issueType: 'CHECKSUM_MISMATCH',
          severity: 'HIGH',
          photoId: pid,
          orderId,
          entityKind: (row.entity_kind as 'WORK_PHOTO' | 'ORDER_PHOTO' | 'GENERAL') ?? 'GENERAL',
          detail: 'Checksum SHA-256 file original tidak cocok dengan metadata.',
          detectedAt: now,
          recommendedAction: 'Periksa integritas file atau pulihkan dari backup cloud.',
        });
      } else {
        healthyAssetsCount += 1;
      }

      const checksum = String(row.checksum_sha256 || '').trim().toLowerCase();
      if (checksum) {
        const list = checksumBuckets.get(checksum) ?? [];
        list.push(pid);
        checksumBuckets.set(checksum, list);
      }
    }

    for (const [checksum, ids] of checksumBuckets.entries()) {
      if (ids.length > 1) {
        duplicateChecksumsCount += ids.length - 1;
        issues.push({
          issueType: 'DUPLICATE_CHECKSUM',
          severity: 'LOW',
          photoId: ids[0],
          detail: `${ids.length} aset berbagi SHA-256 ${checksum.slice(0, 12)}… (${ids.slice(0, 4).join(', ')}).`,
          detectedAt: now,
          recommendedAction: 'Aman — deduplikasi penyimpanan aktif.',
        });
      }
    }

    for (const key of blobKeys) {
      if (!referencedBlobKeys.has(key)) {
        orphanFilesCount += 1;
        issues.push({
          issueType: 'ORPHAN_FILE',
          severity: 'LOW',
          photoId: key,
          detail: `Blob media_blobs "${key}" tidak direferensikan oleh media_assets aktif.`,
          detectedAt: now,
          recommendedAction: 'Tinjau sebelum pembersihan manual (tidak dihapus otomatis).',
        });
      }
    }

    // Check operational references (workPhotos & orderPhotos)
    for (const wp of workPhotos) {
      if (wp.deletedAt) continue;
      const pid = (wp.photoId || wp.id || '').trim();
      const hasInline = Boolean(wp.imageDataUrl && wp.imageDataUrl.startsWith('data:image/'));
      const hasDrive = Boolean(wp.driveFileId && wp.driveFileId.trim());
      const hasCloudHttps = Boolean(wp.mediumUrl && /^https:\/\//i.test(wp.mediumUrl));
      const asset = assetById.get(pid);
      if (!asset && !hasInline && !hasDrive && !hasCloudHttps) {
        missingMetadataCount += 1;
        brokenReferencesCount += 1;
        issues.push({
          issueType: 'MISSING_METADATA',
          severity: 'HIGH',
          photoId: pid || wp.id,
          orderId: wp.orderId ?? null,
          entityKind: 'WORK_PHOTO',
          detail: `Referensi WorkPhoto "${wp.id}" tidak memiliki entri media_assets maupun sumber gambar cloud.`,
          detectedAt: now,
          recommendedAction: 'Jalankan Migrasi Media atau unggah ulang foto tahapan.',
        });
      }
      if (wp.assignmentId && !validAssignmentIds.has(wp.assignmentId)) {
        wrongOrderLinksCount += 1;
        issues.push({
          issueType: 'BROKEN_REFERENCE',
          severity: 'MEDIUM',
          photoId: pid || wp.id,
          orderId: wp.orderId ?? null,
          entityKind: 'WORK_PHOTO',
          detail: `assignmentId "${wp.assignmentId}" tidak ditemukan di work_assignments.`,
          detectedAt: now,
          recommendedAction: 'Periksa relasi tugas teknisi.',
        });
      }
    }

    for (const op of orderPhotos) {
      if (op.deletedAt) continue;
      const pid = (op.photoId || op.id || '').trim();
      const hasInline = Boolean(op.imageDataUrl && op.imageDataUrl.startsWith('data:image/'));
      const hasDrive = Boolean(op.driveFileId && op.driveFileId.trim());
      const hasCloudHttps = Boolean(op.mediumUrl && /^https:\/\//i.test(op.mediumUrl));
      const asset = assetById.get(pid);
      if (!asset && !hasInline && !hasDrive && !hasCloudHttps) {
        missingMetadataCount += 1;
        brokenReferencesCount += 1;
        issues.push({
          issueType: 'MISSING_METADATA',
          severity: 'HIGH',
          photoId: pid || op.id,
          orderId: op.orderId,
          entityKind: 'ORDER_PHOTO',
          detail: `Referensi OrderPhoto "${op.id}" (${op.docType}) tidak memiliki entri media_assets maupun file fisik.`,
          detectedAt: now,
          recommendedAction: 'Jalankan Migrasi Media atau unggah ulang foto order.',
        });
      }
      if (op.orderId && !validOrderIds.has(op.orderId)) {
        wrongOrderLinksCount += 1;
        issues.push({
          issueType: 'WRONG_ORDER_LINK',
          severity: 'MEDIUM',
          photoId: pid || op.id,
          orderId: op.orderId,
          entityKind: 'ORDER_PHOTO',
          detail: `orderId "${op.orderId}" tidak ditemukan di tabel orders.`,
          detectedAt: now,
          recommendedAction: 'Periksa relasi order atau arsipkan lunak.',
        });
      }
    }

    const report: MediaReconciliationReport = {
      checkedAt: now,
      totalReferencesChecked: workPhotos.length + orderPhotos.length,
      totalAssetsChecked: assetRows.length,
      totalBlobKeysChecked: blobKeys.length,
      healthyAssetsCount,
      missingFilesCount,
      missingVariantsCount,
      orphanFilesCount,
      brokenReferencesCount,
      duplicateChecksumsCount,
      stuckUploadsCount,
      wrongOrderLinksCount,
      checksumMismatchesCount,
      missingMetadataCount,
      issues: issues.slice(0, 200),
    };
    this.lastReconciliation = report;
    return report;
  }

  runLegacyMigration(params: { actor: WorkshopMember; dryRun?: boolean; batchSize?: number }): MediaMigrationReport {
    const dryRun = Boolean(params.dryRun);
    const batchSize = Math.max(1, Math.min(500, params.batchSize ?? 200));
    const now = Date.now();
    const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
    const orderPhotos = this.getKv<OrderPhoto[]>('orderPhotos', []);
    const existingAssets = new Set(
      (
        this.db.prepare('SELECT photo_id FROM media_assets WHERE deleted_at IS NULL').all() as Array<{
          photo_id: string;
        }>
      ).map((r) => r.photo_id)
    );

    const items: MediaMigrationReport['items'] = [];
    let migratedCount = 0;
    let alreadyMigratedCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    let missingSourceCount = 0;
    let deduplicatedCount = 0;
    let bytesMigrated = 0;
    const seenHashes = new Set<string>();

    const allRefs: Array<{ kind: 'WORK_PHOTO' | 'ORDER_PHOTO'; photoId: string; orderId: string; assignmentId: string | null; shoeId: string | null; stageType: string; imageDataUrl: string; driveFileId?: string | null; mediumUrl?: string | null }> = [];
    for (const wp of workPhotos) {
      allRefs.push({
        kind: 'WORK_PHOTO',
        photoId: (wp.photoId || wp.id).trim(),
        orderId: wp.orderId || wp.assignmentId || wp.id,
        assignmentId: wp.assignmentId || null,
        shoeId: wp.shoeId ?? null,
        stageType: wp.photoType || 'PROCESS',
        imageDataUrl: wp.imageDataUrl || '',
        driveFileId: wp.driveFileId ?? null,
        mediumUrl: wp.mediumUrl ?? null,
      });
    }
    for (const op of orderPhotos) {
      allRefs.push({
        kind: 'ORDER_PHOTO',
        photoId: (op.photoId || op.id).trim(),
        orderId: op.orderId,
        assignmentId: op.assignmentId ?? null,
        shoeId: op.shoeId ?? null,
        stageType: op.docType || 'INITIAL_CONDITION',
        imageDataUrl: op.imageDataUrl || '',
        driveFileId: op.driveFileId ?? null,
        mediumUrl: op.mediumUrl ?? null,
      });
    }

    for (const ref of allRefs.slice(0, batchSize)) {
      if (existingAssets.has(ref.photoId)) {
        const vp = this.syncMedia.verifyMediaVariantPresence(ref.photoId);
        if (vp.original || vp.medium || vp.thumbnail) {
          alreadyMigratedCount += 1;
          items.push({
            photoId: ref.photoId,
            entityKind: ref.kind,
            orderId: ref.orderId,
            status: 'MIGRATED',
            storageProvider: 'SERVER_DURABLE',
            reason: 'Sudah terdaftar & terverifikasi di media_assets.',
          });
          continue;
        }
      }

      if (ref.imageDataUrl.startsWith('data:image/')) {
        if (dryRun) {
          pendingCount += 1;
          items.push({
            photoId: ref.photoId,
            entityKind: ref.kind,
            orderId: ref.orderId,
            status: 'PENDING',
            storageProvider: 'LEGACY_INLINE',
            reason: 'Siap dimigrasikan dari inline Base64 ke storage terpusat.',
          });
          continue;
        }
        try {
          const hash = createHash('sha256').update(ref.imageDataUrl).digest('hex');
          if (seenHashes.has(hash)) deduplicatedCount += 1;
          else seenHashes.add(hash);

          const asset = this.syncMedia.restoreMediaFromDataUrl({
            photoId: ref.photoId,
            dataUrl: ref.imageDataUrl,
            actor: params.actor,
            orderId: ref.orderId,
            shoeId: ref.shoeId,
            assignmentId: ref.assignmentId,
            entityKind: ref.kind,
            stageType: ref.stageType,
            transactionId: ref.orderId,
          });
          if (asset) {
            migratedCount += 1;
            bytesMigrated += asset.fileSize;
            this.db
              .prepare("UPDATE media_assets SET migration_status = 'MIGRATED', verified_at = ?, updated_at = ? WHERE photo_id = ?")
              .run(now, now, asset.photoId);
            items.push({
              photoId: ref.photoId,
              entityKind: ref.kind,
              orderId: ref.orderId,
              status: 'MIGRATED',
              storageProvider: 'SERVER_DURABLE',
              reason: 'Berhasil dimigrasikan dari inline Base64 ke media_blobs + media_assets.',
            });
          } else {
            failedCount += 1;
            items.push({
              photoId: ref.photoId,
              entityKind: ref.kind,
              orderId: ref.orderId,
              status: 'FAILED',
              storageProvider: 'MISSING',
              reason: 'Data gambar inline tidak dapat didekode.',
            });
          }
        } catch (err) {
          failedCount += 1;
          items.push({
            photoId: ref.photoId,
            entityKind: ref.kind,
            orderId: ref.orderId,
            status: 'FAILED',
            storageProvider: 'MISSING',
            reason: err instanceof Error ? err.message : 'Gagal migrasi.',
          });
        }
        continue;
      }

      if (ref.driveFileId) {
        pendingCount += 1;
        items.push({
          photoId: ref.photoId,
          entityKind: ref.kind,
          orderId: ref.orderId,
          status: 'PENDING',
          storageProvider: 'GOOGLE_DRIVE',
          reason: 'Referensi Google Drive tersedia; perlu sinkronisasi ulang dari Drive/client.',
        });
        continue;
      }

      if (ref.mediumUrl && /^https:\/\//i.test(ref.mediumUrl)) {
        alreadyMigratedCount += 1;
        items.push({
          photoId: ref.photoId,
          entityKind: ref.kind,
          orderId: ref.orderId,
          status: 'MIGRATED',
          storageProvider: 'FIREBASE_STORAGE',
          reason: 'Sudah menggunakan URL cloud HTTPS.',
        });
        continue;
      }

      missingSourceCount += 1;
      items.push({
        photoId: ref.photoId,
        entityKind: ref.kind,
        orderId: ref.orderId,
        status: 'MISSING_SOURCE',
        storageProvider: 'MISSING',
        reason: 'File fisik lama tidak tersedia di disk/media_blobs maupun inline Base64. Perlu unggah ulang atau pemulihan dari perangkat pengunggah.',
      });
    }

    const report: MediaMigrationReport = {
      runAt: now,
      dryRun,
      totalScanned: Math.min(allRefs.length, batchSize),
      migratedCount,
      alreadyMigratedCount,
      pendingCount,
      failedCount,
      missingSourceCount,
      deduplicatedCount,
      bytesMigrated,
      items,
    };
    this.lastMigration = report;
    return report;
  }

  repairMetadata(): { repairedAssets: number; repairedWorkPhotos: number; repairedOrderPhotos: number } {
    const now = Date.now();
    const assetRows = this.db
      .prepare('SELECT * FROM media_assets WHERE deleted_at IS NULL')
      .all() as Array<Record<string, unknown>>;
    let repairedAssets = 0;

    for (const row of assetRows) {
      const pid = String(row.photo_id);
      const vp = this.syncMedia.verifyMediaVariantPresence(pid);
      if (vp.original && vp.medium && vp.thumbnail) {
        if (String(row.upload_status) !== 'COMPLETED' || !row.verified_at || !row.storage_provider) {
          this.db
            .prepare(
              `UPDATE media_assets
               SET upload_status = 'COMPLETED',
                   storage_provider = COALESCE(storage_provider, 'SERVER_DURABLE'),
                   verified_at = COALESCE(verified_at, ?),
                   last_error = NULL,
                   updated_at = ?
               WHERE photo_id = ?`
            )
            .run(now, now, pid);
          repairedAssets += 1;
        }
      } else if (!vp.original && !vp.medium && !vp.thumbnail && String(row.upload_status) === 'COMPLETED') {
        this.db
          .prepare(
            `UPDATE media_assets
             SET upload_status = 'FAILED',
                 last_error = 'File fisik tidak ditemukan saat repair metadata.',
                 updated_at = ?
             WHERE photo_id = ?`
          )
          .run(now, pid);
        repairedAssets += 1;
      }
    }

    const workPhotos = this.getKv<WorkPhoto[]>('workPhotos', []);
    let repairedWorkPhotos = 0;
    const nextWp = workPhotos.map((wp) => {
      const match = wp.imageDataUrl?.match(/\/api\/media\/([^/?#]+)/i);
      const pid = wp.photoId || (match?.[1] ? decodeURIComponent(match[1]) : wp.id);
      if (!wp.photoId || !wp.thumbnailUrl || !wp.mediumUrl || !wp.originalUrl) {
        repairedWorkPhotos += 1;
        return {
          ...wp,
          photoId: pid,
          thumbnailUrl: wp.thumbnailUrl || `/api/media/${encodeURIComponent(pid)}/thumbnail`,
          mediumUrl: wp.mediumUrl || `/api/media/${encodeURIComponent(pid)}/medium`,
          originalUrl: wp.originalUrl || `/api/media/${encodeURIComponent(pid)}/original`,
          updatedAt: now,
        };
      }
      return wp;
    });
    if (repairedWorkPhotos > 0) this.setKv('workPhotos', nextWp);

    const orderPhotos = this.getKv<OrderPhoto[]>('orderPhotos', []);
    let repairedOrderPhotos = 0;
    const nextOp = orderPhotos.map((op) => {
      const match = op.imageDataUrl?.match(/\/api\/media\/([^/?#]+)/i);
      const pid = op.photoId || (match?.[1] ? decodeURIComponent(match[1]) : op.id);
      if (!op.photoId || !op.thumbnailUrl || !op.mediumUrl || !op.originalUrl) {
        repairedOrderPhotos += 1;
        return {
          ...op,
          photoId: pid,
          thumbnailUrl: op.thumbnailUrl || `/api/media/${encodeURIComponent(pid)}/thumbnail`,
          mediumUrl: op.mediumUrl || `/api/media/${encodeURIComponent(pid)}/medium`,
          originalUrl: op.originalUrl || `/api/media/${encodeURIComponent(pid)}/original`,
          updatedAt: now,
        };
      }
      return op;
    });
    if (repairedOrderPhotos > 0) this.setKv('orderPhotos', nextOp);

    return { repairedAssets, repairedWorkPhotos, repairedOrderPhotos };
  }

  getLastMigrationReport(): MediaMigrationReport | null {
    return this.lastMigration;
  }

  buildControlCenterSummary(): MediaControlCenterSummary {
    const now = Date.now();
    const assetRows = this.db
      .prepare('SELECT * FROM media_assets WHERE deleted_at IS NULL ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>;
    const assets: MediaAsset[] = assetRows.slice(0, 120).map((r) => this.syncMedia.getMediaAsset(String(r.photo_id))).filter((a): a is MediaAsset => Boolean(a));

    const blobsSizeRow = this.db
      .prepare('SELECT COALESCE(SUM(LENGTH(data)), 0) AS bytes FROM media_blobs')
      .get() as { bytes: number };
    const activeDevicesRow = this.db
      .prepare('SELECT COUNT(*) AS c FROM sync_cursors WHERE updated_at >= ?')
      .get(now - 24 * 60 * 60_000) as { c: number };

    const recon = this.lastReconciliation ?? this.runReconciliation();

    let totalCompleted = 0;
    let totalPending = 0;
    let totalFailed = 0;
    let totalRetrying = 0;
    let origBytes = 0;
    let medBytes = 0;
    let thumbBytes = 0;
    let durationSum = 0;
    let durationCount = 0;
    let lastSuccessfulSyncAt: number | null = null;

    const providerCounts = new Map<string, number>();
    const platformCounts = new Map<string, number>();
    const statusCounts = new Map<string, number>();
    const sizeBuckets = { '< 100 KB': 0, '100–500 KB': 0, '500 KB–2 MB': 0, '> 2 MB': 0 };
    const recentFailures: MediaControlCenterSummary['recentFailures'] = [];

    for (const r of assetRows) {
      const status = String(r.upload_status || 'WAITING_UPLOAD') as MediaUploadStatus;
      statusCounts.set(status, (statusCounts.get(status) ?? 0) + 1);

      const provider = String(r.storage_provider || 'SERVER_DURABLE');
      providerCounts.set(provider, (providerCounts.get(provider) ?? 0) + 1);

      const platform = String(r.source_platform || 'WEB');
      platformCounts.set(platform, (platformCounts.get(platform) ?? 0) + 1);

      if (status === 'COMPLETED') {
        totalCompleted += 1;
        const ts = Number(r.verified_at || r.updated_at || 0);
        if (ts > (lastSuccessfulSyncAt ?? 0)) lastSuccessfulSyncAt = ts;
      } else if (status === 'FAILED') {
        totalFailed += 1;
        if (recentFailures.length < 25) {
          recentFailures.push({
            photoId: String(r.photo_id),
            orderId: String(r.order_id || ''),
            stageType: String(r.stage_type || ''),
            status,
            retryCount: Number(r.retry_count ?? 0),
            lastError: (r.last_error as string | null) ?? null,
            updatedAt: Number(r.updated_at ?? now),
            sourcePlatform: platform,
          });
        }
      } else if (status === 'RETRYING') {
        totalRetrying += 1;
      } else {
        totalPending += 1;
      }

      const fSize = Number(r.file_size ?? 0);
      origBytes += fSize;
      medBytes += Number(r.medium_size ?? 0);
      thumbBytes += Number(r.thumbnail_size ?? 0);
      if (fSize < 100 * 1024) sizeBuckets['< 100 KB'] += 1;
      else if (fSize < 500 * 1024) sizeBuckets['100–500 KB'] += 1;
      else if (fSize < 2 * 1024 * 1024) sizeBuckets['500 KB–2 MB'] += 1;
      else sizeBuckets['> 2 MB'] += 1;

      const dur = Number(r.upload_duration_ms ?? 0);
      if (dur > 0) {
        durationSum += dur;
        durationCount += 1;
      }
    }

    const dailyUploadSeries: MediaControlCenterSummary['dailyUploadSeries'] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const dayEnd = now - i * 24 * 60 * 60_000;
      const dayStart = dayEnd - 24 * 60 * 60_000;
      const d = new Date(dayEnd);
      const label = `${d.getDate()}/${d.getMonth() + 1}`;
      const rowsInDay = assetRows.filter((r) => {
        const ts = Number(r.created_at ?? 0);
        return ts >= dayStart && ts < dayEnd;
      });
      dailyUploadSeries.push({
        label,
        count: rowsInDay.length,
        failed: rowsInDay.filter((r) => String(r.upload_status) === 'FAILED').length,
        bytesKb: Math.round(rowsInDay.reduce((s, r) => s + Number(r.file_size ?? 0), 0) / 1024),
      });
    }

    const totalImages = assetRows.length;
    const uploadSuccessRatePct = totalImages > 0 ? Math.round((totalCompleted / totalImages) * 100) : 100;
    const failureRatePct = totalImages > 0 ? Math.round((totalFailed / totalImages) * 100) : 0;

    return {
      generatedAt: now,
      totalImages,
      totalCompleted,
      totalPending,
      totalFailed,
      totalRetrying,
      totalStuck: recon.stuckUploadsCount,
      totalCorrupt: recon.checksumMismatchesCount,
      totalMissingMetadata: recon.missingMetadataCount,
      totalOrphanFiles: recon.orphanFilesCount,
      totalMissingFromCloud: recon.missingFilesCount,
      totalBrokenReferences: recon.brokenReferencesCount,
      totalDuplicateChecksums: recon.duplicateChecksumsCount,
      storageUsageBytes: {
        original: origBytes,
        medium: medBytes,
        thumbnail: thumbBytes,
        total: origBytes + medBytes + thumbBytes,
        mediaBlobsTableBytes: Number(blobsSizeRow?.bytes ?? 0),
      },
      averageUploadDurationMs: durationCount > 0 ? Math.round(durationSum / durationCount) : 0,
      uploadSuccessRatePct,
      failureRatePct,
      lastSuccessfulSyncAt,
      activeDevicesCount: Number(activeDevicesRow?.c ?? 0),
      providerBreakdown: Array.from(providerCounts.entries()).map(([provider, count]) => ({ provider, count })),
      platformBreakdown: Array.from(platformCounts.entries()).map(([platform, count]) => ({ platform, count })),
      statusBreakdown: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })),
      dailyUploadSeries,
      sizeDistribution: Object.entries(sizeBuckets).map(([label, count]) => ({ label, count })),
      recentFailures,
      assets,
      lastReconciliation: recon,
      lastMigration: this.lastMigration,
    };
  }
}
