import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type {
  AppRole,
  BackupMediaPayloadEntry,
  BackupPhotoResolutionMode,
  MediaAsset,
  MediaUploadStatus,
  MediaVariant,
  SyncChangeRecord,
  SyncConflictRecord,
  SyncCursorInfo,
  SyncDashboardSummary,
  SyncEntityType,
  SyncHealthColor,
  SyncOperationType,
  WorkshopMember,
} from '../src/types/models.ts';
import { generateId } from '../src/utils/formatters.ts';

const ALLOWED_MEDIA_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_MEDIA_BYTES = 15 * 1024 * 1024;
const ALLOWED_CONFLICT_ROLES = new Set<AppRole>(['OWNER', 'ADMIN', 'QC_INSPECTOR', 'TECHNICIAN']);

export interface SaveMediaInput {
  photoId?: string;
  actor: WorkshopMember;
  transactionId: string;
  orderId: string;
  shoeId?: string | null;
  assignmentId?: string | null;
  entityKind?: 'WORK_PHOTO' | 'ORDER_PHOTO' | 'GENERAL';
  stageType: string;
  ownerId?: string;
  ownerName?: string;
  fileName?: string;
  mimeType?: string;
  imageWidth?: number;
  imageHeight?: number;
  originalDataUrl?: string;
  thumbnailDataUrl?: string;
  mediumDataUrl?: string;
  fileSize?: number;
  thumbnailSize?: number;
  mediumSize?: number;
  checksumSha256?: string;
  idempotencyKey?: string;
  originalFileId?: string | null;
  thumbnailFileId?: string | null;
  mediumFileId?: string | null;
  driveWebViewLink?: string | null;
  workshopId?: string | null;
  storageBucket?: string | null;
  thumbnailPath?: string | null;
  mediumPath?: string | null;
  originalPath?: string | null;
  thumbnailUrl?: string | null;
  mediumUrl?: string | null;
  originalUrl?: string | null;
  checksumThumbSha256?: string | null;
  checksumMediumSha256?: string | null;
  storageProvider?: MediaAsset['storageProvider'];
  sourcePlatform?: MediaAsset['sourcePlatform'];
  deviceId?: string | null;
  uploadDurationMs?: number | null;
  verifiedAt?: number | null;
  uploadStatus?: MediaUploadStatus;
}

export interface SaveMediaResult {
  asset: MediaAsset;
  deduplicated: boolean;
  dedupReason: 'IDEMPOTENCY_KEY' | 'SHA256_DUPLICATE' | null;
  reusedStorageFromPhotoId: string | null;
  serverVerified: boolean;
  variantsPresent: {
    thumbnail: boolean;
    medium: boolean;
    original: boolean;
  };
}

export interface MediaBinaryResult {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  variantUsed: MediaVariant;
  asset: MediaAsset;
}

export interface ClientDeltaMutation {
  idempotencyKey: string;
  entityType: 'ORDER' | 'SHOE' | 'ASSIGNMENT';
  recordId: string;
  expectedVersion?: number;
  patch: Record<string, unknown>;
}

export interface ClientDeltaPushResult {
  applied: Array<{
    idempotencyKey: string;
    entityType: string;
    recordId: string;
    newVersion: number;
    changeId: number;
    deduplicated: boolean;
    mergedFields?: string[];
  }>;
  conflicts: Array<{
    idempotencyKey: string;
    entityType: string;
    recordId: string;
    expectedVersion: number;
    serverVersion: number;
    conflictFields: string[];
    serverRecord: Record<string, unknown>;
    resolution: 'REJECTED_CONFLICT' | 'MERGED_SAFE_FIELDS';
    message: string;
  }>;
  latestCursor: number;
}

function sanitizePathToken(input: string, fallback: string): string {
  const clean = (input || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return clean || fallback;
}

export function buildCanonicalDrivePhotoFileName(params: {
  transactionId: string;
  photoId: string;
  stageType: string;
  timestamp?: number;
  ext?: string;
}): string {
  const tx = sanitizePathToken(params.transactionId, 'TRX').toUpperCase();
  const pid = sanitizePathToken(params.photoId, 'IMG').toUpperCase();
  const stage = sanitizePathToken(params.stageType, 'STAGE').toUpperCase();
  const d = new Date(params.timestamp ?? Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const ext = (params.ext || 'jpg').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
  return `${tx}_${pid}_${stage}_${y}${m}${day}.${ext}`;
}

export function decodeImagePayloadToBuffer(raw: string): { buffer: Buffer; mimeType: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    throw new Error('Payload gambar kosong.');
  }
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\r\n]+)$/.exec(trimmed);
  if (match) {
    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    if (!ALLOWED_MEDIA_MIMES.has(mimeType)) {
      throw new Error(`Format gambar ${mimeType} tidak diizinkan.`);
    }
    const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (buf.length === 0 || buf.length > MAX_MEDIA_BYTES) {
      throw new Error('Ukuran file gambar di luar batas aman (1 byte – 15 MB).');
    }
    return { buffer: buf, mimeType };
  }
  // Support raw base64 fallback
  if (/^[A-Za-z0-9+/=\r\n]{8,}$/.test(trimmed)) {
    const buf = Buffer.from(trimmed.replace(/\s+/g, ''), 'base64');
    if (buf.length === 0 || buf.length > MAX_MEDIA_BYTES) {
      throw new Error('Ukuran file gambar di luar batas aman (1 byte – 15 MB).');
    }
    return { buffer: buf, mimeType: 'image/jpeg' };
  }
  throw new Error('Format data gambar tidak valid (harus base64 data URL).');
}

export class EnterpriseSyncMediaEngine {
  private db: DatabaseSync;
  private dbFilePath: string;
  private mediaStoreDir: string | null;
  private inMemoryBuffers = new Map<string, Buffer>();

  constructor(db: DatabaseSync, dbFilePath: string) {
    this.db = db;
    this.dbFilePath = dbFilePath;
    if (dbFilePath === ':memory:') {
      this.mediaStoreDir = null;
    } else {
      this.mediaStoreDir = path.resolve(path.dirname(dbFilePath), 'media_store');
      for (const sub of ['THUMBNAILS', 'MEDIUM', 'ORIGINAL']) {
        fs.mkdirSync(path.join(this.mediaStoreDir, sub), { recursive: true });
      }
    }
    this.initEnterpriseSchema();
  }

  private ensureColumnExists(tableName: string, columnName: string, columnDefSql: string): void {
    const cols = this.db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === columnName)) {
      this.db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDefSql};`);
    }
  }

  initEnterpriseSchema(): void {
    // 1. Additive version/sync tracking columns on existing relational tables (non-destructive)
    for (const table of ['orders', 'shoes', 'work_assignments']) {
      this.ensureColumnExists(table, 'updated_at', 'INTEGER NOT NULL DEFAULT 0');
      this.ensureColumnExists(table, 'version', 'INTEGER NOT NULL DEFAULT 1');
      this.ensureColumnExists(table, 'updated_by', 'TEXT');
      this.ensureColumnExists(table, 'deleted_at', 'INTEGER');
      this.ensureColumnExists(table, 'sync_status', "TEXT NOT NULL DEFAULT 'SYNCED'");
    }

    // 2. Module A: Performance & Composite Indexes on Operational Tables
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_orders_status_archived_created
        ON orders(status, archived, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_orders_updated
        ON orders(updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_shoes_order_id
        ON shoes(order_id);
      CREATE INDEX IF NOT EXISTS idx_shoes_status_archived
        ON shoes(queue_status, archived, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_assignments_tech_status
        ON work_assignments(technician_id, status, archived);
      CREATE INDEX IF NOT EXISTS idx_assignments_order_id
        ON work_assignments(order_id);
      CREATE INDEX IF NOT EXISTS idx_qc_assignment
        ON qc_inspections(assignment_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_earnings_tech_period
        ON technician_earnings(technician_id, period_month);

      -- 3. Module B: Monotonic Cursor CDC Change Log
      CREATE TABLE IF NOT EXISTS sync_changes (
        change_id INTEGER PRIMARY KEY AUTOINCREMENT,
        entity_type TEXT NOT NULL,
        record_id TEXT NOT NULL,
        operation TEXT NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
        version INTEGER NOT NULL DEFAULT 1,
        updated_by TEXT,
        actor_name TEXT,
        payload_json TEXT,
        idempotency_key TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sync_changes_entity
        ON sync_changes(entity_type, record_id);
      CREATE INDEX IF NOT EXISTS idx_sync_changes_created
        ON sync_changes(created_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_changes_idem
        ON sync_changes(idempotency_key) WHERE idempotency_key IS NOT NULL;

      -- 4. Module B & G: Per-Device Sync Cursors
      CREATE TABLE IF NOT EXISTS sync_cursors (
        device_id TEXT PRIMARY KEY,
        member_id TEXT,
        member_name TEXT,
        role TEXT,
        last_cursor INTEGER NOT NULL DEFAULT 0,
        last_sync_at INTEGER,
        last_duration_ms INTEGER NOT NULL DEFAULT 0,
        bytes_transferred INTEGER NOT NULL DEFAULT 0,
        connection_status TEXT NOT NULL DEFAULT 'ONLINE',
        pending_local_changes INTEGER NOT NULL DEFAULT 0,
        pending_media_uploads INTEGER NOT NULL DEFAULT 0,
        failed_media_uploads INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sync_cursors_updated
        ON sync_cursors(updated_at DESC);

      -- 5. Module C: Google Drive Media Reference Table (Separated from Operational DB Blobs)
      CREATE TABLE IF NOT EXISTS media_assets (
        photo_id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL,
        order_id TEXT NOT NULL,
        shoe_id TEXT,
        assignment_id TEXT,
        entity_kind TEXT NOT NULL DEFAULT 'WORK_PHOTO',
        stage_type TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        owner_name TEXT NOT NULL,
        file_name TEXT NOT NULL,
        checksum_sha256 TEXT NOT NULL,
        original_file_id TEXT,
        thumbnail_file_id TEXT,
        medium_file_id TEXT,
        local_original_path TEXT,
        local_thumbnail_path TEXT,
        local_medium_path TEXT,
        mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
        file_size INTEGER NOT NULL DEFAULT 0,
        thumbnail_size INTEGER NOT NULL DEFAULT 0,
        medium_size INTEGER NOT NULL DEFAULT 0,
        image_width INTEGER NOT NULL DEFAULT 0,
        image_height INTEGER NOT NULL DEFAULT 0,
        upload_status TEXT NOT NULL DEFAULT 'WAITING_UPLOAD',
        idempotency_key TEXT UNIQUE,
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        drive_web_view_link TEXT,
        created_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_media_assets_tx
        ON media_assets(transaction_id, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_media_assets_assignment
        ON media_assets(assignment_id, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_media_assets_sha256
        ON media_assets(checksum_sha256);
      CREATE INDEX IF NOT EXISTS idx_media_assets_status
        ON media_assets(upload_status, updated_at DESC);

      -- 5b. Durable SQLite binary mirror so media survives ephemeral disk wipes/restarts
      CREATE TABLE IF NOT EXISTS media_blobs (
        rel_key TEXT PRIMARY KEY,
        data BLOB NOT NULL,
        updated_at INTEGER NOT NULL
      );

      -- 6. Module H & J: Conflict Audit & Sync Metrics Telemetry
      CREATE TABLE IF NOT EXISTS sync_conflicts (
        id TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        record_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        expected_version INTEGER NOT NULL,
        server_version INTEGER NOT NULL,
        resolution TEXT NOT NULL,
        conflict_fields_json TEXT NOT NULL,
        client_payload_json TEXT NOT NULL,
        server_payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sync_conflicts_created
        ON sync_conflicts(created_at DESC);

      CREATE TABLE IF NOT EXISTS sync_metrics_log (
        id TEXT PRIMARY KEY,
        device_id TEXT NOT NULL,
        member_id TEXT,
        sync_type TEXT NOT NULL,
        cursor_from INTEGER NOT NULL DEFAULT 0,
        cursor_to INTEGER NOT NULL DEFAULT 0,
        changes_count INTEGER NOT NULL DEFAULT 0,
        bytes_transferred INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        error_message TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sync_metrics_created
        ON sync_metrics_log(created_at DESC);
    `);

    // 7. Additive enterprise media metadata columns (non-destructive migration)
    this.ensureColumnExists('media_assets', 'workshop_id', "TEXT DEFAULT 'reshoes-banjarbaru'");
    this.ensureColumnExists('media_assets', 'thumbnail_path', 'TEXT');
    this.ensureColumnExists('media_assets', 'medium_path', 'TEXT');
    this.ensureColumnExists('media_assets', 'original_path', 'TEXT');
    this.ensureColumnExists('media_assets', 'checksum_thumb_sha256', 'TEXT');
    this.ensureColumnExists('media_assets', 'checksum_medium_sha256', 'TEXT');
    this.ensureColumnExists('media_assets', 'storage_provider', "TEXT DEFAULT 'SERVER_DURABLE'");
    this.ensureColumnExists('media_assets', 'source_platform', "TEXT DEFAULT 'WEB'");
    this.ensureColumnExists('media_assets', 'device_id', 'TEXT');
    this.ensureColumnExists('media_assets', 'migration_status', "TEXT DEFAULT 'NOT_NEEDED'");
    this.ensureColumnExists('media_assets', 'upload_duration_ms', 'INTEGER DEFAULT 0');
    this.ensureColumnExists('media_assets', 'verified_at', 'INTEGER');
    this.ensureColumnExists('media_assets', 'version', 'INTEGER NOT NULL DEFAULT 1');
    this.ensureColumnExists('media_assets', 'storage_bucket', 'TEXT');
    this.ensureColumnExists('media_assets', 'thumbnail_url', 'TEXT');
    this.ensureColumnExists('media_assets', 'medium_url', 'TEXT');
    this.ensureColumnExists('media_assets', 'original_url', 'TEXT');
  }

  private resolveSafeMediaPath(relPath: string): string | null {
    if (!this.mediaStoreDir || !relPath) return null;
    const base = path.resolve(this.mediaStoreDir);
    const resolved = path.resolve(base, relPath);
    if (!resolved.startsWith(base + path.sep)) {
      throw new Error('Path media melanggar batas direktori aman.');
    }
    return resolved;
  }

  private writeMediaBuffer(relKey: string, buf: Buffer): string {
    const normalizedKey = relKey.replace(/\\/g, '/');
    try {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO media_blobs (rel_key, data, updated_at)
           VALUES (?, ?, ?)`
        )
        .run(normalizedKey, buf, Date.now());
    } catch {
      // Best-effort SQLite mirror; continue writing disk/memory buffer
    }
    if (!this.mediaStoreDir) {
      this.inMemoryBuffers.set(normalizedKey, buf);
      return normalizedKey;
    }
    const target = this.resolveSafeMediaPath(normalizedKey);
    if (!target) {
      this.inMemoryBuffers.set(normalizedKey, buf);
      return normalizedKey;
    }
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, buf);
    } catch {
      // SQLite media_blobs already holds the durable binary copy
    }
    return normalizedKey;
  }

  private readMediaBuffer(relKey: string | null): Buffer | null {
    if (!relKey) return null;
    const normalizedKey = relKey.replace(/\\/g, '/');
    if (!this.mediaStoreDir) {
      const mem = this.inMemoryBuffers.get(normalizedKey);
      if (mem) return mem;
    } else {
      const target = this.resolveSafeMediaPath(normalizedKey);
      if (target && fs.existsSync(target)) {
        try {
          return fs.readFileSync(target);
        } catch {
          // Fall through to SQLite media_blobs
        }
      }
    }
    try {
      const row = this.db
        .prepare('SELECT data FROM media_blobs WHERE rel_key = ?')
        .get(normalizedKey) as { data?: Uint8Array | Buffer } | undefined;
      if (row?.data) {
        const buf = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
        if (buf.length > 0) {
          if (this.mediaStoreDir) {
            const target = this.resolveSafeMediaPath(normalizedKey);
            if (target) {
              try {
                fs.mkdirSync(path.dirname(target), { recursive: true });
                fs.writeFileSync(target, buf);
              } catch {
                // Best-effort disk repopulation
              }
            }
          }
          return buf;
        }
      }
    } catch {
      // Ignore if blob read fails
    }
    return null;
  }

  recordSyncChange(params: {
    entityType: SyncEntityType;
    recordId: string;
    operation: SyncOperationType;
    version: number;
    updatedBy?: string | null;
    actorName?: string | null;
    payload?: Record<string, unknown> | null;
    idempotencyKey?: string | null;
    createdAt?: number;
  }): number {
    const now = params.createdAt ?? Date.now();
    if (params.idempotencyKey) {
      const existing = this.db
        .prepare('SELECT change_id FROM sync_changes WHERE idempotency_key = ?')
        .get(params.idempotencyKey) as { change_id: number } | undefined;
      if (existing) {
        return Number(existing.change_id);
      }
    }
    const res = this.db
      .prepare(
        `INSERT INTO sync_changes (
          entity_type, record_id, operation, version, updated_by, actor_name, payload_json, idempotency_key, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.entityType,
        params.recordId,
        params.operation,
        Math.max(1, Number(params.version) || 1),
        params.updatedBy ?? null,
        params.actorName ?? null,
        params.payload ? JSON.stringify(params.payload) : null,
        params.idempotencyKey ?? null,
        now
      );
    return Number(res.lastInsertRowid);
  }

  getLatestCursor(): number {
    const row = this.db.prepare('SELECT COALESCE(MAX(change_id), 0) AS latest FROM sync_changes').get() as {
      latest: number;
    };
    return Number(row?.latest ?? 0);
  }

  getSyncChanges(params: {
    cursor?: number;
    limit?: number;
    entityTypes?: SyncEntityType[];
    deviceId?: string;
    member?: WorkshopMember | null;
  }): {
    changes: SyncChangeRecord[];
    nextCursor: number;
    hasMore: boolean;
    latestCursor: number;
    serverTimestamp: number;
  } {
    const startedAt = Date.now();
    const cursor = Math.max(0, Math.floor(Number(params.cursor ?? 0) || 0));
    const limit = Math.min(250, Math.max(1, Math.floor(Number(params.limit ?? 100) || 100)));
    const latestCursor = this.getLatestCursor();

    let sql = `
      SELECT change_id, entity_type, record_id, operation, version, updated_by, actor_name, payload_json, created_at
      FROM sync_changes
      WHERE change_id > ?
    `;
    const bindings: Array<string | number> = [cursor];
    if (params.entityTypes && params.entityTypes.length > 0) {
      const placeholders = params.entityTypes.map(() => '?').join(', ');
      sql += ` AND entity_type IN (${placeholders})`;
      bindings.push(...params.entityTypes);
    }
    sql += ' ORDER BY change_id ASC LIMIT ?';
    bindings.push(limit + 1);

    const rows = this.db.prepare(sql).all(...bindings) as Array<{
      change_id: number;
      entity_type: SyncEntityType;
      record_id: string;
      operation: SyncOperationType;
      version: number;
      updated_by: string | null;
      actor_name: string | null;
      payload_json: string | null;
      created_at: number;
    }>;

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const changes: SyncChangeRecord[] = sliced.map((r) => {
      let parsedPayload: Record<string, unknown> | null = null;
      if (r.payload_json) {
        try {
          parsedPayload = JSON.parse(r.payload_json) as Record<string, unknown>;
        } catch {
          parsedPayload = null;
        }
      }
      return {
        changeId: Number(r.change_id),
        entityType: r.entity_type,
        recordId: r.record_id,
        operation: r.operation,
        version: Number(r.version),
        updatedBy: r.updated_by,
        actorName: r.actor_name,
        payload: parsedPayload,
        createdAt: Number(r.created_at),
      };
    });

    const nextCursor = changes.length > 0 ? changes[changes.length - 1].changeId : cursor;
    if (params.deviceId) {
      const durationMs = Math.max(1, Date.now() - startedAt);
      const bytes = Buffer.byteLength(JSON.stringify(changes), 'utf8');
      this.upsertDeviceCursor({
        deviceId: params.deviceId,
        memberId: params.member?.id ?? null,
        memberName: params.member?.displayName ?? null,
        role: params.member?.role ?? null,
        lastCursor: nextCursor,
        durationMs,
        bytesTransferred: bytes,
        connectionStatus: 'ONLINE',
      });
    }

    return {
      changes,
      nextCursor,
      hasMore,
      latestCursor,
      serverTimestamp: Date.now(),
    };
  }

  upsertDeviceCursor(params: {
    deviceId: string;
    memberId?: string | null;
    memberName?: string | null;
    role?: string | null;
    lastCursor?: number;
    durationMs?: number;
    bytesTransferred?: number;
    connectionStatus?: 'ONLINE' | 'OFFLINE' | 'SYNCING' | 'ERROR';
    pendingLocalChanges?: number;
    pendingMediaUploads?: number;
    failedMediaUploads?: number;
    lastError?: string | null;
  }): SyncCursorInfo {
    const now = Date.now();
    const safeDeviceId = sanitizePathToken(params.deviceId, 'device_unknown');
    const existing = this.db.prepare('SELECT * FROM sync_cursors WHERE device_id = ?').get(safeDeviceId) as
      | Record<string, unknown>
      | undefined;

    const nextCursor =
      params.lastCursor !== undefined
        ? Math.max(Number(existing?.last_cursor ?? 0), Math.floor(params.lastCursor))
        : Number(existing?.last_cursor ?? 0);

    const record: SyncCursorInfo = {
      deviceId: safeDeviceId,
      memberId: params.memberId ?? (existing?.member_id as string | null) ?? null,
      memberName: params.memberName ?? (existing?.member_name as string | null) ?? null,
      role: params.role ?? (existing?.role as string | null) ?? null,
      lastCursor: nextCursor,
      lastSyncAt: now,
      lastDurationMs: Math.max(0, Math.round(params.durationMs ?? Number(existing?.last_duration_ms ?? 0))),
      bytesTransferred: Math.max(0, Math.round(params.bytesTransferred ?? Number(existing?.bytes_transferred ?? 0))),
      connectionStatus: params.connectionStatus ?? 'ONLINE',
      pendingLocalChanges: Math.max(
        0,
        Math.round(params.pendingLocalChanges ?? Number(existing?.pending_local_changes ?? 0))
      ),
      pendingMediaUploads: Math.max(
        0,
        Math.round(params.pendingMediaUploads ?? Number(existing?.pending_media_uploads ?? 0))
      ),
      failedMediaUploads: Math.max(
        0,
        Math.round(params.failedMediaUploads ?? Number(existing?.failed_media_uploads ?? 0))
      ),
      lastError: params.lastError === undefined ? ((existing?.last_error as string | null) ?? null) : params.lastError,
      updatedAt: now,
    };

    this.db
      .prepare(
        `INSERT INTO sync_cursors (
          device_id, member_id, member_name, role, last_cursor, last_sync_at, last_duration_ms,
          bytes_transferred, connection_status, pending_local_changes, pending_media_uploads,
          failed_media_uploads, last_error, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(device_id) DO UPDATE SET
          member_id = COALESCE(excluded.member_id, sync_cursors.member_id),
          member_name = COALESCE(excluded.member_name, sync_cursors.member_name),
          role = COALESCE(excluded.role, sync_cursors.role),
          last_cursor = MAX(sync_cursors.last_cursor, excluded.last_cursor),
          last_sync_at = excluded.last_sync_at,
          last_duration_ms = excluded.last_duration_ms,
          bytes_transferred = excluded.bytes_transferred,
          connection_status = excluded.connection_status,
          pending_local_changes = excluded.pending_local_changes,
          pending_media_uploads = excluded.pending_media_uploads,
          failed_media_uploads = excluded.failed_media_uploads,
          last_error = excluded.last_error,
          updated_at = excluded.updated_at`
      )
      .run(
        record.deviceId,
        record.memberId,
        record.memberName,
        record.role,
        record.lastCursor,
        record.lastSyncAt,
        record.lastDurationMs,
        record.bytesTransferred,
        record.connectionStatus,
        record.pendingLocalChanges,
        record.pendingMediaUploads,
        record.failedMediaUploads,
        record.lastError ?? null,
        record.updatedAt
      );

    return record;
  }

  recordSyncMetric(params: {
    deviceId: string;
    memberId?: string | null;
    syncType: 'INITIAL' | 'INCREMENTAL' | 'BACKGROUND' | 'MANUAL' | 'AUTO' | 'PUSH' | 'RETRY';
    cursorFrom: number;
    cursorTo: number;
    changesCount: number;
    bytesTransferred: number;
    durationMs: number;
    status: 'SUCCESS' | 'PARTIAL' | 'ERROR';
    errorMessage?: string | null;
  }): void {
    const id = generateId('smet');
    this.db
      .prepare(
        `INSERT INTO sync_metrics_log (
          id, device_id, member_id, sync_type, cursor_from, cursor_to, changes_count,
          bytes_transferred, duration_ms, status, error_message, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        sanitizePathToken(params.deviceId, 'device_unknown'),
        params.memberId ?? null,
        params.syncType,
        params.cursorFrom,
        params.cursorTo,
        params.changesCount,
        params.bytesTransferred,
        Math.max(1, Math.round(params.durationMs)),
        params.status,
        params.errorMessage ?? null,
        Date.now()
      );
  }

  /**
   * Module H: Optimistic Concurrency Control & Safe Field Merging.
   * Rejects unsafe concurrent overwrites on sensitive/status fields instead of blind Last-Write-Wins.
   */
  applyClientDeltaMutation(params: {
    actor: WorkshopMember;
    deviceId: string;
    mutation: ClientDeltaMutation;
  }):
    | {
        ok: true;
        newVersion: number;
        changeId: number;
        deduplicated: boolean;
        mergedFields: string[];
      }
    | {
        ok: false;
        expectedVersion: number;
        serverVersion: number;
        conflictFields: string[];
        serverRecord: Record<string, unknown>;
        resolution: 'REJECTED_CONFLICT';
        message: string;
      } {
    const { actor, mutation } = params;
    const now = Date.now();
    if (!ALLOWED_CONFLICT_ROLES.has(actor.role)) {
      throw new Error('Role pengguna tidak diizinkan melakukan push sinkronisasi.');
    }

    // Idempotency replay protection
    const existingChange = this.db
      .prepare('SELECT change_id, version FROM sync_changes WHERE idempotency_key = ?')
      .get(mutation.idempotencyKey) as { change_id: number; version: number } | undefined;
    if (existingChange) {
      return {
        ok: true,
        newVersion: Number(existingChange.version),
        changeId: Number(existingChange.change_id),
        deduplicated: true,
        mergedFields: [],
      };
    }

    const tableMap: Record<
      ClientDeltaMutation['entityType'],
      { syncEntity: SyncEntityType; selectSql: string; updateSql: string }
    > = {
      ORDER: {
        syncEntity: 'ORDER',
        selectSql: 'SELECT version, data_json FROM orders WHERE id = ?',
        updateSql:
          "UPDATE orders SET data_json = ?, updated_at = ?, version = ?, updated_by = ?, sync_status = 'SYNCED' WHERE id = ? AND version = ?",
      },
      SHOE: {
        syncEntity: 'SHOE',
        selectSql: 'SELECT version, data_json FROM shoes WHERE id = ?',
        updateSql:
          "UPDATE shoes SET data_json = ?, updated_at = ?, version = ?, updated_by = ?, sync_status = 'SYNCED' WHERE id = ? AND version = ?",
      },
      ASSIGNMENT: {
        syncEntity: 'ASSIGNMENT',
        selectSql: 'SELECT version, data_json FROM work_assignments WHERE id = ?',
        updateSql:
          "UPDATE work_assignments SET data_json = ?, updated_at = ?, version = ?, updated_by = ?, sync_status = 'SYNCED' WHERE id = ? AND version = ?",
      },
    };
    const meta = tableMap[mutation.entityType];
    const row = this.db
      .prepare(meta.selectSql)
      .get(mutation.recordId) as { version: number; data_json: string } | undefined;
    if (!row) {
      return {
        ok: false,
        expectedVersion: mutation.expectedVersion ?? 0,
        serverVersion: 0,
        conflictFields: ['id'],
        serverRecord: {},
        resolution: 'REJECTED_CONFLICT',
        message: `${mutation.entityType} (${mutation.recordId}) tidak ditemukan atau telah dihapus di server.`,
      };
    }

    const serverVersion = Number(row.version ?? 1);
    const serverRecord = JSON.parse(row.data_json) as Record<string, unknown>;
    const expectedVersion =
      typeof mutation.expectedVersion === 'number' && mutation.expectedVersion > 0
        ? Math.floor(mutation.expectedVersion)
        : serverVersion;

    // Protected fields per role & conflict sensitivity
    const allowedFieldsByEntity: Record<ClientDeltaMutation['entityType'], Set<string>> = {
      ORDER: new Set(['notes', 'customerPhone', 'deadlineMillis']),
      SHOE: new Set(['initialConditionNotes', 'brand', 'model', 'color', 'material']),
      ASSIGNMENT: new Set(['workNotes']),
    };
    const allowedFields = allowedFieldsByEntity[mutation.entityType];

    // If technician edits ORDER/SHOE financial or status fields, block via RBAC
    const patchKeys = Object.keys(mutation.patch || {}).filter((k) => allowedFields.has(k));
    const disallowedKeys = Object.keys(mutation.patch || {}).filter((k) => !allowedFields.has(k));
    if (disallowedKeys.length > 0 && actor.role === 'TECHNICIAN') {
      this.logConflict({
        entityType: meta.syncEntity,
        recordId: mutation.recordId,
        actor,
        expectedVersion,
        serverVersion,
        resolution: 'REJECTED_CONFLICT',
        conflictFields: disallowedKeys,
        clientPayload: mutation.patch,
        serverPayload: serverRecord,
      });
      return {
        ok: false,
        expectedVersion,
        serverVersion,
        conflictFields: disallowedKeys,
        serverRecord,
        resolution: 'REJECTED_CONFLICT',
        message: `Konflik otorisasi: Teknisi tidak dapat mengubah field ${disallowedKeys.join(', ')}.`,
      };
    }

    // Version mismatch check (Optimistic Concurrency Control)
    if (expectedVersion !== serverVersion) {
      const conflictingFields = Object.keys(mutation.patch || {}).filter(
        (key) => JSON.stringify(serverRecord[key]) !== JSON.stringify(mutation.patch[key])
      );
      this.logConflict({
        entityType: meta.syncEntity,
        recordId: mutation.recordId,
        actor,
        expectedVersion,
        serverVersion,
        resolution: 'REJECTED_CONFLICT',
        conflictFields: conflictingFields.length > 0 ? conflictingFields : Object.keys(mutation.patch || {}),
        clientPayload: mutation.patch,
        serverPayload: serverRecord,
      });
      return {
        ok: false,
        expectedVersion,
        serverVersion,
        conflictFields: conflictingFields.length > 0 ? conflictingFields : ['version'],
        serverRecord,
        resolution: 'REJECTED_CONFLICT',
        message: `Konflik versi terdeteksi pada ${mutation.entityType} (${mutation.recordId}): server versi v${serverVersion}, perangkat mengirim v${expectedVersion}.`,
      };
    }

    const updatedRecord: Record<string, unknown> = {
      ...serverRecord,
      updatedAt: now,
      version: serverVersion + 1,
      updatedBy: actor.id,
      syncStatus: 'SYNCED',
    };
    const mergedFields: string[] = [];
    const safeKeys = actor.role === 'OWNER' || actor.role === 'ADMIN' ? [...patchKeys, ...disallowedKeys.filter((k) => k !== 'id' && k !== 'version')] : patchKeys;
    for (const key of safeKeys) {
      if (key === 'id' || key === 'version' || key === 'createdAt') continue;
      updatedRecord[key] = mutation.patch[key];
      mergedFields.push(key);
    }

    const nextVersion = serverVersion + 1;
    this.db
      .prepare(meta.updateSql)
      .run(JSON.stringify(updatedRecord), now, nextVersion, actor.id, mutation.recordId, serverVersion);

    const changeId = this.recordSyncChange({
      entityType: meta.syncEntity,
      recordId: mutation.recordId,
      operation: 'UPDATE',
      version: nextVersion,
      updatedBy: actor.id,
      actorName: actor.displayName,
      payload: updatedRecord,
      idempotencyKey: mutation.idempotencyKey,
      createdAt: now,
    });

    return {
      ok: true,
      newVersion: nextVersion,
      changeId,
      deduplicated: false,
      mergedFields,
    };
  }

  private logConflict(params: {
    entityType: SyncEntityType;
    recordId: string;
    actor: WorkshopMember;
    expectedVersion: number;
    serverVersion: number;
    resolution: SyncConflictRecord['resolution'];
    conflictFields: string[];
    clientPayload: Record<string, unknown>;
    serverPayload: Record<string, unknown>;
  }): void {
    this.db
      .prepare(
        `INSERT INTO sync_conflicts (
          id, entity_type, record_id, actor_id, actor_name, expected_version, server_version,
          resolution, conflict_fields_json, client_payload_json, server_payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        generateId('sconf'),
        params.entityType,
        params.recordId,
        params.actor.id,
        params.actor.displayName,
        params.expectedVersion,
        params.serverVersion,
        params.resolution,
        JSON.stringify(params.conflictFields),
        JSON.stringify(params.clientPayload),
        JSON.stringify(params.serverPayload),
        Date.now()
      );
  }

  private rowToMediaAsset(r: Record<string, unknown>): MediaAsset {
    const photoId = String(r.photo_id);
    const fileSize = Number(r.file_size ?? 0);
    const thumbnailSize = Number(r.thumbnail_size ?? 0);
    const mediumSize = Number(r.medium_size ?? 0);
    const ownerId = String(r.owner_id);
    const ownerName = String(r.owner_name);
    return {
      photoId,
      workshopId: (r.workshop_id as string | null) ?? 'reshoes-banjarbaru',
      transactionId: String(r.transaction_id),
      orderId: String(r.order_id),
      shoeId: (r.shoe_id as string | null) ?? null,
      assignmentId: (r.assignment_id as string | null) ?? null,
      entityKind: (r.entity_kind as MediaAsset['entityKind']) ?? 'WORK_PHOTO',
      stageType: String(r.stage_type),
      ownerId,
      ownerName,
      uploadedById: String(r.created_by || ownerId),
      uploadedByName: ownerName,
      fileName: String(r.file_name),
      checksumSha256: String(r.checksum_sha256),
      checksumThumbSha256: (r.checksum_thumb_sha256 as string | null) ?? null,
      checksumMediumSha256: (r.checksum_medium_sha256 as string | null) ?? null,
      originalFileId: (r.original_file_id as string | null) ?? null,
      thumbnailFileId: (r.thumbnail_file_id as string | null) ?? null,
      mediumFileId: (r.medium_file_id as string | null) ?? null,
      thumbnailPath: (r.thumbnail_path as string | null) ?? null,
      mediumPath: (r.medium_path as string | null) ?? null,
      originalPath: (r.original_path as string | null) ?? null,
      mimeType: String(r.mime_type || 'image/jpeg'),
      fileSize,
      originalSizeBytes: fileSize,
      thumbnailSize,
      thumbnailSizeBytes: thumbnailSize,
      mediumSize,
      mediumSizeBytes: mediumSize,
      imageWidth: Number(r.image_width ?? 0),
      imageHeight: Number(r.image_height ?? 0),
      uploadStatus: (r.upload_status as MediaUploadStatus) ?? 'COMPLETED',
      storageProvider: (r.storage_provider as MediaAsset['storageProvider']) ?? 'SERVER_DURABLE',
      storageBucket: (r.storage_bucket as string | null) ?? null,
      sourcePlatform: (r.source_platform as MediaAsset['sourcePlatform']) ?? 'WEB',
      deviceId: (r.device_id as string | null) ?? null,
      migrationStatus: (r.migration_status as MediaAsset['migrationStatus']) ?? 'NOT_NEEDED',
      uploadDurationMs: r.upload_duration_ms ? Number(r.upload_duration_ms) : null,
      idempotencyKey: (r.idempotency_key as string | null) ?? null,
      retryCount: Number(r.retry_count ?? 0),
      lastError: (r.last_error as string | null) ?? null,
      thumbnailUrl:
        typeof r.thumbnail_url === 'string' && /^https:\/\//i.test(r.thumbnail_url)
          ? r.thumbnail_url
          : `/api/media/${encodeURIComponent(photoId)}/thumbnail`,
      mediumUrl:
        typeof r.medium_url === 'string' && /^https:\/\//i.test(r.medium_url)
          ? r.medium_url
          : `/api/media/${encodeURIComponent(photoId)}/medium`,
      originalUrl:
        typeof r.original_url === 'string' && /^https:\/\//i.test(r.original_url)
          ? r.original_url
          : `/api/media/${encodeURIComponent(photoId)}/original`,
      driveWebViewLink: (r.drive_web_view_link as string | null) ?? null,
      verifiedAt: r.verified_at ? Number(r.verified_at) : null,
      version: Math.max(1, Number(r.version ?? 1)),
      createdBy: String(r.created_by),
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
      deletedAt: r.deleted_at ? Number(r.deleted_at) : null,
    };
  }

  verifyMediaVariantPresence(photoId: string): {
    exists: boolean;
    thumbnail: boolean;
    medium: boolean;
    original: boolean;
    originalChecksumMatch: boolean | null;
  } {
    const row = this.db
      .prepare('SELECT * FROM media_assets WHERE photo_id = ? AND deleted_at IS NULL')
      .get(photoId) as Record<string, unknown> | undefined;
    if (!row) {
      return { exists: false, thumbnail: false, medium: false, original: false, originalChecksumMatch: null };
    }
    const origBuf = this.readMediaBuffer((row.local_original_path as string | null) ?? null);
    const medBuf = this.readMediaBuffer((row.local_medium_path as string | null) ?? null);
    const thumbBuf = this.readMediaBuffer((row.local_thumbnail_path as string | null) ?? null);
    const expectedHash = String(row.checksum_sha256 || '').trim().toLowerCase();
    let originalChecksumMatch: boolean | null = null;
    if (origBuf && expectedHash && expectedHash.length === 64) {
      const actualHash = createHash('sha256').update(origBuf).digest('hex').toLowerCase();
      originalChecksumMatch = actualHash === expectedHash;
    }
    return {
      exists: true,
      thumbnail: Boolean(thumbBuf && thumbBuf.length > 0),
      medium: Boolean(medBuf && medBuf.length > 0),
      original: Boolean(origBuf && origBuf.length > 0),
      originalChecksumMatch,
    };
  }

  saveMediaUpload(input: SaveMediaInput): SaveMediaResult {
    const now = Date.now();
    const idempotencyKey = input.idempotencyKey?.trim() || null;

    const hasInlineOriginal = Boolean(input.originalDataUrl && input.originalDataUrl.startsWith('data:image/'));
    const hasCloudUrls = Boolean(
      (input.originalUrl && /^https:\/\//i.test(input.originalUrl)) ||
        (input.mediumUrl && /^https:\/\//i.test(input.mediumUrl))
    );

    if (!hasInlineOriginal && !hasCloudUrls) {
      throw new Error('Wajib menyertakan originalDataUrl atau URL HTTPS Cloud Storage for Firebase.');
    }

    // Cloud-URL-only metadata commit (photo binary lives exclusively in Cloud Storage for Firebase)
    if (!hasInlineOriginal && hasCloudUrls) {
      const photoId = input.photoId?.trim() || generateId('img');
      const mimeType = input.mimeType?.trim() || 'image/webp';
      const ext = mimeType.includes('webp') ? 'webp' : mimeType.includes('png') ? 'png' : 'jpg';
      const checksumSha256 = (input.checksumSha256 || '').trim().toLowerCase() || `cloud_${photoId}`;
      const fileName =
        input.fileName?.trim() ||
        buildCanonicalDrivePhotoFileName({
          transactionId: input.transactionId,
          photoId,
          stageType: input.stageType,
          timestamp: now,
          ext,
        });
      const resolvedThumbUrl = input.thumbnailUrl?.trim() || input.mediumUrl?.trim() || input.originalUrl?.trim() || null;
      const resolvedMedUrl = input.mediumUrl?.trim() || input.originalUrl?.trim() || input.thumbnailUrl?.trim() || null;
      const resolvedOrigUrl = input.originalUrl?.trim() || input.mediumUrl?.trim() || input.thumbnailUrl?.trim() || null;
      const verifiedAt = input.verifiedAt ?? now;
      const fileSize = Math.max(0, Number(input.fileSize ?? 0) || 0);
      const thumbSize = Math.max(0, Number(input.thumbnailSize ?? 0) || 0);
      const medSize = Math.max(0, Number(input.mediumSize ?? 0) || 0);
      const resolvedProvider: MediaAsset['storageProvider'] = input.storageProvider || 'FIREBASE_STORAGE';

      const existingRow = this.db
        .prepare('SELECT * FROM media_assets WHERE photo_id = ? AND deleted_at IS NULL')
        .get(photoId) as Record<string, unknown> | undefined;

      if (existingRow) {
        this.db
          .prepare(
            `UPDATE media_assets
             SET storage_provider = ?, storage_bucket = ?,
                 thumbnail_path = ?, medium_path = ?, original_path = ?,
                 thumbnail_url = ?, medium_url = ?, original_url = ?,
                 checksum_sha256 = ?, checksum_thumb_sha256 = ?, checksum_medium_sha256 = ?,
                 mime_type = ?, image_width = ?, image_height = ?,
                 upload_status = 'COMPLETED', verified_at = ?, last_error = NULL,
                 version = version + 1, updated_at = ?
             WHERE photo_id = ?`
          )
          .run(
            resolvedProvider,
            input.storageBucket ?? null,
            input.thumbnailPath ?? null,
            input.mediumPath ?? null,
            input.originalPath ?? null,
            resolvedThumbUrl,
            resolvedMedUrl,
            resolvedOrigUrl,
            checksumSha256,
            input.checksumThumbSha256 ?? null,
            input.checksumMediumSha256 ?? null,
            mimeType,
            Math.max(0, Number(input.imageWidth ?? existingRow.image_width ?? 0) || 0),
            Math.max(0, Number(input.imageHeight ?? existingRow.image_height ?? 0) || 0),
            verifiedAt,
            now,
            photoId
          );
        const updatedRow = this.db.prepare('SELECT * FROM media_assets WHERE photo_id = ?').get(photoId) as Record<
          string,
          unknown
        >;
        return {
          asset: this.rowToMediaAsset(updatedRow),
          deduplicated: true,
          dedupReason: 'IDEMPOTENCY_KEY',
          reusedStorageFromPhotoId: photoId,
          serverVerified: true,
          variantsPresent: { thumbnail: Boolean(resolvedThumbUrl), medium: Boolean(resolvedMedUrl), original: Boolean(resolvedOrigUrl) },
        };
      }

      this.db
        .prepare(
          `INSERT INTO media_assets (
            photo_id, workshop_id, transaction_id, order_id, shoe_id, assignment_id, entity_kind, stage_type,
            owner_id, owner_name, file_name, checksum_sha256, checksum_thumb_sha256, checksum_medium_sha256,
            original_file_id, thumbnail_file_id, medium_file_id,
            local_original_path, local_thumbnail_path, local_medium_path,
            thumbnail_path, medium_path, original_path,
            storage_bucket, thumbnail_url, medium_url, original_url,
            mime_type, file_size, thumbnail_size, medium_size, image_width, image_height,
            upload_status, storage_provider, source_platform, device_id, migration_status, upload_duration_ms,
            idempotency_key, retry_count, last_error, drive_web_view_link,
            verified_at, version, created_by, created_at, updated_at, deleted_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?, 1, ?, ?, ?, NULL)`
        )
        .run(
          photoId,
          input.workshopId || 'reshoes-banjarbaru',
          input.transactionId,
          input.orderId,
          input.shoeId ?? null,
          input.assignmentId ?? null,
          input.entityKind ?? 'WORK_PHOTO',
          input.stageType,
          input.ownerId || input.actor.id,
          input.ownerName || input.actor.displayName,
          fileName,
          checksumSha256,
          input.checksumThumbSha256 ?? null,
          input.checksumMediumSha256 ?? null,
          null,
          null,
          null,
          input.thumbnailPath ?? null,
          input.mediumPath ?? null,
          input.originalPath ?? null,
          input.storageBucket ?? null,
          resolvedThumbUrl,
          resolvedMedUrl,
          resolvedOrigUrl,
          mimeType,
          fileSize,
          thumbSize,
          medSize,
          Math.max(0, Number(input.imageWidth ?? 0) || 0),
          Math.max(0, Number(input.imageHeight ?? 0) || 0),
          input.uploadStatus ?? 'COMPLETED',
          resolvedProvider,
          input.sourcePlatform || 'WEB',
          input.deviceId ?? null,
          'NOT_NEEDED',
          Math.max(0, Number(input.uploadDurationMs ?? 0) || 0),
          idempotencyKey,
          verifiedAt,
          input.actor.id,
          now,
          now
        );

      const savedCloudRow = this.db.prepare('SELECT * FROM media_assets WHERE photo_id = ?').get(photoId) as Record<
        string,
        unknown
      >;
      const cloudAsset = this.rowToMediaAsset(savedCloudRow);
      this.recordSyncChange({
        entityType: 'MEDIA_ASSET',
        recordId: photoId,
        operation: 'INSERT',
        version: 1,
        updatedBy: input.actor.id,
        actorName: input.actor.displayName,
        payload: cloudAsset as unknown as Record<string, unknown>,
        createdAt: now,
      });
      return {
        asset: cloudAsset,
        deduplicated: false,
        dedupReason: null,
        reusedStorageFromPhotoId: null,
        serverVerified: true,
        variantsPresent: { thumbnail: Boolean(resolvedThumbUrl), medium: Boolean(resolvedMedUrl), original: Boolean(resolvedOrigUrl) },
      };
    }

    const originalDecoded = decodeImagePayloadToBuffer(input.originalDataUrl!);
    const thumbDecoded = input.thumbnailDataUrl
      ? decodeImagePayloadToBuffer(input.thumbnailDataUrl)
      : originalDecoded;
    const mediumDecoded = input.mediumDataUrl
      ? decodeImagePayloadToBuffer(input.mediumDataUrl)
      : originalDecoded;

    const extFromMime = originalDecoded.mimeType.includes('webp')
      ? 'webp'
      : originalDecoded.mimeType.includes('png')
        ? 'png'
        : 'jpg';

    const ensureExistingRowFiles = (row: Record<string, unknown>): void => {
      const existingPhotoId = String(row.photo_id);
      const origPath = (row.local_original_path as string | null) ?? null;
      const thumbPath = (row.local_thumbnail_path as string | null) ?? null;
      const medPath = (row.local_medium_path as string | null) ?? null;
      const missingOrig = !origPath || !this.readMediaBuffer(origPath);
      const missingThumb = !thumbPath || !this.readMediaBuffer(thumbPath);
      const missingMed = !medPath || !this.readMediaBuffer(medPath);
      if (!missingOrig && !missingThumb && !missingMed) return;

      const repairedOrig = missingOrig
        ? this.writeMediaBuffer(origPath || path.join('ORIGINAL', `${existingPhotoId}_original.${extFromMime}`), originalDecoded.buffer)
        : origPath!;
      const repairedThumb = missingThumb
        ? this.writeMediaBuffer(thumbPath || path.join('THUMBNAILS', `${existingPhotoId}_thumb.${extFromMime}`), thumbDecoded.buffer)
        : thumbPath!;
      const repairedMed = missingMed
        ? this.writeMediaBuffer(medPath || path.join('MEDIUM', `${existingPhotoId}_medium.${extFromMime}`), mediumDecoded.buffer)
        : medPath!;

      this.db
        .prepare(
          `UPDATE media_assets
           SET local_original_path = ?, local_thumbnail_path = ?, local_medium_path = ?, updated_at = ?
           WHERE photo_id = ?`
        )
        .run(repairedOrig, repairedThumb, repairedMed, now, existingPhotoId);
      row.local_original_path = repairedOrig;
      row.local_thumbnail_path = repairedThumb;
      row.local_medium_path = repairedMed;
    };

    if (idempotencyKey) {
      const existingByIdem = this.db
        .prepare('SELECT * FROM media_assets WHERE idempotency_key = ? AND deleted_at IS NULL')
        .get(idempotencyKey) as Record<string, unknown> | undefined;
      if (existingByIdem) {
        ensureExistingRowFiles(existingByIdem);
        const vp = this.verifyMediaVariantPresence(String(existingByIdem.photo_id));
        return {
          asset: this.rowToMediaAsset(existingByIdem),
          deduplicated: true,
          dedupReason: 'IDEMPOTENCY_KEY',
          reusedStorageFromPhotoId: String(existingByIdem.photo_id),
          serverVerified: vp.thumbnail && vp.medium && vp.original,
          variantsPresent: { thumbnail: vp.thumbnail, medium: vp.medium, original: vp.original },
        };
      }
    }

    const checksumSha256 =
      input.checksumSha256?.trim().toLowerCase() ||
      createHash('sha256').update(originalDecoded.buffer).digest('hex');

    // Duplicate detection on same transaction/assignment or reuse physical storage globally
    const existingSameTx = this.db
      .prepare(
        `SELECT * FROM media_assets
         WHERE checksum_sha256 = ? AND transaction_id = ? AND stage_type = ? AND deleted_at IS NULL
         LIMIT 1`
      )
      .get(checksumSha256, input.transactionId, input.stageType) as Record<string, unknown> | undefined;
    if (existingSameTx) {
      ensureExistingRowFiles(existingSameTx);
      const vp = this.verifyMediaVariantPresence(String(existingSameTx.photo_id));
      return {
        asset: this.rowToMediaAsset(existingSameTx),
        deduplicated: true,
        dedupReason: 'SHA256_DUPLICATE',
        reusedStorageFromPhotoId: String(existingSameTx.photo_id),
        serverVerified: vp.thumbnail && vp.medium && vp.original,
        variantsPresent: { thumbnail: vp.thumbnail, medium: vp.medium, original: vp.original },
      };
    }

    const reusableAny = this.db
      .prepare(
        `SELECT * FROM media_assets
         WHERE checksum_sha256 = ? AND deleted_at IS NULL AND local_original_path IS NOT NULL
         LIMIT 1`
      )
      .get(checksumSha256) as Record<string, unknown> | undefined;

    const photoId = input.photoId?.trim() || generateId('img');
    const ext = extFromMime;
    const fileName =
      input.fileName?.trim() ||
      buildCanonicalDrivePhotoFileName({
        transactionId: input.transactionId,
        photoId,
        stageType: input.stageType,
        timestamp: now,
        ext,
      });

    let localOrigPath: string;
    let localThumbPath: string;
    let localMedPath: string;
    let reusedFrom: string | null = null;

    const reusableOrigPath = reusableAny?.local_original_path ? String(reusableAny.local_original_path) : null;
    const reusableHasDiskFile = reusableOrigPath ? this.readMediaBuffer(reusableOrigPath) !== null : false;

    if (reusableAny && reusableOrigPath && reusableHasDiskFile) {
      localOrigPath = reusableOrigPath;
      const candidateThumb = String(reusableAny.local_thumbnail_path || reusableOrigPath);
      const candidateMed = String(reusableAny.local_medium_path || reusableOrigPath);
      localThumbPath = this.readMediaBuffer(candidateThumb) ? candidateThumb : reusableOrigPath;
      localMedPath = this.readMediaBuffer(candidateMed) ? candidateMed : reusableOrigPath;
      reusedFrom = String(reusableAny.photo_id);
    } else {
      localOrigPath = this.writeMediaBuffer(path.join('ORIGINAL', `${photoId}_original.${ext}`), originalDecoded.buffer);
      localThumbPath = this.writeMediaBuffer(
        path.join('THUMBNAILS', `${photoId}_thumb.${ext}`),
        thumbDecoded.buffer
      );
      localMedPath = this.writeMediaBuffer(path.join('MEDIUM', `${photoId}_medium.${ext}`), mediumDecoded.buffer);
    }

    // Strict post-write verification across all 3 variants before marking COMPLETED
    const hasOrig = Boolean(this.readMediaBuffer(localOrigPath));
    const hasThumb = Boolean(this.readMediaBuffer(localThumbPath));
    const hasMed = Boolean(this.readMediaBuffer(localMedPath));
    const serverVerified = hasOrig && hasThumb && hasMed;

    const finalUploadStatus: MediaUploadStatus = serverVerified
      ? (input.uploadStatus ?? 'COMPLETED')
      : 'RETRYING';
    const finalOriginalFileId = input.originalFileId ?? (reusableAny?.original_file_id as string | null) ?? null;
    const finalThumbFileId = input.thumbnailFileId ?? (reusableAny?.thumbnail_file_id as string | null) ?? null;
    const finalMedFileId = input.mediumFileId ?? (reusableAny?.medium_file_id as string | null) ?? null;
    const finalWebViewLink = input.driveWebViewLink ?? (reusableAny?.drive_web_view_link as string | null) ?? null;
    const resolvedProvider = input.storageProvider || (input.originalPath ? 'FIREBASE_STORAGE' : 'SERVER_DURABLE');

    this.db
      .prepare(
        `INSERT INTO media_assets (
          photo_id, workshop_id, transaction_id, order_id, shoe_id, assignment_id, entity_kind, stage_type,
          owner_id, owner_name, file_name, checksum_sha256, checksum_thumb_sha256, checksum_medium_sha256,
          original_file_id, thumbnail_file_id, medium_file_id,
          local_original_path, local_thumbnail_path, local_medium_path,
          thumbnail_path, medium_path, original_path,
          storage_bucket, thumbnail_url, medium_url, original_url,
          mime_type, file_size, thumbnail_size, medium_size, image_width, image_height,
          upload_status, storage_provider, source_platform, device_id, migration_status, upload_duration_ms,
          idempotency_key, retry_count, last_error, drive_web_view_link,
          verified_at, version, created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
      )
      .run(
        photoId,
        input.workshopId || 'reshoes-banjarbaru',
        input.transactionId,
        input.orderId,
        input.shoeId ?? null,
        input.assignmentId ?? null,
        input.entityKind ?? 'WORK_PHOTO',
        input.stageType,
        input.ownerId || input.actor.id,
        input.ownerName || input.actor.displayName,
        fileName,
        checksumSha256,
        input.checksumThumbSha256 ?? null,
        input.checksumMediumSha256 ?? null,
        finalOriginalFileId,
        finalThumbFileId,
        finalMedFileId,
        localOrigPath,
        localThumbPath,
        localMedPath,
        input.thumbnailPath ?? null,
        input.mediumPath ?? null,
        input.originalPath ?? null,
        input.storageBucket ?? null,
        input.thumbnailUrl ?? null,
        input.mediumUrl ?? null,
        input.originalUrl ?? null,
        originalDecoded.mimeType,
        originalDecoded.buffer.length,
        thumbDecoded.buffer.length,
        mediumDecoded.buffer.length,
        Math.max(0, Number(input.imageWidth ?? 0) || 0),
        Math.max(0, Number(input.imageHeight ?? 0) || 0),
        finalUploadStatus,
        resolvedProvider,
        input.sourcePlatform || 'WEB',
        input.deviceId ?? null,
        'NOT_NEEDED',
        Math.max(0, Number(input.uploadDurationMs ?? 0) || 0),
        idempotencyKey,
        0,
        serverVerified ? null : 'Verifikasi varian penyimpanan server gagal.',
        finalWebViewLink,
        serverVerified ? now : null,
        1,
        input.actor.id,
        now,
        now
      );

    const savedRow = this.db.prepare('SELECT * FROM media_assets WHERE photo_id = ?').get(photoId) as Record<
      string,
      unknown
    >;
    const asset = this.rowToMediaAsset(savedRow);
    this.recordSyncChange({
      entityType: 'MEDIA_ASSET',
      recordId: photoId,
      operation: 'INSERT',
      version: 1,
      updatedBy: input.actor.id,
      actorName: input.actor.displayName,
      payload: asset as unknown as Record<string, unknown>,
      createdAt: now,
    });

    return {
      asset,
      deduplicated: Boolean(reusedFrom),
      dedupReason: reusedFrom ? 'SHA256_DUPLICATE' : null,
      reusedStorageFromPhotoId: reusedFrom,
      serverVerified,
      variantsPresent: {
        thumbnail: hasThumb,
        medium: hasMed,
        original: hasOrig,
      },
    };
  }

  linkGoogleDriveFiles(params: {
    photoId: string;
    actor: WorkshopMember;
    originalFileId?: string | null;
    thumbnailFileId?: string | null;
    mediumFileId?: string | null;
    driveWebViewLink?: string | null;
    uploadStatus?: MediaUploadStatus;
    lastError?: string | null;
  }): MediaAsset {
    const row = this.db
      .prepare('SELECT * FROM media_assets WHERE photo_id = ? AND deleted_at IS NULL')
      .get(params.photoId) as Record<string, unknown> | undefined;
    if (!row) {
      throw new Error('Metadata foto tidak ditemukan.');
    }
    const now = Date.now();
    const nextRetry = params.uploadStatus === 'RETRYING' || params.uploadStatus === 'FAILED' ? Number(row.retry_count ?? 0) + 1 : Number(row.retry_count ?? 0);
    this.db
      .prepare(
        `UPDATE media_assets
         SET original_file_id = COALESCE(?, original_file_id),
             thumbnail_file_id = COALESCE(?, thumbnail_file_id),
             medium_file_id = COALESCE(?, medium_file_id),
             drive_web_view_link = COALESCE(?, drive_web_view_link),
             upload_status = ?,
             retry_count = ?,
             last_error = ?,
             updated_at = ?
         WHERE photo_id = ?`
      )
      .run(
        params.originalFileId ?? null,
        params.thumbnailFileId ?? null,
        params.mediumFileId ?? null,
        params.driveWebViewLink ?? null,
        params.uploadStatus ?? 'COMPLETED',
        nextRetry,
        params.lastError ?? null,
        now,
        params.photoId
      );

    const updated = this.db.prepare('SELECT * FROM media_assets WHERE photo_id = ?').get(params.photoId) as Record<
      string,
      unknown
    >;
    const asset = this.rowToMediaAsset(updated);
    this.recordSyncChange({
      entityType: 'MEDIA_ASSET',
      recordId: params.photoId,
      operation: 'UPDATE',
      version: Math.max(2, Number(updated.retry_count ?? 0) + 2),
      updatedBy: params.actor.id,
      actorName: params.actor.displayName,
      payload: asset as unknown as Record<string, unknown>,
      createdAt: now,
    });
    return asset;
  }

  getMediaAsset(photoId: string): MediaAsset | null {
    const row = this.db
      .prepare('SELECT * FROM media_assets WHERE photo_id = ? AND deleted_at IS NULL')
      .get(photoId) as Record<string, unknown> | undefined;
    return row ? this.rowToMediaAsset(row) : null;
  }

  listMediaAssetsForTransaction(transactionIdOrOrderId: string): MediaAsset[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM media_assets
         WHERE (transaction_id = ? OR order_id = ?) AND deleted_at IS NULL
         ORDER BY created_at DESC`
      )
      .all(transactionIdOrOrderId, transactionIdOrOrderId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.rowToMediaAsset(r));
  }

  readMediaBinary(photoId: string, variant: MediaVariant): MediaBinaryResult | null {
    const row = this.db
      .prepare('SELECT * FROM media_assets WHERE photo_id = ? AND deleted_at IS NULL')
      .get(photoId) as Record<string, unknown> | undefined;
    if (!row) return null;

    const tryOrder: Array<{ v: MediaVariant; col: string }> =
      variant === 'THUMBNAIL'
        ? [
            { v: 'THUMBNAIL', col: 'local_thumbnail_path' },
            { v: 'MEDIUM', col: 'local_medium_path' },
            { v: 'ORIGINAL', col: 'local_original_path' },
          ]
        : variant === 'MEDIUM'
          ? [
              { v: 'MEDIUM', col: 'local_medium_path' },
              { v: 'ORIGINAL', col: 'local_original_path' },
              { v: 'THUMBNAIL', col: 'local_thumbnail_path' },
            ]
          : [
              { v: 'ORIGINAL', col: 'local_original_path' },
              { v: 'MEDIUM', col: 'local_medium_path' },
              { v: 'THUMBNAIL', col: 'local_thumbnail_path' },
            ];

    for (const candidate of tryOrder) {
      const rel = row[candidate.col] as string | null;
      const buf = this.readMediaBuffer(rel);
      if (buf) {
        return {
          buffer: buf,
          mimeType: String(row.mime_type || 'image/jpeg'),
          fileName: String(row.file_name),
          variantUsed: candidate.v,
          asset: this.rowToMediaAsset(row),
        };
      }
    }
    return null;
  }

  restoreMediaFromDataUrl(params: {
    photoId: string;
    dataUrl: string;
    actor: WorkshopMember;
    orderId?: string | null;
    shoeId?: string | null;
    assignmentId?: string | null;
    entityKind?: 'WORK_PHOTO' | 'ORDER_PHOTO';
    stageType?: string;
    transactionId?: string | null;
  }): MediaAsset | null {
    const cleanId = params.photoId.trim();
    if (!cleanId || !params.dataUrl.startsWith('data:image/')) return null;
    const decoded = decodeImagePayloadToBuffer(params.dataUrl);
    if (!decoded.buffer || decoded.buffer.length === 0) return null;
    const ext = decoded.mimeType.includes('webp')
      ? 'webp'
      : decoded.mimeType.includes('png')
        ? 'png'
        : 'jpg';
    const safeId = sanitizePathToken(cleanId, 'img');
    const now = Date.now();
    const existing = this.db
      .prepare('SELECT * FROM media_assets WHERE photo_id = ? AND deleted_at IS NULL')
      .get(cleanId) as Record<string, unknown> | undefined;

    const origKey = (existing?.local_original_path as string | null) || path.posix.join('ORIGINAL', `${safeId}_original.${ext}`);
    const medKey = (existing?.local_medium_path as string | null) || path.posix.join('MEDIUM', `${safeId}_medium.${ext}`);
    const thumbKey = (existing?.local_thumbnail_path as string | null) || path.posix.join('THUMBNAILS', `${safeId}_thumb.${ext}`);

    this.writeMediaBuffer(origKey, decoded.buffer);
    this.writeMediaBuffer(medKey, decoded.buffer);
    this.writeMediaBuffer(thumbKey, decoded.buffer);

    if (existing) {
      this.db
        .prepare(
          `UPDATE media_assets
           SET local_original_path = ?, local_medium_path = ?, local_thumbnail_path = ?, mime_type = ?, updated_at = ?
           WHERE photo_id = ?`
        )
        .run(origKey, medKey, thumbKey, decoded.mimeType, now, cleanId);
      const updated = this.db.prepare('SELECT * FROM media_assets WHERE photo_id = ?').get(cleanId) as Record<string, unknown>;
      return this.rowToMediaAsset(updated);
    }

    const txId = params.transactionId?.trim() || params.orderId?.trim() || cleanId;
    const orderId = params.orderId?.trim() || txId;
    const entityKind = params.entityKind ?? 'ORDER_PHOTO';
    const stageType = params.stageType?.trim() || 'BEFORE';
    const checksumSha256 = createHash('sha256').update(decoded.buffer).digest('hex');
    const fileName = buildCanonicalDrivePhotoFileName({
      transactionId: txId,
      photoId: cleanId,
      stageType,
      timestamp: now,
      ext,
    });
    this.db
      .prepare(
        `INSERT OR REPLACE INTO media_assets (
          photo_id, transaction_id, order_id, shoe_id, assignment_id, entity_kind, stage_type,
          owner_id, owner_name, file_name, checksum_sha256,
          original_file_id, thumbnail_file_id, medium_file_id,
          local_original_path, local_thumbnail_path, local_medium_path,
          mime_type, file_size, thumbnail_size, medium_size, image_width, image_height,
          upload_status, idempotency_key, retry_count, last_error, drive_web_view_link,
          created_by, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'COMPLETED', NULL, 0, NULL, NULL, ?, ?, ?, NULL)`
      )
      .run(
        cleanId,
        txId,
        orderId,
        params.shoeId ?? null,
        params.assignmentId ?? null,
        entityKind,
        stageType,
        params.actor.id,
        params.actor.displayName,
        fileName,
        checksumSha256,
        origKey,
        thumbKey,
        medKey,
        decoded.mimeType,
        decoded.buffer.length,
        decoded.buffer.length,
        decoded.buffer.length,
        params.actor.id,
        now,
        now
      );
    const saved = this.db.prepare('SELECT * FROM media_assets WHERE photo_id = ?').get(cleanId) as Record<string, unknown>;
    return this.rowToMediaAsset(saved);
  }

  softDeleteMediaAsset(photoId: string, actor: WorkshopMember): boolean {
    const now = Date.now();
    const res = this.db
      .prepare('UPDATE media_assets SET deleted_at = ?, updated_at = ? WHERE photo_id = ? AND deleted_at IS NULL')
      .run(now, now, photoId);
    if (Number(res.changes) > 0) {
      this.recordSyncChange({
        entityType: 'MEDIA_ASSET',
        recordId: photoId,
        operation: 'DELETE',
        version: 999,
        updatedBy: actor.id,
        actorName: actor.displayName,
        payload: { photoId, deletedAt: now },
        createdAt: now,
      });
      return true;
    }
    return false;
  }

  getSyncDashboardSummary(stats: {
    ordersCount: number;
    shoesCount: number;
    assignmentsCount: number;
    inlineBase64PhotosRemaining: number;
  }): SyncDashboardSummary {
    const now = Date.now();
    const dayAgo = now - 24 * 60 * 60_000;
    const latestCursor = this.getLatestCursor();
    const totalChangesLogged = (this.db.prepare('SELECT COUNT(*) AS c FROM sync_changes').get() as { c: number }).c;
    const last24hChangesCount = (
      this.db.prepare('SELECT COUNT(*) AS c FROM sync_changes WHERE created_at >= ?').get(dayAgo) as { c: number }
    ).c;

    const metricRows = this.db
      .prepare('SELECT * FROM sync_metrics_log ORDER BY created_at DESC LIMIT 120')
      .all() as Array<Record<string, unknown>>;
    const recent24hMetrics = metricRows.filter((m) => Number(m.created_at) >= dayAgo);
    const durations = recent24hMetrics.map((m) => Number(m.duration_ms ?? 0)).sort((a, b) => a - b);
    const avgSyncDurationMs =
      durations.length > 0 ? Math.round(durations.reduce((s, v) => s + v, 0) / durations.length) : 0;
    const p95SyncDurationMs =
      durations.length > 0 ? durations[Math.min(durations.length - 1, Math.floor(durations.length * 0.95))] : 0;
    const totalBytesTransferred24h = recent24hMetrics.reduce(
      (s, m) => s + Number(m.bytes_transferred ?? 0),
      0
    );

    const devicesRaw = this.db
      .prepare('SELECT * FROM sync_cursors ORDER BY updated_at DESC LIMIT 20')
      .all() as Array<Record<string, unknown>>;
    const devices: SyncCursorInfo[] = devicesRaw.map((d) => ({
      deviceId: String(d.device_id),
      memberId: (d.member_id as string | null) ?? null,
      memberName: (d.member_name as string | null) ?? null,
      role: (d.role as string | null) ?? null,
      lastCursor: Number(d.last_cursor ?? 0),
      lastSyncAt: d.last_sync_at ? Number(d.last_sync_at) : null,
      lastDurationMs: Number(d.last_duration_ms ?? 0),
      bytesTransferred: Number(d.bytes_transferred ?? 0),
      connectionStatus: (d.connection_status as SyncCursorInfo['connectionStatus']) ?? 'ONLINE',
      pendingLocalChanges: Number(d.pending_local_changes ?? 0),
      pendingMediaUploads: Number(d.pending_media_uploads ?? 0),
      failedMediaUploads: Number(d.failed_media_uploads ?? 0),
      lastError: (d.last_error as string | null) ?? null,
      updatedAt: Number(d.updated_at ?? now),
    }));

    const mediaRows = this.db
      .prepare('SELECT * FROM media_assets WHERE deleted_at IS NULL ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;
    let completedCount = 0;
    let driveSyncedCount = 0;
    let localPendingCount = 0;
    let waitingUploadCount = 0;
    let uploadingCount = 0;
    let retryingCount = 0;
    let failedCount = 0;
    let cancelledCount = 0;
    let totalOriginalBytes = 0;
    let totalThumbnailBytes = 0;
    let totalMediumBytes = 0;
    const seenHashes = new Set<string>();
    let deduplicatedCount = 0;

    for (const r of mediaRows) {
      const status = String(r.upload_status);
      if (status === 'COMPLETED') completedCount += 1;
      else if (status === 'LOCAL_PENDING') localPendingCount += 1;
      else if (status === 'WAITING_UPLOAD') waitingUploadCount += 1;
      else if (status === 'UPLOADING') uploadingCount += 1;
      else if (status === 'RETRYING') retryingCount += 1;
      else if (status === 'FAILED') failedCount += 1;
      else if (status === 'CANCELLED') cancelledCount += 1;

      if (r.original_file_id || r.medium_file_id || r.thumbnail_file_id) {
        driveSyncedCount += 1;
      }
      totalOriginalBytes += Number(r.file_size ?? 0);
      totalThumbnailBytes += Number(r.thumbnail_size ?? 0);
      totalMediumBytes += Number(r.medium_size ?? 0);
      const hash = String(r.checksum_sha256 || '');
      if (hash) {
        if (seenHashes.has(hash)) deduplicatedCount += 1;
        else seenHashes.add(hash);
      }
    }

    const bandwidthSavedPct =
      totalOriginalBytes > 0
        ? Math.max(0, Math.min(99, Math.round((1 - totalThumbnailBytes / totalOriginalBytes) * 100)))
        : 0;

    const conflictsRaw = this.db
      .prepare('SELECT * FROM sync_conflicts ORDER BY created_at DESC LIMIT 30')
      .all() as Array<Record<string, unknown>>;
    const recentConflicts: SyncConflictRecord[] = conflictsRaw.map((c) => ({
      id: String(c.id),
      entityType: c.entity_type as SyncEntityType,
      recordId: String(c.record_id),
      actorId: String(c.actor_id),
      actorName: String(c.actor_name),
      expectedVersion: Number(c.expected_version),
      serverVersion: Number(c.server_version),
      resolution: c.resolution as SyncConflictRecord['resolution'],
      conflictFields: (() => {
        try {
          return JSON.parse(String(c.conflict_fields_json || '[]')) as string[];
        } catch {
          return [];
        }
      })(),
      createdAt: Number(c.created_at),
    }));

    let dbSizeBytes = 0;
    if (this.dbFilePath !== ':memory:' && fs.existsSync(this.dbFilePath)) {
      try {
        dbSizeBytes = fs.statSync(this.dbFilePath).size;
      } catch {
        dbSizeBytes = 0;
      }
    }
    const indexCountRow = this.db
      .prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'index'")
      .get() as { c: number };
    const walRow = this.db.prepare('PRAGMA journal_mode').get() as { journal_mode?: string } | undefined;

    const totalFailedAcross =
      failedCount + devices.reduce((s, d) => s + Number(d.failedMediaUploads || 0), 0);
    const totalPendingAcross =
      localPendingCount +
      waitingUploadCount +
      retryingCount +
      devices.reduce((s, d) => s + Number(d.pendingLocalChanges || 0) + Number(d.pendingMediaUploads || 0), 0);

    let healthStatus: SyncHealthColor = 'GREEN';
    let healthLabel = 'Sinkronisasi Optimal (Hijau)';
    let healthReason = 'Seluruh perangkat tersinkronisasi melalui delta cursor dan media terpisah dari DB utama.';
    if (totalFailedAcross > 0 || recentConflicts.some((c) => now - c.createdAt < 3600_000)) {
      healthStatus = totalFailedAcross > 3 ? 'RED' : 'YELLOW';
      healthLabel =
        healthStatus === 'RED' ? 'Perlu Perhatian Segera (Merah)' : 'Peringatan Antrean / Konflik (Kuning)';
      healthReason =
        totalFailedAcross > 0
          ? `${totalFailedAcross} unggahan foto gagal & perlu retry.`
          : 'Terdapat konflik edit bersamaan yang ditahan oleh sistem versi.';
    } else if (totalPendingAcross > 0 || stats.inlineBase64PhotosRemaining > 0) {
      healthStatus = 'YELLOW';
      healthLabel = 'Menunggu Sinkronisasi (Kuning)';
      healthReason =
        totalPendingAcross > 0
          ? `${totalPendingAcross} perubahan/foto masih dalam antrean upload.`
          : `${stats.inlineBase64PhotosRemaining} foto lama masih menunggu migrasi dari DB utama.`;
    }

    // Build 6-bucket recent transfer chart series
    const buckets: Array<{ label: string; from: number; to: number }> = [];
    const bucketSpanMs = 4 * 60 * 60_000; // 4h slots across 24h
    for (let i = 5; i >= 0; i--) {
      const to = now - i * bucketSpanMs;
      const from = to - bucketSpanMs;
      const d = new Date(to);
      buckets.push({
        label: `${String(d.getHours()).padStart(2, '0')}:00`,
        from,
        to,
      });
    }
    const recentChangesForChart = this.db
      .prepare('SELECT created_at FROM sync_changes WHERE created_at >= ?')
      .all(now - 6 * bucketSpanMs) as Array<{ created_at: number }>;

    const hourlyTransferSeries = buckets.map((b) => {
      const changesInBucket = recentChangesForChart.filter(
        (c) => Number(c.created_at) > b.from && Number(c.created_at) <= b.to
      ).length;
      const metricsInBucket = recent24hMetrics.filter(
        (m) => Number(m.created_at) > b.from && Number(m.created_at) <= b.to
      );
      const bytesKb = Math.round(
        metricsInBucket.reduce((s, m) => s + Number(m.bytes_transferred ?? 0), 0) / 1024
      );
      const avgDur =
        metricsInBucket.length > 0
          ? Math.round(
              metricsInBucket.reduce((s, m) => s + Number(m.duration_ms ?? 0), 0) / metricsInBucket.length
            )
          : 0;
      return {
        label: b.label,
        changes: changesInBucket,
        bytesKb,
        avgDurationMs: avgDur,
      };
    });

    const lastSyncAt =
      devices.reduce((max, d) => Math.max(max, d.lastSyncAt ?? 0), 0) ||
      (metricRows[0] ? Number(metricRows[0].created_at) : null);

    return {
      healthStatus,
      healthLabel,
      healthReason,
      latestCursor,
      totalChangesLogged,
      last24hChangesCount,
      lastSyncAt,
      avgSyncDurationMs,
      p95SyncDurationMs,
      totalBytesTransferred24h,
      databaseStats: {
        engine: 'SQLite WAL (node:sqlite)',
        walMode: String(walRow?.journal_mode || '').toLowerCase() === 'wal',
        dbSizeBytes,
        ordersCount: stats.ordersCount,
        shoesCount: stats.shoesCount,
        assignmentsCount: stats.assignmentsCount,
        inlineBase64PhotosRemaining: stats.inlineBase64PhotosRemaining,
        indexesCount: Number(indexCountRow?.c ?? 0),
      },
      mediaStats: {
        totalAssets: mediaRows.length,
        completedCount,
        driveSyncedCount,
        localPendingCount,
        waitingUploadCount,
        uploadingCount,
        retryingCount,
        failedCount,
        cancelledCount,
        deduplicatedCount,
        totalOriginalBytes,
        totalThumbnailBytes,
        totalMediumBytes,
        bandwidthSavedPct,
      },
      googleDriveStatus: {
        folderHierarchy: 'RESHOES_STORAGE/TRANSACTIONS/YEAR/MONTH/TRANSACTION_ID/{BEFORE,PROCESS,AFTER}',
        authMode: 'Client Google Workspace OAuth Bearer + Server-Side Metadata Reference',
        driveSyncedAssets: driveSyncedCount,
        pendingDriveMirrorAssets: Math.max(0, mediaRows.length - driveSyncedCount),
      },
      devices,
      recentConflicts,
      recentSyncLogs: metricRows.slice(0, 25).map((m) => ({
        id: String(m.id),
        deviceId: String(m.device_id),
        memberId: (m.member_id as string | null) ?? null,
        syncType: String(m.sync_type),
        cursorFrom: Number(m.cursor_from ?? 0),
        cursorTo: Number(m.cursor_to ?? 0),
        changesCount: Number(m.changes_count ?? 0),
        bytesTransferred: Number(m.bytes_transferred ?? 0),
        durationMs: Number(m.duration_ms ?? 0),
        status: String(m.status),
        errorMessage: (m.error_message as string | null) ?? null,
        createdAt: Number(m.created_at),
      })),
      recentMediaAssets: mediaRows.slice(0, 24).map((r) => this.rowToMediaAsset(r)),
      hourlyTransferSeries,
    };
  }

  getMediaBackupInventory(): {
    mediaAssetsCount: number;
    mediaAssetsBytes: number;
    missingBinaryVariantsCount: number;
  } {
    const rows = this.db
      .prepare('SELECT * FROM media_assets WHERE deleted_at IS NULL')
      .all() as Array<Record<string, unknown>>;
    let mediaAssetsBytes = 0;
    let missingBinaryVariantsCount = 0;
    for (const r of rows) {
      const origBuf = this.readMediaBuffer((r.local_original_path as string | null) ?? null);
      const medBuf = this.readMediaBuffer((r.local_medium_path as string | null) ?? null);
      const thumbBuf = this.readMediaBuffer((r.local_thumbnail_path as string | null) ?? null);
      if (origBuf) mediaAssetsBytes += origBuf.length;
      else missingBinaryVariantsCount += 1;
      if (medBuf) mediaAssetsBytes += medBuf.length;
      else if (r.local_medium_path) missingBinaryVariantsCount += 1;
      if (thumbBuf) mediaAssetsBytes += thumbBuf.length;
      else if (r.local_thumbnail_path) missingBinaryVariantsCount += 1;
    }
    return {
      mediaAssetsCount: rows.length,
      mediaAssetsBytes,
      missingBinaryVariantsCount,
    };
  }

  exportMediaPayloads(mode: BackupPhotoResolutionMode = 'ALL_VARIANTS'): {
    entries: BackupMediaPayloadEntry[];
    totalBytes: number;
  } {
    const rows = this.db
      .prepare('SELECT * FROM media_assets WHERE deleted_at IS NULL ORDER BY created_at ASC')
      .all() as Array<Record<string, unknown>>;
    const entries: BackupMediaPayloadEntry[] = [];
    let totalBytes = 0;
    const toDataUrl = (buf: Buffer | null, mime: string): string | null => {
      if (!buf || buf.length === 0) return null;
      const b64 = buf.toString('base64');
      const url = `data:${mime};base64,${b64}`;
      totalBytes += url.length;
      return url;
    };

    for (const r of rows) {
      const asset = this.rowToMediaAsset(r);
      const mime = asset.mimeType || 'image/jpeg';
      const origPath = (r.local_original_path as string | null) ?? null;
      const medPath = (r.local_medium_path as string | null) ?? null;
      const thumbPath = (r.local_thumbnail_path as string | null) ?? null;

      const origBuf = mode === 'ALL_VARIANTS' || mode === 'ORIGINAL_ONLY' ? this.readMediaBuffer(origPath) : null;
      const medBuf =
        mode === 'ALL_VARIANTS' || mode === 'MEDIUM_COMPACT'
          ? this.readMediaBuffer(medPath) ?? (mode === 'MEDIUM_COMPACT' ? this.readMediaBuffer(origPath) : null)
          : null;
      const thumbBuf = mode === 'ALL_VARIANTS' ? this.readMediaBuffer(thumbPath) : null;

      entries.push({
        photoId: asset.photoId,
        asset,
        localOriginalPath: origPath,
        localMediumPath: medPath,
        localThumbnailPath: thumbPath,
        originalDataUrl: toDataUrl(origBuf, mime),
        mediumDataUrl: toDataUrl(medBuf, mime),
        thumbnailDataUrl: toDataUrl(thumbBuf, mime),
      });
    }
    return { entries, totalBytes };
  }

  restoreMediaPayloads(
    entries: BackupMediaPayloadEntry[] | undefined,
    options?: { replaceExisting?: boolean }
  ): { restoredCount: number; restoredBytes: number } {
    if (!Array.isArray(entries)) {
      return { restoredCount: 0, restoredBytes: 0 };
    }
    if (options?.replaceExisting) {
      this.db.exec('DELETE FROM media_assets;');
      this.db.exec('DELETE FROM media_blobs;');
      this.inMemoryBuffers.clear();
      if (this.mediaStoreDir && fs.existsSync(this.mediaStoreDir)) {
        for (const sub of ['THUMBNAILS', 'MEDIUM', 'ORIGINAL']) {
          const dir = path.join(this.mediaStoreDir, sub);
          if (fs.existsSync(dir)) {
            for (const f of fs.readdirSync(dir)) {
              try {
                fs.rmSync(path.join(dir, f), { recursive: true, force: true });
              } catch {
                // Ignore best-effort cleanup error
              }
            }
          }
        }
      }
    }

    let restoredCount = 0;
    let restoredBytes = 0;
    const now = Date.now();
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO media_assets (
        photo_id, transaction_id, order_id, shoe_id, assignment_id, entity_kind, stage_type,
        owner_id, owner_name, file_name, checksum_sha256,
        original_file_id, thumbnail_file_id, medium_file_id,
        local_original_path, local_thumbnail_path, local_medium_path,
        mime_type, file_size, thumbnail_size, medium_size, image_width, image_height,
        upload_status, idempotency_key, retry_count, last_error, drive_web_view_link,
        created_by, created_at, updated_at, deleted_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?
      )
    `);

    const safeRelKey = (folder: 'ORIGINAL' | 'MEDIUM' | 'THUMBNAILS', rawRel: string | null | undefined, fileName: string, photoId: string): string => {
      if (rawRel && !rawRel.includes('..') && !path.isAbsolute(rawRel)) {
        return rawRel.replace(/\\/g, '/');
      }
      const ext = path.extname(fileName) || '.jpg';
      const safeName = `${sanitizePathToken(photoId, 'img')}${ext}`;
      return path.posix.join(folder, safeName);
    };

    for (const entry of entries) {
      if (!entry || !entry.asset || !entry.photoId) continue;
      const a = entry.asset;
      const fileName = a.fileName || `${entry.photoId}.jpg`;
      let origPath = entry.localOriginalPath ?? null;
      let medPath = entry.localMediumPath ?? null;
      let thumbPath = entry.localThumbnailPath ?? null;
      let origSize = Number(a.fileSize ?? 0);
      let medSize = Number(a.mediumSize ?? 0);
      let thumbSize = Number(a.thumbnailSize ?? 0);

      let fallbackBuf: Buffer | null = null;
      let mimeType = a.mimeType || 'image/jpeg';

      if (entry.originalDataUrl) {
        try {
          const decoded = decodeImagePayloadToBuffer(entry.originalDataUrl);
          origPath = this.writeMediaBuffer(safeRelKey('ORIGINAL', origPath, fileName, entry.photoId), decoded.buffer);
          origSize = decoded.buffer.length;
          restoredBytes += decoded.buffer.length;
          fallbackBuf = decoded.buffer;
          mimeType = decoded.mimeType;
        } catch {
          // Skip corrupt binary payload without blocking remaining assets
        }
      }
      if (entry.mediumDataUrl) {
        try {
          const decoded = decodeImagePayloadToBuffer(entry.mediumDataUrl);
          medPath = this.writeMediaBuffer(safeRelKey('MEDIUM', medPath, fileName, entry.photoId), decoded.buffer);
          medSize = decoded.buffer.length;
          restoredBytes += decoded.buffer.length;
          if (!fallbackBuf) fallbackBuf = decoded.buffer;
          mimeType = decoded.mimeType;
        } catch {
          // Ignore corrupt variant
        }
      }
      if (entry.thumbnailDataUrl) {
        try {
          const decoded = decodeImagePayloadToBuffer(entry.thumbnailDataUrl);
          thumbPath = this.writeMediaBuffer(safeRelKey('THUMBNAILS', thumbPath, fileName, entry.photoId), decoded.buffer);
          thumbSize = decoded.buffer.length;
          restoredBytes += decoded.buffer.length;
          if (!fallbackBuf) fallbackBuf = decoded.buffer;
          mimeType = decoded.mimeType;
        } catch {
          // Ignore corrupt variant
        }
      }

      if (!origPath && fallbackBuf) {
        origPath = this.writeMediaBuffer(safeRelKey('ORIGINAL', origPath, fileName, entry.photoId), fallbackBuf);
        origSize = fallbackBuf.length;
      }
      if (!medPath && fallbackBuf) {
        medPath = this.writeMediaBuffer(safeRelKey('MEDIUM', medPath, fileName, entry.photoId), fallbackBuf);
        medSize = fallbackBuf.length;
      }
      if (!thumbPath && fallbackBuf) {
        thumbPath = this.writeMediaBuffer(safeRelKey('THUMBNAILS', thumbPath, fileName, entry.photoId), fallbackBuf);
        thumbSize = fallbackBuf.length;
      }

      stmt.run(
        entry.photoId,
        a.transactionId || a.orderId || 'TRX',
        a.orderId || a.transactionId || 'order',
        a.shoeId ?? null,
        a.assignmentId ?? null,
        a.entityKind || 'WORK_PHOTO',
        a.stageType || 'BEFORE',
        a.ownerId || a.createdBy || 'system',
        a.ownerName || 'Workshop',
        fileName,
        a.checksumSha256 || createHash('sha256').update(entry.photoId).digest('hex'),
        a.originalFileId ?? null,
        a.thumbnailFileId ?? null,
        a.mediumFileId ?? null,
        origPath,
        thumbPath,
        medPath,
        mimeType,
        origSize,
        thumbSize,
        medSize,
        Number(a.imageWidth ?? 0),
        Number(a.imageHeight ?? 0),
        a.uploadStatus || 'COMPLETED',
        a.idempotencyKey ?? null,
        Number(a.retryCount ?? 0),
        a.lastError ?? null,
        a.driveWebViewLink ?? null,
        a.createdBy || a.ownerId || 'system',
        Number(a.createdAt ?? now),
        Number(a.updatedAt ?? now),
        a.deletedAt ?? null
      );
      restoredCount += 1;
    }

    return { restoredCount, restoredBytes };
  }

  snapshotMediaStoreToDirectory(targetDir: string): { filesCopied: number; bytesCopied: number } {
    if (!this.mediaStoreDir || !fs.existsSync(this.mediaStoreDir)) {
      return { filesCopied: 0, bytesCopied: 0 };
    }
    fs.mkdirSync(targetDir, { recursive: true });
    let filesCopied = 0;
    let bytesCopied = 0;

    const copyRecursive = (src: string, dest: string) => {
      fs.mkdirSync(dest, { recursive: true });
      for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);
        if (entry.isDirectory()) {
          copyRecursive(srcPath, destPath);
        } else if (entry.isFile()) {
          fs.copyFileSync(srcPath, destPath);
          filesCopied += 1;
          try {
            bytesCopied += fs.statSync(destPath).size;
          } catch {
            // Ignore stat error
          }
        }
      }
    };

    copyRecursive(this.mediaStoreDir, targetDir);
    return { filesCopied, bytesCopied };
  }
}
