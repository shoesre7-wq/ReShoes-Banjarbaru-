import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { firebaseAuth } from './gmailAuth';
import {
  Customer,
  CUSTOMER_SEGMENT_LABELS,
  Order,
  ORDER_PAYMENT_STATUS_LABELS,
  PaymentTransaction,
  Shoe,
} from '../types/models';
import {
  computeSnapshotFreshness,
  formatDateTime,
  formatRupiah,
  hasDurableSnapshotData,
  isCandidateSnapshotFresher,
  scrubDummySimulationFromSnapshot,
  type SnapshotFreshnessMetrics,
} from '../utils/formatters';

const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
];

const auth = firebaseAuth;

// Strictly kept in JS module memory — NEVER persisted to localStorage or sessionStorage.
let memoryAccessToken: string | null = null;
let lastUploadedDriveFreshness: SnapshotFreshnessMetrics | null = null;
let hasVerifiedRemoteDriveFreshness = false;
const tokenListeners = new Set<() => void>();

function notifyWorkspaceTokenChanged(): void {
  tokenListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber error
    }
  });
}

export function subscribeGoogleWorkspaceTokenChange(listener: () => void): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    memoryAccessToken = null;
    lastUploadedDriveFreshness = null;
    hasVerifiedRemoteDriveFreshness = false;
    notifyWorkspaceTokenChanged();
  }
});

export interface GoogleWorkspaceSessionInfo {
  signedIn: boolean;
  email: string | null;
  displayName: string | null;
  hasToken: boolean;
}

export function getGoogleWorkspaceSession(): GoogleWorkspaceSessionInfo {
  const user: User | null = auth.currentUser;
  return {
    signedIn: Boolean(user),
    email: user?.email ?? null,
    displayName: user?.displayName ?? null,
    hasToken: Boolean(memoryAccessToken),
  };
}

export function isNativeApkWebView(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return (
    host === 'appassets.androidplatform.net' ||
    window.location.protocol === 'file:' ||
    Boolean((window as unknown as { __RESHOES_NATIVE_APK__?: boolean }).__RESHOES_NATIVE_APK__) ||
    Boolean((window as unknown as { __RESHOES_GOOGLE_AUTH_BRIDGE__?: unknown }).__RESHOES_GOOGLE_AUTH_BRIDGE__)
  );
}

export function buildGoogleDriveConnectUrl(serverBaseUrl?: string): string {
  const raw = (serverBaseUrl || '').trim().replace(/\/+$/, '');
  let base = 'https://reshoesbanjarbaru.ai.studio';
  if (raw && /^https:\/\//i.test(raw) && !/^https:\/\/ais-(dev|pre)-[^/]+\.run\.app$/i.test(raw)) {
    base = raw;
  }
  return `${base}/?connect_drive=1`;
}

export function openGoogleDriveConnectInBrowser(serverBaseUrl?: string): boolean {
  if (typeof window === 'undefined') return false;
  const targetUrl = buildGoogleDriveConnectUrl(serverBaseUrl);
  try {
    const win = window as unknown as {
      __RESHOES_NET_BRIDGE__?: { openExternalBrowser?: (url: string) => boolean };
    };
    if (typeof win.__RESHOES_NET_BRIDGE__?.openExternalBrowser === 'function') {
      return Boolean(win.__RESHOES_NET_BRIDGE__.openExternalBrowser(targetUrl));
    }
  } catch {
    // Fallback below
  }
  return false;
}

function formatWorkspaceSignInError(err: unknown): Error {
  const code = (err as { code?: string })?.code ?? '';
  const rawMsg = err instanceof Error ? err.message : String(err ?? '');
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/unauthorized-domain') {
    return new Error(
      `Domain aplikasi (${host || 'ini'}) belum terdaftar di Authorized Domains Firebase Authentication.`
    );
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error('Popup koneksi Google Drive ditutup sebelum selesai. Silakan coba lagi.');
  }
  if (code === 'auth/popup-blocked') {
    return new Error('Browser memblokir popup Google Drive. Izinkan popup untuk situs ini lalu coba lagi.');
  }
  if (code === 'auth/operation-not-allowed') {
    return new Error('Login Google belum diaktifkan di Firebase Authentication project ini.');
  }
  if (
    code === 'auth/invalid-action' ||
    code === 'auth/internal-error' ||
    /requested action is invalid|bad-request|disallowed_useragent/i.test(rawMsg)
  ) {
    return new Error(
      'Koneksi Google Drive ditolak oleh popup/WebView browser. Buka https://reshoesbanjarbaru.ai.studio langsung di Chrome/Safari (bukan WebView dalam aplikasi), izinkan popup, lalu hubungkan ulang Google Drive.'
    );
  }
  if (code === 'auth/network-request-failed') {
    return new Error('Koneksi internet diperlukan untuk menghubungkan Google Drive.');
  }
  if (err instanceof Error) return err;
  return new Error('Gagal menghubungkan akun Google Drive.');
}

export async function signInWithGoogleWorkspace(): Promise<GoogleWorkspaceSessionInfo> {
  if (isNativeApkWebView()) {
    throw new Error(
      'Google membatasi OAuth Drive di dalam WebView APK. Ketuk "Buka di Chrome untuk Hubungkan Drive" agar langsung membuka halaman koneksi resmi di Chrome.'
    );
  }

  const provider = new GoogleAuthProvider();
  WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));
  const currentEmail = auth.currentUser?.email?.trim();
  provider.setCustomParameters({
    prompt: 'select_account',
    ...(currentEmail ? { login_hint: currentEmail } : {}),
  });

  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken ?? null;
    if (!token) {
      throw new Error('Token akses Google Workspace tidak diterima dari popup OAuth.');
    }
    memoryAccessToken = token;
    notifyWorkspaceTokenChanged();
    return getGoogleWorkspaceSession();
  } catch (err) {
    throw formatWorkspaceSignInError(err);
  }
}

export async function signOutGoogleWorkspace(): Promise<void> {
  memoryAccessToken = null;
  notifyWorkspaceTokenChanged();
  await signOut(auth);
}

export function getInMemoryGoogleAccessToken(): string | null {
  return memoryAccessToken;
}

export function clearInMemoryGoogleAccessToken(): void {
  memoryAccessToken = null;
  notifyWorkspaceTokenChanged();
}

async function ensureAccessToken(interactive = false): Promise<string> {
  if (memoryAccessToken) return memoryAccessToken;
  if (!interactive) {
    throw new Error('DRIVE_TOKEN_NOT_CONNECTED');
  }
  await signInWithGoogleWorkspace();
  if (!memoryAccessToken) {
    throw new Error('Silakan hubungkan Google Drive terlebih dahulu.');
  }
  return memoryAccessToken;
}

async function googleFetch<T>(url: string, init: RequestInit, interactive = false): Promise<T> {
  const token = await ensureAccessToken(interactive);
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (res.status === 401) {
    memoryAccessToken = null;
    throw new Error('Sesi Google OAuth berakhir. Silakan Hubungkan Ulang Google Workspace.');
  }
  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    const errMsg =
      (parsed as { error?: { message?: string } })?.error?.message ||
      `Google API error HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return parsed as T;
}

export async function exportDocumentToGoogleDocs(
  title: string,
  bodyText: string
): Promise<{ documentId: string; documentUrl: string }> {
  const created = await googleFetch<{ documentId: string }>(
    'https://docs.googleapis.com/v1/documents',
    {
      method: 'POST',
      body: JSON.stringify({ title }),
    }
  );

  await googleFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(created.documentId)}:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: bodyText,
            },
          },
        ],
      }),
    }
  );

  return {
    documentId: created.documentId,
    documentUrl: `https://docs.google.com/document/d/${created.documentId}/edit`,
  };
}

export async function exportCustomerProfileToGoogleDocs(params: {
  customer: Customer;
  orders: Order[];
  shoes: Shoe[];
  payments: PaymentTransaction[];
}): Promise<{ documentId: string; documentUrl: string }> {
  const { customer, orders, shoes, payments } = params;
  const custOrders = orders
    .filter((o) => o.customerId === customer.id || (!o.customerId && o.customerName === customer.name))
    .sort((a, b) => b.createdAt - a.createdAt);

  const lines: string[] = [
    'RESHOES BANJARBARU — PROFIL & RIWAYAT PELANGGAN',
    '====================================================',
    `ID Unik        : ${customer.id}`,
    `Kode Pelanggan : ${customer.customerCode}`,
    `Nama           : ${customer.name}`,
    `No. Telepon    : ${customer.phone || '-'}`,
    `Alamat         : ${customer.address || '-'}`,
    `Segmen         : ${CUSTOMER_SEGMENT_LABELS[customer.segment]}`,
    `Total Order    : ${customer.totalOrders} order (${customer.totalPairs} pasang)`,
    `Total Belanja  : ${formatRupiah(customer.totalSpentRp)}`,
    `Transaksi Awal : ${customer.firstTxAt ? formatDateTime(customer.firstTxAt) : '-'}`,
    `Transaksi Akhir: ${customer.lastTxAt ? formatDateTime(customer.lastTxAt) : '-'}`,
    `Catatan        : ${customer.notes || '-'}`,
    '',
    'RIWAYAT ORDER & SEPATU:',
    '----------------------------------------------------',
  ];

  if (custOrders.length === 0) {
    lines.push('Belum ada riwayat order tercatat.');
  } else {
    custOrders.forEach((order, idx) => {
      const orderShoes = shoes.filter((s) => s.orderId === order.id);
      const orderPays = payments.filter((p) => p.orderId === order.id);
      lines.push(
        `${idx + 1}. ${order.orderNumber} (${formatDateTime(order.createdAt)}) — ${
          ORDER_PAYMENT_STATUS_LABELS[order.paymentStatus]
        }`
      );
      lines.push(
        `   Tagihan: ${formatRupiah(order.totalBillRp)} | DP: ${formatRupiah(order.downPaymentRp)} | Dibayar: ${formatRupiah(order.amountPaidRp)}`
      );
      orderShoes.forEach((s) => {
        lines.push(
          `   • [${s.queueCode || s.shoeCode}] ${s.brand} ${s.model || ''} (${s.serviceName}) — ${formatRupiah(s.posPriceRp)} [${s.status}]`
        );
      });
      if (orderPays.length > 0) {
        orderPays.forEach((p) => {
          lines.push(
            `   $ ${formatDateTime(p.paymentDateMillis)} • ${p.transactionType} ${formatRupiah(p.amountRp)} (${p.method})`
          );
        });
      }
      lines.push('');
    });
  }

  lines.push('----------------------------------------------------');
  lines.push(`Diekspor pada ${formatDateTime(Date.now())} • ReShoes Banjarbaru`);

  return exportDocumentToGoogleDocs(
    `ReShoes Customer - ${customer.customerCode} ${customer.name}`,
    lines.join('\n')
  );
}

const SHEET_HEADER = [
  'customer_id',
  'customer_code',
  'name',
  'phone',
  'address',
  'segment',
  'total_orders',
  'total_pairs',
  'total_spent_rp',
  'last_tx_at',
  'updated_at',
];

function customerToSheetRow(c: Customer): (string | number)[] {
  return [
    c.id,
    c.customerCode,
    c.name,
    c.phone || '',
    c.address || '',
    CUSTOMER_SEGMENT_LABELS[c.segment] ?? c.segment,
    c.totalOrders,
    c.totalPairs,
    c.totalSpentRp,
    c.lastTxAt ? formatDateTime(c.lastTxAt) : '',
    formatDateTime(c.updatedAt),
  ];
}

export async function syncCustomersToGoogleSheets(
  spreadsheetId: string,
  customers: Customer[]
): Promise<{ updatedCount: number; appendedCount: number; sheetUrl: string }> {
  const cleanId = spreadsheetId.trim();
  if (!cleanId) {
    throw new Error('Spreadsheet ID Google Sheets belum diisi.');
  }

  const meta = await googleFetch<{
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}?fields=spreadsheetUrl,sheets.properties.title`, {
    method: 'GET',
  });

  const firstSheetTitle = meta.sheets?.[0]?.properties?.title || 'Sheet1';
  const escapedTitle = `'${firstSheetTitle.replace(/'/g, "''")}'`;

  const existing = await googleFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(`${escapedTitle}!A1:K`)}`,
    { method: 'GET' }
  );

  const rows = existing.values ?? [];
  const dataUpdateRequests: Array<{ range: string; values: (string | number)[][] }> = [];

  if (rows.length === 0 || rows[0]?.[0] !== 'customer_id') {
    dataUpdateRequests.push({
      range: `${escapedTitle}!A1:K1`,
      values: [SHEET_HEADER],
    });
  }

  const rowIndexByCustomerId = new Map<string, number>();
  for (let idx = 1; idx < rows.length; idx++) {
    const rowId = rows[idx]?.[0]?.trim();
    if (rowId && !rowIndexByCustomerId.has(rowId)) {
      rowIndexByCustomerId.set(rowId, idx + 1); // 1-based sheet row
    }
  }

  let updatedCount = 0;
  const rowsToAppend: (string | number)[][] = [];

  customers.forEach((cust) => {
    const existingRowNumber = rowIndexByCustomerId.get(cust.id);
    if (existingRowNumber) {
      dataUpdateRequests.push({
        range: `${escapedTitle}!A${existingRowNumber}:K${existingRowNumber}`,
        values: [customerToSheetRow(cust)],
      });
      updatedCount += 1;
    } else {
      rowsToAppend.push(customerToSheetRow(cust));
    }
  });

  if (dataUpdateRequests.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: dataUpdateRequests,
        }),
      }
    );
  }

  if (rowsToAppend.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(`${escapedTitle}!A:K`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        body: JSON.stringify({
          values: rowsToAppend,
        }),
      }
    );
  }

  return {
    updatedCount,
    appendedCount: rowsToAppend.length,
    sheetUrl: meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${cleanId}/edit`,
  };
}

export function hasActiveGoogleWorkspaceToken(): boolean {
  return Boolean(memoryAccessToken);
}

export const LIVE_DRIVE_DB_FILENAME = 'reshoes-ssot-live-database.json';

let cachedLiveDriveFileId: string | null = null;

export interface DriveBackupFileEntry {
  id: string;
  name: string;
  modifiedTime: string;
  size?: string;
}

export interface LiveDriveDatabaseSummary {
  found: boolean;
  fileId: string | null;
  fileName: string | null;
  modifiedTime: string | null;
  webViewLink: string | null;
  stateVersion: number;
  storageEpoch: string | number;
  cloudRevision: number;
  ordersCount: number;
  shoesCount: number;
}

export async function uploadBackupToGoogleDrive(
  backupPayload: unknown,
  fileName: string,
  options?: { interactive?: boolean }
): Promise<{ fileId: string; name: string; webViewLink: string }> {
  const token = await ensureAccessToken(options?.interactive ?? false);
  const boundary = `reshoes_backup_${Date.now()}`;
  const metadata = JSON.stringify({
    name: fileName,
    mimeType: 'application/json',
    description: 'ReShoes Banjarbaru full database backup (safe across app updates)',
  });
  const body = JSON.stringify(backupPayload);
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    body,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );
  if (res.status === 401) {
    memoryAccessToken = null;
    throw new Error('Sesi Google OAuth berakhir. Silakan hubungkan ulang Google Drive.');
  }
  const parsed = (await res.json()) as { id?: string; name?: string; webViewLink?: string; error?: { message?: string } };
  if (!res.ok || !parsed.id) {
    throw new Error(parsed.error?.message || `Gagal mengunggah backup ke Google Drive (HTTP ${res.status}).`);
  }
  return {
    fileId: parsed.id,
    name: parsed.name || fileName,
    webViewLink: parsed.webViewLink || `https://drive.google.com/file/d/${parsed.id}/view`,
  };
}

/**
 * Single Source of Truth (SSOT) Live Database Sync to Google Drive.
 * Updates `reshoes-ssot-live-database.json` in place every minute (or on demand)
 * so Google Drive acts as an unlimited, zero-Firestore-quota live database.
 */
export async function syncLiveDatabaseToGoogleDrive(
  backupPayload: unknown,
  options?: { interactive?: boolean; allowEmptyOverwrite?: boolean; forceOverwrite?: boolean }
): Promise<{
  fileId: string;
  name: string;
  webViewLink: string;
  syncedAt: number;
}> {
  const interactive = options?.interactive ?? false;
  const allowEmptyOverwrite = Boolean(options?.allowEmptyOverwrite);
  const forceOverwrite = Boolean(options?.forceOverwrite);

  const rawPayload =
    backupPayload && typeof backupPayload === 'object'
      ? (backupPayload as Record<string, unknown>)
      : null;
  if (!rawPayload) {
    throw new Error('EMPTY_DATABASE_BACKUP_BLOCKED');
  }
  const rawSnapshot =
    rawPayload.snapshot && typeof rawPayload.snapshot === 'object'
      ? (rawPayload.snapshot as Record<string, unknown>)
      : rawPayload;
  const { scrubbed, hadDummyRecords } = scrubDummySimulationFromSnapshot(rawSnapshot);
  const pinCount = Array.isArray(rawPayload.pinRecords) ? rawPayload.pinRecords.length : 0;
  const hasDurable = hasDurableSnapshotData(scrubbed, pinCount);

  if (!hasDurable && !allowEmptyOverwrite) {
    throw new Error('EMPTY_DATABASE_BACKUP_BLOCKED');
  }

  const candidateFreshness = computeSnapshotFreshness(scrubbed, {
    stateVersion: Number(rawPayload.stateVersion ?? scrubbed.stateVersion ?? 0) || 0,
    cloudRevision: Number(rawPayload.cloudRevision ?? scrubbed.cloudRevision ?? 0) || 0,
    savedAt: Number(rawPayload.exportedAt ?? rawPayload.savedAt ?? Date.now()) || Date.now(),
    explicitOperationalClearAt:
      Number(rawPayload.explicitOperationalClearAt ?? scrubbed.explicitOperationalClearAt ?? 0) || 0,
  });

  if (
    !allowEmptyOverwrite &&
    !forceOverwrite &&
    lastUploadedDriveFreshness &&
    isCandidateSnapshotFresher(candidateFreshness, lastUploadedDriveFreshness)
  ) {
    throw new Error('STALE_DATABASE_BACKUP_BLOCKED');
  }

  let token = memoryAccessToken;
  if (!token) {
    if (!interactive) {
      throw new Error('DRIVE_TOKEN_NOT_CONNECTED');
    }
    token = await ensureAccessToken(true);
  }

  // On the first automatic Drive push of a session, verify we aren't overwriting a strictly newer Drive database
  if (!allowEmptyOverwrite && !forceOverwrite && !interactive && !hasVerifiedRemoteDriveFreshness) {
    try {
      const existingRemote = await fetchLiveDatabaseFromGoogleDrive({ interactive: false });
      hasVerifiedRemoteDriveFreshness = true;
      if (existingRemote.summary.found && existingRemote.payload && typeof existingRemote.payload === 'object') {
        const remoteObj = existingRemote.payload as Record<string, unknown>;
        const remoteRawSnap =
          remoteObj.snapshot && typeof remoteObj.snapshot === 'object'
            ? (remoteObj.snapshot as Record<string, unknown>)
            : remoteObj;
        const { scrubbed: remoteScrubbed } = scrubDummySimulationFromSnapshot(remoteRawSnap);
        const remotePinCount = Array.isArray(remoteObj.pinRecords) ? remoteObj.pinRecords.length : 0;
        if (hasDurableSnapshotData(remoteScrubbed, remotePinCount)) {
          const remoteModifiedMs = existingRemote.summary.modifiedTime
            ? Date.parse(existingRemote.summary.modifiedTime) || 0
            : 0;
          const remoteFreshness = computeSnapshotFreshness(remoteScrubbed, {
            stateVersion: Number(remoteObj.stateVersion ?? remoteScrubbed.stateVersion ?? 0) || 0,
            cloudRevision: Number(remoteObj.cloudRevision ?? remoteScrubbed.cloudRevision ?? 0) || 0,
            savedAt: Number(remoteObj.exportedAt ?? remoteObj.savedAt ?? remoteModifiedMs) || 0,
            explicitOperationalClearAt:
              Number(remoteObj.explicitOperationalClearAt ?? remoteScrubbed.explicitOperationalClearAt ?? 0) || 0,
          });
          lastUploadedDriveFreshness = remoteFreshness;
          if (isCandidateSnapshotFresher(candidateFreshness, remoteFreshness)) {
            throw new Error('DRIVE_HAS_NEWER_DATABASE');
          }
        }
      }
    } catch (verifyErr) {
      if (verifyErr instanceof Error && verifyErr.message === 'DRIVE_HAS_NEWER_DATABASE') {
        throw verifyErr;
      }
      // Best-effort check; proceed only if Drive lookup wasn't an explicit newer-DB conflict
    }
  }

  // 1. Locate existing canonical live database file in Google Drive if not cached
  if (!cachedLiveDriveFileId) {
    const q = encodeURIComponent(`name = '${LIVE_DRIVE_DB_FILENAME}' and trashed = false`);
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=1&fields=files(id,name,modifiedTime)`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
    if (searchRes.status === 401) {
      memoryAccessToken = null;
      cachedLiveDriveFileId = null;
      throw new Error('Sesi Google Drive berakhir. Silakan hubungkan ulang Google Drive.');
    }
    if (searchRes.ok) {
      const searchJson = (await searchRes.json()) as { files?: DriveBackupFileEntry[] };
      if (searchJson.files && searchJson.files.length > 0) {
        cachedLiveDriveFileId = searchJson.files[0].id;
      }
    }
  }

  const sanitizedPayload = hadDummyRecords
    ? rawPayload.snapshot && typeof rawPayload.snapshot === 'object'
      ? {
          ...rawPayload,
          ordersCount: Array.isArray(scrubbed.orders) ? scrubbed.orders.length : 0,
          shoesCount: Array.isArray(scrubbed.shoes) ? scrubbed.shoes.length : 0,
          snapshot: scrubbed,
        }
      : scrubbed
    : rawPayload;

  const boundary = `reshoes_ssot_live_${Date.now()}`;
  const metadata = JSON.stringify({
    name: LIVE_DRIVE_DB_FILENAME,
    mimeType: 'application/json',
    description: 'ReShoes Banjarbaru Single Source of Truth (SSOT) Live Database (Auto-Synced Every Minute)',
  });
  const body = JSON.stringify(sanitizedPayload);
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    body,
    `--${boundary}--`,
  ].join('\r\n');

  const isUpdate = Boolean(cachedLiveDriveFileId);
  const endpoint = isUpdate
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(cachedLiveDriveFileId!)}?uploadType=multipart&fields=id,name,webViewLink`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink';

  const res = await fetch(endpoint, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (res.status === 404 && isUpdate) {
    // File was deleted externally from Drive; recreate it
    cachedLiveDriveFileId = null;
    return syncLiveDatabaseToGoogleDrive(sanitizedPayload, options);
  }

  if (res.status === 401) {
    memoryAccessToken = null;
    cachedLiveDriveFileId = null;
    throw new Error('Sesi Google OAuth berakhir. Silakan hubungkan ulang Google Drive.');
  }

  const parsed = (await res.json()) as {
    id?: string;
    name?: string;
    webViewLink?: string;
    error?: { message?: string };
  };
  if (!res.ok || !parsed.id) {
    throw new Error(parsed.error?.message || `Gagal menyinkronkan Live Database ke Google Drive (HTTP ${res.status}).`);
  }

  cachedLiveDriveFileId = parsed.id;
  lastUploadedDriveFreshness = candidateFreshness;
  hasVerifiedRemoteDriveFreshness = true;
  return {
    fileId: parsed.id,
    name: parsed.name || LIVE_DRIVE_DB_FILENAME,
    webViewLink: parsed.webViewLink || `https://drive.google.com/file/d/${parsed.id}/view`,
    syncedAt: Date.now(),
  };
}

export async function listDriveBackups(options?: { interactive?: boolean }): Promise<DriveBackupFileEntry[]> {
  const q = encodeURIComponent(
    `(name = '${LIVE_DRIVE_DB_FILENAME}' or name contains 'reshoes-database-backup') and trashed = false`
  );
  const data = await googleFetch<{ files?: DriveBackupFileEntry[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=8&fields=files(id,name,modifiedTime,size)`,
    { method: 'GET' },
    options?.interactive ?? false
  );
  return data.files ?? [];
}

export async function downloadBackupFromGoogleDrive(
  fileId: string,
  options?: { interactive?: boolean }
): Promise<unknown> {
  return googleFetch<unknown>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { method: 'GET' },
    options?.interactive ?? false
  );
}

export async function fetchLiveDatabaseFromGoogleDrive(options?: {
  interactive?: boolean;
}): Promise<{
  summary: LiveDriveDatabaseSummary;
  payload: unknown | null;
}> {
  const interactive = options?.interactive ?? false;
  let token = memoryAccessToken;
  if (!token) {
    if (!interactive) {
      return {
        summary: {
          found: false,
          fileId: null,
          fileName: null,
          modifiedTime: null,
          webViewLink: null,
          stateVersion: 0,
          storageEpoch: 0,
          cloudRevision: 0,
          ordersCount: 0,
          shoesCount: 0,
        },
        payload: null,
      };
    }
    token = await ensureAccessToken(true);
  }

  const q = encodeURIComponent(
    `(name = '${LIVE_DRIVE_DB_FILENAME}' or name contains 'reshoes-database-backup') and trashed = false`
  );
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=4&fields=files(id,name,modifiedTime)`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (listRes.status === 401) {
    memoryAccessToken = null;
    throw new Error('Sesi Google Drive berakhir. Silakan hubungkan ulang Google Drive.');
  }
  if (!listRes.ok) {
    throw new Error(`Gagal memeriksa Live Database di Google Drive (HTTP ${listRes.status}).`);
  }
  const listJson = (await listRes.json()) as { files?: DriveBackupFileEntry[] };
  const files = listJson.files ?? [];
  const targetFile =
    files.find((f) => f.name === LIVE_DRIVE_DB_FILENAME) ?? files[0] ?? null;

  if (!targetFile) {
    return {
      summary: {
        found: false,
        fileId: null,
        fileName: null,
        modifiedTime: null,
        webViewLink: null,
        stateVersion: 0,
        storageEpoch: 0,
        cloudRevision: 0,
        ordersCount: 0,
        shoesCount: 0,
      },
      payload: null,
    };
  }

  if (targetFile.name === LIVE_DRIVE_DB_FILENAME) {
    cachedLiveDriveFileId = targetFile.id;
  }

  const rawPayload = await downloadBackupFromGoogleDrive(targetFile.id);
  const obj = (rawPayload && typeof rawPayload === 'object' ? rawPayload : {}) as Record<string, unknown>;
  const snap = ((obj.snapshot && typeof obj.snapshot === 'object' ? obj.snapshot : obj) ?? {}) as Record<
    string,
    unknown
  >;

  const ordersArr = Array.isArray(snap.orders) ? snap.orders : [];
  const shoesArr = Array.isArray(snap.shoes) ? snap.shoes : [];
  const stateVersion = Number(snap.stateVersion ?? obj.stateVersion ?? 1) || 1;
  const storageEpoch = (snap.storageEpoch ?? obj.storageEpoch ?? 1) as string | number;
  const cloudRevision = Number(snap.cloudRevision ?? obj.cloudRevision ?? stateVersion) || stateVersion;

  return {
    summary: {
      found: true,
      fileId: targetFile.id,
      fileName: targetFile.name,
      modifiedTime: targetFile.modifiedTime,
      webViewLink: `https://drive.google.com/file/d/${targetFile.id}/view`,
      stateVersion,
      storageEpoch,
      cloudRevision,
      ordersCount: ordersArr.length,
      shoesCount: shoesArr.length,
    },
    payload: rawPayload,
  };
}

export interface UploadedSopDriveFile {
  fileId: string;
  name: string;
  mimeType: string;
  webViewLink: string;
  sharedPublicReadable: boolean;
}

/**
 * Uploads a local SOP document (PDF, DOCX, XLSX, image, etc.) to the signed-in user's Google Drive
 * using the existing drive.file OAuth scope and attempts to grant link-reader access so all roles can view it.
 */
export async function uploadSopFileToGoogleDrive(
  file: File,
  customTitle?: string
): Promise<UploadedSopDriveFile> {
  const MAX_SOP_UPLOAD_BYTES = 25 * 1024 * 1024;
  if (file.size > MAX_SOP_UPLOAD_BYTES) {
    throw new Error('Ukuran file melebihi batas 25 MB. Kompres file atau unggah manual ke Google Drive lalu tempel link-nya.');
  }

  const token = await ensureAccessToken(true);
  const safeName = (customTitle?.trim() ? `${customTitle.trim()} - ${file.name}` : file.name).slice(0, 180);
  const mimeType = file.type || 'application/octet-stream';

  const metadata = {
    name: safeName,
    mimeType,
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', file);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: form,
    }
  );

  if (uploadRes.status === 401) {
    memoryAccessToken = null;
    throw new Error('Sesi Google Drive berakhir. Silakan klik ulang untuk menghubungkan Google Drive.');
  }

  const uploaded = (await uploadRes.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    webViewLink?: string;
    error?: { message?: string };
  };

  if (!uploadRes.ok || !uploaded.id) {
    throw new Error(uploaded.error?.message || `Gagal mengunggah file SOP ke Google Drive (HTTP ${uploadRes.status}).`);
  }

  let sharedPublicReadable: boolean;
  try {
    const permRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(uploaded.id)}/permissions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          role: 'reader',
          type: 'anyone',
        }),
      }
    );
    sharedPublicReadable = permRes.ok;
  } catch {
    sharedPublicReadable = false;
  }

  return {
    fileId: uploaded.id,
    name: uploaded.name || safeName,
    mimeType: uploaded.mimeType || mimeType,
    webViewLink: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
    sharedPublicReadable,
  };
}


