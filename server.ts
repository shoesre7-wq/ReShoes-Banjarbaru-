import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzip } from 'node:zlib';
import express, { NextFunction, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyFirebaseGoogleIdToken } from './server/firebaseAuthVerify.ts';
import { ProductionQueueEngine, QueueEngineError, ServerStateSnapshot } from './server/queueEngine.ts';
import {
  fetchLatestPopulatedSupabaseBackup,
  fetchSupabaseBackupById,
  getSupabaseBackupStatus,
  isSupabaseBackupConfigured,
  pushSupabaseBackup,
  SUPABASE_BACKUP_MIGRATION_SQL,
} from './server/supabaseBackup.ts';
import { WORKSHOP_CLOUD_CONSTANTS } from './src/data/masterData.ts';
import {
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
} from './src/types/models.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT =
  process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
    ? Number(process.env.DEFAULT_APP_PORT) || 3000
    : Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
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
app.use(express.json({ limit: '10mb' }));
app.use('/api', (req, res, next) => {
  const acceptEnc = String(req.headers['accept-encoding'] ?? '');
  if (!acceptEnc.includes('gzip')) {
    next();
    return;
  }
  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    const serialized = JSON.stringify(body);
    if (!serialized || serialized.length < 1536) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(serialized);
    }
    gzip(Buffer.from(serialized, 'utf8'), { level: 6 }, (err, compressed) => {
      if (err) {
        origJson(body);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.send(compressed);
    });
    return res;
  }) as Response['json'];
  next();
});
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-actor-id, Authorization');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

const queueEngine = new ProductionQueueEngine();
const httpServer = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, perMessageDeflate: true });
const wsClients = new Set<WebSocket>();

let supabaseSyncTimer: ReturnType<typeof setTimeout> | null = null;
let lastSupabaseAutoSyncAt = 0;

function scheduleSupabaseAutoBackup(snapshot: ServerStateSnapshot, event: string): void {
  if (!isSupabaseBackupConfigured()) return;
  if (snapshot.settings.autoBackupSupabase === false) return;
  if (event === 'alerts:scan' || event === 'notifications:read' || event === 'database:restored' || event === 'ws:connected') {
    return;
  }
  const hasMeaningfulData = snapshot.orders.length > 0 || snapshot.customers.length > 0;
  if (!hasMeaningfulData && event !== 'member:pin_updated' && event !== 'state:patch') {
    return;
  }
  if (supabaseSyncTimer) {
    clearTimeout(supabaseSyncTimer);
  }
  const delayMs = Date.now() - lastSupabaseAutoSyncAt < 30_000 ? 30_000 : 8_000;
  supabaseSyncTimer = setTimeout(() => {
    supabaseSyncTimer = null;
    if (!isSupabaseBackupConfigured()) return;
    try {
      const payload = queueEngine.exportSystemBackupPayload();
      lastSupabaseAutoSyncAt = Date.now();
      void pushSupabaseBackup({
        workshopId: WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID,
        label: 'auto_sync',
        appBuildTag: queueEngine.getAppBuildTag(),
        createdBy: 'Auto-Sync',
        payload,
      }).catch(() => undefined);
    } catch {
      // Ignore background Supabase sync error
    }
  }, delayMs);
}

function broadcastSnapshot(event: string, snapshot: ServerStateSnapshot): void {
  const payload = JSON.stringify({
    type: 'state:sync',
    event,
    timestamp: Date.now(),
    snapshot,
  });
  for (const client of wsClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
  scheduleSupabaseAutoBackup(snapshot, event);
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
    if (!wsClients.has(ws)) {
      wsClients.add(ws);
    }
    try {
      if (skipInitialSnapshot) {
        ws.send(
          JSON.stringify({
            type: 'ws:connected',
            event: 'ws:connected',
            timestamp: Date.now(),
            stateVersion: queueEngine.getStateVersion(),
          })
        );
      } else {
        ws.send(
          JSON.stringify({
            type: 'state:sync',
            event: 'ws:connected',
            timestamp: Date.now(),
            snapshot: queueEngine.getFullSnapshot(),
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
    if (authenticated) return;
    try {
      const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
      if (msg.type === 'auth' && msg.token) {
        authenticated = authorizeSocket(msg.token);
        if (authenticated && authTimer) {
          clearTimeout(authTimer);
        } else if (!authenticated && ws.readyState === WebSocket.OPEN) {
          ws.close(1008, 'Invalid token');
        }
      }
    } catch {
      // Ignore malformed auth packet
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
  if (err instanceof QueueEngineError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  const message = err instanceof Error ? err.message : 'Terjadi kesalahan server.';
  res.status(500).json({ error: message, code: 'INTERNAL_ERROR' });
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req.header('authorization'));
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
  res.json({ ok: true, clients: wsClients.size, timestamp: Date.now() });
});

app.get('/api/auth/accounts', (_req, res) => {
  try {
    res.json(queueEngine.getPublicAccounts());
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

app.post('/api/auth/login-google', async (req, res) => {
  try {
    const body = (req.body as {
      idToken?: string;
      androidDeviceAccount?: {
        email?: string;
        accountType?: string;
        packageName?: string;
      };
    }) ?? {};

    let verifiedEmail = '';
    if (body.idToken && String(body.idToken).trim()) {
      const claims = await verifyFirebaseGoogleIdToken(String(body.idToken));
      verifiedEmail = claims.email;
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

    const result = queueEngine.authenticateWithEmail(verifiedEmail);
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
  const { idToken } = (req.body as { idToken?: string }) ?? {};
  if (!idToken) {
    res.status(403).json({
      error: 'Untuk masuk, wajib terhubung langsung dengan akun Gmail di HP Anda.',
      code: 'GMAIL_CONNECTION_REQUIRED',
    });
    return;
  }
  try {
    const claims = await verifyFirebaseGoogleIdToken(String(idToken));
    const result = queueEngine.authenticateWithEmail(claims.email);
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
      snapshot: result.snapshot,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { memberId, pin, idToken } = (req.body as { memberId?: string; pin?: string; idToken?: string }) ?? {};
    if (idToken) {
      const claims = await verifyFirebaseGoogleIdToken(String(idToken));
      const result = queueEngine.authenticateWithEmail(claims.email);
      const token = createSessionToken(result.member, {
        isOwnerSession: result.isOwnerSession,
        ownerMemberId: result.ownerMemberId,
      });
      res.json({
        token,
        member: result.member,
        isOwnerSession: result.isOwnerSession,
        ownerMemberId: result.ownerMemberId,
        snapshot: result.snapshot,
      });
      return;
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
      snapshot: result.snapshot,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.use('/api', (req, res, next) => {
  if (
    req.path === '/health' ||
    req.path === '/auth/accounts' ||
    req.path === '/auth/setup-owner-pin' ||
    req.path === '/auth/login' ||
    req.path === '/auth/login-email' ||
    req.path === '/auth/login-google'
  ) {
    next();
    return;
  }
  requireAuth(req, res, next);
});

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
    res.json({ member, isOwnerSession, ownerMemberId, snapshot });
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
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/invites', (req, res) => {
  try {
    const snapshot = queueEngine.createEmailInvite(ownerOrActorIdFromReq(req), req.body);
    broadcastSnapshot('invite:created', snapshot);
    res.status(201).json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.delete('/api/invites/:id', (req, res) => {
  try {
    const snapshot = queueEngine.revokeEmailInvite(ownerOrActorIdFromReq(req), req.params.id);
    broadcastSnapshot('invite:revoked', snapshot);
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
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/state', (_req, res) => {
  try {
    res.json({ snapshot: queueEngine.getFullSnapshot() });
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
      photos: Array<{ dataUrl: string; sizeBytes: number; docType: OrderPhotoDocType; caption?: string; shoeId?: string | null }>;
    };
    const snapshot = queueEngine.addOrderPhotos(actorIdFromReq(req), req.params.id, photos ?? []);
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
    });
    broadcastSnapshot('shoe:inventory', snapshot);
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
    });
    broadcastSnapshot('inventory_usage:status', snapshot);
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
    const result = queueEngine.claimStageTask({ actorId, assignmentId, technicianId, idempotencyKey });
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
    const result = queueEngine.startStageTask({ actorId, assignmentId });
    broadcastSnapshot('queue:started', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/photo', (req, res) => {
  try {
    const actorId = actorIdFromReq(req) ?? '';
    const { assignmentId, photoType, imageDataUrl, fileSizeBytes, caption } = req.body as {
      assignmentId: string;
      photoType: PhotoType;
      imageDataUrl: string;
      fileSizeBytes: number;
      caption?: string;
    };
    const snapshot = queueEngine.uploadWorkPhoto({
      actorId,
      assignmentId,
      photoType,
      imageDataUrl,
      fileSizeBytes: Number(fileSizeBytes),
      caption,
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
    const result = queueEngine.completeStageTask({ actorId, assignmentId, workNotes, idempotencyKey });
    broadcastSnapshot('queue:completed', result.snapshot);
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
    });
    broadcastSnapshot('queue:qc', snapshot);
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
    const snapshot = queueEngine.supervisorHoldRelease({ actorId, shoeId, queueStatus, reason });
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
    const snapshot = queueEngine.supervisorReassign({ actorId, assignmentId, technicianId, reason });
    broadcastSnapshot('supervisor:reassign', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/notifications/read', (req, res) => {
  try {
    const { notificationIds } = (req.body as { notificationIds?: string[] }) ?? {};
    const snapshot = queueEngine.markNotificationsRead(actorIdFromReq(req), notificationIds);
    broadcastSnapshot('notifications:read', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/queue/scan-alerts', (_req, res) => {
  try {
    const result = queueEngine.scanOverdueAndReminders();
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

app.get('/api/backup/export', (req, res) => {
  try {
    const backup = queueEngine.exportPortableBackup(actorIdFromReq(req));
    res.json(backup);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/backup/restore', (req, res) => {
  try {
    const snapshot = queueEngine.restorePortableBackup(actorIdFromReq(req), req.body);
    broadcastSnapshot('database:restored', snapshot);
    res.json({ snapshot });
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.get('/api/backup/supabase/status', async (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session || session.role !== 'OWNER') {
    res.status(403).json({ error: 'Hanya Owner yang dapat mengelola backup Supabase.', code: 'FORBIDDEN_OWNER_ONLY' });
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
  if (!session || session.role !== 'OWNER') {
    res.status(403).json({ error: 'Hanya Owner yang dapat mencadangkan database ke Supabase.', code: 'FORBIDDEN_OWNER_ONLY' });
    return;
  }
  try {
    const { label } = (req.body as { label?: string } | undefined) ?? {};
    const payload = queueEngine.exportPortableBackup(actorIdFromReq(req));
    const actor = payload.snapshot.members.find((m) => m.id === session.memberId);
    const pushRes = await pushSupabaseBackup({
      workshopId: WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID,
      label: typeof label === 'string' && label.trim() ? label.trim() : 'pre_update',
      appBuildTag: queueEngine.getAppBuildTag(),
      createdBy: actor?.displayName || 'Owner',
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
  if (!session || session.role !== 'OWNER') {
    res.status(403).json({ error: 'Hanya Owner yang dapat memulihkan database dari Supabase.', code: 'FORBIDDEN_OWNER_ONLY' });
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

app.post('/api/payroll/generate', (req, res) => {
  try {
    const { periodMonth } = req.body as { periodMonth: string };
    const result = queueEngine.generateMonthlyPayroll(actorIdFromReq(req), periodMonth);
    broadcastSnapshot('payroll:generated', result.snapshot);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

app.post('/api/payroll/payment', (req, res) => {
  try {
    const snapshot = queueEngine.recordPayrollPayment(actorIdFromReq(req), req.body);
    broadcastSnapshot('payroll:payment', snapshot);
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

const SYSTEM_INSTRUCTION = `Anda adalah Senior Financial Controller & Business Advisor profesional untuk Owner ReShoes Banjarbaru.
ATURAN KETAT:
1. Gunakan HANYA angka riil yang diberikan dalam data. JANGAN PERNAH mengarang atau mengasumsikan angka baru.
2. Jika suatu pos bernilai Rp0 atau data belum lengkap, nyatakan secara jujur dan jelas.
3. Tulis dalam Bahasa Indonesia eksekutif yang ringkas, tajam, dan mudah dipahami Owner bisnis.
4. Struktur wajib mencakup 8 bagian:
   1) Executive Summary
   2) Financial Performance
   3) Operational Performance
   4) Financial Impact
   5) Business Risk
   6) Strategic Insight
   7) Recommended Actions (spesifik & terukur)
   8) Priority Level (Tinggi / Sedang / Rendah)
5. Jawab langsung isi analisis tanpa basa-basi pembuka.`;

app.post('/api/owner/ai-analysis', async (req, res) => {
  const session = (req as AuthenticatedRequest).authSession;
  if (!session || session.role !== 'OWNER') {
    res.status(403).json({ error: 'Hanya Owner yang dapat mengakses analisis keuangan AI.' });
    return;
  }
  const { payload } = req.body as { payload?: string };
  if (!payload || typeof payload !== 'string' || !payload.trim()) {
    res.status(400).json({ error: 'Payload ringkasan keuangan tidak boleh kosong.' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error: 'GEMINI_API_KEY belum dikonfigurasi di server. Gunakan narasi terstruktur deterministik di bawah atau atur GEMINI_API_KEY di panel Secrets.',
    });
    return;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = `Berikut data keuangan & operasional aktual ReShoes Banjarbaru yang telah terverifikasi (akrual, bebas double-counting):
${payload}

Susun narasi analisis keuangan eksekutif sesuai kerangka What Happened, So What, Why It Happened, dan Now What dalam 8 bagian wajib.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
      },
    });

    const text = response.text?.trim() ?? '';
    if (!text) {
      res.status(502).json({ error: 'Model AI tidak mengembalikan teks analisis. Coba ulangi.' });
      return;
    }

    res.json({ text });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Gagal terhubung ke layanan Gemini AI.';
    res.status(500).json({ error: message });
  }
});

async function runSupabaseStartupLifecycle(): Promise<void> {
  if (!isSupabaseBackupConfigured()) return;
  try {
    if (queueEngine.freshDatabaseOnBoot) {
      const latest = await fetchLatestPopulatedSupabaseBackup(WORKSHOP_CLOUD_CONSTANTS.WORKSHOP_ID);
      if (latest && (latest.payload.snapshot.orders.length > 0 || (latest.payload.pinRecords?.length ?? 0) > 0)) {
        queueEngine.restoreSystemBackupPayload(
          latest.payload,
          `Auto-restore Supabase pasca update (${latest.summary.backupLabel})`
        );
        console.log(
          `[Supabase Recovery] Restored ${latest.summary.ordersCount} orders & ${latest.payload.pinRecords?.length ?? 0} PINs from backup ${latest.summary.id}`
        );
      }
    } else if (queueEngine.upgradedOnBoot) {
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
        console.log(`[Supabase Pre-Update Backup] Saved snapshot ${pushed.backup.id} (${pushed.backup.ordersCount} orders)`);
      }
    }
  } catch {
    // Non-blocking startup lifecycle
  }
}

async function startServer() {
  await runSupabaseStartupLifecycle();

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'Endpoint API tidak ditemukan.', code: 'NOT_FOUND' });
    });
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Periodic background overdue & reminder scanner (60s)
  setInterval(() => {
    try {
      const result = queueEngine.scanOverdueAndReminders();
      if (result.createdCount > 0) {
        broadcastSnapshot('alerts:scan', result.snapshot);
      }
    } catch {
      // Ignore background scan failure
    }
  }, 60_000);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ReShoes Technician server + Realtime WS listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
