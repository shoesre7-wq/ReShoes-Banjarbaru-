import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  Customer,
  CUSTOMER_SEGMENT_LABELS,
  Order,
  ORDER_PAYMENT_STATUS_LABELS,
  PaymentTransaction,
  Shoe,
} from '../types/models';
import { formatDateTime, formatRupiah } from '../utils/formatters';

const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

// Strictly kept in JS module memory — NEVER persisted to localStorage or sessionStorage.
let memoryAccessToken: string | null = null;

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

export async function signInWithGoogleWorkspace(): Promise<GoogleWorkspaceSessionInfo> {
  const provider = new GoogleAuthProvider();
  WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({ prompt: 'consent' });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken ?? null;
  if (!token) {
    throw new Error('Token akses Google Workspace tidak diterima dari popup OAuth.');
  }
  memoryAccessToken = token;
  return getGoogleWorkspaceSession();
}

export async function signOutGoogleWorkspace(): Promise<void> {
  memoryAccessToken = null;
  await signOut(auth);
}

async function ensureAccessToken(): Promise<string> {
  if (memoryAccessToken) return memoryAccessToken;
  await signInWithGoogleWorkspace();
  if (!memoryAccessToken) {
    throw new Error('Silakan login Google Workspace terlebih dahulu.');
  }
  return memoryAccessToken;
}

async function googleFetch<T>(url: string, init: RequestInit): Promise<T> {
  const token = await ensureAccessToken();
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

export interface DriveBackupFileEntry {
  id: string;
  name: string;
  modifiedTime: string;
}

export async function uploadBackupToGoogleDrive(
  backupPayload: unknown,
  fileName: string
): Promise<{ fileId: string; name: string; webViewLink: string }> {
  const token = await ensureAccessToken();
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

export async function listDriveBackups(): Promise<DriveBackupFileEntry[]> {
  const q = encodeURIComponent("name contains 'reshoes-database-backup' and trashed = false");
  const data = await googleFetch<{ files?: DriveBackupFileEntry[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=6&fields=files(id,name,modifiedTime)`,
    { method: 'GET' }
  );
  return data.files ?? [];
}

export async function downloadBackupFromGoogleDrive(fileId: string): Promise<unknown> {
  return googleFetch<unknown>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { method: 'GET' }
  );
}
