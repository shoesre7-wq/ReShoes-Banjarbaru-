import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { lookupVerifiedStaffInFirestore, verifyFirebaseGoogleIdToken } from './server/firebaseAuthVerify.ts';
import {
  HrisKasError,
  type PartialStateSnapshot,
  ProductionQueueEngine,
  QueueEngineError,
  type ServerStateSnapshot,
} from './server/queueEngine.ts';
import { scrubHrisAndKasForMemberRole, type HrisKasSnapshotSlice } from './server/hrisAndKasDapurEngine.ts';
import { createUwsaeRouter } from './server/uwsaeRouter.ts';
import {
  buildInboundStatusReply,
  createPartnerPortalToken,
  extractWebhookInboundMessages,
  extractWebhookStatusEvents,
  getWhatsAppAgentEnvStatus,
  parseOrderNumberFromInboundText,
  readWhatsAppEnv,
  sendWhatsAppCloudMessage,
  verifyMetaWebhookSignature,
  verifyMetaWebhookToken,
  verifyPartnerPortalToken,
} from './server/whatsappBusinessAgent.ts';
import {
  fetchLatestPopulatedSupabaseBackup,
  fetchSupabaseBackupById,
  getSupabaseBackupStatus,
  isSupabaseBackupConfigured,
  pushSupabaseBackup,
  SUPABASE_BACKUP_MIGRATION_SQL,
} from './server/supabaseBackup.ts';
import {
  getSsotLiveStorageStatus,
  hasMirrorDurableStaffOrData,
  hasPendingSsotChanges,
  pullSsotFromRemoteEndpoint,
  pushSsotToRemoteEndpoint,
  readLocalSsotMirror,
  writeLocalSsotMirror,
} from './server/ssotLiveStorage.ts';
import { WORKSHOP_CLOUD_CONSTANTS } from './src/data/masterData.ts';
import {
  assessShoeConditionWithAi,
  generateExecutiveFinancialNarrativeWithAi,
  generateSystemArchitectureAiBrief,
  runOwnerBusinessCopilot,
} from './server/aiServices.ts';
import { collectInternalMarketingData } from './server/marketing/internalDataConnector.ts';
import { defaultWebResearchProvider } from './server/marketing/webResearchConnector.ts';
import { runMarketingResearchAnalysis } from './server/marketing/marketingAnalysisEngine.ts';
import {
  generateCustomAiVisualBlueprint,
  runEconomicAndFrameworkResearch,
} from './server/marketing/economicAndFrameworkEngine.ts';
import {
  compareSnapshotFreshness,
  computeSnapshotFreshness,
  generateId,
  isCandidateSnapshotFresher,
  type SnapshotFreshnessMetrics,
} from './src/utils/formatters.ts';
import { computeFullAnalytics } from './src/domain/financialEngine.ts';
import {
  computeBreakEvenAnalysis,
  computeBudgetVariances,
  computeCashFlowSummary,
  computeFinancialForecast,
} from './src/domain/biFinancialServices.ts';
import {
  computeCapacityPlanning,
  computeDeliveryPerformance,
  computeMaterialEfficiency,
  computeSopCompliance,
  computeTechnicianPerformanceScores,
} from './src/domain/biOperationalServices.ts';
import {
  computeCustomerLifetimeValues,
  computeDemandForecast,
  computeFeedbackSummary,
  computeLoyaltySummary,
  computeReferralSummary,
} from './src/domain/biCustomerAiServices.ts';
import type {
  FinancialPeriodFilter,
  MarketingJobType,
  MarketingResearchSource,
  OrderPhotoDocType,
  OrderStatus,
  OrderUpdateInput,
  PairInventoryUsageStatus,
  PayrollStatus,
  PhotoType,
  ReworkDefectCategory,
  ServiceTemplate,
  ShoeQueueStatus,
  ShoeStageEditItem,
  WhatsAppTemplateKey,
  WorkshopInvite,
  WorkshopMember,
} from './src/types/models.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

for (const envFileName of ['.env.local', '.env']) {
  const envPath = path.join(__dirname, envFileName);
  if (!fs.existsSync(envPath)) continue;
  try {
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
      if ((process.env[key] ?? '').trim()) continue;
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
        (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
      ) {
        val = val.slice(1, -1);
      }
      if (val) process.env[key] = val;
    }
  } catch (err) {
    console.warn(
      `[env] Gagal membaca ${envFileName}:`,
      err instanceof Error ? err.message : String(err)
    );
  }
}

const PORT =
  process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
    ? Number(process.env.DEFAULT_APP_PORT) || 3000
    : Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() ||
  createHmac('sha256', 'reshoes-banjarbaru-ssot-session-secret-v2')
    .update(WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID)
    .digest('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const SESSION_PRE_EXPIRY_REFRESH_WINDOW_MS = 1000 * 60 * 60 * 12;
const CONTAINER_BOOT_AT = Date.now();
const CONTAINER_LIFETIME_MS = Math.max(
  120_000,
  Number(process.env.RESHOES_CONTAINER_LIFETIME_MS) || 24 * 60 * 60_000
);
const CONTAINER_PRE_EXPIRY_WARNING_MS = Math.max(
  60_000,
  Number(process.env.RESHOES_CONTAINER_PRE_EXPIRY_WARNING_MS) || 30 * 60_000
);
const KEEPALIVE_PING_INTERVAL_MS = 4 * 60_000;
const revokedTokenIds = new Set<string>();

interface SessionPayload {
  memberId: string;
  role: string;
  isOwnerSession?: boolean;
  ownerMemberId?: string | null;
  jti: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authSession?: SessionPayload;
  rawBody?: Buffer;
}

function createSessionToken(
  member: { id: string; role: string },
  options?: { isOwnerSession?: boolean; ownerMemberId?: string | null }
): string {
  const isOwnerSession = Boolean(options?.isOwnerSession ?? member.role === 'OWNER');
  const ownerMemberId = isOwnerSession
    ? (options?.ownerMemberId ?? (member.role === 'OWNER' ? member.id : null))
    : null;
  const payload: SessionPayload = {
    memberId: member.id,
    role: member.role,
    isOwnerSession,
    ownerMemberId,
    jti: randomBytes(12).toString('hex'),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifySessionToken(token?: string | null): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;
  const expectedSigB64 = createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  const actualBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSigB64, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.memberId || !parsed.exp || parsed.exp <= Date.now()) return null;
    if (parsed.jti && revokedTokenIds.has(parsed.jti)) return null;
    const { member: activeMember, hasActiveOwner } = queueEngine.getActiveMemberForSession(parsed.memberId);
    if (!activeMember) return null;
    let isOwnerSession = activeMember.role === 'OWNER';
    let ownerMemberId: string | null = isOwnerSession ? activeMember.id : null;
    if (!isOwnerSession && parsed.isOwnerSession && parsed.ownerMemberId && hasActiveOwner(parsed.ownerMemberId)) {
      isOwnerSession = true;
      ownerMemberId = parsed.ownerMemberId;
    }
    return {
      ...parsed,
      role: activeMember.role,
      isOwnerSession,
      ownerMemberId,
    };
  } catch {
    return null;
  }
}

function extractBearerToken(headerValue?: string | null): string | null {
  if (!headerValue || typeof headerValue !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match ? match[1].trim() : null;
}

const app = express();
app.use(compression({ threshold: 1024 }));
app.use('/api/backup/restore', express.json({ limit: '500mb' }));
app.use('/api/backup/restore-append', express.json({ limit: '500mb' }));
app.use('/api/backup/hydrate-production', express.json({ limit: '500mb' }));
app.use(
  '/api/webhooks/whatsapp',
  express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      (req as AuthenticatedRequest).rawBody = Buffer.from(buf);
    },
  }),
);
app.use(express.json({ limit: '25mb' }));
function isAllowedProductionOrigin(origin: string, reqHost?: string): boolean {
  const normalized = origin.trim().replace(/\/+$/, '');
  if (!normalized) return false;

  const extraAllowed = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (extraAllowed.includes(normalized)) return true;

  try {
    const parsed = new URL(normalized);
    if (reqHost && parsed.host === reqHost) return true;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') return true;
    if ((parsed.protocol === 'capacitor:' || parsed.protocol === 'ionic:') && host === 'localhost') {
      return true;
    }
    if (
      host === 'appassets.androidplatform.net' ||
      host === 'reshoesbanjarbaru.ai.studio' ||
      host.endsWith('.ai.studio') ||
      host.endsWith('.run.app') ||
      host.endsWith('.aistudio.google.com') ||
      host.endsWith('.googleusercontent.com') ||
      host.endsWith('.web.app') ||
      host.endsWith('.firebaseapp.com')
    ) {
      return parsed.protocol === 'https:';
    }
    return false;
  } catch {
    return false;
  }
}

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', 'frame-ancestors *');
  const origin = req.headers.origin;
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd && origin) {
    if (isAllowedProductionOrigin(origin, req.headers.host)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    } else if (req.method === 'OPTIONS') {
      res.status(403).json({ error: 'Origin tidak diizinkan oleh kebijakan CORS produksi.', code: 'CORS_FORBIDDEN' });
      return;
    }
  } else {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
    if (origin) res.setHeader('Vary', 'Origin');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, x-actor-id, Authorization, X-Reshoes-Native-Apk, x-reshoes-keepalive, Cache-Control, Pragma, Accept, X-Requested-With, Idempotency-Key, If-None-Match'
  );
  res.setHeader('Access-Control-Expose-Headers', 'ETag, X-Media-Variant');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Max-Age', '86400');
  const fwdProtoRaw = String(req.headers['x-forwarded-proto'] || req.protocol || '').split(',')[0]?.trim().toLowerCase();
  const fwdHostRaw = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0]?.trim();
  if (fwdProtoRaw === 'https' && fwdHostRaw && !fwdHostRaw.includes('localhost') && !fwdHostRaw.startsWith('127.')) {
    const candidateOrigin = `https://${fwdHostRaw}`;
    if (isAllowedProductionOrigin(candidateOrigin, fwdHostRaw)) {
      lastKnownPublicOrigin = candidateOrigin;
    }
  }
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

const authRateWindowMs = 5 * 60_000;
const authMaxAttempts = 40;
const authRateMap = new Map<string, number[]>();
function authRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (authRateMap.get(key) ?? []).filter((ts) => now - ts < authRateWindowMs);
  if (recent.length >= authMaxAttempts) {
    res.status(429).json({
      error: 'Terlalu banyak percobaan login. Silakan tunggu beberapa menit sebelum mencoba lagi.',
      code: 'RATE_LIMITED',
    });
    return;
  }
  recent.push(now);
  authRateMap.set(key, recent);
  next();
}
app.use('/api/auth/login', authRateLimiter);
app.use('/api/auth/login-google', authRateLimiter);
app.use('/api/auth/login-email', authRateLimiter);
app.use('/api/auth/setup-owner-pin', authRateLimiter);

const sensitiveRateWindowMs = 60_000;
const sensitiveMaxRequests = 180;
const sensitiveRateMap = new Map<string, number[]>();
function sensitiveEndpointRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (sensitiveRateMap.get(key) ?? []).filter((ts) => now - ts < sensitiveRateWindowMs);
  if (recent.length >= sensitiveMaxRequests) {
    res.status(429).json({
      error: 'Terlalu banyak permintaan ke endpoint sensitif dalam 1 menit. Tunggu sebentar.',
      code: 'SENSITIVE_RATE_LIMITED',
    });
    return;
  }
  recent.push(now);
  sensitiveRateMap.set(key, recent);
  next();
}
app.use('/api/owner', sensitiveEndpointRateLimiter);
app.use('/api/backup', sensitiveEndpointRateLimiter);
app.use('/api/hris/settings', sensitiveEndpointRateLimiter);
app.use('/api/hris/lock-month', sensitiveEndpointRateLimiter);
app.use('/api/kas-dapur/settings', sensitiveEndpointRateLimiter);
app.use('/api/kas-dapur/reconcile', sensitiveEndpointRateLimiter);

const syncMediaRateWindowMs = 60_000;
const syncMediaMaxRequests = 360;
const syncMediaRateMap = new Map<string, number[]>();
function syncMediaRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (syncMediaRateMap.get(key) ?? []).filter((ts) => now - ts < syncMediaRateWindowMs);
  if (recent.length >= syncMediaMaxRequests) {
    res.status(429).json({
      error: 'Terlalu banyak permintaan sinkronisasi/media dalam 1 menit.',
      code: 'SYNC_RATE_LIMITED',
    });
    return;
  }
  recent.push(now);
  syncMediaRateMap.set(key, recent);
  next();
}
app.use('/api/sync', syncMediaRateLimiter);
app.use('/api/media', syncMediaRateLimiter);

const queueEngine = new ProductionQueueEngine();
const httpServer = http.createServer(app);
httpServer.keepAliveTimeout = 65_000;
httpServer.headersTimeout = 66_000;
httpServer.requestTimeout = 120_000;
const wss = new WebSocketServer({
  noServer: true,
  perMessageDeflate: {
    threshold: 2048,
  },
});
const wsClients = new Set<WebSocket>();
const wsSessionMap = new WeakMap<WebSocket, SessionPayload>();

function scopeSnapshotForSession<T extends PartialStateSnapshot | ServerStateSnapshot>(
  snapshot: T,
  session?: SessionPayload | null,
): T {
  if (!session) return snapshot;
  const isPriv = session.role === 'OWNER' || session.role === 'ADMIN' || session.isOwnerSession;
  if (isPriv) return snapshot;
  if (!('attendanceRecords' in snapshot) && !('kasDapurTransactions' in snapshot)) {
    return snapshot;
  }
  const s = snapshot as unknown as HrisKasSnapshotSlice;
  if (!s.kasDapurSettings) return snapshot;
  const scrubbed = scrubHrisAndKasForMemberRole(
    s,
    session.role as WorkshopMember['role'],
    session.memberId,
  );
  return {
    ...snapshot,
    ...scrubbed,
  };
}

let supabaseSyncTimer: ReturnType<typeof setTimeout> | null = null;
let localMirrorFlushTimer: ReturnType<typeof setTimeout> | null = null;
let lastSupabaseAutoSyncAt = 0;
let lastServerMutationAt = Date.now();
let lastCheckpointedStateVersion = queueEngine.getStateVersion();
let lastSupabaseSyncedVersion = queueEngine.getStateVersion();
let lastIdleSafetyBackupVersion = queueEngine.getStateVersion();
let lastIdleSafetyBackupAt = Date.now();
let persistenceFlushInFlight: Promise<{ checkpointed: boolean; supabaseSynced: boolean }> | null = null;
let isShuttingDown = false;
let lastEmergencySaveAt = 0;
let lastEmergencySaveReason: string | null = null;
let lastEmergencySaveVersion = 0;
let lastPreExpiryBroadcastAt = 0;
let preAuthRecoveryInFlight: Promise<{ restored: boolean; source: string | null; ordersCount: number }> | null = null;
let lastPreAuthRecoveryCheckAt = 0;
let lastKeepAlivePingAt: number | null = null;
let lastKeepAliveStatus = 'standby';
let lastKnownPublicOrigin: string | null = null;

function getContainerLifecycleStatus() {
  const now = Date.now();
  const uptimeMs = Math.max(0, now - CONTAINER_BOOT_AT);
  const remainingMs = Math.max(0, CONTAINER_LIFETIME_MS - uptimeMs);
  const expiringSoon = remainingMs <= CONTAINER_PRE_EXPIRY_WARNING_MS;
  return {
    bootAt: CONTAINER_BOOT_AT,
    uptimeMs,
    lifetimeMs: CONTAINER_LIFETIME_MS,
    targetHours: Math.round((CONTAINER_LIFETIME_MS / 3600_000) * 10) / 10,
    remainingMs,
    expiringSoon,
    lastSavedAt: lastEmergencySaveAt || null,
    lastSavedReason: lastEmergencySaveReason,
    lastKeepAlivePingAt,
    lastKeepAliveStatus,
    keepAliveEndpoint: '/api/keepalive',
    stateVersion: queueEngine.getStateVersion(),
    cloudRevision: queueEngine.getCloudRevision(),
  };
}

function broadcastUrgentContainerSave(reason: string): void {
  lastPreExpiryBroadcastAt = Date.now();
  const payload = JSON.stringify({
    type: 'container:pre_expiry_save',
    reason,
    timestamp: lastPreExpiryBroadcastAt,
    stateVersion: queueEngine.getStateVersion(),
    lifecycle: getContainerLifecycleStatus(),
  });
  for (const client of wsClients) {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(payload);
      } catch {
        // Ignore individual send error
      }
    }
  }
}

async function flushBackendPersistence(
  reason: string,
  options?: { pushSupabase?: boolean; localSafetySnapshot?: boolean; force?: boolean }
): Promise<{ checkpointed: boolean; supabaseSynced: boolean; stateVersion: number }> {
  if (persistenceFlushInFlight) {
    const pending = await persistenceFlushInFlight;
    if (!options?.force || queueEngine.getStateVersion() <= lastEmergencySaveVersion) {
      return { ...pending, stateVersion: queueEngine.getStateVersion() };
    }
  }

  const isUrgentPreExpiryOrShutdown =
    Boolean(options?.force) ||
    reason === 'shutdown' ||
    reason === 'container_pre_expiry' ||
    reason === 'token_pre_expiry' ||
    reason === 'token_pre_expiry_save' ||
    reason === 'emergency_save';

  const task = (async () => {
    let checkpointed = false;
    let supabaseSynced = false;
    const currentVersion = queueEngine.getStateVersion();

    const hasDurable = queueEngine.hasDurableWorkshopData();
    const isExplicitClear = reason === 'demo:cleared' || reason === 'operational:cleared';

    if (
      (hasDurable || isExplicitClear) &&
      (isUrgentPreExpiryOrShutdown ||
        currentVersion > lastCheckpointedStateVersion ||
        hasPendingSsotChanges(currentVersion) ||
        reason === 'client_flush' ||
        reason === 'live_1min_autobackup' ||
        isExplicitClear)
    ) {
      const cp = queueEngine.checkpointDatabase();
      if (cp.ok) {
        lastCheckpointedStateVersion = currentVersion;
        checkpointed = true;
      }
      try {
        const snap = queueEngine.getFullSnapshot();
        writeLocalSsotMirror(snap, reason);
        await pushSsotToRemoteEndpoint(snap, reason);
        lastEmergencySaveAt = Date.now();
        lastEmergencySaveReason = reason;
        lastEmergencySaveVersion = currentVersion;
      } catch {
        // Non-blocking SSOT mirror & remote edge sync
      }
    }

    if (
      (options?.localSafetySnapshot || isUrgentPreExpiryOrShutdown) &&
      (currentVersion > lastIdleSafetyBackupVersion || isUrgentPreExpiryOrShutdown) &&
      hasDurable
    ) {
      try {
        const created = queueEngine.createSafetyBackup(
          isUrgentPreExpiryOrShutdown ? 'pre_expiry_auto' : 'auto_idle'
        );
        if (created) {
          lastIdleSafetyBackupVersion = currentVersion;
          lastIdleSafetyBackupAt = Date.now();
        }
      } catch {
        // Non-blocking safety snapshot
      }
    }

    const shouldPushSupabase =
      Boolean(options?.pushSupabase) &&
      isSupabaseBackupConfigured() &&
      queueEngine.isAutoBackupSupabaseEnabled() &&
      queueEngine.hasDurableWorkshopData() &&
      (currentVersion > lastSupabaseSyncedVersion ||
        supabaseSyncTimer !== null ||
        (isUrgentPreExpiryOrShutdown &&
          (currentVersion > lastSupabaseSyncedVersion || lastSupabaseAutoSyncAt === 0)));

    if (shouldPushSupabase) {
      if (supabaseSyncTimer) {
        clearTimeout(supabaseSyncTimer);
        supabaseSyncTimer = null;
      }
      try {
        const bs = queueEngine.getResolvedBackupSettings();
        const includePhotos = bs.includeAllPhotos && bs.includePhotosInSupabase;
        let payload = queueEngine.exportSystemBackupPayload({
          includePhotos,
          photoResolutionMode: bs.photoResolutionMode,
        });
        if (includePhotos && Buffer.byteLength(JSON.stringify(payload), 'utf8') > 24 * 1024 * 1024) {
          payload = queueEngine.exportSystemBackupPayload({ includePhotos: false });
        }
        const pushed = await pushSupabaseBackup({
          workshopId: WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID,
          label: reason,
          appBuildTag: queueEngine.getAppBuildTag(),
          createdBy: isUrgentPreExpiryOrShutdown ? 'Container Pre-Expiry Guard' : 'Auto-Persistence',
          payload,
        });
        if (pushed.ok) {
          lastSupabaseAutoSyncAt = Date.now();
          lastSupabaseSyncedVersion = currentVersion;
          supabaseSynced = true;
        }
      } catch {
        // Non-blocking cloud backup flush
      }
    }

    return { checkpointed, supabaseSynced };
  })();

  persistenceFlushInFlight = task;
  try {
    const res = await task;
    return { ...res, stateVersion: queueEngine.getStateVersion() };
  } finally {
    persistenceFlushInFlight = null;
  }
}

function scheduleSupabaseAutoBackup(snapshot: PartialStateSnapshot | ServerStateSnapshot, event: string): void {
  if (isShuttingDown) return;
  if (event === 'alerts:scan' || event === 'notifications:read' || event === 'ws:connected') {
    return;
  }

  lastServerMutationAt = Date.now();

  if (localMirrorFlushTimer) {
    clearTimeout(localMirrorFlushTimer);
  }
  localMirrorFlushTimer = setTimeout(() => {
    localMirrorFlushTimer = null;
    void flushBackendPersistence(`mutation_${event}`, { pushSupabase: false });
  }, 1_500);

  if (!isSupabaseBackupConfigured()) return;
  const autoEnabled =
    snapshot.settings && typeof snapshot.settings.autoBackupSupabase === 'boolean'
      ? snapshot.settings.autoBackupSupabase
      : queueEngine.isAutoBackupSupabaseEnabled();
  if (!autoEnabled) return;
  if (event === 'database:restored') {
    lastSupabaseSyncedVersion = queueEngine.getStateVersion();
    return;
  }
  if (!queueEngine.hasDurableWorkshopData()) {
    return;
  }
  if (supabaseSyncTimer) {
    clearTimeout(supabaseSyncTimer);
  }
  const delayMs = Date.now() - lastSupabaseAutoSyncAt < 15_000 ? 15_000 : 4_000;
  supabaseSyncTimer = setTimeout(() => {
    supabaseSyncTimer = null;
    void flushBackendPersistence('auto_sync', { pushSupabase: true });
  }, delayMs);
}

function broadcastSnapshot(event: string, snapshot: PartialStateSnapshot | ServerStateSnapshot): void {
  const latestCursor = queueEngine.syncMedia.getLatestCursor();
  const timestamp = Date.now();
  const ownerPayload = JSON.stringify({
    type: 'state:sync',
    event,
    timestamp,
    latestCursor,
    snapshot,
  });
  for (const client of wsClients) {
    if (client.readyState === WebSocket.OPEN) {
      const sess = wsSessionMap.get(client);
      if (!sess || sess.role === 'OWNER' || sess.role === 'ADMIN' || sess.isOwnerSession) {
        client.send(ownerPayload);
      } else {
        client.send(
          JSON.stringify({
            type: 'state:sync',
            event,
            timestamp,
            latestCursor,
            snapshot: scopeSnapshotForSession(snapshot, sess),
          }),
        );
      }
    }
  }
  scheduleSupabaseAutoBackup(snapshot, event);
}

function broadcastMediaEvent(payload: {
  eventType:
    | 'MEDIA_UPLOADED'
    | 'MEDIA_VERIFIED'
    | 'MEDIA_DRIVE_LINKED'
    | 'MEDIA_METADATA_REPAIRED'
    | 'MEDIA_RESTORED'
    | 'MEDIA_SOFT_DELETED';
  photoId: string;
  orderId: string | null;
  entityId: string | null;
  entityKind: 'WORK_PHOTO' | 'ORDER_PHOTO' | 'GENERAL';
  version: number;
  uploadStatus: string;
  updatedAt: number;
}): void {
  const raw = JSON.stringify({
    type: 'media:event',
    payload,
  });
  for (const client of wsClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(raw);
    }
  }
}

httpServer.on('upgrade', (req, socket, head) => {
  const reqUrl = req.url ?? '';
  if (reqUrl.startsWith('/ws')) {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  } else {
    socket.destroy();
  }
});

wss.on('connection', (ws, req) => {
  const reqParams = (() => {
    try {
      return new URL(req.url ?? '/ws', 'http://localhost').searchParams;
    } catch {
      return new URLSearchParams();
    }
  })();
  const skipInitialSnapshot = reqParams.get('skipInitialSnapshot') === '1';

  const authorizeSocket = (token: string | null) => {
    const session = verifySessionToken(token);
    if (!session) return false;
    wsSessionMap.set(ws, session);
    if (!wsClients.has(ws)) {
      wsClients.add(ws);
    }
    try {
      const latestCursor = queueEngine.syncMedia.getLatestCursor();
      if (skipInitialSnapshot) {
        ws.send(
          JSON.stringify({
            type: 'ws:connected',
            event: 'ws:connected',
            timestamp: Date.now(),
            stateVersion: queueEngine.getStateVersion(),
            latestCursor,
          })
        );
      } else {
        ws.send(
          JSON.stringify({
            type: 'state:sync',
            event: 'ws:connected',
            timestamp: Date.now(),
            latestCursor,
            snapshot: scopeSnapshotForSession(queueEngine.getFullSnapshot(), session),
          })
        );
      }
    } catch {
      // Ignore initial send error
    }
    return true;
  };

  const initialToken = reqParams.get('token');

  let authenticated = authorizeSocket(initialToken);
  const authTimer = authenticated
    ? null
    : setTimeout(() => {
        if (!authenticated && ws.readyState === WebSocket.OPEN) {
          ws.close(1008, 'Authentication required');
        }
      }, 4000);

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as { type?: string; token?: string; reason?: string };
      if (!authenticated) {
        if (msg.type === 'auth' && msg.token) {
          authenticated = authorizeSocket(msg.token);
          if (authenticated && authTimer) {
            clearTimeout(authTimer);
          } else if (!authenticated && ws.readyState === WebSocket.OPEN) {
            ws.close(1008, 'Invalid token');
          }
        }
        return;
      }
      if (msg.type === 'persistence:emergency_save') {
        const reason = typeof msg.reason === 'string' && msg.reason.trim()
          ? msg.reason.trim().slice(0, 40)
          : 'ws_emergency_save';
        void flushBackendPersistence(reason, {
          pushSupabase: true,
          localSafetySnapshot: true,
          force: true,
        }).then((saved) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'persistence:saved',
                reason,
                savedAt: Date.now(),
                ...saved,
                lifecycle: getContainerLifecycleStatus(),
              })
            );
          }
        });
      }
    } catch {
      // Ignore malformed message packet
    }
  });

  ws.on('close', () => {
    if (authTimer) clearTimeout(authTimer);
    wsClients.delete(ws);
  });
  ws.on('error', () => {
    if (authTimer) clearTimeout(authTimer);
    wsClients.delete(ws);
  });
});

function actorIdFromReq(req: Request): string | undefined {
  return (req as AuthenticatedRequest).authSession?.memberId;
}

function ownerOrActorIdFromReq(req: Request): string | undefined {
  const session = (req as AuthenticatedRequest).authSession;
  if (session?.isOwnerSession && session.ownerMemberId) {
    return session.ownerMemberId;
  }
  return session?.memberId;
}

function handleRouteError(res: Response, err: unknown): void {
  if (err instanceof QueueEngineError || err instanceof HrisKasError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  const message = err instanceof Error ? err.message : 'Terjadi kesalahan server.';
  res.status(500).json({ error: message, code: 'INTERNAL_ERROR' });
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  let token = extractBearerToken(req.header('authorization'));
  if (!token && req.method === 'GET' && req.path.startsWith('/media/') && typeof req.query.token === 'string') {
    token = req.query.token.trim();
  }
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({
      error: 'Sesi login tidak valid atau telah berakhir. Silakan login kembali.',
      code: 'UNAUTHORIZED',
    });
    return;
  }
  (req as AuthenticatedRequest).authSession = session;
  next();
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    clients: wsClients.size,
    timestamp: Date.now(),
    containerLifecycle: getContainerLifecycleStatus(),
  });
});

app.get('/api/keepalive', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    alive: true,
    clients: wsClients.size,
    timestamp: Date.now(),
    containerLifecycle: getContainerLifecycleStatus(),
  });
});

app.get('/api/auth/accounts', (_req, res) => {
  try {
    res.json(queueEngine.getPublicAccounts());
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/public/track/:orderNumber', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const rawOrderNumber = decodeURIComponent(String(req.params.orderNumber ?? '')).trim();
    if (!rawOrderNumber || rawOrderNumber.length > 64) {
      res.status(400).json({ error: 'Nomor order tidak valid.' });
      return;
    }
    let tracking = queueEngine.getPublicOrderTracking(rawOrderNumber);
    if (!tracking && queueEngine.getSnapshotFreshness().ordersCount === 0) {
      await ensureLatestServerStateRestoredBeforeAuth('public_track', { fast: true });
      tracking = queueEngine.getPublicOrderTracking(rawOrderNumber);
    }
    if (!tracking) {
      res.status(404).json({ error: 'Nomor order tidak ditemukan. Pastikan kode order sesuai nota Anda.' });
      return;
    }
    res.json(tracking);
  } catch (err) {
    handleRouteError(res, err);
  }
});

// Meta WhatsApp Business Cloud API Webhook (verified by hub.verify_token on GET & X-Hub-Signature-256 HMAC on POST)
app.get('/api/webhooks/whatsapp', (req, res) => {
  const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : '';
  const token = typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : '';
  const challenge = typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : '';
  const env = readWhatsAppEnv();
  if (!env.webhookVerifyToken) {
    res.status(503).send('Webhook verify token belum dikonfigurasi.');
    return;
  }
  if (mode === 'subscribe' && verifyMetaWebhookToken(token, env.webhookVerifyToken)) {
    res.status(200).type('text/plain').send(challenge);
    return;
  }
  res.status(403).send('Forbidden');
});

app.post('/api/webhooks/whatsapp', (req, res) => {
  const env = readWhatsAppEnv();
  if (!env.appSecret) {
    res.status(503).json({ error: 'WHATSAPP_APP_SECRET belum dikonfigurasi di server.' });
    return;
  }
  const signature = req.header('x-hub-signature-256');
  const rawBody = (req as AuthenticatedRequest).rawBody;
  if (!verifyMetaWebhookSignature(rawBody, signature, env.appSecret)) {
    res.status(401).json({ error: 'Signature webhook tidak valid.' });
    return;
  }
  try {
    const events = extractWebhookStatusEvents(req.body);
    if (events.length > 0) {
      const { updatedCount } = queueEngine.applyWhatsAppWebhookStatuses(events);
      if (updatedCount > 0) {
        broadcastSnapshot('whatsapp:agent_updated', queueEngine.getFullSnapshot());
      }
    }

    const inboundMessages = extractWebhookInboundMessages(req.body);
    const agentCfg = queueEngine.getWhatsAppAgentConfig();
    if (inboundMessages.length > 0 && agentCfg.enabled && agentCfg.autoReplyInbound !== false) {
      const origin = resolveRequestOrigin(req);
      setImmediate(async () => {
        for (const msg of inboundMessages) {
          try {
            if (queueEngine.hasProcessedInboundWhatsAppMessage(msg.messageId)) continue;
            const requestedOrderNumber = parseOrderNumberFromInboundText(msg.textBody);
            const { matches, shopName } = queueEngine.getOrdersForInboundWhatsAppBot({
              senderPhone: msg.fromPhone,
              requestedOrderNumber,
            });
            const replyBody = buildInboundStatusReply({
              matches,
              requestedOrderNumber,
              shopName,
              trackingBaseUrl: origin,
            });
            const replyRes = await sendWhatsAppCloudMessage({
              toPhone: msg.fromPhone,
              bodyText: replyBody,
              orderNumber: matches[0]?.orderNumber || requestedOrderNumber || 'CEK-STATUS',
              customerName: matches[0]?.partnerName || matches[0]?.customerName || 'Pelanggan',
              billingSummary: '-',
              trackingUrl: origin,
              config: { ...agentCfg, useMetaTemplate: false },
            });
            queueEngine.recordInboundAutoReplyLog({
              inboundMessageId: msg.messageId,
              senderPhone: msg.fromPhone,
              orderNumber: matches[0]?.orderNumber || requestedOrderNumber || 'BOT-CEK-STATUS',
              replyBody,
              status:
                replyRes.outcome === 'SENT'
                  ? 'SENT_AUTO'
                  : replyRes.outcome === 'SKIPPED_UNCONFIGURED'
                    ? 'SKIPPED_UNCONFIGURED'
                    : 'FAILED_AUTO',
              providerMessageId: replyRes.providerMessageId,
              errorMessage: replyRes.errorMessage,
            });
            broadcastSnapshot('whatsapp:agent_updated', queueEngine.getFullSnapshot());
          } catch (err) {
            console.error('[WA-Bot] Inbound reply error:', err instanceof Error ? err.message : err);
          }
        }
      });
    }

    res.status(200).json({ ok: true });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// Public read-only Partner Portal (verified strictly via HMAC-signed token; zero DB schema changes)
app.get('/api/public/partner-portal', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const partnerId = verifyPartnerPortalToken(token, SESSION_SECRET);
    if (!partnerId) {
      res.status(401).json({ error: 'Link portal mitra tidak valid atau sudah tidak berlaku.' });
      return;
    }
    let portal = queueEngine.getPublicPartnerPortal(partnerId);
    if (!portal && queueEngine.getSnapshotFreshness().ordersCount === 0) {
      await ensureLatestServerStateRestoredBeforeAuth('public_partner_portal', { fast: true });
      portal = queueEngine.getPublicPartnerPortal(partnerId);
    }
    if (!portal) {
      res.status(404).json({ error: 'Data mitra tidak ditemukan.' });
      return;
    }
    res.json(portal);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/auth/setup-owner-pin', (req, res) => {
  try {
    const { pin } = (req.body as { pin?: string }) ?? {};
    const result = queueEngine.setupInitialOwnerPin(String(pin ?? ''));
    const token = createSessionToken(result.member);
    broadcastSnapshot('member:pin_updated', result.snapshot);
    res.json({ token, member: result.member, snapshot: result.snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

async function ensureLatestServerStateRestoredBeforeAuth(
  triggerReason: string,
  options?: { fast?: boolean }
): Promise<{ restored: boolean; source: string | null; ordersCount: number }> {
  if (preAuthRecoveryInFlight) {
    return preAuthRecoveryInFlight;
  }

  const fast = Boolean(options?.fast);
  const initialFreshness = queueEngine.getSnapshotFreshness();
  const now = Date.now();
  if (fast && initialFreshness.ordersCount > 0 && now - lastPreAuthRecoveryCheckAt < 5_000) {
    return {
      restored: false,
      source: null,
      ordersCount: initialFreshness.ordersCount,
    };
  }

  const task = (async () => {
    try {
      const currentSnap = queueEngine.getFullSnapshot();
      const currentFreshness = queueEngine.getSnapshotFreshness();

      type CandidateEntry = {
        source: 'LOCAL_SSOT_MIRROR' | 'REMOTE_ENDPOINT' | 'SUPABASE_BACKUP';
        freshness: SnapshotFreshnessMetrics;
        payload: {
          snapshot: Partial<ServerStateSnapshot>;
          pinRecords?: Array<{ memberId: string; pinHash: string; updatedAt?: number }>;
        };
      };
      const candidates: CandidateEntry[] = [];

      const tryAdd = (
        source: CandidateEntry['source'],
        rawPayload: unknown,
        savedAtFallback?: number
      ) => {
        try {
          const normalized = queueEngine.normalizePortablePayload(rawPayload);
          const rawObj =
            rawPayload && typeof rawPayload === 'object' ? (rawPayload as Record<string, unknown>) : {};
          const freshness = computeSnapshotFreshness(
            normalized.snapshot as unknown as Record<string, unknown>,
            {
              stateVersion: Number(rawObj.stateVersion ?? normalized.snapshot.stateVersion ?? 0) || 0,
              cloudRevision: Number(rawObj.cloudRevision ?? normalized.snapshot.cloudRevision ?? 0) || 0,
              savedAt: Number(rawObj.syncedAt ?? rawObj.exportedAt ?? savedAtFallback ?? 0) || 0,
              explicitOperationalClearAt:
                Number(
                  rawObj.explicitOperationalClearAt ??
                    normalized.snapshot.explicitOperationalClearAt ??
                    0
                ) || 0,
            }
          );
          const hasDurable =
            freshness.ordersCount > 0 ||
            freshness.durableFinanceCount > 0 ||
            freshness.customEmailsCount > 0 ||
            freshness.invitesCount > 0;
          if (hasDurable) {
            candidates.push({ source, freshness, payload: normalized });
          }
        } catch {
          // Ignore malformed candidate
        }
      };

      // Tier A: Local SSOT Mirror (instant disk read)
      const localMirror = readLocalSsotMirror();
      if (
        localMirror.found &&
        localMirror.snapshot &&
        (localMirror.ordersCount > 0 || hasMirrorDurableStaffOrData(localMirror.snapshot))
      ) {
        tryAdd(
          'LOCAL_SSOT_MIRROR',
          {
            snapshot: localMirror.snapshot,
            stateVersion: localMirror.stateVersion,
            cloudRevision: localMirror.cloudRevision,
            syncedAt: localMirror.syncedAt ?? undefined,
          },
          localMirror.syncedAt ?? undefined
        );
      }

      // Tier B & C: Remote Edge SSOT + Supabase Cloud Backup (run in parallel with fast cap during login)
      const networkFetch = Promise.allSettled([
        pullSsotFromRemoteEndpoint(currentSnap, fast ? 4_000 : 12_000).then((remoteRes) => {
          if (remoteRes.found && remoteRes.payload) {
            tryAdd('REMOTE_ENDPOINT', remoteRes.payload);
          }
        }),
        isSupabaseBackupConfigured()
          ? fetchLatestPopulatedSupabaseBackup(WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID).then((latest) => {
              if (latest) {
                const createdMs = Date.parse(latest.summary.createdAt) || 0;
                tryAdd('SUPABASE_BACKUP', latest.payload, createdMs);
              }
            })
          : Promise.resolve(),
      ]);

      if (fast) {
        await Promise.race([
          networkFetch,
          new Promise<void>((resolve) => setTimeout(resolve, 4_500)),
        ]);
      } else {
        await networkFetch;
      }

      lastPreAuthRecoveryCheckAt = Date.now();
      if (candidates.length === 0) {
        return {
          restored: false,
          source: null,
          ordersCount: currentFreshness.ordersCount,
        };
      }

      candidates.sort((a, b) => compareSnapshotFreshness(a.freshness, b.freshness));
      const best = candidates[0];
      if (!isCandidateSnapshotFresher(currentFreshness, best.freshness)) {
        return {
          restored: false,
          source: null,
          ordersCount: currentFreshness.ordersCount,
        };
      }

      const sourceLabel =
        best.source === 'LOCAL_SSOT_MIRROR'
          ? `Local SSOT Mirror (${triggerReason})`
          : best.source === 'REMOTE_ENDPOINT'
            ? `Remote Edge SSOT (${triggerReason})`
            : `Supabase Auto-Restore (${triggerReason})`;

      const restoredSnap = queueEngine.restoreSystemBackupPayload(best.payload, sourceLabel);
      try {
        writeLocalSsotMirror(restoredSnap, `auto_recover_${triggerReason}`);
      } catch {
        // Non-blocking mirror sync
      }
      broadcastSnapshot('database:restored', restoredSnap);
      console.log(
        `[Auto-Recovery:${triggerReason}] Restored ${restoredSnap.orders.length} orders from ${best.source}`
      );
      return {
        restored: true,
        source: best.source,
        ordersCount: restoredSnap.orders.length,
      };
    } catch {
      return {
        restored: false,
        source: null,
        ordersCount: queueEngine.getSnapshotFreshness().ordersCount,
      };
    } finally {
      preAuthRecoveryInFlight = null;
    }
  })();

  preAuthRecoveryInFlight = task;
  return task;
}

async function authenticateEmailWithCloudFallback(params: {
  email: string;
  uid?: string;
  idToken?: string;
  displayName?: string;
  clientMembers?: Partial<WorkshopMember>[];
  clientInvites?: Partial<WorkshopInvite>[];
  clientPinRecords?: Array<{ memberId: string; pinHash: string; updatedAt?: number }>;
}) {
  if (
    (params.clientMembers && params.clientMembers.length > 0) ||
    (params.clientInvites && params.clientInvites.length > 0) ||
    (params.clientPinRecords && params.clientPinRecords.length > 0)
  ) {
    queueEngine.syncVerifiedClientDirectory({
      verifiedEmail: params.email,
      verifiedUid: params.uid,
      clientMembers: params.clientMembers,
      clientInvites: params.clientInvites,
      clientPinRecords: params.clientPinRecords,
    });
  }

  try {
    return queueEngine.authenticateWithEmail(params.email, params.uid);
  } catch (err) {
    if (
      err instanceof QueueEngineError &&
      (err.code === 'EMAIL_NOT_INVITED' || err.code === 'ACCOUNT_INACTIVE')
    ) {
      // Fallback 1: Check local SSOT mirror on disk if server cold-booted
      try {
        const localMirror = readLocalSsotMirror();
        if (localMirror.found && localMirror.snapshot) {
          const syncedFromMirror = queueEngine.syncVerifiedClientDirectory({
            verifiedEmail: params.email,
            verifiedUid: params.uid,
            clientMembers: localMirror.snapshot.members,
            clientInvites: localMirror.snapshot.invites,
          });
          if (syncedFromMirror) {
            return queueEngine.authenticateWithEmail(params.email, params.uid);
          }
        }
      } catch {
        // Ignore mirror lookup errors
      }

      // Fallback 2: Always check verified Firestore staffAccess, members, and configDocs/invites
      if (params.idToken && params.uid) {
        const cloudProfile = await lookupVerifiedStaffInFirestore(
          params.idToken,
          params.email,
          params.uid,
          WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID,
          params.displayName
        );
        if (cloudProfile && cloudProfile.active) {
          queueEngine.upsertVerifiedCloudMember(cloudProfile);
          return queueEngine.authenticateWithEmail(params.email, params.uid);
        }
      }
    }
    throw err;
  }
}

app.post('/api/auth/login-google', async (req, res) => {
  try {
    const body = (req.body as {
      idToken?: string;
      androidDeviceAccount?: {
        email?: string;
        accountType?: string;
        packageName?: string;
      };
      clientMembers?: Partial<WorkshopMember>[];
      clientInvites?: Partial<WorkshopInvite>[];
      clientPinRecords?: Array<{ memberId: string; pinHash: string; updatedAt?: number }>;
    }) ?? {};

    let verifiedEmail = '';
    let verifiedUid: string | undefined;
    let verifiedIdToken: string | undefined;
    let verifiedName: string | undefined;
    if (body.idToken && String(body.idToken).trim()) {
      verifiedIdToken = String(body.idToken).trim();
      const claims = await verifyFirebaseGoogleIdToken(verifiedIdToken);
      verifiedEmail = claims.email;
      verifiedUid = claims.uid;
      verifiedName = claims.name;
    } else if (
      req.header('x-reshoes-native-apk') === 'com.reshoes.technician' &&
      body.androidDeviceAccount?.accountType === 'com.google' &&
      body.androidDeviceAccount?.packageName === 'com.reshoes.technician' &&
      body.androidDeviceAccount?.email
    ) {
      const candidate = String(body.androidDeviceAccount.email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)) {
        res.status(400).json({ error: 'Alamat Gmail perangkat tidak valid.', code: 'INVALID_EMAIL' });
        return;
      }
      verifiedEmail = candidate;
    } else {
      res.status(401).json({
        error: 'Login wajib terkoneksi ke akun Gmail di HP/perangkat Anda terlebih dahulu.',
        code: 'GMAIL_CONNECTION_REQUIRED',
      });
      return;
    }

    await ensureLatestServerStateRestoredBeforeAuth('login_google', { fast: true });
    const result = await authenticateEmailWithCloudFallback({
      email: verifiedEmail,
      uid: verifiedUid,
      idToken: verifiedIdToken,
      displayName: verifiedName,
      clientMembers: body.clientMembers,
      clientInvites: body.clientInvites,
      clientPinRecords: body.clientPinRecords,
    });
    const token = createSessionToken(result.member, {
      isOwnerSession: result.isOwnerSession,
      ownerMemberId: result.ownerMemberId,
    });
    broadcastSnapshot('auth:login_email', result.snapshot);
    res.json({
      token,
      member: result.member,
      isOwnerSession: result.isOwnerSession,
      ownerMemberId: result.ownerMemberId,
      needsCloudRestore: queueEngine.getNeedsCloudRestore(),
      cloudRestoreMode: queueEngine.getCloudRestoreMode(),
      containerLifecycle: getContainerLifecycleStatus(),
      snapshot: result.snapshot,
    });
  } catch (err) {
    if (err instanceof QueueEngineError) {
      handleRouteError(res, err);
      return;
    }
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Verifikasi koneksi Gmail gagal.',
      code: 'GOOGLE_AUTH_FAILED',
    });
  }
});

app.post('/api/auth/login-email', async (req, res) => {
  const { idToken, clientMembers, clientInvites, clientPinRecords } = (req.body as {
    idToken?: string;
    clientMembers?: Partial<WorkshopMember>[];
    clientInvites?: Partial<WorkshopInvite>[];
    clientPinRecords?: Array<{ memberId: string; pinHash: string; updatedAt?: number }>;
  }) ?? {};
  if (!idToken) {
    res.status(403).json({
      error: 'Untuk masuk, wajib terhubung langsung dengan akun Gmail di HP Anda.',
      code: 'GMAIL_CONNECTION_REQUIRED',
    });
    return;
  }
  try {
    await ensureLatestServerStateRestoredBeforeAuth('login_email', { fast: true });
    const rawIdToken = String(idToken).trim();
    const claims = await verifyFirebaseGoogleIdToken(rawIdToken);
    const result = await authenticateEmailWithCloudFallback({
      email: claims.email,
      uid: claims.uid,
      idToken: rawIdToken,
      displayName: claims.name,
      clientMembers,
      clientInvites,
      clientPinRecords,
    });
    const token = createSessionToken(result.member, {
      isOwnerSession: result.isOwnerSession,
      ownerMemberId: result.ownerMemberId,
    });
    broadcastSnapshot('auth:login_email', result.snapshot);
    res.json({
      token,
      member: result.member,
      isOwnerSession: result.isOwnerSession,
      ownerMemberId: result.ownerMemberId,
      needsCloudRestore: queueEngine.getNeedsCloudRestore(),
      cloudRestoreMode: queueEngine.getCloudRestoreMode(),
      containerLifecycle: getContainerLifecycleStatus(),
      snapshot: result.snapshot,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { memberId, pin, idToken, clientMembers, clientInvites, clientPinRecords } = (req.body as {
      memberId?: string;
      pin?: string;
      idToken?: string;
      clientMembers?: Partial<WorkshopMember>[];
      clientInvites?: Partial<WorkshopInvite>[];
      clientPinRecords?: Array<{ memberId: string; pinHash: string; updatedAt?: number }>;
    }) ?? {};
    await ensureLatestServerStateRestoredBeforeAuth('login_pin_or_token', { fast: true });
    if (idToken) {
      const rawIdToken = String(idToken).trim();
      const claims = await verifyFirebaseGoogleIdToken(rawIdToken);
      const result = await authenticateEmailWithCloudFallback({
        email: claims.email,
        uid: claims.uid,
        idToken: rawIdToken,
        displayName: claims.name,
        clientMembers,
        clientInvites,
        clientPinRecords,
      });
      const token = createSessionToken(result.member, {
        isOwnerSession: result.isOwnerSession,
        ownerMemberId: result.ownerMemberId,
      });
      res.json({
        token,
        member: result.member,
        isOwnerSession: result.isOwnerSession,
        ownerMemberId: result.ownerMemberId,
        needsCloudRestore: queueEngine.getNeedsCloudRestore(),
        cloudRestoreMode: queueEngine.getCloudRestoreMode(),
        containerLifecycle: getContainerLifecycleStatus(),
        snapshot: result.snapshot,
      });
      return;
    }
    if (
      (clientMembers && clientMembers.length > 0) ||
      (clientInvites && clientInvites.length > 0) ||
      (clientPinRecords && clientPinRecords.length > 0)
    ) {
      queueEngine.syncVerifiedClientDirectory({
        clientMembers,
        clientInvites,
        clientPinRecords,
      });
    }
    const result = queueEngine.authenticateWithPin(String(memberId ?? ''), String(pin ?? ''));
    const isOwner = result.member.role === 'OWNER';
    const token = createSessionToken(result.member, {
      isOwnerSession: isOwner,
      ownerMemberId: isOwner ? result.member.id : null,
    });
    res.json({
      token,
      member: result.member,
      isOwnerSession: isOwner,
      ownerMemberId: isOwner ? result.member.id : null,
      needsCloudRestore: queueEngine.getNeedsCloudRestore(),
      cloudRestoreMode: queueEngine.getCloudRestoreMode(),
      containerLifecycle: getContainerLifecycleStatus(),
      snapshot: result.snapshot,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.use('/api', (req, res, next) => {
  if (
    req.path === '/health' ||
    req.path === '/keepalive' ||
    req.path === '/auth/accounts' ||
    req.path === '/auth/setup-owner-pin' ||
    req.path === '/auth/login' ||
    req.path === '/auth/login-email' ||
    req.path === '/auth/login-google' ||
    req.path === '/webhooks/whatsapp' ||
    req.path === '/public/partner-portal'
  ) {
    next();
    return;
  }
  requireAuth(req, res, next);
});

app.use(
  '/api/uwsae',
  createUwsaeRouter({
    repoRoot: __dirname,
    defaultPort: PORT,
    getRuntimeProbe: () => ({
      ...queueEngine.getHealthProbe(),
      wsClients: wsClients.size,
    }),
  })
);

app.get('/api/auth/session', (req, res) => {
  try {
    const session = (req as AuthenticatedRequest).authSession;
    const actorId = actorIdFromReq(req);
    const snapshot = queueEngine.getFullSnapshot();
    const member = snapshot.members.find((m) => m.id === actorId && m.active);
    if (!member) {
      res.status(401).json({ error: 'Sesi tidak ditemukan.', code: 'UNAUTHORIZED' });
      return;
    }
    const isOwnerSession = Boolean(session?.isOwnerSession || member.role === 'OWNER');
    const ownerMemberId = session?.ownerMemberId ?? (member.role === 'OWNER' ? member.id : null);
    res.json({
      member,
      isOwnerSession,
      ownerMemberId,
      needsCloudRestore: queueEngine.getNeedsCloudRestore(),
      cloudRestoreMode: queueEngine.getCloudRestoreMode(),
      containerLifecycle: getContainerLifecycleStatus(),
      sessionExp: session?.exp ?? null,
      sessionExpiringSoon: Boolean(
        session?.exp && session.exp - Date.now() <= SESSION_PRE_EXPIRY_REFRESH_WINDOW_MS
      ),
      snapshot,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/runtime/lifecycle', (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  const now = Date.now();
  const sessionExp = session?.exp ?? null;
  const sessionRemainingMs = sessionExp ? Math.max(0, sessionExp - now) : null;
  res.json({
    ok: true,
    containerLifecycle: getContainerLifecycleStatus(),
    sessionExp,
    sessionRemainingMs,
    sessionExpiringSoon: Boolean(
      sessionRemainingMs !== null && sessionRemainingMs <= SESSION_PRE_EXPIRY_REFRESH_WINDOW_MS
    ),
  });
});

app.post('/api/auth/refresh-session', async (req, res) => {
  try {
    const session = (req as AuthenticatedRequest).authSession;
    const actorId = actorIdFromReq(req);
    const snapshot = queueEngine.getFullSnapshot();
    const member = snapshot.members.find((m) => m.id === actorId && m.active);
    if (!session || !member) {
      res.status(401).json({ error: 'Sesi tidak ditemukan.', code: 'UNAUTHORIZED' });
      return;
    }
    await flushBackendPersistence('token_pre_expiry_save', {
      pushSupabase: true,
      localSafetySnapshot: true,
      force: true,
    });
    const isOwnerSession = Boolean(session.isOwnerSession || member.role === 'OWNER');
    const ownerMemberId = session.ownerMemberId ?? (member.role === 'OWNER' ? member.id : null);
    const nextToken = createSessionToken(member, { isOwnerSession, ownerMemberId });
    res.json({
      token: nextToken,
      member,
      isOwnerSession,
      ownerMemberId,
      containerLifecycle: getContainerLifecycleStatus(),
      snapshot: queueEngine.getFullSnapshot(),
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/auth/switch-member', (req, res) => {
  try {
    const session = (req as AuthenticatedRequest).authSession;
    const ownerId = session?.ownerMemberId || (session?.role === 'OWNER' ? session.memberId : undefined);
    if (!session || (!session.isOwnerSession && session.role !== 'OWNER') || !ownerId) {
      res.status(403).json({
        error: 'Hanya Owner yang dapat berpindah masuk ke semua akun tanpa hambatan.',
        code: 'FORBIDDEN_OWNER_ONLY',
      });
      return;
    }
    const { targetMemberId } = (req.body as { targetMemberId?: string }) ?? {};
    const result = queueEngine.switchMemberAsOwner(ownerId, String(targetMemberId ?? ''));
    const token = createSessionToken(result.member, {
      isOwnerSession: true,
      ownerMemberId: result.ownerMember.id,
    });
    broadcastSnapshot('auth:owner_switched', result.snapshot);
    res.json({
      token,
      member: result.member,
      isOwnerSession: true,
      ownerMemberId: result.ownerMember.id,
      snapshot: result.snapshot,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/auth/logout', (req, res) => {
  const jti = (req as AuthenticatedRequest).authSession?.jti;
  if (jti) revokedTokenIds.add(jti);
  res.json({ ok: true });
});

app.post('/api/members', (req, res) => {
  try {
    const snapshot = queueEngine.upsertWorkshopMember(ownerOrActorIdFromReq(req), req.body);
    broadcastSnapshot('member:saved', snapshot);
    void flushBackendPersistence('member_email_saved', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/invites', (req, res) => {
  try {
    const snapshot = queueEngine.createEmailInvite(ownerOrActorIdFromReq(req), req.body);
    broadcastSnapshot('invite:created', snapshot);
    void flushBackendPersistence('invite_email_saved', { pushSupabase: true });
    res.status(201).json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.delete('/api/invites/:id', (req, res) => {
  try {
    const snapshot = queueEngine.revokeEmailInvite(ownerOrActorIdFromReq(req), req.params.id);
    broadcastSnapshot('invite:revoked', snapshot);
    void flushBackendPersistence('invite_revoked', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/members/:id/pin', (req, res) => {
  try {
    const { pin } = (req.body as { pin?: string }) ?? {};
    const snapshot = queueEngine.setMemberPin(ownerOrActorIdFromReq(req), req.params.id, String(pin ?? ''));
    broadcastSnapshot('member:pin_updated', snapshot);
    void flushBackendPersistence('member_pin_saved', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/state', (req, res) => {
  try {
    const session = (req as AuthenticatedRequest).authSession;
    res.json({
      snapshot: scopeSnapshotForSession(queueEngine.getFullSnapshot(), session),
      needsCloudRestore: queueEngine.getNeedsCloudRestore(),
      cloudRestoreMode: queueEngine.getCloudRestoreMode(),
      storageEpoch: queueEngine.getStorageEpoch(),
      cloudRevision: queueEngine.getCloudRevision(),
      containerLifecycle: getContainerLifecycleStatus(),
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/state/sync', (req, res) => {
  try {
    const body = (req.body as {
      patch?: Partial<ServerStateSnapshot>;
      auditEntry?: { action: string; entityType: string; entityId: string; details: string };
    }) ?? {};
    const snapshot = queueEngine.syncNonQueueCollections(actorIdFromReq(req), body.patch ?? {}, body.auditEntry);
    broadcastSnapshot('state:patch', snapshot);
    void flushBackendPersistence('kv_patch_synced', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/templates/save', (req, res) => {
  try {
    const { template, syncActiveRates } = (req.body as { template: ServiceTemplate; syncActiveRates?: boolean }) ?? {};
    const snapshot = queueEngine.saveServiceTemplate(actorIdFromReq(req), template, syncActiveRates !== false);
    broadcastSnapshot('template:saved', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/templates/delete', (req, res) => {
  try {
    const { templateId } = (req.body as { templateId: string }) ?? {};
    const snapshot = queueEngine.deleteServiceTemplate(actorIdFromReq(req), templateId);
    broadcastSnapshot('template:deleted', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/rates/sync-active', (req, res) => {
  try {
    const { reason } = (req.body as { reason?: string }) ?? {};
    const result = queueEngine.syncActiveAssignmentRates(actorIdFromReq(req), { reason });
    broadcastSnapshot('rates:synced', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/orders/idempotency/:key', (req, res) => {
  try {
    const result = queueEngine.findOrderByIdempotencyKey(actorIdFromReq(req), req.params.key);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/orders', (req, res) => {
  try {
    const result = queueEngine.createOrderWithShoes(actorIdFromReq(req), req.body);
    if (!result.deduplicated) {
      broadcastSnapshot('order:created', result.snapshot);
    }
    res.status(result.deduplicated ? 200 : 201).json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/orders/:id/payment', (req, res) => {
  try {
    const { additionalPaidRp, method, notes } = req.body as { additionalPaidRp: number; method: string; notes?: string };
    const snapshot = queueEngine.recordPosPayment(actorIdFromReq(req), req.params.id, Number(additionalPaidRp), String(method || 'Tunai'), notes);
    broadcastSnapshot('order:payment', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/orders/:id/payment/reverse', (req, res) => {
  try {
    const { transactionId, reason, mode } = req.body as { transactionId: string; reason: string; mode?: 'REFUND' | 'REVERSAL' };
    const snapshot = queueEngine.reverseOrderPayment({
      actorId: actorIdFromReq(req),
      orderId: req.params.id,
      transactionId,
      reason,
      mode,
    });
    broadcastSnapshot('order:payment_reversed', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/orders/:id/photos', (req, res) => {
  try {
    const { photos } = req.body as {
      photos: Array<{
        photoId?: string;
        dataUrl: string;
        sizeBytes: number;
        docType: OrderPhotoDocType;
        caption?: string;
        shoeId?: string | null;
        storageProvider?: 'FIREBASE_STORAGE' | 'SERVER_DURABLE' | 'GOOGLE_DRIVE' | 'LEGACY_INLINE' | 'MISSING';
        storageBucket?: string | null;
        thumbnailPath?: string | null;
        mediumPath?: string | null;
        originalPath?: string | null;
        thumbnailUrl?: string | null;
        mediumUrl?: string | null;
        originalUrl?: string | null;
        checksumSha256?: string | null;
        mimeType?: string | null;
        imageWidth?: number | null;
        imageHeight?: number | null;
        sourcePlatform?: 'ANDROID_APK' | 'WEB' | 'SERVER';
        verifiedAt?: number | null;
      }>;
    };
    const snapshot = queueEngine.addOrderPhotos(actorIdFromReq(req), req.params.id, photos ?? [], 'QUEUE_DELTA');
    broadcastSnapshot('order:photos', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/orders/:id', (req, res) => {
  try {
    const snapshot = queueEngine.updateOrderDetails(actorIdFromReq(req), req.params.id, req.body as OrderUpdateInput);
    broadcastSnapshot('order:updated', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/orders/:id/status', (req, res) => {
  try {
    const { status } = req.body as { status: OrderStatus };
    const snapshot = queueEngine.updateOrderStatus(actorIdFromReq(req), req.params.id, status);
    broadcastSnapshot('order:status', snapshot);
    if (status === 'COMPLETED') {
      triggerWhatsAppAgentDispatchAsync('order_status_completed', resolveRequestOrigin(req));
    }
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.put('/api/shoes/:id/stages', (req, res) => {
  try {
    const { stages } = (req.body as { stages?: ShoeStageEditItem[] }) ?? {};
    const snapshot = queueEngine.updateShoeStages(actorIdFromReq(req), req.params.id, stages ?? []);
    broadcastSnapshot('shoe:stages_updated', snapshot);
    triggerWhatsAppAgentDispatchAsync('shoe_stages_updated', resolveRequestOrigin(req));
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/shoes/:id/financials', (req, res) => {
  try {
    const { posPriceRp, directMaterialCostRp } = req.body as { posPriceRp: number; directMaterialCostRp: number };
    const snapshot = queueEngine.updateShoeFinancials(actorIdFromReq(req), req.params.id, Number(posPriceRp), Number(directMaterialCostRp));
    broadcastSnapshot('shoe:financials', snapshot);
    void flushBackendPersistence('shoe_financials_updated', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/shoes/:id/deadline', (req, res) => {
  try {
    const { deadlineMillis, reason } = req.body as { deadlineMillis: number; reason?: string };
    const snapshot = queueEngine.updateShoeDeadline({
      actorId: actorIdFromReq(req),
      shoeId: req.params.id,
      deadlineMillis: Number(deadlineMillis),
      reason,
    });
    broadcastSnapshot('shoe:deadline', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/shoes/:id/inventory', (req, res) => {
  try {
    const { inventoryItemId, quantityUsed, unit, status, notes } = req.body as {
      inventoryItemId: string;
      quantityUsed: number;
      unit?: string;
      status?: PairInventoryUsageStatus;
      notes?: string;
    };
    const snapshot = queueEngine.addPairInventoryUsage({
      actorId: actorIdFromReq(req),
      shoeId: req.params.id,
      inventoryItemId,
      quantityUsed: Number(quantityUsed),
      unit,
      status,
      notes,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('shoe:inventory', snapshot);
    void flushBackendPersistence('shoe_inventory_added', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/inventory-usage/:id/status', (req, res) => {
  try {
    const { status, notes } = req.body as { status: PairInventoryUsageStatus; notes?: string };
    const snapshot = queueEngine.updatePairInventoryUsageStatus({
      actorId: actorIdFromReq(req),
      usageId: req.params.id,
      status,
      notes,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('inventory_usage:status', snapshot);
    void flushBackendPersistence('inventory_usage_status_updated', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/customers', (req, res) => {
  try {
    const result = queueEngine.upsertCustomer(actorIdFromReq(req), req.body);
    broadcastSnapshot('customer:saved', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.delete('/api/customers/:id', (req, res) => {
  try {
    const snapshot = queueEngine.deleteCustomer(actorIdFromReq(req), req.params.id);
    broadcastSnapshot('customer:deleted', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/partners', (req, res) => {
  try {
    const result = queueEngine.upsertPartner(actorIdFromReq(req), req.body);
    broadcastSnapshot('partner:saved', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.delete('/api/partners/:id', (req, res) => {
  try {
    const snapshot = queueEngine.deletePartner(actorIdFromReq(req), req.params.id);
    broadcastSnapshot('partner:deleted', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hold-requests', (req, res) => {
  try {
    const { shoeId, reason, requestedDurationMinutes } = req.body as {
      shoeId: string;
      reason: string;
      requestedDurationMinutes: number;
    };
    const result = queueEngine.requestHold({
      actorId: actorIdFromReq(req),
      shoeId,
      reason,
      requestedDurationMinutes: Number(requestedDurationMinutes),
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('hold_request:created', result.snapshot);
    res.status(201).json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hold-requests/:id/review', (req, res) => {
  try {
    const { decision, reviewNotes } = req.body as { decision: 'APPROVED' | 'REJECTED'; reviewNotes?: string };
    const snapshot = queueEngine.reviewHoldRequest({
      actorId: actorIdFromReq(req),
      requestId: req.params.id,
      decision,
      reviewNotes,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('hold_request:reviewed', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/google-sync/log', (req, res) => {
  try {
    const snapshot = queueEngine.addGoogleSyncLog(actorIdFromReq(req), req.body);
    broadcastSnapshot('google_sync:logged', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.delete('/api/orders/:id', (req, res) => {
  try {
    const snapshot = queueEngine.deleteOrder(actorIdFromReq(req), req.params.id);
    broadcastSnapshot('order:deleted', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/claim', (req, res) => {
  try {
    const actorId = actorIdFromReq(req) ?? '';
    const { assignmentId, technicianId, idempotencyKey } = req.body as {
      assignmentId: string;
      technicianId?: string;
      idempotencyKey?: string;
    };
    const result = queueEngine.claimStageTask({
      actorId,
      assignmentId,
      technicianId,
      idempotencyKey,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('queue:claimed', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/start', (req, res) => {
  try {
    const actorId = actorIdFromReq(req) ?? '';
    const { assignmentId } = req.body as { assignmentId: string };
    const result = queueEngine.startStageTask({ actorId, assignmentId, snapshotMode: 'QUEUE_DELTA' });
    broadcastSnapshot('queue:started', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/unclaim', (req, res) => {
  try {
    const actorId = actorIdFromReq(req) ?? '';
    const { assignmentId, reason, idempotencyKey } = req.body as {
      assignmentId: string;
      reason?: string;
      idempotencyKey?: string;
    };
    const result = queueEngine.unclaimStageTask({
      actorId,
      assignmentId,
      reason,
      idempotencyKey,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('queue:unclaimed', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/photo', (req, res) => {
  try {
    const actorId = actorIdFromReq(req) ?? '';
    const body = req.body as {
      assignmentId: string;
      photoId?: string;
      photoType: PhotoType;
      imageDataUrl: string;
      fileSizeBytes: number;
      caption?: string;
      storageProvider?: 'FIREBASE_STORAGE' | 'SERVER_DURABLE' | 'GOOGLE_DRIVE' | 'LEGACY_INLINE' | 'MISSING';
      storageBucket?: string | null;
      thumbnailPath?: string | null;
      mediumPath?: string | null;
      originalPath?: string | null;
      thumbnailUrl?: string | null;
      mediumUrl?: string | null;
      originalUrl?: string | null;
      checksumSha256?: string | null;
      mimeType?: string | null;
      imageWidth?: number | null;
      imageHeight?: number | null;
      sourcePlatform?: 'ANDROID_APK' | 'WEB' | 'SERVER';
      verifiedAt?: number | null;
    };
    const snapshot = queueEngine.uploadWorkPhoto({
      actorId,
      assignmentId: body.assignmentId,
      photoId: body.photoId,
      photoType: body.photoType,
      imageDataUrl: body.imageDataUrl,
      fileSizeBytes: Number(body.fileSizeBytes),
      caption: body.caption,
      storageProvider: body.storageProvider,
      storageBucket: body.storageBucket,
      thumbnailPath: body.thumbnailPath,
      mediumPath: body.mediumPath,
      originalPath: body.originalPath,
      thumbnailUrl: body.thumbnailUrl,
      mediumUrl: body.mediumUrl,
      originalUrl: body.originalUrl,
      checksumSha256: body.checksumSha256,
      mimeType: body.mimeType,
      imageWidth: body.imageWidth,
      imageHeight: body.imageHeight,
      sourcePlatform: body.sourcePlatform,
      verifiedAt: body.verifiedAt,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('queue:photo', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/complete', (req, res) => {
  try {
    const actorId = actorIdFromReq(req) ?? '';
    const { assignmentId, workNotes, idempotencyKey } = req.body as {
      assignmentId: string;
      workNotes: string;
      idempotencyKey?: string;
    };
    const result = queueEngine.completeStageTask({
      actorId,
      assignmentId,
      workNotes,
      idempotencyKey,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('queue:completed', result.snapshot);
    triggerWhatsAppAgentDispatchAsync('queue_stage_completed', resolveRequestOrigin(req));
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/qc', (req, res) => {
  try {
    const actorId = actorIdFromReq(req) ?? '';
    const {
      assignmentId,
      approved,
      notes,
      rejectionReason,
      targetStageId,
      defectCategory,
      additionalMaterialCostRp,
      additionalLaborCostRp,
    } = req.body as {
      assignmentId: string;
      approved: boolean;
      notes?: string;
      rejectionReason?: string;
      targetStageId?: string;
      defectCategory?: ReworkDefectCategory;
      additionalMaterialCostRp?: number;
      additionalLaborCostRp?: number;
    };
    const snapshot = queueEngine.qcDecision({
      actorId,
      assignmentId,
      approved: Boolean(approved),
      notes,
      rejectionReason,
      targetStageId,
      defectCategory,
      additionalMaterialCostRp: additionalMaterialCostRp !== undefined ? Number(additionalMaterialCostRp) : undefined,
      additionalLaborCostRp: additionalLaborCostRp !== undefined ? Number(additionalLaborCostRp) : undefined,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('queue:qc', snapshot);
    if (approved) {
      triggerWhatsAppAgentDispatchAsync('queue_qc_approved', resolveRequestOrigin(req));
    }
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/supervisor/override', (req, res) => {
  try {
    const actorId = actorIdFromReq(req) ?? '';
    const { assignmentId, newQueueNumber, reason } = req.body as {
      assignmentId: string;
      newQueueNumber: number;
      reason: string;
    };
    const snapshot = queueEngine.supervisorOverrideQueue({
      actorId,
      assignmentId,
      newQueueNumber: Number(newQueueNumber),
      reason,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('supervisor:override', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/supervisor/hold', (req, res) => {
  try {
    const actorId = actorIdFromReq(req) ?? '';
    const { shoeId, queueStatus, reason } = req.body as {
      shoeId: string;
      queueStatus: ShoeQueueStatus;
      reason: string;
    };
    const snapshot = queueEngine.supervisorHoldRelease({
      actorId,
      shoeId,
      queueStatus,
      reason,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('supervisor:hold', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/supervisor/reassign', (req, res) => {
  try {
    const actorId = actorIdFromReq(req) ?? '';
    const { assignmentId, technicianId, reason } = req.body as {
      assignmentId: string;
      technicianId: string;
      reason?: string;
    };
    const snapshot = queueEngine.supervisorReassign({
      actorId,
      assignmentId,
      technicianId,
      reason,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('supervisor:reassign', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/owner/unlock', (req, res) => {
  try {
    const actorId = actorIdFromReq(req) ?? '';
    const { assignmentId, reason } = req.body as {
      assignmentId: string;
      reason?: string;
    };
    const snapshot = queueEngine.ownerUnlockQueueLock({
      actorId,
      assignmentId,
      reason,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('owner:unlock_queue', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/notifications/read', (req, res) => {
  try {
    const { notificationIds } = (req.body as { notificationIds?: string[] }) ?? {};
    const snapshot = queueEngine.markNotificationsRead(actorIdFromReq(req), notificationIds, 'QUEUE_DELTA');
    broadcastSnapshot('notifications:read', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/scan-alerts', (_req, res) => {
  try {
    const result = queueEngine.scanOverdueAndReminders('QUEUE_DELTA');
    if (result.createdCount > 0) {
      broadcastSnapshot('alerts:scan', result.snapshot);
    }
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/demo/load', (req, res) => {
  try {
    const forceOverwrite = Boolean((req.body as { forceOverwrite?: boolean } | undefined)?.forceOverwrite);
    const snapshot = queueEngine.loadDemoWorkshopData(actorIdFromReq(req), forceOverwrite);
    broadcastSnapshot('demo:loaded', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/demo/load-month', (req, res) => {
  try {
    const body = (req.body as { forceOverwrite?: boolean; days?: number } | undefined) ?? {};
    const result = queueEngine.loadFullMonthSimulationData(actorIdFromReq(req), {
      forceOverwrite: Boolean(body.forceOverwrite),
      days: typeof body.days === 'number' ? body.days : 30,
    });
    broadcastSnapshot('demo:month_loaded', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/demo/clear', (req, res) => {
  try {
    const snapshot = queueEngine.clearAllOperationalData(actorIdFromReq(req));
    broadcastSnapshot('demo:cleared', snapshot);
    void flushBackendPersistence('demo:cleared', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/backup/status', (req, res) => {
  try {
    res.json(queueEngine.getDatabasePersistenceInfo(actorIdFromReq(req)));
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/backup/create', (req, res) => {
  try {
    res.json(queueEngine.createManualBackupCheckpoint(actorIdFromReq(req)));
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/persistence/flush', async (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session) {
    res.status(401).json({ error: 'Sesi login diperlukan.', code: 'UNAUTHORIZED' });
    return;
  }
  try {
    const body = (req.body as { reason?: unknown; force?: unknown } | undefined) ?? {};
    const reason = typeof body.reason === 'string' ? body.reason.slice(0, 40) : 'client_flush';
    const result = await flushBackendPersistence(reason, {
      pushSupabase: true,
      localSafetySnapshot: Boolean(body.force),
      force: Boolean(body.force),
    });
    res.json({
      ok: true,
      ...result,
      flushedAt: Date.now(),
      containerLifecycle: getContainerLifecycleStatus(),
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/persistence/emergency-save', async (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session) {
    res.status(401).json({ error: 'Sesi login diperlukan.', code: 'UNAUTHORIZED' });
    return;
  }
  try {
    const body = (req.body as { reason?: unknown } | undefined) ?? {};
    const reason =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 40)
        : 'emergency_save';
    const result = await flushBackendPersistence(reason, {
      pushSupabase: true,
      localSafetySnapshot: true,
      force: true,
    });
    res.json({
      ok: true,
      ...result,
      savedAt: Date.now(),
      containerLifecycle: getContainerLifecycleStatus(),
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/backup/export', (req, res) => {
  try {
    const rawIncludePhotos = String(req.query.includePhotos ?? '').trim().toLowerCase();
    const includePhotos =
      rawIncludePhotos === 'true' || rawIncludePhotos === '1'
        ? true
        : rawIncludePhotos === 'false' || rawIncludePhotos === '0'
          ? false
          : undefined;
    const rawForceAll = String(req.query.forceAll ?? '').trim().toLowerCase();
    const forceAll = rawForceAll === 'true' || rawForceAll === '1';
    const rawMode = String(req.query.photoMode ?? '').trim().toUpperCase();
    const photoResolutionMode =
      rawMode === 'ALL_VARIANTS' || rawMode === 'ORIGINAL_ONLY' || rawMode === 'MEDIUM_COMPACT'
        ? rawMode
        : undefined;
    const backup = queueEngine.exportPortableBackup(actorIdFromReq(req), {
      includePhotos,
      photoResolutionMode,
      forceAll,
    });
    res.json(backup);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/backup/restore', (req, res) => {
  try {
    const session = (req as AuthenticatedRequest).authSession;
    const result = queueEngine.restorePortableBackupWithSession(actorIdFromReq(req), req.body);
    const ownerSessionFlag = Boolean(session?.isOwnerSession || result.sessionMember.role === 'OWNER');
    const resolvedOwnerId = ownerSessionFlag
      ? result.sessionMember.role === 'OWNER'
        ? result.sessionMember.id
        : (session?.ownerMemberId ?? null)
      : null;
    const token = createSessionToken(result.sessionMember, {
      isOwnerSession: ownerSessionFlag,
      ownerMemberId: resolvedOwnerId,
    });
    broadcastSnapshot('database:restored', result.snapshot);
    res.json({
      snapshot: result.snapshot,
      token,
      member: result.sessionMember,
      isOwnerSession: ownerSessionFlag,
      ownerMemberId: resolvedOwnerId,
      needsCloudRestore: queueEngine.getNeedsCloudRestore(),
      cloudRestoreMode: queueEngine.getCloudRestoreMode(),
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/backup/restore-append', (req, res) => {
  try {
    const snapshot = queueEngine.appendBackupPayloadSlice(actorIdFromReq(req), req.body);
    broadcastSnapshot('database:restored', snapshot);
    res.json({
      ok: true,
      snapshot,
      needsCloudRestore: queueEngine.getNeedsCloudRestore(),
      cloudRestoreMode: queueEngine.getCloudRestoreMode(),
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/backup/hydrate-production', (req, res) => {
  try {
    const result = queueEngine.hydrateProductionSliceFromCloud(actorIdFromReq(req), req.body);
    if (result.hydrated) {
      broadcastSnapshot('database:hydrated', result.snapshot);
    }
    res.json({
      hydrated: result.hydrated,
      cloudRestoreMode: result.cloudRestoreMode,
      needsCloudRestore: queueEngine.getNeedsCloudRestore(),
      snapshot: result.snapshot,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/backup/cloud-checked', (req, res) => {
  try {
    const body = (req.body as { cloudRevision?: number }) ?? {};
    queueEngine.markCloudRestoreResolved(actorIdFromReq(req), body.cloudRevision);
    res.json({
      ok: true,
      needsCloudRestore: queueEngine.getNeedsCloudRestore(),
      cloudRestoreMode: queueEngine.getCloudRestoreMode(),
      storageEpoch: queueEngine.getStorageEpoch(),
      cloudRevision: queueEngine.getCloudRevision(),
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/backup/supabase/status', async (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session) {
    res.status(401).json({ error: 'Sesi login diperlukan untuk melihat status backup Supabase.', code: 'UNAUTHORIZED' });
    return;
  }
  try {
    const status = await getSupabaseBackupStatus(WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID);
    res.json({ ...status, setupSql: SUPABASE_BACKUP_MIGRATION_SQL });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/backup/supabase/push', async (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session) {
    res.status(401).json({ error: 'Sesi login diperlukan untuk mencadangkan database ke Supabase.', code: 'UNAUTHORIZED' });
    return;
  }
  try {
    const { label } = (req.body as { label?: string } | undefined) ?? {};
    const bs = queueEngine.getResolvedBackupSettings();
    const includePhotos = bs.includeAllPhotos && bs.includePhotosInSupabase;
    let payload = queueEngine.exportPortableBackup(actorIdFromReq(req), {
      includePhotos,
      photoResolutionMode: bs.photoResolutionMode,
    });
    if (includePhotos && Buffer.byteLength(JSON.stringify(payload), 'utf8') > 24 * 1024 * 1024) {
      payload = queueEngine.exportSystemBackupPayload({ includePhotos: false });
    }
    const actor = payload.snapshot.members.find((m) => m.id === session.memberId);
    const pushRes = await pushSupabaseBackup({
      workshopId: WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID,
      label: typeof label === 'string' && label.trim() ? label.trim() : 'pre_update',
      appBuildTag: queueEngine.getAppBuildTag(),
      createdBy: actor?.displayName || session.role,
      payload,
    });
    if (!pushRes.ok) {
      res.status(pushRes.needsTableSetup ? 424 : 502).json({
        error: pushRes.error,
        needsTableSetup: Boolean(pushRes.needsTableSetup),
      });
      return;
    }
    lastSupabaseAutoSyncAt = Date.now();
    const status = await getSupabaseBackupStatus(WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID);
    res.json({
      backup: pushRes.backup,
      status: { ...status, setupSql: SUPABASE_BACKUP_MIGRATION_SQL },
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/backup/supabase/restore', async (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session) {
    res.status(401).json({ error: 'Sesi login diperlukan untuk memulihkan database dari Supabase.', code: 'UNAUTHORIZED' });
    return;
  }
  try {
    const { backupId } = (req.body as { backupId?: string } | undefined) ?? {};
    if (!backupId || typeof backupId !== 'string') {
      res.status(400).json({ error: 'ID backup Supabase wajib dipilih.' });
      return;
    }
    const fetched = await fetchSupabaseBackupById(WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID, backupId);
    if (!fetched.ok) {
      res.status(404).json({ error: fetched.error });
      return;
    }
    const snapshot = queueEngine.restorePortableBackup(actorIdFromReq(req), fetched.payload);
    broadcastSnapshot('database:restored', snapshot);
    res.json({ snapshot, summary: fetched.summary });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// =========================================================================
// SINGLE SOURCE OF TRUTH (SSOT) LIVE STORAGE (GOOGLE DRIVE 1-MIN + CLOUDFLARE + SQLITE WAL)
// =========================================================================

app.get('/api/ssot/status', (_req, res) => {
  try {
    const snapshot = queueEngine.getFullSnapshot();
    const status = getSsotLiveStorageStatus(snapshot);
    res.json({ status });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/ssot/sync-now', async (req, res) => {
  try {
    const { reason } = (req.body as { reason?: string } | undefined) ?? {};
    const safeReason = typeof reason === 'string' && reason.trim() ? reason.trim() : 'live_1min_autobackup';
    await flushBackendPersistence(safeReason, { pushSupabase: true });
    const hasDurable = queueEngine.hasDurableWorkshopData();
    const payload = hasDurable ? queueEngine.exportSystemBackupPayload() : null;
    const snapshot = queueEngine.getFullSnapshot();
    const status = getSsotLiveStorageStatus(snapshot);
    res.json({
      ok: true,
      hasDurableData: hasDurable,
      status,
      payload,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/ssot/pull-remote', async (req, res) => {
  try {
    const currentSnap = queueEngine.getFullSnapshot();
    const currentFreshness = queueEngine.getSnapshotFreshness();
    const candidates: Array<{
      source: 'REMOTE_ENDPOINT' | 'LOCAL_SSOT_MIRROR' | 'SUPABASE_BACKUP';
      freshness: SnapshotFreshnessMetrics;
      payload: unknown;
    }> = [];

    const tryAdd = (
      source: 'REMOTE_ENDPOINT' | 'LOCAL_SSOT_MIRROR' | 'SUPABASE_BACKUP',
      rawPayload: unknown,
      savedAtFallback?: number
    ) => {
      try {
        const normalized = queueEngine.normalizePortablePayload(rawPayload);
        const rawObj =
          rawPayload && typeof rawPayload === 'object' ? (rawPayload as Record<string, unknown>) : {};
        const freshness = computeSnapshotFreshness(
          normalized.snapshot as unknown as Record<string, unknown>,
          {
            stateVersion: Number(rawObj.stateVersion ?? normalized.snapshot.stateVersion ?? 0) || 0,
            cloudRevision: Number(rawObj.cloudRevision ?? normalized.snapshot.cloudRevision ?? 0) || 0,
            savedAt: Number(rawObj.syncedAt ?? rawObj.exportedAt ?? savedAtFallback ?? 0) || 0,
            explicitOperationalClearAt:
              Number(
                rawObj.explicitOperationalClearAt ??
                  normalized.snapshot.explicitOperationalClearAt ??
                  0
              ) || 0,
          }
        );
        const hasDurable =
          freshness.ordersCount > 0 ||
          freshness.durableFinanceCount > 0 ||
          freshness.customEmailsCount > 0 ||
          freshness.invitesCount > 0;
        if (hasDurable) {
          candidates.push({ source, freshness, payload: normalized });
        }
      } catch {
        // Ignore malformed payload
      }
    };

    const remoteRes = await pullSsotFromRemoteEndpoint(currentSnap);
    if (remoteRes.found && remoteRes.payload) {
      tryAdd('REMOTE_ENDPOINT', remoteRes.payload);
    }

    const localMirror = readLocalSsotMirror();
    if (
      localMirror.found &&
      localMirror.snapshot &&
      (localMirror.ordersCount > 0 || hasMirrorDurableStaffOrData(localMirror.snapshot))
    ) {
      tryAdd(
        'LOCAL_SSOT_MIRROR',
        {
          snapshot: localMirror.snapshot,
          stateVersion: localMirror.stateVersion,
          cloudRevision: localMirror.cloudRevision,
          syncedAt: localMirror.syncedAt ?? undefined,
        },
        localMirror.syncedAt ?? undefined
      );
    }

    if (isSupabaseBackupConfigured()) {
      const latest = await fetchLatestPopulatedSupabaseBackup(WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID);
      if (latest) {
        const createdMs = Date.parse(latest.summary.createdAt) || 0;
        tryAdd('SUPABASE_BACKUP', latest.payload, createdMs);
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => compareSnapshotFreshness(a.freshness, b.freshness));
      const best = candidates[0];
      const restored = isCandidateSnapshotFresher(currentFreshness, best.freshness)
        ? queueEngine.restorePortableBackup(actorIdFromReq(req), best.payload)
        : currentSnap;
      if (restored !== currentSnap) {
        writeLocalSsotMirror(restored, 'remote_ssot_pull');
        broadcastSnapshot('database:restored', restored);
      }
      const fullPayload = queueEngine.exportSystemBackupPayload();
      res.json({
        ok: true,
        source: best.source,
        payload: fullPayload,
        snapshot: restored,
        status: getSsotLiveStorageStatus(restored),
      });
      return;
    }

    res.status(404).json({
      error: remoteRes.error || 'Belum ada snapshot SSOT remote, Supabase, atau mirror lokal yang dapat dipulihkan.',
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/payroll/generate', (req, res) => {
  try {
    const { periodMonth } = req.body as { periodMonth: string };
    const result = queueEngine.generateMonthlyPayroll(actorIdFromReq(req), periodMonth);
    broadcastSnapshot('payroll:generated', result.snapshot);
    void flushBackendPersistence('payroll_generated', { pushSupabase: true });
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/payroll/payment', (req, res) => {
  try {
    const snapshot = queueEngine.recordPayrollPayment(actorIdFromReq(req), req.body);
    broadcastSnapshot('payroll:payment', snapshot);
    void flushBackendPersistence('payroll_payment_recorded', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/payroll/reset-period', (req, res) => {
  try {
    const { periodMonth } = (req.body as { periodMonth?: string }) ?? {};
    const snapshot = queueEngine.resetPeriodPayroll(actorIdFromReq(req), String(periodMonth ?? ''));
    broadcastSnapshot('payroll:period_reset', snapshot);
    void flushBackendPersistence('payroll_period_reset', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/payroll/earning/:id', (req, res) => {
  try {
    const { amountRp, reason } = (req.body as { amountRp?: number; reason?: string }) ?? {};
    const snapshot = queueEngine.updateTechnicianEarning(
      actorIdFromReq(req),
      req.params.id,
      Number(amountRp),
      reason
    );
    broadcastSnapshot('payroll:earning_updated', snapshot);
    void flushBackendPersistence('payroll_earning_updated', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/payroll/:id', (req, res) => {
  try {
    const body = (req.body as {
      grossEarningsRp?: number;
      adjustmentTotalRp?: number;
      stageCount?: number;
      totalPaidRp?: number;
      status?: PayrollStatus;
      reason?: string;
    }) ?? {};
    const snapshot = queueEngine.updatePayroll(actorIdFromReq(req), req.params.id, body);
    broadcastSnapshot('payroll:updated', snapshot);
    void flushBackendPersistence('payroll_updated', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/payroll/:id/reset', (req, res) => {
  try {
    const { mode } = (req.body as { mode?: 'RECALCULATE' | 'DELETE' }) ?? {};
    const safeMode = mode === 'DELETE' ? 'DELETE' : 'RECALCULATE';
    const snapshot = queueEngine.resetPayroll(actorIdFromReq(req), req.params.id, safeMode);
    broadcastSnapshot('payroll:reset', snapshot);
    void flushBackendPersistence('payroll_reset', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/archive/execute-reset', (req, res) => {
  try {
    const { batchId } = req.body as { batchId: string };
    const snapshot = queueEngine.executeArchiveReset(actorIdFromReq(req), batchId);
    broadcastSnapshot('archive:reset', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/ai-analysis', async (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session || session.role !== 'OWNER') {
    res.status(403).json({ error: 'Hanya Owner yang dapat mengakses analisis keuangan AI.' });
    return;
  }
  if (!checkAiRateLimit(session.memberId, res)) {
    return;
  }
  const { payload } = req.body as { payload?: string };
  if (!payload || typeof payload !== 'string' || !payload.trim()) {
    res.status(400).json({ error: 'Payload ringkasan keuangan tidak boleh kosong.' });
    return;
  }

  try {
    const result = await generateExecutiveFinancialNarrativeWithAi(payload);
    res.json({ text: result.text, modelUsed: result.modelUsed });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal menyusun analisis keuangan eksekutif.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/system-architecture/ai-research', async (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session) {
    res.status(401).json({ error: 'Sesi otentikasi diperlukan untuk mengakses riset arsitektur AI.' });
    return;
  }
  if (!checkAiRateLimit(session.memberId, res)) {
    return;
  }
  const { focusArea } = (req.body as { focusArea?: string }) ?? {};
  try {
    const snapshot = queueEngine.getFullSnapshot();
    const research = await generateSystemArchitectureAiBrief({
      snapshot,
      focusArea,
    });
    res.json(research);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal menyusun riset arsitektur dan alur kerja AI.';
    res.status(500).json({ error: message });
  }
});

// =========================================================================
// WHATSAPP BUSINESS AUTO-AGENT (META CLOUD API)
// =========================================================================

function resolveRequestOrigin(req: Request): string {
  const host = (req.header('x-forwarded-host') || req.header('host') || '').split(',')[0].trim();
  const proto = (req.header('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
  if (host) {
    lastKnownPublicOrigin = `${proto}://${host}`;
    return lastKnownPublicOrigin;
  }
  return lastKnownPublicOrigin || (process.env.VITE_SERVER_URL || 'https://reshoesbanjarbaru.ai.studio');
}

function requireManagerSession(req: Request, res: Response): SessionPayload | null {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session || (session.role !== 'OWNER' && session.role !== 'ADMIN' && !session.isOwnerSession)) {
    res.status(403).json({
      error: 'Akses ditolak: Pengaturan Agent WhatsApp Business khusus untuk Admin / Owner.',
      code: 'FORBIDDEN_MANAGER_ONLY',
    });
    return null;
  }
  return session;
}

const waDispatchInFlight = new Set<string>();
let waAutoScanRunning = false;

async function dispatchSingleOrderWhatsApp(params: {
  orderId: string;
  trackingBaseUrl?: string | null;
  forceResend?: boolean;
  dryRun?: boolean;
  actorId?: string | null;
  actorName?: string | null;
}): Promise<{
  orderId: string;
  orderNumber: string;
  outcome: 'SENT' | 'DRY_RUN' | 'SKIPPED_ALREADY_SENT' | 'SKIPPED_INVALID_PHONE' | 'SKIPPED_UNCONFIGURED' | 'FAILED';
  errorMessage?: string | null;
  providerMessageId?: string | null;
}> {
  const payload = queueEngine.buildOrderWhatsAppPayload(params.orderId, params.trackingBaseUrl);
  if (!payload) {
    return {
      orderId: params.orderId,
      orderNumber: params.orderId,
      outcome: 'FAILED',
      errorMessage: 'Order tidak ditemukan.',
    };
  }
  if (payload.alreadySent && !params.forceResend && !params.dryRun) {
    return {
      orderId: payload.order.id,
      orderNumber: payload.order.orderNumber,
      outcome: 'SKIPPED_ALREADY_SENT',
    };
  }
  if (!payload.normalizedPhone) {
    return {
      orderId: payload.order.id,
      orderNumber: payload.order.orderNumber,
      outcome: 'SKIPPED_INVALID_PHONE',
      errorMessage: `Nomor WhatsApp pelanggan tidak valid (${payload.recipientPhone || 'kosong'}).`,
    };
  }
  if (params.dryRun) {
    return {
      orderId: payload.order.id,
      orderNumber: payload.order.orderNumber,
      outcome: 'DRY_RUN',
    };
  }
  if (waDispatchInFlight.has(payload.order.id)) {
    return {
      orderId: payload.order.id,
      orderNumber: payload.order.orderNumber,
      outcome: 'SKIPPED_ALREADY_SENT',
    };
  }

  waDispatchInFlight.add(payload.order.id);
  try {
    const sendRes = await sendWhatsAppCloudMessage({
      toPhone: payload.normalizedPhone,
      bodyText: payload.messageBody,
      orderNumber: payload.order.orderNumber,
      customerName: payload.customerName,
      billingSummary: payload.billingSummary,
      trackingUrl: payload.trackingUrl,
      config: payload.config,
    });

    const mappedStatus =
      sendRes.outcome === 'SENT'
        ? 'SENT_AUTO'
        : sendRes.outcome === 'SKIPPED_UNCONFIGURED'
          ? 'SKIPPED_UNCONFIGURED'
          : 'FAILED_AUTO';

    const recorded = queueEngine.recordAutoWhatsAppAttempt({
      orderId: payload.order.id,
      orderNumber: payload.order.orderNumber,
      recipientPhone: payload.normalizedPhone,
      messageBody: payload.messageBody,
      status: mappedStatus,
      providerMessageId: sendRes.providerMessageId,
      providerStatus: sendRes.providerStatus,
      errorMessage: sendRes.errorMessage,
      isResend: Boolean(params.forceResend),
      actorId: params.actorId,
      actorName: params.actorName,
    });
    broadcastSnapshot('whatsapp:agent_updated', recorded.snapshot);

    return {
      orderId: payload.order.id,
      orderNumber: payload.order.orderNumber,
      outcome: sendRes.outcome,
      errorMessage: sendRes.errorMessage,
      providerMessageId: sendRes.providerMessageId,
    };
  } finally {
    waDispatchInFlight.delete(payload.order.id);
  }
}

function triggerWhatsAppAgentDispatchAsync(_reason: string, trackingBaseUrl?: string | null): void {
  const cfg = queueEngine.getWhatsAppAgentConfig();
  if (!cfg.enabled || !cfg.autoSendOnAllCompleted) return;
  if (waAutoScanRunning) return;
  waAutoScanRunning = true;
  setImmediate(async () => {
    try {
      const candidateIds = queueEngine.getWhatsAppAgentCandidateOrderIds(false);
      for (const orderId of candidateIds) {
        await dispatchSingleOrderWhatsApp({
          orderId,
          trackingBaseUrl,
          forceResend: false,
          actorId: 'wa_business_agent',
          actorName: 'Agent WA Business',
        });
      }
    } catch (err) {
      console.error('[WA-Agent] Auto dispatch error:', err instanceof Error ? err.message : err);
    } finally {
      waAutoScanRunning = false;
    }
  });
}

app.get('/api/whatsapp-agent/status', (req, res) => {
  const session = requireManagerSession(req, res);
  if (!session) return;
  try {
    const overview = queueEngine.getWhatsAppAgentOverview(
      actorIdFromReq(req),
      resolveRequestOrigin(req),
    );
    res.json({
      ...overview,
      env: getWhatsAppAgentEnvStatus(),
      webhookPath: '/api/webhooks/whatsapp',
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.put('/api/whatsapp-agent/config', (req, res) => {
  const session = requireManagerSession(req, res);
  if (!session) return;
  try {
    const body = (req.body as Record<string, unknown>) ?? {};
    const { config, snapshot } = queueEngine.updateWhatsAppAgentConfig(actorIdFromReq(req), {
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      autoSendOnAllCompleted:
        typeof body.autoSendOnAllCompleted === 'boolean' ? body.autoSendOnAllCompleted : undefined,
      autoReplyInbound:
        typeof body.autoReplyInbound === 'boolean' ? body.autoReplyInbound : undefined,
      sendToPartners: typeof body.sendToPartners === 'boolean' ? body.sendToPartners : undefined,
      templateKey: typeof body.templateKey === 'string' ? (body.templateKey as WhatsAppTemplateKey) : undefined,
      useMetaTemplate: typeof body.useMetaTemplate === 'boolean' ? body.useMetaTemplate : undefined,
      metaTemplateName: typeof body.metaTemplateName === 'string' ? body.metaTemplateName : undefined,
      metaTemplateLanguage:
        typeof body.metaTemplateLanguage === 'string' ? body.metaTemplateLanguage : undefined,
      shopNameOverride: typeof body.shopNameOverride === 'string' ? body.shopNameOverride : undefined,
    });
    broadcastSnapshot('whatsapp:agent_updated', snapshot);
    res.json({
      config,
      env: getWhatsAppAgentEnvStatus(),
      snapshot,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/partners/:id/portal-link', (req, res) => {
  const session = requireManagerSession(req, res);
  if (!session) return;
  try {
    const partnerId = String(req.params.id || '').trim();
    const exists = queueEngine.getPublicPartnerPortal(partnerId);
    if (!exists) {
      res.status(404).json({ error: 'Mitra tidak ditemukan.' });
      return;
    }
    const token = createPartnerPortalToken(partnerId, SESSION_SECRET);
    const origin = resolveRequestOrigin(req);
    res.json({
      partnerId,
      partnerName: exists.partnerName,
      url: `${origin}/?partner_portal=${encodeURIComponent(token)}`,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/whatsapp-agent/dispatch', async (req, res) => {
  const session = requireManagerSession(req, res);
  if (!session) return;
  try {
    const { orderId, forceResend, dryRun } = (req.body as {
      orderId?: string;
      forceResend?: boolean;
      dryRun?: boolean;
    }) ?? {};
    const origin = resolveRequestOrigin(req);
    const actorId = actorIdFromReq(req) ?? session.memberId;
    const actorRow = queueEngine
      .getFullSnapshot()
      .members.find((m) => m.id === actorId);
    const actorName = actorRow?.displayName || 'Admin';

    const targetIds =
      typeof orderId === 'string' && orderId.trim()
        ? [orderId.trim()]
        : queueEngine.getWhatsAppAgentCandidateOrderIds(true);

    const results = [];
    for (const id of targetIds) {
      results.push(
        await dispatchSingleOrderWhatsApp({
          orderId: id,
          trackingBaseUrl: origin,
          forceResend: Boolean(forceResend),
          dryRun: Boolean(dryRun),
          actorId,
          actorName,
        }),
      );
    }

    const overview = queueEngine.getWhatsAppAgentOverview(actorId, origin);
    res.json({
      results,
      status: {
        ...overview,
        env: getWhatsAppAgentEnvStatus(),
        webhookPath: '/api/webhooks/whatsapp',
      },
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// =========================================================================
// STRICTLY OWNER-ONLY BUSINESS INTELLIGENCE & OPERATIONAL ECOSYSTEM APIS
// =========================================================================

function requireOwnerSession(req: Request, res: Response): SessionPayload | null {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session || session.role !== 'OWNER') {
    res.status(403).json({
      error: 'Akses ditolak: Modul Business Intelligence & Command Center khusus untuk Owner.',
      code: 'FORBIDDEN_OWNER_ONLY',
    });
    return null;
  }
  return session;
}

const aiRateLimitWindow = new Map<string, { count: number; resetAt: number }>();

function checkAiRateLimit(actorKey: string, res: Response): boolean {
  const now = Date.now();
  const bucket = aiRateLimitWindow.get(actorKey);
  if (!bucket || bucket.resetAt <= now) {
    aiRateLimitWindow.set(actorKey, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= 25) {
    res.status(429).json({ error: 'Batas permintaan AI per menit tercapai. Tunggu sebentar lalu coba lagi.' });
    return false;
  }
  bucket.count += 1;
  return true;
}

app.get('/api/owner/bi/overview', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const rawFilter = typeof req.query.periodFilter === 'string' ? req.query.periodFilter : 'THIS_MONTH';
    const validFilters: FinancialPeriodFilter[] = [
      'TODAY',
      'YESTERDAY',
      'THIS_WEEK',
      'THIS_MONTH',
      'LAST_MONTH',
      'THIS_QUARTER',
      'THIS_YEAR',
      'CUSTOM',
    ];
    const periodFilter: FinancialPeriodFilter = validFilters.includes(rawFilter as FinancialPeriodFilter)
      ? (rawFilter as FinancialPeriodFilter)
      : 'THIS_MONTH';
    const customStartMillis = req.query.customStartMillis ? Number(req.query.customStartMillis) : undefined;
    const customEndMillis = req.query.customEndMillis ? Number(req.query.customEndMillis) : undefined;
    const horizonDays = req.query.horizonDays === '90' ? 90 : req.query.horizonDays === '7' ? 7 : 30;

    const snap = queueEngine.getFullSnapshot();
    const analytics = computeFullAnalytics({
      orders: snap.orders,
      shoes: snap.shoes,
      earnings: snap.earnings,
      operatingExpenses: snap.operatingExpenses,
      otherEntries: snap.otherFinancialEntries,
      qcInspections: snap.qcInspections,
      inventoryItems: snap.inventoryItems,
      target: snap.ownerTarget,
      filter: periodFilter,
      customStartMillis,
      customEndMillis,
    });
    const cashFlow = computeCashFlowSummary({
      window: analytics.window,
      cashAccounts: snap.cashAccounts,
      cashTransactions: snap.cashTransactions,
      paymentTransactions: snap.paymentTransactions,
      payrollPayments: snap.payrollPayments,
      operatingExpenses: snap.operatingExpenses,
      inventoryMovements: snap.inventoryMovements,
      otherFinancialEntries: snap.otherFinancialEntries,
    });
    const bep = computeBreakEvenAnalysis({
      analytics,
      operatingExpenses: snap.operatingExpenses,
    });
    const budgetVariances = computeBudgetVariances({
      budgets: snap.financialBudgets,
      revisions: snap.budgetRevisions,
      analytics,
      operatingExpenses: snap.operatingExpenses,
    });
    const activeTechniciansCount = snap.technicians.filter((t) => t.active).length;
    const forecast = computeFinancialForecast({
      horizonDays,
      orders: snap.orders,
      shoes: snap.shoes,
      operatingExpenses: snap.operatingExpenses,
      activeTechniciansCount,
      capacityConfig: snap.capacityConfig,
    });
    const capacity = computeCapacityPlanning({
      technicians: snap.technicians,
      assignments: snap.assignments,
      shoes: snap.shoes,
      templates: snap.templates,
      capacityConfig: snap.capacityConfig,
    });
    const techScores = computeTechnicianPerformanceScores({
      technicians: snap.technicians,
      assignments: snap.assignments,
      qcInspections: snap.qcInspections,
      reworkRecords: snap.reworkRecords,
      holdRequests: snap.holdRequests,
      weights: snap.techScoreWeights,
      window: analytics.window,
    });
    const materialEfficiency = computeMaterialEfficiency({
      recipes: snap.serviceMaterialRecipes,
      consumptionRecords: snap.materialConsumptionRecords,
      inventoryItems: snap.inventoryItems,
      activeCatalogCount: snap.catalogItems.filter((c) => c.active).length,
      window: analytics.window,
    });
    const sopCompliance = computeSopCompliance({
      templates: snap.sopTemplates,
      executions: snap.sopExecutionRecords,
      window: analytics.window,
    });
    const deliveryPerformance = computeDeliveryPerformance({
      deliveries: snap.deliveryJobs,
      window: analytics.window,
    });
    const loyaltySummary = computeLoyaltySummary({
      config: snap.loyaltyConfig,
      memberships: snap.customerMemberships,
      transactions: snap.loyaltyTransactions,
      window: analytics.window,
    });
    const clvSummary = computeCustomerLifetimeValues({
      customers: snap.customers,
      orders: snap.orders,
      shoes: snap.shoes,
    });
    const feedbackSummary = computeFeedbackSummary(snap.customerFeedback);
    const referralSummary = computeReferralSummary(snap.referralRecords);
    const demandForecast = computeDemandForecast({
      shoes: snap.shoes,
      activeTechniciansCount,
      capacityConfig: snap.capacityConfig,
    });

    res.json({
      biSecurityModel: 'STRICT_OWNER_ONLY',
      generatedAt: Date.now(),
      analytics,
      cashFlow,
      bep,
      budgetVariances,
      forecast,
      capacity,
      techScores,
      materialEfficiency,
      sopCompliance,
      deliveryPerformance,
      loyaltySummary,
      clvSummary,
      feedbackSummary,
      referralSummary,
      demandForecast,
      openAnomaliesCount: snap.anomalyAlerts.filter((a) => a.status === 'OPEN' || a.status === 'INVESTIGATING').length,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// Atomic OPEX & Non-Operational Financial Endpoints (Owner / Admin / QC Managers)
app.post('/api/owner/opex', (req, res) => {
  try {
    const result = queueEngine.upsertOperatingExpense(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('opex:saved', result.snapshot);
    void flushBackendPersistence('opex_saved', { pushSupabase: true });
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/owner/opex/:id/status', (req, res) => {
  try {
    const { status } = (req.body ?? {}) as { status: import('./src/types/models').OpexStatus };
    const snapshot = queueEngine.updateOperatingExpenseStatus(actorIdFromReq(req), req.params.id, status);
    broadcastSnapshot('opex:status_updated', snapshot);
    void flushBackendPersistence('opex_status_updated', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.delete('/api/owner/opex/:id', (req, res) => {
  try {
    const result = queueEngine.deleteOperatingExpense(actorIdFromReq(req), req.params.id);
    broadcastSnapshot('opex:deleted', result.snapshot);
    void flushBackendPersistence('opex_deleted', { pushSupabase: true });
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/other-financial', (req, res) => {
  try {
    const result = queueEngine.upsertOtherFinancialEntry(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('other_fin:saved', result.snapshot);
    void flushBackendPersistence('other_fin_saved', { pushSupabase: true });
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.delete('/api/owner/other-financial/:id', (req, res) => {
  try {
    const result = queueEngine.deleteOtherFinancialEntry(actorIdFromReq(req), req.params.id);
    broadcastSnapshot('other_fin:deleted', result.snapshot);
    void flushBackendPersistence('other_fin_deleted', { pushSupabase: true });
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/cash-accounts', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.upsertCashAccount(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:cash_account', snapshot);
    void flushBackendPersistence('bi_cash_account_saved', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/cash-transactions', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.recordCashTransaction(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:cash_tx', snapshot);
    void flushBackendPersistence('bi_cash_tx_saved', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/budgets', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.createFinancialBudget(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:budget_created', snapshot);
    void flushBackendPersistence('bi_budget_created', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/budgets/:id/approve', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const { lock } = (req.body || {}) as { lock?: boolean };
    const snapshot = queueEngine.approveFinancialBudget(actorIdFromReq(req), req.params.id, lock !== false);
    broadcastSnapshot('bi:budget_approved', snapshot);
    void flushBackendPersistence('bi_budget_approved', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/budgets/:id/revise', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.reviseFinancialBudget(actorIdFromReq(req), req.params.id, req.body);
    broadcastSnapshot('bi:budget_revised', snapshot);
    void flushBackendPersistence('bi_budget_revised', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.put('/api/owner/bi/tech-weights', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.updateTechScoreWeights(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:tech_weights', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.put('/api/owner/bi/capacity-config', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.updateCapacityConfig(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:capacity_config', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/bom-recipes', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.upsertBomRecipe(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:bom_recipe', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.delete('/api/owner/bi/bom-recipes/:id', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.deleteBomRecipe(actorIdFromReq(req), req.params.id);
    broadcastSnapshot('bi:bom_recipe_deleted', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/material-consumption/:id/reverse', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const { reason } = (req.body || {}) as { reason: string };
    const snapshot = queueEngine.reverseMaterialConsumption(actorIdFromReq(req), req.params.id, reason);
    broadcastSnapshot('bi:bom_reversed', snapshot);
    void flushBackendPersistence('bi_bom_reversed', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/owner/bi/material-consumption/:id/actual', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const { actualQty, notes } = (req.body || {}) as { actualQty: number; notes?: string };
    const snapshot = queueEngine.adjustMaterialConsumptionActual(actorIdFromReq(req), req.params.id, {
      actualQty,
      notes,
    });
    broadcastSnapshot('bi:bom_actual_adjusted', snapshot);
    void flushBackendPersistence('bi_bom_actual_adjusted', { pushSupabase: true });
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/sop-templates', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.upsertSopTemplate(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:sop_template', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/sop-executions', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.recordSopExecution(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:sop_execution', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/sop-executions/:id/verify', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.verifySopExecutionQc(actorIdFromReq(req), req.params.id);
    broadcastSnapshot('bi:sop_verified', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/deliveries', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.createDeliveryJob(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:delivery_created', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/owner/bi/deliveries/:id/status', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.updateDeliveryJobStatus(actorIdFromReq(req), req.params.id, req.body);
    broadcastSnapshot('bi:delivery_status', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.put('/api/owner/bi/loyalty-config', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.updateLoyaltyConfig(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:loyalty_config', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/loyalty/points', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.adjustOrRedeemLoyaltyPoints(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:loyalty_points', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/feedback', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.createCustomerFeedback(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:feedback_created', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/owner/bi/feedback/:id', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.moderateCustomerFeedback(actorIdFromReq(req), req.params.id, req.body);
    broadcastSnapshot('bi:feedback_moderated', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/referrals', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.createReferralRecord(actorIdFromReq(req), req.body);
    broadcastSnapshot('bi:referral_created', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/referrals/:id/decision', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const { action, reason } = (req.body || {}) as { action: 'REWARD' | 'REJECT'; reason?: string };
    const snapshot = queueEngine.rewardOrRejectReferral(actorIdFromReq(req), req.params.id, action, reason);
    broadcastSnapshot('bi:referral_decided', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/anomalies/scan', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.scanAndStoreAnomalies(actorIdFromReq(req));
    broadcastSnapshot('bi:anomalies_scanned', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/owner/bi/anomalies/:id', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.updateAnomalyStatus(actorIdFromReq(req), req.params.id, req.body);
    broadcastSnapshot('bi:anomaly_updated', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/copilot', async (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  if (!checkAiRateLimit(session.memberId, res)) return;
  try {
    const { question, periodFilter = 'THIS_MONTH', customStartMillis, customEndMillis } = (req.body || {}) as {
      question?: string;
      periodFilter?: FinancialPeriodFilter;
      customStartMillis?: number;
      customEndMillis?: number;
    };
    const cleanedQuestion = (question || '').trim();
    if (!cleanedQuestion || cleanedQuestion.length > 1000) {
      res.status(400).json({ error: 'Pertanyaan Copilot wajib diisi (maks 1000 karakter).' });
      return;
    }

    const snap = queueEngine.getFullSnapshot();
    const analytics = computeFullAnalytics({
      orders: snap.orders,
      shoes: snap.shoes,
      earnings: snap.earnings,
      operatingExpenses: snap.operatingExpenses,
      otherEntries: snap.otherFinancialEntries,
      qcInspections: snap.qcInspections,
      inventoryItems: snap.inventoryItems,
      target: snap.ownerTarget,
      filter: periodFilter,
      customStartMillis,
      customEndMillis,
    });
    const cashFlow = computeCashFlowSummary({
      window: analytics.window,
      cashAccounts: snap.cashAccounts,
      cashTransactions: snap.cashTransactions,
      paymentTransactions: snap.paymentTransactions,
      payrollPayments: snap.payrollPayments,
      operatingExpenses: snap.operatingExpenses,
      inventoryMovements: snap.inventoryMovements,
      otherFinancialEntries: snap.otherFinancialEntries,
    });
    const bep = computeBreakEvenAnalysis({
      analytics,
      operatingExpenses: snap.operatingExpenses,
    });
    const capacity = computeCapacityPlanning({
      technicians: snap.technicians,
      assignments: snap.assignments,
      shoes: snap.shoes,
      templates: snap.templates,
      capacityConfig: snap.capacityConfig,
    });
    const clv = computeCustomerLifetimeValues({
      customers: snap.customers,
      orders: snap.orders,
      shoes: snap.shoes,
    });
    const demand = computeDemandForecast({
      shoes: snap.shoes,
      activeTechniciansCount: capacity.activeTechsCount,
      capacityConfig: snap.capacityConfig,
    });

    const result = await runOwnerBusinessCopilot({
      question: cleanedQuestion,
      context: {
        periodLabel: analytics.window.label,
        recognizedRevenueRp: analytics.current.recognizedRevenueRp,
        directCostsRp: analytics.current.totalDirectCostsRp,
        operatingExpensesRp: analytics.current.totalOpexRp,
        netProfitRp: analytics.current.netProfitRp,
        netProfitMarginPct: analytics.current.netProfitMarginPct,
        closingCashRp: cashFlow.closingCashRp,
        netCashFlowRp: cashFlow.netCashFlowRp,
        cashRunwayDays: cashFlow.cashRunwayDays,
        bepRevenueRp: bep.bepRevenueRp,
        bepReached: bep.bepReached,
        openAnomaliesCount: snap.anomalyAlerts.filter((a) => a.status === 'OPEN' || a.status === 'INVESTIGATING').length,
        activeTechsCount: capacity.activeTechsCount,
        wipTotalStages: capacity.wipTotalStages,
        utilizationPct: capacity.utilizationPct,
        loyaltyMembersCount: snap.customerMemberships.length,
        avgClvRp: clv.avgHistoricalClvRp,
        next30dPredictedPairs: demand.next30dTotalPairs,
      },
    });
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/bi/shoe-assessment', async (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  if (!checkAiRateLimit(session.memberId, res)) return;
  try {
    const { imageDataUrl, brandHint, notes, orderId, shoeId } = (req.body || {}) as {
      imageDataUrl?: string;
      brandHint?: string;
      notes?: string;
      orderId?: string | null;
      shoeId?: string | null;
    };
    if (!imageDataUrl || typeof imageDataUrl !== 'string') {
      res.status(400).json({ error: 'Foto sepatu wajib dilampirkan untuk analisa AI.' });
      return;
    }
    const snap = queueEngine.getFullSnapshot();
    const assessment = await assessShoeConditionWithAi({
      imageDataUrl,
      brandHint: brandHint || '',
      notes,
      catalogItems: snap.catalogItems,
      orderId,
      shoeId,
    });
    const nextSnapshot = queueEngine.saveAiShoeAssessment(actorIdFromReq(req), assessment);
    broadcastSnapshot('bi:shoe_assessment', nextSnapshot);
    res.json({ assessment, snapshot: nextSnapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/owner/bi/shoe-assessment/:id/approve', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.approveAiShoeAssessment(actorIdFromReq(req), req.params.id, req.body);
    broadcastSnapshot('bi:shoe_assessment_approved', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// =========================================================================
// RESHOES AI MARKETING INTELLIGENCE AGENT APIS (STRICTLY OWNER-ONLY)
// =========================================================================

function parsePeriodFilterParam(raw: unknown): FinancialPeriodFilter {
  const valid: FinancialPeriodFilter[] = [
    'TODAY',
    'YESTERDAY',
    'THIS_WEEK',
    'THIS_MONTH',
    'LAST_MONTH',
    'THIS_QUARTER',
    'THIS_YEAR',
    'CUSTOM',
  ];
  return typeof raw === 'string' && valid.includes(raw as FinancialPeriodFilter)
    ? (raw as FinancialPeriodFilter)
    : 'THIS_MONTH';
}

app.get('/api/owner/marketing/overview', (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  try {
    const periodFilter = parsePeriodFilterParam(req.query.periodFilter);
    const customStartMillis = req.query.customStartMillis ? Number(req.query.customStartMillis) : undefined;
    const customEndMillis = req.query.customEndMillis ? Number(req.query.customEndMillis) : undefined;
    const settings = queueEngine.getMarketingAgentSettings(session.memberId);
    const snap = queueEngine.getFullSnapshot();
    const internal = collectInternalMarketingData(snap, settings, {
      periodFilter,
      customStartMillis,
      customEndMillis,
    });
    const webStatus = defaultWebResearchProvider.getStatus(settings);
    res.json({
      internal,
      webStatus,
      settings,
      reports: snap.marketingReports,
      insights: snap.marketingInsights,
      recommendations: snap.marketingRecommendations,
      campaigns: snap.marketingCampaigns,
      experiments: snap.marketingExperiments,
      jobs: snap.marketingResearchJobs,
      sources: snap.marketingResearchSources,
      logs: snap.marketingAgentLogs,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/owner/marketing/transactions', (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  try {
    const periodFilter = parsePeriodFilterParam(req.query.periodFilter);
    const settings = queueEngine.getMarketingAgentSettings(session.memberId);
    const internal = collectInternalMarketingData(queueEngine.getFullSnapshot(), settings, { periodFilter });
    res.json({
      periodLabel: internal.periodLabel,
      dataCoverage: internal.dataCoverage,
      transactionsAndRevenue: internal.transactionsAndRevenue,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/owner/marketing/customers/segments', (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  try {
    const periodFilter = parsePeriodFilterParam(req.query.periodFilter);
    const settings = queueEngine.getMarketingAgentSettings(session.memberId);
    const internal = collectInternalMarketingData(queueEngine.getFullSnapshot(), settings, { periodFilter });
    res.json({
      periodLabel: internal.periodLabel,
      piiMaskingApplied: internal.piiMaskingApplied,
      customerSegments: internal.customerSegments,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/owner/marketing/services/performance', (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  try {
    const periodFilter = parsePeriodFilterParam(req.query.periodFilter);
    const settings = queueEngine.getMarketingAgentSettings(session.memberId);
    const internal = collectInternalMarketingData(queueEngine.getFullSnapshot(), settings, { periodFilter });
    res.json({
      periodLabel: internal.periodLabel,
      servicesPerformance: internal.servicesPerformance,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/owner/marketing/campaigns', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snap = queueEngine.getFullSnapshot();
    res.json({
      campaigns: snap.marketingCampaigns,
      experiments: snap.marketingExperiments,
      recommendations: snap.marketingRecommendations,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/owner/marketing/reviews', (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  try {
    const periodFilter = parsePeriodFilterParam(req.query.periodFilter);
    const settings = queueEngine.getMarketingAgentSettings(session.memberId);
    const internal = collectInternalMarketingData(queueEngine.getFullSnapshot(), settings, { periodFilter });
    res.json({
      periodLabel: internal.periodLabel,
      reviewsAndFeedback: internal.reviewsAndFeedback,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/owner/marketing/inventory', (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  try {
    const periodFilter = parsePeriodFilterParam(req.query.periodFilter);
    const settings = queueEngine.getMarketingAgentSettings(session.memberId);
    const internal = collectInternalMarketingData(queueEngine.getFullSnapshot(), settings, { periodFilter });
    res.json({
      periodLabel: internal.periodLabel,
      inventoryReadiness: internal.inventoryReadiness,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/owner/marketing/capacity', (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  try {
    const periodFilter = parsePeriodFilterParam(req.query.periodFilter);
    const settings = queueEngine.getMarketingAgentSettings(session.memberId);
    const internal = collectInternalMarketingData(queueEngine.getFullSnapshot(), settings, { periodFilter });
    res.json({
      periodLabel: internal.periodLabel,
      capacityAndOperations: internal.capacityAndOperations,
      triggers: internal.triggers,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/owner/marketing/status', (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  try {
    const settings = queueEngine.getMarketingAgentSettings(session.memberId);
    const snap = queueEngine.getFullSnapshot();
    const internal = collectInternalMarketingData(snap, settings);
    const webStatus = defaultWebResearchProvider.getStatus(settings);
    res.json({
      settings,
      webStatus,
      dataCoverage: internal.dataCoverage,
      activeTriggersCount: internal.triggers.length,
      lastJob: snap.marketingResearchJobs[0] ?? null,
      lastReport: snap.marketingReports[0] ?? null,
      logs: snap.marketingAgentLogs.slice(0, 30),
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/marketing/research/run', async (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  if (!checkAiRateLimit(session.memberId, res)) return;
  try {
    const body = (req.body || {}) as {
      focusTopic?: string;
      queryText?: string;
      jobType?: MarketingJobType;
      includeWebResearch?: boolean;
      periodFilter?: FinancialPeriodFilter;
    };
    const snap = queueEngine.getFullSnapshot();
    const actor = snap.members.find((m) => m.id === session.memberId);
    const result = await runMarketingResearchAnalysis({
      engine: queueEngine,
      actorId: session.memberId,
      actorName: actor?.displayName || 'Owner ReShoes',
      focusTopic: body.focusTopic,
      queryText: body.queryText,
      jobType: body.jobType ?? 'MANUAL_QUERY',
      includeWebResearch: body.includeWebResearch,
      periodFilter: parsePeriodFilterParam(body.periodFilter),
    });
    if (!result.deduplicated) {
      broadcastSnapshot('marketing:research_completed', result.snapshot);
    }
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/marketing/triggers/scan', (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  try {
    const periodFilter = parsePeriodFilterParam((req.body as { periodFilter?: FinancialPeriodFilter } | undefined)?.periodFilter);
    const settings = queueEngine.getMarketingAgentSettings(session.memberId);
    const internal = collectInternalMarketingData(queueEngine.getFullSnapshot(), settings, { periodFilter });
    const snapshot = queueEngine.appendMarketingLog(session.memberId, {
      jobId: null,
      action: 'MKT_TRIGGER_SCAN',
      status: 'SUCCESS',
      message: `Scan sinyal event marketing selesai (${internal.triggers.length} pemicu aktif terdeteksi).`,
    });
    broadcastSnapshot('marketing:triggers_scanned', snapshot);
    res.json({ triggers: internal.triggers, snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/marketing/sources/verify', async (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  if (!checkAiRateLimit(session.memberId, res)) return;
  try {
    const body = (req.body || {}) as { url?: string; sourceId?: string; jobId?: string };
    const rawUrl = String(body.url || '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'URL sumber wajib diisi untuk verifikasi.' });
      return;
    }
    const settings = queueEngine.getMarketingAgentSettings(session.memberId);
    const openResult = await defaultWebResearchProvider.open(rawUrl, settings);
    const snap = queueEngine.getFullSnapshot();
    const existing = body.sourceId
      ? snap.marketingResearchSources.find((s) => s.id === body.sourceId)
      : snap.marketingResearchSources.find((s) => s.url === openResult.url);

    const sourceRecord: MarketingResearchSource = existing
      ? {
          ...existing,
          title: openResult.ok ? openResult.title : existing.title,
          domain: openResult.domain ?? existing.domain ?? null,
          snippet: openResult.ok ? openResult.excerpt.slice(0, 400) : existing.snippet,
        }
      : {
          id: generateId('msrc'),
          jobId: body.jobId || snap.marketingResearchJobs[0]?.id || 'manual_verify',
          sourceType: 'WEB_URL',
          title: openResult.title,
          url: openResult.url,
          domain: openResult.domain,
          snippet: openResult.excerpt.slice(0, 400) || openResult.errorMessage || 'Verifikasi URL manual oleh Owner.',
          accessedAt: openResult.accessedAt,
          verificationStatus: openResult.verificationStatus,
          trustTier: 'GENERAL_WEB',
          relevanceNotes: openResult.errorMessage ?? 'Diverifikasi langsung melalui konektor aman (SSRF Guard).',
        };

    const nextSnapshot = queueEngine.recordMarketingSourceVerification(
      session.memberId,
      sourceRecord,
      openResult.verificationStatus,
      openResult.errorMessage ?? 'Diverifikasi langsung oleh Owner (HTTP 200 OK).'
    );
    broadcastSnapshot('marketing:source_verified', nextSnapshot);
    res.json({ openResult, snapshot: nextSnapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/owner/marketing/recommendations/:id', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.decideMarketingRecommendation(actorIdFromReq(req), req.params.id, req.body);
    broadcastSnapshot('marketing:rec_updated', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/marketing/campaigns', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.upsertMarketingCampaign(actorIdFromReq(req), req.body);
    broadcastSnapshot('marketing:campaign_saved', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/owner/marketing/campaigns/:id', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.upsertMarketingCampaign(actorIdFromReq(req), { ...req.body, id: req.params.id });
    broadcastSnapshot('marketing:campaign_saved', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/marketing/experiments', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.upsertMarketingExperiment(actorIdFromReq(req), req.body);
    broadcastSnapshot('marketing:experiment_saved', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/owner/marketing/experiments/:id', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.upsertMarketingExperiment(actorIdFromReq(req), { ...req.body, id: req.params.id });
    broadcastSnapshot('marketing:experiment_saved', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.put('/api/owner/marketing/settings', (req, res) => {
  if (!requireOwnerSession(req, res)) return;
  try {
    const snapshot = queueEngine.updateMarketingAgentSettings(actorIdFromReq(req), req.body);
    broadcastSnapshot('marketing:settings_updated', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/owner/marketing/economic-framework/latest', (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  try {
    const reports = queueEngine.getMarketingEconomicAnalyses(session.memberId);
    res.json({ reports });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/marketing/economic-framework/run', async (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  if (!checkAiRateLimit(session.memberId, res)) return;
  try {
    const body = (req.body || {}) as {
      periodFilter?: FinancialPeriodFilter;
      regionFocus?: string;
      economicFocus?: string;
      customBrief?: string;
    };
    const snap = queueEngine.getFullSnapshot();
    const actor = snap.members.find((m) => m.id === session.memberId);
    const result = await runEconomicAndFrameworkResearch({
      engine: queueEngine,
      actorId: session.memberId,
      actorName: actor?.displayName || 'Owner ReShoes',
      periodFilter: parsePeriodFilterParam(body.periodFilter),
      regionFocus: typeof body.regionFocus === 'string' ? body.regionFocus.slice(0, 140) : undefined,
      economicFocus: typeof body.economicFocus === 'string' ? body.economicFocus.slice(0, 320) : undefined,
      customBrief: typeof body.customBrief === 'string' ? body.customBrief.slice(0, 600) : undefined,
    });
    broadcastSnapshot('marketing:economic_framework_completed', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/owner/marketing/economic-framework/generate-visual', async (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  if (!checkAiRateLimit(session.memberId, res)) return;
  try {
    const body = (req.body || {}) as {
      reportId?: string;
      visualType?:
        | '7P_RADAR_BLUEPRINT'
        | 'ECONOMIC_IMPACT_MATRIX'
        | 'SWOT_TOWS_MAP'
        | 'GROWTH_SCENARIO_CHART'
        | 'CUSTOMER_AIDA_FUNNEL';
      customBrief?: string;
    };
    const allowedTypes = new Set([
      '7P_RADAR_BLUEPRINT',
      'ECONOMIC_IMPACT_MATRIX',
      'SWOT_TOWS_MAP',
      'GROWTH_SCENARIO_CHART',
      'CUSTOMER_AIDA_FUNNEL',
    ]);
    const visualType =
      body.visualType && allowedTypes.has(body.visualType) ? body.visualType : '7P_RADAR_BLUEPRINT';
    const result = await generateCustomAiVisualBlueprint({
      engine: queueEngine,
      actorId: session.memberId,
      reportId: String(body.reportId || ''),
      visualType,
      customBrief: typeof body.customBrief === 'string' ? body.customBrief.slice(0, 400) : undefined,
    });
    broadcastSnapshot('marketing:economic_visual_generated', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

// =========================================================================
// ALL-ROLE COMPANY SOP DOCUMENT LIBRARY APIS (GOOGLE DRIVE BACKED)
// =========================================================================

app.get('/api/sop-documents', (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session) {
    res.status(401).json({ error: 'Sesi login diperlukan untuk membaca daftar SOP.' });
    return;
  }
  try {
    const sopDocuments = queueEngine.listSopLibraryDocuments(session.memberId);
    res.json({ sopDocuments });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/sop-documents', (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session) {
    res.status(401).json({ error: 'Sesi login diperlukan untuk menambah atau mengubah SOP.' });
    return;
  }
  try {
    const { document, snapshot } = queueEngine.upsertSopLibraryDocument(
      session.memberId,
      req.body
    );
    broadcastSnapshot('sop_doc:saved', snapshot);
    void flushBackendPersistence('sop_doc_saved', { pushSupabase: true });
    res.json({ document, snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.delete('/api/sop-documents/:id', (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session) {
    res.status(401).json({ error: 'Sesi login diperlukan untuk menghapus SOP.' });
    return;
  }
  try {
    const { deletedId, snapshot } = queueEngine.deleteSopLibraryDocument(
      session.memberId,
      req.params.id
    );
    broadcastSnapshot('sop_doc:deleted', snapshot);
    void flushBackendPersistence('sop_doc_deleted', { pushSupabase: true });
    res.json({ deletedId, snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// =========================================================================
// ENTERPRISE DELTA SYNC, PAGINATION, MEDIA STORAGE & TELEMETRY APIS (MODULES A-J)
// =========================================================================

app.get('/api/orders/paginated', (req, res) => {
  try {
    const result = queueEngine.getOrdersPaginated(actorIdFromReq(req), {
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      archived: req.query.archived === '1' || req.query.archived === 'true',
    });
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/shoes/paginated', (req, res) => {
  try {
    const result = queueEngine.getShoesPaginated(actorIdFromReq(req), {
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 25),
      queueStatus: typeof req.query.queueStatus === 'string' ? req.query.queueStatus : undefined,
      serviceCode: typeof req.query.serviceCode === 'string' ? req.query.serviceCode : undefined,
      archived: req.query.archived === '1' || req.query.archived === 'true',
    });
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/sync/changes', (req, res) => {
  try {
    const rawTypes = typeof req.query.entityTypes === 'string' ? req.query.entityTypes : '';
    const entityTypes = rawTypes
      ? (rawTypes.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) as Array<
          'ORDER' | 'SHOE' | 'ASSIGNMENT' | 'WORK_PHOTO' | 'ORDER_PHOTO' | 'MEDIA_ASSET'
        >)
      : undefined;
    const result = queueEngine.getSyncChangesForMember({
      actorId: actorIdFromReq(req),
      cursor: Number(req.query.cursor ?? 0),
      limit: Number(req.query.limit ?? 100),
      entityTypes,
      deviceId: typeof req.query.deviceId === 'string' ? req.query.deviceId : undefined,
    });
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/sync/push', (req, res) => {
  try {
    const body = (req.body || {}) as {
      deviceId?: string;
      mutations?: Array<{
        idempotencyKey: string;
        entityType: 'ORDER' | 'SHOE' | 'ASSIGNMENT';
        recordId: string;
        expectedVersion?: number;
        patch: Record<string, unknown>;
      }>;
    };
    const result = queueEngine.pushSyncMutations({
      actorId: actorIdFromReq(req),
      deviceId: String(body.deviceId || 'device_web'),
      mutations: Array.isArray(body.mutations) ? body.mutations : [],
    });
    if (result.applied.length > 0) {
      broadcastSnapshot('sync:delta_pushed', queueEngine.getQueueSyncSnapshot({ forceFullQueueTables: false }));
    }
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/sync/acknowledge', (req, res) => {
  try {
    const body = (req.body || {}) as {
      deviceId?: string;
      cursor?: number;
      durationMs?: number;
      bytesTransferred?: number;
      connectionStatus?: 'ONLINE' | 'OFFLINE' | 'SYNCING' | 'ERROR';
      pendingLocalChanges?: number;
      pendingMediaUploads?: number;
      failedMediaUploads?: number;
      lastError?: string | null;
      syncType?: 'INITIAL' | 'INCREMENTAL' | 'BACKGROUND' | 'MANUAL' | 'AUTO' | 'PUSH' | 'RETRY';
      changesCount?: number;
    };
    const result = queueEngine.acknowledgeSyncCursorForMember({
      actorId: actorIdFromReq(req),
      deviceId: String(body.deviceId || 'device_web'),
      cursor: Number(body.cursor ?? 0),
      durationMs: body.durationMs,
      bytesTransferred: body.bytesTransferred,
      connectionStatus: body.connectionStatus,
      pendingLocalChanges: body.pendingLocalChanges,
      pendingMediaUploads: body.pendingMediaUploads,
      failedMediaUploads: body.failedMediaUploads,
      lastError: body.lastError,
      syncType: body.syncType,
      changesCount: body.changesCount,
    });
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/sync/status', (req, res) => {
  try {
    const actorId = actorIdFromReq(req);
    queueEngine.getActiveMemberForSession(actorId || '');
    res.json({
      latestCursor: queueEngine.syncMedia.getLatestCursor(),
      stateVersion: queueEngine.getStateVersion(),
      serverTimestamp: Date.now(),
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/sync/dashboard', (req, res) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  try {
    const summary = queueEngine.getSyncDashboardForOwner(ownerOrActorIdFromReq(req));
    res.json({ summary });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/media/upload', (req, res) => {
  try {
    const body = (req.body || {}) as {
      photoId?: string;
      workshopId?: string | null;
      entityKind?: 'WORK_PHOTO' | 'ORDER_PHOTO';
      transactionId?: string;
      orderId?: string;
      shoeId?: string | null;
      assignmentId?: string | null;
      stageType?: string;
      caption?: string | null;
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
      checksumThumbSha256?: string | null;
      checksumMediumSha256?: string | null;
      idempotencyKey?: string;
      originalFileId?: string | null;
      thumbnailFileId?: string | null;
      mediumFileId?: string | null;
      driveWebViewLink?: string | null;
      storageBucket?: string | null;
      thumbnailPath?: string | null;
      mediumPath?: string | null;
      originalPath?: string | null;
      thumbnailUrl?: string | null;
      mediumUrl?: string | null;
      originalUrl?: string | null;
      storageProvider?: 'FIREBASE_STORAGE' | 'SERVER_DURABLE' | 'GOOGLE_DRIVE' | 'LEGACY_INLINE' | 'MISSING';
      sourcePlatform?: 'ANDROID_APK' | 'WEB' | 'SERVER';
      deviceId?: string | null;
      uploadDurationMs?: number | null;
      verifiedAt?: number | null;
    };
    const hasCloudUrls = Boolean(
      (body.originalUrl && /^https:\/\//i.test(body.originalUrl)) ||
        (body.mediumUrl && /^https:\/\//i.test(body.mediumUrl))
    );
    if (!body.orderId || (!body.originalDataUrl && !hasCloudUrls)) {
      res.status(400).json({
        error: 'orderId serta originalDataUrl atau URL Cloud Storage for Firebase wajib diisi.',
        code: 'INVALID_MEDIA_PAYLOAD',
      });
      return;
    }
    const result = queueEngine.uploadAsyncMediaAndAttach({
      actorId: actorIdFromReq(req),
      photoId: body.photoId,
      workshopId: body.workshopId ?? null,
      entityKind: body.entityKind === 'ORDER_PHOTO' ? 'ORDER_PHOTO' : 'WORK_PHOTO',
      transactionId: body.transactionId,
      orderId: body.orderId,
      shoeId: body.shoeId ?? null,
      assignmentId: body.assignmentId ?? null,
      stageType: String(body.stageType || 'BEFORE'),
      caption: body.caption ?? null,
      fileName: body.fileName,
      mimeType: body.mimeType,
      imageWidth: body.imageWidth,
      imageHeight: body.imageHeight,
      originalDataUrl: body.originalDataUrl,
      thumbnailDataUrl: body.thumbnailDataUrl,
      mediumDataUrl: body.mediumDataUrl,
      fileSize: body.fileSize,
      thumbnailSize: body.thumbnailSize,
      mediumSize: body.mediumSize,
      checksumSha256: body.checksumSha256,
      checksumThumbSha256: body.checksumThumbSha256 ?? null,
      checksumMediumSha256: body.checksumMediumSha256 ?? null,
      idempotencyKey: body.idempotencyKey,
      originalFileId: body.originalFileId ?? null,
      thumbnailFileId: body.thumbnailFileId ?? null,
      mediumFileId: body.mediumFileId ?? null,
      driveWebViewLink: body.driveWebViewLink ?? null,
      storageBucket: body.storageBucket ?? null,
      thumbnailPath: body.thumbnailPath ?? null,
      mediumPath: body.mediumPath ?? null,
      originalPath: body.originalPath ?? null,
      thumbnailUrl: body.thumbnailUrl ?? null,
      mediumUrl: body.mediumUrl ?? null,
      originalUrl: body.originalUrl ?? null,
      storageProvider: body.storageProvider,
      sourcePlatform: body.sourcePlatform,
      deviceId: body.deviceId ?? null,
      uploadDurationMs: body.uploadDurationMs ?? null,
      verifiedAt: body.verifiedAt ?? null,
      snapshotMode: 'QUEUE_DELTA',
    });
    broadcastSnapshot('media:uploaded', result.snapshot);
    broadcastMediaEvent({
      eventType: 'MEDIA_UPLOADED',
      photoId: result.media.asset.photoId,
      orderId: result.media.asset.orderId,
      entityId: result.media.asset.assignmentId ?? result.media.asset.shoeId ?? result.media.asset.orderId,
      entityKind: result.media.asset.entityKind,
      version: result.media.asset.version ?? 1,
      uploadStatus: result.media.asset.uploadStatus,
      updatedAt: result.media.asset.updatedAt,
    });
    res.json({
      asset: result.media.asset,
      deduplicated: result.media.deduplicated,
      dedupReason: result.media.dedupReason,
      serverVerified: result.media.serverVerified,
      variantsPresent: result.media.variantsPresent,
      snapshot: result.snapshot,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// Static media governance endpoints (MUST be registered before /api/media/:photoId)
app.get('/api/media/control-center', (req, res) => {
  try {
    const summary = queueEngine.getMediaControlCenterForAdmin(actorIdFromReq(req));
    res.json(summary);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/media/verify', (req, res) => {
  try {
    const body = (req.body || {}) as { photoIds?: string[] };
    const results = queueEngine.verifyMediaAssetForAdmin(actorIdFromReq(req), body.photoIds);
    res.json({ results, checkedAt: Date.now() });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/media/reconcile', (req, res) => {
  try {
    const report = queueEngine.runMediaReconciliationForAdmin(actorIdFromReq(req));
    res.json({ report });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/media/repair-metadata', (req, res) => {
  try {
    const result = queueEngine.repairMediaMetadataForAdmin(actorIdFromReq(req));
    res.json({ ok: true, ...result });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/media/migrate-legacy', (req, res) => {
  try {
    const body = (req.body || {}) as { dryRun?: boolean; batchSize?: number };
    const report = queueEngine.runMediaMigrationForAdmin(actorIdFromReq(req), {
      dryRun: Boolean(body.dryRun),
      batchSize: body.batchSize,
    });
    res.json({ report });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/media/migration-report', (req, res) => {
  try {
    const summary = queueEngine.getMediaControlCenterForAdmin(actorIdFromReq(req));
    res.json({ report: summary.lastMigration, reconciliation: summary.lastReconciliation });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.patch('/api/media/:photoId/drive-links', (req, res) => {
  try {
    const body = (req.body || {}) as {
      originalFileId?: string | null;
      thumbnailFileId?: string | null;
      mediumFileId?: string | null;
      driveWebViewLink?: string | null;
      uploadStatus?: 'LOCAL_PENDING' | 'WAITING_UPLOAD' | 'UPLOADING' | 'SERVER_RECEIVED' | 'STORAGE_VERIFIED' | 'METADATA_COMMITTED' | 'COMPLETED' | 'FAILED' | 'RETRYING' | 'CANCELLED';
      lastError?: string | null;
    };
    const result = queueEngine.linkMediaDriveLinks({
      actorId: actorIdFromReq(req),
      photoId: req.params.photoId,
      originalFileId: body.originalFileId,
      thumbnailFileId: body.thumbnailFileId,
      mediumFileId: body.mediumFileId,
      driveWebViewLink: body.driveWebViewLink,
      uploadStatus: body.uploadStatus,
      lastError: body.lastError,
    });
    broadcastSnapshot('media:drive_linked', result.snapshot);
    broadcastMediaEvent({
      eventType: 'MEDIA_DRIVE_LINKED',
      photoId: result.asset.photoId,
      orderId: result.asset.orderId,
      entityId: result.asset.assignmentId ?? result.asset.shoeId ?? result.asset.orderId,
      entityKind: result.asset.entityKind,
      version: result.asset.version ?? 1,
      uploadStatus: result.asset.uploadStatus,
      updatedAt: result.asset.updatedAt,
    });
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/media/transaction/:transactionId', (req, res) => {
  try {
    const actorId = actorIdFromReq(req);
    if (!actorId) {
      res.status(401).json({ error: 'Sesi login diperlukan.', code: 'UNAUTHORIZED' });
      return;
    }
    const assets = queueEngine.syncMedia.listMediaAssetsForTransaction(req.params.transactionId);
    res.json({ assets });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/media/:photoId', (req, res) => {
  try {
    const actorId = actorIdFromReq(req);
    if (!actorId) {
      res.status(401).json({ error: 'Sesi login diperlukan.', code: 'UNAUTHORIZED' });
      return;
    }
    const asset = queueEngine.syncMedia.getMediaAsset(req.params.photoId);
    if (!asset) {
      res.status(404).json({ error: 'Media tidak ditemukan.', code: 'MEDIA_NOT_FOUND' });
      return;
    }
    res.json({ asset });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/media/:photoId/retry-verify', (req, res) => {
  try {
    const results = queueEngine.verifyMediaAssetForAdmin(actorIdFromReq(req), [String(req.params.photoId)]);
    res.json({ result: results[0] ?? null, checkedAt: Date.now() });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/photos/delete', (req, res) => {
  try {
    const actorId = actorIdFromReq(req);
    if (!actorId) {
      res.status(401).json({ error: 'Sesi login diperlukan.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = (req.body || {}) as {
      photoId?: string | null;
      recordId?: string | null;
      entityKind?: 'ORDER_PHOTO' | 'WORK_PHOTO' | null;
    };
    const result = queueEngine.deletePhotoForMember(actorId, {
      photoId: body.photoId ?? null,
      recordId: body.recordId ?? null,
      entityKind: body.entityKind ?? null,
    });
    broadcastSnapshot('media:deleted', result.snapshot);
    for (const pid of result.deletedPhotoIds) {
      broadcastMediaEvent({
        eventType: 'MEDIA_SOFT_DELETED',
        photoId: pid,
        orderId: result.orderId,
        entityId: result.deletedIds[0] ?? pid,
        entityKind: result.entityKind ?? 'ORDER_PHOTO',
        version: 999,
        uploadStatus: 'CANCELLED',
        updatedAt: Date.now(),
      });
    }
    res.json({
      ok: result.ok,
      deletedCount: result.deletedCount,
      deletedIds: result.deletedIds,
      deletedPhotoIds: result.deletedPhotoIds,
      snapshot: result.snapshot,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/media/:photoId/soft-delete', (req, res) => {
  try {
    const actorId = actorIdFromReq(req);
    if (!actorId) {
      res.status(401).json({ error: 'Sesi login diperlukan.', code: 'UNAUTHORIZED' });
      return;
    }
    const photoId = String(req.params.photoId);
    const result = queueEngine.deletePhotoForMember(actorId, { photoId, recordId: photoId });
    broadcastSnapshot('media:deleted', result.snapshot);
    for (const pid of result.deletedPhotoIds) {
      broadcastMediaEvent({
        eventType: 'MEDIA_SOFT_DELETED',
        photoId: pid,
        orderId: result.orderId,
        entityId: result.deletedIds[0] ?? pid,
        entityKind: result.entityKind ?? 'ORDER_PHOTO',
        version: 999,
        uploadStatus: 'CANCELLED',
        updatedAt: Date.now(),
      });
    }
    res.json({ ok: result.ok, photoId, deletedIds: result.deletedIds, snapshot: result.snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

function serveMediaVariant(req: Request, res: Response, variant: 'THUMBNAIL' | 'MEDIUM' | 'ORIGINAL') {
  try {
    const photoId = String(req.params.photoId);
    const binary = queueEngine.getMediaBinaryForMember(actorIdFromReq(req), photoId, variant);
    if (!binary) {
      res.status(404).json({ error: 'File gambar tidak ditemukan.', code: 'MEDIA_NOT_FOUND' });
      return;
    }
    const etag = `W/"${photoId.replace(/[^a-zA-Z0-9_-]/g, '')}-${binary.variantUsed}-${binary.buffer.length}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    res.setHeader('X-Media-Variant', binary.variantUsed);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.setHeader('Content-Type', binary.mimeType);
    res.setHeader('Content-Length', String(binary.buffer.length));
    res.send(binary.buffer);
  } catch (err) {
    handleRouteError(res, err);
  }
}

app.get('/api/media/:photoId/thumbnail', (req, res) => serveMediaVariant(req, res, 'THUMBNAIL'));
app.get('/api/media/:photoId/medium', (req, res) => serveMediaVariant(req, res, 'MEDIUM'));
app.get('/api/media/:photoId/original', (req, res) => serveMediaVariant(req, res, 'ORIGINAL'));

app.post('/api/media/:photoId/restore', (req, res) => {
  try {
    const actorId = actorIdFromReq(req);
    if (!actorId) {
      res.status(401).json({ error: 'Sesi login diperlukan.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = (req.body || {}) as { dataUrl?: string };
    if (!body.dataUrl || !String(body.dataUrl).startsWith('data:image/')) {
      res.status(400).json({ error: 'dataUrl gambar tidak valid.', code: 'INVALID_MEDIA_PAYLOAD' });
      return;
    }
    const result = queueEngine.restoreMediaAssetBinary(actorId, String(req.params.photoId), String(body.dataUrl));
    if (!result) {
      res.status(400).json({ error: 'Gagal memulihkan file gambar.', code: 'RESTORE_FAILED' });
      return;
    }
    broadcastSnapshot('media:uploaded', result.snapshot);
    broadcastMediaEvent({
      eventType: 'MEDIA_RESTORED',
      photoId: result.asset.photoId,
      orderId: result.asset.orderId,
      entityId: result.asset.assignmentId ?? result.asset.shoeId ?? result.asset.orderId,
      entityKind: result.asset.entityKind,
      version: result.asset.version ?? 1,
      uploadStatus: result.asset.uploadStatus,
      updatedAt: result.asset.updatedAt,
    });
    res.json({ ok: true, asset: result.asset });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.delete('/api/media/:photoId', (req, res) => {
  try {
    const actorId = actorIdFromReq(req);
    if (!actorId) {
      res.status(401).json({ error: 'Sesi login diperlukan.', code: 'UNAUTHORIZED' });
      return;
    }
    const photoId = String(req.params.photoId);
    const result = queueEngine.deletePhotoForMember(actorId, { photoId, recordId: photoId });
    broadcastSnapshot('media:deleted', result.snapshot);
    for (const pid of result.deletedPhotoIds) {
      broadcastMediaEvent({
        eventType: 'MEDIA_SOFT_DELETED',
        photoId: pid,
        orderId: result.orderId,
        entityId: result.deletedIds[0] ?? pid,
        entityKind: result.entityKind ?? 'ORDER_PHOTO',
        version: 999,
        uploadStatus: 'CANCELLED',
        updatedAt: Date.now(),
      });
    }
    res.json({ ok: result.ok, photoId, deletedIds: result.deletedIds, snapshot: result.snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// =========================================================================
// MODUL 1: HRIS & ATTENDANCE GPS ROUTES
// =========================================================================

app.get('/api/hris/overview', (req, res) => {
  try {
    const monthKey = typeof req.query.monthKey === 'string' ? req.query.monthKey : undefined;
    res.json(queueEngine.getHrisKasOverview(actorIdFromReq(req), monthKey));
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.put('/api/hris/settings', (req, res) => {
  try {
    const result = queueEngine.hrisUpdateSettings(ownerOrActorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('hris:settings_updated', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/schedules', (req, res) => {
  try {
    const result = queueEngine.hrisUpsertWorkSchedule(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('hris:schedule_saved', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/schedules/assign', (req, res) => {
  try {
    const { memberId, scheduleId, effectiveFrom } = (req.body as {
      memberId?: string;
      scheduleId?: string;
      effectiveFrom?: string;
    }) ?? {};
    const result = queueEngine.hrisAssignWorkSchedule(
      actorIdFromReq(req),
      String(memberId || ''),
      String(scheduleId || ''),
      effectiveFrom,
    );
    broadcastSnapshot('hris:schedule_assigned', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/holidays', (req, res) => {
  try {
    const result = queueEngine.hrisUpsertHoliday(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('hris:holiday_saved', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.delete('/api/hris/holidays/:holidayId', (req, res) => {
  try {
    const snapshot = queueEngine.hrisDeleteHoliday(actorIdFromReq(req), req.params.holidayId);
    broadcastSnapshot('hris:holiday_deleted', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/check-in', (req, res) => {
  try {
    const result = queueEngine.hrisCheckIn(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('hris:check_in', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/check-out', (req, res) => {
  try {
    const result = queueEngine.hrisCheckOut(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('hris:check_out', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/attendance/:attendanceId/verify', (req, res) => {
  try {
    const result = queueEngine.hrisVerifyAttendance(actorIdFromReq(req), req.params.attendanceId, req.body ?? {});
    broadcastSnapshot('hris:attendance_verified', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/leaves', (req, res) => {
  try {
    const result = queueEngine.hrisSubmitLeave(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('hris:leave_submitted', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/leaves/:leaveId/review', (req, res) => {
  try {
    const { decision, reviewNotes } = (req.body as { decision?: 'APPROVED' | 'REJECTED'; reviewNotes?: string }) ?? {};
    const result = queueEngine.hrisReviewLeave(
      actorIdFromReq(req),
      req.params.leaveId,
      decision === 'REJECTED' ? 'REJECTED' : 'APPROVED',
      reviewNotes,
    );
    broadcastSnapshot('hris:leave_reviewed', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/corrections', (req, res) => {
  try {
    const result = queueEngine.hrisSubmitCorrection(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('hris:correction_submitted', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/corrections/:correctionId/review', (req, res) => {
  try {
    const { decision, reviewNotes } = (req.body as { decision?: 'APPROVED' | 'REJECTED'; reviewNotes?: string }) ?? {};
    const result = queueEngine.hrisReviewCorrection(
      actorIdFromReq(req),
      req.params.correctionId,
      decision === 'REJECTED' ? 'REJECTED' : 'APPROVED',
      reviewNotes,
    );
    broadcastSnapshot('hris:correction_reviewed', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/penalties/:penaltyId/dispute', (req, res) => {
  try {
    const { disputeReason } = (req.body as { disputeReason?: string }) ?? {};
    const result = queueEngine.hrisDisputePenalty(actorIdFromReq(req), req.params.penaltyId, String(disputeReason || ''));
    broadcastSnapshot('hris:penalty_disputed', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/penalties/:penaltyId/review', (req, res) => {
  try {
    const result = queueEngine.hrisReviewPenalty(actorIdFromReq(req), req.params.penaltyId, req.body ?? {});
    broadcastSnapshot('hris:penalty_reviewed', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/penalties/:penaltyId/collect', (req, res) => {
  try {
    const result = queueEngine.hrisCollectPenaltyToKasDapur(actorIdFromReq(req), req.params.penaltyId, req.body ?? {});
    broadcastSnapshot('hris:penalty_collected', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/scan-eod', (req, res) => {
  try {
    const { targetDateYmd } = (req.body as { targetDateYmd?: string }) ?? {};
    const result = queueEngine.hrisScanEodAbsences(actorIdFromReq(req), targetDateYmd);
    broadcastSnapshot('hris:eod_scanned', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/hris/lock-month', (req, res) => {
  try {
    const { monthKey, notes } = (req.body as { monthKey?: string; notes?: string }) ?? {};
    const result = queueEngine.hrisLockMonth(ownerOrActorIdFromReq(req), String(monthKey || ''), notes);
    broadcastSnapshot('hris:month_locked', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

// =========================================================================
// MODUL 2: KAS DAPUR ROUTES
// =========================================================================

app.put('/api/kas-dapur/settings', (req, res) => {
  try {
    const result = queueEngine.kasDapurUpdateSettings(ownerOrActorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('kas_dapur:settings_updated', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/kas-dapur/categories', (req, res) => {
  try {
    const result = queueEngine.kasDapurUpsertCategory(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('kas_dapur:category_saved', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/kas-dapur/income', (req, res) => {
  try {
    const result = queueEngine.kasDapurRecordIncome(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('kas_dapur:income_posted', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/kas-dapur/expense', (req, res) => {
  try {
    const result = queueEngine.kasDapurRecordExpense(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('kas_dapur:expense_posted', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/kas-dapur/requests', (req, res) => {
  try {
    const result = queueEngine.kasDapurSubmitExpenseRequest(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('kas_dapur:request_submitted', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/kas-dapur/requests/:requestId/review', (req, res) => {
  try {
    const { decision, reviewNotes } = (req.body as { decision?: 'APPROVED' | 'REJECTED'; reviewNotes?: string }) ?? {};
    const result = queueEngine.kasDapurReviewExpenseRequest(
      actorIdFromReq(req),
      req.params.requestId,
      decision === 'REJECTED' ? 'REJECTED' : 'APPROVED',
      reviewNotes,
    );
    broadcastSnapshot('kas_dapur:request_reviewed', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/kas-dapur/transactions/:transactionId/reverse', (req, res) => {
  try {
    const { reason } = (req.body as { reason?: string }) ?? {};
    const result = queueEngine.kasDapurReverseTransaction(ownerOrActorIdFromReq(req), req.params.transactionId, String(reason || ''));
    broadcastSnapshot('kas_dapur:transaction_reversed', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/kas-dapur/reconcile', (req, res) => {
  try {
    const result = queueEngine.kasDapurReconcileMonth(actorIdFromReq(req), req.body ?? {});
    broadcastSnapshot('kas_dapur:reconciled', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (!req.path.startsWith('/api')) {
    next(err);
    return;
  }
  const errObj = err as { type?: string; status?: number; statusCode?: number; message?: string };
  if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
    res.status(413).json({
      error: 'Ukuran file backup JSON melebihi batas maksimal server (150 MB).',
      code: 'PAYLOAD_TOO_LARGE',
    });
    return;
  }
  if (err instanceof SyntaxError && (errObj?.status === 400 || errObj?.type === 'entity.parse.failed')) {
    res.status(400).json({
      error: 'Struktur JSON tidak valid atau terpotong saat dikirim ke server.',
      code: 'INVALID_JSON',
    });
    return;
  }
  handleRouteError(res, err);
});

async function runSupabaseStartupLifecycle(): Promise<void> {
  try {
    const recovery = await ensureLatestServerStateRestoredBeforeAuth('boot_startup', { fast: false });
    if (recovery.restored) {
      return;
    }

    if (isSupabaseBackupConfigured() && queueEngine.upgradedOnBoot && queueEngine.hasDurableWorkshopData()) {
      const payload = queueEngine.exportSystemBackupPayload();
      const pushed = await pushSupabaseBackup({
        workshopId: WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID,
        label: 'pre_update',
        appBuildTag: queueEngine.getAppBuildTag(),
        createdBy: 'System Pre-Update',
        payload,
      });
      if (pushed.ok) {
        lastSupabaseAutoSyncAt = Date.now();
        console.log(
          `[Supabase Pre-Update Backup] Saved snapshot ${pushed.backup.id} (${pushed.backup.ordersCount} orders)`
        );
      }
    }
  } catch {
    // Non-blocking startup lifecycle
  }
}

async function startServer() {
  const distDir = path.join(__dirname, 'dist');
  const hasDistBuild = fs.existsSync(path.join(distDir, 'index.html'));
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start' ||
    (process.env.NODE_ENV !== 'development' && hasDistBuild);

  if (isProduction) {
    app.use(
      express.static(distDir, {
        maxAge: '7d',
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'Endpoint API tidak ditemukan.', code: 'NOT_FOUND' });
    });
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const viteReadyPromise = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false },
        appType: 'spa',
      })
    );
    app.use((req, res, next) => {
      viteReadyPromise
        .then(async (vite) => {
          if (req.path === '/@vite/client') {
            try {
              const transformed = await vite.transformRequest('/@vite/client');
              if (transformed?.code) {
                const patched = transformed.code
                  .replace(
                    'transport.connect(createHMRHandler(handleMessage));',
                    '/* HMR WebSocket disabled in middlewareMode */'
                  )
                  .replace(
                    'this.transport.send(payload).catch((err) => {',
                    'Promise.resolve().catch((err) => {'
                  );
                res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                res.setHeader('Cache-Control', 'no-cache');
                res.status(200).send(patched);
                return;
              }
            } catch {
              // Fallback to default vite middleware on any transform error
            }
          }
          vite.middlewares(req, res, next);
        })
        .catch(next);
    });
  }

  // Periodic background overdue scanner (60s), live SSOT auto-backup & container pre-expiry guard (30s)
  let scannerTick = 0;
  const backgroundScannerTimer = setInterval(() => {
    scannerTick += 1;
    if (scannerTick % 2 === 0) {
      try {
        const result = queueEngine.scanOverdueAndReminders('QUEUE_DELTA');
        if (result.createdCount > 0) {
          broadcastSnapshot('alerts:scan', result.snapshot);
        }
      } catch {
        // Ignore background scan failure
      }
    }

    const now = Date.now();
    const currentVersion = queueEngine.getStateVersion();
    const lifecycle = getContainerLifecycleStatus();
    const isDirty =
      currentVersion > lastCheckpointedStateVersion ||
      currentVersion > lastSupabaseSyncedVersion ||
      hasPendingSsotChanges(currentVersion);
    const isIdle = now - lastServerMutationAt >= 60_000;
    const shouldRefreshLocalSafety =
      currentVersion > lastIdleSafetyBackupVersion &&
      isIdle &&
      now - lastIdleSafetyBackupAt >= 15 * 60_000;

    if (lifecycle.expiringSoon && (isDirty || now - lastPreExpiryBroadcastAt >= 120_000)) {
      broadcastUrgentContainerSave('container_pre_expiry');
      void flushBackendPersistence('container_pre_expiry', {
        pushSupabase: true,
        localSafetySnapshot: true,
        force: true,
      });
      return;
    }

    if (isDirty) {
      void flushBackendPersistence('live_1min_autobackup', {
        pushSupabase: true,
        localSafetySnapshot: shouldRefreshLocalSafety,
      });
    }
  }, 30_000);

  // 24-hour external keep-alive self-warm pulse (runs every 4 minutes while container stays within 24h target)
  const keepAliveTimer = setInterval(() => {
    if (isShuttingDown) return;
    const lifecycle = getContainerLifecycleStatus();
    if (lifecycle.uptimeMs >= CONTAINER_LIFETIME_MS) {
      lastKeepAliveStatus = 'target_window_reached';
      return;
    }

    const koyebDomain = process.env.KOYEB_PUBLIC_DOMAIN?.trim();
    const rawCandidate =
      process.env.RESHOES_KEEPALIVE_URL?.trim() ||
      process.env.RENDER_EXTERNAL_URL?.trim() ||
      (koyebDomain ? `https://${koyebDomain.replace(/^https?:\/\//i, '')}` : '') ||
      process.env.APP_URL?.trim() ||
      lastKnownPublicOrigin ||
      process.env.VITE_SERVER_URL?.trim() ||
      '';
    if (!rawCandidate || !/^https:\/\//i.test(rawCandidate)) {
      lastKeepAliveStatus = 'local_only';
      return;
    }

    let pingUrl: string;
    try {
      const parsed = new URL(rawCandidate);
      pingUrl = `${parsed.origin}/api/keepalive`;
    } catch {
      lastKeepAliveStatus = 'invalid_url';
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5_000);
    void fetch(pingUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: { 'x-reshoes-keepalive': '1' },
      signal: controller.signal,
    })
      .then((resp) => {
        lastKeepAlivePingAt = Date.now();
        if (resp.status >= 200 && resp.status < 300) {
          lastKeepAliveStatus = 'ok';
        } else if (resp.status >= 300 && resp.status < 400) {
          lastKeepAliveStatus = 'private_preview_proxy';
        } else {
          lastKeepAliveStatus = `http_${resp.status}`;
        }
      })
      .catch(() => {
        lastKeepAliveStatus = 'network_unreachable';
      })
      .finally(() => {
        clearTimeout(timeout);
      });
  }, KEEPALIVE_PING_INTERVAL_MS);

  const handleGracefulShutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    clearInterval(backgroundScannerTimer);
    clearInterval(keepAliveTimer);
    if (localMirrorFlushTimer) {
      clearTimeout(localMirrorFlushTimer);
      localMirrorFlushTimer = null;
    }
    if (supabaseSyncTimer) {
      clearTimeout(supabaseSyncTimer);
      supabaseSyncTimer = null;
    }
    console.log(`[ReShoes Shutdown] ${signal} diterima — melakukan flush database & backup sebelum berhenti...`);
    broadcastUrgentContainerSave('shutdown');
    try {
      await Promise.race([
        flushBackendPersistence('shutdown', {
          pushSupabase: true,
          localSafetySnapshot: true,
          force: true,
        }),
        new Promise<void>((resolve) => setTimeout(resolve, 6_000)),
      ]);
    } catch {
      // Non-blocking shutdown flush
    }
    try {
      for (const client of wsClients) {
        try {
          client.close(1001, 'Server shutting down cleanly');
        } catch {
          // Ignore individual WS close error
        }
      }
      queueEngine.closeGracefully();
      await Promise.race([
        new Promise<void>((resolve) => httpServer.close(() => resolve())),
        new Promise<void>((resolve) => setTimeout(resolve, 1_500)),
      ]);
    } catch {
      // Ignore close error
    }
    process.exit(0);
  };

  process.once('SIGTERM', () => {
    void handleGracefulShutdown('SIGTERM');
  });
  process.once('SIGINT', () => {
    void handleGracefulShutdown('SIGINT');
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ReShoes Technician server + Realtime WS listening on http://0.0.0.0:${PORT}`);
    void runSupabaseStartupLifecycle();
  });
}

startServer();
